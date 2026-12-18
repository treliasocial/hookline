#!/bin/sh
# Joins src/*.js into app.js (one closure). Edit the parts, then run: sh build.sh
cd "$(dirname "$0")" && cat src/*.js > app.js && node --check app.js && echo "app.js built ($(wc -l < app.js) lines)"
