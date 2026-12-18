#!/bin/bash
# Build outside the repository. Only the files listed in the manifest go to the server.
set -euo pipefail
src=$(cd "$(dirname "$0")" && pwd)
build=$(mktemp -d)
echo "Build directory $build"
cd "$build"
uv venv --python 3.12 .venv
uv pip install --no-deps -r "$src/packages.txt"
mkdir -p rvc_python/lib
touch rvc_python/__init__.py
cp -R .venv/lib/python3.12/site-packages/rvc_python/lib/infer_pack rvc_python/lib/
cp "$src"/*.py .
source .venv/bin/activate
models=(Muradin Uther Maiev Rexxar Necromancer Jaina Goblins-Gazlowe Tyrande)
python fetch.py cv "${models[@]}"
shasum -a 256 -c "$src/inputs.sha256"
python cv8.py
python foldq.py
python subset.py "${models[@]}"
python pack.py "${models[@]}"
shasum -a 256 -c "$src/../../app/server/timbre.sha256"
