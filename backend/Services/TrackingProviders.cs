using System.Text.RegularExpressions;

namespace Marketify.Services;

/// <summary>Known providers and the exact identifier format each one accepts.</summary>
public static class TrackingProviders
{
    public const string MetaPixel = "metaPixel";
    public const string Ga4 = "ga4";
    public const string Gtm = "gtm";
    public const string GoogleAds = "googleAds";

    public static readonly IReadOnlyList<string> All = [MetaPixel, Ga4, Gtm, GoogleAds];

    private static readonly Regex MetaPixelId = new(@"^\d{10,20}$", RegexOptions.Compiled | RegexOptions.CultureInvariant);
    private static readonly Regex Ga4Id = new(@"^G-[A-Z0-9]{6,20}$", RegexOptions.Compiled | RegexOptions.CultureInvariant);
    private static readonly Regex GtmId = new(@"^GTM-[A-Z0-9]{4,20}$", RegexOptions.Compiled | RegexOptions.CultureInvariant);
    private static readonly Regex GoogleAdsId = new(@"^AW-\d{6,20}$", RegexOptions.Compiled | RegexOptions.CultureInvariant);
    private static readonly Regex GoogleAdsLabel = new(@"^[A-Za-z0-9_-]{6,64}$", RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public static bool IsKnown(string? provider) =>
        provider is not null && All.Contains(provider, StringComparer.Ordinal);

    public static bool IsValidPrimaryId(string provider, string? id)
    {
        if (string.IsNullOrEmpty(id))
        {
            return false;
        }

        return provider switch
        {
            MetaPixel => MetaPixelId.IsMatch(id),
            Ga4 => Ga4Id.IsMatch(id),
            Gtm => GtmId.IsMatch(id),
            GoogleAds => GoogleAdsId.IsMatch(id),
            _ => false,
        };
    }

    public static bool IsValidSecondaryValue(string provider, string? value) =>
        provider == GoogleAds && value is not null && GoogleAdsLabel.IsMatch(value);

    public static string PrimaryIdHint(string provider) => provider switch
    {
        MetaPixel => "10 to 20 digits, for example 1474533898197209",
        Ga4 => "G- followed by letters and digits, for example G-ABC123XYZ9",
        Gtm => "GTM- followed by letters and digits, for example GTM-ABC123",
        GoogleAds => "AW- followed by digits, for example AW-1234567890",
        _ => "unknown provider",
    };
}
