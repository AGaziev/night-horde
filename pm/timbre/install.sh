#!/bin/bash
# Ubuntu 24.04 x86_64. Run as the service user in a new versioned directory.
set -euo pipefail
cd "${HORDE_TIMBRE_DIR:-/opt/data/nh-timbre-v1}"
sha256sum -c timbre.sha256
python3 -m venv fast
fast/bin/python -I -m pip --disable-pip-version-check install --only-binary=:all: --no-cache-dir \
    numpy==2.2.6 praat-parselmouth==0.4.7 scipy==1.16.3 onnxruntime==1.32.0
blas=$(realpath fast/lib/python3.12/site-packages/scipy.libs/*openblas*)
g++ -I. -O3 -march=native -std=c++17 -ffast-math -shared -fPIC -pthread synth.cc "$blas" -o synth.so
fast/bin/python -I -c 'import scipy.signal,ctypes; ctypes.CDLL("./synth.so")'
