#!/usr/bin/env bash
# Compile the app into out/.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf out && mkdir -p out
javac -encoding UTF-8 -d out -cp "lib/*" src/*.java
echo "Built. Run: java -cp 'out:lib/*' Main"
