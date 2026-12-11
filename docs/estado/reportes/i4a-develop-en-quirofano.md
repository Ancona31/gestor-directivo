# I4A · develop (correcciones de Acceso 0822–0827) fusionado en Quirófano (11 dic 2026)

Rama local `i4a-develop-en-quirofano` (sin push), desde `origin/quirofano` (`44edb23c`). Una fusión `--no-ff` de `origin/develop` (`7a6cc978`, PR #72 de Acceso). Stack propio
de Supabase `argus-i4a` (API 55910, base 55911), base simple `gestor_i4a`.

## Conflictos

Solo dos archivos cambiaron en los dos lados desde la base común (`70d89854`):

| Archivo | Cómo |
|---|---|
| `src/tipos/bd.ts` | No se fusionó a mano: regenerado con `npm run tipos:bd` contra el stack con 0001–0904 (Acceso 0822–0827 y Quirófano 0850–0904). Frente a `origin/quirofano` suma exactamente lo de Acceso (+66/−2); `tipos:bd:verificar` en verde. |
| `supabase/tests/999_guardas_globales.sql` | Se suman las dos listas blancas: primero Acceso (0822–0826), luego Quirófano (0850–0904), en orden de migración. |

## Lo de Acceso que Quirófano usa o roza

**Contrato (sin cambios, comprobado).** Ninguna de 0822–0827 define, borra, cambia permisos ni
redefine `app.contexto_acceso()`, `app.unidad_de_acceso()`, `app.servicio_colegiada()`,
`app.servicio_proveedor()` ni `app.es_moderador()`, ni las que estas llaman (`app.sesion`, `app.jefe`,
`app.moderador`, `app.anfitrion_de`). Firmas en la base fusionada: `contexto_acceso()` → tabla
(personal_id, nombre, unidad_id, grupo, servicio_id, servicio_anfitrion_id, servicio_origen_nombre,
via, es_moderador, referencia, empresa); las otras cuatro sin argumentos (uuid/boolean). Develop no
toca `src/lib/datos/acceso.ts`, `/proveedor`, el proxy, la navegación ni `src/lib/navegacion`. En
`/colegiada` solo agrega «Quitar la espera del PIN» al menú del moderador (Acceso puro).
`JefeVigente` gana `titular` (campo nuevo; nada de Quirófano construye ese tipo).

**Ninguna función de Acceso pisa a Quirófano ni al revés.** Ninguna función que 0822–0827 crea o
redefine aparece en 0850–0904. Las tablas que tocan son de Acceso (`privado.*`, `eventos_acceso`) y un
disparador nuevo `after insert on public.unidades` (`codigo_hospital_nuevo`: toda unidad nace con su
dirección). Las pruebas de Quirófano que siembran dos unidades pasan con él (bd:todo, Supabase, reloj).

**Zona fija (0827).** Solo cambia `app.primer_arranque` (la unidad nace con el valor por omisión de
la columna `unidades.zona_horaria`, igual a `app.zona_horaria_de_fabrica()`) y `app.recuperar_jefe`
(zona del servicio del jefe). Quirófano no llama a ninguna de las dos; `app.zona_horaria_unidad`
(0850) lee la columna con caída a `zona_horaria_de_fabrica()`, que no cambió. Sin efecto en Quirófano.

**Scripts y guardas compartidos.** Develop no toca `scripts/bd-local.sh`, `probar-vaciar.sh`,
`bd-reloj.sh`, `verificar*.mjs` ni `supabase/demo/`; quedan como en Quirófano. Acceso no crea tablas
en `public`, así que `vaciar-pacientes.sql` no cambia. Develop sí cambia `playwright.config.ts` (tercera
copia de la app sin pimienta, puerto+2), `supabase/config.toml` (anónimos 1000/h), `ci.yml` (paso de
primer arranque) y `Pantalla.tsx` (el subtítulo cede antes); fusión limpia, nada de Quirófano se pierde.

**Orden de migraciones.** `BASE_REF=origin/develop npm run verificar`: «✓ Migraciones en orden» (solo
el aviso habitual de huecos), frontera, secretos y aislamiento en verde.

No hizo falta costura SQL (0905–0919 sin usar).

## Verificación (árbol de la fusión `d1a4d987`; el commit siguiente solo agrega este reporte)

| Verificación | Resultado |
|---|---|
| `npm run lint` | verde |
| `npm run tipos` | verde |
| `npm run formato:verificar` | verde |
| `npm run pruebas` (vitest, 3 workers) | 194 archivos, 2048 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | verde |
| `npm run build` | verde |
| `BD_LOCAL=gestor_i4a npm run bd:todo` | 167/167 ✓ |
| `supabase:local` + `supabase:probar` (argus-i4a) | 178/178 ✓ |
| `scripts/bd-reloj.sh` 07:05, 00:10, 31-dic 23:50 | las tres horas ✓ (534 ✓, 0 ✗) |
| `scripts/probar-vaciar.sh` | verde |
| `scripts/probar-demo.sh` | verde |
| `tipos:bd:verificar` | ✓ al día |
| e2e completa (`--trace off`, 3 workers) | 795: **586 pasan, 183 se saltan, 26 fallan** (28,1 min) |

### Las 26 fallas de la e2e, una por una

- **23 de WebKit** (Piso): `barra-pegada-abajo` ×2, `campos-fecha-hora` ×4, `censo-contraido` ×2,
  `censo-impreso` ×2, `columnas-tipo-hospital` ×5 (incluida «teléfono 390», que también lanza WebKit),
  `egresos-de-hoy`, `encabezado-telefono`, `ingreso-tras-alta-voluntaria`, `labs-bateria`,
  `navegacion-inmediata`, `opciones-un-toque` ×2, `recorte-fotos`. Todas: `browserType.launch:
  Executable doesn't exist at /opt/pw-browsers/webkit-2359/pw_run.sh` (aquí no está instalado). Ambiente,
  no código. **Matiz sobre lo que dice Acceso:** el «se omite solo si no está instalado» existe solo en
  `e2e/apoyo/primer-arranque-piso.ts`; las demás pruebas de WebKit siguen fallando sin el ejecutable
  salvo con `E2E_WEBKIT=0`. «teléfono 390» repetida sola: falla igual (mismo motivo).
- **3 de Acceso, intermitentes por carga:** `acceso-entrada:247` (QR → crear PIN → «Listo»),
  `acceso-jefatura:178` (PIN nuevo → «Ya puedes entrar…») y `acceso-mi-acceso:60` (primer ingreso del
  residente). Las tres cayeron en los primeros minutos de la corrida, con la máquina compartida a carga
  ~40, esperando 5 s la pantalla que sigue a crear el PIN. **Repetidas solas: las tres pasan.**

Capturas regeneradas por la e2e (54, de m1, m2 y f1) devueltas a como están en la rama.

## No corrido

- WebKit (no instalado en esta máquina).
- `npm run e2e:primer-arranque` (paso nuevo de CI de Acceso: reinicia la base de Supabase; no estaba
  en la lista del encargo).

## Dudas

1. La e2e de Acceso que crea PIN tiene un margen de 5 s que con carga alta no alcanza; es de Acceso,
   no se tocó.
2. El arranque del stack con la CLI falló dos veces por la comprobación de salud de Realtime (carga);
   se arrancó con `supabase start --ignore-health-check` y `scripts/supabase-local.sh env` +
   `rol-pruebas` (lo mismo que hace `arrancar`); Realtime quedó sano al minuto.
