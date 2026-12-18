using Marketify.Contracts.Tracking;
using Marketify.Date;
using Marketify.Entites;
using Microsoft.EntityFrameworkCore;

namespace Marketify.Services;

public sealed class TrackingSettingsService(ApplicationDbContext context) : ITrackingSettingsService
{
    private readonly ApplicationDbContext _context = context;

    public async Task<IReadOnlyList<TrackingIntegrationDto>> GetAllAsync(CancellationToken cancellationToken)
    {
        var rows = await _context.TrackingIntegrations.AsNoTracking().ToListAsync(cancellationToken);

        // Always return all four providers, in a stable order, even if a row is missing.
        return TrackingProviders.All
            .Select(provider => ToDto(rows.FirstOrDefault(row => row.Provider == provider) ?? Empty(provider)))
            .ToList();
    }

    public async Task<TrackingIntegrationDto?> UpdateAsync(
        string provider,
        UpdateTrackingIntegrationRequest request,
        string actor,
        CancellationToken cancellationToken)
    {
        if (!TrackingProviders.IsKnown(provider))
        {
            return null;
        }

        var primaryId = Normalize(request.PrimaryId);
        var secondary = provider == TrackingProviders.GoogleAds ? Normalize(request.SecondaryValue) : null;
        Validate(provider, request.IsEnabled, primaryId, Normalize(request.SecondaryValue));

        var row = await _context.TrackingIntegrations.FirstOrDefaultAsync(item => item.Provider == provider, cancellationToken);
        var isNew = row is null;
        row ??= Empty(provider);

        var changed = isNew
            || row.IsEnabled != request.IsEnabled
            || !string.Equals(row.PrimaryId, primaryId, StringComparison.Ordinal)
            || !string.Equals(row.SecondaryValue, secondary, StringComparison.Ordinal);

        if (!changed)
        {
            return ToDto(row);
        }

        var now = DateTimeOffset.UtcNow;
        _context.TrackingAuditEntries.Add(new TrackingAuditEntry
        {
            Provider = provider,
            OldEnabled = row.IsEnabled,
            NewEnabled = request.IsEnabled,
            OldPrimaryId = row.PrimaryId,
            NewPrimaryId = primaryId,
            OldSecondaryValue = row.SecondaryValue,
            NewSecondaryValue = secondary,
            ChangedBy = string.IsNullOrWhiteSpace(actor) ? "unknown" : actor,
            ChangedAt = now,
        });

        row.IsEnabled = request.IsEnabled;
        row.PrimaryId = primaryId;
        row.SecondaryValue = secondary;
        row.UpdatedAt = now;
        row.UpdatedBy = string.IsNullOrWhiteSpace(actor) ? "unknown" : actor;

        if (isNew)
        {
            _context.TrackingIntegrations.Add(row);
        }

        // One SaveChanges is one transaction: the setting and its audit record never diverge.
        await _context.SaveChangesAsync(cancellationToken);
        return ToDto(row);
    }

    public async Task<PublicTrackingConfigDto> GetPublicAsync(CancellationToken cancellationToken)
    {
        var rows = await _context.TrackingIntegrations.AsNoTracking().ToListAsync(cancellationToken);

        TrackingIntegration? Live(string provider)
        {
            var row = rows.FirstOrDefault(item => item.Provider == provider);
            return row is { IsEnabled: true } && TrackingProviders.IsValidPrimaryId(provider, row.PrimaryId) ? row : null;
        }

        var meta = Live(TrackingProviders.MetaPixel);
        var ga4 = Live(TrackingProviders.Ga4);
        var gtm = Live(TrackingProviders.Gtm);
        var ads = Live(TrackingProviders.GoogleAds);
        var label = ads is not null && TrackingProviders.IsValidSecondaryValue(TrackingProviders.GoogleAds, ads.SecondaryValue)
            ? ads.SecondaryValue!
            : string.Empty;

        // Providers that are off or not configured are returned without any identifier.
        return new PublicTrackingConfigDto(
            new PublicMetaPixel(meta is not null, meta?.PrimaryId ?? string.Empty),
            new PublicGa4(ga4 is not null, ga4?.PrimaryId ?? string.Empty),
            new PublicGtm(gtm is not null, gtm?.PrimaryId ?? string.Empty),
            new PublicGoogleAds(ads is not null, ads?.PrimaryId ?? string.Empty, label));
    }

    public async Task<IReadOnlyList<TrackingAuditEntryDto>> GetAuditAsync(int take, CancellationToken cancellationToken)
    {
        take = Math.Clamp(take, 1, 100);
        var entries = await _context.TrackingAuditEntries.AsNoTracking()
            .OrderByDescending(entry => entry.ChangedAt)
            .ThenByDescending(entry => entry.Id)
            .Take(take)
            .ToListAsync(cancellationToken);

        return entries.Select(entry => new TrackingAuditEntryDto(
            entry.Id, entry.Provider, entry.OldEnabled, entry.NewEnabled, entry.OldPrimaryId, entry.NewPrimaryId,
            entry.OldSecondaryValue, entry.NewSecondaryValue, entry.ChangedBy, entry.ChangedAt)).ToList();
    }

    private static void Validate(string provider, bool enabled, string? primaryId, string? secondary)
    {
        var errors = new Dictionary<string, string[]>();

        if (primaryId is null)
        {
            if (enabled)
            {
                errors["primaryId"] = ["Enter the ID before switching this integration on."];
            }
        }
        else if (!TrackingProviders.IsValidPrimaryId(provider, primaryId))
        {
            errors["primaryId"] = [$"The ID format is not valid: {TrackingProviders.PrimaryIdHint(provider)}."];
        }

        if (secondary is not null)
        {
            if (provider != TrackingProviders.GoogleAds)
            {
                errors["secondaryValue"] = ["This provider does not use a conversion label."];
            }
            else if (!TrackingProviders.IsValidSecondaryValue(provider, secondary))
            {
                errors["secondaryValue"] = ["The conversion label must be 6 to 64 letters, digits, hyphens or underscores."];
            }
        }

        if (errors.Count > 0)
        {
            throw new TrackingValidationException(errors);
        }
    }

    private static string? Normalize(string? value)
    {
        var trimmed = value?.Trim();
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }

    private static TrackingIntegration Empty(string provider) => new()
    {
        Provider = provider,
        UpdatedAt = DateTimeOffset.UtcNow,
    };

    private static TrackingIntegrationDto ToDto(TrackingIntegration row) => new(
        row.Provider,
        row.IsEnabled,
        row.PrimaryId,
        row.SecondaryValue,
        TrackingProviders.IsValidPrimaryId(row.Provider, row.PrimaryId),
        row.UpdatedAt,
        row.UpdatedBy);
}
