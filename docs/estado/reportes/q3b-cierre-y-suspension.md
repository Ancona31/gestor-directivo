# Q3B · Cierre, suspensión y cancelación (11 dic 2026)

Rama local `q3b-cierre-y-suspension` (sin push), desde `origin/quirofano` (`f86b23d`: Q0–Q2A, Q2B, Q1P
e I3). Alcance: `docs/propuestas/quirofano-plan-tecnico.md` §7.4 Q3B con §1.5, §2.3, §5 y §8;
`quirofano-dia.md` §3 y §4; `origen/dia-de-quirofano.md`; maqueta `quirofano-dia-y-hojas.html`.
Supabase propio `argus-q3b` (API 55610, base 55611), base simple `gestor_q3b`.

## Migraciones y tablas (0940–0942)

| Nº | Contenido |
|---|---|
| 0940 | Check de 0013 cambiado de raíz; `cirugias.cierre_tardio` y `cierre_clave`; causas oficiales; `cirugia_suspensiones`; `cirugia_material_usado` |
| 0941 | Cerrar, suspender/cancelar, reprogramar una suspendida, canje del QR, lectura del formulario, «Suspendidas», «Sin cierre registrado» |
| 0942 | `cola_piso`, `mis_solicitudes` y `quirofano_version` vueltas a crear con lo del cierre (cuerpo de 0903/0904 + lo marcado «0942») |

**El check de 0013** (`programacion_actual_id is null or estado = 'programada'`) se quitó y quedó
`cirugias_programacion_viva check (programacion_actual_id is null or estado in ('programada',
'realizada'))`: la realizada conserva su programación viva (historia); suspender y cancelar sueltan el
puntero (la programación se libera).

**`cirugia_suspensiones`**: `unidad_id`, `servicio_id`, `cirugia_id` → `(id, servicio_id)`,
`programacion_id` (nula en urgencia) y `reprogramada_en_id` → programaciones `(id, servicio_id)`,
`tipo` (`suspendida`|`cancelada`), `grupo` (nulo en cancelada), `causa` con
`check (causa = any (app.causas_de(tipo)))` y `check (grupo is not distinct from app.causa_grupo(causa))`,
`detalle`, `que_falta` (≤ 300), `registrada_por` → personal `(id, servicio_id)`, `registrada_en`,
`via` (`qr`|`mano`), `resuelta_en` (solo suspendida), `anulada_en/motivo`, `clave_idempotencia`.
Únicos: una abierta por `(servicio_id, cirugia_id)`, una por `(servicio_id, programacion_id)`, clave por
servicio. Inmutable salvo resolver o anular.

**`cirugia_material_usado`**: `cirugia_id`, `clave`, `descripcion`, `cantidad` (> 0, ≤ 999),
`de_solicitud`, `registrado_por`, `anulado_en`. Inmutable salvo anular.

Las dos: RLS activa y forzada, lectura L-S (servicio de la sesión, ámbito jefe/personal), ninguna
escritura directa, auditadas, `vaciar` en `vaciar-pacientes.sql`.

**Causas** (`app.causas_oficiales()`, inmutable; espejo `src/lib/dominio/quirofano/causas.ts`, la
prueba compara con la migración): 19 de suspensión en Material (4), Paciente (4), Valoración (3),
Recursos del hospital (7), Fuerza mayor (1); 5 de cancelación. Claves en `snake_case`
(`falta_insumos`, `negativa_paciente`…); `app.causa_con_grupo` da «Material · falta de insumos».

## Decisiones del jefe del 11-dic (sustituyen al plan §8) y cómo quedaron

**1. Sin cierre → pendiente prioritario de la guardia.** «El cierre debe agregarse como pendiente
prioritario a la guardia donde se realizaron estas cirugías, incluidas las de urgencias; debe haber
aviso al jefe.» Con el mecanismo de Piso tal como existe (sin tocar sus pantallas ni funciones):
- `app.quirofano_pendiente_sin_cierre(p_cirugia uuid) → uuid` (interna): pasado el tope (fin
  programado + 6 h; urgencia: solicitud + 6 h), si la cirugía sigue abierta y tiene estancia viva,
  crea el pendiente `otro` de REGLA `cierre_<cirugía>` (uno por cirugía, como la Rx de 0139) con
  «Cerrar la cirugía del 9 de diciembre (sin cierre registrado)» y `datos {cirugia_id, guardia_dia,
  guardia_id}` (guardia de 07:00 a 07:00 en la zona de la unidad: la de madrugada cuenta en la que
  empezó el día anterior), y lo marca **prioritario** (`pendiente_prioridades`, 0380, a nombre del jefe
  titular activo). **Es la función que Q3C (urgencias) o el integrador llama** para una cirugía.
- `app.quirofano_pendientes_sin_cierre_todos()` + `pg_cron` `quirofano_sin_cierre` cada 15 min,
  servicio por servicio (un error no detiene a los demás); idempotente.
- Se cumple solo: `fn_cerrar_cirugia` y `fn_suspender` lo resuelven (`hecho`, «Cirugía cerrada en
  Quirófano» o la causa), y con él se apaga el prioritario.
- Aviso al jefe: la lista «Sin cierre registrado» de «Mi servicio» (`app.sin_cierre_registrado`).
- Límite: sin estancia (consulta externa no internada) no puede haber pendiente de Piso (la tabla exige
  estancia): solo la lista del jefe. Encargo a Piso abajo.

**2. Internado que no se operó.** «Regresa a la cola, pero solo a listo si el motivo no fue inherente
al paciente.» `app.causa_inherente(text)` (espejo `CAUSAS_INHERENTES` en `causas.ts`). Tras
`soltar_programado`, si la causa es inherente, `app.quirofano_detener_por_causa` pone una detención
`otro` de «Programar» con su pendiente («Cirugía suspendida: patología agregada. Revisar y completar
antes de reprogramar»), el mecanismo de `fn_detener_programar` (0451): el paciente queda en
«Detenidos», no listo, hasta que se cierra ese pendiente. Suspendida inherente: en «Suspendidas» sin
poder arrastrarse («Todavía no está listo…»); al completarse, se reprograma sin recapturar.
Cancelada inherente de Piso: vuelve a la cola de Piso como «Detenido».

**Clasificación propuesta (que el jefe la confirme):**

| Grupo | Causa | ¿Inherente al paciente? |
|---|---|---|
| Material | Falta de material de osteosíntesis y endoprótesis · de insumos · de instrumental · de hemocomponentes | No (vuelve listo) |
| Paciente | No se presentó el paciente · Patología agregada · Preparación inadecuada · Sin vigencia de derechos | **Sí** |
| Valoración | Por indicación médica · Protocolo administrativo incompleto | **Sí** |
| Valoración | Mal programado | No (error de la programación) |
| Recursos del hospital | Cobertura de personal · camas · equipamiento · servicios integrales · tiempo quirúrgico · quirófano no funcional · remodelación | No |
| Fuerza mayor | Por urgencia | No |
| Cancelación | Ya se operó · Defunción · Sin vigencia o cambio de adscripción · Negativa del paciente · Cambio en la indicación terapéutica | **Sí** (todas) |

Dudosas: «Sin vigencia de derechos» y «No se presentó» (no requieren valoraciones ni labs, pero son
del paciente) y «Hemocomponentes» (banco de sangre, no el paciente).

**3. Una sola hoja quirúrgica (la de Quirófano con QR).** Nada que hacer en Q3B; la de Piso se retira
por encargo (no se tocó).

## Firmas

Todas `security definer`, `search_path` fijo; el servicio sale de la sesión en la primera línea; un id
de otro servicio o de la vecina es P0002. Errores en llano con `hint` (`herida`, `material`, `horas`,
`planeada`, `complicaciones`, `sangrado`, `mayor`, `estado`, `futura`, `causa`, `tipo`, `usado`,
`vencido`).

| Firma | Quién | Hace |
|---|---|---|
| `app.fn_cerrar_cirugia(p_cirugia uuid, p_datos jsonb, p_via text default 'mano', p_clave uuid default null) → jsonb` | jefe, suplente, base, **residente** (`exigir_captura`) | Programada cuyo día llegó (o urgencia `en_cola`/`programada`). `p_datos`: `{fue_la_planeada, procedimiento_cie9?, procedimiento_texto?, complicaciones, complicaciones_texto?, sangrado_ml, entrada, salida, cirujano_id?, mayor, herida, material:[{clave?, descripcion, cantidad, de_solicitud}]}`. Herida obligatoria; horas reales (salida > entrada, ≤ 16 h, no en el futuro); con material pedido, al menos un renglón. Deja `realizada`, consume los tokens, `cierre_tardio` si pasó el tope. Rx: el disparador de 0139. Hb: pendiente `hb_posquirurgica` de regla `hbc_<cirugía>` solo con > 100 ml (y estancia viva). Avisa al tablero. Devuelve `{cirugia_id, estado, repetido, tardio, rx_control, hb_control, material, cerrada_en}` |
| `app.fn_suspender(p_cirugia uuid, p_tipo text, p_causa text, p_detalle text default null, p_que_falta text default null, p_via text default 'mano', p_clave uuid default null) → jsonb` | igual | Causa de la lista de su tipo. Libera la programación (`suspendida`/`cancelada`, renglón en `programacion_cambios` con la causa), cirugía `suspendida` (+1 `veces_suspendida`) o `cancelada`, material confirmado → solicitado (suspendida) o anulado (cancelada), consume tokens, `app.soltar_programado` (Piso). `{suspension_id, cirugia_id, tipo, causa, causa_texto, repetido, estado_paciente}` |
| `app.fn_reprogramar(p_cirugia uuid, p_sala uuid, p_inicio timestamptz, p_duracion_min integer, p_sin_protocolo boolean default false, p_clave uuid default null) → jsonb` | jefe y suplente | La misma cirugía vuelve a la cola y se programa con `app.fn_programar` (todas sus reglas); la suspensión queda resuelta y apunta a la programación nueva. Lo de `fn_programar` + `reprogramada: true` |
| `app.cirugia_de_token(p_hash bytea) → uuid` | sesión de captura del mismo servicio | Token `cierre_cirugia` del servicio y la unidad de la sesión: la cirugía. Ajeno o inexistente: P0002 («no es de tu servicio o ya no sirve», sin decir de quién). Consumido: P0001 `usado`. Vencido: P0001 `vencido` |
| `app.cierre_de_cirugia(p_cirugia uuid) → jsonb` | jefe, suplente, base, residente | Lo del formulario: paciente, sala, horas programadas, cirujanos, `mayor` precargada (`app.cirugia_hb_control`), material pedido, `cerrable`, `suspendible`, `sin_cierre`, `tope`, `ahora`, y `cierre` o `suspension` si ya está registrada |
| `app.cola_suspendidas() → jsonb` | igual | Suspendidas por reprogramar con `suspension{fecha, lugar, causa_texto, que_falta, reprogramable, motivo}` (las de Piso, reprogramables solo si su protocolo sigue listo) |
| `app.sin_cierre_registrado() → jsonb` | igual (la pantalla la muestra al jefe) | Programadas con fin + horas < ahora (urgencia: solicitud + horas), sin cierre |
| Puras: `app.causas_oficiales()`, `app.causas_de(text)`, `app.causa_grupo(text)`, `app.causa_texto(text)`, `app.causa_con_grupo(text)` | authenticated, service_role (los checks las usan) | — |
| `app.causa_inherente(text)` (pura) | authenticated, service_role | La marca de arriba |
| Internas sin grant: `app.quirofano_pendiente_sin_cierre(uuid)`, `app.quirofano_pendientes_sin_cierre_todos()`, `app.quirofano_cumplir_pendiente_cierre(cirugias, uuid, text)`, `app.quirofano_detener_por_causa(uuid, uuid, text, text, uuid)`, `app.quirofano_sin_cierre_horas(uuid)`, `app.programacion_viva_de(cirugias)`, `app.cirugia_tope_cierre(cirugias)`, `app.cirugia_abierta(cirugias)`, `app.cirugia_para_cerrar(uuid, uuid)`, `app.consumir_tokens_cierre(uuid, uuid)`, **`app.token_cierre_para_pruebas(uuid) → text`** | — | La última SOLO para pruebas (SQL y e2e, como superusuario): emite un token como lo hará Q3A |

**Contrato del token para Q3A** (`src/lib/servidor/quirofano/qr.ts`): texto `[A-Za-z0-9_-]{16,128}`;
en `privado.tokens_recurso` solo `token_hash = sha256(texto en UTF-8)`, `tipo 'cierre_cirugia'`,
`recurso_id` = la cirugía, `servicio_id` y `unidad_id` de la cirugía (check de 0850), `expira_en`
opcional. El QR imprime `/q/<token>`. Cerrar, suspender o cancelar consume TODOS los tokens vivos de
la cirugía (el QR deja de servir; «por confirmar» en la spec).

## Aplicación

- `/q/[token]` (route, pública): canjea con la sesión del teléfono; con sesión de captura del
  servicio → `303` a `/quirofano/cierre/<id>?via=qr`; si no, a `/q/entrar?r=identificarse|usado|no_sirve#t=<token>`
  (el token en el fragmento: no llega a registros ni al Referer). `Location` relativa, `no-store`,
  `no-referrer`, `noindex`.
- `/q/entrar`: nombre + PIN con el contrato de Acceso sin tocarlo (`BuscarNombre`, `CasillasPin`,
  `buscarNombres`, `entrarConNombre`) y vuelve a `/q/<token>`; «Este QR ya se usó» / «no es de tu
  servicio» (con «Entrar con mi nombre»).
- `/quirofano/cierre/[cirugia]`: el formulario (QR y «Cerrar a mano»), en el orden de la spec;
  ya registrada, se ve cómo terminó. Pantalla completa en el teléfono; «‹ Mi servicio».
- «Mi servicio»: «Cerrar a mano» en el detalle de una cirugía de hoy o anterior (todo el servicio);
  pestaña «Suspendidas» con datos reales (arrastrar = reprogramar sin recapturar); lista «Sin cierre
  registrado» (un renglón que se despliega) solo para el jefe y su suplente. «Desprogramar» ya no se
  ofrece para hoy (la base ya lo rechazaba: hoy se suspende).
- «Mis solicitudes» (Q2B): «Suspendida: Material · falta de insumos. Falta: …» y «Cancelada: …».

## Verificación

Sobre el commit `702fcbf9` (código final; después solo este reporte). El contenedor se reinició a
media verificación: todo se volvió a correr tras levantar Docker y el stack.

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 194 archivos, **2 043 pruebas** en verde (nuevas: `causas`, `cierre`, `qr`, suspendidas en `adaptador`, cierre en `bloques`) |
| `BASE_REF=origin/develop npm run verificar` | migraciones (solo el aviso de huecos de siempre), frontera, secretos y aislamiento en verde |
| `npm run build` | compila (`/quirofano/cierre/[cirugia]`, `/q/[token]`, `/q/entrar`) |
| `BD_LOCAL=gestor_q3b npm run bd:todo` | **172 de 172** (incluye 940 nueva y 999) |
| `scripts/bd-reloj.sh` 07:05, 00:10 y 2026-12-31 23:50 | 519 en verde, las tres horas (una corrida previa falló a las 00:10 por una aserción de la vecina que dependía de la hora; corregida) |
| `scripts/probar-vaciar.sh` · `scripts/probar-demo.sh` | en verde (las dos tablas nuevas `vaciar`) |
| Supabase propio `argus-q3b` (`db reset`) + `npm run supabase:probar` | **172 de 172** con Realtime real; `pg_cron` `quirofano_sin_cierre` programado |
| `npm run tipos:bd:verificar` | `bd.ts` al día |
| e2e `quirofano-cierre.spec.ts` | **3 de 3**: residente por QR en **7 toques** (herida obligatoria, Rx y Hb nacen, QR ya no sirve); teléfono sin registrar con nombre y PIN; jefe: sin cierre → pendiente prioritario y su «Cerrar», «Cerrar a mano» → suspendida en 5 toques (vuelve listo), «Suspendidas» → reprogramar arrastrando, cancelada por negativa → detenido en Piso y no vuelve. Cero colisiones a 1440/1280/820/390/320, claro y oscuro |
| e2e COMPLETA (`npx playwright test --trace off`) | **570 pasan**, 177 saltadas, 41 fallan: 22 piden WebKit (no está en el contenedor); las 19 restantes se repitieron solas: **18 pasan**; `columnas-tipo-hospital:622` falla igual en `origin/quirofano` (documentado por I3) |

No corrido: la e2e con WebKit. Capturas ajenas que regeneró la e2e: devueltas a como están en la rama.

## Decisiones mías

1. **Nombre y PIN antes del formulario, no al guardar.** Mostrar el formulario sin sesión obligaba a
   servir datos del paciente con la clave de servicio a quien tenga el papel; así el formulario solo
   se ve con sesión. En el teléfono registrado no se pide nada (7 toques).
2. El residente del acceso nuevo sin foto pasa antes por «Tu foto» (regla de Acceso, no se tocó); la
   e2e del teléfono sin registrar usa un médico de base.
3. Tope de «sin cierre»: `configuracion_servicio.quirofano.sin_cierre_horas` (1–48, **6 de fábrica**,
   sin pantalla); el umbral viejo `cirugia_sin_cierre_h` (24 h, 0002) no se usa.
4. Cerrar exige que su día haya llegado; suspender o cancelar, cuando sea.
5. Con material pedido hay que palomear al menos un renglón (como la maqueta). Hasta la etapa 5 el
   «material pedido» es un renglón con el nombre de la solicitud.
6. La suspendida de Piso sale de la cola de Piso y está en «Suspendidas» (se reprograma la misma
   cirugía); si su protocolo ya no está listo, se ve con el motivo y no se arrastra.
7. Cancelada: la solicitud de material se anula; el hospitalizado vuelve a la cola de Piso según la
   causa (decisión 2 del jefe).
10. El prioritario de «sin cierre» queda a nombre del jefe titular activo (la tabla de 0380 exige quién
    lo marcó); sin jefe titular, el pendiente nace sin prioridad.
11. La detención por causa del paciente usa el texto de la causa; nace solo si había «Programar»
    abierto (si no, el paciente ya no estaba listo).
8. El contador de toques de la maqueta no va en producción (lo cuenta la e2e).
9. `e2e/apoyo/colisiones.ts` acepta un selector opcional (mira solo un bloque: el marco de la app
   recorta a propósito el nombre de la persona en la barra lateral y las tarjetas del tablero).

## Pendiente de confirmar con Ángel

- La clasificación «inherente al paciente» de las 24 causas (tabla de arriba).
- El tope: el pendiente nace 6 h después del fin programado (sin botón de «entró»).
- El QR deja de servir al cerrarse (la spec lo marca «por confirmar»).

## Costura con Q3C (urgencias, `origin/q3c-urgencias`; no se fusionó)

Compatible con lo que pide su reporte: `fn_cerrar_cirugia` y `fn_suspender` aceptan una urgencia
`programada` sin programación (`app.cirugia_abierta`: `programada`, o urgencia `en_cola`; sin
programación no hay día que esperar ni programación que liberar); cerrar, suspender o cancelar
consumen TODOS los tokens vivos de la cirugía (uno por impresión); `cirugia_de_token` exige token
vigente del servicio Y la unidad de la sesión y, ya usado, dice «Este QR ya se usó». La tarea de «sin
cierre» ya recorre las urgencias del servicio (`estado programada` con estancia). Al integrar: (a) el
tope y la guardia de la urgencia hoy salen de `cirugias.solicitada_en`; con `cirugia_urgencias` en la
base, cambiar en `app.cirugia_tope_cierre` y en `app.quirofano_pendiente_sin_cierre` a
`cirugia_urgencias.entrada_en` y `cirugia_urgencias.guardia` (Q3C ya los guarda); (b) el botón «Cerrar a
mano» del renglón `[data-urgencia]` de `UrgenciasDeLaGuardia.tsx` lleva a `RUTA_CIERRE/<cirugía>`;
(c) la urgencia sin estancia no puede tener pendiente de Piso: queda en la lista del jefe.

## Dudas para el orquestador

1. Q3A y Q3B vuelven a crear `app.quirofano_version` (y yo `cola_piso`, `mis_solicitudes`): al
   integrar, juntar las dos versiones.
2. Q3C (urgencias): `fn_cerrar_cirugia` y `fn_suspender` aceptan `origen = 'urgencia'` en `en_cola`
   o `programada`; el tope de «sin cierre» corre desde `solicitada_en`. Si Q3C usa otro estado, ajustar
   `app.cirugia_abierta`.
3. ¿Qué pasa si el material pedido no se usó en absoluto? Hoy hay que palomear al menos uno.

## Fuera (y por qué)

- **Foto de la hoja de consumo** (`archivos`, `hoja_consumo`): no se construyó; necesita reservar y
  subir el archivo al cerrar (patrón de Q2B). Queda como siguiente paso.
- Consulta externa no internada sin cierre: sin pendiente de Piso (no hay estancia); solo la lista.
- Capturas en `docs/`: no se generaron (`CAPTURAS_DIR` opcional en la e2e).

## Encargos para Piso
0. **Pendiente «Cerrar la cirugía» (sin cierre)**: es un `otro` de regla `cierre_<cirugía>`, prioritario
   del jefe; su guardia está en `datos.guardia_dia` / `datos.guardia_id`. Piso debe (a) dirigirlo a
   esa guardia (hoy el prioritario sin tomar avisa a la guardia ACTIVA, 0380) y (b) en lugar de
   «Hecho» o «No aplica», llevar a `/quirofano/cierre/<datos.cirugia_id>` (se cumple solo al cerrar;
   si alguien lo cancela con «No aplica», la tarea no lo vuelve a crear). Las urgencias (Q3C) llaman
   `app.quirofano_pendiente_sin_cierre(cirugía)`.
0b. **Detenido por causa del paciente**: la detención `otro` de «Programar» nace sola con el texto de
   la causa; Piso la muestra como cualquier «Algo lo detiene» y se quita al cerrar su pendiente. Si Piso
   quiere distinguirla, el pendiente trae `datos.causa`.
0c. **Hoja quirúrgica**: retirar la de Piso (`src/lib/dominio/formatos.ts`, «Hoja quirúrgica»); la
   única es la de Quirófano con QR (decisión 3 del jefe).

1. **Lo que se cerró en la ficha y el censo**: procedimiento realizado, sangrado, tipo de herida,
   complicaciones y «captura tardía» (`cirugias`, columnas de 0850 y 0940; o `app.cierre_de_cirugia`).
2. **Entrega de guardia**: el pendiente prioritario de arriba ya existe en Piso; que la entrega lo
   pregunte (decisión del 30-nov) con el enlace `/quirofano/cierre/<cirugía>`.
3. **Hb de control nacida en el cierre**: pendiente `hb_posquirurgica` de regla `hbc_<cirugía>` con
   `datos {cirugia_id, sangrado_ml}`; si Piso quiere decir «por sangrado de N ml», lo tiene ahí.
4. **Suspendida o cancelada**: el paciente sale de «Programado» (`app.soltar_programado`); la causa
   está en `cirugia_suspensiones` (o `app.causa_con_grupo`) para mostrarla en la ficha si se quiere.
