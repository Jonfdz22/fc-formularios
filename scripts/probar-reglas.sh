#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/docs" "$tmp/tests"
cp "${1:-docs/firestore.rules}" "$tmp/docs/firestore.rules"
cp tests/reglas.mjs "$tmp/tests/"
cp firebase.pruebas.json "$tmp/"
cd "$tmp"
npm install --no-audit --no-fund --ignore-scripts firebase-tools@14.22.0 firebase@11.10.0 @firebase/rules-unit-testing@4.0.1
./node_modules/.bin/firebase emulators:exec --config firebase.pruebas.json --only firestore --project demo-relma 'node tests/reglas.mjs'
