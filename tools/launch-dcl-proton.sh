#!/usr/bin/env bash
# Opens the local preview in a WINDOWS Decentraland client running under
# Proton/Wine on Linux (e.g. installed through the Epic Games launcher).
# The normal `npm run dcl` uses a decentraland:// deep link, which a Proton
# install doesn't register, so it can't open the client by itself.
#
# Usage:  terminal 1: npm run dcl -- --no-client     (preview server)
#         terminal 2: npm run dcl:proton             (this script)
#
# Machine-specific paths go in .env.local (git-ignored). See .env.example.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f .env.local ]] && source .env.local

: "${DCL_GAME_DIR:?Set DCL_GAME_DIR in .env.local (folder containing Decentraland.exe)}"
: "${DCL_PROTON:?Set DCL_PROTON in .env.local (path to the proton script)}"
: "${DCL_COMPAT_DATA:?Set DCL_COMPAT_DATA in .env.local (Proton compatdata folder for the game)}"
PORT="${DCL_PORT:-8000}"
POSITION="${DCL_POSITION:-0,0}"
# The client's built-in MCP automation server (screenshots, walking, clicks,
# scene logs) for AI agents: http://127.0.0.1:${MCP_PORT}/unity-explorer-mcp
MCP_PORT="${DCL_MCP_PORT:-8123}"
# The client's own terrain (grass and trees) around the scene's parcels. Off by default: the Storm Spire is walled in by
# its cliff rim, and the terrain shows over it. DCL_LANDSCAPE=true brings it back.
LANDSCAPE="${DCL_LANDSCAPE:-false}"

if ! curl -sf "http://127.0.0.1:${PORT}/about" >/dev/null; then
  echo "Preview server isn't running on port ${PORT}. Start it first: npm run dcl -- --no-client --port ${PORT}" >&2
  exit 1
fi

# The client allows one instance: close a running one and clear its lock.
# (Under Wine the game process shows a Z:\ path, so match on the exe name.)
if pgrep -f 'Decentraland\.exe' >/dev/null; then
  echo "Closing the running Decentraland client…"
  pkill -f 'Decentraland\.exe' || true
  for _ in $(seq 1 20); do pgrep -f 'Decentraland\.exe' >/dev/null || break; sleep 0.5; done
  pkill -9 -f 'Decentraland\.exe' || true
fi
rm -f "${DCL_COMPAT_DATA}/pfx/drive_c/users/steamuser/AppData/LocalLow/Decentraland/Explorer/instance.lock"

export STEAM_COMPAT_CLIENT_INSTALL_PATH="$(dirname "$DCL_PROTON")"
export STEAM_COMPAT_DATA_PATH="$DCL_COMPAT_DATA"
export STEAM_COMPAT_INSTALL_PATH="$DCL_GAME_DIR"
export WINEPREFIX="$DCL_COMPAT_DATA/pfx"
export WINEESYNC=1 WINEFSYNC=1

cd "$DCL_GAME_DIR"
setsid nohup python3 "$DCL_PROTON" waitforexitandrun ./Decentraland.exe \
  --skip-version-check --realm "http://127.0.0.1:${PORT}" --position "$POSITION" --local-scene true --dclenv org \
  --mcp --mcp-port "$MCP_PORT" --landscape-terrain-enabled "$LANDSCAPE" \
  >/dev/null 2>&1 </dev/null &
echo "Launched Decentraland client -> http://127.0.0.1:${PORT} at ${POSITION} (MCP on :${MCP_PORT})"
