# Q1F · Festivos y días hábiles (11 dic 2026)

Rama local `q1f-festivos` (sin push), desde `origin/quirofano` (`9e256d0`, con Q0, Q2C y Q2T).
Alcance: `docs/propuestas/quirofano-plan-tecnico.md` §7.2 (Q1F) con lo suyo de §1.3, §2.2 y §2.3;
`quirofano-dia.md` §6 y `origen/dia-de-quirofano.md` §5. Sin pantallas (son de Q1P). Usa el
contrato de Q0 sin cambiarlo (`app.unidad_quirofano`, `app.anfitrion_quirofano`,
`app.puede_configurar_quirofano`, `app.quirofano_avisar`).

## Reglas

- De fábrica (cláusula 46 del contrato colectivo IMSS–SNTSS): 1 de enero; primer lunes de febrero;
  tercer lunes de marzo; jueves, viernes y sábado santos (Pascua gregoriana); 1 y 10 de mayo; 15 y
  16 de septiembre; tercer lunes de noviembre; 25 de diciembre; 1 de octubre cada seis años desde
  2030. Nombres y claves iguales a la maqueta `quirofano-dia-y-hojas.html`.
- Jornada electoral: no se calcula; se **siembra** la federal (2027-06-06) como `agregado`
  marcada `de_fabrica`. El jefe la apaga o agrega la local.
- La unidad solo guarda **cambios**: `quitado` (solo sobre un festivo de fábrica; el nombre lo pone
  la base) o `agregado` (día nuevo, o nuevo nombre de uno de fábrica). Uno vigente por fecha; nunca
  se borra: se anula y vuelve lo de fábrica.
- **Un festivo no bloquea programar**: solo se marca y se pregunta (tablero de Q2T y, en Q2A,
  `fn_programar` con estas lecturas).
- Días hábiles: lunes a viernes sin festivo vigente de la unidad; el día `desde` no cuenta (si la
  manda el viernes, el lunes lleva 1). Igual que `diasHabilesEntre` de Q2T.
- Configuran solo el jefe y su suplente del servicio anfitrión.

## Migración 0870 · tabla `public.festivos`

`id`, `unidad_id`, `servicio_id` (el anfitrión; llave `(servicio_id, unidad_id) → servicios`),
`fecha` (2000–2199), `nombre` (1–80, sin espacios a los lados), `cambio` (`agregado`|`quitado`),
`de_fabrica`, `anulado_en`, `version`, `creado_en`, `actualizado_en`. Único
`festivos_vigente (unidad_id, fecha) where anulado_en is null`. RLS forzada; lectura
`unidad_id = (select app.unidad_quirofano())`; sin escrituras directas; auditada; disparadores
`tocar`, `fija` (unidad, servicio, fecha y origen no cambian; lo anulado no cambia) y `quirofano`
(señal `{fecha}` por `quirofano:<unidad>`). Vaciar: **conservar**.

## Firmas

| Firma | Quién | Qué hace |
|---|---|---|
| `app.domingo_de_pascua(p_anio integer) → date` | interna (inmutable) | 2000–2199; fuera, 22023 |
| `app.n_esimo_lunes(p_anio integer, p_mes integer, p_n integer) → date` | interna (inmutable) | |
| `app.festivos_de_fabrica(p_anio integer) → table (fecha date, clave text, nombre text)` | interna (inmutable) | En orden de fecha. Claves: `ano_nuevo`, `constitucion`, `juarez`, `jueves_santo`, `viernes_santo`, `sabado_santo`, `trabajo`, `madres`, `grito`, `independencia`, `transmision`, `revolucion`, `navidad` |
| `app.festivos_de_unidad(p_unidad uuid, p_desde date, p_hasta date) → table (fecha date, nombre text)` | interna | Vigentes: fábrica − cambios + agregados |
| `app.dias_habiles_entre_unidad(p_unidad uuid, p_desde date, p_hasta date) → integer` | interna | Para Q2A, Q2B y tareas unidad por unidad |
| `app.festivos_de(p_desde date, p_hasta date) → table (fecha date, nombre text)` | authenticated | Unidad de la sesión; sin ella 42501; rango ≤ 3660 días o 22023 |
| `app.dias_habiles_entre(p_desde date, p_hasta date) → integer` | authenticated | Igual; `hasta ≤ desde` da 0 |
| `app.fn_guardar_festivo(p_fecha date, p_nombre text, p_cambio text, p_version integer default null) → uuid` | jefe y suplente del anfitrión (si no, 42501) | Si ya hay un cambio vigente en la fecha, lo reemplaza solo con su `p_version` (si no, 40001 `conflicto_version`); pedir lo mismo no cambia nada. `quitado` fuera de fábrica, nombre vacío o de más de 80, cambio desconocido o fecha nula: 22023 |
| `app.fn_anular_festivo(p_festivo uuid, p_version integer) → void` | igual | De la unidad de la sesión y vigente, o P0002; versión distinta, 40001 |
| `app.sembrar_festivos(p_unidad uuid) → integer` | interna | Siembra la jornada electoral 2027 si hay anfitrión; idempotente; no revive lo que el jefe anuló |
| `app.festivos_rango_valido(date, date)`, `app.festivo_fijo()` | internas | Ayuda y disparador |

## App

- `src/lib/dominio/quirofano/festivos.ts` (de Q2T, completado): `Festivo` lleva `clave`; nombres
  de la maqueta; `ClaveFestivo`, `FESTIVOS_DE_FABRICA` (clave, nombre y regla en llano para la
  configuración), `festivoDeFabricaEn(fecha)`, `JORNADA_ELECTORAL_SEMBRADA`, `NOMBRE_FESTIVO_MAX`.
  `festivosEntre` y `dias-habiles.ts` no cambian de firma (el tablero los sigue usando igual).
- `src/lib/datos/quirofano/festivos.ts`: `leerFestivos(cliente, desde, hasta) → Record<fecha,
  nombre>` (lo que pide `ContextoTablero.festivos`), `leerCambiosDeFestivos(cliente, anio) →
  CambioFestivoGuardado[]` (vigentes y anulados, con `id`, `version`, `deFabrica`, `anulado`),
  `leerDiasHabiles(cliente, desde, hasta)`.
- `src/lib/servidor/quirofano/festivos.ts` (acciones): `quitarFestivo(fecha, version?)`,
  `agregarFestivo(fecha, nombre, version?)`, `anularCambioFestivo(id, version)` → `{ok, id?} |
  {ok:false, error}` con mensajes en llano.
- `src/tipos/bd.ts` regenerado (trae también la llave CIE-9 de Q2C, que faltaba).

## Pruebas

- `supabase/tests/870_quirofano_festivos.sql`: dos unidades; Pascua 2026–2030 y santos; primeros y
  terceros lunes; 2030-10-01 y 2036 sí, 2026 y 2031 no; siembra; quién configura (jefe y suplente
  del anfitrión sí; jefe de otro servicio, moderador, base, residente, colegiada, proveedor, kiosko
  y sin sesión, 42501); quitar el 10 de mayo y agregar el 6 de enero cambian los días hábiles;
  renombrar; versiones; anular y volver a quitar; la vecina no ve (directo ni por lecturas) ni anula
  ids de A, y lo que guarda va a su unidad; nadie escribe directo; lo fijo no cambia.
- **Prueba cruzada de diez años** (2026–2035): `supabase/tests/lib/festivos-10-anios.txt` (733
  renglones: 121 de fábrica, 239 ventanas de días hábiles sin cambios, 121 festivos y 239 ventanas
  con nueve cambios, dos anulados). `festivos-cruzada.test.ts` exige que TS lo reproduzca y
  `supabase/tests/festivos_cruzada.sh` que la base también: dan lo mismo.
- Unitarias: claves y nombres contra el catálogo; acciones (validación, parámetros, errores).

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 182 archivos, 1 944 pruebas en verde |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden, frontera, secretos y aislamiento en verde |
| `npm run build` | compila |
| `BD_LOCAL=gestor_q1f npm run bd:todo` | 164 de 164 (incluye 870, `festivos_cruzada.sh` y 999) |
| `supabase:local` (stack propio `argus-q1f`, 54810/54811) + `supabase:probar` | 163 de 164: `880_catalogos_cie` excedió su tope de tiempo («colles» 57.8 ms, tope 50) mientras corría vitest al lado; sola, dos veces en verde. No es de este paquete |
| `npm run tipos:bd` | `bd.ts` regenerado (adiciones de 0870 y la llave CIE-9 de Q2C) |
| `scripts/probar-vaciar.sh` | en verde (`festivos` → conservar) |
| e2e completa (`npm run e2e -- --trace off`) | 562 pasan, 168 saltadas, 26 fallan: 23 piden WebKit (no instalado en el contenedor; incluye `columnas-tipo-hospital:622`, como en Q2T) y 3 intermitentes por carga (`diferir-alta-donadores-protocolo:210`, `en-vivo-en-toda-la-app:301` y `:335`) que pasan solas (3/3). |

## Decisiones

1. La jornada electoral se siembra (como dice el plan), no se calcula. La siembra la hace la
   migración para cada unidad que ya tiene anfitrión; `de_fabrica` la distingue en la pantalla.
2. `fn_anular_festivo` además de `fn_guardar_festivo`: el interruptor de la maqueta necesita volver
   a lo de fábrica, y lo anulado se conserva (nada se borra).
3. `p_version` opcional en guardar: solo se exige cuando ya hay un cambio vigente en esa fecha.
4. Nombres de la maqueta en el espejo TS («Día del Trabajo», «Víspera de la Independencia», «Día de
   la Revolución»…), iguales a la base.
5. Fechas pasadas se pueden corregir (cuentan en una espera en curso).

## Dudas para el orquestador

1. **Siembra en unidades nuevas**: sin tocar Acceso no hay disparador al estrenar un anfitrión. Q1
   (estreno desde la configuración) debe llamar `app.sembrar_festivos(unidad)`; también conviene
   en `app.fn_estrenar_colegiada` (0810) si se acepta tocarla.
2. **Huella**: no rehíce `app.quirofano_version` para no pisar la de Q1 (0860 corre antes que 0870);
   el cambio de un festivo avisa por el canal, pero el sondeo de respaldo no lo ve. Quien integre la
   última versión de la huella puede sumar `festivos` por `unidad_id` y `fecha` en el rango.
3. Jornadas electorales federales después de 2027 (2030, 2033…): ¿sembrarlas también o que el jefe
   las agregue?

## Fuera

Pantallas de configuración (Q1P); el aviso «Es día festivo» al programar en la base (Q2A, con
`festivos_de_unidad`); el semáforo de consulta externa en la base (Q2B, con
`dias_habiles_entre_unidad`).
