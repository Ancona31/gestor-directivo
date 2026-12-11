# Q3A · Publicar y hojas (11 dic 2026)

Rama local `q3a-publicar-y-hojas` (sin push), desde `origin/quirofano` (`f86b23d`: Q2A, Q2B, Q1P e
I3). Alcance: plan técnico §7.4 (Q3A) con §1.5, §2.2–§2.3 y §4; `quirofano-dia.md` §1–§2;
`origen/dia-de-quirofano.md` §4, §7 y §8; maqueta `quirofano-dia-y-hojas.html` (pantallas Mañana,
Hoja del día y Hojas quirúrgicas). Stack propio de Supabase `argus-q3a` (API 55510, base 55511),
base simple `gestor_q3a`.

## Migraciones y tablas (0930–0931)

| Nº | Contenido |
|---|---|
| 0930 | `publicaciones_dia` e `impresos_quirofano` (inmutables, RLS `L-S`, sin escritura directa, auditadas); folio de la cirugía; costura con la programación (candado y marcas) |
| 0931 | Contenido de la hoja, publicar, estado de publicación, hoja del día, hojas quirúrgicas con token, `cirugia_de_token`, huella |

- **`publicaciones_dia`**: `unidad_id`, `servicio_id`, `fecha`, `version` (1, 2…), `contenido`
  (`{fecha, cirugias[]}` ya resuelta), `huella` (md5), `publicada_por/en`;
  `unique (servicio_id, fecha, version)`. Disparador `quirofano` (la señal solo lleva unidad y fecha).
- **`impresos_quirofano`**: `tipo` (los 7 del plan), `fecha`, `cirugia_id` (obligatoria en
  `hoja_quirurgica`), `publicacion_id`, `contenido` (lo que llevó impreso), `emitido_por/en`,
  `clave_idempotencia` con `unique (servicio_id, clave)`.
- **Folio**: disparador `folio` en `cirugias` (al tomar `programacion_actual_id` sin folio:
  consecutivo por servicio con candado por servicio); las ya programadas lo reciben en 0930. En
  papel: `<abreviatura del servicio del hospital>-<6 dígitos>` (`ORT-000017`), único en el hospital.
- **Costura con Q2A (pendiente de su reporte)**, por disparadores, sin tocar 0902: toda escritura de
  una programación de cirugía toma el candado COMPARTIDO `(servicio, fecha)` de la fecha de antes y
  la nueva y, si alguna ya se publicó, marca `cambio_tras_publicar_en`; `programacion_cambios`
  marca `tras_publicar`. `fn_publicar_dia` toma el EXCLUSIVO.

Vaciar: las dos → `vaciar` (los tokens ya estaban). Guardas 12 y 22 al día.

## Firmas

Todas `security definer`, `search_path` fijo; servicio y unidad de la sesión en su primera línea
(`app.quirofano_exigir_servicio()`, `app.unidad_quirofano()`); ningún parámetro de servicio o unidad.

| Firma | Quién | Devuelve / hace |
|---|---|---|
| `app.fn_publicar_dia(p_fecha date) → jsonb` | jefe o suplente (`es_jefe`) | `{publicacion_id, fecha, version, nueva, publicada_en, cirugias}`. Versión nueva solo si la huella cambió (si no, la misma con `nueva:false`). Día pasado: P0001 `pasado`; vacío sin publicación previa: P0001 `vacio`; > hoy+62: 22023 |
| `app.publicaciones_rango(p_desde, p_hasta) → jsonb` | todo el servicio | `{hoy, puede_publicar, dias: {fecha: {id, version, publicada_en, publicada_por, cambios[]}}}`; cada cambio `{cirugia_id, programacion_id, paciente, tipo: movida|datos|nueva|quitada, antes, ahora: {sala, hora_inicio, hora_fin}, reimpresa}` |
| `app.fn_emitir_hoja_del_dia(p_fecha, p_clave uuid default null) → jsonb` | todo el servicio | la hoja tal como está (publicada o tentativa), con cambios; anota impreso y lectura `exportar` |
| `app.fn_emitir_hojas_quirurgicas(p_fecha, p_programaciones uuid[] default null, p_clave uuid default null) → jsonb` | jefe o suplente | una hoja por cirugía (o las pedidas: P0002 si alguna no es de ese día del servicio), cada una con `token` nuevo y su `cambio`; anota impreso y lectura |
| `app.cirugia_de_token(p_hash bytea) → uuid` | todo el servicio | ver «Token» |

**Token de cierre (para Q3B).** Lo crea `fn_emitir_hojas_quirurgicas`, uno NUEVO por hoja impresa:
32 bytes aleatorios en base64url sin relleno (43 caracteres). Se guarda solo
`sha256(convert_to(token,'UTF8'))` en `privado.tokens_recurso` (`tipo 'cierre_cirugia'`,
`recurso_id` = cirugía, `servicio_id`, `unidad_id`, `expira_en` = 00:00 de la unidad de fecha+30).
El QR lleva `<origen público>/q/<token>`. **Validar:** `app.cirugia_de_token(p_hash)` con la sesión de
alguien del servicio → la cirugía, o `null` si no existe, es de otro servicio o unidad, se consumió o
caducó (no dice cuál). **No lo consume:** el cierre debe hacer `update privado.tokens_recurso set
consumido_en = now() where tipo = 'cierre_cirugia' and recurso_id = <cirugía> and servicio_id =
<servicio de la sesión> and consumido_en is null` (todos los de esa cirugía: los de reimpresiones
también abren). En TS (solo servidor): `src/lib/datos/quirofano/token-cierre.ts`
(`tokenCierreValido`, `hashTokenCierre` → `"\x<hex>"` para PostgREST, `cirugiaDeTokenCierre`).

## Aplicación

- **`/quirofano`**: atajos «Hoy» y «Mañana» (un toque: vista Día de ese día) y, sobre el tablero en
  vista Día, la **banda del día** (`BandaDelDia`): avisos (festivo, material sin confirmar, cambió
  después de publicar con «Reimprimir su hoja», ya no programada), estado (Tentativa | Publicada ·
  cuándo · quién · versión), «Publicar programación de mañana» / «Publicar los cambios» (jefe y
  suplente) y «Hoja del día» + «Imprimir hojas quirúrgicas (N)». El tablero con arrastre de Q2T/Q2A
  sigue igual; la tarjeta que cambió tras publicar lleva lápiz naranja con burbuja y borde naranja.
  Médico de base y residente: ven la banda y la hoja del día; no publican ni imprimen hojas
  quirúrgicas.
- **Impresos** (`src/lib/pdf/plantillas/quirofano/hojas.tsx`): estética del censo (color de
  cabecera del censo, logos e identidad de Jefatura › Identidad, grupos verde claro, rejilla 0.35 pt,
  pie con leyenda y «Argus · Hoja i de n»). Hoja del día carta horizontal por sala y turno; hoja
  quirúrgica carta vertical con QR, código de barras Code 128 del folio, firmas, **sin «Anotaciones
  en quirófano»**. Reutiliza `CodigoQR`, `CodigoBarras`, `renderizar`, `logosParaImprimir`,
  `HojaImprimirPDF` sin modificarlos.
- **`api/quirofano/pdf`**: POST (cuerpo JSON) y GET (`?tipo=&fecha=&programaciones=&clave=`, el que usa
  la vista previa de siempre); `Cache-Control: private, no-store`.
- **`/q/[token]`**: página MÍNIMA (no existía): reconoce la hoja con la sesión del servicio; sin
  sesión, a la entrada. Q3B la sustituye al integrar.

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 194 archivos, 2 047 pruebas en verde (nuevas: `publicacion.test.ts`, `impresos.test.ts`, `hojas.test.tsx`) |
| `BASE_REF=origin/develop npm run verificar` | migraciones (solo el aviso de huecos de siempre), frontera, secretos y aislamiento en verde |
| `npm run build` | compila; `/api/quirofano/pdf` dinámica, `/q/[token]` parcial |
| `BD_LOCAL=gestor_q3a npm run bd:todo` | 172 de 172 (incluye `930_quirofano_publicar.sql` y 999) — repetido tras el reinicio del contenedor |
| `scripts/bd-reloj.sh` 07:05, 00:10 y 2026-12-31 23:50 | 516 de 516 |
| `scripts/probar-vaciar.sh` · `scripts/probar-demo.sh` | en verde |
| Supabase propio `argus-q3a` (`db reset`) + `supabase:probar` | 172 de 172 |
| `tipos:bd` / `tipos:bd:verificar` | `bd.ts` regenerado (solo adiciones) y al día |
| e2e propia `quirofano-publicar.spec.ts` | 2 de 2 (colisiones a 1440/1280/820/390/320, claro y oscuro) |
| e2e completa (`npx playwright test --trace off`) | **574 pasan**, 177 saltadas, 36 fallan: 22 piden WebKit (no está en el contenedor); 10 pasan solas al repetirlas (`cerrar-al-recabar:325`, `embudos-cortos:317`, `en-vivo-en-toda-la-app:335`, `estados-automaticos:169`, `formatos-imprimibles:164`, `historico-de-laboratorios:246/422`, `impresion-fiable:462`, `ingreso:69`, `integracion-formatos:165`, `pase-de-visita:327`, `ingreso-tras-alta-voluntaria:102` chromium); 2 **fallan igual en `origin/quirofano` limpio** compilado aparte: `acceso-telegram:228` y `columnas-tipo-hospital:622`. Todas las de Quirófano (34) pasan. |

Capturas (pantalla y PDF en PNG, comparables con la maqueta): `docs/capturas/q3a-publicar-y-hojas/`.
Las capturas ajenas que regenera la e2e se devolvieron a como estaban.

No corrido: la e2e con WebKit (no está en el contenedor).

## Decisiones

1. `fn_publicar_dia` devuelve `jsonb` (el plan decía `uuid`): la pantalla necesita versión y si hubo
   versión nueva.
2. «Cambió después de publicar» se calcula al leer contra la última versión (sala, inicio, fin,
   paciente, diagnóstico, cirugía, cirujano, sangre, notas): mover y regresar no deja marca; tras
   publicar los cambios se limpia. La columna y `tras_publicar` quedan como historial.
3. La huella de la versión incluye el estado del material: confirmarlo después de publicar permite
   una versión nueva, pero no pide reimprimir la hoja.
4. Hojas quirúrgicas: solo jefe y suplente (crean tokens); la hoja del día, todo el servicio.
5. Token nuevo en cada impresión; los anteriores siguen abriendo (misma cirugía) hasta el cierre o
   30 días después de la fecha.
6. Sin datos de ayudante, anestesia ni lado en la base: la hoja dice «Residente de guardia» y «A
   criterio de Anestesiología» (los textos de la maqueta) y omite «Lado».
7. En vista Día, nombre, diagnóstico y cirugía de la tarjeta parten renglón (no «…»): regla de
   colisiones del jefe (CSS de Q2T, solo `.qx-dv`).

## Encargo para la sesión de Piso (decisión del jefe, 11-dic)

Queda UNA sola hoja quirúrgica: la de Quirófano con QR y código de barras del folio
(`api/quirofano/pdf`, `tipo=hoja_quirurgica`). El formato «Hoja quirúrgica» de Piso
(`src/lib/dominio/formatos.ts`, plantilla `src/lib/pdf/plantillas/hoja-cirugia.tsx`) se retira por
encargo a Piso; esta rama no lo tocó. Sugerencia: el botón de Piso, cuando la cirugía ya está
programada, imprime la de Quirófano.

## Dudas

1. ¿El médico de base reimprime una hoja quirúrgica? (hoy no).
2. Caducidad del QR (30 días tras la fecha) y si debe morir al publicar una versión nueva.
3. A 390 px la barra de acciones de «Mi servicio» (I3: «Mis solicitudes», «Solicitar cirugía») se
   sale por la derecha; no es de esta rama (no la toqué).
