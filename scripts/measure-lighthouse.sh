#!/usr/bin/env bash
# Measure a Lighthouse run: duration, peak RSS of its Chrome tree.
set -euo pipefail
cd "$(dirname "$0")/.."
URL="${1:-https://oltrian.com}"
START=$(date +%s)
node scripts/lighthouse-run.mjs "$URL" mobile > /tmp/opencode/lh-measure.json &
LH=$!
PEAK=0
while kill -0 "$LH" 2>/dev/null; do
  SUM=$(ps -eo rss,args | grep -E '[c]hrome-linux64/chrome' | awk '{s+=$1} END {print s+0}')
  [ "$SUM" -gt "$PEAK" ] && PEAK=$SUM
  sleep 3
done
wait "$LH" || true
END=$(date +%s)
echo "{\"url\":\"$URL\",\"durationSec\":$((END-START)),\"peakChromeTreeMB\":$((PEAK/1024))}"
cat /tmp/opencode/lh-measure.json | head -c 300
echo
