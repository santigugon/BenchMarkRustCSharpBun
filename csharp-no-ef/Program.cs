using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy => policy.AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader());
});

var app = builder.Build();
app.UseCors();

var connectionString = Environment.GetEnvironmentVariable("DATABASE_URL") 
    ?? "Host=localhost;Port=5432;Database=benchmark_db;Username=benchmark_user;Password=benchmark_pass";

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
app.MapPost("/users", async (HttpContext context) =>
{
    var user = await JsonSerializer.DeserializeAsync<User>(context.Request.Body);
    if (user == null) return Results.BadRequest();

    await using var conn = new NpgsqlConnection(connectionString);
    await conn.OpenAsync();
    
    await using var cmd = new NpgsqlCommand(
        "INSERT INTO users (name, email) VALUES ($1, $2) RETURNING id, name, email",
        conn);
    cmd.Parameters.Add(new NpgsqlParameter { Value = user.Name });
    cmd.Parameters.Add(new NpgsqlParameter { Value = user.Email });
    
    try
    {
        await using var reader = await cmd.ExecuteReaderAsync();
        if (await reader.ReadAsync())
        {
            return Results.Json(new User(
                reader.GetInt32(reader.GetOrdinal("id")),
                reader.GetString(reader.GetOrdinal("name")),
                reader.GetString(reader.GetOrdinal("email"))
            ));
        }
    }
    catch (Npgsql.PostgresException ex) when (ex.SqlState == "23505")
    {
        return Results.Conflict();
    }
    
    return Results.StatusCode(500);
});

// Get user with orders (1:n relationship)
app.MapGet("/users/{id:int}", async (int id) =>
{
    await using var conn = new NpgsqlConnection(connectionString);
    await conn.OpenAsync();
    
    // Get user
    await using var userCmd = new NpgsqlCommand("SELECT id, name, email FROM users WHERE id = $1", conn);
    userCmd.Parameters.Add(new NpgsqlParameter { Value = id });
    
    await using var userReader = await userCmd.ExecuteReaderAsync();
    if (!await userReader.ReadAsync())
    {
        return Results.NotFound();
    }
    
    var user = new UserWithOrders(
        userReader.GetInt32(userReader.GetOrdinal("id")),
        userReader.GetString(userReader.GetOrdinal("name")),
        userReader.GetString(userReader.GetOrdinal("email")),
        new List<Order>()
    );
    
    await userReader.CloseAsync();
    
    // Get orders
    await using var ordersCmd = new NpgsqlCommand(
        "SELECT id, user_id, product_name, amount, status FROM orders WHERE user_id = $1",
        conn);
    ordersCmd.Parameters.Add(new NpgsqlParameter { Value = id });
    
    await using var ordersReader = await ordersCmd.ExecuteReaderAsync();
    while (await ordersReader.ReadAsync())
    {
        user.Orders.Add(new Order(
            ordersReader.GetInt32(ordersReader.GetOrdinal("id")),
            ordersReader.GetInt32(ordersReader.GetOrdinal("user_id")),
            ordersReader.GetString(ordersReader.GetOrdinal("product_name")),
            (double)ordersReader.GetDecimal(ordersReader.GetOrdinal("amount")),
            ordersReader.GetString(ordersReader.GetOrdinal("status"))
        ));
    }
    
    return Results.Json(user);
});

// Update order endpoint
app.MapPut("/orders/{id:int}", async (int id, HttpContext context) =>
{
    var order = await JsonSerializer.DeserializeAsync<Order>(context.Request.Body);
    if (order == null) return Results.BadRequest();

    await using var conn = new NpgsqlConnection(connectionString);
    await conn.OpenAsync();
    
    await using var cmd = new NpgsqlCommand(
        "UPDATE orders SET product_name = $1, amount = $2, status = $3 WHERE id = $4 RETURNING id, user_id, product_name, amount, status",
        conn);
    cmd.Parameters.Add(new NpgsqlParameter { Value = order.ProductName });
    cmd.Parameters.Add(new NpgsqlParameter { Value = (decimal)order.Amount });
    cmd.Parameters.Add(new NpgsqlParameter { Value = order.Status });
    cmd.Parameters.Add(new NpgsqlParameter { Value = id });
    
    await using var reader = await cmd.ExecuteReaderAsync();
    if (await reader.ReadAsync())
    {
        return Results.Json(new Order(
            reader.GetInt32(reader.GetOrdinal("id")),
            reader.GetInt32(reader.GetOrdinal("user_id")),
            reader.GetString(reader.GetOrdinal("product_name")),
            (double)reader.GetDecimal(reader.GetOrdinal("amount")),
            reader.GetString(reader.GetOrdinal("status"))
        ));
    }
    
    return Results.NotFound();
});

app.Urls.Add("http://0.0.0.0:3002");
Console.WriteLine("C# (no EF Core) server running on http://0.0.0.0:3002");
app.Run();

// Models
public record ComputeRequest(uint Iterations);
public record ComputeResponse(double Result, long TimeMs);
public record User(int? Id = null, string Name = "", string Email = "");
public record Order(int? Id = null, int UserId = 0, string ProductName = "", double Amount = 0, string Status = "");
public record UserWithOrders(int Id, string Name, string Email, List<Order> Orders);

