# i1 · Pendientes que cierran su ciclo con un formato

Rama local `i1-pendientes-con-ciclo`, desde `origin/foundation` (`f01d2c9`). Sin push ni PR. Fuente
de verdad: `docs/decisiones/2026-12-03-pendientes-con-formato.md` (lo que dictó Ángel, las cinco
decisiones y la tabla de correspondencia). Solo datos ficticios. FRONTERA: son hojas en papel; nada
se envía a ningún sistema. No se tocó Quirófano.

| Commit | Qué |
|---|---|
| `26771ba` | Base: migraciones 0400–0401, pruebas SQL (401 nueva; 040/070/090/120/135/136/141/150/999 al día), `bd.ts` |
| `d2d7899` | Pantallas, rápidos, «Otro» con evidencia, roles, censo impreso y demo (corrida 5) |
| `80949ff` | Fecha de la cirugía programada; ingreso del médico de base; e2e ajustadas a la nueva cadena |
| (último) | Capturas, «pedida hace…» en el renglón y este reporte |

**Etapas completas: 1, 2, 3 y 4**, más el arreglo del censo impreso y el añadido de la fecha de la
cirugía programada.

## Cómo quedó el modelo

- **`public.pendiente_solicitudes` (0401):** el primer tiempo cumplido de un pendiente de solicitud.
  Una fila por «Imprimir solicitud» (modo `impresa`, con su hoja de `formatos_emitidos` y su folio)
  o por «Ya la entregué sin imprimir» (modo `sin_imprimir`); quién (`registrada_por`) y desde cuándo
  está en «recabar» (`desde`). Vigente = sin deshacer (una por pendiente, índice único parcial con
  `servicio_id`). «Deshacer» la marca deshecha (fecha y quién); nunca se borra. `unidad_id` y
  `servicio_id` obligatorios con llaves compuestas a servicios, estancias, pendientes,
  formatos_emitidos y personal; RLS activa y forzada (una política de lectura por
  `app.servicio_id()`); solo `select` para `authenticated`; fila fija (solo se deshace una vez);
  auditada.
- **La fila del pendiente no se toca** (como los prioritarios de 0380): la fase se deduce (abierto +
  solicitud vigente = «recabar»). `nacio_en` intacto: la antigüedad sigue siendo la del pendiente.
- **Lectura aparte** `app.solicitudes_de_pendientes()` (como `asignaciones_de_pendientes`), en
  paralelo con el censo, la entrega y los pendientes antiguos; se junta con cada pendiente como
  `solicitud`. `app.censo_filas` no cambió (prueba 230 en verde, también con la demo).
- **Funciones** (servicio y persona de la sesión en la primera línea; ids solo dentro del servicio):
  `fn_emitir_formato` (misma firma) registra la solicitud impresa en la misma operación cuando la
  hoja es la de su ciclo y el pendiente está en «pedir»; `fn_pendiente_solicitar` («Ya la entregué
  sin imprimir», idempotente por clave); `fn_deshacer_pendiente` también regresa de «recabar» a
  «pedir» (quien la registró en 10 min, o el jefe); `fn_decidir_pendiente` (ver la cadena y «Otro»);
  `fn_asignar_pendiente` (jefe y médico de base). El renglón que «Deshacer» reabre tras un cierre
  hereda la solicitud vigente (disparador `solicitud_sigue`): sigue en «recabar» con el mismo
  «desde».

## Tabla: tipo → formato → texto de cada tiempo → cómo se cierra

| Pendiente (rápido) | Formato | Tiempo 1 «pedir» | Tiempo 2 «recabar» | Se cierra con |
|---|---|---|---|---|
| `labs_prequirurgicos` | Laboratorio | Pedir laboratorios prequirúrgicos | Recabar laboratorios | captura de laboratorios (Hb, TP y plaquetas) |
| `actualizar_labs` (**Laboratorios**) | Laboratorio | Actualizar laboratorios | Recabar laboratorios | captura de laboratorios |
| `hb_posquirurgica` (**Hb posquirúrgica**) | Laboratorio | Hb posquirúrgica[: lo pedido] | Recabar Hb posquirúrgica | captura de Hb posquirúrgica |
| `tomar_tsh` | Laboratorio | Tomar TSH | Recabar TSH | captura de TSH |
| `lab_especial` | Laboratorio | Laboratorio especial: X | Recabar laboratorio especial: X | «Ya está» + nota |
| `labs_tomados` (de antes de 0401) | — | — | Recabar laboratorios | captura de laboratorios |
| `rx_control` (**Estudio de imagen**, antes «Radiografía de control») | Rayos X | Estudio de imagen[: cuál] | Recabar estudio de imagen | «Ya está» + nota (foto opcional, como antes) |
| `rx_lesion`, `rx_torax` | Rayos X | Radiografía de la lesión / Tele de tórax | Recabar … | «Ya está» + nota |
| `ecg` | 4-30-200 | Electrocardiograma | Recabar electrocardiograma | «Ya está» + nota |
| `vpo`, `vpa` | 4-30-200 | Valoración preoperatoria/preanestésica | Revisar si ya está la valoración (VPO/VPA) | la valoración: apto, apto con recomendación o no apto |
| `interconsulta` (**Valoración o interconsulta**, nuevo) | 4-30-200 | Valoración o interconsulta[: servicio] | Revisar si ya contestó la interconsulta | «Ya está» + nota |
| `otra_unidad` (**Envío a otra unidad**, nuevo) | **4-30-8** | Envío o interconsulta a otra unidad | Esperar respuesta de la unidad | «Ya está» + nota |
| `transfundir` (**Transfundir**) | Hemoderivados | Transfundir | Transfundir · solicitud impresa (o entregada), en espera de paquetes | «Ya se transfundió» (paquetes opcional) |
| `hoja_quirurgica` (**Hoja quirúrgica**, nuevo) | Hoja quirúrgica | Imprimir hoja quirúrgica | Entregar hoja quirúrgica a quirófano | «Ya está» + nota |
| `consentimiento` (**Consentimiento**, nuevo) | Consentimiento | Consentimiento informado | Recabar firma del consentimiento | «Ya está» + nota |
| `material_osteosintesis` (**Material de osteosíntesis**, nuevo) | Vale de material | Material de osteosíntesis | Material: en espera de autorización o surtido | «Ya está» + nota |
| `donadores`, `curacion` | sin formato | — | — | un toque, como siempre |
| `otro` | — | — | — | **nota o foto obligatoria** |

Rápidos de «Agregar pendiente» (por frecuencia; seis a la vista en dos filas de chips y «Más · 5»):
Laboratorios, Estudio de imagen, Hb posquirúrgica, Valoración o interconsulta, Transfundir,
Curación · Hoja quirúrgica, Consentimiento, Material de osteosíntesis, Envío a otra unidad,
Donadores. Uno por cada formato (8 contando laboratorio y rayos X aparte). El médico de base los
pide a su nombre igual que antes (0352).

## La cadena «Pedir laboratorios → ¿Ya se tomaron?» (unificada)

- Desde 0401 el «Hecho» de un pendiente de laboratorio (`labs_prequirurgicos`, `actualizar_labs`,
  `hb_posquirurgica`, `tomar_tsh`) en su primer tiempo **no lo cierra ni abre «¿Ya se tomaron?»**:
  registra la solicitud sin hoja y el MISMO pendiente pasa a «Recabar laboratorios» (devuelve el
  mismo pendiente como `siguiente`, así cualquier llamador viejo ve que «sigue»). Lo usa el
  ingreso («Se tomaron; falta el resultado») sin cambios de código. Se cierra con la captura, como
  siempre (`censo_capturar_fijos`).
- **Compatibilidad:** los «¿Ya se tomaron?» que ya existen siguen abiertos y se leen como «Recabar
  laboratorios» (segundo tiempo de la solicitud, desde que nacieron); se cierran igual con los
  resultados. `fn_deshacer_pendiente` conserva la cancelación del «¿Ya se tomaron?» que abrió un
  cierre anterior a 0401.
- Los demás tipos de solicitud: «Hecho» (`fn_decidir_pendiente`) los cierra directo (p. ej. «ya
  tenía la valoración»); en la pantalla ya no se ofrece «Hecho» en el primer tiempo.

## Regla de migración de los existentes (staging)

Todo pendiente de solicitud abierto queda en **«pedir»**, salvo los que ya tienen una hoja
**original de su formato** emitida y ligada a ellos (h2): esos quedan en **«recabar»** con esa hoja
(la primera), su folio, quién y cuándo (`desde` = `emitido_en`). Una hoja de otro formato no cuenta.
Los «¿Ya se tomaron?» abiertos se leen en «recabar». Nada más cambia (ni `nacio_en` ni estados).
**Probado:** base con 0001–0391 y la demo sembrada + dos hojas originales ligadas a pendientes
abiertos, una de otro formato y un «¿Ya se tomaron?» abierto → aplicar 0400–0401: las dos quedan
impresas con folio 101/102 y `desde` correcto; la de otro formato, no; mismos pendientes abiertos,
mismos ids, mismos nacimientos; el «¿Ya se tomaron?» sigue abierto. Luego resiembra con la corrida
5, 999, 401, 391, 380 y 230 en verde sobre esa base.

## Permisos por rol

| Operación | Residente | Médico de base | Jefe (o suplente) |
|---|---|---|---|
| Imprimir ligado a un pendiente (cumple el primer tiempo) | sí | **no** (42501; sin pendiente sí imprime desde «Formatos») | sí (secundario) |
| «Ya la entregué sin imprimir» | sí | **no** | sí (secundario) |
| «Hecho» / «Ya está» / «No aplica» (`fn_decidir_pendiente`) | sí | **no** («Los médicos de base no completan pendientes: asígnalo a un residente», hint `medico_base_no_completa`) | sí (secundario) |
| Deshacer el primer tiempo | quien lo registró, 10 min | — | siempre |
| Asignar (`fn_asignar_pendiente`) | **no** | sí (`origen = medico_base`) | sí (`origen = jefe`; un prioritario se dirige con `fn_prioridad_dirigir`) |
| Agregar pendiente | sí | sí (a su nombre, 0352) | sí («del jefe») |
| Capturar resultados (labs, valoración) | sí | sí: es dato clínico (cierra el pendiente como efecto, como siempre) | sí |

En la interfaz todo pasa por `piso.resolver` (ficha, listas de Resumen de piso, franja de
prioritarios): para el **médico de base** y el **jefe** el toque del renglón es **«Asignar»** (hoja
con la lista corta de residentes); el jefe además tiene **«Marcar prioritario»** y, como acción
secundaria (botón plano), **«Completarlo yo»**, que entra al flujo del residente. El renglón dice
quién lo tiene y en qué tiempo está. El botón «Resolver …» del siguiente paso se lee «Asignar …»
para ambos. «Tus pacientes» del médico de base no ofrece completar.

**«Ahora» del jefe = lo atorado** (sin «Empezar»): solicitudes en «recabar» hace más de 12 h
(`HORAS_SOLICITUD_ATORADA`) y prioritarios sin tomar; botón «Ver y asignar» (tintado, la tarjeta
del jefe sigue en lectura). Sin nada: «Nada atorado». La sugerencia del residente distingue «falta
pedir» (se hace ya) de «falta recabar» (se espera): quien solo espera resultados va después.

## «Otro» (etapa 3)

Hoja «¿Cómo se cumplió?»: frases de un toque («Hecho, sin novedad», «Se habló con el familiar», «No
fue posible: …»), texto, y **«Agregar foto como evidencia»** (cámara → recorte → PDF, mismo camino y
mismas reglas de Storage que las fotos de VPO/ECG: `fn_reservar_adjunto` admite ahora `otro` como
documento). «Hecho» se habilita con texto o foto; la base lo exige (nota no vacía, o un adjunto del
pendiente ya subido y confirmado). La nota queda en `cierre_nota`: se ve en el historial («Otros
pendientes completados»), visible para quien lo pidió.

## Censo impreso: el prioritario ya no agrega altura

El pendiente prioritario se queda **en su lugar** del texto, subrayado y en el color de alarma (mismo
peso, mismo texto: no cambia el ajuste de líneas), y la marca **«PRIORITARIO»** va superpuesta en la
esquina inferior derecha de la celda (posición absoluta, fuera del flujo). Prueba nueva
(`censo-estilos.test.tsx`): con el preajuste «Más» y TODOS los pacientes con un prioritario, en los
tres estilos y con y sin filtro, **los mismos pacientes por hoja** que sin ninguno; la prueba de la
integración ahora exige lo mismo también con «Más».

## Añadido: fecha de la cirugía programada (Ángel, 3 dic)

Una sola función, `src/lib/dominio/censo/cirugia-programada.ts` (`cuandoCirugia`): «hoy», «mañana»
o «jueves 3 de diciembre» (corto: «jue 3 dic»), con el calendario de la unidad (`fechaMerida` de
`fechas.ts`; ningún `'America/Merida'` nuevo). Se usa en el siguiente paso de la ficha («Cirugía
programada · jueves 3 de diciembre»), el chip de estado del censo y de la tarjeta de la entrega
(«Programado · jue 3 dic»), la línea de identidad y el estado de la ficha. Resumen de piso ya
agrupa «Programados» por día y el impreso ya decía «Qx 03/12». **Sin turno, orden ni hora**: eso
llega con Quirófano y se agregará en esa misma función. Prueba con reloj fijo (hoy, mañana, otra
fecha, instante leído en la fecha de la unidad).

## Mediciones (demo, Postgres 16 local, ms de la segunda llamada, tres corridas)

«Antes»: `origin/foundation` (0001–0391, su siembra). «Después»: esta rama (0001–0401, corrida 5,
con 3 pendientes más).

| Lectura | Antes | Después |
|---|---|---|
| `censo_del_dia` | 132.7 · 115.4 · 113.7 | 122.2 · 122.2 · 113.0 |
| `hoy_en_el_piso` | 56.6 · 54.0 · 54.7 | 60.7 · 56.3 · 55.4 |
| `pendientes_antiguos` | 16.9 · 14.7 · 14.8 | 16.6 · 15.4 · 16.9 |
| `entrega_de_guardia` | 45.8 · 44.7 · 44.2 | 47.6 · 47.4 · 44.5 |
| `solicitudes_de_pendientes` | — | 0.7 · 0.7 · 0.7 |

Sin cambio medible (el censo y Hoy no cambiaron su SQL; la lectura nueva corre en paralelo y cuesta
<1 ms). `lecturas.sql` mide ahora también `solicitudes_de_pendientes`.

## Demo (corrida 5)

`sembrar.sql` §7d: tele de tórax con solicitud impresa hace 2 h; VPO entregada sin imprimir hace 5 h;
transfundir pedido hace 16 h con su solicitud impresa hace 14 h («en espera de paquetes», atorado
para el jefe); envío a otra unidad (4-30-8) impreso hace 26 h (atorado); un consentimiento recién
pedido en «pedir». Todo con las funciones de la app, atribuido a residentes, relativo a ahora y sin
pasar de la creación del pendiente; idempotente por clave. `demo_fechar` incluye `formatos_emitidos`
y `pendiente_solicitudes`. `retirar.sql` (y el retiro de corridas anteriores) regresa a «pedir» lo
que esté en «recabar» antes de retirar (simétrico). `probar-demo.sh` lo comprueba.

## Verificación

Entorno propio: Postgres 16 en `/tmp/pg-i1ciclo` (puerto 57410; BD `i1_ciclo`, `i1_demoprueba`,
`i1_staging`…), Supabase con Storage en `scratchpad/i1/sb` (proyecto `i1-ciclo`, API 57421, base
57422), app de e2e en 3741.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 100 archivos, 1031 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (0400–0401 tras 0391), frontera, secretos y aislamiento en verde |
| `npm run formato:verificar` | en verde |
| `npm run build` | compila |
| `BD_LOCAL=i1_ciclo npm run bd:todo` | 87 ✓, 0 ✗ (incluye 401 nueva y 999) |
| `supabase:probar` (Supabase real, con Storage) | 87 ✓, 0 ✗ (sobre la base recién reiniciada) |
| «Como staging»: 0001–0391 + demo sembrada + hojas ligadas, luego 0400–0401 | aplican limpio; regla de migración comprobada (arriba); resiembra corrida 5; 999, 401, 391, 380 y 230 en verde |
| `bd:demo:probar` | en verde (siembra, idempotencia, conteos con los dos tiempos, 999, 230, corrida nueva, retirar simétrico) |
| `bd-reloj.sh` demo a 07:02, 07:47 y 00:10 | ✓ ✓ ✓ (en paralelo, segunda corrida; en la primera 07:02 falló una vez bajo carga y pasó sola enseguida y de nuevo en paralelo) |
| `bd.ts` | regenerado con `supabase gen types` 3.4.0 (public y app) con 0001–0401; idéntico tras el último reinicio |
| e2e nueva `pendientes-con-ciclo.spec.ts` | 7 ✓ (+ capturas con `CAPTURAS_I1=1` ✓) |
| e2e completa, Chromium, `--trace off`, 3 trabajadores | **310 ✓, 0 ✗, 128 omitidas** (13.3 min; las omitidas son las de capturas y otros motores/ambientes) |

E2E nuevas: laboratorio pedir → imprimir (PDF, folio 1) → «Recabar laboratorios» con su folio y
quién → capturar Hb lo cierra; «Ya la entregué sin imprimir» (sin hoja registrada) y «Deshacer»
regresa a pedir; transfundir impreso → «Ya se transfundió · 2 paquetes»; rápido «Envío a otra
unidad» (seis a la vista y «Más») con su 4-30-8 y «Esperar respuesta de la unidad»; «Otro» no se
cierra sin nota (base y pantalla) y sí con «Se habló con el familiar»; médico de base: la base le
niega resolver y solicitar, su renglón es «Asignar» sin casilla ni imprimir, y asigna (origen
`medico_base`); jefe: «Ahora» con lo atorado (sin «Empezar»), «Asignar» relleno y «Marcar
prioritario»/«Completarlo yo» secundarios, asigna (origen `jefe`) y «Completarlo yo» abre la
solicitud.

E2E existentes ajustadas al cambio pedido (no a errores): integración formatos × prioritarios, formatos
imprimibles, censo-pantallas, censo-pantallas-2, antigüedad, historial, embudos cortos, recorte de
fotos, vigencia, prioritarios del jefe y otro servicio/programar (el «Hecho» de un pendiente de
solicitud ahora abre su hoja; «Otro» pide cómo; el jefe ve «Asignar»; «Estudio de imagen»).

## Capturas

`docs/capturas/i1-pendientes-con-ciclo/` (Chromium completo, claro, 390 y 1280; revisadas):
`*-ficha-dos-tiempos` (un pendiente en «pedir» con su ícono de imprimir y «Falta pedir»; otros en
«recabar» con «Solicitud impresa · folio 000001 · R2 …»), `*-imprimir-solicitud` (captura
premarcada, vista previa, «Imprimir» y al lado «Ya la entregué sin imprimir»), `*-aviso-con-deshacer`,
`*-ya-se-transfundio` (paquetes de un toque y «Reimprimir solicitud»), `*-agregar-rapidos`,
`*-resumen-de-piso`, `*-medico-de-base-asigna`, `*-jefe-resumen-de-piso` («Lo atorado»),
`*-jefe-asignar`, `escritorio-1280-jefe-lo-atorado`, `escritorio-1280-otro-como-se-cumplio`.
`docs/capturas/integracion-formatos/` regeneradas con el flujo nuevo; `censo-impreso-hoja-1.png`
muestra el prioritario subrayado y la marca «PRIORITARIO» superpuesta en la esquina de la celda.
Se regeneran con `CAPTURAS_I1=1` y `CAPTURAS_INTEG=1`.

## Decisiones tomadas (a confirmar por Ángel)

1. La fase vive aparte (`pendiente_solicitudes`), no en la fila del pendiente; el texto se deduce.
2. «Hecho» en el primer tiempo: los laboratorios pasan a «recabar» (unifica la cadena); los demás se
   cierran directo (ya no se ofrece en pantalla).
3. «Traslado a otra unidad» (`envio_tercer_nivel`, con su embudo de fecha y folio) queda fuera del
   ciclo; el rápido nuevo «Envío a otra unidad» (`otra_unidad`) es el que lleva el 4-30-8 y se
   espera respuesta.
4. Una «Valoración o interconsulta» y un «Envío a otra unidad» abiertos por paciente a la vez (como
   VPO); a quién se dirige se escribe en su hoja.
5. Donadores y Curación siguen cerrándose con un toque (sin nota obligatoria): fricción mínima.
6. Atorado = más de 12 h en «recabar» (fijo de fábrica).
7. El médico de base captura resultados (dato clínico) aunque eso cierre el pendiente; no contesta
   preguntas pendientes del ingreso de otros (pasan por `fn_decidir_pendiente`). Excepción: si él
   ingresó al paciente, en la primera hora anota lo que ya trae (labs tomados, ECG que ya tiene,
   preguntas): es el ingreso, no completar (sin esto un médico de base no podría terminar un ingreso).
8. «Deshacer» el primer tiempo deja la hoja impresa registrada (el papel ya salió).

## Preguntas para Ángel

1. **Donadores:** ¿se pide con algún formato (los talones van con la solicitud de transfusión)? Hoy
   se cierra con un toque.
2. **Traslado a otra unidad** (el de fecha y folio): ¿lo unimos al ciclo del 4-30-8 o sigue aparte?
3. **¿Te faltó ligar algo?** Quedaron sin formato: curación, ambulancia, programar cirugía (se cierra
   sola al programarse) y las preguntas del ingreso.
4. ¿12 h es el umbral correcto para que una solicitud sin recabar le salga atorada al jefe?
5. ¿El médico de base puede capturar resultados y contestar las preguntas del ingreso, o también lo
   sacamos de eso?
6. «Valoración o interconsulta» dentro de la unidad: ¿una a la vez basta o pides varias a distintos
   servicios el mismo día?
