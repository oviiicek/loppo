#!/bin/sh
# types -> one bundle -> dist/kseft.html (single file) and dist/app/ (installable web app)
set -e
cd "$(dirname "$0")"
PATH="$PWD/node_modules/.bin:$PATH:/opt/npm-tools/node_modules/.bin"
tsc --noEmit -p .
mkdir -p dist
esbuild src/main.ts --bundle --minify --format=iife --target=es2020 --charset=utf8 --outfile=dist/game.js --log-level=warning
python3 tools/pack.py
