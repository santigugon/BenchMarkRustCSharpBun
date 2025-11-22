# Backend Benchmarking Suite

This project benchmarks 4 different backend implementations:

- **Rust** (Axum + SQLx) - Port 3001
- **C# without EF Core** (ASP.NET Core + Npgsql) - Port 3002
- **C# with EF Core** (ASP.NET Core + Entity Framework Core) - Port 3003
- **Bun.js** (Bun runtime + pg) - Port 3004

## Test Endpoints

Each backend implements 4 endpoints:

1. **POST /compute** - Raw CPU computation (no database)

   - Body: `{ "iterations": 1000000 }`
   - Returns: `{ "result": number, "timeMs": number }`

2. **POST /users** - Insert a new user into database

   - Body: `{ "name": "string", "email": "string" }`
   - Returns: `{ "id": "uuid", "name": "string", "email": "string" }`

3. **GET /users** - Get all users with orders (1:n relationship) - TOP 100

   - Returns: `[{ "id": "uuid", "name": "string", "email": "string", "orders": [...] }]`

4. **PUT /orders** - Update an order
   - Body: `{ "id": "uuid", "productName": "string", "amount": number, "status": "string" }`
   - Returns: Array of top 100 orders

## Database Setup

The project uses PostgreSQL in a Docker container with:

- **users** table (1)
- **orders** table (n) - foreign key to users

### Start Database

```bash
cd docker
docker-compose up -d
```

This will:

- Start PostgreSQL on port 5432
- Create the database schema
- Insert sample data

### Stop Database

```bash
cd docker
docker-compose down
```

## Running the Backends

### Rust

```bash
cd rust
cargo build --release
cargo run --release
```

### C# (no EF Core)

```bash
cd csharp-no-ef
dotnet build -c Release
dotnet run -c Release
```

### C# (EF Core)

```bash
cd csharp-ef
dotnet build -c Release
dotnet run -c Release
```

**Note:** Always use Release mode (`-c Release`) for benchmarking to get fair performance comparisons. Debug mode is significantly slower.

### Bun.js

```bash
cd bun
bun install
bun run server.ts
```

## Running Benchmarks

Make sure all backends are running, then:

```bash
cd benchmark-script
node benchmark.js
```

The benchmark script will:

1. Check if all backends are running
2. Run 100 requests for each endpoint on each backend
3. Calculate statistics (avg, min, max, median, P95, P99)
4. Display a comparison summary

## Environment Variables

All backends use these database connection defaults:

- Host: `localhost`
- Port: `5432`
- Database: `benchmark_db`
- User: `benchmark_user`
- Password: `benchmark_pass`

You can override with environment variables:

- `DATABASE_URL` (Rust, C#)
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` (Bun.js)

## Results Interpretation

The benchmark measures:

- **Average latency** - Overall performance
- **Min/Max** - Best/worst case scenarios
- **Median** - Typical performance
- **P95/P99** - Tail latency (important for production)

Lower values are better. The summary shows a visual comparison with the fastest backend as baseline.
