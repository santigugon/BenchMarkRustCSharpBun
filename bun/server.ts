import { Pool } from "pg";

const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: parseInt(process.env.DB_PORT || "5432"),
  database: process.env.DB_NAME || "benchmark_db",
  user: process.env.DB_USER || "benchmark_user",
  password: process.env.DB_PASSWORD || "benchmark_pass",
});

const server = Bun.serve({
  port: 3004,
  async fetch(req) {
    const url = new URL(req.url);

    // CORS headers
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json",
    };

    if (req.method === "OPTIONS") {
      return new Response(null, { headers, status: 204 });
    }

    // Compute endpoint
    if (url.pathname === "/compute" && req.method === "POST") {
      const body = await req.json();
      const iterations = body.iterations || 1000000;

      const start = performance.now();

      // CPU-intensive computation
      let result = 0.0;
      for (let i = 0; i < iterations; i++) {
        const x = i;
        result += Math.cos(Math.sin(Math.sqrt(x * x * x)));
      }

      const elapsed = performance.now() - start;

      return Response.json(
        {
          result,
          timeMs: Math.round(elapsed),
        },
        { headers }
      );
    }

    // Insert user endpoint
    if (url.pathname === "/users" && req.method === "POST") {
      try {
        const body = await req.json();
        const result = await pool.query(
          "INSERT INTO users (name, email) VALUES ($1, $2) RETURNING id, name, email",
          [body.name, body.email]
        );

        return Response.json(
          {
            id: result.rows[0].id,
            name: result.rows[0].name,
            email: result.rows[0].email,
          },
          { headers }
        );
      } catch (error: any) {
        if (error.code === "23505") {
          return Response.json(
            { error: "Duplicate key violation" },
            { headers, status: 409 }
          );
        }
        console.error("POST - http://localhost:3004/users failed");
        throw error;
      }
    }

    // Get user with orders (1:n relationship)
    if (url.pathname.startsWith("/users/") && req.method === "GET") {
      const id = parseInt(url.pathname.split("/")[2]);

      const userResult = await pool.query(
        "SELECT id, name, email FROM users WHERE id = $1",
        [id]
      );

      if (userResult.rows.length === 0) {
        return Response.json(
          { error: "User not found" },
          { headers, status: 404 }
        );
      }

      const user = userResult.rows[0];

      const ordersResult = await pool.query(
        "SELECT id, user_id, product_name, amount, status FROM orders WHERE user_id = $1",
        [id]
      );

      return Response.json(
        {
          id: user.id,
          name: user.name,
          email: user.email,
          orders: ordersResult.rows.map((row) => ({
            id: row.id,
            userId: row.user_id,
            productName: row.product_name,
            amount: parseFloat(row.amount),
            status: row.status,
          })),
        },
        { headers }
      );
    }

    // Update order endpoint
    if (url.pathname.startsWith("/orders/") && req.method === "PUT") {
      const id = parseInt(url.pathname.split("/")[2]);
      const body = await req.json();

      const result = await pool.query(
        "UPDATE orders SET product_name = $1, amount = $2, status = $3 WHERE id = $4 RETURNING id, user_id, product_name, amount, status",
        [body.productName, body.amount, body.status, id]
      );

      if (result.rows.length === 0) {
        return Response.json(
          { error: "Order not found" },
          { headers, status: 404 }
        );
      }

      const order = result.rows[0];

      return Response.json(
        {
          id: order.id,
          userId: order.user_id,
          productName: order.product_name,
          amount: parseFloat(order.amount),
          status: order.status,
        },
        { headers }
      );
    }

    return Response.json({ error: "Not found" }, { headers, status: 404 });
  },
});

console.log(`Bun.js server running on http://0.0.0.0:${server.port}`);
