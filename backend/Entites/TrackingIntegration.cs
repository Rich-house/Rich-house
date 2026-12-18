namespace Marketify.Entites
{
    /// <summary>
    /// One advertising / analytics integration (Meta Pixel, GA4, GTM, Google Ads). Only public,
    /// client-side identifiers live here. Server secrets (for example a Conversions API token)
    /// must never be stored in this table.
    /// </summary>
    public class TrackingIntegration
    {
        /// <summary>Stable provider key: metaPixel, ga4, gtm or googleAds.</summary>
        public string Provider { get; set; } = string.Empty;
        public bool IsEnabled { get; set; }
        /// <summary>Pixel ID, measurement ID, container ID or Google Ads conversion ID.</summary>
        public string? PrimaryId { get; set; }
        /// <summary>Google Ads conversion label (other providers leave it empty).</summary>
        public string? SecondaryValue { get; set; }
        public DateTimeOffset UpdatedAt { get; set; }
        public string? UpdatedBy { get; set; }
    }

    /// <summary>Append-only record of every change made to a tracking integration.</summary>
    public class TrackingAuditEntry
    {
        public int Id { get; set; }
        public string Provider { get; set; } = string.Empty;
        public bool OldEnabled { get; set; }
        public bool NewEnabled { get; set; }
        public string? OldPrimaryId { get; set; }
        public string? NewPrimaryId { get; set; }
        public string? OldSecondaryValue { get; set; }
        public string? NewSecondaryValue { get; set; }
        public string ChangedBy { get; set; } = string.Empty;
        public DateTimeOffset ChangedAt { get; set; }
    }
}
