using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy => policy.AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader());
});

var connectionString = Environment.GetEnvironmentVariable("DATABASE_URL") 
    ?? "Host=localhost;Port=5432;Database=benchmark_db;Username=benchmark_user;Password=benchmark_pass";

builder.Services.AddDbContext<BenchmarkContext>(options =>
    options.UseNpgsql(connectionString));

var app = builder.Build();
app.UseCors();

// Compute endpoint - raw CPU computation
app.MapPost("/compute", async (HttpContext context) =>
{
    var request = await JsonSerializer.DeserializeAsync<ComputeRequest>(context.Request.Body);
    if (request == null) return Results.BadRequest();

    var stopwatch = Stopwatch.StartNew();
    
    // CPU-intensive computation
    double result = 0.0;
    for (uint i = 0; i < request.Iterations; i++)
    {
        double x = i;
        result += Math.Cos(Math.Sin(Math.Sqrt(x * x * x)));
    }
    
    stopwatch.Stop();
    var elapsed = stopwatch.ElapsedMilliseconds;

    return Results.Json(new ComputeResponse(result, elapsed));
});

// Insert user endpoint
app.MapPost("/users", async (BenchmarkContext db, HttpContext context) =>
{
    var user = await JsonSerializer.DeserializeAsync<UserDto>(context.Request.Body);
    if (user == null) return Results.BadRequest();

    var newUser = new User
    {
        Name = user.Name,
        Email = user.Email
    };
    
    db.Users.Add(newUser);
    try
    {
        await db.SaveChangesAsync();
    }
    catch (Microsoft.EntityFrameworkCore.DbUpdateException ex)
    {
        // Check for duplicate key violation (PostgreSQL error code 23505)
        if (ex.InnerException is Npgsql.PostgresException pgEx && pgEx.SqlState == "23505")
        {
            return Results.Conflict();
        }
        // Re-throw if it's a different error
        throw;
    }
    
    return Results.Json(new UserDto
    {
        Id = newUser.Id,
        Name = newUser.Name,
        Email = newUser.Email
    });
});

// Get user with orders (1:n relationship)
app.MapGet("/users/{id:int}", async (int id, BenchmarkContext db) =>
{
    var user = await db.Users
        .Include(u => u.Orders)
        .FirstOrDefaultAsync(u => u.Id == id);
    
    if (user == null) return Results.NotFound();
    
    return Results.Json(new UserWithOrdersDto(
        user.Id,
        user.Name,
        user.Email,
        user.Orders.Select(o => new OrderDto(
            o.Id,
            o.UserId,
            o.ProductName,
            (double)o.Amount,
            o.Status
        )).ToList()
    ));
});

// Update order endpoint
app.MapPut("/orders/{id:int}", async (int id, BenchmarkContext db, HttpContext context) =>
{
    var orderDto = await JsonSerializer.DeserializeAsync<OrderDto>(context.Request.Body);
    if (orderDto == null) return Results.BadRequest();

    var order = await db.Orders.FindAsync(id);
    if (order == null) return Results.NotFound();
    
    order.ProductName = orderDto.ProductName;
    order.Amount = (decimal)orderDto.Amount;
    order.Status = orderDto.Status;
    
    await db.SaveChangesAsync();
    
    return Results.Json(new OrderDto
    {
        Id = order.Id,
        UserId = order.UserId,
        ProductName = order.ProductName,
        Amount = (double)order.Amount,
        Status = order.Status
    });
});

app.Urls.Add("http://0.0.0.0:3003");
Console.WriteLine("C# (EF Core) server running on http://0.0.0.0:3003");
app.Run();

// EF Core Context
public class BenchmarkContext : DbContext
{
    public BenchmarkContext(DbContextOptions<BenchmarkContext> options) : base(options) { }
    
    public DbSet<User> Users { get; set; }
    public DbSet<Order> Orders { get; set; }
    
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>(entity =>
        {
            entity.ToTable("users");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.Name).HasColumnName("name");
            entity.Property(e => e.Email).HasColumnName("email");
        });
        
        modelBuilder.Entity<Order>(entity =>
        {
            entity.ToTable("orders");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasColumnName("id");
            entity.Property(e => e.UserId).HasColumnName("user_id");
            entity.Property(e => e.ProductName).HasColumnName("product_name");
            entity.Property(e => e.Amount).HasColumnName("amount");
            entity.Property(e => e.Status).HasColumnName("status");
            
            entity.HasOne<User>()
                .WithMany(u => u.Orders)
                .HasForeignKey(o => o.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}

// EF Core Entities
public class User
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public List<Order> Orders { get; set; } = new();
}

public class Order
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string ProductName { get; set; } = "";
    public decimal Amount { get; set; }
    public string Status { get; set; } = "";
}

// DTOs
public record ComputeRequest(uint Iterations);
public record ComputeResponse(double Result, long TimeMs);
public record UserDto(int? Id = null, string Name = "", string Email = "");
public record OrderDto(int? Id = null, int UserId = 0, string ProductName = "", double Amount = 0, string Status = "");
public record UserWithOrdersDto(int Id, string Name, string Email, List<OrderDto> Orders);

