using Marketify.Contracts.Tracking;
using Marketify.Roles;
using Marketify.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace Marketify.Controllers;

/// <summary>Public, read-only runtime configuration for the storefront. Never returns secrets.</summary>
[Route("api/tracking")]
[ApiController]
[AllowAnonymous]
public class TrackingConfigController(ITrackingSettingsService trackingSettings) : ControllerBase
{
    private readonly ITrackingSettingsService _trackingSettings = trackingSettings;

    [HttpGet("config")]
    public async Task<ActionResult<PublicTrackingConfigDto>> GetPublicConfig(CancellationToken cancellationToken)
    {
        // Short cache: an admin change reaches visitors within a minute.
        Response.Headers.CacheControl = "public, max-age=60";
        return Ok(await _trackingSettings.GetPublicAsync(cancellationToken));
    }
}

/// <summary>Admin-only management of advertising and analytics integrations.</summary>
[Route("api/admin/tracking")]
[ApiController]
[Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme, Roles = $"{AppRoles.Admin},{AppRoles.SuperAdmin}")]
public class AdminTrackingController(ITrackingSettingsService trackingSettings) : ControllerBase
{
    private readonly ITrackingSettingsService _trackingSettings = trackingSettings;

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<TrackingIntegrationDto>>> GetAll(CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "no-store";
        return Ok(await _trackingSettings.GetAllAsync(cancellationToken));
    }

    [HttpPut("{provider}")]
    public async Task<ActionResult<TrackingIntegrationDto>> Update(
        string provider,
        [FromBody] UpdateTrackingIntegrationRequest request,
        CancellationToken cancellationToken)
    {
        var actor = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "unknown";

        try
        {
            var result = await _trackingSettings.UpdateAsync(provider, request, actor, cancellationToken);
            return result is null ? NotFound() : Ok(result);
        }
        catch (TrackingValidationException ex)
        {
            return ValidationProblem(new ValidationProblemDetails(ex.Errors) { Status = StatusCodes.Status400BadRequest });
        }
    }

    [HttpGet("audit")]
    public async Task<ActionResult<IReadOnlyList<TrackingAuditEntryDto>>> GetAudit([FromQuery] int take = 20, CancellationToken cancellationToken = default)
    {
        Response.Headers.CacheControl = "no-store";
        return Ok(await _trackingSettings.GetAuditAsync(take, cancellationToken));
    }
}
