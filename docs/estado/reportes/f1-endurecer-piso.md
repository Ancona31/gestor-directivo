# f1-endurecer-piso: permisos y escrituras indebidas del módulo de Piso

Rama `f1-endurecer-piso` (desde `foundation` d26cd6d, con la auditoría
`docs/auditoria/2026-12-01-cierre-piso.md`). Migraciones **0250–0255** (0256–0259 quedan libres).
Hallazgos de la auditoría que cierra esta rama: **1, 2, 3, 8, 10, 12, 13, 15 y 20**. No toqué
el embudo de egreso ni «Egresos de hoy» (`f1-cierre-piso-3`), `app.censo_fila`/`censo_del_dia`
(`f1-rendimiento-censo`) ni la espera de cama, la ocupación o la zona horaria
(`f1-cimientos-indicadores`).

Un commit por hallazgo, más la regeneración de `src/tipos/bd.ts` y un arreglo de una ayuda de e2e:

| Commit | Qué |
|---|---|
| Hallazgo 1 | 0250, guarda 21, prueba 250, pruebas existentes al día |
| Hallazgo 2 | 0251, prueba de funciones concedidas (`scripts/pruebas/funciones-concedidas.test.mjs`) |
| Hallazgo 3 | 0252, prueba 252, acciones del piso → «Elige tu nombre», sin `crearEnlace` |
| Hallazgo 8 | 0253, prueba 253 |
| Hallazgo 10 | 0254, prueba 254 |
| Bajos (12, 13, 15, 20) | barrido de los guiones de concurrencia, 0255, prueba 255, `src/lib/demostraciones.ts` |
| Tipos | `src/tipos/bd.ts` regenerado con la CLI 3.4.0 |
| e2e | `e2e/apoyo/censo.ts`: el egreso previo de la siembra usaba `fn_egresar` |
| 0254 | dispositivos por persona hasta 100 al leer (las e2e amplían a 50; con tope 20 fallaban los canjes) |
| Merge de `foundation` | trae 0221–0222 («Egresos de hoy», `egreso_registrado_por`, «No se entregó»); conflicto en la prueba 014 (campos del egreso: ahora con `egreso_medio` y `egreso_registrado_por`) y ajuste de la prueba 221 (abajo) |

**Con 0221–0222 (`f1-cierre-piso-3`).** Las lecturas (`app.egresos_de_hoy`,
`app.egresos_de_la_guardia`, «No se entregó») y el disparador que anota `egreso_registrado_por`
siguen igual; la guarda 21 no se movió (la 221 ya pedía que el cliente no escribiera esa columna).
La prueba 221 tenía dos cosas que esta rama ya no permite y se ajustaron: ponía la cama de un
paciente con `update` directo (ahora la trae desde el ingreso; asignarla «ahora» impediría además,
por 0253, declarar su egreso de hace 3 h) y probaba que **un dispositivo sin nombre egresa «sin
quién»**, que es justo lo que 0252 cierra: ahora se comprueba que lo rechaza y que con nombre el
egreso sale a su nombre. Es un cambio de comportamiento respecto a lo que decidió cierre-piso-3
(ver «Requiere decisión», 7).

**Para quien integre:** las ramas paralelas que agreguen pruebas SQL o e2e con (a) `update`/`insert`
directo de authenticated sobre estancias, pacientes, cirugías, catálogos, servicio, unidad, turnos
o banderas, (b) `app.fn_egresar`, o (c) un dispositivo de enlace de grupo que captura sin
`app.declarar_personal`, fallarán al juntarse con esta rama. El arreglo es el mismo que hice aquí:
la función de la app (`fn_cambiar_cama`, `fn_cambiar_estado`, `fn_egresar_censo`…), escribir como
dueño cuando lo que se prueba es un disparador, y declarar el nombre del dispositivo.

---

## Hallazgo 1 (Alto): escritura directa en `estancias` y en lo clínico

**Reproducción (antes, base con 0001–0220).** Residente A con nombre declarado, como lo haría un
PATCH a la Data API (guion en `scratchpad`, mismas sentencias que la prueba 250):

```
sale de la unidad guardando la cama 101
update estancias set cama = null …                → 1 fila («cama = null aceptado»)
update estancias set estado = 'listo_para_alta', estado_manual = true → listo_para_alta
update estancias set envio_tercer_nivel = true    → true
update pacientes set nss = '9900000009'           → 9900000009
```

**Después:** `ERROR: permission denied for table estancias` (y pacientes, etc.).

**Arreglo (0250).** Se revocan `insert`/`update` de authenticated sobre lo clínico y la estructura
y se quitan sus políticas de escritura; en la jefatura quedan solo las columnas que la app escribe.
Toda escritura clínica va por las funciones `security definer`. Guarda nueva **21** en
`999_guardas_globales.sql`: lista blanca exacta (tabla, privilegio, columna, con la acción de la
app que la usa); falla si aparece una escritura fuera de la lista, si la lista nombra una que ya no
existe, o si queda una política de escritura en una tabla sin escritura directa.

**Prueba.** `supabase/tests/250_sin_escritura_directa.sql`: jefe, médico de base, residente y
computadora del piso desbloqueada de A intentan 20 escrituras directas sobre lo suyo y sobre B →
todas 42501; la reproducción de la auditoría ya no libera la cama; los flujos siguen por sus
funciones (cama, estado, grave, traslado, salida, liberar, regreso, espera, egreso y deshacer;
el piso captura a nombre de quien desbloqueó); lo permitido a la jefatura sigue y no alcanza a B;
huella de B idéntica antes y después.

### Inventario de escrituras directas de authenticated

Catálogo vivo antes (0220) → después (0255). «App» = `src/app/(personal)/jefatura/acciones.ts`
y `src/lib/servidor/acceso-personal.ts`; ninguna otra parte de `src/` ni `worker/src` hace
`.insert/.update/.upsert`. Las e2e siembran con el rol `pruebas_e2e` y la demo y la semilla con el
dueño: no dependen de estos grants. La única función invoker que escribe es `app.fn_ordenar_rol`
(`medicos_base.orden_rol`, se conserva).

| Tabla | Antes | Después | Evidencia / por qué |
|---|---|---|---|
| estancias | UPDATE de 21 columnas (cama, estado, grave, diagnóstico, traslado, vía…) | nada | la app no la escribe; todo tiene función (`fn_cambiar_cama`, `fn_cambiar_estado`, `fn_marcar_grave`, `fn_envio_tercer_nivel`, `fn_corregir_diagnostico`…) |
| pacientes | INSERT y UPDATE (identidad, alergias, NSS…) | nada | alta por `fn_ingresar_paciente`; identidad por sus funciones (0190) |
| cirugias | INSERT y UPDATE (19 columnas) | nada | Quirófano no existe; la app no la escribe |
| incapacidades | INSERT y UPDATE | nada | sin pantalla |
| cat_procedimientos, cat_servicios_interconsulta, estancia_esperada, metas_tiempo | INSERT y UPDATE (jefe) | nada | sin pantalla; cuando la haya, por función |
| servicios | UPDATE nombre, activo (jefe) | nada | `activo = false` apagaba de golpe todas las sesiones del servicio |
| unidades | UPDATE nombre, clues (jefe) | nada | la unidad es de varios servicios: un jefe no la renombra (multiunidad) |
| turnos | UPDATE cerrado_en, llamado_en (jefe) | nada | sin pantalla |
| personal | INSERT; UPDATE nombre, telegram, activo, **tipo** | UPDATE nombre_completo, telegram_usuario, activo | `editarPersona`, `cambiarActivo`; el tipo y las altas van por `fn_alta_*` (0171) |
| medicos_base | UPDATE matricula, turno, orden_rol | igual | `editarPersona`, `cambiarActivo`, `fn_ordenar_rol` |
| residentes | UPDATE grado, matricula, rotante, fin_rotacion | igual | `editarPersona`, `cambiarRotacion` |
| asignaciones_semanales | INSERT (con turno); UPDATE turno, anulado_en | INSERT sin turno; UPDATE anulado_en | `guardarDias` |
| ausentismos | INSERT (con nota); UPDATE desde, hasta, nota, tipo, anulado_en | INSERT sin nota; UPDATE anulado_en | `registrarAusencia`, `anularAusencia` |
| suplencias_jefatura | INSERT; UPDATE desde, hasta, anulado_en | INSERT; UPDATE anulado_en | `nombrarSuplente`, `anularSuplencia` |
| notificaciones | UPDATE leida_en, resuelta_en | UPDATE leida_en | `marcarAvisoJefe`, `marcarAvisoLeido`, `cerrarMiDispositivo` |
| sesiones_dispositivo | UPDATE etiqueta, revocada_en | UPDATE revocada_en | `revocarDispositivo`, `cerrarDispositivosDe` |
| configuracion_servicio | UPDATE banderas, camas, membrete, quirófano, turnos, umbrales | UPDATE camas_censables, umbrales, quirofano, turnos_atencion | `guardarConfiguracion`; membrete sin pantalla (0250); banderas en 0254 (hallazgo 10) |

`storage.objects`: sin cambios (políticas de solo lectura/inserción de la app, guarda 15).
`privado` y `auditoria`: authenticated no tiene nada (guarda 4).

---

## Hallazgo 2: `app.fn_egresar` vieja y otras funciones reemplazadas

**Reproducción (antes).** Residente A: `app.fn_egresar(e, 'traslado')` → egresado,
`egreso_medio` y `egreso_destino` nulos, sin ambulancia, sin cerrar pendientes, sin hora real.
**Después:** `function app.fn_egresar(uuid, unknown) does not exist`.

**Inventario.** Funciones de `app` con EXECUTE para authenticated (240) contra los nombres que
`src/` y `worker/src` llaman: las acciones `fn_*` sin llamada eran `fn_egresar`,
`fn_marcar_actividad` y `fn_tomar_turno`. Las demás sin llamada directa son lectores y reglas que
usan políticas, vistas u otras funciones invoker (la guarda 13 exige que las puedan ejecutar).

| Función | Sucesora | Qué se hizo |
|---|---|---|
| `app.fn_egresar(uuid, tipo_egreso)` (0013) | `app.fn_egresar_censo` | **eliminada** (ninguna función la llamaba; solo pruebas SQL, una ayuda de e2e y los guiones de concurrencia, que pasan a la sucesora con `pg_temp.egresar`) |
| `app.fn_marcar_actividad()` (0080) | `app.fn_estado_sesion(p_marcar)` (0216) | sin EXECUTE para authenticated: queda como interna (directa rejuvenecía la sesión sin la regla de 0216) |
| `app.fn_tomar_turno` (0031) | — | se queda: kiosko de turnos, sin pantalla todavía (excepción escrita) |

**Guarda.** `scripts/pruebas/funciones-concedidas.test.mjs` (corre en `npm run pruebas`) ata la
lista blanca de la guarda 12 con `src/`: (1) toda llamada de `src/` a una función de `app` la puede
ejecutar quien llama (authenticated, o service_role desde `privilegiado/`) — revocar algo que la
app usa rompe aquí; (2) toda acción `fn_*` concedida a authenticated tiene quien la llame en `src/`
o una razón escrita en la prueba. No cubre las llamadas de las e2e (ver «Requiere decisión»).

---

## Hallazgo 3: sesión del personal sin persona declarada

**Reproducción (antes).** Enlace de grupo `app.crear_enlace(servicio, 'personal')` canjeado sin
elegir nombre: `app.personal_declarado()` nulo y `fn_egresar_censo(e, 'alta', 'propios_medios')`
→ `egresado = true`, a nombre de nadie.
**Después:** `ERROR: Elige tu nombre antes de capturar: lo que guardes queda a tu nombre`
(42501, pista `sin_nombre`).

**Arreglo (0252).** Un único punto: `app.exigir_captura()` exige `app.personal_actual()` (nombre
declarado del dispositivo o el jefe con su cuenta). Todas las funciones que capturan pasan por ella
directamente o por `app.censo_tomar_estancia` / `app.programar_tomar`; revisé las que escriben y no
la nombran: son del jefe (`es_jefe`, `exigir_jefe_guardias`) o de la propia sesión (PIN, bloqueo,
apariencia). En la app: `exigirNombre`/`capturaConNombre` (`src/lib/datos/censo/exigir-captura.ts`)
mandan a `/elige-nombre` antes de llamar desde las acciones del piso (ficha, salidas, ingreso,
laboratorios, adjuntos); las pantallas ya lo hacían. Si aun así llega la pista, `errorCenso` la
trata como regla con el mensaje de la base (no como «tu sesión terminó»). Se quita la envoltura
`crearEnlace` de `privilegiado/acceso.ts` (sin quien la llame).

**Sesiones que ya existen** (no pude ver staging):
- Enlace por persona: ya traen nombre (restricción). Sin cambio.
- Computadora del piso: sin nombre está bloqueada y `app.servicio_id()` es nulo; al desbloquear con
  nombre y PIN queda declarada. **No se rompe** (prueba 252, sección 4).
- Enlace de grupo sin nombre: siguen vigentes para leer y **deben elegir su nombre** para capturar.
  No se revocan: revocar el enlace revoca todas sus sesiones (disparador
  `revocar_sesiones_de_enlace`), también las que ya tienen nombre, y no hay enlace de grupo con qué
  volver a entrar. Consulta para staging en «Requiere decisión».

**Pruebas.** `252_captura_con_nombre.sql` (dos unidades: sin nombre lee y no captura en siete
operaciones, con pista; al elegir nombre captura a su nombre; piso bloqueado/desbloqueado; jefe y
enlace por persona; B con nombre no toca A). Pruebas de la app: `exigir-captura.test.ts` y
`censo.test.ts`. Las pruebas SQL y de concurrencia que capturaban con dispositivos de grupo sin
nombre ahora declaran a una residente (no a un médico de base: con «quien ingresa» se volvería el
tratante y no se probaría el rol).

---

## Hallazgo 8: egreso con hora anterior a una salida ya registrada

**Reproducción (antes).** Sale de la unidad hace 30 min; egreso declarado hace 90 min →
`egresado = true`, salida `salio_en = cerrada_en = −30 min` (cerrada una hora después del egreso).
**Después:** `La hora del egreso (08:46) es anterior a lo ya registrado: salió de la unidad a las
09:46. Corrige la hora del egreso o deshaz ese registro.` (22023, pista
`egreso_antes_de_lo_registrado`).

**Regla (0253).** La hora declarada del egreso no puede ser anterior al último hecho registrado de
la estancia: salió, regresó, pasó a otro servicio estando fuera, se liberó su cama, se le asignó
cama tras esperar, se quedó sin cama, o cambio de cama (bitácora). Salida, regreso y liberación
cuentan con su hora **declarada** (la cama liberada al salir, con la hora de la salida); los otros
son momentos de captura y se descartan los del mismo minuto en que se capturó una salida o un
regreso (así, registrar «regresó hace 2 h» con cama no impide un egreso de hace 1 h). Las salidas
deshechas no cuentan. **Se rechaza, no se ajusta**: mover la hora en silencio escondería el error
de captura. No se compara el egreso a la hora de captura (menos de 1 min, el umbral de
«registrado después») ni la anulación.

Es un disparador `BEFORE UPDATE OF egreso_en` sobre `estancias` (`app.ultimo_hecho_de_estancia`,
sin EXECUTE para nadie): vale para cualquier función que egrese sin reescribir
`fn_egresar_censo` (la toca `f1-cierre-piso-3`). El embudo ya muestra el mensaje: `errorCenso` →
`dato_invalido` → `{codigo: "dato", error}` → `EmbudoPasos` en tono «atención» (prueba en
`censo.test.ts`).

**Prueba.** `253_egreso_no_antes_de_lo_registrado.sql`: la reproducción; liberada al salir;
regreso registrado después con cama; cama asignada y cambio de cama; salida deshecha; egreso a la
hora de captura; dos unidades (los hechos de B no frenan a A; B tiene la misma regla). Horas
relativas a `now()`.

---

## Hallazgo 10: el jefe escribía `banderas` directo

**Reproducción (antes).** Jefe A: `update configuracion_servicio set banderas =
'{"censo": {"vigencia_labs_dias": 99999}}'` → aceptado; `app.config_censo(…) ->>
'vigencia_labs_dias'` = 99999. También `bloqueo_personal_min: 99999` salía tal cual de
`app.parametro_acceso` (el teléfono no se bloquearía).
**Después:** `permission denied for table configuracion_servicio`.

**Arreglo (0254).**
1. Sin `update (banderas)`: cada opción tiene su función con su rango (vigencia 1–180, fuera 1–72,
   pendientes 12–720, espera 1–72, corte 07:15–19:00, modo de tratante, unidades de destino,
   columnas, tipo de hospital). La app no escribe banderas directo.
2. Al leer, lo viejo fuera de rango vale lo de fábrica: `app.config_censo` valida cada número con el
   rango de su función (y enteros), `tratante_modo` y `unidades_destino` con su forma;
   `app.parametro_acceso` con un rango por clave (sesión inactiva 1–365 días, bloqueo 1–1440 min,
   piso 1–240, dispositivos 1–100, ráfaga).
3. Misma familia: lo que el jefe sí escribe directo se valida también en la base, no solo en la
   app: camas censables 1–999 y la forma de quirófano (horas, matutino antes que vespertino,
   tiempo muerto 0–180, cirugías por turno 1–10), como `src/lib/dominio/configuracion.ts`.
   Restricciones `NOT VALID` (no rechazan la migración si en staging hay algo viejo fuera de rango).

**Prueba.** `254_configuracion_sin_banderas_directas.sql` (dos unidades; B intacta).

---

## Bajos

**12. Huérfanas de los guiones de concurrencia.** Reproducción: tras un `bd:todo` anterior,
`esperas_de_cama` tenía 5791 filas de estancias inexistentes en mi base (la auditoría contó 856).
Arreglo: `supabase/tests/lib/barrer_unidades.sql`, que cada guion llama al limpiar: borra de toda
tabla de `public` y `privado` con `unidad_id` lo de sus unidades y falla si queda una fila. Prueba:
`bd:todo` desde cero → **0** esperas huérfanas y 0 unidades sobrantes.

**13. `fn_guardia_activa` con id ajeno.** Antes: jefe B con la guardia de A → «bien» sin hacer
nada (la prueba 170 lo daba por bueno). Ahora P0002 «Guardia no encontrada» (0255); repetir sobre
la propia sigue siendo un no-op. Prueba `255_guardia_ajena.sql` (otra unidad, otro servicio de la
misma unidad, id inventado; la propia; sin papel de jefe) y la 170 actualizada.

**15. Restos de la entrega anterior.** Documentados en el catálogo, sin borrar columnas con datos:
`entregas_guardia.recibe_id` (obsoleta desde 0185), `cierre_fuera_del_relevo` (siempre falso desde
0187) y los parámetros `p_entrega`/`p_recibe` de `fn_entregar_guardia` (solo detectan cambio de
relevo). La prueba 255 lo comprueba.

**20. `/api/pdf/demo/*` y `/muestra/*`.** El proxy sí corre en `/muestra` y `/muestra-calendario`
pero las deja pasar (no son rutas del personal) y `api/` está fuera de su `matcher`: **las cinco
rutas respondían 200 sin sesión** (comprobado con `next start` y `curl` sin cookies). Ahora
(`src/lib/demostraciones.ts`): 404 cuando `VERCEL_ENV=production` (el proxy reescribe a una ruta
inexistente, como `/instalar`; las de API lo deciden en la propia ruta, después de `connection()`);
en local, e2e y vistas previas siguen. Comprobado: con `VERCEL_ENV=production` las cinco dan 404 y
`/sin-acceso` 200; sin él, 200. Prueba `src/lib/demostraciones.test.ts`.

**16 (no es de mi zona, sin cambio):** las reglas de rango de 0254 repiten las de las funciones de
configuración en SQL; no hay prueba que compare SQL con `src/lib/dominio/censo/config.ts`.

---

## Lo que encontré de la misma familia

Arreglado en esta rama (además de lo anterior): `personal.tipo` directo (dejaba a la persona sin sus
datos propios), identidad de `pacientes` directa (saltaba 0190), `servicios.activo` (apagaba todas
las sesiones), renombrar la unidad desde un servicio, `notificaciones.resuelta_en`, la etiqueta de
la sesión, el membrete, camas y quirófano validados solo en la app, parámetros de acceso sin rango
al leer, y `fn_marcar_actividad` directa.

Reportado, sin cambiar:
- La prueba de funciones concedidas no mira las e2e: una e2e llamaba a `fn_egresar` y lo encontró
  el compilador de tipos al regenerar `bd.ts`, no la prueba.
- La jefatura sella `anulado_en`, `revocada_en` y `leida_en` con la hora del servidor de Next
  (`new Date().toISOString()`); `leida_en` la corrige un disparador a `now()`, no revisé las demás.
- `app.exigir_captura` no exige que la persona declarada siga **activa**; las sesiones por persona
  se cierran por `fin_de_acceso`, pero una de grupo con una persona dada de baja seguiría capturando
  a su nombre.

---

## Verificación (sobre el árbol final, ya con `foundation` 0221–0222)

| Paso | Resultado |
|---|---|
| `npm run lint` | sin avisos |
| `npm run tipos` | ✓ |
| `npx vitest run --maxWorkers=3` | 77 archivos, **820 pruebas** ✓ |
| `npm run build` | ✓ |
| `npm run verificar` y `BASE_REF=origin/develop node scripts/verificar-migraciones.mjs` | ✓ (0250–0255 en orden; solo el aviso de huecos de siempre) |
| `BD_LOCAL=endurecer npm run bd:todo` | 0001–0255 aplican; **66 baterías** ✓ (59 `.sql` y 7 `.sh`); 0 filas huérfanas al terminar |
| `scripts/bd-reloj.sh` 07:05, 00:10 y 2026-12-31 23:50 (en paralelo, puertos propios) | las tres ✓ |
| `npm run bd:demo:probar` (`BD_LOCAL=endurecer_demo`) | ✓ (idempotente, sin fechas futuras, guardas 999, retirar) |
| `src/tipos/bd.ts` con la CLI 3.4.0 | regenerado; idéntico al resultado del merge (sale `fn_egresar`; entran `quirofano_valido`, `rango_bandera_censo`, `ultimo_hecho_de_estancia`) |
| e2e completo, `--workers=3` (Chromium y los WebKit de los specs) | **235 pasan, 7 fallan, 88 omitidas** (las omitidas: capturas y mediciones opcionales y `primer-arranque`). Las 7, abajo |
| Las 5 que fallaron por carga, otra vez con `--workers=1` | **28 pasan** (los cinco archivos completos, WebKit incluido) |
| `npm run e2e:primer-arranque` (`SUPABASE_WORKDIR` propio) | 6 pasan, 2 omitidas (por diseño) |

Las 7 fallas de la corrida completa:
- **5 por carga**, pasan solas: `censo-pantallas` (Hoy en el piso: `statement timeout` de 8 s bajo
  tres trabajadores; medí `app.hoy_en_el_piso` del servicio de la semilla en 22 ms con y sin el
  cambio de 0254), `censo-contraido` 1440, `ingreso` con foto, `lector-configurando` (red lenta,
  2 min) y `residentes-guardias` («el elemento no hidrató»). En la corrida anterior a juntar
  `foundation` fallaron por lo mismo otras tantas y además los canjes de `dispositivoDe` («Enlace
  no válido»), que sí eran míos: el tope de 20 dispositivos por persona al leer; las e2e amplían
  a 50. Se subió a 100 y esas pasaron.
- **2 de `egresos-de-hoy.spec.ts` (de `f1-cierre-piso-3`), dependen de la hora:** esperan
  «registrado hoy · salió **ayer** 04:06» para un egreso de hace 13 h y la pantalla dice «salió
  **hoy**». La unidad de la prueba usa una zona en la que ahora es mediodía, pero la etiqueta
  hoy/ayer se ve con la hora de Mérida (`paredMerida`); corrí a las 17:06 de Mérida, cuando hace
  13 h todavía es hoy. No toca nada de esta rama (ni la lectura ni el disparador cambiaron);
  queda para quien la escribió.

Supabase propio: proyecto `gd-endurecer`, puertos 58120–58122, carpeta en mi scratchpad (no
`scratchpad/sb/`); detenido por nombre y borrado al terminar, con `.next`, `.env.local` y las bases
`endurecer` y `endurecer_demo`.

---

## Requiere decisión

1. **Catálogos del servicio, incapacidades, cirugías y turnos de atención** quedaron sin escritura
   directa porque no tienen pantalla. Cuando se construyan (jefatura de catálogos, Quirófano,
   kiosko), cada escritura va por función. ¿De acuerdo en que el jefe no vuelva a escribir esas
   tablas por la Data API?
2. **Columnas de jefatura que la app no usa** y que cerré: `asignaciones_semanales.turno`,
   `ausentismos.nota`, corregir fechas de ausencias y suplencias (hoy se anula y se registra otra).
   ¿Se quiere el turno en los días quirúrgicos o la nota en las ausencias? Si sí, se reabre esa
   columna y se agrega a la guarda 21.
3. **Sesiones de enlace de grupo en staging.** Ya no capturan sin nombre, pero siguen leyendo.
   Para ver si existen:
   `select count(*), count(s.personal_declarado_id) from public.sesiones_dispositivo s join
   privado.enlaces_acceso e on e.id = s.enlace_id where s.ambito = 'personal' and e.personal_id is
   null and not e.para_piso and s.revocada_en is null;`
   Si hay y el jefe quiere cerrarlas: revocar su enlace las cierra todas (también las que ya
   eligieron nombre); esas personas entrarían con su enlace por persona.
4. **Egreso antes de lo registrado: rechazar** (lo construido) **o avisar y ajustar**. Y si los
   momentos de captura (cama asignada, cambio de cama) deben contar: hoy cuentan, salvo los del
   mismo minuto que una salida o un regreso.
5. **Demostraciones en producción:** se apagan con `VERCEL_ENV=production`. Si staging se despliega
   como «production» de otro proyecto de Vercel, ahí también desaparecen. ¿Es lo que se quiere?
6. **Restricciones `NOT VALID`** de camas y quirófano: validarlas (`alter table … validate
   constraint`) después de revisar los datos de staging.
7. **«Egresos de hoy» con egresos «sin quién»:** 0221 contemplaba que la computadora o un
   dispositivo sin nombre egresara sin `egreso_registrado_por`; con 0252 ya no ocurre en filas
   nuevas (solo quedan las viejas). Confirmar que la lista no necesita ese caso.
8. **Rendimiento:** `app.config_censo` con la validación de rangos tarda ~0.5 ms más por llamada
   (medido: 1305 llamadas, 3.2 s → 3.8 s en el stack local; ya costaba ~2.5 ms). Si
   `f1-rendimiento-censo` la llama por paciente, conviene que la lea una vez por servicio.
9. **Persona declarada dada de baja** (ver «misma familia»): ¿exigir también que esté activa en
   `app.exigir_captura`?
