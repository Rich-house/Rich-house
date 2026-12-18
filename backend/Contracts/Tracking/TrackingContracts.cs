namespace Marketify.Contracts.Tracking;

/// <summary>Admin view of one integration.</summary>
public sealed record TrackingIntegrationDto(
    string Provider,
    bool IsEnabled,
    string? PrimaryId,
    string? SecondaryValue,
    bool IsConfigured,
    DateTimeOffset UpdatedAt,
    string? UpdatedBy);

public sealed record UpdateTrackingIntegrationRequest(
    bool IsEnabled,
    string? PrimaryId,
    string? SecondaryValue);

public sealed record TrackingAuditEntryDto(
    int Id,
    string Provider,
    bool OldEnabled,
    bool NewEnabled,
    string? OldPrimaryId,
    string? NewPrimaryId,
    string? OldSecondaryValue,
    string? NewSecondaryValue,
    string ChangedBy,
    DateTimeOffset ChangedAt);

/// <summary>
/// What the storefront may read. Same shape as the storefront's static fallback. A provider that is
/// switched off or not configured is returned as disabled with no identifiers at all.
/// </summary>
public sealed record PublicTrackingConfigDto(
    PublicMetaPixel MetaPixel,
    PublicGa4 Ga4,
    PublicGtm Gtm,
    PublicGoogleAds GoogleAds);

public sealed record PublicMetaPixel(bool Enabled, string PixelId);
public sealed record PublicGa4(bool Enabled, string MeasurementId);
public sealed record PublicGtm(bool Enabled, string ContainerId);
public sealed record PublicGoogleAds(bool Enabled, string ConversionId, string WhatsappLeadLabel);
