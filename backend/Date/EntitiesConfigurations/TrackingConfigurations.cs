using Marketify.Entites;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Marketify.Date.EntitiesConfigurations;

public class TrackingIntegrationConfigurations : IEntityTypeConfiguration<TrackingIntegration>
{
    public void Configure(EntityTypeBuilder<TrackingIntegration> builder)
    {
        builder.HasKey(item => item.Provider);
        builder.Property(item => item.Provider).HasMaxLength(32);
        builder.Property(item => item.PrimaryId).HasMaxLength(64);
        builder.Property(item => item.SecondaryValue).HasMaxLength(64);
        builder.Property(item => item.UpdatedBy).HasMaxLength(256);
        builder.Property(item => item.UpdatedAt).HasDefaultValueSql("SYSUTCDATETIME()");
    }
}

public class TrackingAuditEntryConfigurations : IEntityTypeConfiguration<TrackingAuditEntry>
{
    public void Configure(EntityTypeBuilder<TrackingAuditEntry> builder)
    {
        builder.Property(entry => entry.Provider).IsRequired().HasMaxLength(32);
        builder.Property(entry => entry.OldPrimaryId).HasMaxLength(64);
        builder.Property(entry => entry.NewPrimaryId).HasMaxLength(64);
        builder.Property(entry => entry.OldSecondaryValue).HasMaxLength(64);
        builder.Property(entry => entry.NewSecondaryValue).HasMaxLength(64);
        builder.Property(entry => entry.ChangedBy).IsRequired().HasMaxLength(256);
        builder.Property(entry => entry.ChangedAt).HasDefaultValueSql("SYSUTCDATETIME()");
        builder.HasIndex(entry => entry.ChangedAt);
    }
}
