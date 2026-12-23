# E4B · Tablero colegiado y moderador (16 dic 2026)

Rama `e4b-tablero-colegiado` desde `origin/etapa4` (`8ee8e579`). Se portó el avance a medias de
`origin/q4b-tablero-colegiado` (SQL y dominio), renumerado y ajustado al código de hoy; la pantalla
es nueva, con el lenguaje de «Mi servicio» (QY). Stack propio `argus-e4b` (56310/56311).

## Migraciones (0985–0989)

| Nº | Contenido |
|---|---|
| 0985 | `colegiada_compromisos`, `colegiada_asistencias`, `colegiada_suspendidas_mano`, `colegiada_solicitudes_cambio` (unidad + anfitrión, llaves compuestas a ciclo, programación y servicio del hospital, RLS forzada: lectura de la unidad solo con `app.ve_colegiada()`, sin escritura directa, auditoría, en vivo). `app.colegiada_directorio(p_unidad)` (costura E4C). |
| 0986 | `app.colegiada_sesion()`; `app.quirofano_lugar` (misma firma) pregunta la fase con `app.colegiada_regla_carga` y devuelve `ciclo_id`; `fn_programar`, `fn_mover_programacion`, `fn_intercambiar`, `fn_recorrer`, `fn_deshacer_cambio` (mismas firmas, cuerpo de 0902) fijan `ciclo_id`. `fn_programar` acepta `labs_alterados` del juicio con la confirmación `p_sin_protocolo` (si no, hint `labs_alterados`). `app.cola_piso` (parche en sitio) trae `labs_alterados`. `app.colegiada_lugar` (reglas del moderador). |
| 0987 | `fn_cargar_colegiada` (formulario corto), `fn_mover_colegiada`, `fn_intercambiar_colegiada`, `fn_recorrer_colegiada`, `fn_cancelar_colegiada`; avisos al servicio de Argus afectado. |
| 0988 | Compromisos (`fn_guardar_compromiso`, `fn_anular_compromiso`, `fn_revisar_compromiso`), `fn_marcar_asistencia`, suspendidas a mano (`fn_anotar_suspendida`, `fn_anular_suspendida`), **`fn_cerrar_colegiada` (misma firma)** con el resumen; `fn_solicitar_cambio`, `fn_resolver_cambio`. |
| 0989 | `app.tablero_colegiado(desde, hasta)` (≤ 31 días), `app.panel_colegiada(ciclo)`; `app.buscar_cie9` (parche: abierto a quien ve la colegiada); `app.quirofano_cirugia_vista` (base 0965) + `autorizada`, `cambio_colegiada`, `compromisos`, `labs_alterados`; `app.hoja_del_dia_entrada` los quita (no mueven la huella de lo publicado); `app.quirofano_version` (base 0984) + las cuatro tablas. |

Prueba `supabase/tests/985_colegiada_tablero.sql`: dos unidades; jefe anfitrión (moderador de
fábrica), suplente, médico de base, residente, jefa de otro servicio inquilino, moderador nombrado
sin jefatura, médico de la colegiada, asistente, proveedor y la vecina; fases (carga, sesión,
cerrada), regla de oro sin DETAIL, intercambio y recorrido atómicos, compromisos, asistentes,
suspendidas, cierre con resumen, solicitudes, huella, en vivo sin pacientes; **nuevo:** laboratorios
alterados (cola, confirmación en `fn_programar`, letrero en los dos tableros, la vecina no ve ni
mueve). `900` siembra ciclos en carga (salas colegiadas). Guardas 999: lista blanca de 0985–0989.
Vaciar: compromisos, suspendidas a mano y solicitudes → `vaciar`; asistencias → `conservar`.

## Pantallas

- **`/quirofano/colegiada`** (jefe y suplente de cualquier servicio, moderador con jefatura; destino
  «Colegiada» del bloque Quirófano; médicos de base y residentes vuelven a «Mi servicio») y
  **`/colegiada/tablero`** (gente de la colegiada y moderador sin jefatura, pantalla completa). En
  `/colegiada` (Acceso) solo se tocó el lugar de Quirófano: bajo el ciclo, la entrada «Tablero
  colegiado» (persona y moderador).
- `TableroColegiado`: una barra (título, momento del ciclo con su burbuja, ‹ ›, rango, Hoy,
  Día | Semana, Filtros, Agregar, Junta/Compromisos, ⋯) y el tablero a todo el panel con las MISMAS
  vistas de «Mi servicio» (`TableroSemana`, `TableroDia` en modo colegiado): todas las salas, dueño
  de cada tramo (barra de color; colegiada punteada; «Libre», «Disponible», «Solo GIN»), tarjeta
  con color y abreviatura del servicio (colores sin choque por sala y día), propuesta rayada.
- Arrastre con fantasma; «Mover a…» (tocar el lugar). Encima de otra: **Intercambiar / Recorrer**
  (`ElegirAlSoltar`, también en «Mi servicio» para el jefe en sus salas). Hospitalizado: «Este
  paciente lleva N días hospitalizado y está en la cama X. ¿Desea moverlo?». Tras el cierre, la
  base pide motivo y la pantalla lo pregunta.
- Hueco: el jefe elige de **su** lista de listos (hoja de programar de siempre); moderador y médico
  de la colegiada, formulario corto (`HojaCargarColegiada`: BuscadorCie/BuscadorProcedimiento,
  sangre de un toque y tipo, material). Tras el cierre, el servicio solicita (mover, cancelar,
  agregar con el formulario corto) y el moderador aprueba o rechaza con un toque.
- Cajón de la junta (`PanelJunta`): revisión de la sesión pasada, compromisos (rápidos, de qué
  cirugía, para cuándo), asistentes, pendientes (suspendidas; a mano solo de servicios sin la app),
  solicitudes y «Cerrar colegiada» con el resumen.
- Letrero rojo de laboratorios alterados en tarjeta y detalle de los dos tableros y en la hoja de
  programar. «En sala colegiada» de «Mi servicio» con autorizada, cambio de la colegiada (posterior)
  y compromisos.

## Lectura para E4C (acta, anexo, enlace)

- Al cerrar: `app.fn_cerrar_colegiada(p_ciclo, p_version) → {ciclo_id, cerrada_en, autorizadas,
  lote, siguiente_ciclo_id, compromisos, presentes[{nombre}]}`. Si E4C la recrea (misma firma) para
  congelar el acta, que conserve el cuerpo de 0988 y agregue al final.
- Tablero de la semana (interna, para congelar): por cada programación viva de la unidad con
  `fecha` en `c.rango`, `app.colegiada_cirugia_vista(p, true, null, null, null)` → `{id, sala_id,
  fecha, turno, inicio, fin, inicio_min, duracion_min, estado, autorizada, tramo,
  servicio_hospital_id, tipo, paciente, nss, agregado, edad, diagnostico(_cie10),
  procedimiento(_cie9), cirujano, material, sangre, hospitalizado, labs_alterados, cambio_posterior,
  compromisos, …}`; salas, turnos, tramos y servicios como en `app.tablero_colegiado`.
- Compromisos: `colegiada_compromisos` del ciclo con `app.colegiada_compromiso_json(k)`; revisión
  de la sesión pasada: los del ciclo anterior (`estado`, `revisado_en_ciclo_id`).
- Asistentes: `colegiada_asistencias (ciclo_id, personal_id, presente)` + nombre, cargo y servicio
  de `app.colegiada_directorio(p_unidad)` (firma reservada para que E4C la reemplace).
- Suspendidas: las de la app (`cirugia_suspensiones` de la semana anterior) y `colegiada_suspendidas_mano`.
- Cambios aceptados (anexo): `programacion_cambios` con `tras_cierre_colegiada` (antes, después,
  motivo, por, en, lote) y `colegiada_solicitudes_cambio` (`aprobada`/`rechazada`, `rechazo`,
  `resultado_programacion_id`).

## Verificación

- `npm run lint`, `npm run tipos`, `npm run formato:verificar`, `npm run build`: sin errores.
- `npm run pruebas` (vitest, 2 workers): 220 archivos, 2 354 pruebas; tres archivos fallaron por
  disco lleno (`ENOSPC`, censo impreso) y pasan al repetirlos solos.
- `BASE_REF=origin/develop npm run verificar`: en verde (migraciones en orden, frontera, secretos,
  aislamiento).
- `BD_LOCAL=gestor_e4b`: `bd:todo` aplicó 0001–0989; sus pruebas se cortaron a la mitad porque el
  disco lleno tumbó el Postgres local; con el disco libre, `bd:probar` sobre la misma base:
  **198 de 198** (incluye 985, 900 y 999).
- `npm run tipos:bd` contra `argus-e4b` = `src/tipos/bd.ts` (solo adiciones).
- e2e (cada una sola o en su grupo, 2 workers): `quirofano-colegiada-tablero` 3 de 3 (más 1 de
  capturas, omitida sin su variable); `quirofano-arrastre`, `encabezados-sin-colisiones`,
  `quirofano-colegiada-ciclo`, `acceso-colegiada` en verde (con las de arriba: 28 pasan);
  `quirofano-programar` 2 de 2 (se ajustó: soltar ENCIMA de otra ya no dice «No alcanza», pregunta
  Intercambiar/Recorrer); `quirofano-mi-servicio-tablero` 5 de 5 (2 de capturas, omitidas).

## Decisiones

1. El tablero colegiado reusa las vistas de «Mi servicio» (no un tablero aparte). En el teléfono
   abre en Día (salas de lado con ancho seguro), como «Mi servicio»; no la lista por día de la maqueta.
2. «Mover a…» es tocar el lugar en el mismo tablero (guía «Toca dónde va…»), no una hoja aparte.
3. Soltar encima de otra cirugía pregunta Intercambiar/Recorrer; soltar en espacio libre del turno
   busca el primer lugar (como antes).
4. Después del cierre nadie cambia desde «Mi servicio» (salas colegiadas): se hace en el tablero
   colegiado (moderador con motivo, o solicitud).
5. Buscador de operaciones: el de siempre (`buscar_cie9` abierto a la colegiada) y sus sugerencias
   con la sesión de acceso (`sugerirProcedimientoColegiadaAccion`, mismo freno).

## Dudas

1. El médico de la colegiada no tiene servicio hasta E4C (`colegiada_servicio_de_persona` es stub):
   hoy solo ve.
2. Solicitar «agregar» de la cola externa de un servicio de Argus (lo admite la base) no tiene botón.
3. Disco: se llenó dos veces y tumbó el Postgres local compartido; se reinició (`pg_ctlcluster`).
