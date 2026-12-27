#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
url="http://127.0.0.1:${PORT:-4173}/"

svelo_is_running() {
  curl --silent --fail --max-time 1 "$url" | grep -q '<title>Svelo · Photo Studio</title>'
}
if svelo_is_running; then
  open "$url"
  exit 0
fi

node server.js &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for attempt in {1..40}; do
  if svelo_is_running; then
    open "$url"
    echo 'Keep this window open while editing. Press Control-C to stop Svelo.'
    wait "$pid"
    exit 0
  fi
  kill -0 "$pid" 2>/dev/null || exit 1
  sleep 0.15
done
echo "Could not start Svelo at $url"
exit 1
