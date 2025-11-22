#!/bin/bash

# Start all backends in the background
echo "Starting all backends..."
echo ""

# Function to wait for a service to be ready
wait_for_service() {
    local port=$1
    local name=$2
    local max_attempts=30
    local attempt=0
    
    echo -n "Waiting for $name to be ready on port $port"
    while [ $attempt -lt $max_attempts ]; do
        if curl -s http://localhost:$port/compute -X POST -H "Content-Type: application/json" -d '{"iterations":1}' > /dev/null 2>&1; then
            echo " ✓"
            return 0
        fi
        echo -n "."
        sleep 1
        attempt=$((attempt + 1))
    done
    echo " ✗ (timeout)"
    return 1
}

# Start Rust
echo "Starting Rust..."
if ! command -v cargo &> /dev/null; then
    echo "✗ Cargo not found. Rust is not installed or not in PATH."
    echo "  Install Rust from https://rustup.rs/ or skip Rust backend."
    RUST_PID=""
else
    cd rust
    if ! cargo build --release > ../rust.log 2>&1; then
        echo "✗ Rust build failed. Check rust.log for details."
        cd ..
        RUST_PID=""
    else
        cargo run --release >> ../rust.log 2>&1 &
        RUST_PID=$!
        echo "  Rust process started (PID: $RUST_PID)"
        cd ..
        wait_for_service 3001 "Rust" || echo "  ⚠ Rust may not be ready yet"
    fi
fi

# Start C# (no EF Core)
echo "Starting C# (no EF Core)..."
cd csharp-no-ef
if ! dotnet build -c Release > ../csharp-no-ef.log 2>&1; then
    echo "✗ C# (no EF Core) build failed. Check csharp-no-ef.log for details."
    cd ..
    CSHARP_NO_EF_PID=""
else
    dotnet run -c Release >> ../csharp-no-ef.log 2>&1 &
    CSHARP_NO_EF_PID=$!
    echo "  C# (no EF Core) process started (PID: $CSHARP_NO_EF_PID)"
    cd ..
    wait_for_service 3002 "C# (no EF Core)" || echo "  ⚠ C# (no EF Core) may not be ready yet"
fi

# Start C# (EF Core)
echo "Starting C# (EF Core)..."
cd csharp-ef
if ! dotnet build -c Release > ../csharp-ef.log 2>&1; then
    echo "✗ C# (EF Core) build failed. Check csharp-ef.log for details."
    cd ..
    CSHARP_EF_PID=""
else
    dotnet run -c Release >> ../csharp-ef.log 2>&1 &
    CSHARP_EF_PID=$!
    echo "  C# (EF Core) process started (PID: $CSHARP_EF_PID)"
    cd ..
    wait_for_service 3003 "C# (EF Core)" || echo "  ⚠ C# (EF Core) may not be ready yet"
fi

# Start Bun.js
echo "Starting Bun.js..."
cd bun
if [ ! -d "node_modules" ]; then
    echo "  Installing dependencies..."
    bun install >> ../bun.log 2>&1
fi
bun run server.ts >> ../bun.log 2>&1 &
BUN_PID=$!
echo "  Bun.js process started (PID: $BUN_PID)"
cd ..
wait_for_service 3004 "Bun.js" || echo "  ⚠ Bun.js may not be ready yet"

echo ""
echo "=========================================="
echo "All backends started!"
echo "PIDs: Rust=$RUST_PID, C#(no EF)=$CSHARP_NO_EF_PID, C#(EF)=$CSHARP_EF_PID, Bun=$BUN_PID"
echo ""
echo "Logs:"
echo "  - rust.log"
echo "  - csharp-no-ef.log"
echo "  - csharp-ef.log"
echo "  - bun.log"
echo ""
echo "To stop all backends, run: ./stop-all.sh"
if [ -n "$RUST_PID" ] && [ -n "$CSHARP_NO_EF_PID" ] && [ -n "$CSHARP_EF_PID" ] && [ -n "$BUN_PID" ]; then
    echo "Or kill individual processes: kill $RUST_PID $CSHARP_NO_EF_PID $CSHARP_EF_PID $BUN_PID"
else
    PIDS_TO_KILL=""
    [ -n "$RUST_PID" ] && PIDS_TO_KILL="$PIDS_TO_KILL $RUST_PID"
    [ -n "$CSHARP_NO_EF_PID" ] && PIDS_TO_KILL="$PIDS_TO_KILL $CSHARP_NO_EF_PID"
    [ -n "$CSHARP_EF_PID" ] && PIDS_TO_KILL="$PIDS_TO_KILL $CSHARP_EF_PID"
    [ -n "$BUN_PID" ] && PIDS_TO_KILL="$PIDS_TO_KILL $BUN_PID"
    [ -n "$PIDS_TO_KILL" ] && echo "Or kill individual processes: kill$PIDS_TO_KILL"
fi
echo "=========================================="

# Save PIDs to file (only non-empty PIDs)
PIDS_TO_SAVE=""
[ -n "$RUST_PID" ] && PIDS_TO_SAVE="$PIDS_TO_SAVE $RUST_PID"
[ -n "$CSHARP_NO_EF_PID" ] && PIDS_TO_SAVE="$PIDS_TO_SAVE $CSHARP_NO_EF_PID"
[ -n "$CSHARP_EF_PID" ] && PIDS_TO_SAVE="$PIDS_TO_SAVE $CSHARP_EF_PID"
[ -n "$BUN_PID" ] && PIDS_TO_SAVE="$PIDS_TO_SAVE $BUN_PID"
echo "$PIDS_TO_SAVE" > .pids

