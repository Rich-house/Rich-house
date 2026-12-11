using System.ComponentModel.DataAnnotations;

namespace Marketify.Contracts.Category;

public sealed record AdminCategoryListItemDto(
    int Id,
    string Name,
    string Slug,
    string? ImageUrl,
    bool IsActive,
    int DisplayOrder,
    int ProductCount);

public sealed record AdminCategoryDetailsDto(
    int Id,
    string Name,
    string Slug,
    string? ImageUrl,
    bool IsActive,
    int DisplayOrder,
    string? SeoTitle,
    string? SeoDescription);

public sealed class UpsertCategoryDto
{
    public string Name { get; set; } = string.Empty;
    public string? Slug { get; set; }
    public bool IsActive { get; set; } = true;
    public int DisplayOrder { get; set; }
    public bool RemoveImage { get; set; }
    public IFormFile? Image { get; set; }

    [StringLength(160)]
    [DisplayFormat(ConvertEmptyStringToNull = false)]
    public string? SeoTitle { get; set; }

    [StringLength(320)]
    [DisplayFormat(ConvertEmptyStringToNull = false)]
    public string? SeoDescription { get; set; }
}
