#!/bin/sh
cd "$(dirname "$0")"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
(sleep 2; open http://127.0.0.1:8743/) &
exec node server.js
