#!/bin/bash

echo "Starting Facial Emotion Detection Web App..."
echo "=========================================="
echo ""
echo "Opening in browser: http://localhost:3002"
echo ""
echo "Press Ctrl+C to stop the server"
echo ""

cd "$(dirname "$0")"
python app.py


