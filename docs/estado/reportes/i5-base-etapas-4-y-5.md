# I5 · Base de las etapas 4 y 5: colegiada (Q4A) y Material sobre Quirófano (11 dic 2026)

Rama local `etapa45-base` (sin push ni PR), desde `origin/quirofano` (`0e7e0b59`: etapas 1–3 de
Quirófano + develop con Acceso; cabeza del PR #73, que no se tocó). Dos fusiones `--no-ff`, en orden:

1. `origin/q4a-ciclo-colegiada` (`26e0e4bb`, migraciones 0970–0972).
2. `origin/material` (`0e1f7206`, migraciones 1020–1052).

Stack propio de Supabase `argus-i5` (API 56210, base 56211; `supabase/config.toml` cambiado solo en
el árbol de trabajo, sin commit), base simple `gestor_i5`, reloj en 56212–56214.

## Costuras

| Archivo | Qué se hizo |
|---|---|
| `supabase/migrations/0973_quirofano_costura_huella_etapa4.sql` (nueva) | `app.quirofano_version`: 0972 (Q4A) la recreaba desde la de 0904 y perdía lo de la etapa 3 (cirugías y suspensiones de 0942, publicado e impresos de 0930, urgencias de 0950). Una sola definición final: la de 0954 completa + las tres líneas «Colegiada (0970)». Ninguna migración existente se editó. La guarda 22 y las pruebas 952 (huella con las tres etapas) y 970 (la pausa mueve la huella de A y no la de B) la cubren: sin 0973, 952 y la guarda 22 fallan. |
| `src/tipos/bd.ts` | No se resolvió a mano: se tomó un lado y se regeneró con `npm run tipos:bd` contra `argus-i5` con TODAS las migraciones (1 457 líneas nuevas: colegiada y Material). Material lo traía escrito a mano; `tipos:bd:verificar` queda «al día». |
| `supabase/tests/999_guardas_globales.sql` | Lista blanca de funciones: la etapa 3 + la colegiada + Material, sin perder ninguna (comprobado: el conjunto de firmas es la unión exacta de las dos ramas; `comprobar_pin(uuid,text,text,text)` no está porque Quirófano/Acceso ya la había cambiado a la de cinco argumentos). `exentas_pertenencia`: `cat_cie9` y `claves_material_nacional`; `unicos_exentos`: `cat_cie9_pkey` y `claves_material_nacional_pkey` (se quitó una línea `telegram_entrantes` duplicada por la fusión). |
| `supabase/demo/vaciar-pacientes.sql` | Sin conflicto: colegiada (3) y Material (16 tablas) clasificadas «conservar» (sin pacientes). |
| `scripts/probar-vaciar.sh` | `CONSERVADAS`: lo de Quirófano (0860, 0870, 0970) y lo de Material (1020, 1025, 1030, 1040, 1051), juntos. |
| `src/lib/navegacion/bloques.ts` y su prueba, `Icono.tsx`, `jefatura/configuracion/page.tsx` | Sin conflicto. Íconos nuevos de Material (`etiqueta`, `igual`, `mover`, `subir`, `intercambio`) sin choque de nombres (`tipos` en verde). |

### Pruebas de Material corregidas (solo las pruebas, triviales)

Con Supabase real `postgres` no es superusuario, así que el interruptor de pruebas
`app.sin_siembra_material` no aplica (por diseño: exige superusuario de sesión) y cada servicio nace
con los 140 sistemas y los juegos de fábrica. Dos pruebas suponían que no:

- `1050_material_resolver_proveedor.sql`: `juego_a` tomaba todos los juegos del servicio («more than
  one row returned by a subquery»); ahora toma el de la prueba por su nombre.
- `1040_material_excel.sql`: `carga_excel_material(...).sistemas` traía también los sugeridos «sin
  contrato»; ahora compara solo los `propio` (el que crea la prueba).

Ninguna regla de la base cambió. Las dos pasan en la base simple (superusuario, sin siembra) y en
`argus-i5` (con siembra).

## Revisión de Material

**Frontera y verificadores.**
- `scripts/bd-local.sh`: 4 líneas en `probar()` que exportan `PGOPTIONS=… -c app.sin_siembra_material=on`
  para no sembrar 140 sistemas en cada uno de los cientos de servicios que crean las pruebas. Correcto
  y mínimo: el disparador `app.sistemas_de_servicio_nuevo` (1031) solo lo respeta si `session_user`
  es superusuario (ninguna conexión de la app lo es), y las pruebas que sí necesitan la siembra la
  encienden (`1030`, `1052`). No debilita ninguna guarda. Efecto lateral: bajo Supabase real la siembra
  ocurre siempre (por eso las dos pruebas de arriba).
- `scripts/verificar-frontera.mjs`: agrega `cdn.sheetjs.com` a la lista blanca, con comentario. Es el
  lector de Excel (SheetJS CE 0.20.3, URL con versión fija y `integrity` sha384) que se descarga al
  navegador; el Excel se lee en el navegador y no sale. No es del IMSS ni de PHEDS; la búsqueda de
  dominios institucionales y del resto de hosts sigue igual. `verificar` en verde.
- **Datos.** No hay ningún Excel (`.xlsx/.xls/.xlsm/.ods`) en el árbol. Los precios de las pruebas
  son redondos e inventados (1, 300, 400, 900, 1 100, 15 000; «LICITACIÓN DE PRUEBA LP-0000»,
  «Ortomédica», «Traumasur»). Lo que sí trae Material es `docs/referencias/catalogo-nacional/`: el
  PDF público del Cuadro Básico IMSS (Cat. V, 30-dic-2025) y CSV derivados (claves, descripciones,
  nombres cortos, sistemas sugeridos, CIE-9), **sin precios ni contratos**; la migración 1021 siembra
  ese catálogo. Es documento público, no dato de pacientes ni de contrato: se fusionó. Lo anoto como
  duda por si Ángel no quiere el PDF del IMSS en un repo público.

**Multiunidad (muestreo de las 16 tablas, 1020–1052, y de todas sus funciones `security definer`).**
- RLS activo y **forzado** en las 16; solo políticas `for select`, todas con `servicio_id =
  app.servicio_id() and unidad_id = app.unidad_id()` y el ámbito (`jefe`, o `jefe/personal/quirofano`
  para catálogo, sistemas y juegos; precios y contratos solo `jefe`). Ningún `using (true)`. Nadie
  escribe directo.
- `claves_material_nacional` no lleva `unidad_id`/`servicio_id`: catálogo nacional global sin datos de
  pacientes que solo cambia por migración (como `cat_diagnosticos`/`cat_cie9`), exento en la guarda 17 con su
  motivo; su lectura exige sesión con servicio y unidad. Aceptable; lo dejo anotado.
- Funciones con grant a `authenticated`: todas empiezan por `app.exigir_jefatura_de_material()` (servicio
  de la sesión) o `app.lector_de_material()` (servicio, unidad y ámbito de la sesión). Las que reciben
  `p_servicio` (`proveedores_de_claves`, `equivalentes_contratadas`, `claves_de_juego`,
  `contratos_de_claves_en`, `reparto_claves_material`, `sembrar_*`) **no tienen EXECUTE** para
  `authenticated`/`anon`/`service_role`: internas, llamadas desde funciones que ya sacaron el servicio
  de la sesión. Los `limit 1` son sobre choques/filas del propio servicio, ninguno sobre `servicios` ni
  configuraciones. Sin `'America/Merida'` (usa `app.hoy_del_servicio`). Sin caché.
- Únicos e idempotencia: la guarda 18 (999) pasa con todas las tablas de Material.
- Pruebas: las seis (`1020`, `1025`, `1030`, `1040`, `1050`, `1052`) siembran dos unidades y comprueban
  que la vecina no ve ni toca nada.
- **Incumplimientos encontrados: ninguno.** Solo la exención del catálogo nacional, ya justificada.

**Navegación.** Material vive en `/jefatura/material` (claves, proveedores, sistemas), entrada en
`DESTINOS_CONFIGURACION` de Jefatura y renglón en `jefatura/configuracion`; todo con
`jefeDeLaPeticion()`. La pestaña «Colegiada» está en `/quirofano/configuracion` (`secciones.ts`), cuyo
marco regresa a Quirófano a quien no es jefe. Rutas distintas, sin colisión. Médicos de base y
residentes no ven Configuración ni la colegiada (prueba de `bloques.test.ts` «nadie que no sea jefe ve
Configuración…» en verde).

## Contrato de Material para el pedido (firmas vigentes en `argus-i5`)

Internas (sin EXECUTE para `authenticated`; se llaman desde funciones `security definer` de Quirófano
que sacan el servicio de la sesión):

- `app.proveedores_de_claves(p_servicio uuid, p_claves text[], p_fecha date)` → `(clave text, empresa_id uuid, empresa text, contrato_id uuid, en_extension boolean)`
- `app.equivalentes_contratadas(p_servicio uuid, p_claves text[], p_fecha date)` → `(clave text, equivalente text, empresa_id uuid, empresa text, contrato_id uuid, en_extension boolean)`
- `app.claves_de_juego(p_servicio uuid, p_juego uuid)` → `(clave text)`
- `app.claves_pedidas_material(p_claves text[])` → `(clave text, orden bigint)` (pura)
- `app.contratos_de_claves_en(p_servicio uuid, p_fecha date)` → `(clave text, contrato_clave_id uuid, contrato_id uuid, empresa_id uuid, en_extension boolean)`
- `app.reparto_claves_material(p_servicio uuid)` → `(clave text, desde date, hasta date, empresa_id uuid)`

Lecturas de la sesión (`authenticated`; jefe, personal o quirófano salvo donde se dice):

- `app.buscar_claves_material(p_texto text, p_categoria text default null, p_limite integer default 30)` → `(clave, nombre_corto, otros_nombres text[], descripcion, categoria, seccion, region, tipo, por_revisar, excluida, oculta, relevancia real)`
- `app.clave_material(p_clave text)`, `app.categorias_claves_material()`
- `app.sistemas_material(p_texto text default null, p_region text default null)` → `(id, nombre, region, para, origen, por_revisar, activo, piezas, juegos, cie9_prefijos text[], version)`
- `app.sistema_material(p_id uuid)` → `(…, cie9_prefijos text[], version, renglones jsonb)`; `app.regiones_sistemas_material()`; `app.juegos_material()`
- `app.cambios_proveedor_material(p_contrato uuid default null)` → avisos netos (solo jefatura).

Aviso para regresar pedidos a «Solicitado»: AFTER INSERT en `public.material_cambios_proveedor`
(`servicio_id`, `claves text[]`, `vigente_desde`, `vigente_hasta` exclusivo, `empresa_anterior`,
`empresa_nueva` nula = nadie). Quirófano todavía no lo cuelga (pedido de material/proveedor, rango
1000–1019).

## Verificación (sobre el commit final)

| Verificación | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (2 workers) | 222 archivos, **2 268 pruebas** en verde |
| `BASE_REF=origin/develop npm run verificar` | «✓ Migraciones en orden» (0850–0954, 0970–0973, 1020–1052; nada en 0960–0969 ni 1000–1019), frontera, secretos y aislamiento en verde |
| `npm run build` | compila |
| `BD_LOCAL=gestor_i5 npm run bd:todo` | **190 de 190** |
| `supabase db reset` (argus-i5) + `npm run supabase:probar` | **190 de 190** (antes de corregir las dos pruebas de Material: 188, fallaban 1040 y 1050) |
| `scripts/bd-reloj.sh` 07:05, 00:10, 2026-12-31 23:50 (en paralelo) | las tres horas en verde: **570 ✓, 0 ✗** |
| `scripts/probar-vaciar.sh` · `scripts/probar-demo.sh` | en verde (8 ✓ y 11 ✓) |
| `npm run tipos:bd:verificar` | «src/tipos/bd.ts al día» |
| `npm run e2e:primer-arranque` | **7 pasan**, 2 saltadas (WebKit) |
| e2e COMPLETA (`--trace off`, 2 workers, base recién reiniciada) | 820: **614 pasan**, 183 saltadas, 23 fallan (36 min). **22 son de WebKit** (no instalado) y `columnas-tipo-hospital:622` «teléfono 390» también lanza WebKit: repetida sola falla igual («Executable doesn't exist … webkit»). Ninguna falla de Chromium. En una corrida anterior (cortada a los 700 por el límite de tiempo de la tarea, no por la app) falló además `acceso-seguridad:170` (PIN de respaldo); en la completa pasó y repetida sola **pasa**: intermitente por carga. |

Capturas regeneradas por la e2e (m1, m2, q4a, f1 y otras): devueltas a como están en la rama; ninguna
se cambió.

## No corrido

- WebKit (no instalado en el contenedor).
- Sesión real de jefe recorriendo las pantallas de Material a mano: Material no trae e2e propia; sus
  pantallas se cubren con pruebas de componentes (vitest) y la e2e de Jefatura.

## Dudas

1. `docs/referencias/catalogo-nacional/cuadro-basico-osteosintesis-endoprotesis-2025-12-30.pdf` y los
   CSV del Cuadro Básico IMSS (documento público, sin precios) quedan en el repo público. ¿Se
   conservan?
2. Bajo Supabase real (staging) cada servicio nuevo nace con 140 sistemas y sus juegos (~800 filas
   auditadas); es lo que Material diseñó, pero conviene saberlo para la demo y para crear servicios.
3. El pedido de material (rango 1000–1019) debe colgar el disparador sobre
   `material_cambios_proveedor` y sumar sus tablas a la huella (guarda 22) si avisan por `quirofano`.
