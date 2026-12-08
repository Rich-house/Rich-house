using System.Text.RegularExpressions;
using Microsoft.AspNetCore.StaticFiles;

namespace Marketify.Middleware;

/*
 * Serves a stand-in when a v2 image derivative (images/<folder>/v2/<width>/<stem>.webp) does not
 * exist yet, for example before regeneration has reached it. Instead of a 404, which would make
 * the browser start a second request, the same response carries the closest legacy derivative,
 * or failing that the original upload. Stand-ins are cached only briefly, so browsers pick up the
 * real v2 file once it exists. Existing v2 files are untouched and keep their long-lived caching.
 */
public sealed partial class ImageVariantFallbackMiddleware(RequestDelegate next, IWebHostEnvironment environment)
{
    public const string ImmutableCacheControl = "public,max-age=31536000,immutable";
    public const string StandInCacheControl = "public,max-age=300";
    public const string StandInItemKey = "ImageVariantStandIn";

    private static readonly string[] OriginalExtensions = [".jpg", ".jpeg", ".png", ".webp"];

    private readonly RequestDelegate _next = next;
    private readonly IWebHostEnvironment _environment = environment;

    public Task InvokeAsync(HttpContext context)
    {
        if ((HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method))
            && context.Request.Path.StartsWithSegments("/images")
            && ResolveStandInPath(_environment.WebRootPath, context.Request.Path.Value) is { } standIn)
        {
            context.Items[StandInItemKey] = true;
            context.Request.Path = standIn;
        }

        return _next(context);
    }

    /// <summary>
    /// Static-file caching: catalogue images are immutable for a year, stand-ins only briefly.
    /// </summary>
    public static void ApplyImageCaching(StaticFileResponseContext context)
    {
        var httpContext = context.Context;
        if (httpContext.Items.ContainsKey(StandInItemKey))
        {
            httpContext.Response.Headers.CacheControl = StandInCacheControl;
        }
        else if (httpContext.Request.Path.StartsWithSegments("/images")
                 || httpContext.Request.Path.StartsWithSegments("/catalog"))
        {
            httpContext.Response.Headers.CacheControl = ImmutableCacheControl;
        }
    }

    /// <summary>
    /// For a missing v2 derivative, the web path of the file to serve in its place; otherwise null
    /// (the v2 file exists, the path is not a v2 derivative, or nothing suitable exists).
    /// </summary>
    public static string? ResolveStandInPath(string? webRootPath, string? requestPath)
    {
        if (string.IsNullOrEmpty(webRootPath) || string.IsNullOrEmpty(requestPath))
        {
            return null;
        }

        var match = VariantPathPattern().Match(requestPath);
        if (!match.Success)
        {
            return null;
        }

        var folder = match.Groups["folder"].Value.ToLowerInvariant();
        var width = int.Parse(match.Groups["width"].Value);
        var stem = match.Groups["stem"].Value;
        var folderPath = Path.Combine(webRootPath, "images", folder);

        if (File.Exists(Path.Combine(folderPath, "v2", width.ToString(), $"{stem}.webp")))
        {
            return null;
        }

        var legacyDirectory = LegacyDirectoryFor(folder, width);
        if (legacyDirectory is not null
            && File.Exists(Path.Combine(folderPath, legacyDirectory, $"{stem}.webp")))
        {
            return $"/images/{folder}/{legacyDirectory.Replace('\\', '/')}/{stem}.webp";
        }

        foreach (var extension in OriginalExtensions)
        {
            if (File.Exists(Path.Combine(folderPath, $"{stem}{extension}")))
            {
                return $"/images/{folder}/{stem}{extension}";
            }
        }

        return null;
    }

    // The legacy derivative closest to each v2 width (never smaller, except 1280 -> optimized).
    private static string? LegacyDirectoryFor(string folder, int width) => (folder, width) switch
    {
        (_, <= 384) => Path.Combine("responsive", "384"),
        (_, <= 640) => "thumbnails",
        ("products", <= 720) => Path.Combine("responsive", "720"),
        ("products", _) => "optimized",
        _ => "thumbnails"
    };

    // Stems are file names produced by the upload pipeline: no separators, dots or traversal.
    [GeneratedRegex(@"^/images/(?<folder>products|categories|offers)/v2/(?<width>96|192|384|640|720|1280)/(?<stem>[A-Za-z0-9_-]+)\.webp$",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex VariantPathPattern();
}
