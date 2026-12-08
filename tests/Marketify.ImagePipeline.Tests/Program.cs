using ImageMagick;
using Marketify.Middleware;
using Marketify.Services;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Logging;

var suite = new ImagePipelineTestSuite();
await suite.RunAsync();

internal sealed class ImagePipelineTestSuite
{
    private int _passed;

    public async Task RunAsync()
    {
        await RunAsync("valid JPG and derivative contract", () => TestFormatAsync(MagickFormat.Jpeg, ".jpg", 1200, 1800,
            [(96, 144), (192, 288), (384, 576), (533, 800), (720, 1080), (1067, 1600)]));
        await RunAsync("valid PNG", () => TestFormatAsync(MagickFormat.Png, ".png", 600, 900,
            [(96, 144), (192, 288), (384, 576), (533, 800), (600, 900), (600, 900)]));
        await RunAsync("valid WebP", () => TestFormatAsync(MagickFormat.WebP, ".webp", 300, 450,
            [(96, 144), (192, 288), (300, 450), (300, 450), (300, 450), (300, 450)]));
        await RunAsync("derivatives use tiered WebP quality", TestTieredQualityAsync);
        await RunAsync("delete removes legacy derivatives too", TestDeleteLegacyFamilyAsync);
        await RunAsync("delete removes original and derivatives", TestDeleteFamilyAsync);
        await RunAsync("processing failure cleans partial files", TestFailureCleanupAsync);
        await RunAsync("invalid image is rejected", TestInvalidImageAsync);
        await RunAsync("content and extension mismatch is rejected", TestMismatchedImageAsync);
        await RunAsync("category upload creates card derivatives", () => TestCardDerivativesAsync("categories", "Wedding Suits 3"));
        await RunAsync("offer upload creates card derivatives", () => TestCardDerivativesAsync("offers", "Summer Offer"));
        await RunAsync("category delete removes original and card derivatives", TestCardDeleteFamilyAsync);
        await RunAsync("category processing failure cleans partial files", TestCardFailureCleanupAsync);
        await RunAsync("other folders get no derivatives", TestUnknownFolderHasNoDerivativesAsync);
        await RunAsync("regeneration dry run writes nothing", TestRegenerationDryRunAsync);
        await RunAsync("regeneration builds v2 from originals and keeps originals and legacy files", TestRegenerationBuildsFromOriginalsAsync);
        await RunAsync("regeneration never rewrites an existing v2 file", TestRegenerationKeepsExistingFilesAsync);
        await RunAsync("regeneration respects batch size and reports bad originals", TestRegenerationBatchesAndFailuresAsync);
        await RunAsync("HTTP: existing v2 image is served with immutable caching", TestHttpExistingVariantAsync);
        await RunAsync("HTTP: missing v2 image is answered by the legacy image in one response", TestHttpLegacyStandInAsync);
        await RunAsync("HTTP: missing v2 and legacy images fall back to the original", TestHttpOriginalStandInAsync);
        await RunAsync("HTTP: unknown images and unsafe paths still return 404", TestHttpNotFoundAsync);

        Console.WriteLine($"Image pipeline tests passed: {_passed}/22");
    }

    private async Task TestFormatAsync(
        MagickFormat format,
        string extension,
        uint width,
        uint height,
        (uint Width, uint Height)[] expectedDimensions)
    {
        using var sandbox = new Sandbox();
        var service = sandbox.CreateService();
        var bytes = CreateImage(format, width, height);
        var saved = await SaveAsync(service, bytes, $"sample{extension}", "Pipeline Test");
        var stem = Path.GetFileNameWithoutExtension(saved.AbsolutePath);
        Assert(stem.StartsWith("pipeline-test-", StringComparison.Ordinal), "sanitized prefix was not retained");
        Assert(File.Exists(saved.AbsolutePath), "original is missing");

        var paths = DerivativePaths(sandbox.WebRoot, stem);
        Assert(paths.Count == 6, "expected six derivatives");
        for (var index = 0; index < paths.Count; index++)
        {
            var path = paths[index];
            Assert(File.Exists(path), $"missing derivative {path}");
            Assert(Path.GetFileNameWithoutExtension(path) == stem, "derivative stem differs from original");
            using var image = new MagickImage(path);
            Assert(image.Format == MagickFormat.WebP, "derivative is not WebP");
            Assert((image.Width, image.Height) == expectedDimensions[index],
                $"unexpected dimensions {image.Width}x{image.Height} for {path}");
        }
    }

    private async Task TestDeleteFamilyAsync()
    {
        using var sandbox = new Sandbox();
        var service = sandbox.CreateService();
        var saved = await SaveAsync(service, CreateImage(MagickFormat.Jpeg, 1200, 1800), "delete.jpg", "Delete Test");
        var paths = new[] { saved.AbsolutePath }.Concat(DerivativePaths(sandbox.WebRoot, Path.GetFileNameWithoutExtension(saved.AbsolutePath))).ToArray();
        service.DeleteIfExists(saved.RelativePath);
        Assert(paths.All(path => !File.Exists(path)), "one or more image-family files remain after deletion");
    }

    private async Task TestFailureCleanupAsync()
    {
        using var sandbox = new Sandbox();
        var productDirectory = Path.Combine(sandbox.WebRoot, "images", "products");
        Directory.CreateDirectory(Path.Combine(productDirectory, "v2"));
        await File.WriteAllTextAsync(Path.Combine(productDirectory, "v2", "720"), "blocks directory creation");
        var service = sandbox.CreateService();
        await AssertThrowsAsync(() => SaveAsync(service, CreateImage(MagickFormat.Jpeg, 1200, 1800), "failure.jpg", "Failure Test"));
        var leaked = Directory.EnumerateFiles(productDirectory, "*", SearchOption.AllDirectories)
            .Where(path => Path.GetFileName(path) != "720")
            .ToArray();
        Assert(leaked.Length == 0, $"partial files leaked: {string.Join(", ", leaked)}");
    }

    private async Task TestInvalidImageAsync()
    {
        using var sandbox = new Sandbox();
        var service = sandbox.CreateService();
        await AssertThrowsAsync(() => SaveAsync(service, "not an image"u8.ToArray(), "invalid.jpg", "Invalid"));
        Assert(!Directory.Exists(Path.Combine(sandbox.WebRoot, "images", "products"))
               || !Directory.EnumerateFiles(Path.Combine(sandbox.WebRoot, "images", "products"), "*", SearchOption.AllDirectories).Any(),
            "invalid upload left files behind");
    }

    private async Task TestMismatchedImageAsync()
    {
        using var sandbox = new Sandbox();
        var service = sandbox.CreateService();
        await AssertThrowsAsync(() => SaveAsync(service, CreateImage(MagickFormat.Png, 100, 150), "wrong.jpg", "Mismatch"));
    }

    private async Task TestCardDerivativesAsync(string folder, string prefix)
    {
        using var sandbox = new Sandbox();
        var service = sandbox.CreateService();
        var saved = await SaveCardAsync(service, folder, CreateImage(MagickFormat.Png, 1254, 1254), "card.png", prefix);
        var stem = Path.GetFileNameWithoutExtension(saved.AbsolutePath);
        Assert(saved.RelativePath == $"/images/{folder}/{stem}.png", $"unexpected relative path {saved.RelativePath}");
        Assert(File.Exists(saved.AbsolutePath), "original is missing");

        var expected = new[] { (384u, 384u), (640u, 640u) };
        var paths = CardDerivativePaths(sandbox.WebRoot, folder, stem);
        for (var index = 0; index < paths.Count; index++)
        {
            Assert(File.Exists(paths[index]), $"missing derivative {paths[index]}");
            using var image = new MagickImage(paths[index]);
            Assert(image.Format == MagickFormat.WebP, "derivative is not WebP");
            Assert((image.Width, image.Height) == expected[index],
                $"unexpected dimensions {image.Width}x{image.Height} for {paths[index]}");
        }

        var folderRoot = Path.Combine(sandbox.WebRoot, "images", folder);
        Assert(!Directory.Exists(Path.Combine(folderRoot, "v2", "720"))
               && !Directory.Exists(Path.Combine(folderRoot, "v2", "1280"))
               && !Directory.Exists(Path.Combine(folderRoot, "v2", "96")),
            "card images must not receive product-only derivatives");
        var allFiles = Directory.EnumerateFiles(folderRoot, "*", SearchOption.AllDirectories).ToArray();
        Assert(allFiles.Length == 3, $"expected original plus two derivatives, found {allFiles.Length}");
        Assert(!Directory.Exists(Path.Combine(sandbox.WebRoot, "images", "products")), "card upload touched products folder");
    }

    private async Task TestCardDeleteFamilyAsync()
    {
        using var sandbox = new Sandbox();
        var service = sandbox.CreateService();
        var saved = await SaveCardAsync(service, "categories", CreateImage(MagickFormat.Jpeg, 900, 1200), "delete.jpg", "Delete Category");
        var keep = await SaveCardAsync(service, "categories", CreateImage(MagickFormat.Jpeg, 900, 1200), "keep.jpg", "Keep Category");
        var stem = Path.GetFileNameWithoutExtension(saved.AbsolutePath);
        var paths = new[] { saved.AbsolutePath }.Concat(CardDerivativePaths(sandbox.WebRoot, "categories", stem)).ToArray();
        service.DeleteIfExists(saved.RelativePath);
        Assert(paths.All(path => !File.Exists(path)), "one or more category image-family files remain after deletion");
        var kept = new[] { keep.AbsolutePath }
            .Concat(CardDerivativePaths(sandbox.WebRoot, "categories", Path.GetFileNameWithoutExtension(keep.AbsolutePath)));
        Assert(kept.All(File.Exists), "deleting one category image removed another category's files");
    }

    private async Task TestCardFailureCleanupAsync()
    {
        using var sandbox = new Sandbox();
        var categoryDirectory = Path.Combine(sandbox.WebRoot, "images", "categories");
        Directory.CreateDirectory(Path.Combine(categoryDirectory, "v2"));
        await File.WriteAllTextAsync(Path.Combine(categoryDirectory, "v2", "640"), "blocks directory creation");
        var service = sandbox.CreateService();
        await AssertThrowsAsync(() => SaveCardAsync(service, "categories", CreateImage(MagickFormat.Jpeg, 1200, 1800), "failure.jpg", "Failure Test"));
        var leaked = Directory.EnumerateFiles(categoryDirectory, "*", SearchOption.AllDirectories)
            .Where(path => Path.GetFileName(path) != "640")
            .ToArray();
        Assert(leaked.Length == 0, $"partial files leaked: {string.Join(", ", leaked)}");
    }

    private async Task TestUnknownFolderHasNoDerivativesAsync()
    {
        using var sandbox = new Sandbox();
        var service = sandbox.CreateService();
        var saved = await SaveCardAsync(service, "misc", CreateImage(MagickFormat.Png, 800, 800), "misc.png", "Misc");
        var files = Directory.EnumerateFiles(Path.Combine(sandbox.WebRoot, "images", "misc"), "*", SearchOption.AllDirectories).ToArray();
        Assert(files.Length == 1 && files[0] == saved.AbsolutePath, "unexpected derivatives for an unknown folder");
        service.DeleteIfExists(saved.RelativePath);
        Assert(!File.Exists(saved.AbsolutePath), "unknown-folder original was not deleted");
    }

    private async Task TestTieredQualityAsync()
    {
        using var sandbox = new Sandbox();
        var service = sandbox.CreateService();
        var saved = await SaveAsync(service, CreateDetailedImage(MagickFormat.Jpeg, 1400, 1750), "detail.jpg", "Quality Test");
        var stem = Path.GetFileNameWithoutExtension(saved.AbsolutePath);
        var expected = new (uint Width, uint? Height, uint Quality)[]
        {
            (96, null, 80), (192, null, 80), (384, null, 82), (640, 800, 82), (720, null, 85), (1280, 1600, 85)
        };
        var paths = DerivativePaths(sandbox.WebRoot, stem);
        for (var index = 0; index < expected.Length; index++)
        {
            var (width, height, quality) = expected[index];
            var reference = Encode(saved.AbsolutePath, width, height, quality);
            Assert(File.ReadAllBytes(paths[index]).AsSpan().SequenceEqual(reference),
                $"{paths[index]} was not encoded from the original at quality {quality}");
        }
    }

    private async Task TestDeleteLegacyFamilyAsync()
    {
        using var sandbox = new Sandbox();
        var service = sandbox.CreateService();
        var saved = await SaveAsync(service, CreateImage(MagickFormat.Jpeg, 800, 1000), "legacy.jpg", "Legacy Test");
        var stem = Path.GetFileNameWithoutExtension(saved.AbsolutePath);
        var legacy = LegacyDerivativePaths(sandbox.WebRoot, "products", stem);
        foreach (var path in legacy) WriteFile(path, [1, 2, 3]);
        service.DeleteIfExists(saved.RelativePath);
        Assert(legacy.All(path => !File.Exists(path)), "legacy derivatives remain after deletion");
        Assert(DerivativePaths(sandbox.WebRoot, stem).All(path => !File.Exists(path)), "v2 derivatives remain after deletion");
    }

    private async Task TestRegenerationDryRunAsync()
    {
        using var sandbox = new Sandbox();
        WriteFile(Path.Combine(sandbox.WebRoot, "images", "products", "shirt-a.jpg"), CreateDetailedImage(MagickFormat.Jpeg, 900, 1200));
        WriteFile(Path.Combine(sandbox.WebRoot, "images", "categories", "cover-a.png"), CreateImage(MagickFormat.Png, 800, 800));
        var service = sandbox.CreateService();
        var report = await service.RegenerateDerivativesAsync(dryRun: true, maxImages: 25);
        Assert(report.DryRun && report.OriginalsFound == 2 && report.Remaining == 2 && report.Regenerated == 0,
            $"unexpected dry-run report: {report}");
        Assert(report.Pending.SequenceEqual(["/images/products/shirt-a.jpg", "/images/categories/cover-a.png"])
               || report.Pending.SequenceEqual(["/images/categories/cover-a.png", "/images/products/shirt-a.jpg"]),
            "dry run did not list the pending originals");
        Assert(!Directory.Exists(Path.Combine(sandbox.WebRoot, "images", "products", "v2"))
               && !Directory.Exists(Path.Combine(sandbox.WebRoot, "images", "categories", "v2")),
            "dry run wrote files");
    }

    private async Task TestRegenerationBuildsFromOriginalsAsync()
    {
        using var sandbox = new Sandbox();
        var product = WriteFile(Path.Combine(sandbox.WebRoot, "images", "products", "shirt-a.jpg"), CreateDetailedImage(MagickFormat.Jpeg, 1200, 1500));
        var category = WriteFile(Path.Combine(sandbox.WebRoot, "images", "categories", "cover-a.webp"), CreateDetailedImage(MagickFormat.WebP, 1000, 1000));
        var legacy = LegacyDerivativePaths(sandbox.WebRoot, "products", "shirt-a")
            .Select(path => WriteFile(path, CreateImage(MagickFormat.WebP, 64, 80)))
            .ToList();
        var before = new[] { product, category }.Concat(legacy).ToDictionary(path => path, Hash);
        var service = sandbox.CreateService();

        var report = await service.RegenerateDerivativesAsync(dryRun: false, maxImages: 25);
        Assert(report.Regenerated == 2 && report.Remaining == 0 && report.Failed == 0 && report.AlreadyComplete == 0,
            $"unexpected report: {report}");
        Assert(report.BytesWritten > 0 && report.CurrentDerivativeBytes == report.BytesWritten, "byte totals are inconsistent");
        Assert(before.All(entry => Hash(entry.Key) == entry.Value), "an original or legacy derivative changed");

        var productPaths = DerivativePaths(sandbox.WebRoot, "shirt-a");
        Assert(productPaths.All(File.Exists), "missing product v2 derivatives");
        Assert(File.ReadAllBytes(productPaths[4]).AsSpan().SequenceEqual(Encode(product, 720, null, 85)),
            "720 derivative was not encoded from the original");
        Assert(CardDerivativePaths(sandbox.WebRoot, "categories", "cover-a").All(File.Exists), "missing category v2 derivatives");
        Assert(!Directory.EnumerateFiles(sandbox.WebRoot, ".upload-*", SearchOption.AllDirectories).Any(), "temporary files leaked");

        var again = await service.RegenerateDerivativesAsync(dryRun: false, maxImages: 25);
        Assert(again.Regenerated == 0 && again.AlreadyComplete == 2 && again.BytesWritten == 0, $"second run was not a no-op: {again}");
    }

    private async Task TestRegenerationKeepsExistingFilesAsync()
    {
        using var sandbox = new Sandbox();
        WriteFile(Path.Combine(sandbox.WebRoot, "images", "products", "shirt-a.jpg"), CreateDetailedImage(MagickFormat.Jpeg, 900, 1200));
        var existing = WriteFile(Path.Combine(sandbox.WebRoot, "images", "products", "v2", "384", "shirt-a.webp"), [7, 7, 7]);
        var service = sandbox.CreateService();
        var report = await service.RegenerateDerivativesAsync(dryRun: false, maxImages: 25);
        Assert(report.Regenerated == 1, $"unexpected report: {report}");
        Assert(File.ReadAllBytes(existing).SequenceEqual(new byte[] { 7, 7, 7 }), "an existing v2 file was rewritten");
        Assert(DerivativePaths(sandbox.WebRoot, "shirt-a").All(File.Exists), "missing derivatives were not filled in");
    }

    private async Task TestRegenerationBatchesAndFailuresAsync()
    {
        using var sandbox = new Sandbox();
        var products = Path.Combine(sandbox.WebRoot, "images", "products");
        WriteFile(Path.Combine(products, "a-broken.jpg"), "not an image"u8.ToArray());
        foreach (var name in new[] { "b.jpg", "c.jpg", "d.jpg" })
        {
            WriteFile(Path.Combine(products, name), CreateImage(MagickFormat.Jpeg, 500, 600));
        }
        WriteFile(Path.Combine(products, ".upload-abc.tmp.jpg"), CreateImage(MagickFormat.Jpeg, 50, 60));
        WriteFile(Path.Combine(products, "notes.txt"), "ignored"u8.ToArray());
        var service = sandbox.CreateService();

        var first = await service.RegenerateDerivativesAsync(dryRun: false, maxImages: 2);
        Assert(first.OriginalsFound == 4, $"temporary or non-image files were treated as originals: {first}");
        Assert(first.Failed == 1 && first.Regenerated == 1 && first.Remaining == 3, $"batch limit not respected: {first}");
        Assert(first.Failures[0].Original == "/images/products/a-broken.jpg", "the broken original was not reported");

        var second = await service.RegenerateDerivativesAsync(dryRun: false, maxImages: 25);
        Assert(second.Regenerated == 2 && second.Failed == 1 && second.Remaining == 1, $"unexpected second batch: {second}");
        Assert(!Directory.Exists(Path.Combine(products, "v2", "96"))
               || !File.Exists(Path.Combine(products, "v2", "96", "a-broken.webp")), "derivative written for a broken original");
    }

    private async Task TestHttpExistingVariantAsync()
    {
        using var sandbox = new Sandbox();
        var v2 = WriteFile(Path.Combine(sandbox.WebRoot, "images", "products", "v2", "192", "shirt-a.webp"), CreateImage(MagickFormat.WebP, 192, 240));
        WriteFile(Path.Combine(sandbox.WebRoot, "images", "products", "responsive", "384", "shirt-a.webp"), CreateImage(MagickFormat.WebP, 384, 480));
        await using var server = await ImageServer.StartAsync(sandbox.WebRoot);
        using var response = await server.Client.GetAsync("/images/products/v2/192/shirt-a.webp");
        Assert(response.IsSuccessStatusCode, $"status {(int)response.StatusCode}");
        Assert((await response.Content.ReadAsByteArrayAsync()).SequenceEqual(File.ReadAllBytes(v2)), "did not serve the v2 file");
        Assert(response.Headers.CacheControl?.ToString() == "public, max-age=31536000, immutable", $"cache-control {response.Headers.CacheControl}");
    }

    private async Task TestHttpLegacyStandInAsync()
    {
        using var sandbox = new Sandbox();
        var products = Path.Combine(sandbox.WebRoot, "images", "products");
        var legacy384 = WriteFile(Path.Combine(products, "responsive", "384", "shirt-a.webp"), CreateImage(MagickFormat.WebP, 384, 480));
        var legacy640 = WriteFile(Path.Combine(products, "thumbnails", "shirt-a.webp"), CreateImage(MagickFormat.WebP, 640, 800));
        var legacy720 = WriteFile(Path.Combine(products, "responsive", "720", "shirt-a.webp"), CreateImage(MagickFormat.WebP, 720, 900));
        var optimized = WriteFile(Path.Combine(products, "optimized", "shirt-a.webp"), CreateImage(MagickFormat.WebP, 1280, 1600));
        var categoryThumb = WriteFile(Path.Combine(sandbox.WebRoot, "images", "categories", "thumbnails", "cover-a.webp"), CreateImage(MagickFormat.WebP, 640, 640));
        await using var server = await ImageServer.StartAsync(sandbox.WebRoot);

        foreach (var (url, expected) in new[]
                 {
                     ("/images/products/v2/96/shirt-a.webp", legacy384),
                     ("/images/products/v2/192/shirt-a.webp", legacy384),
                     ("/images/products/v2/384/shirt-a.webp", legacy384),
                     ("/images/products/v2/640/shirt-a.webp", legacy640),
                     ("/images/products/v2/720/shirt-a.webp", legacy720),
                     ("/images/products/v2/1280/shirt-a.webp", optimized),
                     ("/images/categories/v2/640/cover-a.webp", categoryThumb)
                 })
        {
            using var response = await server.Client.GetAsync(url);
            Assert(response.IsSuccessStatusCode, $"{url}: status {(int)response.StatusCode}");
            Assert((await response.Content.ReadAsByteArrayAsync()).SequenceEqual(File.ReadAllBytes(expected)), $"{url}: wrong stand-in");
            Assert(response.Headers.CacheControl?.ToString() == "public, max-age=300", $"{url}: stand-in cached as {response.Headers.CacheControl}");
            Assert(response.Content.Headers.ContentType?.MediaType == "image/webp", $"{url}: content type {response.Content.Headers.ContentType}");
        }
    }

    private async Task TestHttpOriginalStandInAsync()
    {
        using var sandbox = new Sandbox();
        var original = WriteFile(Path.Combine(sandbox.WebRoot, "images", "products", "shirt-b.jpg"), CreateImage(MagickFormat.Jpeg, 500, 600));
        await using var server = await ImageServer.StartAsync(sandbox.WebRoot);
        using var response = await server.Client.GetAsync("/images/products/v2/192/shirt-b.webp");
        Assert(response.IsSuccessStatusCode, $"status {(int)response.StatusCode}");
        Assert((await response.Content.ReadAsByteArrayAsync()).SequenceEqual(File.ReadAllBytes(original)), "did not serve the original");
        Assert(response.Headers.CacheControl?.ToString() == "public, max-age=300", $"cache-control {response.Headers.CacheControl}");
    }

    private async Task TestHttpNotFoundAsync()
    {
        using var sandbox = new Sandbox();
        WriteFile(Path.Combine(sandbox.WebRoot, "images", "products", "responsive", "384", "shirt-a.webp"), CreateImage(MagickFormat.WebP, 384, 480));
        WriteFile(Path.Combine(sandbox.WebRoot, "secret.webp"), [1]);
        await using var server = await ImageServer.StartAsync(sandbox.WebRoot);
        foreach (var url in new[]
                 {
                     "/images/products/v2/192/missing.webp",
                     "/images/products/v2/500/shirt-a.webp",
                     "/images/products/v2/192/..%2F..%2F..%2Fsecret.webp",
                     "/images/misc/v2/192/shirt-a.webp"
                 })
        {
            using var response = await server.Client.GetAsync(url);
            Assert((int)response.StatusCode == 404, $"{url}: expected 404, got {(int)response.StatusCode}");
        }
    }

    private sealed class ImageServer : IAsyncDisposable
    {
        private readonly WebApplication _app;

        private ImageServer(WebApplication app, HttpClient client)
        {
            _app = app;
            Client = client;
        }

        public HttpClient Client { get; }

        // Same middleware order and static-file options as Program.cs.
        public static async Task<ImageServer> StartAsync(string webRoot)
        {
            var builder = WebApplication.CreateBuilder(new WebApplicationOptions { WebRootPath = webRoot, ContentRootPath = Path.GetDirectoryName(webRoot) });
            builder.WebHost.UseUrls("http://127.0.0.1:0");
            builder.Logging.ClearProviders();
            var app = builder.Build();
            app.UseMiddleware<ImageVariantFallbackMiddleware>();
            app.UseStaticFiles(new StaticFileOptions { OnPrepareResponse = ImageVariantFallbackMiddleware.ApplyImageCaching });
            await app.StartAsync();
            return new ImageServer(app, new HttpClient { BaseAddress = new Uri(app.Urls.First()) });
        }

        public async ValueTask DisposeAsync()
        {
            Client.Dispose();
            await _app.StopAsync();
            await _app.DisposeAsync();
        }
    }

    private async Task RunAsync(string name, Func<Task> test)
    {
        try
        {
            await test();
            _passed++;
            Console.WriteLine($"PASS {name}");
        }
        catch (Exception error)
        {
            Console.Error.WriteLine($"FAIL {name}: {error}");
            Environment.ExitCode = 1;
            throw;
        }
    }

    private static async Task<StoredImageFile> SaveAsync(CatalogImageStorageService service, byte[] bytes, string fileName, string prefix)
    {
        using var stream = new MemoryStream(bytes);
        var file = new FormFile(stream, 0, bytes.Length, "Images", fileName);
        return await service.SaveProductImageAsync(file, prefix);
    }

    private static async Task<StoredImageFile> SaveCardAsync(CatalogImageStorageService service, string folder, byte[] bytes, string fileName, string prefix)
    {
        using var stream = new MemoryStream(bytes);
        var file = new FormFile(stream, 0, bytes.Length, "Image", fileName);
        return await service.SaveImageAsync(file, folder, prefix);
    }

    private static byte[] CreateImage(MagickFormat format, uint width, uint height)
    {
        using var image = new MagickImage(MagickColors.DarkOrange, width, height) { Format = format, Quality = 92 };
        return image.ToByteArray();
    }

    private static readonly uint[] ProductWidths = [96, 192, 384, 640, 720, 1280];
    private static readonly uint[] CardWidths = [384, 640];

    private static List<string> DerivativePaths(string webRoot, string stem) =>
        ProductWidths.Select(width => Path.Combine(webRoot, "images", "products", "v2", width.ToString(), $"{stem}.webp")).ToList();

    private static List<string> CardDerivativePaths(string webRoot, string folder, string stem) =>
        CardWidths.Select(width => Path.Combine(webRoot, "images", folder, "v2", width.ToString(), $"{stem}.webp")).ToList();

    private static List<string> LegacyDerivativePaths(string webRoot, string folder, string stem) =>
        (folder == "products"
            ? new[] { Path.Combine("responsive", "384"), "thumbnails", Path.Combine("responsive", "720"), "optimized" }
            : new[] { Path.Combine("responsive", "384"), "thumbnails" })
        .Select(directory => Path.Combine(webRoot, "images", folder, directory, $"{stem}.webp"))
        .ToList();

    private static byte[] CreateDetailedImage(MagickFormat format, uint width, uint height)
    {
        using var image = new MagickImage("plasma:fractal", width, height);
        image.Format = format;
        image.Quality = 92;
        return image.ToByteArray();
    }

    private static string WriteFile(string path, byte[] bytes)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllBytes(path, bytes);
        return path;
    }

    private static string Hash(string path) => Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(File.ReadAllBytes(path)));

    private static byte[] Encode(string originalPath, uint width, uint? height, uint quality)
    {
        using var image = new MagickImage(originalPath);
        image.AutoOrient();
        if (image.Width > width || (height.HasValue && image.Height > height.Value))
        {
            image.Resize(new MagickGeometry(width, height ?? 0) { IgnoreAspectRatio = false });
        }
        image.Strip();
        image.Format = MagickFormat.WebP;
        image.Quality = quality;
        return image.ToByteArray();
    }

    private static async Task AssertThrowsAsync(Func<Task> action)
    {
        try
        {
            await action();
        }
        catch
        {
            return;
        }
        throw new Exception("Expected operation to throw.");
    }

    private static void Assert(bool condition, string message)
    {
        if (!condition) throw new Exception(message);
    }

    private sealed class Sandbox : IDisposable
    {
        public Sandbox()
        {
            Root = Path.Combine(Path.GetTempPath(), $"marketify-image-tests-{Guid.NewGuid():N}");
            WebRoot = Path.Combine(Root, "wwwroot");
            Directory.CreateDirectory(WebRoot);
        }

        public string Root { get; }
        public string WebRoot { get; }

        public CatalogImageStorageService CreateService() => new(new TestWebHostEnvironment
        {
            ContentRootPath = Root,
            WebRootPath = WebRoot
        });

        public void Dispose()
        {
            if (Directory.Exists(Root)) Directory.Delete(Root, true);
        }
    }

    private sealed class TestWebHostEnvironment : IWebHostEnvironment
    {
        public string ApplicationName { get; set; } = "Marketify.ImagePipeline.Tests";
        public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
        public string WebRootPath { get; set; } = string.Empty;
        public string EnvironmentName { get; set; } = "Testing";
        public string ContentRootPath { get; set; } = string.Empty;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
