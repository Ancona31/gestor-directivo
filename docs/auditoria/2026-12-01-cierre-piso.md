# Auditoría de cierre del módulo de Piso y Censo (1 dic 2026)

Rama `f1-auditoria-cierre-piso`, desde `foundation` 36dc1aa (migraciones 0001–0220). Solo lectura:
no se tocó código de producción, migraciones ni pruebas. Sin push, sin Docker.

## Resumen

- **Crítico: ninguno.** El aislamiento entre unidades aguantó todo el ataque (lecturas, escrituras
  y cada RPC con ids ajenos, desde jefe, médico de base, residente y computadora del piso).
- **Alto: 1.** Cualquier sesión del personal puede escribir directo en `estancias` (cama, estado,
  traslado) sin pasar por las funciones, y con eso se salta las reglas nuevas de este lote.
- **Medio: 10.** Casi todos son combinaciones entre piezas (hora real del egreso × espera de cama ×
  fuera de la unidad × reloj de cadera × ocupación) y superficie vieja que quedó abierta.
- **Bajo: 9.**
- Decisiones del 28 nov–1 dic: la mayoría construidas; 5 parciales y 1 sustituida (tabla abajo).

## Cómo se hizo y qué quedó sin correr

**Ejecutado**

- `BD_LOCAL=aud_cierre scripts/bd-local.sh todo`: 0001–0220 aplican; 58 baterías en verde (51 `.sql`
  y 7 `.sh`), 0 fallas.
- Catálogo vivo: 245 funciones `security definer` en `app`/`public`/`auditoria`, **todas con
  `search_path` fijo**; `anon` solo ejecuta `app.salud()`; ninguna tabla de `public` sin RLS activa
  y forzada; ningún `DELETE`/`TRUNCATE` concedido a `anon`, `authenticated` ni `service_role`; las
  dos vistas van con `security_invoker`.
- Dos unidades sembradas (A y B), cada una con jefe, médico de base, residente, computadora del
  piso, 3 pacientes, guardias y rotación. En B, además, datos con marca («SECRETO-B»): laboratorios,
  grave con motivo, espera con ubicación, salida de la unidad.
- **Lecturas** desde A (jefe, base, residente, piso desbloqueado, sesión inexistente y `anon`) sobre
  toda tabla y vista de `public`: 0 filas ajenas. `anon`: permiso denegado en todas.
- **RPC**: cada función de `app` ejecutable por `authenticated` (≈1,900 llamadas por papel) con 14
  ids de B (estancias, salida, espera, paciente, personal, servicio, unidad, guardia, pendiente,
  cama, sesión), como residente A, base A, jefe A, piso A desbloqueado, piso B bloqueado, sesión
  bloqueada por inactividad y sin sesión. Huella de todas las tablas de B antes y después: **sin
  cambios**; ninguna respuesta trajo datos de B. Lectores que reciben la fila (`censo_fila`,
  `fuera_de_unidad_json`, `espera_cama_abierta_json`, `llegada_urgencias`, `vigencia_labs`…) con
  una fila fabricada con ids de B: todo nulo.
- Papel dentro de la misma unidad: las funciones «solo el jefe» (33 revisadas) rechazan a base y residente con
  42501.
- Escenarios funcionales del punto 3 en el servicio A (detalle en cada hallazgo).
- `node scripts/verificar-aislamiento.mjs`, `verificar-frontera.mjs`, `verificar-secretos.mjs`: ✓.
- La base `aud_cierre` se borró al terminar.

**No ejecutado**: `npm run lint`, `tipos`, `pruebas`, `build` y e2e (el worktree no tiene
`node_modules`); Supabase local (pide Docker). Todo lo de `src/` es **leído**, no corrido. No se
revisaron una por una las funciones de 0171–0187 (guardias): quedaron cubiertas por el ataque y por
la lectura de sus versiones vigentes de entrega, no línea por línea.

Leyenda: **[E]** comprobado ejecutando · **[L]** solo leído.

---

## Hallazgos

### Alto

**1. Escritura directa en `estancias` que se salta las funciones [E]**

- Evidencia: `supabase/migrations/0013_nucleo_clinico.sql:782-784` (grant de `update` a
  `authenticated` sobre `cama`, `estado`, `estado_manual`, `estado_motivo`, `grave`, diagnóstico,
  comorbilidades, anticoagulante) y `:837` (política `estancias_editar`: cualquier sesión `jefe` o
  `personal` del servicio); `0045_censo_decisiones_modelo.sql:116`. El catálogo vivo suma
  `envio_tercer_nivel`, `_en`, `_folio`, `via_ingreso`, `estudios_imagen`. En `src/` no hay ningún
  `.update()` sobre `estancias`: la app no lo usa.
- Reproducción (residente A, `update` como el que hace un PATCH a la Data API):
  - `set estado = 'listo_para_alta', estado_manual = true` → pasa, sin motivo ni versión leída.
  - `set cama = '103'` → pasa, sin `fn_cambiar_cama`.
  - `set envio_tercer_nivel = true` → pasa, sin fecha ni folio.
  - Paciente fuera de la unidad con cama **guardada**: `set cama = null` → la cama queda libre sin
    registro (`cama_liberada` nula); después «Regresó» no pide cama y lo deja en espera en silencio;
    no hay deshacer de esa liberación.
  - `grave = true` sin motivo sí lo frena un check (`0013:199`).
- Alcance: solo el propio servicio y queda en la bitácora; no cruza unidades. Pero invalida lo que
  0191, 0193 y 0215 dan por hecho (que la cama y el estado solo cambian por función).
- Arreglo: `revoke update (…) on public.estancias from authenticated` y quitar `estancias_editar`
  (todo ya pasa por funciones `security definer`); prueba SQL que afirme que el `update` directo
  falla.

### Medio

**2. `app.fn_egresar` vieja sigue concedida y egresa sin las reglas del embudo [E]**

- Evidencia: `0013_nucleo_clinico.sql:745-746` (`grant execute … to authenticated`); `src/` solo
  llama a `fn_egresar_censo` (`src/lib/datos/censo/operaciones.ts`).
- Reproducción: residente A, `app.fn_egresar(<estancia>, 'traslado')` → egresado sin medio ni
  unidad de destino; `'alta'` → `egreso_medio` nulo; no cierra pendientes ni pasa por la regla de
  ambulancia, y no admite hora real.
- Arreglo: `revoke execute` a `authenticated` (o borrarla si nada interno la usa).

**3. Una sesión del personal sin nombre elegido captura a nombre de nadie [E]**

- Evidencia: `app.exigir_captura()` solo pide servicio y ámbito (`0013:738` el grant; cuerpo vigente
  en el catálogo). Las funciones nuevas (`fn_espera_cama`, `fn_sale_de_unidad`, `fn_egresar_censo`,
  `fn_liberar_cama_fuera`, `fn_regreso_a_unidad`) no exigen `app.personal_actual()`; la entrega sí
  (`0219_entrega_unica_corte_y_recibe.sql:213`).
- Reproducción: enlace de grupo `app.crear_enlace(servicio, 'personal')` canjeado sin declarar
  nombre → `fn_espera_cama` cambia la ubicación, `fn_sale_de_unidad` crea la salida con
  `creado_por` nulo y `fn_egresar_censo` egresa al paciente.
- Alcance: hoy la app solo crea enlaces por persona y del piso; `crear_enlace` de grupo solo lo
  ejecuta `service_role` y su envoltura `crearEnlace` (`src/lib/servidor/privilegiado/acceso.ts:40`)
  no tiene quien la llame. El riesgo son sesiones de grupo antiguas que sigan vivas en staging; no
  lo pude comprobar ahí.
- Arreglo: que `exigir_captura` (o las funciones que escriben) exija persona declarada o jefe;
  borrar `crearEnlace` si ya no hay enlace de grupo.

**4. Egreso con hora real: la espera de cama se cierra con la hora de captura [E]**

- Evidencia: `0193_espera_de_cama.sql:123` (`hasta = greatest(now(), desde)`); los pendientes «al
  egreso» también se sellan con `now()` (`0215_egreso_hora_real.sql`, cuerpo de `fn_egresar_censo`).
- Reproducción: paciente esperando cama desde hace 5 h; egreso declarado hace 3 h → la espera queda
  de 305 min, 180 min más allá del egreso. El indicador de estancia en Urgencias sale inflado justo
  en los egresos registrados tarde, que es el caso que 0215 vino a corregir.
- Arreglo: al cerrar por egreso, `hasta = greatest(desde, egreso_en)`.

**5. Deshacer un egreso (o restituir) después de 10 minutos reinicia la espera en cero [E]**

- Evidencia: `0193_espera_de_cama.sql:112` (solo se reabre la misma espera si se cerró por «fuera» o
  hace menos de 10 min) y `:119` (la nueva empieza «ahora»).
- Reproducción: paciente con 5 h esperando, egresado por error; el jefe lo deshace 11 min después →
  espera nueva con 0 min; desaparece del aviso «lleva mucho esperando» y del «más antiguo» del
  tablero.
- Arreglo: reabrir también la que cerró por `'egreso'` cuando el egreso se deshace o la estancia se
  restituye, sin tope de minutos.

**6. Reloj de cadera: corregir la hora de una espera posterior mueve la «llegada a urgencias» [E]**

- Evidencia: `0194_llegada_a_urgencias.sql:18` y `0195_llegada_aproximada.sql:79` (toma la primera
  espera con `desde <= ingreso + 2 min`); `0195:48,56` (`fn_espera_cama` acepta hasta 72 h atrás sin
  compararla con el ingreso ni distinguir si es la espera del ingreso).
- Reproducción: paciente ingresado hace 2 h **con cama**; se pasa a «en espera» y en «Cambiar dónde
  espera» se anota «llegó hace 50 h» → `app.llegada_urgencias` = hace 50 h; el reloj de cadera del
  censo, la ficha y el tablero salta de 2 h a 50 h.
- Arreglo: marcar en la fila cuál es la espera del ingreso (o que `llegada_urgencias` solo mire la
  de menor `secuencia`), y en las posteriores no aceptar una hora anterior a cuando se quedó sin cama.

**7. Egreso registrado después: la marca casi no se ve y el egreso cae en la bitácora anterior [E] [L]**

- Evidencia: `0075_censo_ronda2_lectura.sql:324` (`egresos_del_dia` filtra por `egreso_en`);
  `src/componentes/censo/salidas/EmbudosSalida.tsx:383-384` (único lugar que pinta «registrado
  después»: el paso «Hecho» de quien lo captura).
- Reproducción: a las 09:09 se egresa con hora 06:09 → `app.censo_del_dia() -> 'egresos_del_dia'`
  viene vacío hoy: el egreso pertenece a la bitácora de ayer.
- Además, la base acepta 72 h hacia atrás (`0220_egreso_72h_y_entrega_por_dia_entregado.sql`) y el
  embudo solo ofrece hoy o ayer (reporte de integración §5.4) [L].
- Arreglo: depende de la decisión abierta 15 (lista «Egresos de hoy»); si se construye, que liste
  por hora de captura y muestre la marca.

**8. Egreso con hora anterior a hechos ya registrados: se acepta sin aviso [E]**

- Evidencia: `0166_fuera_de_la_unidad.sql:142` (`cerrada_en = greatest(new.egreso_en, salio_en)`).
- Reproducción: sale de la unidad hace 30 min; egreso declarado hace 90 min → egreso 13:39, salida
  14:39–14:39 (cerrada una hora después de haber egresado). Deshacer el egreso sí reabre la salida.
- Arreglo: rechazar (o avisar) un egreso anterior a la última salida, regreso o cambio de cama.

**9. Ocupación con tres cuentas distintas; «prestada» solo existe en el tablero [E] [L]**

- Evidencia: `0192_fuera_cama_lectura.sql:43` (`app.ocupacion_servicio`: ocupan = a cargo − cama
  ajena − fuera sin cama); `src/lib/dominio/censo/contadores.ts:84` (encabezado del censo y del
  impreso: misma cuenta); `src/lib/dominio/tablero.ts:271-278` (carga real: aquí sí, cama fuera del
  catálogo = prestada).
- Reproducción: con uno esperando en Urgencias, `ocupacion_servicio` da 3 de 4 camas «ocupadas»
  (75 %): el que no tiene cama cuenta como cama propia ocupada, y una cama escrita fuera del
  catálogo también. El tablero los desglosa distinto que el encabezado y el impreso.
- No encontré prueba que ate `contadores.ts` con `app.ocupacion_servicio` (el comentario dice «misma
  cuenta»).
- Arreglo: definir «camas propias ocupadas» (decisión del 1 dic: dos números) en un solo lugar y
  hacer que SQL, encabezado, impreso y tablero lo lean; prueba que compare ambos lados.

**10. El jefe puede escribir `banderas` directo y saltarse las validaciones [E]**

- Evidencia: `0005_funciones_app_y_rls_base.sql:84` (grant de `update` sobre `banderas`) y política
  `configuracion_editar_jefe`.
- Reproducción (jefe A): `update configuracion_servicio set banderas = …` con
  `columnas_apagadas: [nombre, nss, cama, inventada]`, `orden_columnas: [cama, cama, zzz]`,
  `espera_cama_alerta_horas: 0`, `entrega_hora_corte: "03:00"`, `vigencia_labs_dias: 99999`.
  Resultado: umbral y corte se revalidan al leer (12 h, 09:00); las columnas las limpia la app
  (`src/lib/dominio/censo/columnas.ts:67-70`); **`vigencia_labs_dias` sale 99999** de
  `app.config_censo` (los laboratorios no vencerían).
- Alcance: solo su propio servicio.
- Arreglo: quitar `banderas` del grant (ya hay función para cada ajuste) o validar cada clave al
  leer, como se hizo con umbral y corte.

**11. Zona horaria: la entrega mezcla la zona de la unidad con Mérida fija [L]**

- Evidencia: `0174_guardias_funciones.sql:23,96,106-109` (`dia_de_guardia`, `guardia_en`),
  `0156_programacion_tablero.sql:68`, `0166_fuera_de_la_unidad.sql:202,261` (estas dos ya se
  reescribieron en 0191). En el catálogo vivo quedan con el literal `app.dia_de_guardia`,
  `app.guardia_en`, `app.guardia_desde`, `app.programacion_servicio`, `app.fecha_bitacora`,
  `app.fecha_merida`. En cambio `app.limite_entrega` (0219) usa `app.zona_horaria_servicio`.
- Efecto: en una unidad con otra zona, el relevo se calcularía a las 07:00 de Mérida y el corte a
  las 09:00 locales. Hoy no se nota (todo es Mérida).
- `scripts/verificar-aislamiento.mjs:44-52` exime 0171–0175 por nombre y solo mira literales nuevos:
  una función nueva que llame a `app.fecha_merida` pasa la guarda.
- Arreglo: `dia_de_guardia(servicio, instante)` sobre `zona_horaria_servicio`, y que la guarda
  cuente también las llamadas a `fecha_merida`/`fecha_bitacora` en migraciones nuevas.

### Bajo

**12. La limpieza de las pruebas de concurrencia deja filas huérfanas [E].** Tras `bd:todo` quedan
856 filas en `esperas_de_cama` de servicios y estancias que ya no existen: `supabase/tests/concurrencia_censo.sh:38-52`
(y las demás) borran con `session_replication_role = replica` y su lista no incluye la tabla nueva
de 0193. Arreglo: agregar `esperas_de_cama` (y revisar `salidas_de_unidad`) a esas listas, o una
comprobación final de «cero huérfanas».

**13. `app.fn_guardia_activa` con un id que no es del servicio responde bien sin hacer nada [E].**
Jefe A con la guardia de B: `OK` y B intacta. Arreglo: `P0002` como las demás.

**14. Sin camino para volver al umbral «del tipo de hospital» [L].** Una vez ajustado a mano
(`0193:199-208`, rango 1–72) solo se quita eligiendo otro tipo (`0205_tipo_hospital.sql:101-106`);
deshacer el tipo no devuelve el ajuste (decisión abierta 4). Arreglo: opción «usar el del tipo».

**15. Restos de la entrega anterior [L].** `entregas_guardia.cierre_fuera_del_relevo` siempre falso
(`0187:47`, `0219:267`), `recibe_id` siempre nulo y los parámetros `p_entrega`/`p_recibe` solo
sirven para detectar cambio de relevo. Con una clave de idempotencia de otra unidad el mensaje
sería «Ya se entregó a las» sin hora (índice global, deuda ya listada en la guarda 18).

**16. Reglas duplicadas entre SQL y TypeScript sin prueba que las ate [L].** Columnas
(`app.columnas_censo_fabrica`, `0206` ↔ `COLUMNAS_ORDENABLES`), umbral por nivel
(`0205:66` ↔ `src/lib/dominio/tipo-hospital.ts:49`), valores de fábrica
(`app.censo_valores_de_fabrica` ↔ `src/lib/dominio/censo/config.ts:174-177`). Las pruebas de cada
lado existen; no encontré una que compare los dos.

**17. Textos y nombre viejos [L].** `worker/src/telegram-entrada.ts:9` («tu ficha del Gestor
Directivo», texto que vería el usuario), `README.md:1`, `public/sw.js:2`, `src/app/globals.css:3`,
`src/componentes/ui/index.ts:2`. `src/componentes/censo/salidas/EmbudoProgramar.tsx:143,222` dice
«(próximamente)» (es de Quirófano, ya anotado). `docs/especificacion/censo.md:81` sigue con «envío
a tercer nivel» y `:101` lista «Número» primero aunque «#» va apagada.

**18. `docs/ESTADO.md` desactualizado [L].** `:21` (229 pruebas, 16 baterías; hoy 58 baterías, y 799 pruebas según el reporte de integración), `:31`
y `:57` (staging en 0179), `:41` (última decisión: entrevista 4), `:49` («Vistas de tarjetas y
tablero del censo; censo impreso real» como siguiente, ya decidido y construido).

**19. Nombres de la demo [L].** `supabase/demo/sembrar.sql:290-303`: nombres inventados pero
verosímiles de la región; NSS con prefijo 99 y leyenda «DATOS DE PRUEBA». Sin datos reales a la
vista. La siembra en staging está bien cercada (huella del proyecto, solo `develop`, solo Actions).

**20. Rutas de PDF de demostración [L, sin verificar acceso].** `src/app/api/pdf/demo/*/route.ts`
generan PDF con datos ficticios y no piden sesión en la ruta; no comprobé si el proxy las cubre.

### Sin hallazgo (revisado)

- `/api/censo/impreso` (`src/app/api/censo/impreso/route.ts`): sin parámetros, servicio de la
  sesión, sin caché, deja registro de lectura [L].
- Acciones de columnas, tipo de hospital, espera, fuera y corte: validan la entrada, exigen jefe y
  no reciben servicio ni unidad del cliente [L].
- Clave de servicio: solo en `src/lib/servidor/privilegiado/cliente.ts` (y `scripts/instalar-cuenta.mjs`) [L].
- Tabla nueva `esperas_de_cama`: `unidad_id`/`servicio_id` obligatorios, llaves compuestas, RLS
  forzada, sin escritura directa [E].
- `"use cache"`, `delete` desde la app, PHEDS/IMSS: nada nuevo [L, verificadores E].
- Combinaciones que sí cuadran [E]: fuera con cama liberada → pasa a otro servicio → deshacer el
  pase (la salida se reabre); «Regresó» con su cama ya ocupada (lo dice y ofrece espera); fuera sin
  cama + grave; retirar por error y restituir con espera abierta; umbral inválido cae al del tipo.

---

## Decisiones del 28 nov al 1 dic

| Decisión | Estado | Evidencia |
|---|---|---|
| Sin cama: ubicación «URG» con texto libre | Construida [E] | `0193:33`, prueba 182 |
| Aviso de espera configurable, del tipo de hospital (12 h / 8 h) | Construida [E] | `0217`, prueba 217 |
| Se guarda cuándo se asigna cama | Construida, con el defecto 4 [E] | `0193:123` |
| Reloj de cadera desde la llegada a urgencias | Parcial (hallazgo 6) [E] | `0194:18` |
| Ocupación: dos números y desglose en piso, prestadas, urgencias | Parcial (hallazgo 9) | `tablero.ts:271-278` |
| Fuera con cama liberada no cuenta en la carga real | Construida [L] | `tablero.ts:278`, `0192:43` |
| Cama fuera del catálogo = prestada | Parcial: solo el tablero | `tablero.ts:271-276` |
| Sale de la unidad: guardar o liberar; liberar después | Construida [E] | `0191`, prueba 180 |
| Regresa sin cama → queda sin cama | Construida [E] | `0191` (`fn_regreso_a_unidad`) |
| Entrega de guardia a guardia; solo residentes | Construida [E] | `0219:213` |
| «Quien entrega elige a quien recibe» (entrevista 3) | Sustituida por la anterior | `recibe_id` nulo |
| Una sola entrega por relevo; corte 09:00 configurable | Construida [E] | `0219`, prueba 219 |
| La cierra quien recibe si faltó toda la guardia | Construida [E] | prueba 219 |
| Cambio de guardia «desde hoy» cierra la anterior | Construida [E] | `0220`, prueba 219 |
| Guardia reactivada al final | Según reporte, no verificado | `f1-entrega-guardia-activa.md` |
| Vistas Tarjetas y Tablero del censo se quitan | Construida [L] | `censo/page.tsx:14` |
| «#» apagada; el jefe define orden y prendidas; impreso igual | Construida [E] [L] | `0218`, `censo-impreso.ts:98` |
| Cada usuario oculta solo en su pantalla | Según reporte, no verificado | reporte de integración §3 |
| «Datos de prueba» solo ícono en teléfono | Según reporte, no verificado | reporte de integración §3 |
| Bloqueo a los 15 min; leer el estado no cuenta como uso | Construida [E] | `0216`, prueba 216 |
| Reloj de cadera en censo y tablero | Construida [L] | `tablero.ts:281` |
| «El más antiguo» enlaza a la ficha; liberar cama desde Hoy | Según reporte, no verificado | reporte de integración §5.3 |
| Hora real del egreso, hasta 72 h | Parcial: la base sí; el embudo ofrece 24 h | `0220`, hallazgo 7 |
| Marca «registrado después» | Parcial: solo en «Hecho» | `EmbudosSalida.tsx:384` |
| Tipo de hospital reasigna el umbral | Construida [E] | `0205:101-106` |
| «Envíos a tercer nivel» → «Traslados a otra unidad» | Construida en pantallas; la especificación no (17) | `0207`, `etiquetas.ts:186` |
| Lector de cartilla: tope de 60 s | Según reporte, no verificado | reporte de integración §5.6 |
| TSH vence a 30 días; vigencia configurable | Construida [E] | `0155`, prueba 155 |
| Programación condicionada en la misma tarjeta | Según reporte, no verificado | `0156` |
| La salida se cierra sola al pasar a otro servicio | Construida [E] | `0179`, escenario D3 |
| Residentes aparte, guardias, R1–R8, cierre 24:00, baja | Construida [E] | `0171–0177`, prueba 170 |
| Dispositivos, PIN del piso, bloqueo tras 5 intentos | Construida [E] | prueba 080 |
| «No aplica» con motivo; reingreso hereda pendientes | No verificado en esta auditoría | — |
| Metas por indicador según el tipo | No construida (bloque de Indicadores) | decisión abierta 5 |
| Varias unidades | No se construye aún (decidido) | guardas 17–20 en verde |

### «Requiere decisión» que sigue abierto

De `f1-integracion-cierre-piso.md` (lista única, 18 puntos): 1–2 hora de llegada y marca «aprox.»;
3–5 tipo de hospital (quién lo cambia con dos servicios, deshacer no devuelve el ajuste, metas);
6–8 columnas (casillas propias del jefe, textos ya guardados, toque en iPhone); 9–13 entrega (horas
de corte ofrecidas, ausencia que empieza el día del corte, «Guardia A entrega a Guardia A», sin
guardias configuradas, si «No se entregó» avisa o cuenta); 14–17 egreso (umbral de 1 min, lista de
egresos del día, antier desde pantalla, egresos previos sin marca); 18 corrida de la demo.

De otros reportes: censo impreso 1–8 (tinta del botón, orden de secciones, tiempo de
`censo_del_dia`, complicaciones y material, membrete y logos, leyenda, variantes, ⌘P); siembra demo
1–5; vigencia 4–5 (foto en el borrador, 2 min entre vencimiento y tarea); pruebas sin hora 2–3
(cirugía que cruza las 07:00, job de horas); residentes 1, 3 y 4 (ajustes a mano, turnos que cruzan
medianoche, hora del cierre por pase).

---

## Pruebas: huecos y riesgos

- **Sin prueba SQL ni e2e**: `update` directo a `estancias` (hallazgo 1); `fn_egresar` vieja (2);
  captura sin nombre declarado (3); egreso con hora real combinado con espera de cama o con salida
  de la unidad (4, 8; `215_egreso_hora_real.sql` no toca `esperas_de_cama` ni `salidas_de_unidad`);
  deshacer egreso pasado el plazo de 10 min de la espera (5); corregir la hora de una espera que no
  es la del ingreso (6).
- **Afirma menos de lo que dice**: en `219_entrega_unica_corte.sql` «pasó la hora de corte» se
  prueba reemplazando `app.limite_entrega` dentro de la transacción; el cálculo real se prueba
  aparte con fechas fijas, pero nunca los dos juntos.
- **Vecina**: todas las pruebas nuevas siembran dos unidades; no revisé una por una que cada
  función nueva tenga su aserción de «la vecina no ve ni toca» (el ataque de esta auditoría lo
  cubrió por fuera).
- **Intermitencia**: no corrí e2e. Riesgos conocidos siguen listados en `docs/ESTADO.md:62`; el
  hallazgo 12 ensucia la base entre corridas locales.

---

## Para cerrar Piso hace falta…

1. Cerrar la escritura directa en `estancias` y retirar `fn_egresar` (hallazgos 1 y 2).
2. Exigir persona declarada para capturar y confirmar que en staging no quedan sesiones de enlace de
   grupo (3).
3. Arreglar la espera de cama frente al egreso con hora real y al deshacer (4 y 5), y fijar cuál
   espera es la «llegada a urgencias» (6).
4. Decidir la lista «Egresos de hoy» y dónde se ve «registrado después» (7; decisión abierta 15), y
   si el embudo ofrece las 72 h.
5. Una sola definición de ocupación para SQL, encabezado, impreso y tablero (9).
6. Quitar `banderas` del grant del jefe o validar `vigencia_labs_dias` al leer (10).
7. Resolver las 18 decisiones abiertas de la integración (al menos 9–13 de entrega y 14–17 de egreso).
8. Agregar las pruebas que faltan de la sección anterior y limpiar las huérfanas (12).
9. Actualizar `docs/ESTADO.md` y los dos renglones de la especificación (17 y 18).
10. Correr `lint`, `tipos`, `pruebas`, `build` y e2e sobre el árbol final: esta auditoría no los corrió.
