# Guiones que reproducen las pérdidas de la fase 1

Respaldo temporal, sin PR. Al construir pasan a `supabase/tests/` como pruebas. Solo datos ficticios y base local.

1. `BD_LOCAL=base_f1 npm run bd:reiniciar`
2. Una copia por guion: `createdb -T base_f1 base_f1_piso` (y `_quirofano`, `_material`, `_acceso`, `_alergias`).
3. `bash alergias.sh base_f1_alergias`; los otros cuatro, sin argumentos. Cada uno tarda menos de 10 s.

`maqueta.py` genera las pantallas de la maqueta en una carpeta `project/`, que debe existir.
Qué debe salir y por qué: `docs/propuestas/fase-1-guardados.md`.
