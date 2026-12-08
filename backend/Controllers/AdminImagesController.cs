using Marketify.Roles;
using Marketify.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Marketify.Controllers;

/// <summary>
/// One-off maintenance for stored catalogue images. Builds the current (v2) WebP derivatives
/// from each stored original. It never edits product records, originals or existing derivatives.
/// </summary>
[Route("api/admin/images")]
[ApiController]
[Authorize(AuthenticationSchemes = JwtBearerDefaults.AuthenticationScheme, Roles = AppRoles.SuperAdmin)]
public class AdminImagesController(CatalogImageStorageService imageStorage) : ControllerBase
{
    private const int MaxBatchSize = 25;

    private readonly CatalogImageStorageService _imageStorage = imageStorage;

    /// <summary>
    /// Dry run by default: reports what is missing without writing anything. With dryRun=false,
    /// builds the missing derivatives for at most batchSize originals; call again until Remaining is 0.
    /// </summary>
    [HttpPost("regenerate-derivatives")]
    public async Task<ActionResult<DerivativeRegenerationReport>> RegenerateDerivatives(
        [FromQuery] bool dryRun = true,
        [FromQuery] int batchSize = 5,
        CancellationToken cancellationToken = default)
    {
        if (batchSize < 1 || batchSize > MaxBatchSize)
        {
            return BadRequest($"batchSize must be between 1 and {MaxBatchSize}.");
        }

        try
        {
            return Ok(await _imageStorage.RegenerateDerivativesAsync(dryRun, batchSize, cancellationToken));
        }
        catch (DerivativeRegenerationBusyException error)
        {
            return Conflict(error.Message);
        }
    }
}
