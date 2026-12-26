#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
url="http://127.0.0.1:${PORT:-4173}/"

luma_esta_activa() {
  curl --silent --fail --max-time 1 "$url" | grep -q '<title>Luma · Estudio de fotografía</title>'
}
if luma_esta_activa; then
  open "$url"
  exit 0
fi

node server.js &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for intento in {1..40}; do
  if luma_esta_activa; then
    open "$url"
    echo 'Dejá esta ventana abierta mientras editás. Para detener Luma, presioná Control y C.'
    wait "$pid"
    exit 0
  fi
  kill -0 "$pid" 2>/dev/null || exit 1
  sleep 0.15
done
echo "No se pudo iniciar Luma en $url"
exit 1
