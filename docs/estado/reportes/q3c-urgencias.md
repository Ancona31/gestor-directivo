# Q3C · Urgencias y paso de la consulta externa al censo (11 dic 2026)

Rama local `q3c-urgencias` (sin push), desde `origin/quirofano` (`f86b23d`: Q0–Q2C, Q2A, Q2B, Q1P, I3).
Alcance: plan técnico §0.5, §1.5 «cirugia_urgencias», §2.3 «fn_solicitar_urgencia», §5 (E3) y §7.4
(Q3C); `quirofano-dia.md` §2, §5 y §7; `origen/dia-de-quirofano.md` §3, §6 y §8; maqueta
`quirofano-dia-y-hojas.html` («Urgencia», `hojaQx`/`hojaLab`/`hojaBanco`). Stack propio de Supabase
`argus-q3c` (API 55710, base 55711), base simple `gestor_q3c`.

## Migraciones (0950–0951)

| Nº | Contenido |
|---|---|
| 0950 | `public.cirugia_urgencias`; guardia de la unidad; `fn_solicitar_urgencia`; lecturas `urgencia_formulario` y `urgencias_de_la_guardia`; paquete con token de cierre (`fn_paquete_urgencia`) |
| 0951 | E3: `cirugias_ligables`, `fn_ligar_cirugia` y disparador `ligada_a_estancia` en `public.cirugias` |

**`public.cirugia_urgencias`** (1:1 con su cirugía `origen = 'urgencia'`): `unidad_id`, `servicio_id`
(llave `(servicio_id, unidad_id) → servicios`), `cirugia_id` (`(…, servicio_id) → cirugias`, única),
`motivo` (`fractura_expuesta`, `sindrome_compartimental`, `infeccion`, `lesion_vascular`,
`luxacion_irreductible`, `otro`; los de la maqueta), `motivo_texto` (solo y siempre en `otro`, 3–120),
`edad` (la capturada o la del ingreso), `entrada_en`, `guardia date`, `solicitada_por`
(`(…, servicio_id) → personal`), `solicitada_en`, `folio_texto` (`UR-AAMMDD-NN`, día de la unidad en
que entró, consecutivo por servicio; `unique (servicio_id, folio_texto)`), `clave_idempotencia`
(`unique (servicio_id, …)`), `version`, sellos. RLS activa y forzada, lectura L-S (servicio de la sesión
y ámbito jefe/personal), sin escritura directa, auditada, disparador `fija` (no cambia de cirugía,
guardia ni folio). Vaciar: **vaciar** (`probar-vaciar.sh` en verde).

Lo clínico vive en `public.cirugias` (sin columnas nuevas): `origen 'urgencia'`, `estado 'programada'`
(sin programación: no ocupa sala), `estancia_id` si es del censo, `diagnostico_cie10/texto`,
`procedimiento_planeado_cie9/texto`, `cirujano_id`, `sangre_paquetes/tipo`, `requiere_material`,
`prioridad_solicitada = true`, `solicitada_en = entrada`. El material, en `solicitudes_material`
(`origen 'urgencia'`, `solicitado`).

## Firmas (todas `security definer`, `search_path` fijo; servicio y unidad de la sesión en la primera línea; ningún parámetro de unidad ni servicio)

| Firma | Quién | Qué |
|---|---|---|
| `app.fn_solicitar_urgencia(p_paciente jsonb, p_datos jsonb, p_clave uuid) → uuid` (id de la **cirugía**) | jefe, médico de base o residente activo del servicio con su nombre (`exigir_captura` + `urgencia_solicitante`); kiosko, colegiada, proveedor: 42501 | `p_paciente`: `{estancia_id}` (del censo del servicio; otro servicio o la vecina: P0002) o `{nombre, edad?, sexo? 'F'\|'M', nss?, agregado?}` (con NSS se busca o crea **dentro de la unidad**; sin NSS o sin agregado, `provisional`; si ya está internado en el servicio, se liga su estancia). `p_datos`: `{diagnostico_cie10, diagnostico_texto, procedimiento_cie9, procedimiento_texto, motivo, motivo_texto, cirujano_id (jefe o médico de base del servicio), sangre_paquetes 0–10, sangre_tipo, material {requiere, texto}, entrada_en? \| entrada_local?}` (hora de entrada: ahora por omisión; hasta 72 h atrás, nunca futura; `entrada_local` = hora de pared de la unidad). Errores 22023 en llano; P0001 «ya tiene una urgencia sin cerrar». Misma clave → misma cirugía. |
| `app.urgencia_formulario() → jsonb` | sesión del servicio | `{zona, ahora, guardia, guardia_texto, yo{id,nombre,tipo}, puede, cirujanos[{id,nombre,tipo}], censo[{estancia_id, paciente, cama, edad, sexo, nss, agregado, tipo_sangre, diagnostico_cie10, diagnostico_texto, diagnostico_descripcion, tratante_id, urgencia_abierta}]}` |
| `app.urgencias_de_la_guardia() → jsonb` | sesión del servicio | `{zona, guardia, guardia_texto, desde, hasta, urgencias[…], sin_cerrar[…]}`: las de la guardia en curso y, aparte, las de los 7 días anteriores aún `programada`. Cada una = `app.urgencia_json` (abajo). |
| `app.fn_paquete_urgencia(p_cirugia uuid) → jsonb` | igual que solicitar | `urgencia_json ∪ {token, hojas 3\|2, zona, servicio, impreso_por}`. Con la cirugía `programada` crea un **token nuevo** en `privado.tokens_recurso` (`cierre_cirugia`, `recurso_id` = cirugía, `servicio_id`, `unidad_id`, solo `sha256`); cerrada, `token` nulo. Anota `auditoria.lecturas` (`paquete_urgencia`, `exportar` y luego `reimprimir`). Vecina u otro servicio: P0002. |
| `app.cirugias_ligables(p_nss text, p_agregado text default null) → jsonb` | sesión del servicio (jefe/personal, también la computadora del piso) | E3. Cirugías del paciente (NSS + agregado dentro de la unidad; solo del servicio) `externa`/`urgencia`, sin estancia, `programada` con programación viva (o urgencia sin cerrar) o `realizada` hace ≤ 30 días: `[{cirugia_id, version, origen, estado, para 'operarse'\|'posoperado', paciente_id, diagnostico{cie10,texto}, procedimiento{cie9,texto}, cirujano{id,nombre}, programada{fecha,turno,orden,inicio,texto}, cerrada_en, entrada_quirofano, salida_quirofano}]`. NSS inválido o sin paciente: `[]`. |
| `app.fn_ligar_cirugia(p_estancia uuid, p_cirugia uuid, p_version integer default null) → jsonb` | quien captura (`exigir_captura`) | E3. Liga una cirugía ligable a la estancia vigente del mismo paciente en el servicio: `{cirugia_id, estancia_id, repetido, estado_paciente, programada}`. Otro paciente: 22023; ya no ligable: P0001; vecina: P0002. |

Internas sin grant: `app.guardia_de_la_unidad(p_unidad, p_instante) → date` (07:00 de la zona de la
unidad parten la guardia), `app.inicio_guardia_unidad(p_unidad, p_guardia)`, `app.guardia_en_llano(date)`
(«Guardia del miércoles 9 de diciembre»), `app.motivo_urgencia_en_llano(text, text)`,
`app.urgencia_solicitante(uuid)`, `app.urgencia_exigir_servicio()`, `app.urgencia_json(cirugia_urgencias)`,
`app.token_cierre_nuevo(p_cirugia, p_servicio, p_unidad) → text`, `app.cirugia_ligable_json(cirugias)`,
`app.cirugia_es_ligable(cirugias)`, disparadores `app.cirugia_urgencia_fija()` y
`app.cirugia_ligada_a_estancia()`. Todas en la lista blanca de la guarda 12.

**Disparador E3** (`after update of estancia_id on cirugias`, de nulo a una estancia, origen ≠ `piso`):
cirugía `programada` con programación viva → `app.preparar_cirugia_interna(cirugía, fecha)` (Q2A) y, si
el ingreso fue `consulta_externa`, la estancia queda `programado` aunque Piso la haya dejado sin
protocolo; cirugía `realizada` de `externa` en un ingreso `consulta_externa` que espera protocolo →
`en_evolucion` manual «Vigilancia posquirúrgica» (como el ingreso posquirúrgico de Piso); la Rx de
control nace sola (0139). Urgencia sin sala: nada que preparar. El ingreso posquirúrgico de Piso
(`fn_ingresar_paciente … p_cirugia_id`) no cambia (probado).

## Aplicación

- Dominio `src/lib/dominio/quirofano/urgencias.ts` (+ test): motivos, `guardiaDe` (espejo de la
  guardia SQL), `textoGuardia`, `horaEnZona`, `hojasDelPaquete`, formulario (`faltasUrgencia`,
  `cargaUrgencia`, `conPacienteDelCenso`), `urgenciaDeLaBase`.
- Datos `src/lib/datos/quirofano/urgencias.ts`; E3 para Piso `src/lib/datos/quirofano/paso-externa.ts`
  (`leerCirugiasLigables`, `ligarCirugia`, + test).
- Acción `src/lib/servidor/quirofano/urgencias.ts` (`solicitarUrgencia`); PDF
  `src/lib/servidor/quirofano/paquete-urgencia.ts` y `GET /api/quirofano/urgencias/[cirugia]/paquete`
  (`no-store`, `no-referrer`; el QR apunta a `<origen>/q/<token>`).
- Plantilla `src/lib/pdf/plantillas/quirofano/paquete-urgencia.tsx` (+ test con poppler): carta
  vertical, una hoja por página, estética del censo (cabecera con logos e identidad de 0390, barras
  `COLOR_CABECERA_CENSO`, rejilla gris, pie con línea verde, «DATOS DE PRUEBA»). (1) Solicitud con
  franja roja «Urgencia · motivo · entró HH:MM · Guardia…», QR de cierre y código de barras del folio;
  (2) laboratorios: BH y tiempos marcados + 4 renglones en blanco y anotaciones; (3) banco de sangre
  con antecedentes, «Incluye pruebas cruzadas» y tabla de cruce (paquetes + 1, mínimo 4). Sin sangre,
  2 hojas. Sin recuadro «Anotaciones en quirófano». Textos al tope recortados: nunca una hoja de más.
  No se modificó ningún archivo de impresos de Piso (solo se importan `CodigoQR`, `CodigoBarras`,
  `tipografia`, `renderizar`, `COLOR_CABECERA_CENSO`, `leerIdentidad`, `logosParaImprimir`).
- Pantallas: `/quirofano/urgencia` (lista de ajustes: Del censo | Nuevo; del censo se elige en un
  toque y llegan diagnóstico, tipo de sangre y tratante; nuevo con «Sin NSS por ahora» encendido;
  motivo en un toque; cirujano (de fábrica quien registra si opera); paquetes con stepper; material;
  «Entró: Ahora · Guardia…» con «Cambiar»; barra fija «Falta…»/Guardar). Al guardar, «Imprimir paquete
  de urgencia» de un toque (`HojaImprimirPDF`). En «Mi servicio», arriba, «Urgencias de la guardia · N»
  con «Solicitar urgencia» (también sin quirófano estrenado: no depende de salas), renglones de dos
  líneas con burbuja de detalle y «Paquete»; las de guardias anteriores sin cerrar, plegadas aparte.
- Navegación: `RUTA_URGENCIA` (`/quirofano/urgencia`), vuelve a «Mi servicio» (`padreDeRuta`). No es
  destino de la barra; «Más» y pantallas de Piso intactas.
- Toques (paciente del censo, e2e 390): buscar + 1 toque al paciente, CIE-9 (escribir + 1), motivo 1,
  Guardar 1, Imprimir 1.

## Costuras con Q3B (cierre) y Q3A (hojas), que se construyen en paralelo

1. **Cierre (Q3B).** La urgencia es una cirugía `origen 'urgencia'`, `estado 'programada'`, sin
   programación ni `programacion_actual_id`. `fn_cerrar_cirugia(p_cirugia, p_datos, p_via, p_clave)` debe
   aceptarla así (plan §2.3: «estado programada (o urgencia)») y `fn_suspender`, igual (sin liberar
   programación). Al cerrar: `update privado.tokens_recurso set consumido_en = now() where tipo =
   'cierre_cirugia' and recurso_id = <cirugía> and servicio_id = <servicio de la sesión> and consumido_en is
   null` (puede haber **varios** tokens: uno por impresión). `cirugia_de_token(p_hash)` debe exigir token
   vigente, del servicio y la unidad de la sesión, y cirugía sin cerrar. El QR abre
   `<origen>/q/<token>`. «Cerrar a mano»: Q3B agrega el botón al renglón de `UrgenciasDeLaGuardia.tsx`
   (`[data-urgencia]`) hacia `/quirofano/cierre/<cirugía>`. «Sin cierre registrado» en urgencias:
   entrada + 6 h (plan §8 duda 3), con `cirugia_urgencias.entrada_en`.
1b. **Sin cierre → pendiente prioritario a la guardia y aviso al jefe (decisión del jefe; lo construye
   Q3B).** Cada urgencia ya guarda su guardia en `cirugia_urgencias.guardia` (date, calculada al
   registrar con `app.guardia_de_la_unidad(unidad, entrada_en)`: 07:00 de la zona de la unidad; la de
   03:40 cuenta en la del día anterior; probado en 950 y con `bd-reloj` a 03:50, 07:05 y 00:10) y la hora
   en que entró (`entrada_en`). Su estado de cierre es el de la cirugía: `cirugias.estado = 'programada'`
   y `cerrada_en is null` = sin cerrar; `realizada` (con `cerrada_en`), `suspendida` o `cancelada` =
   cerrada. Q3B la mete al mismo mecanismo que las programadas con esta consulta, servicio por servicio:
   `select u.cirugia_id, u.guardia, u.entrada_en, c.estancia_id from public.cirugia_urgencias u join
   public.cirugias c on c.id = u.cirugia_id and c.servicio_id = u.servicio_id where u.servicio_id =
   <servicio> and c.estado = 'programada' and u.entrada_en + <tope, 6 h> < now()`. El pendiente va a la
   guardia `u.guardia` (no a la de la hora en que se detecta); si la urgencia es de un paciente del censo
   tiene `c.estancia_id`, si no, es del servicio sin estancia. La lista «Urgencias de la guardia» ya
   separa las de guardias anteriores sin cerrar (`sin_cerrar`).
2. **Impresos (Q3A).** El paquete no se guarda en `impresos_quirofano` (aún no existe en esta base): al
   integrar, `fn_paquete_urgencia` puede insertar `tipo 'paquete_urgencia'`. La ruta PDF es propia
   (`/api/quirofano/urgencias/<cirugía>/paquete`), no la `api/quirofano/pdf` del plan: se puede plegar
   ahí al integrar. Las urgencias no usan `cirugias.folio` (el consecutivo de Q3A): su código de barras es
   `folio_texto` (`UR-…`).
3. **Huella en vivo.** `cirugia_urgencias` no lleva el disparador `quirofano` (obligaría a rehacer
   `app.quirofano_version`, que Q3A/Q3B también tocan): la lista se pone al día al cargar. Al integrar,
   sumar la tabla a la huella si se quiere en vivo.

## Encargo E3 para la sesión de Piso (texto exacto)

**Qué:** en «Ingresar» › «De la consulta externa», preguntar **para qué se ingresa** (Ángel, 11-dic):
(1) **Posoperado** (entró programado de la consulta a quirófano y sube ya operado), (2) **Se interna para
operarse**, (3) **Otra razón** (impregnación antibiótica, un estudio…). En 1 y 2, al capturar NSS y
agregado, ofrecer ligar la cirugía que el paciente ya tiene en Quirófano, para no capturar dos veces.

**Cómo (sin tocar SQL de Piso):**
1. Con NSS (y agregado) válidos y respuesta 1 o 2: `leerCirugiasLigables(cliente, nss, agregado)`
   (`src/lib/datos/quirofano/paso-externa.ts` → `app.cirugias_ligables`). Mostrar solo las de `para`
   igual a la respuesta («operarse»: «Programada: 21 de diciembre, turno matutino, primera hora»;
   «posoperado»: la cirugía realizada). Una sola: preseleccionada (cero toques); varias: elegir.
2. Ingresar como hoy con `app.fn_ingresar_paciente` vía `consulta_externa` (caso 2: con protocolo; caso
   1: lo que Piso decida, p. ej. sin protocolo).
3. Con la estancia creada: `ligarCirugia(cliente, estancia_id, cirugia_id, version)` (→
   `app.fn_ligar_cirugia`). La base deja al paciente **«Programado»** con su día en `cirugia_preparacion`
   (caso 2) o **«En evolución · Vigilancia posquirúrgica»** con su Rx de control (caso 1). Mostrar
   `estadoPaciente` y `programada` en «Listo».
   - Alternativa para el caso 1: vía `posquirurgico` con `p_cirugia_id` (ya existe, 0440); el
     disparador no cambia lo que Piso deja.
4. Si ligar falla (P0001 «ya no se puede ligar»), el ingreso queda hecho y se avisa; nada se pierde.

**Cómo se avanza sin él:** la cirugía queda en Quirófano; el ingreso de Piso no la ve hasta ligarla.

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 194 archivos, 2 050 pruebas en verde (nuevas: `urgencias.test.ts` 14, `paquete-urgencia.test.tsx` 5, `paso-externa.test.ts` 2, navegación +1) |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (solo el aviso de huecos de siempre), frontera, secretos y aislamiento en verde |
| `npm run build` | compila; `/quirofano/urgencia` (PPR) y `/api/quirofano/urgencias/[cirugia]/paquete` nuevas |
| `BD_LOCAL=gestor_q3c npm run bd:todo` | 172 de 172 (incluye 950 nueva y 999) |
| `supabase db reset` (stack `argus-q3c`) + `npm run supabase:probar` | 172 de 172, con Realtime real |
| `npm run tipos:bd` / `tipos:bd:verificar` | `bd.ts` regenerado (solo adiciones); al día |
| `scripts/probar-vaciar.sh` | en verde (`cirugia_urgencias` → vaciar) |
| `scripts/bd-reloj.sh` 03:50, 07:05, 00:10 | 516 de 516 (172 × 3) |
| e2e nueva `e2e/quirofano-urgencias.spec.ts` | 3 de 3 (residente, paciente nuevo sin NSS, 3 hojas; médico en el teléfono, paciente del censo, 2 hojas, sin choques claro/oscuro; lista y formulario sin choques a 1440/1280/820/390/320, claro y oscuro) |
| e2e completa (`npx playwright test --trace off`) | La corrida llegó a 730 de ~770 antes de que la cortara mi `timeout 7000` (máquina compartida): **529 pasan**, 27 fallan: 22 piden WebKit (no está en el contenedor), `columnas-tipo-hospital:622` (falla igual desde Q2T/Q1F/I2/Q2B/I3) y 4 de Piso/Acceso (`acceso-sin-telegram:39`, `fuera-cama:153`, `impresion-fiable:514`, `ingreso-ronda2:190`). Segunda corrida con lo que no alcanzó a correr (10 archivos) más `salidas*` y esos 4 archivos: **95 pasan, 5 saltadas, 0 fallan**. Las 35 de Quirófano, en verde. |

Prueba SQL `950_quirofano_urgencias.sql` (dos unidades, Ciudad de México y Tijuana): forma y
privilegios; guardia pura (03:40 → día anterior, 06:59/07:00, Tijuana); residente registra paciente
provisional sin NSS entrado ayer 03:40 → guardia de antier, folio `-01`; `entrada_local` de pared;
paciente del censo liga su estancia; nuevo con NSS + agregado completo; idempotencia; una abierta por
paciente; 9 errores en llano; sin escritura directa; fila fija; lista de la guardia y «sin cerrar»;
formulario; paquete 3/2 hojas, token nuevo por impresión con solo el hash, servicio y unidad, bitácora
`exportar`→`reimprimir`, cerrada sin token, kiosko 42501; E3 casos 1 y 2 (Programado con fecha y
preparación; posoperado con Rx de control), ligables vacías tras ligar, otro paciente 22023, el
posquirúrgico de Piso intacto; la vecina no ve (tabla, lista, formulario), no imprime (P0002), no
solicita con la estancia de A (P0002), no usa al cirujano de A, crea otro paciente con el mismo NSS,
no ve ligables ni liga lo de A (P0002); A no ve la de B.

## Decisiones mías

1. `fn_solicitar_urgencia` devuelve el id de la **cirugía** (el que usan paquete, QR y cierre).
2. La urgencia nace `programada` (es la que se va a operar). Para un paciente del censo, esto cierra
   su «Programar cirugía» abierto por la regla de Piso (`programar_hecho`); si se suspende o cancela,
   `soltar_programado`/`recalcular_estado` (Q3B) lo hacen renacer. No se cambia el estado del paciente
   a «Programado» (es un registro).
3. Cirujano obligatorio (jefe o médico de base); de fábrica, quien registra si opera; al elegir a un
   paciente del censo, su tratante. Residente con paciente nuevo: un toque más (elegirlo).
4. Hora de entrada editable («Cambiar», hasta 72 h atrás) para registrar tarde y que cuente en la
   guardia correcta.
5. Paciente nuevo con NSS de alguien internado en el servicio: se liga a su estancia.
6. Folio `UR-AAMMDD-NN` con el día de la unidad en que **entró** (maqueta: la de 03:40 del 10 dice
   `UR-261210-01` y guardia del 9).
7. Token nuevo por impresión; los anteriores sirven hasta el cierre (una hoja perdida no deja sin QR).
8. Lista de «sin cerrar» de guardias anteriores: solo 7 días atrás.

## Dudas para el orquestador

1. Hallazgo ajeno: en escritorio, la ficha «Mi acceso» de la barra lateral corta con «…» el detalle del
   residente («Residente · R2 · Guardi…»); la regla de colisiones lo marca en cualquier pantalla a
   1440/1280. No es de Quirófano; la e2e de Q3C lo excluye por su texto. Encargo para Acceso/marco.
2. ¿La urgencia de un paciente del censo debe ponerlo «Programado» en Piso? Hoy no (decisión 2).
3. Contratos con Q3B y Q3A: ver «Costuras».

## Fuera (y por qué)

- Formulario de cierre, `/q/[token]` y «Cerrar a mano»: Q3B (costura documentada).
- Pantalla de ingreso de Piso: encargo E3.
- En vivo de la lista de urgencias: ver costura 3.
- Capturas en `docs/capturas/`: no se generaron (las e2e verifican colisiones en 5 anchos y dos temas).
