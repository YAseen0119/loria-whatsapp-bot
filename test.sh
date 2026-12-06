#!/usr/bin/env bash
# test.sh — Run the LORIA bot locally in dry-run mode and execute the full
# simulated conversation (test-client.js). Usage: ./test.sh
set -u
cd "$(dirname "$0")"

export DRY_RUN=true VERIFY_TOKEN=test123 PORT=3000 BASE_URL=http://localhost:3000
rm -f sessions.json orders.json sent_messages.json server.log

echo "Starting server (dry-run)..."
node server.js > server.log 2>&1 &
SERVER_PID=$!
sleep 1.5

node test-client.js
TEST_STATUS=$?

echo ""
echo "== orders.json =="
cat orders.json 2>/dev/null || echo "(no orders file)"
echo ""
echo "== final session state =="
python3 -c "import json; d=json.load(open('sessions.json')); print(json.dumps(d, indent=2, ensure_ascii=False))" 2>/dev/null || echo "(no sessions file)"

kill $SERVER_PID 2>/dev/null
exit $TEST_STATUS
