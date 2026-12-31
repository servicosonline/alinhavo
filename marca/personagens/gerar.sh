#!/usr/bin/env bash
# Redesenha os SVG daqui e as versões leves do app (apps/web/public/personagens). Precisa de Python com numpy.
set -euo pipefail
cd "$(dirname "$0")"
python desenhar.py
