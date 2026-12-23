# Q4A · Ciclo de la colegiada (11 dic 2026)

> **Integrado en la etapa 4 (E4A, 16-dic):** sus migraciones se renumeraron a 0981–0983 (eran
> 0970–0972, ya ocupadas en develop) y su prueba a `981_colegiada_ciclo.sql`; la huella
> `app.quirofano_version` quedó en 0984 sobre la de 0954. Ver `e4a-base-etapa4.md`.

Rama local `q4a-ciclo-colegiada` (sin push), desde `origin/i4a-develop-en-quirofano` (`76a78dea`:
Quirófano etapas 1–2 + develop con Acceso 0822–0827). **Sin la etapa 3** (0930–0959). Stack propio de
Supabase `argus-q4a` (API 56110, base 56111), base simple `gestor_q4a`. Alcance:
`docs/propuestas/quirofano-plan-tecnico.md` §1.6, §2.3 «Etapa 4» y §7.5 (Q4A);
`docs/especificacion/quirofano-colegiada.md` §2, §5 y §6.6 «Colegiada»; origen §5, §10 y §11.

## Migraciones y tablas (0981–0983)

| Nº | Contenido |
|---|---|
| 0981 | `colegiada_juntas`, `colegiada_pausas`, `colegiada_ciclos`; RLS, auditoría, aviso en vivo, filas fijas; junta de fábrica al estrenar (disparador en `quirofano_unidad`) y para las ya estrenadas; llave `programaciones_quirofano.ciclo_id → colegiada_ciclos (id, unidad_id)`; `app.ve_colegiada()`; piezas puras e internas (`fase_ciclo`, `colegiada_horario`, `lunes_de`…) |
| 0982 | Configurar juntas, pausa, controles manuales (abrir antes, iniciar, mover, cerrar) y la lectura `app.estado_colegiada()` |
| 0983 | Tarea programada unidad por unidad (`pg_cron` cada minuto), aviso «no se cerró», huella `app.quirofano_version` con las tres tablas |

Todas de la UNIDAD con `servicio_id` = anfitrión y llave compuesta a `servicios`; los ciclos con
llave compuesta a su junta. RLS activa y forzada; lectura `unidad_id = app.unidad_quirofano() and
app.ve_colegiada()`; nadie escribe directo; nada se borra (junta: `quitada_en`; pausa: `hasta`;
ciclo cerrado no se reabre, lo impide un disparador).

| Tabla | Columnas clave | Únicos / reglas |
|---|---|---|
| `colegiada_juntas` | `dia_semana` 1–5, `hora`, `rango_dias smallint[]` (0 = lunes de la semana siguiente; seguidos), `apertura` (`dia` \| `al_cerrar`), `apertura_dia`, `apertura_hora`, `limite_hora`, `orden`, `quitada_en/por`, `version` | apertura antes de la junta; límite después; dos juntas vivas no comparten días (función) |
| `colegiada_pausas` | `desde`, `hasta`, `pausada_por`, `reanudada_por` | una abierta por unidad |
| `colegiada_ciclos` | `junta_id`, `semana` (lunes cubierto), `rango daterange`, `carga_desde`, `junta_en`, `limite_en`, `abierta_por`/`abierta_manual`, `junta_movida_por/en`, `cerrada_en/por`, `aviso_sin_cerrar_en`, `version` | `unique (unidad_id, junta_id, semana)`; `exclude (unidad_id =, rango &&)` |

Fase (no se guarda; `app.fase_ciclo`, espejo `faseCiclo`): cerrada › pausada › por_abrir (antes de
`carga_desde`) › carga › en_sesion (desde `junta_en`) › congelada (desde `limite_en`, sin cerrar).
Vaciar: las tres «conservar» (sin pacientes), también en `CONSERVADAS` de `probar-vaciar.sh`.

## Firmas (para Q4B y Q4C)

Errores: **42501** quien no modera / no ve · **P0002** no existe (un id de la vecina también) ·
**22023** dato · **40001** versión (hint `conflicto_version`) · **P0001** regla (mensaje en llano).

**Moderador** (`app.exigir_moderador()` en la primera línea; authenticated):

| Firma | Qué hace |
|---|---|
| `app.fn_guardar_junta(p_junta uuid, p_datos jsonb, p_version int default null) → uuid` | Nulo = agrega (lunes 12:00, los primeros días libres seguidos, carga lunes 08:00, límite 15:00). `{dia 1–5, hora "HH:MM", rango [0–6], apertura "dia"\|"al_cerrar", apertura_dia, apertura_hora, limite_hora}`; lo que falte no cambia. Vale para los ciclos que se abran después. |
| `app.fn_quitar_junta(p_junta uuid, p_version int default null) → void` | La última no («usa la pausa»). |
| `app.fn_pausar_colegiada(p_pausar boolean) → jsonb {pausada, desde}` | Idempotente. |
| `app.fn_abrir_ciclo(p_junta uuid default null) → jsonb <ciclo>` | «Abrir la carga antes»: el próximo de esa junta (o el que abre primero), con la carga desde ya. No en pausa. |
| `app.fn_iniciar_junta(p_ciclo uuid, p_version int default null) → jsonb <ciclo>` | Solo en carga: la junta empieza ya; el límite se corre lo mismo. |
| `app.fn_mover_junta(p_ciclo uuid, p_junta_en timestamptz, p_version int default null) → jsonb <ciclo>` | Adelantar o retrasar a una hora futura antes del último día que reparte; el límite se corre lo mismo; rearma el aviso. |
| `app.fn_cerrar_colegiada(p_ciclo uuid, p_version int default null) → jsonb {ciclo_id, cerrada_en, autorizadas, lote, siguiente_ciclo_id}` | Solo en sesión o congelada, sin pausa. Lo **propuesto** de la UNIDAD en los días del ciclo pasa a `programada` con `ciclo_id` y un `programacion_cambios` `autorizada` por fila (un lote). Si la junta abre «al cerrar», abre el siguiente. |

**Lectura** `app.estado_colegiada() → jsonb` (jefe y suplente de cualquier servicio de la unidad,
moderadores, médicos y asistentes de la colegiada; médico de base, residente, proveedor, kiosko y
sin sesión: 42501):
`{estrenado, ahora, hoy, zona, grupo, moderador, puede_configurar, servicio_hospital_id, pausa
{desde, por}|null, juntas [{id, dia, hora, rango, apertura, apertura_dia, apertura_hora,
limite_hora, orden, version}], vigente <ciclo>|null, ciclos [<ciclo>], proximo {junta_id, semana,
desde, hasta, carga_desde, junta_en, limite_en}|null, siguiente_cambio_en, fase, permisos {cargar,
mover, solicitar_cambio, solo_ve, motivo, configurar, pausar, abrir, iniciar, mover_junta,
cerrar}}`; `<ciclo>` = `{id, junta_id, semana, desde, hasta (inclusivo), carga_desde, junta_en,
limite_en, fase, abierta_manual, cerrada_en, cerrada_por (nombre), junta_movida, propuestas
(número), version, permisos {cargar, mover, solicitar_cambio, solo_ve, motivo}}`. Vigente: el abierto
ya en carga cuya junta va primero › el último cerrado cuya semana no termina › el abierto por abrir.

Permisos (`app.colegiada_permisos_de`, espejo `permisosColegiada`; solo salas colegiadas y huecos
disponibles: la sala propia programa siempre): moderador todo, en cualquier fase; jefe/suplente
con su servicio del hospital que opera, y médico de la colegiada con servicio: cargar y mover solo
en `carga`, `solicitar_cambio` en `cerrada`; asistente, o sin servicio: solo ve. `motivo` en llano.

**Internas para Q4B/Q4C** (sin grant): `app.colegiada_regla_carga(p_unidad uuid, p_fecha date,
p_moderador boolean) → jsonb {ciclo_id, fase, puede, motivo}` (el ciclo que reparte esa fecha);
`app.colegiada_permisos_de(fase, moderador, grupo, servicio) → jsonb`; `app.fase_ciclo(…)`;
`app.colegiada_pausada(p_unidad)`; `app.colegiada_servicio_de_persona(p_unidad, p_personal) → uuid`
(**stub que devuelve nulo**: Q4C la reemplaza con la misma firma leyendo `colegiada_personas`);
`app.colegiada_al_dia(p_unidad, p_ahora)` y `app.colegiada_al_dia_todas()` (la tarea).

**App:** dominio `src/lib/dominio/quirofano/ciclo.ts` (espejos, textos del encabezado, rangos de
fábrica, `validarJunta`, `estadoDeLaBase`, `instanteEnZona`); datos
`src/lib/datos/quirofano/colegiada.ts` (`leerEstadoColegiada`); acciones
`src/lib/servidor/quirofano/colegiada.ts` (`guardarJuntaAccion`, `quitarJuntaAccion`,
`pausarColegiadaAccion`, `abrirCicloAccion`, `iniciarJuntaAccion`, `moverJuntaAccion`,
`cerrarColegiadaAccion`, `leerEstadoColegiadaAccion`); componente
`src/componentes/quirofano/EncabezadoCiclo.tsx` (`EncabezadoCiclo`, `useEstadoColegiada`,
`CicloVivo`: se pone al día por `quirofano:<unidad>` y a la hora de `siguiente_cambio_en`).

## Pantallas

- **Configuración › Colegiada** (`/quirofano/configuracion/colegiada`, primera pestaña): encabezado
  del ciclo con sus controles; juntas (día, hora, días que reparte), carga y cierre (apertura,
  límite), «Agregar otra junta», «Abrir la carga antes» y «Pausar por tiempo indefinido». Cada cambio
  se guarda al elegirlo. Jefe o suplente que no modera: solo lectura.
- **Encabezado del ciclo** (maqueta `.ciclo`): píldora de la fase, una línea («La junta es el jueves
  17 de diciembre a las 12:00») y la semana que cubre; detalle y motivo en la burbuja de la «i».
  Moderador: «Abrir la carga ahora», «Iniciar la junta», «Mover la junta» (día y hora en la zona de la
  unidad), «Cerrar colegiada» (confirma con cuántas propuestas se autorizan) y «Reanudar».
- **`/colegiada`**: el mismo encabezado en el lugar reservado de la persona de la colegiada (solo
  lectura) y arriba de la moderación (con controles), si el quirófano está estrenado.

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 195 archivos, 2 061 pruebas en verde (nueva: `ciclo.test.ts`, 13) |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden, frontera, secretos y aislamiento en verde |
| `npm run build` | compila (`/quirofano/configuracion/colegiada` y `/colegiada` con prerender parcial) |
| `BD_LOCAL=gestor_q4a npm run bd:todo` | 179 de 179 (incluye `981_colegiada_ciclo.sql` y `999`) |
| `scripts/bd-reloj.sh` 2026-12-17 12:30 (en plena junta), 2026-12-14 07:05, 2026-12-31 23:58 | las tres en verde (540 ✓, 0 ✗) |
| `scripts/probar-vaciar.sh` · `scripts/probar-demo.sh` | en verde (las tres tablas «conservar», idénticas) |
| Supabase propio `argus-q4a` (`db reset`) + `supabase:probar` | 179 de 179, con Realtime y `pg_cron` reales |
| `npm run tipos:bd` / `tipos:bd:verificar` | `bd.ts` regenerado (solo adiciones); al día |
| e2e `quirofano-colegiada-ciclo.spec.ts` | 3 de 3: configurar, pausar, abrir, mover, iniciar, cerrar y `/colegiada`; en vivo en otra sesión; sin encimados ni pestañas apretadas a 1440/1280/820/390/320, claro y oscuro (capturas en `docs/capturas/q4a-ciclo-colegiada/`) |
| e2e completa (`--trace off`, 3 workers) | 798: **592 pasan, 183 se saltan, 23 fallan**; las 23 son WebKit (`Executable doesn't exist … webkit-2359`), las mismas de I4A; ninguna de Quirófano ni de Acceso |

La prueba `981_colegiada_ciclo.sql` siembra dos unidades (Ciudad de México y Tijuana) y cubre, por
cada tipo de sesión (jefe anfitrión = moderador de fábrica, suplente, jefa de otro servicio
inquilino, moderador nombrado sin jefatura, médico y asistente de la colegiada, médico de base,
residente, proveedor, kiosko, sin sesión, y la vecina): quién lee cada tabla y `estado_colegiada`,
quién llama cada función (42501), reglas de las juntas, fase y permisos, la tarea (a su hora, no
antes, no retroactiva, no en pausa, sin duplicar, en la zona de cada unidad, el error de una unidad
no detiene a la otra), controles y cierre (autoriza solo lo propuesto de sus días y de su unidad),
aviso único, cerrado no se reabre, la vecina con ids de A recibe P0002 en cada función, escritura
directa rechazada, huella y aviso en vivo sin pacientes. Falla sin esta rama (las funciones no existen).

## Decisiones mías

1. **Corte = hora de la junta** (maqueta aprobada: «A esta hora empieza "En sesión" y se corta la
   carga»); no hay columna de corte aparte.
2. **Apertura y límite por junta** (plan §1.6); la pantalla los muestra en «Carga y cierre» de cada
   junta. Apertura «al cerrar la anterior»: si la anterior no se cerró, abre el lunes de su semana a
   las 00:00.
3. **La fila del ciclo nace al abrir la carga** (tarea o «Abrir antes»); nunca retroactiva.
4. **Aviso «no se cerró» solo si hay propuestas** en sus días (sin nada que autorizar no se molesta
   cada semana), una vez, al jefe del anfitrión (su bandeja) y a cada moderador nombrado (la de su
   servicio). Mover la junta rearma el aviso.
5. **Cerrar solo en sesión o congelada** (desde la carga, primero «Iniciar la junta», como la
   maqueta); en pausa no se cierra ni se abre. No construí «reabrir» una cerrada: la especificación
   solo prevé cambios posteriores (§5.1, Q4B).
6. **Médicos de base y residentes no ven la colegiada** (decisión del 11-dic en `quirofano.md`, que
   manda sobre la tabla de §2).
7. Tabs en lo más angosto (≤ 380 px): con cinco pestañas la barra se desplaza de lado sin barra
   visible.
8. Commits sin la línea `Co-Authored-By` (reglas de escritor).

## Costuras

- **Etapa 3:** `app.quirofano_version` se recreó sobre la de **0904**; al integrar con 0954 hay que
  agregar sus tres líneas «Colegiada (0981)» a la huella final (la guarda 22 lo exige). Nada más de
  Q4A toca tablas o funciones de 0930–0959.
- **Q4B:** `fn_programar`/`fn_mover_programacion` aún no preguntan la fase: deben llamar
  `app.colegiada_regla_carga` en tramos colegiados y ofrecidos (y fijar `ciclo_id`). Puede recrear
  `fn_cerrar_colegiada` (misma firma) para el resumen previo y el acta. El tablero colegiado debe
  reemplazar el lugar reservado de `/colegiada` (hoy con el encabezado).
- **Q4C:** reemplazar `app.colegiada_servicio_de_persona` (hoy nulo: el médico de la colegiada solo
  ve). El moderador sin jefatura no llega a `/quirofano/configuracion`: su configuración de juntas
  debe vivir en el modo colegiado de `/colegiada` (hoy ahí tiene el encabezado con los controles).

## Dudas

1. ¿El aviso «no se cerró» también por Telegram? Hoy solo bandeja (encargo a la sesión Telegram).
2. `/quirofano/configuracion` sigue abriendo en «Salas y turnos»; «Colegiada» es la primera pestaña.

## No corrido

- WebKit (no instalado en esta máquina).
- `npm run e2e:primer-arranque` (no estaba en la lista).
- La sesión real de una persona de la colegiada en el navegador (entrada con PIN): cubierta en SQL; en e2e solo el moderador.
