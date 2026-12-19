#!/bin/bash
# shoot.sh OUT VIEWS [opts...]  (runs from the repo given by REPO, default /home/claude/sailing)
unset NODE_OPTIONS
cd ${REPO:-$(dirname "$0")/../..}
exec timeout ${TMO:-900} ${ELECTRON:-/home/claude/tools/node_modules/.bin/electron} --no-sandbox --ozone-platform=headless tools/map/shoot.cjs "$@" 2>&1 | grep --line-buffered -v "dbus\|NODE_OPTION\|Fontconfig"
