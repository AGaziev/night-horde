#!/bin/bash
# Provision once per VM as the service user, before deployment. Ubuntu 24.04 x86_64.
set -euo pipefail
umask 022
dir=${HORDE_VOICE_DIR:-/opt/data/silero-cis-v5}
model=ba41b18f6a707ad93605a162998865e7c087153d2e010a26dd02229dab0e672a
wheel='https://download-r2.pytorch.org/whl/cpu/torch-2.12.1%2Bcpu-cp312-cp312-manylinux_2_28_x86_64.whl#sha256=ae4bb28409f5370852bd71af221066236c38d647f780d9b0a7240c330a9c12df'
test "$(uname -m)" = x86_64
python3 -c 'import sys; assert sys.version_info[:2] == (3, 12)'
mkdir -p "$dir"
cd "$dir"
if [[ ! -x fast/bin/python ]]; then
    python3 -m venv fast
fi
fast/bin/python -I -m pip --disable-pip-version-check install --no-cache-dir --retries 3 --timeout 90 \
    'numpy==2.2.6' "$wheel"
if [[ ! -f base.pt ]]; then
    tmp=$(mktemp .base.XXXXXX)
    trap 'rm -f -- "$tmp"' EXIT
    curl -fsSL --proto '=https' --retry 3 --max-time 180 -o "$tmp" https://models.silero.ai/models/tts/ru/v5_cis_base.pt
    echo "$model  $tmp" | sha256sum -c -
    mv "$tmp" base.pt
fi
echo "$model  base.pt" | sha256sum -c -
fast/bin/python -I -c 'import torch,numpy; print(torch.__version__,numpy.__version__)'
