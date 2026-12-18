using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Marketify.Contracts.Tracking;
using Marketify.Controllers;
using Marketify.Date;
using Marketify.Entites;
using Marketify.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.IdentityModel.Tokens;

// Backend tests for ad tracking management. They run against a THROWAWAY database on the local
// development SQL Server (never production): the database is created for the run and dropped at
// the end. Nothing here contacts Meta, Google or any advertising account.
var suite = new TrackingTestSuite();
return await suite.RunAsync();

internal sealed class TrackingTestSuite
{
    private const string PreviousMigration = "20260730161523_AddAdminOfferManagement";
    private const string MetaPixelId = "1474533898197209";
    private const string JwtKey = "tracking-tests-only-signing-key-0123456789abcdef";
    private int _passed;
    private int _failed;
    private string _connection = "";
    private string _databaseName = "";
    private string _masterConnection = "";

    public async Task<int> RunAsync()
    {
        PrepareConnection();
        Console.WriteLine($"Throwaway database: {_databaseName}");

        // Pure checks first.
        Run("Meta Pixel IDs: digits only, 10 to 20", () =>
        {
            Assert(TrackingProviders.IsValidPrimaryId("metaPixel", MetaPixelId), "real ID is valid");
            Assert(!TrackingProviders.IsValidPrimaryId("metaPixel", "123"), "too short");
            Assert(!TrackingProviders.IsValidPrimaryId("metaPixel", "14745338981972x9"), "letters");
            Assert(!TrackingProviders.IsValidPrimaryId("metaPixel", "1474533898197209\"><script>"), "markup");
        });
        Run("GA4, GTM and Google Ads ID formats", () =>
        {
            Assert(TrackingProviders.IsValidPrimaryId("ga4", "G-ABC123XYZ9"), "ga4 ok");
            Assert(!TrackingProviders.IsValidPrimaryId("ga4", "g-abc123xyz9"), "ga4 lowercase rejected");
            Assert(!TrackingProviders.IsValidPrimaryId("ga4", "UA-123456-1"), "legacy UA rejected");
            Assert(TrackingProviders.IsValidPrimaryId("gtm", "GTM-ABC123"), "gtm ok");
            Assert(!TrackingProviders.IsValidPrimaryId("gtm", "GTM-"), "gtm empty rejected");
            Assert(TrackingProviders.IsValidPrimaryId("googleAds", "AW-1234567890"), "ads ok");
            Assert(!TrackingProviders.IsValidPrimaryId("googleAds", "AW-12"), "ads short rejected");
            Assert(!TrackingProviders.IsValidPrimaryId("nope", "1474533898197209"), "unknown provider rejected");
            Assert(TrackingProviders.IsValidSecondaryValue("googleAds", "AbC-123_xyz"), "label ok");
            Assert(!TrackingProviders.IsValidSecondaryValue("googleAds", "bad label!"), "label with space rejected");
            Assert(!TrackingProviders.IsValidSecondaryValue("ga4", "AbC-123_xyz"), "label only for Google Ads");
        });
        Run("Authorization attributes: admin controller needs Admin or SuperAdmin, public one is anonymous", () =>
        {
            var admin = typeof(AdminTrackingController).GetCustomAttributes(typeof(AuthorizeAttribute), true).Cast<AuthorizeAttribute>().Single();
            Assert(admin.Roles == "Admin,SuperAdmin", "roles are Admin,SuperAdmin");
            Assert(admin.AuthenticationSchemes == JwtBearerDefaults.AuthenticationScheme, "JWT scheme");
            Assert(typeof(TrackingConfigController).GetCustomAttributes(typeof(AllowAnonymousAttribute), true).Length == 1, "public config is anonymous");
            Assert(typeof(TrackingConfigController).GetMethods().All(m => m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.HttpPutAttribute), true).Length == 0), "public controller has no write endpoints");
        });

        await CreateDatabaseAsync();
        try
        {
            await RunAsync("Migration preserves the Meta Pixel ID and enabled state, other providers stay off", TestMigrationPreservationAsync);
            await RunAsync("Migration is additive: existing tables and rows are untouched", TestMigrationAdditiveAsync);
            await RunAsync("Service: read, update and persist round trip", TestRoundTripAsync);
            await RunAsync("Service: enabling without a valid ID is rejected and nothing is saved", TestValidationAsync);
            await RunAsync("Service: every change is audited, a no-op is not", TestAuditAsync);
            await RunAsync("Service: public config exposes only enabled and valid providers", TestPublicConfigAsync);
            await RunAsync("Service: Google Ads label is kept only for Google Ads", TestSecondaryValueAsync);
            await RunAsync("HTTP: admin endpoints reject anonymous (401) and customers (403)", TestHttpAuthorizationAsync);
            await RunAsync("HTTP: admins can read, update (200), get 400 for bad input and 404 for unknown provider", TestHttpAdminFlowAsync);
            await RunAsync("HTTP: public config is anonymous, cacheable for a minute and carries no secrets", TestHttpPublicAsync);
        }
        finally
        {
            await DropDatabaseAsync();
        }

        Console.WriteLine($"\n{_passed} passed, {_failed} failed");
        return _failed == 0 ? 0 : 1;
    }

    // ---------------------------------------------------------------- database tests

    private async Task TestMigrationPreservationAsync()
    {
        await using var context = NewContext();
        var migrator = context.GetService<IMigrator>();
        await migrator.MigrateAsync(PreviousMigration);
        Assert(await TableExistsAsync(context, "TrackingIntegrations") == false, "tracking tables do not exist before the migration");

        await context.Database.MigrateAsync();
        var rows = await context.TrackingIntegrations.AsNoTracking().ToListAsync();
        Assert(rows.Count == 4, "four provider rows");
        var meta = rows.Single(r => r.Provider == "metaPixel");
        Assert(meta.IsEnabled && meta.PrimaryId == MetaPixelId, "Meta Pixel stays ON with ID " + MetaPixelId);
        foreach (var provider in new[] { "ga4", "gtm", "googleAds" })
        {
            var row = rows.Single(r => r.Provider == provider);
            Assert(!row.IsEnabled && row.PrimaryId is null, provider + " is OFF with no identifier");
        }

        // Running the migrator again changes nothing.
        await context.Database.MigrateAsync();
        Assert(await context.TrackingIntegrations.CountAsync() == 4, "re-running is idempotent");
    }

    private async Task TestMigrationAdditiveAsync()
    {
        await using var context = NewContext();
        Assert(await context.Database.GetPendingMigrationsAsync() is { } pending && !pending.Any(), "no pending migrations");
        // The migration only creates the two tracking tables: its generated operations must contain no
        // change to any pre-existing table.
        var migration = typeof(ApplicationDbContext).Assembly.GetTypes().Single(t => t.Name == "AddTrackingSettings");
        var up = (Migration)Activator.CreateInstance(migration)!;
        var tables = up.UpOperations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.CreateTableOperation>().Select(o => o.Name).OrderBy(n => n).ToArray();
        Assert(tables.SequenceEqual(new[] { "TrackingAuditEntries", "TrackingIntegrations" }), "creates only the two tracking tables");
        Assert(!up.UpOperations.Any(o => o is Microsoft.EntityFrameworkCore.Migrations.Operations.DropTableOperation or Microsoft.EntityFrameworkCore.Migrations.Operations.DropColumnOperation or Microsoft.EntityFrameworkCore.Migrations.Operations.AlterColumnOperation or Microsoft.EntityFrameworkCore.Migrations.Operations.DeleteDataOperation), "no drop, alter or delete");
        var seed = up.UpOperations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.SqlOperation>().Select(o => o.Sql).ToArray();
        Assert(seed.All(sql => !Regex.IsMatch(sql, @"\b(UPDATE|DELETE|DROP|TRUNCATE)\b", RegexOptions.IgnoreCase)), "seed SQL only inserts");
    }

    private async Task TestRoundTripAsync()
    {
        await ResetAsync();
        await using (var context = NewContext())
        {
            var service = new TrackingSettingsService(context);
            var all = await service.GetAllAsync(default);
            Assert(all.Select(i => i.Provider).SequenceEqual(new[] { "metaPixel", "ga4", "gtm", "googleAds" }), "stable provider order");
            var updated = await service.UpdateAsync("ga4", new(true, "G-TEST123456", null), "admin@test", default);
            Assert(updated is { IsEnabled: true, PrimaryId: "G-TEST123456", IsConfigured: true }, "update result");
        }
        await using (var fresh = NewContext())
        {
            var saved = await fresh.TrackingIntegrations.AsNoTracking().SingleAsync(i => i.Provider == "ga4");
            Assert(saved.IsEnabled && saved.PrimaryId == "G-TEST123456" && saved.UpdatedBy == "admin@test", "persisted for a new context");
            var meta = await fresh.TrackingIntegrations.AsNoTracking().SingleAsync(i => i.Provider == "metaPixel");
            Assert(meta.IsEnabled && meta.PrimaryId == MetaPixelId, "Meta Pixel untouched by another provider's update");
        }
    }

    private async Task TestValidationAsync()
    {
        await ResetAsync();
        await using var context = NewContext();
        var service = new TrackingSettingsService(context);

        await AssertValidationAsync(service, "gtm", new(true, null, null), "primaryId");
        await AssertValidationAsync(service, "gtm", new(true, "GTM-", null), "primaryId");
        await AssertValidationAsync(service, "metaPixel", new(true, "abc", null), "primaryId");
        await AssertValidationAsync(service, "googleAds", new(false, "AW-1234567", "bad label!"), "secondaryValue");
        await AssertValidationAsync(service, "ga4", new(false, "G-ABC123XYZ9", "AbC-123_xyz"), "secondaryValue");
        Assert(await service.UpdateAsync("unknown", new(false, null, null), "a", default) is null, "unknown provider returns null");
        Assert(await context.TrackingAuditEntries.CountAsync() == 1, "only the seed audit record exists (rejected changes are not audited)");
        var meta = await context.TrackingIntegrations.AsNoTracking().SingleAsync(i => i.Provider == "metaPixel");
        Assert(meta.IsEnabled && meta.PrimaryId == MetaPixelId, "Meta Pixel unchanged after rejected updates");

        // Disabling a provider with no ID is fine.
        var off = await service.UpdateAsync("gtm", new(false, null, null), "a", default);
        Assert(off is { IsEnabled: false, IsConfigured: false }, "off with no ID is valid");
    }

    private async Task TestAuditAsync()
    {
        await ResetAsync();
        await using var context = NewContext();
        var service = new TrackingSettingsService(context);
        await service.UpdateAsync("gtm", new(true, "GTM-ABC123", null), "owner@test", default);
        await service.UpdateAsync("gtm", new(true, "GTM-ABC123", null), "owner@test", default); // no-op
        await service.UpdateAsync("gtm", new(false, "GTM-ABC123", null), "owner@test", default);
        var audit = await service.GetAuditAsync(10, default);
        var gtm = audit.Where(a => a.Provider == "gtm").OrderBy(a => a.Id).ToList();
        Assert(gtm.Count == 2, "two real changes audited, the no-op was not");
        Assert(gtm[0] is { OldEnabled: false, NewEnabled: true, NewPrimaryId: "GTM-ABC123", ChangedBy: "owner@test" }, "first record");
        Assert(gtm[1] is { OldEnabled: true, NewEnabled: false }, "second record");
        Assert((await service.GetAuditAsync(1, default)).Count == 1, "take is honoured");
    }

    private async Task TestPublicConfigAsync()
    {
        await ResetAsync();
        await using var context = NewContext();
        var service = new TrackingSettingsService(context);
        var config = await service.GetPublicAsync(default);
        Assert(config.MetaPixel is { Enabled: true, PixelId: MetaPixelId }, "Meta Pixel served");
        Assert(config.Ga4 is { Enabled: false, MeasurementId: "" } && config.Gtm is { Enabled: false, ContainerId: "" } && config.GoogleAds is { Enabled: false, ConversionId: "" }, "off providers carry no identifiers");

        // A configured but disabled provider must not leak its ID.
        await service.UpdateAsync("ga4", new(false, "G-ABC123XYZ9", null), "a", default);
        var hidden = await service.GetPublicAsync(default);
        Assert(hidden.Ga4 is { Enabled: false, MeasurementId: "" }, "disabled provider's ID is not public");

        await service.UpdateAsync("ga4", new(true, "G-ABC123XYZ9", null), "a", default);
        await service.UpdateAsync("metaPixel", new(false, MetaPixelId, null), "a", default);
        var live = await service.GetPublicAsync(default);
        Assert(live.Ga4 is { Enabled: true, MeasurementId: "G-ABC123XYZ9" }, "enabled GA4 served");
        Assert(live.MetaPixel is { Enabled: false, PixelId: "" }, "disabled Meta Pixel hides its ID");
        var json = JsonSerializer.Serialize(live, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert(!Regex.IsMatch(json, "updatedBy|owner|@|token|secret", RegexOptions.IgnoreCase), "no staff or secret fields in the public payload");
    }

    private async Task TestSecondaryValueAsync()
    {
        await ResetAsync();
        await using var context = NewContext();
        var service = new TrackingSettingsService(context);
        var ads = await service.UpdateAsync("googleAds", new(true, "AW-1234567890", " AbC-123_xyz "), "a", default);
        Assert(ads is { SecondaryValue: "AbC-123_xyz" }, "label trimmed and stored");
        var config = await service.GetPublicAsync(default);
        Assert(config.GoogleAds is { Enabled: true, ConversionId: "AW-1234567890", WhatsappLeadLabel: "AbC-123_xyz" }, "label in public config");
    }

    // ---------------------------------------------------------------- HTTP tests

    private async Task TestHttpAuthorizationAsync()
    {
        await ResetAsync();
        await using var server = await TestServer.StartAsync(_connection);
        var calls = new (HttpMethod Method, string Url)[]
        {
            (HttpMethod.Get, "/api/admin/tracking"),
            (HttpMethod.Put, "/api/admin/tracking/ga4"),
            (HttpMethod.Get, "/api/admin/tracking/audit"),
        };
        foreach (var (method, url) in calls)
        {
            var anonymous = await server.SendAsync(method, url, null, new UpdateTrackingIntegrationRequest(true, "G-ABC123XYZ9", null));
            Assert(anonymous.StatusCode == HttpStatusCode.Unauthorized, $"{method} {url} anonymous -> 401 (got {(int)anonymous.StatusCode})");
            var customer = await server.SendAsync(method, url, server.Token("Customer"), new UpdateTrackingIntegrationRequest(true, "G-ABC123XYZ9", null));
            Assert(customer.StatusCode == HttpStatusCode.Forbidden, $"{method} {url} customer -> 403 (got {(int)customer.StatusCode})");
            var forged = await server.SendAsync(method, url, server.Token("Admin", key: "a-different-signing-key-0123456789abcdef-xyz"), new UpdateTrackingIntegrationRequest(true, "G-ABC123XYZ9", null));
            Assert(forged.StatusCode == HttpStatusCode.Unauthorized, $"{method} {url} forged token -> 401 (got {(int)forged.StatusCode})");
        }

        await using var context = NewContext();
        Assert((await context.TrackingIntegrations.AsNoTracking().SingleAsync(i => i.Provider == "ga4")).PrimaryId is null, "no unauthorised write reached the database");
    }

    private async Task TestHttpAdminFlowAsync()
    {
        await ResetAsync();
        await using var server = await TestServer.StartAsync(_connection);
        foreach (var role in new[] { "Admin", "SuperAdmin" })
        {
            var list = await server.SendAsync(HttpMethod.Get, "/api/admin/tracking", server.Token(role), null);
            Assert(list.StatusCode == HttpStatusCode.OK, role + " can read");
            Assert(list.Headers.CacheControl?.NoStore == true, "admin responses are no-store");
        }

        var token = server.Token("Admin", email: "boss@example.test");
        var all = await (await server.SendAsync(HttpMethod.Get, "/api/admin/tracking", token, null)).Content.ReadFromJsonAsync<List<TrackingIntegrationDto>>(Web);
        Assert(all!.Single(i => i.Provider == "metaPixel") is { IsEnabled: true, PrimaryId: MetaPixelId }, "Meta Pixel visible to admin");

        var ok = await server.SendAsync(HttpMethod.Put, "/api/admin/tracking/gtm", token, new UpdateTrackingIntegrationRequest(true, "GTM-ABC123", null));
        Assert(ok.StatusCode == HttpStatusCode.OK, "valid update -> 200");
        var saved = await ok.Content.ReadFromJsonAsync<TrackingIntegrationDto>(Web);
        Assert(saved is { IsEnabled: true, PrimaryId: "GTM-ABC123", UpdatedBy: "boss@example.test" }, "response carries the actor from the token");

        var bad = await server.SendAsync(HttpMethod.Put, "/api/admin/tracking/gtm", token, new UpdateTrackingIntegrationRequest(true, "nonsense", null));
        Assert(bad.StatusCode == HttpStatusCode.BadRequest, "invalid ID -> 400");
        Assert((await bad.Content.ReadAsStringAsync()).Contains("primaryId"), "400 names the field");

        var unknown = await server.SendAsync(HttpMethod.Put, "/api/admin/tracking/tiktok", token, new UpdateTrackingIntegrationRequest(false, null, null));
        Assert(unknown.StatusCode == HttpStatusCode.NotFound, "unknown provider -> 404");

        var audit = await (await server.SendAsync(HttpMethod.Get, "/api/admin/tracking/audit", token, null)).Content.ReadFromJsonAsync<List<TrackingAuditEntryDto>>(Web);
        Assert(audit!.Any(a => a is { Provider: "gtm", NewEnabled: true, ChangedBy: "boss@example.test" }), "change is in the audit log");
    }

    private async Task TestHttpPublicAsync()
    {
        await ResetAsync();
        await using var server = await TestServer.StartAsync(_connection);
        var response = await server.SendAsync(HttpMethod.Get, "/api/tracking/config", null, null);
        Assert(response.StatusCode == HttpStatusCode.OK, "anonymous read -> 200");
        Assert(response.Headers.CacheControl is { Public: true, MaxAge.TotalSeconds: 60 }, "public, max-age=60");
        var text = await response.Content.ReadAsStringAsync();
        using var doc = JsonDocument.Parse(text);
        Assert(doc.RootElement.GetProperty("metaPixel").GetProperty("pixelId").GetString() == MetaPixelId, "Meta Pixel ID served");
        Assert(doc.RootElement.GetProperty("metaPixel").GetProperty("enabled").GetBoolean(), "Meta Pixel enabled");
        Assert(!doc.RootElement.GetProperty("ga4").GetProperty("enabled").GetBoolean(), "GA4 off");
        Assert(!Regex.IsMatch(text, "updatedBy|updatedAt|audit", RegexOptions.IgnoreCase), "no admin fields");
        var write = await server.SendAsync(HttpMethod.Put, "/api/tracking/config", null, new UpdateTrackingIntegrationRequest(true, "G-ABC123XYZ9", null));
        Assert(write.StatusCode is HttpStatusCode.MethodNotAllowed or HttpStatusCode.NotFound, "public route cannot be written");
    }

    // ---------------------------------------------------------------- helpers

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private async Task AssertValidationAsync(TrackingSettingsService service, string provider, UpdateTrackingIntegrationRequest request, string field)
    {
        try
        {
            await service.UpdateAsync(provider, request, "a", default);
        }
        catch (TrackingValidationException ex)
        {
            Assert(ex.Errors.ContainsKey(field), $"{provider}: error is reported on {field}");
            return;
        }
        throw new InvalidOperationException($"{provider} with {request} should have been rejected");
    }

    private static async Task<bool> TableExistsAsync(ApplicationDbContext context, string table)
    {
        await using var command = context.Database.GetDbConnection().CreateCommand();
        if (command.Connection!.State != System.Data.ConnectionState.Open) await command.Connection.OpenAsync();
        command.CommandText = "SELECT COUNT(*) FROM sys.tables WHERE name = @name";
        var p = command.CreateParameter(); p.ParameterName = "@name"; p.Value = table; command.Parameters.Add(p);
        return Convert.ToInt32(await command.ExecuteScalarAsync()) > 0;
    }

    /// <summary>Restores the post-migration state so every test starts from the same rows.</summary>
    private async Task ResetAsync()
    {
        await using var context = NewContext();
        await context.Database.MigrateAsync();
        await context.Database.ExecuteSqlRawAsync("DELETE FROM [TrackingAuditEntries]; DELETE FROM [TrackingIntegrations];");
        await context.Database.ExecuteSqlRawAsync(@"
INSERT INTO [TrackingIntegrations] ([Provider],[IsEnabled],[PrimaryId],[SecondaryValue],[UpdatedAt],[UpdatedBy]) VALUES
 (N'metaPixel',1,N'" + MetaPixelId + @"',NULL,SYSUTCDATETIME(),N'seed'),
 (N'ga4',0,NULL,NULL,SYSUTCDATETIME(),N'seed'),(N'gtm',0,NULL,NULL,SYSUTCDATETIME(),N'seed'),(N'googleAds',0,NULL,NULL,SYSUTCDATETIME(),N'seed');
INSERT INTO [TrackingAuditEntries] ([Provider],[OldEnabled],[NewEnabled],[NewPrimaryId],[ChangedBy],[ChangedAt])
 VALUES (N'metaPixel',0,1,N'" + MetaPixelId + @"',N'seed',SYSUTCDATETIME());");
    }

    private ApplicationDbContext NewContext() =>
        new(new DbContextOptionsBuilder<ApplicationDbContext>().UseSqlServer(_connection).Options);

    private void PrepareConnection()
    {
        var configured = Environment.GetEnvironmentVariable("TRACKING_TEST_SQL");
        if (string.IsNullOrWhiteSpace(configured))
        {
            var settingsPath = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../../backend/appsettings.json"));
            using var doc = JsonDocument.Parse(File.ReadAllText(settingsPath));
            configured = doc.RootElement.GetProperty("ConnectionStrings").GetProperty("DefaultConnection").GetString()!;
        }

        var builder = new Microsoft.Data.SqlClient.SqlConnectionStringBuilder(configured);
        var host = builder.DataSource.Split(',')[0].Trim().ToLowerInvariant();
        if (host is not ("localhost" or "127.0.0.1" or "(local)" or "."))
        {
            throw new InvalidOperationException("Refusing to run: these tests only use a local SQL Server, never a remote or production one.");
        }

        _databaseName = "RichHouseTrackingTest_" + Guid.NewGuid().ToString("N");
        builder.InitialCatalog = "master";
        _masterConnection = builder.ConnectionString;
        builder.InitialCatalog = _databaseName;
        _connection = builder.ConnectionString;
    }

    private async Task CreateDatabaseAsync()
    {
        await using var connection = new Microsoft.Data.SqlClient.SqlConnection(_masterConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = $"CREATE DATABASE [{_databaseName}]";
        await command.ExecuteNonQueryAsync();
    }

    private async Task DropDatabaseAsync()
    {
        Microsoft.Data.SqlClient.SqlConnection.ClearAllPools();
        await using var connection = new Microsoft.Data.SqlClient.SqlConnection(_masterConnection);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = $"ALTER DATABASE [{_databaseName}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{_databaseName}]";
        await command.ExecuteNonQueryAsync();
    }

    private void Run(string name, Action test)
    {
        try { test(); _passed++; Console.WriteLine("PASS  " + name); }
        catch (Exception ex) { _failed++; Console.WriteLine("FAIL  " + name + " -> " + ex.Message); }
    }

    private async Task RunAsync(string name, Func<Task> test)
    {
        try { await test(); _passed++; Console.WriteLine("PASS  " + name); }
        catch (Exception ex) { _failed++; Console.WriteLine("FAIL  " + name + " -> " + ex.Message); }
    }

    private static void Assert(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    /// <summary>The real controllers, authorization attributes and service, behind real JWT validation.</summary>
    private sealed class TestServer : IAsyncDisposable
    {
        private readonly WebApplication _app;
        private readonly HttpClient _client;
        private TestServer(WebApplication app, HttpClient client) { _app = app; _client = client; }

        public static async Task<TestServer> StartAsync(string connection)
        {
            var builder = WebApplication.CreateBuilder();
            builder.WebHost.UseUrls("http://127.0.0.1:0");
            builder.Logging.ClearProviders();
            builder.Services.AddDbContext<ApplicationDbContext>(o => o.UseSqlServer(connection));
            builder.Services.AddScoped<ITrackingSettingsService, TrackingSettingsService>();
            builder.Services.AddControllers().AddApplicationPart(typeof(AdminTrackingController).Assembly);
            builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
            {
                o.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true, ValidateAudience = true, ValidateIssuerSigningKey = true, ValidateLifetime = true,
                    RoleClaimType = ClaimTypes.Role, ValidIssuer = "tests", ValidAudience = "tests",
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(JwtKey)),
                };
            });
            builder.Services.AddAuthorization();
            var app = builder.Build();
            app.UseRouting();
            app.UseAuthentication();
            app.UseAuthorization();
            app.MapControllers();
            await app.StartAsync();
            return new TestServer(app, new HttpClient { BaseAddress = new Uri(app.Urls.First()) });
        }

        public string Token(string role, string? key = null, string email = "admin@example.test")
        {
            var credentials = new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key ?? JwtKey)), SecurityAlgorithms.HmacSha256);
            var token = new JwtSecurityToken("tests", "tests",
                [new Claim(ClaimTypes.Role, role), new Claim(ClaimTypes.Email, email), new Claim(ClaimTypes.NameIdentifier, "user-1")],
                expires: DateTime.UtcNow.AddMinutes(10), signingCredentials: credentials);
            return new JwtSecurityTokenHandler().WriteToken(token);
        }

        public Task<HttpResponseMessage> SendAsync(HttpMethod method, string url, string? token, object? body)
        {
            var request = new HttpRequestMessage(method, url);
            if (token is not null) request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
            if (body is not null && method != HttpMethod.Get) request.Content = JsonContent.Create(body, options: Web);
            return _client.SendAsync(request);
        }

        public async ValueTask DisposeAsync()
        {
            _client.Dispose();
            await _app.StopAsync();
            await _app.DisposeAsync();
        }
    }
}
