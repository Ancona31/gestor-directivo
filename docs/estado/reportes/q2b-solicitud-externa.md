# Q2B · Solicitud de consulta externa (11 dic 2026)

Rama local `q2b-solicitud-externa` (sin push), desde `origin/quirofano` (`402c56c`: Q0, Q1, Q1F, Q2C,
Q2T, Q0B, I2). Alcance: plan técnico §7.3 (Q2B) con lo suyo de §1.4, §2.2, §2.3 y §4;
`quirofano-servicio.md` §3–§4; `origen/programacion-del-servicio.md` §4–§8; maqueta
`quirofano-servicio.html` («Solicitud de consulta externa», «Mis solicitudes», «Vigencias»).
Stack propio `argus-q2b` (API 55210, base 55211), base simple `gestor_q2b`.

## Migración 0890 · `public.solicitudes_externa`

`id`, `unidad_id`, `servicio_id` (llave `(servicio_id, unidad_id) → servicios`), `cirugia_id`
(`(cirugia_id, servicio_id) → cirugias`, única), `edad` (0–120, la capturada), `labs_fecha`,
`vpo_fecha`, `vpa_fecha` (obligatorias), `declarado_por` (`(…, servicio_id) → personal`),
`declarado_en`, `enviada_el` (día de la unidad: desde ahí corre la espera), `clave_idempotencia`
(`unique (servicio_id, clave_idempotencia)`), `version`, `creado_en`, `actualizado_en`.
RLS forzada, lectura L-S (`servicio_id = app.servicio_id()` y ámbito jefe/personal), sin escritura
directa, auditada, disparador `fija` (servicio, cirugía, declarante, fechas de envío y clave no
cambian). Vaciar: **vaciar**. Prioridad y ruta NO se duplican (`cirugias.prioridad_solicitada`,
`cirugias.modalidad`); la incapacidad va en `public.incapacidades` con su `cirugia_id`; el material,
en `public.solicitudes_material` (Q0: `origen 'externa'`, `nombre` = el texto, `solicitado`).

## Firmas (todas `security definer`, servicio y unidad de la sesión en la primera línea)

| Firma | Quién | Qué |
|---|---|---|
| `app.fn_solicitar_externa(p_paciente jsonb, p_cirugia jsonb, p_protocolo jsonb, p_incapacidad jsonb, p_material jsonb, p_clave uuid) → uuid` (id de la solicitud) | médico de base o jefe activo del servicio (`app.externa_solicitante`); residente, colegiada, proveedor, kiosko: 42501 | `p_paciente {nss, agregado, nombre, edad}` · `p_cirugia {diagnostico_cie10, diagnostico_texto, procedimiento_cie9, procedimiento_texto, procedimiento_id?, prioritaria bool, ruta 'ambulatoria'\|'con_ingreso', sangre_paquetes?, sangre_tipo?}` · `p_protocolo {laboratorios\|vpo\|vpa: {ok, fecha}}` · `p_incapacidad {tiene, tipo 'riesgo_trabajo'\|'enfermedad_general', inicio}` · `p_material {requiere, texto}`. Errores 22023 en llano; el protocolo junta todo lo que falta o venció en un mensaje con `hint = 'protocolo'` («Todavía no se puede enviar. Laboratorios: falta la palomita. Valoración preanestésica: venció el 8 de noviembre de 2026; hace falta una nueva.»). Paciente por NSS + agregado **dentro de la unidad** (si no existe, se crea). P0001 si está internado en el servicio o ya está en la cola externa. La misma clave devuelve la misma solicitud. No aparta fecha. |
| `app.cola_externa() → table (id uuid [la cirugía], solicitud_id, version, paciente_id, paciente, edad, nss, agregado, diagnostico, diagnostico_cie10, procedimiento, procedimiento_cie9, procedimiento_id, mandada_por_id, mandada_por, enviada_el date, enviada_en, prioritaria, ruta, incapacidad_tipo 'RT'\|'EG'\|null, incapacidad_inicio, dias_incapacidad, prolongada, laboratorios_fecha, vpo_fecha, vpa_fecha, vence_punto, vence_el, vence_en_dias, vigencia 'vigente'\|'por_vencer'\|'vencida', archivos, requiere_material, material_nombre, material_estado, sangre_paquetes, sangre_tipo, espera_dias_habiles, espera_semaforo 'verde'\|'naranja'\|'rojo', orden_sugerido)` | ámbito jefe o personal del servicio (base y residentes ven el tablero); kiosko/proveedor 42501 | Cirugías `externa` en `en_cola` (el contador corre mientras no tenga fecha), ya en orden sugerido. **Para Q2A**: `pacienteDeColaExterna(fila)` (`src/lib/dominio/quirofano/solicitud-externa.ts`) la vuelve `PacienteCola` de Q2T; lectura `leerColaExterna(cliente)` en `src/lib/datos/quirofano/solicitud-externa.ts`. |
| `app.mis_solicitudes() → table (solicitud_id, cirugia_id, paciente, edad, nss, agregado, diagnostico, procedimiento, estado estado_cirugia, enviada_el, espera_dias_habiles, incapacidad_tipo, incapacidad_inicio, prolongada, prioritaria, ruta, programada jsonb {fecha, turno, inicio, estado}, archivos)` | quien mira (las que declaró él) | `programada` se lee de `public.programaciones_quirofano` **si existe** (SQL dinámico con `cirugia_id`, `servicio_id`, `liberada_en`, `fecha`, `turno`, `inicio`, `estado` del plan §1.4): Q2A no tiene que tocarla si respeta esos nombres. |
| `app.vigencias_externa() → jsonb {vpo, vpa, laboratorios, espera, prolongada, puede_editar, hoy, zona, version}` | jefe/personal | De fábrica 6/3/3 meses y 20 días hábiles; fuera de rango vale lo de fábrica. |
| `app.fn_configurar_vigencias_externa(p_vpo, p_vpa, p_laboratorios, p_espera integer, p_version integer default null) → jsonb` | `es_jefe()` (titular y suplente) | Meses 1–12, espera 5–60; guarda en `configuracion_servicio.quirofano` (`vigencia_vpo_meses`, `vigencia_vpa_meses`, `vigencia_labs_meses`, `espera_semaforo_dias_habiles`, plan §4.3). `app.quirofano_valido` (0254) también valida esas llaves. Piso (30 días) no cambia. |
| `app.fn_reservar_archivo_externa(p_solicitud uuid, p_punto text, p_mime text, p_bytes bigint) → jsonb {archivo_id, bucket, ruta, mime, bytes}` | quien la mandó o la jefatura | PDF (`documento`, bucket privado `evidencia`, ruta por servicio que fija la base con `app.insertar_archivo`), ≤ 10 MB, 3 por punto, 30 MB por solicitud. Sube directo con URL firmada; confirma `app.fn_confirmar_archivo` (SHA-256 en el servidor); abre `app.fn_abrir_archivo` (queda en `auditoria.lecturas`); anula el jefe con `app.fn_anular_archivo`. |
| `app.archivos_de_solicitud_externa(p_solicitud uuid) → table (archivo_id, punto, mime, bytes, subido_en, anulado)` | invoker (RLS de archivos) | Confirmados. |
| Internas sin grant: `app.config_externa(uuid)`, `app.externa_solicitante(uuid)`, `app.vence_protocolo(date, int)`, `app.estado_vigencia(date, date)`, `app.dias_de_incapacidad(date, date)`, `app.semaforo_espera(int, int)`, `app.fecha_en_llano(date)`, `app.entero_en_rango(…)`, disparador `app.solicitud_externa_fija()`. | | |

**SQL = TS.** `supabase/tests/lib/externa-casos.txt` (6 171 casos: vencimiento con fines de mes,
estado de vigencia en los bordes, días de incapacidad y prolongada con umbrales 90/100/120, semáforo)
lo reproducen `externa-cruzada.test.ts` (vigencias.ts, incapacidad.ts, dias-habiles.ts de Q2T) y
`supabase/tests/externa_cruzada.sh` (la base). Espera: `app.dias_habiles_entre_unidad` de Q1F.

## App

- Dominio `src/lib/dominio/quirofano/solicitud-externa.ts`: `formularioVacio`, `faltasSolicitud`
  (mismos textos que la maqueta y la base), `cargaSolicitud`, `pacienteDeColaExterna`,
  `MENSAJE_ARCHIVOS`, topes.
- Datos `src/lib/datos/quirofano/solicitud-externa.ts`; acciones
  `src/lib/servidor/quirofano/solicitud-externa.ts` (enviar, preparar/confirmar/abrir archivo,
  buscadores CIE-10/CIE-9 con `BuscadorCie`, guardar vigencias).
- Pantallas `/quirofano/solicitar`, `/quirofano/mis-solicitudes`, `/quirofano/vigencias`
  (componentes en `src/app/(personal)/quirofano/_externa/`). La captura se vuelve PDF en el teléfono
  (`comprimirFoto` + `pdfDeJpegs`, como Piso). La edad se propone con el agregado.
- Navegación: tres destinos en el bloque Quirófano (no para residentes) y, en «Más» del médico de
  base, «Solicitar cirugía» y «Mis solicitudes» (`solicitudesEnMas`).
- Capturas: `docs/capturas/q2b-solicitud-externa/` (28, 390 y 1280, claro y oscuro;
  `CAPTURAS_Q2B=1 npx playwright test e2e/capturas-q2b-solicitud-externa.spec.ts`).

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 188 archivos, 2 000 pruebas en verde |
| `BASE_REF=origin/develop npm run verificar` | migraciones, frontera, secretos y aislamiento en verde |
| `npm run build` | compila |
| `BD_LOCAL=gestor_q2b npm run bd:todo` | 168 de 168 (incluye 890, `externa_cruzada.sh`, 999) |
| `supabase db reset` (stack propio) + `npm run supabase:probar` | 168 de 168, con Realtime real (sobre base recién reiniciada) |
| `npm run tipos:bd` | `bd.ts` regenerado (solo adiciones de 0890) |
| `scripts/probar-vaciar.sh` | en verde |
| e2e nueva `e2e/quirofano-solicitud-externa.spec.ts` | 5/5 (1280 y 390) |
| e2e completa (`npm run e2e -- --trace off`, stack propio) | **567 pasan**, 176 saltadas, 30 fallan: 22 piden WebKit (no instalado en el contenedor) más `columnas-tipo-hospital:622` (igual que en Q2T, Q1F e I2); las otras 7 (`acceso-proveedores-jefatura:57`, `acceso-seguridad:90`, `acceso-sin-telegram:39`, `acceso-telegram:228`, `censo-adjuntos:127`, `censo-burbuja:29`, `historial-pendientes:205`) corrieron con `bd-reloj` al lado y **pasan 7/7 solas** (intermitentes por carga; ninguna toca Quirófano) |
| `scripts/bd-reloj.sh` 07:05, 00:10, 2026-12-31 23:50 y 2027-05-31 12:00 | 676 de 676 |
| `scripts/probar-demo.sh` | en verde |

## Decisiones

1. Archivos: `recurso_tipo = 'solicitud_externa_<punto>'` (laboratorios, vpo, vpa) en vez de
   `'solicitud_externa'` del plan: así cada archivo sabe de qué punto es sin otra tabla.
2. Todo archivo se guarda como PDF (`documento`, como Piso): la imagen se convierte en el navegador.
   No se tocó `mimes_de_tipo_archivo` (Piso depende de él).
3. «Prolongada» = días desde el inicio (el inicio cuenta 0) **> 100**, como `incapacidad.ts`. No se
   usa `nivel` de `v_incapacidades_dias` (0013), que cuenta el inicio como día 1 y compara con «>=»:
   da prolongada dos días antes. Lo reporto para quien lea esa vista (Piso/Indicadores).
4. Material: sí/no y texto libre sobre `solicitudes_material` (etapa 5 lo amplía); «Detenidos» no
   aplica aquí porque siempre queda al menos «Solicitado».
5. El médico es también el cirujano propuesto en la cola (`mandada_por`); `cirugias.cirujano_id`
   queda nulo para que Q2A lo fije al programar. No se exige el lado del diagnóstico (texto libre).
6. Mismo paciente dos veces en la cola externa del servicio: se rechaza (P0001); internado en el
   servicio: también (va por la cola de piso).
7. Vigencias: pantalla propia `/quirofano/vigencias` (no toqué la configuración de Q1P); cada toque
   del stepper guarda. Q1P puede reutilizar `Vigencias.tsx` y `guardarVigenciasExterna`.
8. `BuscadorCie` (Q2C): la descripción elegida ya no se corta y el texto es un área que crece
   (la regla de colisiones del teléfono fallaba con diagnósticos largos). Prueba ajustada.

## Dudas para el orquestador

1. `app.quirofano_version` no incluye `solicitudes_externa` (no le puse disparador `quirofano`: la
   cola es del servicio y la cirugía ya avisa por `en-vivo:<servicio>`, 0690). Si Q2A quiere la
   cola externa en su huella, que sume `cirugias` externas / `solicitudes_externa` por servicio.
2. «Más» (pantalla compartida con Piso) ganó dos renglones para el médico de base; si no se quiere,
   basta quitar `solicitudesEnMas` (los destinos siguen en el bloque).
3. ¿El médico puede retirar su solicitud? No se habló; no lo construí.

## Fuera

Pantalla de la cola en «Mi servicio» (Q2A, con `cola_externa`), pedido de material con sistemas y
proveedor (etapa 5), paso al censo del paciente que ingresa (Q3C/E3), causa de suspensión en «Mis
solicitudes» (Q3B).
