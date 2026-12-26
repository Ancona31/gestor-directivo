#!/usr/bin/env bash
# Ningún guardado nuevo sin la regla que protege lo que otra persona acaba de poner (scripts/verificar-guardados.mjs).
set -euo pipefail
cd "$(dirname "$0")/../.."
BD_LOCAL="${BD_LOCAL:-gestor_local}" node scripts/verificar-guardados.mjs --bd
