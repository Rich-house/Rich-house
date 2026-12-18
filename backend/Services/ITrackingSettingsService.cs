using Marketify.Contracts.Tracking;

namespace Marketify.Services;

public interface ITrackingSettingsService
{
    Task<IReadOnlyList<TrackingIntegrationDto>> GetAllAsync(CancellationToken cancellationToken);

    /// <summary>Validates, saves and audits a change atomically. Returns null for an unknown provider.</summary>
    Task<TrackingIntegrationDto?> UpdateAsync(
        string provider,
        UpdateTrackingIntegrationRequest request,
        string actor,
        CancellationToken cancellationToken);

    Task<PublicTrackingConfigDto> GetPublicAsync(CancellationToken cancellationToken);

    Task<IReadOnlyList<TrackingAuditEntryDto>> GetAuditAsync(int take, CancellationToken cancellationToken);
}

/// <summary>Thrown for invalid input; carries field-level messages for a 400 response.</summary>
public sealed class TrackingValidationException(IDictionary<string, string[]> errors)
    : Exception("The tracking settings are not valid.")
{
    public IDictionary<string, string[]> Errors { get; } = errors;
}
