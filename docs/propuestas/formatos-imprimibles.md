# Formatos imprimibles — análisis y maquetas

2 dic 2026. **Es análisis y maqueta, no construcción.** Sin código de producción ni migraciones. Las siete hojas dibujadas, llenas y en blanco: `docs/maquetas/formatos-imprimibles.html`.

## En corto

- Ángel pasó un Excel con los siete formatos en papel que hoy usa el servicio: 4-30-8, hoja quirúrgica, 4-30-200, consentimiento informado, rayos X y laboratorio, solicitud de material, y solicitud de transfusión (donación / hemoderivados). Pidió analizarlos a fondo y maquetarlos con mejora visual notable para integrarlos al final de los pendientes.
- Los siete quedan sobre **una misma rejilla**: misma cabecera (hueco de logo, renglones de la institución, unidad, servicio, título y clave), mismo bloque de paciente (nombre, NSS, agregado, edad, sexo, cama), mismo pie (firmas, y un renglón con la marca de Argus, quién imprimió, cuándo y folio). Carta vertical, solo tinta negra, sin grises de fondo: la fotocopia se lee igual.
- **No se quitó ningún campo ni texto del original.** Lo que se reorganizó, fusionó o agregó está marcado en cada formato y, si cambia algo de fondo, va como pregunta.
- De los ~150 campos que suman los siete, cerca de dos tercios **se llenan solos** con lo que Argus ya sabe. El médico marca entre 2 y 6 cosas por formato. A pluma solo quedan firmas, acuses y lo que llenan otras áreas (quirófano, almacén, banco de sangre).
- **Frontera:** son hojas en papel que se imprimen y se entregan en mano. Nada se envía, se lee ni se copia a PHEDS ni a ningún sistema del Instituto.
- **Choque con lo ya dicho, a resolver con Ángel (pregunta 1):** en la planeación quedó que la hoja quirúrgica oficial y el consentimiento los genera PHEDS (origen quirúrgico §10 y §18 «Descartado»). El encargo de hoy pide maquetar los siete, y aquí están los siete; pero esos dos **no se construyen** hasta que Ángel confirme que cambió de parecer.
- **Aviso de datos:** el Excel trae datos que parecen de personas reales en las siete hojas (ver §9). No se copió ninguno; el archivo no está en el repositorio ni se extrajeron sus logos.

---

## 1. Qué ya dijo Ángel (y no se contradice)

| Qué dijo | Dónde | Qué implica aquí |
|---|---|---|
| Al completar un pendiente de «pedir estudios», ofrecer imprimir la solicitud y guardar qué se pidió y cuándo. Formatos: 4-30-200 (dentro de la unidad), laboratorio, rayos X, 4-30-8 (fuera de la unidad). Hojas en papel; no van a ningún sistema | Ronda de correcciones 2-dic, puntos 5–7 | Es el disparador de cuatro de los siete. |
| El formato lleva un hueco para el logo, que carga cada jefatura en Configuración; la plataforma no trae logos | Ídem | Cabecera con hueco punteado; `configuracion_servicio.membrete` ya lo contempla. |
| Hb posquirúrgica: lista corta con biometría hemática premarcada; para agregar: química sanguínea, electrolitos, tiempos de coagulación y «otro» | Ronda 2-dic, punto 25 | Es el punto de partida de la pantalla de captura y de las casillas de laboratorio. |
| «Toda la aplicación tiene que tener formatos imprimibles» | Origen quirúrgico §10 | Un solo mecanismo y una sola rejilla para todos. |
| Las hojas quirúrgicas oficiales las imprime PHEDS; la plataforma no las imprime | Origen quirúrgico §10 | **Choca con el encargo de hoy.** Pregunta 1. |
| Consentimiento informado: ya lo genera PHEDS (**Descartado**) | Origen quirúrgico §18 | **Choca con el encargo de hoy.** Pregunta 1. |
| Por cada cirugía, una hoja con paciente, procedimiento «y todo, inclusive con logos institucionales», con QR y código de barras | Origen quirúrgico §11 | Ya existe la plantilla `hoja-cirugia`. La hoja quirúrgica de aquí es otra cosa (el formato oficial de solicitud y registro); no la sustituye. |
| El médico escribe en lenguaje ortopédico y el catálogo «detecta el código y lo imprime con el código»; cada material trae una clave con la que cobra el proveedor | Origen quirúrgico §12 | El vale de material gana columna de clave (pregunta 8). El catálogo aún no existe en la base. |
| Sin pantalla de configuración de impresión | Ronda 2-dic, punto 18 | Se imprime lo capturado; no hay opciones de formato. |
| «Entregar la solicitud» será paso propio cuando existan las hojas | Especificación de la pendientera §«Pasos encadenados» y pregunta 544 | Al imprimir nace «Entregar solicitud» (pedir → entregar → tomar). |
| Todo flujo de médico o residente, con el menor número de toques | CLAUDE.md | Casillas premarcadas; teclado solo en «Otro». |

---

## 2. Lo que comparten los siete

**Cabecera.** Hueco de logo punteado (62 px en hoja completa, 40 px en tantos) · renglones de la institución (hasta tres, los escribe la jefatura) · nombre de la unidad · servicio · a la derecha, título del formato y su clave en recuadro. En el original cada hoja escribe la unidad distinto (una incluso trae el nombre de otro hospital); aquí sale siempre de Configuración.

**Bloque de paciente.** Nombre (apellido paterno, materno y nombre) · NSS · agregado · edad · sexo · cama en grande. En el original la cama aparece en siete lugares distintos y el nombre a veces arriba, a veces en medio. *Añadido:* edad y sexo salen en los siete aunque el 4-30-8, el 4-30-200 y el vale de material no los pedían (pregunta implícita: si estorban se quitan de esos tres).

**Pie.** Firmas con espacio real (40–58 px sobre la línea), nombre y matrícula ya impresos debajo · renglón final: marca de Argus (`marcaDePie()` de `src/lib/marca.ts`, como el censo) · «Impreso fecha hora · quién · folio» · «Hoja en papel · se entrega en mano» o el número de tanto.

**Tipografía y tinta.** Inter (la misma del motor de PDF). Rótulos de 6 pt en versalitas, valores de 9.5 pt, cama de 13 pt. Casillas de 14 px con X gruesa. Secciones con etiqueta negra de texto blanco. Sin fondos grises. Márgenes de 0.5 in a los lados y 0.42 in arriba (dentro del área segura de cualquier impresora de oficina).

**De dónde sale cada dato.** En las tablas de abajo:
- **Solo** = se llena con lo que Argus ya sabe (se indica tabla y columna).
- **Toque** = lo captura el médico antes de imprimir, con casilla o lista.
- **Pluma** = a mano: firmas, acuses y lo que llena otra área.

Datos de base que usan todos:

| Dato | De dónde |
|---|---|
| Nombre, NSS, agregado, CURP, sexo, teléfono, grupo y Rh | `pacientes.nombre_completo`, `nss`, `agregado`, `curp`, `sexo`, `telefono`, `tipo_sangre` |
| Edad | `pacientes.fecha_nacimiento` (o `estancias.edad_al_ingreso`) |
| Cama | `estancias.cama` (o «URG» si está en espera de cama) |
| Diagnóstico, código y lado | `estancias.diagnostico_texto`, `diagnostico_cie10`, `lado` |
| Unidad y servicio | `unidades.nombre`, `servicios.nombre` de la sesión (nunca del cliente) |
| Logo y renglones institucionales | `configuracion_servicio.membrete` |
| Médico tratante, quien imprime, jefe | `estancias.medico_tratante_id` → `personal.nombre_completo`; sesión; `personal.tipo = 'jefe'` o `suplencias_jefatura` |
| Matrícula | `medicos_base.matricula`, `residentes.matricula` (y `grado`) |
| Fecha y hora | Reloj del servidor en la zona de la unidad (`fechas.ts`) |

**Lo que Argus no tiene hoy** y aparece en los originales: dirección del paciente, delegación y ciudad de la unidad, hematocrito, catálogo de material con claves, número de vale. Pregunta 9.

---

## 3. Los siete formatos

Sobre «obligatorio»: los originales no marcan nada como obligatorio u opcional (solo rayos X dice «no se acepta si no está completa y legible»). La columna dice lo que se deduce del uso: **Sí** si la hoja no sirve sin el dato, **No** si en los ejemplos llenos viene vacío o es condicional.

### 3.1 · 4-30-8 · Referencia – contrarreferencia

**Para qué y quién lo recibe.** Enviar al paciente a otra unidad (interconsulta de otra especialidad o traslado). Lo recibe la unidad destino; lo autoriza un directivo. Original: carta vertical, una hoja, impresa al 85 %.

| Campo | Tipo | Oblig. | Lo llena | De dónde / cómo |
|---|---|---|---|---|
| Ordinario / Urgente | Casilla | Sí | Toque | Dos casillas; «Ordinario» premarcado |
| Paciente, NSS, agregado, cama | Texto | Sí | Solo | Datos de base |
| Envío a la especialidad de | Texto | Sí | Toque | Lista (`cat_servicios_interconsulta`) o texto |
| Diagnóstico(s) de envío | Texto | Sí | Solo | Diagnóstico de la estancia; editable para agregar el motivo médico |
| Unidad a la que se envía · delegación | Texto | Sí | Toque | `estancias.envio_tercer_nivel_destino` si ya se capturó; si no, lista de destinos usados antes |
| Unidad que envía · delegación | Texto | Sí | Solo | Unidad de la sesión; delegación desde Configuración (hoy no existe) |
| Fecha de solicitud | Fecha | Sí | Solo | Hoy |
| Fecha de cita de primera vez (día, mes, año) | Fecha | No | Pluma | La anota la unidad que recibe |
| Resumen clínico (bloque sin rótulo en el original) | Texto largo | Sí | Toque | Argus propone un borrador con edad, sexo, fecha de ingreso, diagnóstico, comorbilidades (`estancias.comorbilidades`), últimos laboratorios (`laboratorios`) y cirugía programada; el médico corrige y completa |
| Motivo del envío 1–8 | Casilla | Sí | Toque | Ocho casillas; un toque |
| 7 · Método anticonceptivo | Texto | No | Pluma | Solo si aplica |
| 8 · Especifique | Texto | No | Pluma | Solo si aplica |
| Firma de aceptación del paciente | Firma | Sí | Pluma | |
| Médico responsable (nombre, matrícula, cargo y firma) | Texto + firma | Sí | Solo + pluma | Tratante con matrícula y cargo; firma a mano |
| Médico directivo que autoriza (nombre, matrícula, cargo y firma) | Texto + firma | Sí | Solo + pluma | Jefe o suplente (pregunta 5) |

**Problemas del original.** El resumen clínico es una celda combinada de 13 renglones en mayúsculas a 10 pt, sin rótulo y sin renglones: ilegible lleno, e imposible de escribir a mano vacío. Los ocho motivos van a 8 pt, repartidos en dos columnas desalineadas, con una sola casilla dibujada. La fecha de solicitud está dos veces (una en un renglón de 1.5 pt de alto, invisible). «Firma de aceptación del paciente» quedó incrustada entre los motivos, sin espacio para firmar. La cama comparte celda con su rótulo.

**Qué cambió.** Prioridad y fechas arriba; envío en un bloque de dos columnas; resumen con renglones a 22 px y rótulo; motivos como ocho casillas grandes; tres firmas al pie con espacio. *Fusión:* las dos «fecha de solicitud» quedan en una.

**Qué lo dispara.** `envio_tercer_nivel` («Traslado a otra unidad») y la interconsulta fuera de la unidad (hoy `otro`). Se ofrece al tocar «Hecho», antes de pedir fecha, hora y folio del traslado.

**Qué queda registrado.** Especialidad, unidad destino, prioridad, motivo, texto del resumen tal como se imprimió, quién, cuándo, folio de impresión.

### 3.2 · Hoja quirúrgica · Solicitud y registro de intervención quirúrgica

**Para qué y quién lo recibe.** Solicitar el turno quirúrgico y registrar lo ocurrido en sala. Pasa por el servicio (solicitud), la unidad quirúrgica (programación) y la sala (registro: cirujano, anestesia, enfermería). Va al expediente. Original: carta, una hoja, al 91 %.

| Campo | Tipo | Oblig. | Lo llena | De dónde / cómo |
|---|---|---|---|---|
| Unidad médica, servicio, cama, nombre, NSS, agregado, edad | Texto | Sí | Solo | Datos de base |
| Teléfono | Texto | No | Solo | `pacientes.telefono` |
| Dirección | Texto | No | Pluma | No existe en la base (pregunta 9) |
| Fecha · fecha solicitada · hora | Fecha/hora | Sí | Solo | Hoy; fecha y hora de la programación actual (`cirugias.programacion_actual_id`) |
| Prioridad baja / media / alta | Casilla | Sí | Solo | `cirugias.prioridad_manual` o `prioridad_calculada`; editable |
| Diagnóstico preoperatorio | Texto | Sí | Solo | `cirugias.diagnostico_texto` + CIE-10 |
| Operación planeada | Texto | Sí | Solo | `cirugias.procedimiento_planeado_texto` |
| Electiva / Urgencia | Casilla | Sí | Solo | `cirugias.origen = 'urgencia'` |
| Solicitud de sangre: grupo, Rh | Texto | No | Solo | `pacientes.tipo_sangre` |
| Sangre en quirófano (ml) · en reserva (ml) | Número | No | Toque | Valores frecuentes: 0, 300, 600, 900 |
| Anestesia proyectada: local / regional / general | Casilla | Sí | Toque | Tres casillas |
| Tiempo estimado de cirugía | Texto | Sí | Solo | `cat_procedimientos.duracion_estimada_min` o lo puesto al programar |
| Nombre, matrícula y firma del MNF cirujano | Texto + firma | Sí | Solo + pluma | Cirujano de la programación |
| Nombre y firma del jefe de servicio · Mat. | Texto + firma | Sí | Solo + pluma | Jefe o suplente |
| Programación del quirófano: día, hora, sala | Texto | Sí | Pluma | Lo llena la unidad quirúrgica |
| Nombre, matrícula y firma del jefe o encargado de la unidad quirúrgica | Firma | Sí | Pluma | |
| Hora de entrada del paciente a la sala | Hora | Sí | Pluma | En sala |
| Diagnóstico postoperatorio · operación realizada | Texto | Sí | Pluma | En sala |
| Ayudantes 1, 2, 3 | Texto | No | Pluma | |
| Examen histopatológico transoperatorio solicitado · otros estudios transoperatorios | Texto | No | Pluma | |
| Anestesia administrada · hora de inicio de anestesia | Texto/hora | Sí | Pluma | Anestesiología |
| Nombre, matrícula y firma del médico anestesiólogo | Firma | Sí | Pluma | |
| Conteo del sangrado | Texto | Sí | Pluma | |
| Reporte de gasas, compresas, instrumental y canalizaciones: completa / incompleta | Casilla | Sí | Pluma | Enfermería |
| Enfermera especialista quirúrgica · enfermera general (circulante): nombre, matrícula y firma | Firma | Sí | Pluma | |

**Problemas del original.** Tres documentos distintos (solicitud, programación, registro) revueltos sin separación clara. Casi todo en negrita de 12 pt, así que nada destaca. Las casillas de prioridad son celdas vacías de dos renglones debajo del rótulo. El registro, que es lo que se escribe a mano en sala, tiene renglones de 15 pt: no cabe una letra normal. Márgenes de 0 a la derecha: la impresora corta el borde.

**Qué cambió.** Tres bandas numeradas con su dueño («la llena el servicio», «la llena la unidad quirúrgica», «se llena en sala, a mano»). La solicitud sale completa de Argus y ocupa un tercio; el registro gana dos tercios de la hoja, con cajas altas para diagnóstico postoperatorio y operación realizada.

**Qué lo dispara.** El cierre de `programar_cirugia` (la cirugía queda programada). Se ofrece como **paquete prequirúrgico**: hoja quirúrgica + consentimiento + vale de material (si `cirugias.requiere_material`) + hemoderivados (si se pidió sangre), en un solo PDF de varias hojas. **Sujeto a la pregunta 1.**

**Qué queda registrado.** Anestesia proyectada, sangre solicitada, quién imprimió y cuándo. El registro de sala sigue capturándose en el cierre de cirugía que ya existe; esta hoja no lo sustituye.

### 3.3 · 4-30-200 · Solicitud de servicios

**Para qué y quién lo recibe.** Pedir atención a otro servicio **dentro** de la unidad: valoración preoperatoria, preanestésica, interconsultas. Original: A4 (los demás son carta), dos tantos idénticos en una hoja, al 90 %.

| Campo | Tipo | Oblig. | Lo llena | De dónde / cómo |
|---|---|---|---|---|
| Unidad y ciudad | Texto | Sí | Solo | Cabecera; ciudad desde Configuración |
| Cama | Texto | Sí | Solo | «AMB» si es ambulatorio |
| Nombre, NSS, agregado | Texto | Sí | Solo | Datos de base |
| Para ser atendido por | Texto | Sí | Toque / solo | En `vpo` y `vpa` ya viene («Medicina Interna · valoración preoperatoria», «Anestesiología»); en interconsulta, lista de `cat_servicios_interconsulta` |
| Diagnóstico | Texto | Sí | Solo | Diagnóstico de la estancia |
| Enviado por | Texto | Sí | Solo | Servicio de la sesión |
| Fecha | Fecha | Sí | Solo | Hoy (en el original es la fórmula `=HOY()`) |
| Espacio en blanco (7 renglones sin rótulo) | Texto | No | Toque | Se rotula «Motivo de la solicitud y datos clínicos»; borrador con cirugía programada, laboratorios y ECG |
| Solicita · matrícula | Texto + firma | Sí | Solo + pluma | Quien imprime o el tratante |

**Problemas del original.** Siete renglones vacíos sin decir para qué son. Ningún tanto dice para quién es. El segundo tanto repite a mano todos los datos (no está ligado al primero). No hay lugar para firmar ni para el acuse. Tamaño A4 en un hospital que imprime en carta.

**Qué cambió.** Carta. Cada tanto con su destinatario («Original · servicio que atiende», «Copia · acuse para el expediente») y línea de corte. «Para ser atendido por» es lo primero que se lee. *Añadidos, a confirmar (pregunta 4):* rótulo del espacio en blanco, edad y sexo, y «Recibió (nombre, fecha y hora)».

**Qué lo dispara.** `vpo`, `vpa`, e interconsultas dentro de la unidad (`otro`, `a_cargo_otro_servicio`). También sirve para `ecg` si en la unidad se pide con este formato.

**Qué queda registrado.** Servicio al que se pidió, motivo, quién, cuándo, folio.

### 3.4 · Carta de consentimiento bajo información

**Para qué y quién lo recibe.** El paciente o su responsable autoriza el procedimiento. Va al expediente. Original: carta, una hoja, al 93 %.

| Campo | Tipo | Oblig. | Lo llena | De dónde / cómo |
|---|---|---|---|---|
| Unidad, servicio, cama, nombre, NSS, agregado, edad | Texto | Sí | Solo | Datos de base |
| Lugar y fecha | Texto | Sí | Solo | Ciudad desde Configuración; hoy |
| Fundamento legal | Texto fijo | Sí | — | **Íntegro, palabra por palabra** |
| «Yo: ___ (nombre del paciente)» | Texto | Sí | Solo | Nombre del paciente |
| Declaración de voluntad | Texto fijo | Sí | — | **Íntegro, palabra por palabra** |
| Diagnóstico previo al procedimiento | Texto | Sí | Solo | `cirugias.diagnostico_texto` |
| Procedimiento o intervención proyectada | Texto | Sí | Solo | `cirugias.procedimiento_planeado_texto` |
| Electiva / Urgencia | Casilla | Sí | Solo | `cirugias.origen` |
| Riesgos más frecuentes | Texto largo | Sí | Toque | Texto habitual del servicio ya puesto; se puede editar (pregunta 6) |
| Beneficios | Texto | Sí | Toque | Ídem |
| Nombre y firma del paciente, familiar, tutor o persona legalmente responsable | Firma | Sí | Solo + pluma | Nombre impreso; si firma un familiar, lo escribe a mano |
| Nombre y firma del testigo (dos) | Firma | Sí | Pluma | |
| Nombre y firma del médico tratante | Texto + firma | Sí | Solo + pluma | Tratante con matrícula |

**Textos legales.** Se copiaron del original sin cambiar una sola palabra, incluidas sus erratas («NOM-168.SSA11998», «El medico me informo», «inferto», «sangrado» dos veces en los riesgos, sin punto final). La NOM-168-SSA1-1998 que cita fue sustituida por la NOM-004-SSA3-2012. **No se corrigió nada:** pregunta 7.

**Problemas del original.** El fundamento legal va en mayúsculas a 9 pt en una celda de cuatro renglones; la declaración, a 10 pt sin interlineado en un bloque que el paciente no puede leer. Los riesgos tienen saltos de línea a mitad de frase. Las cuatro firmas comparten dos renglones de 15 pt cada una.

**Qué cambió.** La declaración pasa a 10.6 pt con interlineado de 1.5 y justificada: es el cuerpo de la carta y se lee. El fundamento queda completo junto a «Lugar y fecha». Diagnóstico, procedimiento, riesgos y beneficios en un recuadro. Cuatro firmas con 58 px de espacio cada una.

**Qué lo dispara.** El mismo paquete prequirúrgico de 3.2. **Sujeto a la pregunta 1** (marcado «Descartado» en la planeación).

**Qué queda registrado.** Que se imprimió, con qué texto de riesgos y beneficios, quién y cuándo. Argus **no** registra que se firmó; eso vive en el papel.

### 3.5 · Rayos X y laboratorio · Solicitud de estudios

**Para qué y quién lo recibe.** Dos solicitudes en una hoja: estudios radiográficos (la recibe Imagenología) y laboratorio clínico (la recibe el laboratorio). Original: carta, sin ajuste de alto: **se sale a una segunda hoja** al imprimir.

**Rayos X**

| Campo | Tipo | Oblig. | Lo llena | De dónde / cómo |
|---|---|---|---|---|
| NSS, agregado, nombre (paterno, materno, nombre) | Texto | Sí | Solo | Datos de base |
| CURP | Texto | No | Solo | `pacientes.curp` |
| Servicio que solicita · unidad de adscripción | Texto | Sí | Solo | Sesión |
| Fecha de la solicitud · cama | Texto | Sí | Solo | |
| Nombre, matrícula y firma del médico | Texto + firma | Sí | Solo + pluma | |
| Leyenda «A llenar por el médico solicitante – no se acepta si no está completa y legible» | Texto fijo | — | — | Se conserva, como banda negra |
| Región anatómica: 12 casillas (cráneo, senos paranasales, abdomen simple, esófago estómago, colecistografía, colon por enema, tórax PA, urografía excretora, columna vertebral, huesos, otros exámenes, especial) | Casilla | Sí | Solo / toque | `rx_torax` marca «Tórax PA»; `rx_lesion` y `rx_control` marcan «Huesos» |
| IDX. | Texto | Sí | Solo | Diagnóstico de la estancia |
| Datos clínicos, diagnóstico presuncional y región anatómica interesada | Texto | Sí | Solo / toque | Argus escribe «Rx AP y lateral de [región] [lado]» desde `cat_diagnosticos.region_anatomica` y `estancias.lado`; proyecciones como botones (AP, lateral, oblicua, axial) |

**Laboratorio**

| Campo | Tipo | Oblig. | Lo llena | De dónde / cómo |
|---|---|---|---|---|
| Nombre y afiliación completa (paterno, materno, nombre · NSS · agregado) | Texto | Sí | Solo | Datos de base |
| Fecha de solicitud | Fecha | Sí | Solo | |
| Paciente externo | Casilla | Sí | Solo | «No» si tiene cama |
| Número de cama · servicio que solicita | Texto | Sí | Solo | |
| Fecha de sig. consulta | Fecha | No | Pluma | |
| Diagnóstico | Texto | Sí | Solo | |
| Exámenes solicitados | Texto | Sí | Toque | Casillas premarcadas según el pendiente (ver §5) + «Otros» |
| Nombre, firma y matrícula del médico tratante | Texto + firma | Sí | Solo + pluma | |

**Problemas del original.** «Exámenes solicitados» es un cuadro vacío de diez renglones: cada quien escribe los estudios como quiere y el laboratorio descifra letra. En rayos X las doce regiones ocupan media hoja en una columna y la que se usa siempre en ortopedia («Huesos») está perdida en el décimo lugar. Errata en el encabezado («ANTOTAR»). El nombre del hospital en rayos X es el de otra unidad. La hoja no cabe en una página.

**Qué cambió.** Dos mitades de media carta, cada una completa por sí sola, con línea de corte. Laboratorio: doce casillas de lo más pedido en tres columnas, más renglones de «Otros». Rayos X: las doce regiones en dos columnas, y a la derecha IDX y datos clínicos con renglones. *Añadidos, a confirmar:* casillas de estudios (pregunta 2), «Prioridad: ordinaria / urgente» en laboratorio, edad y sexo. *Corrección:* «ANTOTAR» → «Anotar».

**Qué lo dispara.** Laboratorio: `labs_prequirurgicos`, `actualizar_labs`, `tomar_tsh`, `hb_posquirurgica`, `lab_especial`. Rayos X: `rx_lesion`, `rx_torax`, `rx_control`. Se imprime solo la mitad pedida; si en la misma tanda de la pendientera se cierran los dos tipos del mismo paciente, salen juntas (pregunta 10).

**Qué queda registrado.** La lista exacta de estudios o la región y proyecciones, prioridad, quién, cuándo, si se imprimió. Con eso el encadenado que ya existe hace nacer «¿Ya se tomaron?».

### 3.6 · Solicitud de material de osteosíntesis y endoprótesis

**Para qué y quién lo recibe.** Vale para pedir el material de una cirugía. Pasa por tres manos: médico que solicita, almacén y CEyE o subCEyE. Original: carta, una hoja, al 90 %.

| Campo | Tipo | Oblig. | Lo llena | De dónde / cómo |
|---|---|---|---|---|
| Unidad médica hospitalaria · servicio | Texto | Sí | Solo | Cabecera |
| Vale n.º | Texto | Sí | Pluma | Lo asigna almacén |
| Fecha · hora | Fecha/hora | Sí | Solo | |
| Nombre del paciente · NSS · agregado | Texto | Sí | Solo | Datos de base |
| Diagnóstico · cama | Texto | Sí | Solo | |
| Fecha de cirugía | Fecha | Sí | Solo | Programación actual |
| Médico que solicita: nombre, matrícula, firma | Texto + firma | Sí | Solo + pluma | |
| Personal de almacén que recibe: nombre, matrícula, firma | Firma | Sí | Pluma | |
| Personal de CEyE o subCEyE que recibe: nombre, matrícula, firma | Firma | Sí | Pluma | |
| Material solicitado (18 renglones) | Lista | Sí | Toque | Hoy texto; cuando exista el catálogo, se elige y la clave sale sola |
| Material alternativo (3 renglones) | Lista | No | Toque | Ídem |

**Problemas del original.** Los 18 renglones solo traen el número: sin columna de clave ni de cantidad, que es justo con lo que cobra el proveedor. Las firmas de almacén y CEyE están arriba, antes del material que firman de recibido. La hora no tiene dónde escribirse. El servicio dice «Traumatología / CMF» fijo.

**Qué cambió.** Tabla con columnas N.º · Clave · Descripción · Cantidad, renglones de 24 px (se puede escribir a mano). Firmas al pie en el orden en que viaja el vale. *Añadidos, a confirmar (pregunta 8):* columnas de clave y cantidad.

**Qué lo dispara.** El cierre de `programar_cirugia` cuando `cirugias.requiere_material` es verdadero; también desde la ficha de una cirugía suspendida por material.

**Qué queda registrado.** La lista de material pedido y alternativo, quién, cuándo. Cuando exista el módulo de proveedores, de aquí sale el borrador para el proveedor (origen quirúrgico §13); eso no es parte de este encargo.

### 3.7 · Solicitud al servicio de transfusión (donación / hemoderivados)

**Para qué y quién lo recibe.** Pedir hemoderivados y servir de comprobante para que la familia consiga donadores. Tres tantos en una hoja: el primero sin rótulo, «Para laboratorio» y «Para enfermería». Original: 74 renglones forzados a una hoja al 90 % (no caben: queda diminuto).

| Campo | Tipo | Oblig. | Lo llena | De dónde / cómo |
|---|---|---|---|---|
| Leyenda «Con hemoderivados para esta fecha» | Texto fijo | — | — | Se conserva junto a «Operación el día» |
| Por: sangre / plasma / suspensión concentrada de G.R. / otros | Casilla | Sí | Toque | Concentrado eritrocitario premarcado |
| Ordinaria / urgente | Casilla | Sí | Toque | |
| Volumen total solicitado (PG) | Número | Sí | Toque | Botones 1, 2, 3, 4 |
| Datos de identificación: NSS, agregado, nombre | Texto | Sí | Solo | Datos de base |
| Operación el día · a las … horas | Fecha/hora | No | Solo | Programación actual |
| Tener disponible para aplicación inmediata o en quirófano (ml) · reserva (ml) | Número | No | Toque | Valores frecuentes |
| Grupo sanguíneo ABO · Rh(D) · se desconoce | Texto/casilla | Sí | Solo | `pacientes.tipo_sangre`; si no hay, marca «Se desconoce» |
| Diagnóstico | Texto | Sí | Solo | |
| Hb | Número | Sí | Solo | `estancias.hb_ultima` / `laboratorios.hb` |
| Ht | Número | No | Pluma | No existe en la base |
| Edad · sexo | Texto | Sí | Solo | |
| Transfusiones previas sí / no | Casilla | Sí | Toque | |
| ¿Reacciones postransfusionales? · fecha de la última | Texto | No | Toque / pluma | |
| ¿Embarazos previos? sí / no · ¿productos con enf. hemolítica? sí / no | Casilla | No | Pluma | Solo mujeres |
| Externo / hospitalizado | Casilla | Sí | Solo | |
| Nombre de la unidad · servicio · cama | Texto | Sí | Solo | |
| Solicita · fecha · hora | Texto | Sí | Solo + pluma | Firma a mano |
| Recibió la solicitud · fecha · hora | Texto | Sí | Pluma | Banco de sangre |

**Problemas del original.** Hay que llenar tres veces lo mismo; el segundo y tercer tanto copian del primero con fórmulas que ya están rotas (una apunta a una hoja «datos» que no viene en el archivo). Las casillas de sí/no son letras sueltas sin recuadro. El primer tanto no dice para quién es. La palabra «DONACIÓN» está escrita dentro de campos de datos como marca de agua improvisada. Todo a 11 pt apretado en un tercio de hoja.

**Qué cambió.** Se captura una vez y los tres tantos salen idénticos, cada uno con su destinatario y línea de corte. Seis renglones ordenados: qué se pide, para cuándo, grupo y laboratorio, antecedentes, quién solicita y quién recibe. *Ambigüedad:* «Con hemoderivados para esta fecha» se colocó como aclaración de «Operación el día»; si significa otra cosa, se mueve. *A confirmar (pregunta 4):* que el primer tanto es para banco de sangre.

**Qué lo dispara.** `donadores` y `transfundir`. También dentro del paquete prequirúrgico si la hoja quirúrgica pide sangre.

**Qué queda registrado.** Producto, paquetes, mililitros, prioridad, quién, cuándo.

---

## 4. Cuándo se ofrece imprimir y con qué pendiente

| Pendiente (`tipo_pendiente`) | Formato | Momento |
|---|---|---|
| `labs_prequirurgicos`, `actualizar_labs`, `tomar_tsh`, `hb_posquirurgica`, `lab_especial` | Laboratorio | Al tocar «Hecho»: hoja de captura con lo habitual marcado → «Imprimir solicitud» o «Solo anotar» |
| `rx_lesion`, `rx_torax`, `rx_control` | Rayos X | Ídem |
| `vpo`, `vpa`, interconsulta interna | 4-30-200 | Ídem |
| `envio_tercer_nivel`, interconsulta externa | 4-30-8 | Ídem, antes de capturar fecha, hora y folio |
| `programar_cirugia` (al quedar programada) | Hoja quirúrgica + consentimiento + material | Paquete prequirúrgico, un PDF de varias hojas |
| `donadores`, `transfundir` | Hemoderivados | Al tocar «Hecho» |

Reglas comunes:
- **Imprimir nunca es obligatorio.** «Solo anotar, sin imprimir» cierra el pendiente igual (hay quien ya llenó la hoja a mano).
- **Reimprimir** desde el historial del pendiente, con la leyenda «Reimpresión» en el pie y el mismo folio.
- **En blanco:** en Configuración, «Descargar plantillas en blanco» para fotocopiar y tener de respaldo si no hay sistema.
- En la pendientera por tandas («Pedir laboratorios 3 de 6»), un botón «Imprimir las 6» genera un solo PDF con una hoja por paciente.
- Al imprimir nace el paso «Entregar solicitud» (ya previsto en la especificación de la pendientera).

## 5. Pantalla de captura (esquema, laboratorio)

Dibujada en la página de maquetas. En el teléfono, hoja inferior sobre el pendiente:

1. Encabezado con cama, paciente y diagnóstico (solo lectura).
2. «Qué se pide»: botones grandes. Premarcado según el tipo: `hb_posquirurgica` → biometría hemática; `tomar_tsh` → TSH; `labs_prequirurgicos` → el paquete de la jefatura (de fábrica: biometría, química sanguínea, tiempos de coagulación, grupo y Rh); `actualizar_labs` → lo que venció. «Otro…» abre el teclado y recuerda lo escrito.
3. «Prioridad»: ordinaria / urgente (premarcado urgente si el tipo es urgente en la rutina).
4. «Imprimir solicitud» (botón principal) y «Solo anotar, sin imprimir».

Caso común: **dos toques** («Hecho» → «Imprimir solicitud»). Mismo patrón para los otros seis, cambiando el grupo de botones.

## 6. Qué queda registrado al imprimir (propuesta, sin construir)

- **En el pendiente** (`pendientes.datos`, que ya es JSON): lo pedido (lista de estudios, región, servicio, material…), prioridad y si se imprimió. Es lo que piden los puntos 5–7 de la ronda.
- **Una fila por impresión** en una tabla nueva (nombre tentativo `formatos_impresos`): `unidad_id`, `servicio_id`, `estancia_id`, `pendiente_id`, `cirugia_id`, `formato`, `contenido` (lo que salió en la hoja, para reimprimir idéntico), `folio` (consecutivo por servicio), `impreso_por`, `impreso_en`, `reimpresion_de`, `clave_idempotencia` (con servicio). Con RLS forzada por `app.servicio_id()`, sin `delete`, y prueba SQL con dos unidades, como manda CLAUDE.md.
- **Bitácora de lecturas** (`app.registrar_lectura`), igual que el censo impreso: quién generó el PDF, cuándo y desde qué dispositivo.
- **No se guarda** el PDF (se regenera del contenido) ni nada sobre firmas.

## 7. Cómo se imprimiría (mismo mecanismo del censo)

- Ruta de servidor por formato (como `src/app/api/censo/impreso/route.ts`): servicio y unidad salen de la sesión, nunca del pedido; sin caché.
- Plantillas en `src/lib/pdf/plantillas/` con `@react-pdf/renderer` e Inter incrustada; cabecera desde `configuracion_servicio.membrete` (logo incluido); pie con `marcaDePie()`.
- Entrega como el censo (`imprimir.ts`): pestaña con «Imprimir» en computadora, hoja de compartir en teléfono, descarga si no hay.
- El membrete necesita dos datos nuevos (delegación y ciudad) y, para el servicio, el texto habitual de riesgos y beneficios y la lista de estudios.

## 8. Qué se verificó y qué no

- **Verificado:** las siete hojas, llenas y en blanco, generadas a PDF carta con Playwright: cada una cabe en **una** hoja de 8.5 × 11 in, sin desbordes (medido por script) y revisada a la vista tras convertirla a imagen con `pdftoppm`. La página de maquetas se revisó a 390 y 1280 px, en claro y oscuro, sin desplazamiento horizontal ni errores de consola.
- **No verificado:** impresión en una impresora física ni fotocopia real; que el laboratorio, Imagenología, almacén y banco de sangre acepten la hoja rediseñada (son formatos institucionales: conviene enseñarles una antes de construir); la versión final en `@react-pdf` puede diferir en milímetros de esta maqueta HTML.

## 9. Aviso: datos que parecen reales en el Excel

El archivo trae, en las siete hojas, nombres completos, números de seguridad social, agregados, diagnósticos y nombres con matrícula de médicos que parecen reales. **No se transcribió ninguno**; las maquetas usan personas, números y claves inventados. El Excel no se subió al repositorio y no se extrajeron sus imágenes.

| Hoja | Celdas |
|---|---|
| 4-30-8 | E3, E7, G7 (paciente); E9, A16 (diagnóstico y resumen clínico); A45, E45, C47, G47 (médicos y matrículas) |
| Hoja Qx | E4, E6, F6 (paciente); E13, F22, G24 (médicos y matrícula) |
| 4-30-200 | B8, F8, H8 y su copia B32, F32, H32 (paciente); E21, H21, E45, H45 (médico y matrícula) |
| Consentimiento | E4, E6, F6 (paciente); A45, E45 (médicos y matrícula) |
| Rayos - Labs | E3, E5 y F33, F36, H36 (dos pacientes); E12, F40 (médico y matrícula) |
| Solicitud de Material | A11, E11, G11 (paciente); A16, E16 (médico y matrícula) |
| Donacion | J7, L7 (paciente); C20, C71 (médico) |

Además, los encabezados nombran un hospital real, y la hoja «Donacion» tiene fórmulas hacia una hoja «datos» que no viene en el archivo.

## 10. Preguntas para Ángel

La primera opción de cada una es la recomendada.

1. **¿Argus imprime también la hoja quirúrgica y el consentimiento?** En la planeación dijiste que esos dos los genera PHEDS (el consentimiento quedó como descartado).
   a) Sí, como hoja en papel de respaldo, dentro del paquete prequirúrgico. b) Solo quedan maquetados; no se construyen. c) Solo el consentimiento.
2. **¿Qué estudios lleva la lista de laboratorio?**
   a) Una lista corta de fábrica que cada jefatura edita en Configuración. b) Me pasas la lista exacta de tu laboratorio y esa se carga. c) Sin lista: texto libre, como hoy.
3. **¿Rayos X conserva las doce regiones del original?** Varias son de radiología general (colon por enema, urografía).
   a) Sí, tal cual; Argus marca «Huesos» y escribe región y lado desde el diagnóstico. b) Cambiarlas por una lista de ortopedia. c) Solo texto libre.
4. **¿Cuántos tantos y para quién?** El 4-30-200 trae dos y hemoderivados tres; el primero de hemoderivados no dice para quién es. Incluye si el 4-30-200 lleva «Recibió».
   a) Igual que hoy: dos y tres por hoja; el primero de hemoderivados es para banco de sangre; el 4-30-200 con acuse. b) Un tanto por hoja, más grande. c) Que cada jefatura elija cuántas copias.
5. **¿Quién aparece como «médico directivo que autoriza» y como jefe de servicio?**
   a) El jefe del servicio, o su suplente ese día, ya impreso; solo firma. b) Se deja en blanco y se escribe a mano. c) Otro directivo, que se configura.
6. **¿El consentimiento cambia según el procedimiento?**
   a) Un texto de riesgos y beneficios del servicio, que se puede ajustar antes de imprimir. b) Un texto distinto por tipo de cirugía, desde el catálogo. c) Riesgos y beneficios en blanco, a mano.
7. **¿Se corrigen las erratas del texto legal?** El original dice «inferto», repite «sangrado» y cita la NOM-168, ya sustituida por la NOM-004.
   a) Queda idéntico hasta que tú pases el texto corregido. b) Se corrige solo la ortografía. c) Se corrige la ortografía y se actualiza la norma.
8. **¿El vale de material lleva clave y cantidad?** El original solo numera 18 renglones.
   a) Sí: clave, descripción y cantidad; la clave sale del catálogo cuando exista. b) Solo descripción, como hoy. c) Descripción y cantidad, sin clave.
9. **Datos que Argus no tiene hoy: dirección del paciente, delegación, ciudad y hematocrito.**
   a) Delegación y ciudad se escriben una vez en Configuración; dirección y hematocrito, a pluma. b) Se preguntan al ingresar al paciente. c) Se quitan de la hoja.
10. **¿Rayos X y laboratorio salen siempre juntos?**
    a) Solo la mitad que se pidió; las dos si se piden a la vez. b) Siempre la hoja completa con las dos. c) Cada uno en hoja completa.
