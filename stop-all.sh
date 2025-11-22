#!/bin/bash

echo "Stopping all backends..."

# Kill processes by PID if .pids file exists
if [ -f .pids ]; then
    PIDS=$(cat .pids)
    if [ -n "$PIDS" ]; then
        echo "Killing processes from .pids file: $PIDS"
        for pid in $PIDS; do
            if kill -0 "$pid" 2>/dev/null; then
                echo "  Killing PID $pid"
                kill "$pid" 2>/dev/null
            fi
        done
        # Wait a bit for processes to die
        sleep 1
        # Force kill if still running
        for pid in $PIDS; do
            if kill -0 "$pid" 2>/dev/null; then
                echo "  Force killing PID $pid"
                kill -9 "$pid" 2>/dev/null
            fi
        done
    fi
    rm -f .pids
fi

# Also kill processes by port number (more reliable)
PORTS=(3001 3002 3003 3004)
for port in "${PORTS[@]}"; do
    PID=$(lsof -ti:$port 2>/dev/null)
    if [ -n "$PID" ]; then
        echo "Killing process on port $port (PID: $PID)"
        kill "$PID" 2>/dev/null
        sleep 0.5
        # Force kill if still running
        if kill -0 "$PID" 2>/dev/null; then
            echo "  Force killing PID $PID on port $port"
            kill -9 "$PID" 2>/dev/null
        fi
    fi
done

echo "All backends stopped."

