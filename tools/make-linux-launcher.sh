#!/bin/bash
# ─────────────────────────────────────────────────────────────
#  DataB Flow — Instala "DataB Flow" como app con ícono (Linux)
#  Uso: bash tools/make-linux-launcher.sh              instalar
#       bash tools/make-linux-launcher.sh --uninstall  desinstalar
#  Puerto distinto: PORT=8080 bash tools/make-linux-launcher.sh
#  No usa sudo: instala solo para el usuario actual.
# ─────────────────────────────────────────────────────────────

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
APP_NAME="DataB Flow"
PORT="${PORT:-3000}"
ICON="$SCRIPT_DIR/icons/datab-flow_icon.png"

DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
APP_DIR="$DATA_HOME/datab-flow"
MENU_FILE="$DATA_HOME/applications/datab-flow.desktop"
LAUNCHER="$APP_DIR/launch.sh"

# Carpeta del Escritorio (según el idioma: Desktop, Escritorio, …)
desktop_dir() {
  local d=""
  if command -v xdg-user-dir >/dev/null; then d="$(xdg-user-dir DESKTOP 2>/dev/null)"; fi
  if [ -z "$d" ] || [ "$d" = "$HOME" ]; then
    for c in "$HOME/Desktop" "$HOME/Escritorio"; do
      if [ -d "$c" ]; then d="$c"; break; fi
    done
  fi
  if [ -d "$d" ] && [ "$d" != "$HOME" ]; then echo "$d"; fi
}

if [ "${1:-}" = "--uninstall" ]; then
  # Detener solo el servidor que arrancó el lanzador
  PID="$(cat "$APP_DIR/server.pid" 2>/dev/null || true)"
  if [ -n "$PID" ] && ps -p "$PID" -o args= 2>/dev/null | grep -qF "$PROJECT_DIR/server.js"; then
    kill "$PID" 2>/dev/null || true
  fi
  DESK="$(desktop_dir)"
  [ -n "$DESK" ] && rm -f "$DESK/datab-flow.desktop"
  rm -f "$MENU_FILE" "$LAUNCHER" "$APP_DIR/server.pid"
  rmdir "$APP_DIR" 2>/dev/null || true
  echo "✅ Desinstalado. La carpeta del proyecto no se toca."
  exit 0
fi

if [ "$(uname -s)" != "Linux" ]; then
  echo "⚠️  Este script es solo para Linux."
  echo "   Mac:     bash tools/make-mac-app.sh"
  echo "   Windows: tools/make-win-shortcut.bat"
  exit 1
fi

# La ruta de Node se guarda al instalar: desde un ícono el PATH no
# siempre incluye instalaciones hechas con nvm u otros gestores.
NODE="$(command -v node || true)"
if [ -z "$NODE" ]; then
  echo "[ERROR] No se encontró Node.js. Instalalo y volvé a correr este script."
  exit 1
fi

echo "📦 Instalando ${APP_NAME}..."
mkdir -p "$APP_DIR" "$DATA_HOME/applications"

# ── Lanzador ─────────────────────────────────────────────────
{
  echo '#!/bin/bash'
  printf 'PROJECT_DIR=%q\n' "$PROJECT_DIR"
  printf 'NODE=%q\n' "$NODE"
  printf 'PORT=%q\n' "$PORT"
  printf 'PID_FILE=%q\n' "$APP_DIR/server.pid"
  cat << 'BODY'
URL="http://localhost:$PORT"
SERVER="$PROJECT_DIR/server.js"

fail() {
  echo "$1" >&2
  if command -v notify-send >/dev/null; then notify-send "DataB Flow" "$1"
  elif command -v zenity >/dev/null; then zenity --error --title="DataB Flow" --text="$1"
  fi
  exit 1
}

open_browser() { xdg-open "$URL" >/dev/null 2>&1 || fail "Abrí el navegador en $URL"; }

healthy() {
  "$NODE" -e "require('http').get({host:'127.0.0.1',port:$PORT,path:'/api/health'},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
}

[ -x "$NODE" ] || fail "No se encontró Node.js. Volvé a correr tools/make-linux-launcher.sh"
[ -f "$SERVER" ] || fail "No se encontró el proyecto. Si moviste la carpeta, volvé a correr tools/make-linux-launcher.sh"

# Reiniciar solo el servidor que arrancó este lanzador
RESTARTING=false
OLD_PID="$(cat "$PID_FILE" 2>/dev/null)"
if [ -n "$OLD_PID" ] && ps -p "$OLD_PID" -o args= 2>/dev/null | grep -qF "$SERVER"; then
  RESTARTING=true
  kill "$OLD_PID" 2>/dev/null
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    kill -0 "$OLD_PID" 2>/dev/null || break
    sleep 0.2
  done
elif healthy; then
  # Ya lo levantaron desde la terminal: no se toca, solo se abre
  open_browser
  exit 0
fi

cd "$PROJECT_DIR" || fail "No se pudo entrar a $PROJECT_DIR"
PORT="$PORT" NO_OPEN=1 nohup "$NODE" "$SERVER" >> "$PROJECT_DIR/server.log" 2>&1 &
SERVER_PID=$!
echo "$SERVER_PID" > "$PID_FILE"

# Esperar a que responda (máx. 8 segundos)
for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16; do
  sleep 0.5
  kill -0 "$SERVER_PID" 2>/dev/null || break
  if healthy; then
    # Al reiniciar no se abre otra pestaña
    [ "$RESTARTING" = false ] && open_browser
    exit 0
  fi
done

fail "El servidor no arrancó. Revisá $PROJECT_DIR/server.log"
BODY
} > "$LAUNCHER"
chmod +x "$LAUNCHER"

# ── Entrada del menú de aplicaciones ─────────────────────────
cat > "$MENU_FILE" << DESKTOP
[Desktop Entry]
Type=Application
Version=1.0
Name=$APP_NAME
Comment=Limpieza de listas de contactos
Exec="$LAUNCHER"
Icon=$ICON
Terminal=false
Categories=Office;Utility;
DESKTOP
chmod +x "$MENU_FILE"
command -v update-desktop-database >/dev/null && \
  update-desktop-database "$DATA_HOME/applications" >/dev/null 2>&1 || true

# ── Acceso en el Escritorio ──────────────────────────────────
DESKTOP_DIR="$(desktop_dir)"
if [ -n "$DESKTOP_DIR" ]; then
  cp "$MENU_FILE" "$DESKTOP_DIR/datab-flow.desktop"
  chmod +x "$DESKTOP_DIR/datab-flow.desktop"
  # GNOME: marcarlo como confiable para que se pueda abrir
  command -v gio >/dev/null && \
    gio set "$DESKTOP_DIR/datab-flow.desktop" metadata::trusted true 2>/dev/null || true
  echo "✓ Acceso en el Escritorio: $DESKTOP_DIR/datab-flow.desktop"
fi

echo "✅ Listo: buscá \"$APP_NAME\" en el menú de aplicaciones"
