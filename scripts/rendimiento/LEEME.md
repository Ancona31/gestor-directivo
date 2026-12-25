# Medir el rendimiento de Argus

Repite las mediciones de la auditoría del 23-dic-2026 y la prueba de carga del 24-dic-2026. Los números y las metas están en `docs/estado/modulos/rendimiento.md`.

Todo corre contra el Supabase local y con datos ficticios; los guiones se niegan a salir de `127.0.0.1`. Varios guardan cosas en la base local.

## Preparar

Hace falta Docker, `psql` y `npm ci`. Desde la raíz del repositorio:

```bash
npm run supabase:local                      # base local y .env.local
scripts/supabase-local.sh reiniciar         # BORRA la base local y la recrea vacía
scripts/rendimiento/montar.sh datos         # demo ficticia
scripts/rendimiento/montar.sh compilar      # la app, hablando con el intermediario
scripts/rendimiento/montar.sh arrancar      # app en :3101, intermediario en :55001
```

El intermediario se pone entre la app y Supabase: anota cada viaje y le agrega latencia (15 ms = base cerca, 80 ms = base lejos). Al terminar: `montar.sh parar`. Si después usas la app para otra cosa, vuelve a compilarla con `npm run build`.

## Una persona

Se corren con `node scripts/rendimiento/<guion>`, de uno en uno. Los tiempos van en ms: mediana y, entre corchetes, el menor y el mayor. La primera toma se descarta.

| Guion                                                | Qué mide                                                                                    | Ejemplo                           |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------- |
| `pantallas.mjs [quien] [latencias] [tomas] [equipo]` | Entrar a Censo, Hoy, Pase, Pendientes y Quirófano: la primera vez y al volver               | `pantallas.mjs residente 15,80 5` |
| `ficha.mjs [quien] [latencia] [tomas]`               | Abrir una ficha y pasar rápido por 5 pacientes                                              | `ficha.mjs jefe 80`               |
| `guardar.mjs [latencia] [tomas]`                     | Agregar y palomear un pendiente, y cuándo lo ve otra persona                                | `guardar.mjs 15`                  |
| `guardados.mjs [latencia] [tomas] [cuáles]`          | Los guardados de la fase 1: alergias, cama, estado, egreso, datos de la cirugía y proveedor | `guardados.mjs 15 5 cama,egreso`  |
| `completar.mjs [latencia]`                           | Contestar en «Completar ingreso»                                                            | `completar.mjs 15`                |
| `pin.mjs [latencia] [tomas]`                         | Del PIN a Hoy, en iPhone simulado                                                           | `pin.mjs 15`                      |
| `quirofano.mjs [latencia] [tomas]`                   | Cambiar de semana, ir a Mes y mover una cirugía                                             | `quirofano.mjs 80`                |
| `diagnosticos.mjs [latencia] [tomas]`                | Buscar un diagnóstico y un procedimiento                                                    | `diagnosticos.mjs 80`             |
| `fotos.mjs [equipo] [latencia] [tomas]`              | Elegir, guardar y abrir una radiografía; las 4 fotos del Pase                               | `fotos.mjs android_medio 15`      |

`quien`: `jefe`, `residente` o un nombre completo. `equipo`: `computadora`, `computadora_hospital`, `iphone`, `android_medio` o `android_basico`.

## Muchas personas

```bash
PGPASSWORD=postgres psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -f scripts/rendimiento/carga/gente.sql
node scripts/rendimiento/carga/grabar.mjs   # con cada versión de la app; ~1 minuto
scripts/rendimiento/montar.sh limitar       # Supabase en 2 núcleos y 1 GB, parecido a Micro
taskset -c 2,3 node scripts/rendimiento/carga/gentio.mjs 50
taskset -c 2,3 node scripts/rendimiento/carga/gentio.mjs 100
taskset -c 2,3 node scripts/rendimiento/carga/gentio.mjs 50 60 0    # nadie guarda
taskset -c 2,3 node scripts/rendimiento/carga/gentio.mjs 50 20 120  # pico
scripts/rendimiento/montar.sh soltar
```

Hacen falta 4 núcleos: dos para Supabase y dos para simular a las personas. `gentio.mjs` repite lo que graba `grabar.mjs`; sus parámetros están al inicio del archivo.

## Para no engañarse

- Los conteos de viajes son firmes. Los segundos son orden de magnitud: sirven para comparar dos versiones en la misma máquina y el mismo día, sin otra cosa corriendo.
- Se mide hasta que la persona ve el resultado o puede seguir, no hasta que acaba una animación. En `guardar.mjs`, `cede` es cuando la hoja suelta la pantalla y `fuera` cuando deja de verse.
- Los viajes se separan por persona con la dirección ficticia de cada sesión. `sinDueno` debe dar 0.
- Son los pasos de la auditoría, reescritos. Contra la tabla del 23-dic solo cuentan las diferencias grandes; para comparar fino, mide las dos versiones con estos guiones.
- Si una pantalla sale «EN ERROR», su tiempo no vale.
- La carga no incluye el servidor de Next ni el navegador, y todas las personas son médicos y residentes de un mismo servicio.
- No sustituye a un teléfono real, Safari ni la nube.
- El aviso `MODULE_TYPELESS_PACKAGE_JSON` de Node es normal.
