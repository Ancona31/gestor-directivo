# Guiones de la revisión del PR 257

Rama solo para repetir las pruebas; no se une. Datos ficticios y Postgres local.

- `base/`: `siembra.sql`, `mas.sql` y `comun.sql` arman los datos; `igual.py` y `compara.py`, los 1,932 casos contra `develop`; `dos.py` y `dos_correr.py`, los 24 choques con dos conexiones; `estres*.py`, los interbloqueos; `clave.py`, la clave repetida; `vecino.py`, el otro hospital; `mide.py`, los tiempos.
- `pantalla/`: pruebas de Playwright. Se copian a `e2e/`.
- Las rutas a `scratchpad` y los nombres de las bases son del equipo donde se corrieron: hay que cambiarlos. Piden `psycopg2`.
