# Q0 · Contrato de Quirófano (11 dic 2026)

Rama local `q0-contrato` (sin push), desde `origin/quirofano` (`c365e89`). Alcance:
`docs/propuestas/quirofano-plan-tecnico.md` §7.1 con §1.1, §1.2, `solicitudes_material` de §1.4,
§2.1, §3 y lo de §4 que toca a Q0. Es lo que los demás paquetes usan tal cual: **no cambien estas
firmas**; si hace falta otra, se agrega aparte.

## Migraciones

| Nº | Contenido |
|---|---|
| 0850 | Enums; columnas nuevas de `cirugias` y `unique (id, servicio_id)`; `servicio_id`/`unidad_id` en `privado.tokens_recurso`; zona y «hoy» de la unidad; funciones de contexto; `public.solicitudes_material` |
| 0851 | Tema `quirofano:<unidad>`: envío, disparador genérico, canal, huella y política de `realtime.messages` |

## Contrato de base de datos

**Enums (`public`)**, en este orden:

| Enum | Valores |
|---|---|
| `turno_quirurgico` | `matutino`, `vespertino`, `nocturno` |
| `asignacion_tramo` | `servicio`, `colegiada`, `sin_turno`, `cerrada` (`cerrada` solo en excepciones: lo impone Q1) |
| `admite_sala` | `todos`, `lista` |
| `estado_programacion` | `propuesta`, `programada` |
| `fin_programacion` | `desprogramada`, `suspendida`, `cancelada`, `anulada` |
| `tipo_herida` | `limpia`, `limpia_contaminada`, `contaminada`, `sucia_infectada` |
| `estado_material` | `solicitado`, `confirmado`, `sin_existencia` |
| `origen_material` | `piso`, `externa`, `colegiada`, `urgencia` |
| `fase_ciclo` | `por_abrir`, `carga`, `en_sesion`, `congelada`, `cerrada`, `pausada` (no se guarda; se deriva) |

**Funciones** (todas `security definer`, `search_path` fijo; ninguna recibe unidad ni servicio del
cliente):

| Firma | Quién la ejecuta | Qué hace |
|---|---|---|
| `app.unidad_quirofano() → uuid` | authenticated | Ámbito `jefe`/`personal` (jefe, suplente, médico de base, residente, computadora del piso): `app.unidad_id()`. Colegiada y moderador (sea o no jefe): `app.unidad_de_acceso()` si `app.servicio_colegiada()` no es nulo. Proveedor, kiosko, pantalla, dispositivo `quirofano` y sin sesión: **nulo**. Envolvente de la guarda 19: `unidad_id = (select app.unidad_quirofano())` pasa como filtro por unidad. |
| `app.anfitrion_quirofano() → uuid` | authenticated | `app.anfitrion_de(app.unidad_quirofano())` |
| `app.puede_configurar_quirofano() → boolean` | authenticated | `es_jefe()` (titular o suplente) del servicio anfitrión, según las decisiones del 11-dic («el jefe y su suplente»; el moderador no). Sin anfitrión: `false` (el estreno es de Q1). |
| `app.cirugia_tomar(p_cirugia uuid, p_version integer default null) → public.cirugias` | interna | `for update`, de la unidad de la sesión y de su servicio (el moderador, cualquiera de su unidad). Sin unidad: 42501; no está: P0002; versión distinta: 40001 (`hint = 'conflicto_version'`). |
| `app.zona_horaria_unidad(p_unidad uuid) → text` | interna | Zona de la unidad (de fábrica si no existe). |
| `app.hoy_de_la_unidad(p_unidad uuid) → date` | interna | Fecha local de la unidad. |
| `app.quirofano_enviar(p_unidad uuid, p_sala uuid, p_fecha date, p_servicio_hospital uuid) → void` | interna | Señal `{sala, fecha, servicio_hospital, por}` al tema `quirofano:<unidad>`, una por transacción y clave; nunca tumba la escritura. |
| `app.quirofano_avisar() → trigger` | disparador | Genérico. Lee de la fila `unidad_id`, `sala_id`, `fecha`, `servicio_hospital_id` (los que tenga) y, en un cambio, también los de antes. Cada paquete lo pone así: `create trigger quirofano after insert or update on public.<tabla> for each row execute function app.quirofano_avisar();` (el nombre `quirofano` lo usa la prueba 690). |
| `app.quirofano_canal() → text` | authenticated | `'quirofano:' \|\| unidad`; sin unidad, 42501. |
| `app.quirofano_version(p_desde date, p_hasta date) → text` | authenticated | Huella (conteo y suma del hash del `xmin`, como 0701). Rango ≤ 62 días o 22023. Hoy cuenta solo `solicitudes_material` del servicio de la sesión: **cada paquete la vuelve a crear con la misma firma sumando sus tablas en el rango**. |
| `app.instalar_en_vivo_quirofano() → boolean` | interna | Política `quirofano_unidad_recibe` en `realtime.messages` (solo `select`, solo broadcast). |

**Firmas reservadas que crea otro paquete** (dependen de tablas que aún no existen):
`app.servicio_hospital_propio() → uuid` (Q1, con `servicios_hospital`) y
`app.programar_tomar(p_programacion uuid, p_version integer default null) → public.programaciones_quirofano`
(Q2A), con el mismo patrón que `cirugia_tomar`.

**Cambios a lo existente** (todo nulo; Piso intacto): `cirugias.cirujano_id` (llave
`cirugias_cirujano_del_servicio` a `personal (id, servicio_id)`), `procedimiento_planeado_cie9` y
`procedimiento_realizado_cie9` (check `^[0-9]{2}(\.[0-9A-Z]{1,2})?$`; la llave a `cat_cie9` es de
Q2C), `sangre_paquetes` (1–10), `sangre_tipo`, `folio` (`cirugias_folio_unico (servicio_id, folio)`),
`herida`, `complicaciones`, `complicaciones_texto` (≤ 300), `cerrada_via` (`qr`, `mano`),
`cirugias_sangre_con_tipo`, `cirugias_id_servicio_unico (id, servicio_id)`.
`privado.tokens_recurso.servicio_id`/`unidad_id` (juntos, llave a `servicios (id, unidad_id)`;
`cierre_cirugia` los exige).

**`public.solicitudes_material`**: `origen`, `cirugia_id`, `estancia_id`, `pendiente_id`,
`cirugia_otro_id` (llave en Q2A), `nombre` (1–200), `estado`, `solicitada_por/en`,
`confirmada_por/en/via`, `opcion_confirmada` (1–3), `anulada_en`, `version`. Al menos una de
cirugía, estancia u otro; una viva por `(servicio_id, cirugia_id)` y por `(servicio_id,
cirugia_otro_id)`; `unique (id, servicio_id)` para las opciones de la etapa 5; no cambia de servicio
ni de cirugía, y anulada no cambia. Lectura `L-S`; sin escrituras directas; auditada; disparador
`quirofano`. Vaciar: `vaciar`.

## Contrato de la app

- `src/lib/dominio/quirofano/tipos.ts`: `TURNOS_QUIRURGICOS`, `ASIGNACIONES_TRAMO`, `ADMITE_SALA`,
  `ESTADOS_PROGRAMACION`, `FINES_PROGRAMACION`, `TIPOS_HERIDA`, `ESTADOS_MATERIAL`,
  `ORIGENES_MATERIAL`, `FASES_CICLO` y sus tipos (`TurnoQuirurgico`…`FaseCiclo`, de `bd.ts`);
  `TIPOS_SANGRE`/`TipoSangre`, `PAQUETES_SANGRE`, `VIAS_CIERRE`/`ViaCierre`, `COMPLICACIONES_MAX`,
  `VIAS_CONFIRMACION_MATERIAL`, `PATRON_CIE9`, `ETIQUETA_TURNO`, `ETIQUETA_HERIDA`,
  `ETIQUETA_MATERIAL`, `GRUPOS_QUIROFANO`/`GrupoQuirofano`, `PREFIJO_TEMA_QUIROFANO`,
  `RANGO_HUELLA_DIAS`. La prueba los compara con `Constants` de `bd.ts`.
- `src/lib/en-vivo`: `AvisoQuirofano {sala, fecha, servicioHospital, por}`, `leerAvisoQuirofano`;
  `Oyente<A>`, `Transporte<A>`, `OyenteQuirofano`, `TransporteQuirofano`; `suscribirQuirofano(o,
  () => transporteQuirofano(canalQuirofanoAccion))` (conexión propia, aparte de la de Piso),
  `fijarTransporteQuirofano` para pruebas; `transporteSupabase(pedirCanal, leer)`. Piso sin cambios.
- `src/lib/servidor/quirofano/en-vivo.ts`: `canalQuirofanoAccion()`, `versionQuirofanoAccion(desde,
  hasta)` (fechas `AAAA-MM-DD`).
- Navegación: `RUTA_QUIROFANO = "/quirofano"`, bloque `quirofano` en `BLOQUES` (destino «Mi
  servicio»; pestañas «Quirófano · Más»); `/quirofano` en `RUTAS_PERSONAL`. Pantalla: esqueleto con
  estado vacío.

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 173 archivos, 1 823 pruebas en verde |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden, frontera, secretos y aislamiento en verde |
| `npm run build` | compila; `/quirofano` como prerender parcial |
| `BD_LOCAL=gestor_q0 npm run bd:todo` | 161 de 161 (incluye 850, 690, 999 y los `.sh` de concurrencia); repetido tras el reinicio del contenedor |
| `supabase:local` (stack propio `argus-q0`, 54410/54411) + `supabase:probar` | 161 de 161, con Realtime real |
| `npm run tipos:bd` | `bd.ts` regenerado (solo adiciones) |
| `scripts/probar-vaciar.sh` | en verde (estricto, dos unidades, idempotente) |
| e2e completa (`npm run e2e -- --trace off`) | 551 pasan, 164 saltadas, 25 fallan: 23 son de WebKit (`Executable doesn't exist at /opt/pw-browsers/webkit-…`: este contenedor no trae WebKit ni sus dependencias de sistema) y 2 intermitentes por carga (`acceso-sin-telegram:39`, `censo-contraido:325`) que pasan solas y pasaron en la corrida anterior. `navegacion-bloques` (actualizada) en verde. |

## Decisiones

1. `unidad_quirofano` decide por ámbito: con el `coalesce` del plan, kiosko, pantalla y el
   dispositivo `quirofano` tendrían unidad (su sesión da `app.unidad_id()`); la prueba lo demuestra.
2. `servicio_hospital_propio` y `programar_tomar` no se crean en Q0 (sus tablas no existen).
3. `solicitada_por`/`confirmada_por` con llave simple a `personal (id)`: pueden ser de la colegiada,
   un moderador o el proveedor; la función que escriba valida la unidad.
4. La prueba 690 («toda tabla con `estancia_id` avisa en Piso») exime a las tablas con disparador
   `quirofano`: Piso no las enseña. Si Piso empieza a leer una (E4), va a su lista y a la huella.
5. Inicio del jefe muestra los destinos de cada bloque (antes, con más de un bloque, decía «Elige un
   bloque arriba»): se conserva «un clic a Hoy, Censo e Ingresar».
6. El check de `cierre_cirugia` en tokens se agrega `not valid` y se valida si no hay viejos sin
   servicio (hoy nada crea tokens).
7. Prueba `supabase/tests/850_quirofano_contrato.sql` (tres cifras, como las demás; el plan decía
   `0850_`, que correría antes que todas).

## Dudas para el orquestador

1. Médicos de base y residentes no tienen selector de bloques: hoy llegan a `/quirofano` solo por
   la dirección. ¿Selector para todos o una fila en «Más»? (toca Piso).
2. El tablero del jefe sigue diciendo «Quirófano: en construcción»; ¿cambiarlo cuando haya tablero?
3. El dispositivo compartido de ámbito `quirofano` (0004) queda sin Quirófano; ¿se retira?
