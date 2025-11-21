use axum::{
    extract::Path,
    http::StatusCode,
    response::Json,
    routing::{get, post, put},
    Router,
};
use serde::{Deserialize, Serialize};
use sqlx::{PgPool, Row};
use std::env;
use tower_http::cors::CorsLayer;

#[derive(Serialize, Deserialize)]
struct ComputeRequest {
    iterations: u32,
}

#[derive(Serialize)]
struct ComputeResponse {
    result: f64,
    time_ms: u64,
}

#[derive(Serialize, Deserialize)]
struct User {
    id: Option<i32>,
    name: String,
    email: String,
}

#[derive(Serialize, Deserialize)]
struct Order {
    id: Option<i32>,
    user_id: i32,
    product_name: String,
    amount: f64,
    status: String,
}

#[derive(Serialize)]
struct UserWithOrders {
    id: i32,
    name: String,
    email: String,
    orders: Vec<Order>,
}

// Raw computing endpoint - performs CPU-intensive calculation
async fn compute(Json(payload): Json<ComputeRequest>) -> Result<Json<ComputeResponse>, StatusCode> {
    let start = std::time::Instant::now();
    
    // CPU-intensive computation (similar to ray tracing calculations)
    let mut result = 0.0;
    for i in 0..payload.iterations {
        let x = i as f64;
        result += (x * x * x).sqrt().sin().cos();
    }
    
    let elapsed = start.elapsed().as_millis() as u64;
    
    Ok(Json(ComputeResponse {
        result,
        time_ms: elapsed,
    }))
}

// Insert user endpoint
async fn insert_user(
    pool: axum::extract::State<PgPool>,
    Json(user): Json<User>,
) -> Result<Json<User>, StatusCode> {
    let row = sqlx::query(
        "INSERT INTO users (name, email) VALUES ($1, $2) RETURNING id, name, email",
    )
    .bind(&user.name)
    .bind(&user.email)
    .fetch_optional(&*pool)
    .await
    .map_err(|e| {
        if let sqlx::Error::Database(db_err) = &e {
            if db_err.code().as_deref() == Some("23505") {
                return StatusCode::CONFLICT;
            }
        }
        StatusCode::INTERNAL_SERVER_ERROR
    })?;

    let row = row.ok_or(StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(Json(User {
        id: Some(row.get("id")),
        name: row.get("name"),
        email: row.get("email"),
    }))
}

// Get user with orders (1:n relationship)
async fn get_user(
    pool: axum::extract::State<PgPool>,
    Path(id): Path<i32>,
) -> Result<Json<UserWithOrders>, StatusCode> {
    // Get user
    let user_row = sqlx::query("SELECT id, name, email FROM users WHERE id = $1")
        .bind(id)
        .fetch_optional(&*pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
        .ok_or(StatusCode::NOT_FOUND)?;

    // Get orders for user
    let order_rows = sqlx::query("SELECT id, user_id, product_name, CAST(amount AS DOUBLE PRECISION) as amount, status FROM orders WHERE user_id = $1")
        .bind(id)
        .fetch_all(&*pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    let orders: Vec<Order> = order_rows
        .iter()
        .map(|row| Order {
            id: Some(row.get("id")),
            user_id: row.get("user_id"),
            product_name: row.get("product_name"),
            amount: row.get::<f64, _>("amount"),
            status: row.get("status"),
        })
        .collect();

    Ok(Json(UserWithOrders {
        id: user_row.get("id"),
        name: user_row.get("name"),
        email: user_row.get("email"),
        orders,
    }))
}

// Update order endpoint
async fn update_order(
    pool: axum::extract::State<PgPool>,
    Path(id): Path<i32>,
    Json(order): Json<Order>,
) -> Result<Json<Order>, StatusCode> {
    let row = sqlx::query(
        "UPDATE orders SET product_name = $1, amount = $2, status = $3 WHERE id = $4 RETURNING id, user_id, product_name, CAST(amount AS DOUBLE PRECISION) as amount, status",
    )
    .bind(&order.product_name)
    .bind(&order.amount)
    .bind(&order.status)
    .bind(id)
    .fetch_optional(&*pool)
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
    .ok_or(StatusCode::NOT_FOUND)?;

    Ok(Json(Order {
        id: Some(row.get("id")),
        user_id: row.get("user_id"),
        product_name: row.get("product_name"),
        amount: row.get::<f64, _>("amount"),
        status: row.get("status"),
    }))
}

#[tokio::main]
async fn main() {
    let database_url = env::var("DATABASE_URL")
        .unwrap_or_else(|_| "postgresql://benchmark_user:benchmark_pass@localhost:5432/benchmark_db".to_string());

    let pool = PgPool::connect(&database_url)
        .await
        .expect("Failed to connect to database");

    let app = Router::new()
        .route("/compute", post(compute))
        .route("/users", post(insert_user))
        .route("/users/:id", get(get_user))
        .route("/orders/:id", put(update_order))
        .layer(CorsLayer::permissive())
        .with_state(pool);

    let listener = tokio::net::TcpListener::bind("0.0.0.0:3001")
        .await
        .unwrap();
    
    println!("Rust server running on http://0.0.0.0:3001");
    axum::serve(listener, app).await.unwrap();
}

