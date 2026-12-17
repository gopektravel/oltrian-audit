#!/usr/bin/env bash
# Local CI: run before every push (never push-to-see-red).
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== typecheck =="
npx tsc --noEmit

echo "== tests =="
npx vitest run

echo "== schema check (memory pglite) =="
npx tsx scripts/check-schema.ts > /tmp/opencode/audit-schema-check.json
node -e "const r=require('/tmp/opencode/audit-schema-check.json'); if(!r.tables.includes('audits')) throw new Error('schema missing audits'); console.log('schema ok:', r.tables.length, 'tables')"

echo "== build =="
npx next build

echo "ALL GREEN"
