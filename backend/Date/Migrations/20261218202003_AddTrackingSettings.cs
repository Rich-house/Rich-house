using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Marketify.Migrations
{
    /// <inheritdoc />
    public partial class AddTrackingSettings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "TrackingAuditEntries",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Provider = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    OldEnabled = table.Column<bool>(type: "bit", nullable: false),
                    NewEnabled = table.Column<bool>(type: "bit", nullable: false),
                    OldPrimaryId = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                    NewPrimaryId = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                    OldSecondaryValue = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                    NewSecondaryValue = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                    ChangedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    ChangedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false, defaultValueSql: "SYSUTCDATETIME()")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TrackingAuditEntries", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "TrackingIntegrations",
                columns: table => new
                {
                    Provider = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    IsEnabled = table.Column<bool>(type: "bit", nullable: false),
                    PrimaryId = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                    SecondaryValue = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false, defaultValueSql: "SYSUTCDATETIME()"),
                    UpdatedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TrackingIntegrations", x => x.Provider);
                });

            // Carry the storefront's current, live configuration into the new tables so tracking is
            // unchanged by this deployment: the Meta Pixel (ID supplied by the media buyer) stays ON;
            // Google Analytics 4, Tag Manager and Google Ads stay OFF with no identifiers.
            // Inserts only; nothing existing is read, updated or deleted.
            migrationBuilder.Sql(@"
IF NOT EXISTS (SELECT 1 FROM [TrackingIntegrations] WHERE [Provider] = N'metaPixel')
    INSERT INTO [TrackingIntegrations] ([Provider], [IsEnabled], [PrimaryId], [SecondaryValue], [UpdatedAt], [UpdatedBy])
    VALUES (N'metaPixel', 1, N'1474533898197209', NULL, SYSUTCDATETIME(), N'system: migration (previous site configuration)');
IF NOT EXISTS (SELECT 1 FROM [TrackingIntegrations] WHERE [Provider] = N'ga4')
    INSERT INTO [TrackingIntegrations] ([Provider], [IsEnabled], [PrimaryId], [SecondaryValue], [UpdatedAt], [UpdatedBy])
    VALUES (N'ga4', 0, NULL, NULL, SYSUTCDATETIME(), N'system: migration (previous site configuration)');
IF NOT EXISTS (SELECT 1 FROM [TrackingIntegrations] WHERE [Provider] = N'gtm')
    INSERT INTO [TrackingIntegrations] ([Provider], [IsEnabled], [PrimaryId], [SecondaryValue], [UpdatedAt], [UpdatedBy])
    VALUES (N'gtm', 0, NULL, NULL, SYSUTCDATETIME(), N'system: migration (previous site configuration)');
IF NOT EXISTS (SELECT 1 FROM [TrackingIntegrations] WHERE [Provider] = N'googleAds')
    INSERT INTO [TrackingIntegrations] ([Provider], [IsEnabled], [PrimaryId], [SecondaryValue], [UpdatedAt], [UpdatedBy])
    VALUES (N'googleAds', 0, NULL, NULL, SYSUTCDATETIME(), N'system: migration (previous site configuration)');
");

            migrationBuilder.CreateIndex(
                name: "IX_TrackingAuditEntries_ChangedAt",
                table: "TrackingAuditEntries",
                column: "ChangedAt");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "TrackingAuditEntries");

            migrationBuilder.DropTable(
                name: "TrackingIntegrations");
        }
    }
}
