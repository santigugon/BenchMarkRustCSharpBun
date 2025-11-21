#!/bin/bash

if [ -f .pids ]; then
    PIDS=$(cat .pids)
    echo "Stopping backends (PIDs: $PIDS)..."
    kill $PIDS 2>/dev/null
    rm .pids
    echo "All backends stopped."
else
    echo "No .pids file found. Backends may not be running."
    echo "You can manually kill processes on ports 3001-3004"
fi

