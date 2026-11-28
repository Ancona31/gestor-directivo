# Plataforma de Gestión del Servicio de Ortopedia — Hospital IMSS Ticul
## Documento maestro de planeación (versión detallada)

**Autor:** Dr. Ángel M. Ancona Pérez
**Consolidado:** 27 de noviembre de 2026
**Estado:** alcance cerrado en los 4 bloques; indicadores encaminado a falta del manual. Stack decidido. Listo para auditoría técnica de Fable 5.2.

---

# PARTE I — VISIÓN Y ESTRATEGIA

## 1.1 Qué es

Una plataforma integral para gestionar un servicio hospitalario de ortopedia de principio a fin: lo clínico (censo de piso, pacientes, pendientes), lo quirúrgico (programación, quirófanos, material), lo administrativo (plantilla, contratos, conflictos, incapacidades) y los indicadores que exige la autoridad. Está pensada para que **cualquier jefe de servicio la opere como si tuviera años de experiencia** — es decir, para que el conocimiento y el orden del jefe vivan en el sistema, no en su cabeza.

Se construye para el nuevo **Hospital IMSS de Ticul** (apertura próxima, sin fecha fija), que es un hospital de **segundo nivel**. Ortopedia es el piloto, pero el esqueleto debe servir para cualquier servicio quirúrgico.

## 1.2 Para qué (el objetivo real de Ángel)

La plataforma es una **moneda de cambio**. A Ángel no le mueve la jefatura en sí. Lo que busca es:
- Proponerse ante el director de Ticul como **jefe del servicio de ortopedia** (nadie lo nombró; se autopropone).
- Ganar **estatus y apoyo institucional** para después **trasladarse al Hospital de Especialidades de Yucatán**, que es su meta.

El trato que le ofrece al director: "déjame de jefe y ayúdame con el traslado; a cambio te dejo un servicio que funciona solo y una herramienta que te blinda en supervisión". Si al final no queda él de jefe, se la propondría al jefe de ortopedia que esté.

## 1.3 La jugada de poder (por qué regalar el software conviene)

- El software **es de Ángel**. Una vez probado, el plan es **regalarlo** y entregar el **código fuente** al IMSS, incluso a sistemas para que lo implementen en otras unidades.
- El cálculo: los directivos se vuelven **dependientes** de la herramienta (ya no saben gestionar sin ella o tardan mucho), y el reconocimiento como autor **escala hacia arriba**. Cuando pregunten quién lo hizo, la respuesta es Ángel.
- **Recomendación firme:** antes de entregar nada, **registrar la autoría** (p. ej. INDAUTOR). Al regalar el código, la dependencia pasa a ser del programa; lo que a Ángel le queda es la autoría, y eso solo vale si hay un papel que lo diga.

## 1.4 Antecedente y credibilidad

Ángel ya fue jefe de ortopedia hace dos años en otro hospital de otra región, con buenos resultados; tiene dos años de experiencia como personal de confianza y varias autoridades lo querían retener. O sea, no es humo: ya hizo todo esto a mano. Su cuello de botella entonces fue **su propio tiempo** y la **pésima infraestructura digital del IMSS** (computadoras lentísimas, Exceles repetitivos, formatos a mano). Lo resolvía en parte con Google Forms + Google Sheets en Drive. La IA le permite ahora plasmar lo que no pudo por tiempo, dinero y falta de programación.

## 1.5 Lo que le duele al director (la brújula de prioridades)

Todo lo que la plataforma haga debe, al final, pegarle a uno de estos cinco dolores del director:
1. Salir mal en **supervisión** (que lo cague la autoridad).
2. **Estancias prolongadas** en piso (camas trabadas).
3. **Atención oportuna y asertiva** al derechohabiente.
4. **Cero problemas legales**.
5. **Incapacidades prolongadas**.

El director muy probablemente no sabe de ortopedia; el jefe es también su consejero en la materia. Lo que el director quiere es no tener broncas.

## 1.6 Alcance y modo de trabajo

- Plataforma **completa**, beta con todo integrado desde el inicio. Sin fecha límite — proyecto de tiempo libre.
- Método de planeación usado: iterar bloque por bloque; al cerrar cada uno, se proponen funcionalidades extra; el stack se definió al final con el panorama completo.

---

# PARTE II — PRINCIPIOS RECTORES (transversales a todo)

## 2.1 El axioma del mínimo esfuerzo (el más importante)

El personal médico — cirujanos y residentes — opera por la **ley del mínimo esfuerzo**. Les vale. Por experiencia de Ángel dirigiendo personal: en cuanto algo se vuelve aunque sea 1% más complejo, dejan de usarlo.

Por lo tanto, **todo lo que la app pida a un médico debe ser un funnel extremadamente pulido**, guiado paso a paso ("una mula con cobertores de ojos"), que un niño de 7 años complete. La baja fricción en lo que toca al usuario médico es **prioridad absoluta**, no un lujo. Cada formulario se valida contra la pregunta: "¿un residente lo llena sin pensar?".

## 2.2 Capturar hechos crudos, deducir estados

El usuario marca **hechos** (llegaron los labs, hay valoración, se operó). La plataforma **calcula** los estados y semáforos. Nunca se palomea a mano algo que el sistema pueda inferir. Cuantas más automatizaciones útiles, mejor.

## 2.3 Sin login donde se pueda

Enlaces públicos, acceso por QR, preferencias guardadas en el dispositivo. El médico no se loguea. El auth real se pospone hasta que de verdad haga falta (roles, etc.).

## 2.4 Responsive de origen

Escritorio y móvil, como Spinus. El pase de visita se hace con el celular en la mano.

## 2.5 Independiente de PHEDS, sin puente automático (frontera legal innegociable)

PHEDS es la plataforma institucional del IMSS. La plataforma de Ángel es **independiente**. **Prohibido** cualquier submit automático, scraping o bypass hacia PHEDS (eso es acceso no autorizado a un sistema institucional, con riesgo legal/penal real, agravado por el clima tras la filtración de datos del IMSS). El puente hacia PHEDS es **manual**: la plataforma genera un PDF y una persona lo transcribe. PHEDS queda solo para lo obligatorio ante el OIC (ingresos y egresos, que capturan las asistentes médicas) y para el consentimiento informado.

## 2.6 Todo lo delicado deja evidencia

Fotos, snapshots inmutables, versiones de reportes, bitácoras de cambios. Porque el jefe firma cosas de millones y responde ante Contraloría.

---

# PARTE III — ARQUITECTURA Y STACK

## 3.1 Stack (mismo que Spinus, repo nuevo)

- **Frontend/Backend:** Next.js 16 (App Router) + React 19 + TypeScript + Tailwind 4.
- **Base de datos / backend:** Supabase (Postgres + RLS + Storage). Plan **Pro** de Ángel — aguanta el multiusuario de sobra. RLS para cuando entren los roles. Storage para fotos de cartilla (OCR), fotos de hojas de consumo y respaldos.
- **PDF:** `@react-pdf/renderer` (ya es su motor en Spinus). Un solo motor con membrete editable, reusado en toda la app.
- **Calendario:** FullCalendar (reciclado de Spinus).
- **Correo:** Resend (confirmación de material a proveedores).
- **IA:** Google Gemini (OCR de cartilla, estandarización del catálogo de osteosíntesis).
- **Nuevo:** bot de **Telegram**, viviendo en **Railway** (necesita estar prendido escuchando; Vercel no sirve para eso).

## 3.2 Patrón del bot de Telegram

La app y el bot **no se hablan directo**: se dejan "recados" en Supabase. La app escribe en una tabla de avisos salientes; el bot (en Railway) la lee cada rato y manda el mensaje. A la inversa, un paciente escribe al bot, el bot consulta Supabase y responde. El bot **solo toca la base de datos propia**, nunca sistemas del IMSS. Se registra con BotFather (llave gratis).

## 3.3 Despliegue

- **Durante el desarrollo:** trabajo en GitHub + servidor local (`npm run dev`). GitHub Pages quedó descartado: es solo estático y no corre el backend de Next.js/Supabase/PDFs/bot.
- **Decisión final:** desplegar en **Vercel + Supabase Pro de una vez**, asumiendo el costo de builds.
- Datos de prueba durante todo el desarrollo (afiliaciones, nombres y diagnósticos falsos). Dónde corre con datos reales se decide después.

## 3.4 Operación y roles

**Desde el día uno usan la plataforma tres perfiles** (decisión cerrada, ver Parte XI):
- **Jefe de servicio (admin):** único con login real. Administra todo: plantilla, catálogo, contratos, configuración, reportes, dashboard.
- **Residentes:** capturan censo, ingresos, pendientes, interconsultas y cierres de cirugía.
- **Médicos de base:** formulario de programación de consulta externa y cierre de cirugía por enlace/QR.

Residentes y médicos se identifican **eligiendo su nombre de una lista** (sin contraseña). Los **roles con permisos finos** se agregan en una etapa posterior.

---

# PARTE IV — BLOQUE 1: CLÍNICO (EL CENSO)

El censo es el corazón del sistema. Todo lo demás cuelga de él. Es **uno solo, vivo y continuo** — no se crea uno nuevo por día; lo que se genera por día es un snapshot.

## 4.1 La ficha del paciente (columnas)

Fila = un paciente internado en piso. Columnas:
- Número de paciente (1, 2, 3…), cama, número de afiliación, nombre, edad, género (M/F), diagnóstico, hemoglobina, pendientes, estado de valoración.
- **Días de estancia hospitalaria: columna fija obligatoria**, de cálculo automático.
- Es el censo clínico paralelo al de PHEDS, con lo que PHEDS no da: diagnóstico completo, pendientes, qué hay que hacer, hemoglobina, alergias, tipo de sangre.

## 4.2 Estados del paciente (ciclo de vida)

El estado lo marca el residente/médico al ingresar (vía formulario) y se actualiza en el día; la app lo interpreta de lo capturado:

`recién ingresado` (pendiente protocolo prequirúrgico: labs, estudios, Rx) → `listo para programar` → `programado` (con fecha quirúrgica tentativa) → `en evolución` → `listo para alta` → variante `listo para alta demorado`.

- **"En evolución"** (o "evaluando evolución"): posoperado que aún no es apto para alta. Motivo opcional que escribe el usuario: cirugía cruenta, antibioticoterapia, vigilar hemoglobina. Ejemplo: fémur operado con sangrado importante que necesita control de Hb antes de decidir alta.
- **"Listo para alta demorado"**: estado propio aparte. El paciente ya se puede ir pero sigue en piso por causa **no médica** (sin ambulancia/traslado, falta receta o papeleo). Da la estadística de **días-cama perdidos por causa no médica** — oro para el director.

Ejemplos de interpretación automática: ingresa joven con labs y Rx completas → "listo para programar"; ingresa sin labs → no listo; ingresa por infección posquirúrgica para aseo quirúrgico → esperando cirugía, no listo.

## 4.3 Semáforo "listo para programar" (calculado, no manual)

El sistema cruza el **checklist quirúrgico** y pinta: **verde** (listo) / **amarillo** (le falta X) / **rojo** (no operable). Así, de un vistazo en el pase de visita, Ángel ve quién se cae de la programación sin revisar paciente por paciente.

**Checklist "este paciente sí se opera" (cirugía programada):**
1. Si **>45 años o patología especial** → valoración prequirúrgica (y las extras que pida el especialista). Si <45 sin comórbidos, no la necesita.
2. **Labs normales**: tiempos de coagulación, hemoglobina >10 (según paciente).
3. **Material de osteosíntesis** en existencia y confirmado, si se usa.
4. **Turno quirúrgico** autorizado.
5. **Cirujano** asignado.
6. **Ayuno**.
7. **Anticoagulación suspendida** si aplica.
8. **Profilaxis antibiótica** aplicada.

**Labs fuera de rango:** la app marca "no operable" (ej. Hb en 8) pero **no es bloqueante**, solo señala.

## 4.4 Pendientes (el motor que hace que entren todos los días)

Dos tipos, ambos necesarios:
- **Automáticos (por reglas/axiomas):** al ingresar, todo paciente necesita labs prequirúrgicos, ECG y Rx de tórax. Si **>45 años O comorbilidad** → "valoración prequirúrgica" (término genérico a secas: la vía IMSS es medicina interna primero; si interna pide cardiología, es un pendiente extra aparte). El control de Hb posquirúrgico en cirugía grande (fémur) se levanta solo al día siguiente.
- **Manuales:** los agrega el médico/residente que detecta algo. Estudios extra que pida el especialista (ecocardiograma) entran por aquí.

**Formulario de ingreso:** pregunta siempre, con checklist rápido, si el paciente tiene enfermedad crónica (diabetes, hipertensión, cardiopatía…). Marcarla dispara automáticamente la valoración prequirúrgica.

**Burbujita de notificación:** sobre cada paciente, tipo notificación de WhatsApp (con número). Al picarla, muestra/actualiza sus pendientes (ej. "¿ya se tomaron los laboratorios?"). Es el enganche que hace que el residente quiera entrar: ve el número, pica, resuelve.

## 4.5 Ingreso con OCR

Desde el celular, en el formulario de ingreso, se toma **foto a la cartilla de afiliación** y un script (Gemini) reconoce el texto y extrae **nombre y número de afiliación** sin teclear. La cartilla del IMSS tiene **layout fijo nacional**, lo que sube mucho el acierto (lee en coordenadas conocidas). Ángel conseguirá ese layout. **Regla de oro:** el residente siempre ve y corrige lo leído antes de guardar (el OCR no acierta al 100% con cartillas gastadas o mal iluminadas).

## 4.6 Control de hemoglobina posquirúrgico

La mayoría de posoperados lo lleva; es crítico en cirugía grande (fémur) para decidir alta o valorar transfusión; en hueso pequeño (radio, muñeca) no hay bronca. Se revisa al día siguiente de la cirugía. Valor muy bajo → **alerta roja "valorar transfusión"**.

## 4.7 Snapshot diario (valor legal)

El censo se modifica en vivo, pero al **cerrar el día** se guarda un **snapshot inmutable** (se maneja como bitácora "del 23 al 24 de enero"). **Corte a las 07:00 (hora de Mérida), antes del pase de visita**: la bitácora "del 23 al 24" cubre de las 07:00 del 23 a las 06:59 del 24, o sea, cómo cerró la guardia y cómo amanece el piso. El snapshot lo genera una tarea programada automática, sin que nadie pique nada. Sirve para consultar/reimprimir el censo de hace un año y buscar un paciente — tiene **valor legal**. Guardarse aunque sea en metadata. (Aclaración: "censo de ayer precargado" = el mismo censo sigue con los pacientes que quedaron; solo se mueve lo que cambió.)

## 4.8 Alta y egreso

Botón **"dar de alta"** egresa al paciente y lo quita del censo, con **botón de deshacer** por si fue error.

## 4.9 Registro de cirugías realizadas (apartado abajo del censo)

Formulario ágil post-cirugía, llenado por el médico/residente que entró: ¿se operó sí/no?, ¿cuánto sangró?, ¿paciente bien?, ¿qué cirugía se realizó?, quién operó.

**Feedback contra lo planeado:** la cirugía programada trae su plan (ej. "RAFI de radio con placa"). Al cerrar se pregunta **"¿fue la cirugía planeada?"**: Sí → se copia como realizada (dos segundos); No → se captura la que sí se hizo (ej. placa anatómica en T). Se imprime en el censo. Esto resuelve el 90% de los registros en un clic y da de regalo el indicador de brecha planeado-vs-realizado.

El censo muestra estadística del día: ingresos, egresos, cirugías realizadas, altas pendientes, camas de estancia prolongada.

## 4.10 Personalización, vistas e impresión

- **Layout editable:** agregar/quitar columnas con checkboxes (ej. ocultar edad y sexo para compactar), filtrar (sexo, edad, mayor estancia) y ordenar asc/desc.
- **Vistas guardadas** con nombre ("pase de visita", "para el jefe", "quirófano") que reacomodan el layout de un clic.
- **Vista tipo tarjeta** (un paciente a la vez) para el pase de visita en móvil, además de la tabla.
- **Encabezado con lo urgente del día:** cuántas cirugías hoy, cuántas verdes listas, cuántas en rojo en riesgo.
- **Entrega de guardia automática** en un botón: resumen del turno (ingresos, egresos, cirugías, graves, pendientes abiertos).
- **Alergias y anticoagulantes** siempre visibles con ícono rojo imposible de ignorar, aunque la columna esté oculta (seguridad + blindaje legal).
- **Registro silencioso de cambios:** quién ingresó/marcó lab/dio de alta y cuándo (trazabilidad legal).
- **Impresión como PDF limpio vectorizado** (no captura de pantalla), con corte del día y **membrete editable** (color, logo, nombre del servicio, responsable/jefe). Este motor se reaprovecha en toda la app.

## 4.11 Otras funciones del censo (aceptadas)

- Indicador de brecha planeado-vs-realizado.
- **Reingreso detectado por afiliación**: trae datos previos y lo marca como indicador (reingreso = indicador de complicación).
- **Alertas de tiempo por estado:** parpadeo si lleva demasiados días en "listo para alta" o "en evolución".
- Días de estancia comparados contra lo esperado por diagnóstico.

## 4.12 Interconsultas (dentro del alcance)

La solicitud oficial de interconsulta se sigue haciendo en PHEDS (manual). La plataforma lleva el **control y la estadística**, que PHEDS no da:
1. **Registro:** el residente registra la interconsulta sobre el paciente: servicio destino (medicina interna, cardiología, neumología, etc.), motivo breve, fecha de solicitud. Queda como pendiente del paciente (aparece en su burbujita).
2. **Contador:** desde la solicitud corre un contador de días sin respuesta, visible en el censo.
3. **Seguimiento diario automático:** cada día, en la bitácora, la plataforma pregunta sola sobre cada interconsulta abierta: **"¿Vino el interconsultante?"** → **Sí** (se cierra con la fecha) / **No** (sigue abierta y suma un día) / **No, y por qué** (motivo opcional). Un toque por interconsulta.
4. **Efecto en el semáforo:** si la interconsulta es la valoración prequirúrgica, al cerrarse con "sí vino" se palomea ese punto del checklist quirúrgico.
5. **Estadística:** tiempo promedio de respuesta por servicio, interconsultas sin respuesta y días-cama atribuibles a esperas de otros servicios. Sirve para demostrar que la estancia prolongada no siempre es culpa de ortopedia.

## 4.13 Pacientes graves, origen del ingreso y urgencias

- **Paciente grave:** bandera "grave" con motivo breve (ej. TCE sin resolver, politrauma, inestable). Los graves aparecen en una sección propia del censo, arriba de los pendientes (respeta el orden del pase de visita), y siempre van en la entrega de guardia. Un grave no puede quedar en verde para programar.
- **Origen del ingreso:** cada ingreso registra de dónde viene: urgencias, consulta externa (programado), traslado de otra unidad o reingreso. Alimenta ingresos por origen y el indicador de reingresos.
- **Urgencias:** registro rápido opcional de cada atención de ortopedia en urgencias (diagnóstico y si ingresó a piso o se fue). Da el conteo de atenciones de urgencias por día y turno.

## 4.14 Complicaciones (vigilancia)

Se registran como **eventos sobre el paciente**, en el cierre de cirugía o durante la evolución: infección de sitio quirúrgico (superficial o profunda), reintervención, reingreso a menos de 30 días (este lo detecta solo el sistema por afiliación), trombosis o embolia, y otra (texto libre). Cada evento lleva fecha y quién lo registró. Alimenta el censo de infecciones nosocomiales y la familia de calidad y seguridad del dashboard.

## 4.15 Fuera del censo (descartado y por qué)

- **Captura offline:** descartada para primera versión. Por experiencia con Spinus, el offline con múltiples residentes editando el mismo paciente trae conflictos de sincronización/sobrescritura muy complejos.
- **Modo pizarrón** para proyectar en junta: fuera por ahora.

---

# PARTE V — BLOQUE 2: QUIRÚRGICO (PROGRAMACIÓN)

## 5.1 Calendario con agenda

Estilo Google Calendar, para eventos quirúrgicos y ausentismos de médicos. Se **recicla el calendario de FullCalendar de Spinus** (ya sólido). Diferencia: en Spinus un evento es una cita; aquí un evento es una cirugía con su expediente de programación detrás, o un ausentismo.

## 5.2 Configuración del quirófano (adaptable por servicio)

- Número de quirófanos **configurable**. Dos turnos: matutino (inicia 8am) y vespertino (inicia 2pm).
- **Tiempos muertos:** 30–60 min de aseo de sala entre procedimientos y antes del cambio de turno.
- **Modelo simplificado de Ángel:** 2 cirugías por turno (máximo 3 si son pequeñas); una de alta complejidad ocupa turno completo. Raro que salgan >3 por turno en ortopedia.
- **No bloqueante** poner 4 cirugías o exceder el turno, pero la app **avisa** que quizá no alcancen a salir por los tiempos muertos.
- Contexto: ortopedia depende de material de proveedor externo, por eso en el hospital previo de Ángel no se colegiaba y tenía quirófano propio. Cirugía general y ginecología sí se colegian pero no dependen de material externo. La junta colegiada aplica según el hospital.

## 5.3 Cola única con doble flujo de entrada (crítico)

Dos buzones caen a **una sola cola de espera quirúrgica** (distinguibles por color/etiqueta "piso"/"externa"; **piso siempre pesa más**). Al final es el mismo quirófano.

**Flujo 1 — Piso:** del censo, los pacientes "listos para operar". Ángel prioriza por:
1. **Mayor estancia hospitalaria** (criterio principal de descarte).
2. Niños pequeños (les afecta mucho estar internados).
3. Adultos mayores que pueden complicarse.
(A criterio de quien programa.) Luego revisa disponibilidad de material. Programa hasta con 5 días de antelación, con movimientos entre días si falta quirófano o material.

**Flujo 2 — Consulta externa:** los médicos de consulta externa mandan programar cirugías de pacientes ambulatorios. Es un segundo flujo completo que Ángel equilibra contra el de piso.
- Lo llena **el propio médico**, vía **enlace público** (sin login): selecciona su propio nombre de una lista desplegable en cada programación. Así Ángel sabe de quién es cada paciente y saca estadística por médico (quién programa más/menos, quién trae más riesgos de trabajo). Es el truco que usaba en Google Forms, ahora integrado.
- **Campos del formulario:** número de afiliación, nombre, diagnóstico, edad, **si ya tiene valoración preoperatoria o no** (importantísimo), **tipo de incapacidad** (riesgo de trabajo / enfermedad general / prolongada o no) + **fecha de inicio de incapacidad** (alimenta el contador de los 100 días), prioridad.
- **Prioridad en externa:** 1) incapacitados por riesgo de trabajo y RT prolongado; 2) enfermedades generales; 3) ambulatorios no incapacitados. El médico puede pedir que uno sea prioritario.
- **Dos rutas del paciente de externa:** ambulatorio (entra y sale el mismo día: quiste sinovial, túnel del carpo, retiro de material, curación simple) o **ingreso al censo** (la mayoría: fracturas, incisión grande). El sistema contempla ambas: el día de la cirugía la app pregunta si ingresa a piso o es ambulatorio.

## 5.4 Campos de la programación quirúrgica (cierran el ciclo)

Nombre del paciente · diagnóstico · material a utilizar · turno quirúrgico · **médico que opera (nombre completo + matrícula)**. Cierra el ciclo: paciente + médico + diagnóstico + material.

## 5.5 Suspensiones con causa

Cuando una cirugía programada no se realiza, el formulario de cierre pregunta **"¿se suspendió?"** y despliega la causa en **5 grupos** (cada grupo apunta a un responsable distinto — munición política para el director):
1. **Material:** no llegó osteosíntesis, proveedor falló, incompleto.
2. **Paciente:** sin ayuno, descompensado, no suspendió anticoagulación, presión alta, se arrepintió.
3. **Valoración:** falta prequirúrgica, interna lo rechazó a última hora.
4. **Recursos del hospital:** sin quirófano, sin anestesiólogo, sin cama de recuperación, falta de insumos.
5. **Fuerza mayor:** urgencia que desplazó la programada.

- **Bandeja de suspendidas:** siempre visible, con la razón y **qué le falta a cada una** (esperando material/valoración); parpadea si lleva mucho. Desde ahí se **reprograma sin volver a llenar todo** — solo se agrega a la programación. La reprogramación NO es inmediata porque depende de resolver la causa.
- **Mapa de calor de suspensiones** (por día/causa): revela patrones (ej. "todos los lunes falla el material").
- Para externa: si se suspende, avisar (Telegram/correo) con **razón leve** y "acuda con su médico tratante para la reprogramación". *(Flujo aún por pensar; descartado marcar/avisar automáticamente al paciente de piso, porque genera inconformidad y falsas promesas.)*

## 5.6 Reloj de fractura de cadera

Al ingresar un paciente con fractura de cadera, arranca un **cronómetro visible** (ideal operar en 24–48h) que pasa a amarillo y rojo conforme se acerca al límite. **Activable/desactivable, pero encendido por default** (la protección de fábrica). En realidad es un "reloj de metas de tiempo" **configurable y reutilizable** por otros servicios. Empuja al paciente arriba en la cola y da el indicador "% de caderas operadas <48h" (de los más vigilados del mundo).

## 5.7 Catálogo de material de osteosíntesis (infraestructura clave)

El puente entre el lenguaje del médico y la clave con que cobra el proveedor.
- Cada material se rige por el **contrato anual del IMSS** y trae una **clave/código** con la que el proveedor cobra (no por nombre). Problema real: el traumatólogo conoce el nombre ("placa semitubular"), el catálogo usa el folio (ej. 00.02.3).
- **Plan:** precargar todo el catálogo de los contratos. El médico escribe en lenguaje ortopédico ("tornillo cortical") y la app **sugiere las opciones del catálogo que coinciden y él confirma** (no adivina, para no cobrar mal ni traer material equivocado). Imprime nombre + código; al proveedor se le manda ambos (a él le es más fácil buscar por código).
- **Plantillas por cirugía** (ej. tobillo = placa semitubular cód. X de N orificios + N tornillos corticales cód. Y) para selección rápida.
- **Actualización fácil** del catálogo cuando se renueva el contrato (drag & drop de documentos, o convertir a Markdown u otro formato que la app detecte y jale las tablas).
- **Ángel y Claude pulen el catálogo antes de subirlo** (hay nombres duplicados y claves distintas para el mismo equipo).

## 5.8 Confirmación de material con proveedor

Al programar y seleccionar el material, opción de **enviar el draft de programación al proveedor externo por correo** (Resend). El proveedor confirma qué tiene y qué no, idealmente vía checklist (feedback ida y vuelta). **Versión ligera recomendada:** enlace único por programación, sin cuenta (mismo truco del enlace público); el portal con login se pospone por complejidad. Cierra la causa #1 de suspensión al detectarla con días de anticipación: de reaccionar a prevenir.

## 5.9 Hoja por cirugía con QR y código de barras

Al programar, se imprime una **hoja por cirugía** (nombre del paciente, procedimiento, logos institucionales) que se anexa al expediente físico. Lleva:
- **QR** → el cirujano/residente lo escanea con el celular y cae directo en el formulario de conclusión de cirugía, **sin loguearse**. Es el funnel de mínima fricción: sale de operar, escanea, llena, cierra. (Blindaje sugerido, para después: QR válido solo el día de la cirugía o que caduque al cerrar el formulario.)
- **Código de barras** → el enfermero lo escanea (con lector barato en la compu de quirófano) para abrir/llenar su hoja de consumo.

## 5.10 Hoja de programación diaria (PDF, puente a PHEDS)

Reporte de las cirugías programadas con diagnóstico, cirugía planeada y material por paciente — todo lo necesario para llenar el formulario en PHEDS. Flujo: el jefe programa en la plataforma, exporta el PDF y se lo da al residente (por WhatsApp o físico) para que capture en PHEDS **copiando**. Es el puente manual, sin automatización — le quita al residente el trabajo de pensar y redactar, sin cruzar la línea legal.

## 5.11 Avisos al paciente

Al programar, se ofrece avisar por **Telegram** (preferido) o correo: recordatorio con fecha, ayuno e instrucciones. Telegram se prefiere sobre WhatsApp (cuya API es un lío: número de empresa, aprobación de Meta, plantillas). Trabajo social igual avisa; este es un extra que reduce suspensiones por paciente mal preparado.

## 5.12 Otras funciones del quirúrgico (aceptadas)

- Checklist "cirugía lista" ligado al material (rojo en el calendario si la osteosíntesis no está confirmada).
- Lista de espera quirúrgica histórica con antigüedad/días esperando (indicador de rezago).
- Tiempos reales de quirófano (hora de entrada y salida al cerrar; uso real vs programado).
- Equipo quirúrgico del día.
- **Estadísticas por cirujano** (importante): quién opera más, quién suspende más, quién tarda más, qué cirugías hace. La cirugía es responsabilidad del cirujano; de él quiere la estadística.
- Cirugías de urgencia fuera de programa (camino rápido, igual registradas para estadística).
- Vista de ocupación de quirófano (huecos libres de la semana).
- **Preferencias de material por cirujano guardadas en su dispositivo** (sin login; segundo plano). En vez de cuenta por cirujano (que chocaría con el enlace público y no se querrán loguear), el historial del propio celular/navegador recuerda el material que suele escoger. Pierde las preferencias si cambia de aparato — trueque aceptado para arrancar.

## 5.13 Descartado del quirúrgico (y por qué)

- **Devolución de material no usado:** el material suele quedar en resguardo, no hay problema.
- **Consentimiento informado:** ya lo genera PHEDS.
- **Marcar/avisar automáticamente al paciente tras suspensión:** genera inconformidad y falsas promesas (en stand-by, solo el caso leve de externa).
- **Trazabilidad de lotes de implantes:** fuera (los proveedores son informales, traen material sin etiquetar ni número de lote). Futura función.

---

# PARTE VI — BLOQUE 3: ADMINISTRATIVO

Carga casi toda del jefe.

## 6.1 Incapacidades prolongadas

- Una incapacidad (enfermedad general o riesgo de trabajo) que **sobrepasa 100 días** es foco rojo para la delegación, que manda correo a jefatura pidiendo causa y qué se hace (rendición de cuentas). Se tratan en el comité **COCOIT** (varias áreas del hospital proponen soluciones; ej. el jefe de imagen acelera un estudio saturado).
- **Lo que la plataforma NO puede:** el abatimiento vive en sistemas del seguro (correo institucional, expediente clínico, juntas presenciales) y en preparar un Excel con los casos. Fuera de alcance. (Lo que podría ayudar es IA tipo Claude en Chrome inspeccionando el expediente y preparando resumen + plan, pero eso es automatización aparte, no la plataforma.)
- **Lo que SÍ es factible, sin tocar sistemas del seguro:** con los campos del formulario de externa (tipo de incapacidad + fecha de inicio), la plataforma cuenta los días **naturales** que lleva incapacitado el paciente que espera cirugía, y **alerta al acercarse a los 100 días**, antes de que llegue el correo de la delegación. Sección de incapacitados prolongados que esperan cirugía. (Es el mismo dato que da prioridad en la cola: una captura, dos beneficios.)
- **Bitácora de acuerdos del COCOIT:** quién se comprometió a qué y para cuándo, para dar seguimiento en la siguiente junta.

## 6.2 Plantilla de médicos

- Agregar médicos (número variable). Por cada médico de base: **periodos vacacionales** (hasta 4 al año, de fecha a fecha, los da el depto de personal, se cargan con ~1 año de antelación), **días quirúrgicos asignados** (ej. "Dr. Ordaz opera martes y jueves, turno matutino"), días de consulta, turno.
- **Cruce con el calendario:** al programar a un médico en una fecha donde está de vacaciones, el calendario lo **impide/avisa** ("está de vacaciones, busca suplente").
- **Residentes:** se agregan solo para saber quién está de vacaciones (menos importante; se rigen aparte). Lo clave es la plantilla de médicos de base: saber quién cubre consultas y cuándo, y qué periodos requieren suplente.
- **Expediente del médico completo:** días quirúrgicos, vacaciones, estadística de cirugías/suspensiones/conflictos en un solo lugar.
- **Calendario maestro del servicio:** superpone cirugías, vacaciones, guardias, COCOIT.

## 6.3 Sistema de avisos (tipo Spinus)

La plataforma notifica cosas importantes próximas: "paciente lleva 80/90 días, se acerca a incapacidad prolongada", "Dr. X sale de vacaciones la próxima quincena, buscar suplencia" (el servicio se rige por **quincenas**). Los avisos van **dentro de la plataforma Y empujados por Telegram** (un solo bot para todo: avisos al jefe, avisos de cirugía al paciente). Es la pieza que hace que todo lo demás sirva: de nada vale calcular algo si nadie lo ve a tiempo.

## 6.4 Contratos y devengo (delicado — el jefe firma y responde)

Contratos de millones; en algunas clínicas el jefe es el responsable y firma.
- Los contratos se liberan ~febrero/marzo cada año. Ángel no tiene el contrato original pero le pasan **Exceles con clave, nombre y precio por pieza**. Un contrato aplica a **varios proveedores**.
- **Modelo:** por año fiscal, agregar proveedores; cada proveedor con sus contratos y su catálogo (cargado de los Exceles, pulidos antes). El Excel trae la cantidad contratada por año.
- **Captura de consumo:** en el formulario de cirugía realizada, sección "qué material se usó" que muestra lo preseleccionado; el médico confirma, ajusta cantidad o cambia. Da a Ángel el aproximado de devengo: cuánto queda del contrato, % avanzado, con **gráficas por periodo** (ej. febrero, marzo).
- **El devengo oficial lo lleva FINANZAS** del hospital, vía "hojas de consumo" (enfermería anota a mano → jefa de enfermeras → finanzas/almacén cotejan claves; el proveedor factura mensual). **La plataforma NO es la fuente de verdad**, pero **sí es la evidencia/respaldo** de Ángel si finanzas reclama que el contrato va en X%: no queda ciego. (Riesgo a vigilar: que alguien tome el estimado como dato oficial.)
- **Foto de la hoja de consumo de enfermería** en el formulario de compleción → cada cirugía queda con su archivo probatorio fechado, para cotejar si hay que hacer cuentas.
- **Alimentador principal del devengo: el MÉDICO** (no enfermería). Ángel no tiene injerencia sobre enfermería y no puede dejar algo tan delicado en sus manos. Por eso cero fricción aquí es crítico, y Ángel debe adiestrar a la plantilla.
- **Alerta prioritaria:** si una cirugía programada ya pasó y no se registró como suspendida ni completada → avisa a Ángel (falta el feedback del médico) para exigir que llenen el formulario.
- Ángel pedirá los **números de los médicos de base** para alertas por Telegram.

## 6.5 Módulo de enfermería (dejar construido aunque quizá no se use)

Permitir que enfermería llene la hoja de consumo en la plataforma, con el material ya precargado, e imprima el **formato oficial** (hoy es a mano, no controlada por ninguna plataforma; si se les da compu + impresora y es rápido y sin errores, lo preferirán). Requiere una computadora en quirófano. Permite normalizar/cotejar contra lo del médico. En el formulario del médico, opción que indique que el enfermero llenará la hoja. Secundario, porque el alimentador principal es el médico.

## 6.6 Conflictos con pacientes (la parte más pesada: >80% del día de Ángel)

Lo que más tiempo le comía: toda la planeación y programación la hacía **fuera de horario** porque el día se le iba en conflictos. "Todo mundo manda a jefatura" (peleas con médicos, negativas de incapacidad, suspensiones, caídas…), con colas enormes de pacientes uno tras otro. Matiz: lo legítimo para jefatura es la gestión de agenda (paciente programado que lleva meses sin operarse, porque jefatura lleva la agenda, no el médico); lo que NO debería llegar es el médico que, por flojera, manda al paciente con el jefe ("jefatura no me deja darte incapacidad, ve con el jefe").

Tres capas:

**a) Canal de autoconsulta / desvío.** El paciente consulta por afiliación en qué va su cirugía (dato que ya está en la plataforma), sin pisar la puerta. Encoge la cola sola. No es buzón de quejas, es ventanilla de autoconsulta.

**b) Funnel hacia jefatura.** Formulario: "¿por qué viene?" (fecha de cirugía / conflicto / etc.). Si es conflicto, describe el problema y **selecciona de la plantilla al médico** con quien lo tuvo. → De regalo: **estadística de conflictos por médico** (al cabo de meses, Ángel ve qué médico genera la mayoría de las quejas).
- **Candado disuasivo:** registro con CURP, afiliación, nombre/dirección. No un candado grande — un **freno psicológico** para que piensen dos veces antes de escribir basura, al quedar identificados.
- **Documento de doble intención:** se genera un documento impreso con nombre rimbombante ("formato para mejorar la calidad de atención al paciente") que da al paciente **sensación de ser escuchado** y respaldo, y a la vez **disciplina al médico** que delega por flojera (sabe que queda evidencia escrita). **Recomendación legal:** el texto debe decir "registrado y en seguimiento", **nunca** prometer o insinuar un resultado — si no, el mismo documento se voltea como evidencia en una queja.

**c) Sistema de turnos tipo aeropuerto.** *(Especificado y listo para construir. Como es lo que más va a usar Ángel a diario, se valida con él en uso real antes de darlo por cerrado: se pule sobre lo construido, no se rediseña.)*
- Sin fichas prioritarias; **orden de llegada** (adelantar a los rápidos sería injusto y generaría conflicto).
- Toma de turno por **QR** (celular) o **tablet** en el lugar. **Tele afuera** que llama "paciente que sigue: fulano / en atención".
- El **tipo de ficha** (viene a pelear vs. algo rápido) **no** se muestra en la tele pública, pero **sí** lo ve Ángel en su panel, con la hora de llegada, para decidir a quién pasar de un vistazo.
- **Lo más automático posible** (Ángel a veces trae mucho en la cabeza y olvida picar botones):
  - **Botón único grande** "siguiente paciente" (cierra al anterior y llama al siguiente en un gesto).
  - **Flash visual "¿sigues aquí?"** si lleva mucho sin avanzar — **sin sonido** (el sonido repetido lo distrae).
  - **Cierre automático suave:** si pasa al siguiente sin marcar nada del anterior, lo cierra solo, no se atora.
- **Turnos limitados** por horario y/o cupo diario: Ángel define la ventana de atención y el cupo; al llegar al límite, se corta y no se agendan más turnos hasta el día siguiente. Es lo que le pone un tope a lo que le comía el día.
- Al cerrar: la tele muestra **"por hoy ya no hay citas"** + **QR de autoservicio** para consultar fecha o preguntar sin cita.
- **Válvula manual (confirmada):** solo Ángel, desde su panel, puede meter un turno **fuera de cupo** o fuera de horario para un urgente legítimo (ej. posoperado complicándose). Queda marcado como "urgente fuera de cupo" en el registro y la estadística. Los pacientes no pueden pedirlo.
- **Flujo completo del turno, de punta a punta:**
  1. El paciente escanea el QR de la entrada (o usa la tablet), pone afiliación + CURP y elige por qué viene: fecha de cirugía, duda, conflicto u otro. Si es conflicto, describe el problema y elige al médico de la plantilla.
  2. Si su asunto lo resuelve la autoconsulta (ej. su fecha probable de cirugía ya está en el sistema), se le muestra la respuesta y se le ofrece igual sacar turno si la quiere.
  3. Si hay cupo y horario abierto, recibe su número de turno en pantalla y la hora estimada (según los que van antes). Si no, ve "por hoy ya no hay turnos" y la opción de autoservicio.
  4. La tele de afuera muestra solo el número o nombre del turno en atención y los siguientes. Nunca el motivo.
  5. Ángel ve su panel: la lista en orden de llegada, con hora de llegada, tiempo esperando y el tipo de asunto (conflicto, fecha, duda) con un ícono de color. Si es conflicto, ve el texto y el médico señalado antes de que el paciente entre.
  6. Con el botón grande llama al siguiente. El anterior se cierra solo. Al cerrar puede marcar en un toque cómo quedó: resuelto, pendiente o canalizado.
  7. Si es conflicto, al cerrarse se genera el documento "registrado y en seguimiento" para el paciente, ligado a su expediente y a la estadística del médico.
  8. Si Ángel pasa 20 minutos sin avanzar habiendo gente esperando, su pantalla parpadea "¿sigues aquí?", sin sonido.
  9. Al terminar el día, los turnos no atendidos se cierran como "no atendido por cierre" y ese paciente puede volver al día siguiente o usar el autoservicio.
- **Configuración del jefe:** días y horario de atención, cupo diario y el texto de la tele.
- **Estadística:** atendidos por día, tiempo de espera, tiempo por paciente, horas de saturación, proporción por tipo de asunto, y conflictos por médico.

## 6.7 Pendientes de jefatura / reportes

- Los correos de **Outlook NO se integran** (fuera de alcance; se manejan aparte).
- Sí la **estadística del servicio**, que quita mucho tiempo: sacar concentrados de la plataforma con un clic (la autoridad pide censos en Exceles malísimos, con funciones mal programadas).
- **Reportes para arrancar:** censo de estancia prolongada (filtro: >7 días, definición IMSS — seguro lo piden), productividad del servicio, procedimientos mensuales, censo de infecciones nosocomiales. Se agregan sobre la marcha porque la autoridad cambia lo que pide.
- **Exportar ya acomodado en la plantilla/formato oficial** que pide la autoridad (no solo limpio).
- **Informes de programación** imprimibles (próximos 5 días / el mes): días, horarios, nombre de pacientes, afiliación.
- **Recomendación:** reportes **configurables por Ángel** (qué columnas, qué filtro), no fijos en código, porque la autoridad cambia lo que pide.
- Clave: estos reportes no son trabajo nuevo, son **cosecha** de lo ya capturado. Captura una vez, reporta mil veces.

## 6.8 Dashboard estadístico (tablero del director + operativo)

Dos vistas sobre los mismos datos: **ejecutiva** (limpia, semáforos y tendencias, para enseñar al director) y **operativa** (detalle para que Ángel actúe). Indicadores en **4 familias**:
1. **Eficiencia quirúrgica:** ocupación de quirófano, realizadas vs programadas, tasa de suspensión y causas, % cadera <48h.
2. **Flujo de pacientes:** días de estancia, estancia prolongada, altas efectivas antes de 10, rotación de camas.
3. **Calidad y seguridad:** infecciones nosocomiales, reintervenciones, reingresos a 30 días.
4. **Productividad por médico:** top del mes, cirugías/suspensiones/conflictos por cirujano.

- Principio: **cada gráfica responde una pregunta real**, no adorna.
- **Comparador de periodos** (mes vs mes, vs año pasado): evidencia dura de mejora ("bajamos suspensiones 30% desde que entré").
- **Metas del servicio** configurables (ej. estancia promedio a 5 días, suspensiones <10%) con avance medido.
- **Alertas** que avisan cuando un indicador se sale de rango antes de que lo note supervisión.
- **Proyecciones de cirugías a futuro: APAGADAS** hasta tener ~6–12 meses de datos reales (con pocos datos la proyección es poco confiable y peligrosa si el director la toma como promesa).
- **Highlights** tipo "top médico del mes".

## 6.9 Blindaje, continuidad y respaldo

- **Carpeta de respaldo legal por caso:** documento firmado del paciente, foto de hoja de consumo, notas — todo junto y fechado, para si escala a Contraloría.
- **Registro de quién vio/tocó qué** (datos sensibles + firma del jefe).
- **Historial de versiones de censos y reportes:** ver cómo estaba un reporte cuando se mandó, aunque los datos cambien después ("tú reportaste X" → enseñas exactamente lo que mandaste ese día).
- **Respaldo automático periódico** de todo (devengo, conflictos, censos con valor legal).
- **Modo entrega de jefatura:** paquete que arma solo el estado actual, pendientes abiertos, contratos vigentes, conflictos sin cerrar — para quien reciba el servicio cuando Ángel se vaya al de Especialidades. La moneda de cambio hecha realidad.
- **Línea de tiempo del paciente** (ingreso → interconsultas → cirugía → complicaciones → alta) para quejas/revisiones.
- **Modo "junta rápida":** una pantalla armada sola con pendientes calientes, números del mes y casos en rojo, para llevar a comité o con el director sin preparar nada la noche anterior.

---

# PARTE VII — BLOQUE 4: INDICADORES (encaminado, a falta del manual)

- **Fuente:** el **manual operativo/metodológico del IMSS** (indicadores "Kaizen"). Ángel lo pasará y dirá específicamente qué aplica. Las fórmulas **ya vienen en el manual** (no se inventan).
- **Diferenciar bien segundo vs tercer nivel** — no son los mismos indicadores, y reportar los de tercer nivel en un hospital de segundo sería comprometerse a metas que no tocan. **Ticul es segundo nivel.**
- **Dos tipos en la plataforma:**
  - **a) Automáticos:** se calculan solos de los datos capturados.
  - **b) Calculadoras:** Ángel mete a mano los datos que consiga por fuera (hay indicadores cuyo dato no tendremos, ej. los de consulta externa). Con ambos arma el **reporte completo** que le piden en junta directiva.
- **Método de trabajo con el manual:** indicador por indicador, definir (1) definición exacta, (2) fórmula, (3) de qué dato crudo sale. Si para calcular uno falta captura, se ajusta la captura. Conforme la plataforma capture más con el tiempo, algunos indicadores manuales se vuelven automáticos. Empiezas con calculadora, terminas con cálculo automático.

---

# PARTE VIII — ELEMENTOS TRANSVERSALES

## 8.1 Formatos imprimibles (un solo motor de PDF)

Membrete editable, reaprovechado en: censo · hoja de programación quirúrgica diaria · hoja por cirugía (QR + código de barras) · documento de conflicto · reportes/concentrados de indicadores · informes de programación. Irán saliendo más sobre la marcha.

## 8.2 Integraciones

- **Telegram** (bot propio en Railway): avisos al jefe, avisos de cirugía al paciente, canal de conflictos.
- **OCR** de cartilla de afiliación (Gemini, layout fijo).
- **QR / código de barras** para acceso sin login a formularios.
- **Correo** a proveedores (Resend): draft de material + confirmación por enlace único.

## 8.3 Fuera de alcance (primera versión) / futuras

Submit automático a PHEDS (prohibido) · notas de evolución · captura offline · trazabilidad de lotes de implantes · integración de Outlook · cuentas/login por cirujano · modo pizarrón · automatización del abatimiento de incapacidades · portal de proveedor con login (va versión ligera por enlace).

---

# PARTE IX — PENDIENTES DE ÁNGEL (insumos que la obra necesita)

1. **Layout de la cartilla** de afiliación (para el OCR).
2. **Catálogo(s) de osteosíntesis** de los contratos (para pulir juntos antes de subir).
3. **Manual operativo del IMSS** (indicadores; diferenciar 2º nivel).
4. **Censo/bitácora real** suyo (con datos de prueba) para guiar la construcción.
5. **Números de los médicos de base** (alertas por Telegram).
6. **Registro de autoría** (INDAUTOR) — antes de entregar el código.
7. **Crear el repo en GitHub** (prerrequisito para que arranque la construcción).
8. Llenar la **tabla de días de estancia esperados por diagnóstico** desde la pantalla de configuración (mientras tanto rige el default de 7 días).

---

# PARTE X — SIGUIENTES PASOS

1. Ángel crea el repo en GitHub.
2. Fable 5.2 (orquestador maestro) audita este plan + el plan de construcción, con "ultracode".
3. Fable platica resultados con Ángel; Ángel autoriza decisiones y correcciones.
4. Fable despliega los equipos de agentes (escritores Opus 5.5) por fases.
5. Construcción: Fase 0 (cimiento) → Fase 1 (censo) → Fase 2 (quirúrgico + administrativo en paralelo) → Fase 3 (indicadores/dashboard) → integración.

---

# PARTE XI — DECISIONES CERRADAS, PARÁMETROS Y DEFAULTS TÉCNICOS

> Para el equipo que construye: **todo lo de esta parte está decidido.** No se vuelve a preguntar. Si algo de aquí choca con otra parte del documento, **manda esta parte**.

## 11.1 Decisiones de Ángel (cerradas el 27-nov-2026)

| Tema | Decisión |
|---|---|
| Usuarios desde el día uno | Jefe (admin con login) + residentes + médicos de base. Roles finos después. |
| Identificación de residentes y médicos | **Eligen su nombre de una lista**, sin contraseña ni PIN. |
| Corte del censo (snapshot) | **07:00 hora de Mérida**, automático. Bitácora "del día X al X+1" = 07:00 a 06:59. |
| Umbrales clínicos | **Configurables** desde una pantalla del jefe, con los defaults de 11.3. |
| Sistema de turnos | Especificado completo (§6.6c). Válvula manual: **solo el jefe** cuela urgentes fuera de cupo/horario, marcados como tales. |
| Hospedaje | Vercel + Supabase Pro desde ya. (Anula la nota antigua de "uso local únicamente".) |
| Desarrollo | Datos de prueba falsos (nombres, afiliaciones, diagnósticos). |

**Consecuencia aceptada de elegir nombre de lista:** la trazabilidad es **declarativa** (registra quién *dice* que hizo algo; cualquiera podría elegir otro nombre). Se acepta por el axioma del mínimo esfuerzo. Mitigación técnica obligatoria: cada registro guarda además **fecha y hora exactas, dispositivo/navegador y la sesión de origen**, para reconstruir quién lo hizo si hay disputa. El nombre elegido se recuerda en ese dispositivo para no volver a escogerlo cada vez.

## 11.2 Acceso y seguridad (defaults técnicos)

- **Jefe:** login real con Supabase Auth (correo + contraseña). Única cuenta con acceso a configuración, catálogo, contratos, reportes y dashboard.
- **Enlaces públicos y QR:** cada servicio tiene un **enlace secreto** (token largo imposible de adivinar). Quien no tenga el enlace no entra. El jefe puede **regenerarlo** desde configuración si se filtra, y el anterior deja de servir.
- **QR de cada hoja de cirugía:** abre solo el formulario de cierre de esa cirugía; queda inválido cuando el formulario se cierra.
- **Proveedores:** enlace único por programación, solo para palomear material; caduca al responder o a los 7 días.
- **Pacientes (canal de conflictos y autoconsulta):** sin cuenta; se identifican con afiliación + CURP. Solo pueden ver lo propio (fecha probable de cirugía, estado) y registrar su asunto.
- **Datos sensibles:** RLS en Supabase en todas las tablas; nada de datos de pacientes en URLs.

## 11.3 Umbrales clínicos (defaults, todos editables)

| Parámetro | Default |
|---|---|
| Hb mínima para cirugía programada | **10 g/dL** (por debajo: marca "no operable", no bloquea) |
| Hb crítica posquirúrgica (alerta "valorar transfusión") | **< 8 g/dL** |
| Tiempo de protrombina | **≤ 12 s** (o INR ≤ 1.5) |
| TTPa | **≤ 35 s** |
| Plaquetas | **≥ 100,000/µL** |
| Edad que exige valoración prequirúrgica | **> 45 años** (o cualquier comorbilidad marcada) |
| Cirugías que generan control de Hb posquirúrgico | Fémur, cadera, pelvis, columna, tibia (lista editable) |
| Estancia prolongada | **> 7 días** (definición IMSS) |
| Días de estancia esperados por diagnóstico | Tabla editable; si un diagnóstico no la tiene, **7 días** |
| Alerta "listo para alta" sin egreso | **> 1 día** |
| Alerta "en evolución" | **> 3 días** |
| Reloj de cadera | Amarillo a las **24 h**, rojo a las **48 h** |
| Incapacidad | Avisos a los **80 y 90 días**; prolongada a los **100** (días naturales) |
| Suspendida sin reprogramar (parpadeo en bandeja) | **> 7 días** |
| Cirugía programada sin cierre | Alerta prioritaria a las **24 h** de la fecha programada |
| Interconsulta sin respuesta (alerta) | **> 2 días** |
| Turnos: aviso visual "¿sigues aquí?" | **20 min** sin avanzar |
| Quirófano: cirugías por turno sin aviso | **2** (aviso desde la 3.ª pequeña o 4.ª cualquiera) |
| Tiempo muerto entre cirugías | **45 min** (rango 30–60) |
| Turnos quirúrgicos | Matutino **08:00**, vespertino **14:00** |

## 11.4 Arquitectura de datos (defaults técnicos)

- **Multi-unidad y multi-servicio desde el día uno:** todas las tablas llevan `unidad_id` y `servicio_id`. Ortopedia de Ticul es el primer registro. Cuesta casi nada hoy y es lo que permite regalarlo a otras unidades y servicios sin rehacerlo.
- **Clave natural del paciente:** número de afiliación (con su agregado). Es lo que usan el OCR, la detección de reingresos y Telegram.
- **Médicos:** clave por matrícula.
- **Zona horaria:** America/Merida en toda la lógica de cortes, relojes y alertas.
- **Idioma:** interfaz 100% en español.
- **Tareas programadas (cron):** snapshot de las 07:00, cálculo de alertas y contadores, recordatorios de seguimiento de interconsultas, respaldo diario.
- **Respaldo:** recuperación a un punto en el tiempo de Supabase Pro + exportación diaria de los snapshots y la evidencia legal a Storage.
- **Inmutabilidad:** snapshots, versiones de reportes y log de cambios se escriben una vez y no se editan ni borran (solo el jefe puede anotar correcciones, que quedan como registro nuevo).

## 11.5 Telegram (defaults técnicos)

- **Médicos:** el jefe registra el usuario o número de Telegram en la ficha del médico; el médico abre el bot una vez y queda ligado.
- **Pacientes:** abren el bot, mandan afiliación + CURP; si existen en la plataforma (censo o cola quirúrgica), su chat queda ligado. Sin coincidencia, el bot no responde datos.
- **Qué manda el bot:** avisos al jefe, recordatorios a médicos (cierres pendientes), aviso de cirugía al paciente y respuestas de autoconsulta. Nunca manda datos clínicos detallados, solo fechas y estados.

## 11.6 Lo único que sigue abierto (a propósito)

1. **Indicadores del manual:** se aterrizan cuando Ángel entregue el manual (Bloque 4). Mientras tanto se construye el motor (calculados + calculadoras) y las 4 familias del dashboard.
2. **Insumos de Ángel** (Parte IX): layout de cartilla, catálogo, censo de muestra, números de Telegram.

---

*Documento vivo — se actualiza conforme avance. El "cómo" de la construcción (equipos, ramas, fases) vive en el Plan de construcción multiagéntico.*
