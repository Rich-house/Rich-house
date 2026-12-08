using ImageMagick;
using System.Text.RegularExpressions;

namespace Marketify.Services;

public sealed partial class CatalogImageStorageService(IWebHostEnvironment environment)
{
    private const long MaxImageBytes = 5 * 1024 * 1024;
    private const long MaxDecodedPixels = 40_000_000;
    private static readonly SemaphoreSlim RegenerationLock = new(1, 1);

    /*
     * Every derivative lives under images/<folder>/v2/<width>/<stem>.webp. The version folder is
     * part of the URL, so browsers that cached an older encoding (served as immutable for a year)
     * never reuse it, and repository deploys, which only ship the legacy folders, never overwrite it.
     * A future encoding change must use a new version folder instead of rewriting these files.
     */
    public const string DerivativeVersion = "v2";

    // Gallery and zoom keep the most detail; cards and category images are slightly lighter;
    // small swatch, thumbnail and bag images are the lightest.
    private const uint GalleryQuality = 85;
    private const uint CardQuality = 82;
    private const uint SmallQuality = 80;

    private static readonly HashSet<string> AllowedImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg",
        ".jpeg",
        ".png",
        ".webp"
    };

    private static readonly DerivativeSpec[] ProductDerivativeSpecs =
    [
        new(VersionedDirectory(96), 96, null, SmallQuality),
        new(VersionedDirectory(192), 192, null, SmallQuality),
        new(VersionedDirectory(384), 384, null, CardQuality),
        new(VersionedDirectory(640), 640, 800, CardQuality),
        new(VersionedDirectory(720), 720, null, GalleryQuality),
        new(VersionedDirectory(1280), 1280, 1600, GalleryQuality)
    ];

    // Category and offer cards request only the 384px and 640px images.
    private static readonly DerivativeSpec[] CardDerivativeSpecs =
    [
        new(VersionedDirectory(384), 384, null, CardQuality),
        new(VersionedDirectory(640), 640, 800, CardQuality)
    ];

    // Derivatives written before the v2 pipeline. They are no longer generated, but they are still
    // removed together with their original so deleting an image leaves nothing behind.
    private static readonly string[] LegacyProductDerivativeDirectories =
    [
        Path.Combine("responsive", "384"),
        "thumbnails",
        Path.Combine("responsive", "720"),
        "optimized"
    ];

    private static readonly string[] LegacyCardDerivativeDirectories =
    [
        Path.Combine("responsive", "384"),
        "thumbnails"
    ];

    private static readonly string[] DerivativeFolders = ["products", "categories", "offers"];

    private readonly IWebHostEnvironment _environment = environment;

    public Task<StoredImageFile> SaveImageAsync(
        IFormFile file,
        string folder,
        string fileNamePrefix,
        CancellationToken cancellationToken = default)
    {
        return SaveImageCoreAsync(file, folder, fileNamePrefix, GetDerivativeSpecs(folder), cancellationToken);
    }

    public Task<StoredImageFile> SaveProductImageAsync(
        IFormFile file,
        string fileNamePrefix,
        CancellationToken cancellationToken = default)
    {
        return SaveImageCoreAsync(file, "products", fileNamePrefix, ProductDerivativeSpecs, cancellationToken);
    }

    public void DeleteIfExists(string? relativePath)
    {
        var absolutePath = ResolveAbsolutePath(relativePath);
        if (absolutePath is null)
        {
            return;
        }

        foreach (var path in GetImageFamilyPaths(absolutePath))
        {
            if (File.Exists(path))
            {
                File.Delete(path);
            }
        }
    }

    /*
     * Builds missing v2 derivatives for stored originals in images/products, images/categories
     * and images/offers. Derivatives are always encoded from the original upload, never from an
     * older derivative. Originals and legacy derivatives are only read, never changed, and an
     * existing v2 file is never rewritten, so published URLs stay stable. Each call handles at
     * most maxImages originals; repeat it until Remaining is zero.
     */
    public async Task<DerivativeRegenerationReport> RegenerateDerivativesAsync(
        bool dryRun,
        int maxImages,
        CancellationToken cancellationToken = default)
    {
        if (!await RegenerationLock.WaitAsync(0, cancellationToken))
        {
            throw new DerivativeRegenerationBusyException();
        }

        try
        {
            return await Task.Run(() => RegenerateDerivativesCore(dryRun, Math.Max(0, maxImages), cancellationToken), cancellationToken);
        }
        finally
        {
            RegenerationLock.Release();
        }
    }

    private DerivativeRegenerationReport RegenerateDerivativesCore(bool dryRun, int maxImages, CancellationToken cancellationToken)
    {
        var originalsFound = 0;
        var alreadyComplete = 0;
        var regenerated = 0;
        var remaining = 0;
        long bytesWritten = 0;
        long originalBytes = 0;
        long legacyDerivativeBytes = 0;
        long currentDerivativeBytes = 0;
        var pending = new List<string>();
        var failures = new List<DerivativeRegenerationFailure>();
        var webRootPath = GetWebRootPath();

        foreach (var folder in DerivativeFolders)
        {
            var directory = Path.Combine(webRootPath, "images", folder);
            if (!Directory.Exists(directory))
            {
                continue;
            }

            var specs = GetDerivativeSpecs(folder);
            var originals = Directory.EnumerateFiles(directory, "*", SearchOption.TopDirectoryOnly)
                .Where(path => AllowedImageExtensions.Contains(Path.GetExtension(path))
                               && !Path.GetFileName(path).StartsWith('.'))
                .OrderBy(path => path, StringComparer.Ordinal)
                .ToList();

            foreach (var originalPath in originals)
            {
                cancellationToken.ThrowIfCancellationRequested();
                originalsFound++;
                originalBytes += new FileInfo(originalPath).Length;

                var stem = Path.GetFileNameWithoutExtension(originalPath);
                var relativeOriginal = $"/images/{folder}/{Path.GetFileName(originalPath)}";
                legacyDerivativeBytes += GetLegacyDerivativeDirectories(folder)
                    .Select(legacy => new FileInfo(Path.Combine(directory, legacy, $"{stem}.webp")))
                    .Where(file => file.Exists)
                    .Sum(file => file.Length);

                var missing = specs
                    .Where(spec => !File.Exists(Path.Combine(directory, spec.RelativeDirectory, $"{stem}.webp")))
                    .ToList();

                if (missing.Count > 0 && !dryRun && regenerated + failures.Count < maxImages)
                {
                    var temporaryPaths = new List<string>();
                    try
                    {
                        var imageInfo = new MagickImageInfo(originalPath);
                        ValidateDecodedImage(imageInfo, Path.GetExtension(originalPath));
                        using var source = new MagickImage(originalPath);
                        var created = CreateDerivatives(source, directory, stem, missing, temporaryPaths, cancellationToken);
                        foreach (var derivative in created)
                        {
                            bytesWritten += new FileInfo(derivative.TemporaryPath).Length;
                            File.Move(derivative.TemporaryPath, derivative.FinalPath, overwrite: false);
                            temporaryPaths.Remove(derivative.TemporaryPath);
                        }

                        regenerated++;
                        missing.Clear();
                    }
                    catch (Exception error) when (error is MagickException or InvalidOperationException or IOException)
                    {
                        failures.Add(new DerivativeRegenerationFailure(relativeOriginal, error.Message));
                    }
                    finally
                    {
                        DeleteFilesBestEffort(temporaryPaths);
                    }
                }

                if (missing.Count == 0)
                {
                    alreadyComplete++;
                }
                else
                {
                    remaining++;
                    if (pending.Count < 500)
                    {
                        pending.Add(relativeOriginal);
                    }
                }

                currentDerivativeBytes += specs
                    .Select(spec => new FileInfo(Path.Combine(directory, spec.RelativeDirectory, $"{stem}.webp")))
                    .Where(file => file.Exists)
                    .Sum(file => file.Length);
            }
        }

        return new DerivativeRegenerationReport(
            DerivativeVersion,
            dryRun,
            originalsFound,
            alreadyComplete - regenerated,
            regenerated,
            remaining,
            failures.Count,
            bytesWritten,
            originalBytes,
            legacyDerivativeBytes,
            currentDerivativeBytes,
            pending,
            failures);
    }

    public string? ResolveAbsolutePath(string? relativePath)
    {
        if (string.IsNullOrWhiteSpace(relativePath)
            || AbsoluteUriPattern().IsMatch(relativePath)
            || relativePath.StartsWith("//", StringComparison.Ordinal))
        {
            return null;
        }

        var normalized = relativePath.Replace('\\', '/').Trim().TrimStart('/');
        if (!normalized.StartsWith("images/", StringComparison.OrdinalIgnoreCase))
        {
            normalized = $"images/{normalized}";
        }

        var webRootPath = Path.GetFullPath(GetWebRootPath());
        var absolutePath = Path.GetFullPath(Path.Combine(webRootPath, normalized.Replace('/', Path.DirectorySeparatorChar)));
        var webRootPrefix = webRootPath.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;

        return absolutePath.StartsWith(webRootPrefix, StringComparison.OrdinalIgnoreCase)
            ? absolutePath
            : null;
    }

    private async Task<StoredImageFile> SaveImageCoreAsync(
        IFormFile file,
        string folder,
        string fileNamePrefix,
        IReadOnlyList<DerivativeSpec> derivativeSpecs,
        CancellationToken cancellationToken)
    {
        ValidateImageMetadata(file);

        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        var stem = $"{SanitizePrefix(fileNamePrefix)}-{Guid.NewGuid():N}".TrimStart('-');
        var safeFileName = $"{stem}{extension}";
        var webRootPath = GetWebRootPath();
        var relativeDirectory = Path.Combine("images", folder).Replace('\\', '/');
        var absoluteDirectory = Path.Combine(webRootPath, "images", folder);
        var absolutePath = Path.Combine(absoluteDirectory, safeFileName);
        var relativePath = $"/{relativeDirectory}/{safeFileName}";
        var temporaryPaths = new List<string>();
        var publishedPaths = new List<string>();

        try
        {
            Directory.CreateDirectory(absoluteDirectory);
            var originalTemporaryPath = BuildTemporaryPath(absoluteDirectory, extension);
            temporaryPaths.Add(originalTemporaryPath);

            await using (var stream = new FileStream(originalTemporaryPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                await file.CopyToAsync(stream, cancellationToken);
            }

            var imageInfo = new MagickImageInfo(originalTemporaryPath);
            ValidateDecodedImage(imageInfo, extension);
            using var source = new MagickImage(originalTemporaryPath);

            var pendingDerivatives = derivativeSpecs.Count > 0
                ? CreateDerivatives(source, absoluteDirectory, stem, derivativeSpecs, temporaryPaths, cancellationToken)
                : [];

            cancellationToken.ThrowIfCancellationRequested();
            File.Move(originalTemporaryPath, absolutePath);
            temporaryPaths.Remove(originalTemporaryPath);
            publishedPaths.Add(absolutePath);

            foreach (var derivative in pendingDerivatives)
            {
                File.Move(derivative.TemporaryPath, derivative.FinalPath);
                temporaryPaths.Remove(derivative.TemporaryPath);
                publishedPaths.Add(derivative.FinalPath);
            }

            return new StoredImageFile(relativePath, absolutePath);
        }
        catch (MagickException error)
        {
            DeleteFilesBestEffort(temporaryPaths.Concat(publishedPaths));
            throw new InvalidOperationException("The uploaded image could not be decoded or processed safely.", error);
        }
        catch
        {
            DeleteFilesBestEffort(temporaryPaths.Concat(publishedPaths));
            throw;
        }
    }

    private static List<PendingDerivative> CreateDerivatives(
        MagickImage source,
        string imageDirectory,
        string stem,
        IReadOnlyList<DerivativeSpec> derivativeSpecs,
        ICollection<string> temporaryPaths,
        CancellationToken cancellationToken)
    {
        source.AutoOrient();
        var derivatives = new List<PendingDerivative>();

        foreach (var spec in derivativeSpecs)
        {
            cancellationToken.ThrowIfCancellationRequested();

            var directory = Path.Combine(imageDirectory, spec.RelativeDirectory);
            Directory.CreateDirectory(directory);
            var finalPath = Path.Combine(directory, $"{stem}.webp");
            var temporaryPath = BuildTemporaryPath(directory, ".webp");
            temporaryPaths.Add(temporaryPath);

            using var derivative = source.Clone();
            ResizeToFit(derivative, spec.MaxWidth, spec.MaxHeight);
            derivative.Strip();
            derivative.Format = MagickFormat.WebP;
            derivative.Quality = spec.Quality;
            derivative.Write(temporaryPath);

            derivatives.Add(new PendingDerivative(temporaryPath, finalPath));
        }

        return derivatives;
    }

    private static void ResizeToFit(IMagickImage<byte> image, uint maxWidth, uint? maxHeight)
    {
        if (image.Width <= maxWidth && (!maxHeight.HasValue || image.Height <= maxHeight.Value))
        {
            return;
        }

        image.Resize(new MagickGeometry(maxWidth, maxHeight ?? 0)
        {
            IgnoreAspectRatio = false
        });
    }

    private static void ValidateImageMetadata(IFormFile file)
    {
        if (file.Length <= 0)
        {
            throw new InvalidOperationException("Please select a non-empty image file.");
        }

        if (file.Length > MaxImageBytes)
        {
            throw new InvalidOperationException("Images must be 5 MB or smaller.");
        }

        var extension = Path.GetExtension(file.FileName);
        if (!AllowedImageExtensions.Contains(extension))
        {
            throw new InvalidOperationException("Only JPG, PNG, and WEBP images are supported.");
        }
    }

    private static void ValidateDecodedImage(MagickImageInfo image, string extension)
    {
        var expectedFormats = extension.ToLowerInvariant() switch
        {
            ".jpg" or ".jpeg" => new[] { MagickFormat.Jpeg },
            ".png" => new[] { MagickFormat.Png },
            ".webp" => new[] { MagickFormat.WebP },
            _ => []
        };

        if (!expectedFormats.Contains(image.Format))
        {
            throw new InvalidOperationException("The uploaded file content does not match its image extension.");
        }

        if (image.Width == 0
            || image.Height == 0
            || image.Width > MaxDecodedPixels / image.Height)
        {
            throw new InvalidOperationException("The uploaded image dimensions are invalid or too large.");
        }
    }

    private static IReadOnlyList<DerivativeSpec> GetDerivativeSpecs(string folder)
    {
        return folder.ToLowerInvariant() switch
        {
            "products" => ProductDerivativeSpecs,
            "categories" or "offers" => CardDerivativeSpecs,
            _ => []
        };
    }

    private static IReadOnlyList<string> GetLegacyDerivativeDirectories(string folder)
    {
        return folder.ToLowerInvariant() switch
        {
            "products" => LegacyProductDerivativeDirectories,
            "categories" or "offers" => LegacyCardDerivativeDirectories,
            _ => []
        };
    }

    private IEnumerable<string> GetImageFamilyPaths(string absolutePath)
    {
        yield return absolutePath;

        var imagesDirectory = Path.GetFullPath(Path.Combine(GetWebRootPath(), "images"))
            .TrimEnd(Path.DirectorySeparatorChar);
        var originalDirectory = Path.GetFullPath(Path.GetDirectoryName(absolutePath) ?? string.Empty)
            .TrimEnd(Path.DirectorySeparatorChar);

        // Derivatives exist only for originals stored directly in a known images/<folder>.
        if (!string.Equals(
                Path.GetDirectoryName(originalDirectory),
                imagesDirectory,
                StringComparison.OrdinalIgnoreCase))
        {
            yield break;
        }

        var stem = Path.GetFileNameWithoutExtension(absolutePath);
        var folder = Path.GetFileName(originalDirectory);
        foreach (var spec in GetDerivativeSpecs(folder))
        {
            yield return Path.Combine(originalDirectory, spec.RelativeDirectory, $"{stem}.webp");
        }

        foreach (var legacyDirectory in GetLegacyDerivativeDirectories(folder))
        {
            yield return Path.Combine(originalDirectory, legacyDirectory, $"{stem}.webp");
        }
    }

    private string GetWebRootPath()
    {
        if (!string.IsNullOrWhiteSpace(_environment.WebRootPath))
        {
            return _environment.WebRootPath;
        }

        var webRootPath = Path.Combine(_environment.ContentRootPath, "wwwroot");
        Directory.CreateDirectory(webRootPath);
        return webRootPath;
    }

    private static string BuildTemporaryPath(string directory, string extension)
    {
        return Path.Combine(directory, $".upload-{Guid.NewGuid():N}.tmp{extension}");
    }

    private static void DeleteFilesBestEffort(IEnumerable<string> paths)
    {
        foreach (var path in paths.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            try
            {
                if (File.Exists(path))
                {
                    File.Delete(path);
                }
            }
            catch
            {
                // Preserve the original upload/processing exception.
            }
        }
    }

    private static string SanitizePrefix(string value)
    {
        var normalized = value.Trim().ToLowerInvariant();
        return UnsafeFileNamePattern().Replace(normalized, "-").Trim('-');
    }

    [GeneratedRegex("[^a-z0-9]+", RegexOptions.Compiled)]
    private static partial Regex UnsafeFileNamePattern();

    [GeneratedRegex("^[a-z][a-z0-9+.-]*:", RegexOptions.IgnoreCase | RegexOptions.Compiled)]
    private static partial Regex AbsoluteUriPattern();

    private static string VersionedDirectory(uint width) => Path.Combine(DerivativeVersion, width.ToString());

    private sealed record DerivativeSpec(string RelativeDirectory, uint MaxWidth, uint? MaxHeight, uint Quality);
    private sealed record PendingDerivative(string TemporaryPath, string FinalPath);
}

public readonly record struct StoredImageFile(string RelativePath, string AbsolutePath);

public sealed record DerivativeRegenerationReport(
    string Version,
    bool DryRun,
    int OriginalsFound,
    int AlreadyComplete,
    int Regenerated,
    int Remaining,
    int Failed,
    long BytesWritten,
    long OriginalBytes,
    long LegacyDerivativeBytes,
    long CurrentDerivativeBytes,
    IReadOnlyList<string> Pending,
    IReadOnlyList<DerivativeRegenerationFailure> Failures);

public sealed record DerivativeRegenerationFailure(string Original, string Error);

public sealed class DerivativeRegenerationBusyException()
    : Exception("Image regeneration is already running. Try again when it finishes.");
