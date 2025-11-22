#!/bin/bash

# Manual start script - starts each backend in a separate terminal window
# This is useful for debugging as you can see the output directly

echo "This script will start each backend in a new terminal window."
echo "Make sure you have terminal emulator that supports -e flag (like xterm, gnome-terminal, etc.)"
echo ""
read -p "Press Enter to continue or Ctrl+C to cancel..."

# Detect terminal
if command -v gnome-terminal &> /dev/null; then
    TERM_CMD="gnome-terminal --"
elif command -v xterm &> /dev/null; then
    TERM_CMD="xterm -e"
elif command -v osascript &> /dev/null; then
    # macOS Terminal
    echo "Starting backends in new Terminal windows (macOS)..."
    
    cd "$(dirname "$0")"
    
    # Rust
    osascript -e "tell app \"Terminal\" to do script \"cd '$(pwd)/rust' && cargo run --release\""
    sleep 2
    
    # C# (no EF Core)
    osascript -e "tell app \"Terminal\" to do script \"cd '$(pwd)/csharp-no-ef' && dotnet build -c Release && dotnet run -c Release\""
    sleep 2
    
    # C# (EF Core)
    osascript -e "tell app \"Terminal\" to do script \"cd '$(pwd)/csharp-ef' && dotnet build -c Release && dotnet run -c Release\""
    sleep 2
    
    # Bun.js
    osascript -e "tell app \"Terminal\" to do script \"cd '$(pwd)/bun' && bun run server.ts\""
    
    echo "All backends started in separate Terminal windows!"
    exit 0
else
    echo "No supported terminal found. Please start backends manually:"
    echo ""
    echo "Terminal 1: cd rust && cargo run --release"
    echo "Terminal 2: cd csharp-no-ef && dotnet build -c Release && dotnet run -c Release"
    echo "Terminal 3: cd csharp-ef && dotnet build -c Release && dotnet run -c Release"
    echo "Terminal 4: cd bun && bun run server.ts"
    exit 1
fi

