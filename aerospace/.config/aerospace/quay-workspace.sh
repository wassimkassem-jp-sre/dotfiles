#!/usr/bin/env bash
# Open (or focus) the quay workspace: one Chrome window with quay and Google
# Calendar, pinned to workspace Q on the laptop screen (see aerospace.toml).
# Run by AeroSpace at startup and by alt-q.
set -euo pipefail
QUAY_URL=${QUAY_URL:-http://127.0.0.1:7777}
CAL_URL=${CAL_URL:-https://calendar.google.com}
CHROME=com.google.Chrome

if aerospace list-windows --workspace Q --app-bundle-id "$CHROME" 2>/dev/null | grep -q .; then
  exec aerospace workspace Q
fi

# quay runs as a launchd agent; give it a moment after login.
for _ in $(seq 1 30); do
  curl -sf -o /dev/null "$QUAY_URL/api/meta" && break
  sleep 1
done

chrome_windows() { aerospace list-windows --monitor all --app-bundle-id "$CHROME" --format '%{window-id}' 2>/dev/null | sort; }
before=$(chrome_windows)
open -na "Google Chrome" --args --new-window "$QUAY_URL" "$CAL_URL"

# Find the window that appeared and pin it to Q, whatever tab ended up active.
for _ in $(seq 1 20); do
  sleep 0.5
  new=$(comm -13 <(echo "$before") <(chrome_windows) | head -1)
  [[ -n $new ]] && break
done
[[ -n ${new:-} ]] && aerospace move-node-to-workspace --window-id "$new" Q
aerospace workspace Q
