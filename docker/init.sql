-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Create tables with 1:n relationship
-- Users table (1)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL DEFAULT (gen_random_uuid()::text || '@example.com'),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Orders table (n) - each user can have many orders
CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_name VARCHAR(255) NOT NULL,
    amount DECIMAL(10, 2) NOT NULL,
    status VARCHAR(50) DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Insert some sample data
DO $$
DECLARE
    user1_id UUID := gen_random_uuid();
    user2_id UUID := gen_random_uuid();
    user3_id UUID := gen_random_uuid();
BEGIN
    INSERT INTO users (id, name, email) VALUES 
        (user1_id, 'John Doe', 'john@example.com'),
        (user2_id, 'Jane Smith', 'jane@example.com'),
        (user3_id, 'Bob Johnson', 'bob@example.com')
    ON CONFLICT (email) DO NOTHING;

    INSERT INTO orders (user_id, product_name, amount, status) VALUES 
        (user1_id, 'Laptop', 1299.99, 'completed'),
        (user1_id, 'Mouse', 29.99, 'pending'),
        (user2_id, 'Keyboard', 79.99, 'completed'),
        (user2_id, 'Monitor', 299.99, 'completed'),
        (user3_id, 'Headphones', 149.99, 'pending')
    ON CONFLICT DO NOTHING;
END $$;

