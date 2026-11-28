# Especificación del Bloque Administrativo — todo lo que se habló

**Plataforma de gestión de ortopedia (Ticul)** · Dr. Ángel M. Ancona Pérez · 27-nov-2026

Cada punto lleva su origen:
- **[Ángel]** lo dijiste tú.
- **[Aceptada]** lo propuso Claude y tú lo aceptaste.
- **[Decidido 27-nov]** lo escogiste al final, al cerrar el plan.
- **[Claude]** default o agregado de Claude que tú no dijiste (confirmar o ajustar).
- **[No se habló]** hueco real; requiere tu decisión.

---

## 1. Incapacidades prolongadas

- **[Ángel]** Una incapacidad, de enfermedad general o de riesgo de trabajo, que **sobrepasa los 100 días** "es como un foco rojo para la delegación".
- **[Ángel]** Cuando la delegación la detecta, manda un correo a jefatura preguntando la causa y qué se está haciendo para resolverla, "como una rendición de cuentas".
- **[Ángel]** Se trata en el comité **COCOIT**: se juntan administrativos de varias áreas del hospital y proponen soluciones. Ejemplo: si un estudio de imagen está atorado porque la agenda está saturada, el jefe de imagen dice "denme el caso, yo voy a ver que se acelere".
- **[Ángel]** Para el COCOIT preparas un Excel con los casos que te mandan, y revisas cada caso y las notas del médico de base.
- **[Ángel]** Ese flujo vive en sistemas del seguro: correo institucional, expediente clínico y juntas presenciales. Tu conclusión: "probablemente la plataforma no serviría de mucho" ahí.
- **[Ángel]** Lo que podría ayudar es otra cosa: IA con Claude en Chrome que revise el expediente y prepare un resumen y un plan de acción. Eso queda fuera de la plataforma.
- **[Aceptada]** La plataforma lleva la cuenta de los días de incapacidad y avisa antes de que llegue el correo de la delegación.
- **[Ángel]** Cómo: en el formulario de consulta externa, al programar, se elige riesgo de trabajo o enfermedad general y se pone la **fecha de inicio de la incapacidad**. Con eso se saca la cuenta de los días que lleva incapacitado.
- **[Ángel]** "Las incapacidades son días naturales".
- **[Ángel]** Un apartado de incapacitados prolongados, con los pacientes que esperan cirugía y "se acercan a los problemas".
- **[Ángel]** Ejemplos de aviso que diste: "tal paciente se acerca a incapacidad prolongada, lleva 90 días. O lleva 80 días".
- **[Aceptada]** Bitácora de acuerdos del COCOIT: quién se comprometió a qué y para cuándo.
- **[No se habló]** Qué campos lleva cada acuerdo del COCOIT y si el Excel del COCOIT sale de la plataforma.

## 2. Plantilla de médicos

- **[Ángel]** Opción de **agregar médico**, porque no sabes cuántos va a tener la plantilla.
- **[Ángel]** Por cada médico de base:
  - **Periodos vacacionales**. El departamento de personal te los da con casi un año de antelación, de qué fecha a qué fecha. Son **máximo cuatro** al año.
  - **Días quirúrgicos asignados**. Ejemplo: "el doctor Ordaz opera los martes y los jueves, en el turno matutino".
  - **Días de consulta**.
  - **Turno**.
  - **Nombre completo y matrícula**, que van en cada programación.
- **[Ángel]** Al programar a un médico en una fecha de vacaciones, el calendario te dice: "no, cabrón, el doctor Ordaz está de vacaciones estas fechas, ya no lo puedes programar". Entonces buscas suplente.
- **[Ángel]** Lo importante de la plantilla es saber quién te cubre consultas y cuándo, y en qué periodos del año tienes que pedir suplente.
- **[Ángel]** Ejemplo de recordatorio: "el doctor fulano se va tal día… buscar suplencia para tal periodo".
- **[Ángel]** A los residentes se les agrega "nomás para saber" quién está de vacaciones. "No es muy necesario"; lo importante son los médicos de base.
- **[Aceptada]** Expediente del médico: días quirúrgicos, vacaciones y su estadística de cirugías, suspensiones y conflictos, todo junto.
- **[Aceptada]** Calendario maestro del servicio, que encima cirugías, vacaciones, guardias y COCOIT.
- **[No se habló]** Otros ausentismos además de las vacaciones (licencias, incapacidades del médico, cursos), cómo se registran las guardias y qué campos lleva la ficha del residente.

## 3. Sistema de avisos

- **[Ángel]** La plataforma tiene que tener "un sistema de avisos similar al de Spinus" para cosas importantes que van a suceder.
- **[Ángel]** Ejemplos que diste: un paciente que se acerca a incapacidad prolongada, o "la siguiente quincena sale de vacaciones el doctor fulano".
- **[Ángel]** El servicio "se rige por quincenas".
- **[Ángel]** Los avisos llegan **también por Telegram**.
- **[Ángel]** Vas a pedir los números de los médicos de base para agregarlos a Telegram y mandarles alertas de la plataforma.
- **[No se habló]** La lista completa de avisos, quién recibe cada uno y con cuánta anticipación.

## 4. Contratos y devengo

- **[Ángel]** Los contratos del seguro se liberan más o menos en **febrero o marzo** de cada año.
- **[Ángel]** El contrato original no lo tienes, pero te pasan los **Exceles** con la **clave** del material, el **nombre** y el **precio por pieza**.
- **[Ángel]** Un contrato aplica a varios proveedores, no a uno solo.
- **[Ángel]** Por año fiscal se agregan proveedores, se suben sus contratos y se carga su catálogo desde los Exceles, pulidos antes por los dos. Ejemplo: "el proveedor amarillo tiene tal y tal contrato, y aquí están los materiales con las claves".
- **[Ángel]** El Excel del contrato ya trae la **cantidad por año**.
- **[Ángel]** En el formulario de cirugía realizada se agrega una parte de **qué material se utilizó**. Muestra lo que se seleccionó antes de la cirugía, y el médico dice si usó eso, en qué cantidad, o lo cambia.
- **[Ángel]** Eso te da un aproximado de tu devengo: cuánto queda del contrato y qué porcentaje lleva.
- **[Ángel]** Gráficas de devengo por mes (febrero, marzo…), de cómo va bajando el contrato y cuánto queda.
- **[Ángel]** El devengo oficial lo lleva **finanzas**, con las **hojas de consumo**:
  - Enfermería anota a mano el material en la hoja.
  - La hoja pasa a la jefa de enfermeras.
  - De ahí a finanzas y almacén, que la cotejan con las claves.
  - Finanzas le escribe al proveedor y el proveedor mete su factura.
  - El proveedor factura **mensual** por las cirugías hechas, no por procedimiento.
- **[Ángel]** En algunas clínicas el devengo lo lleva el jefe, porque es el responsable del contrato y lo firma: "son contratos de millones de pesos. Si algo sale mal, se chingan al jefe".
- **[Ángel]** La plataforma no es la fuente de verdad. Pero si finanzas dice "el contrato va en 90%" o hay un problema que te quieren cargar, "esa es mi evidencia y ese es mi respaldo".
- **[Ángel]** Dependes de los médicos que operan: "sin ese feedback yo no sé cuánto se está gastando". Por eso, cero fricción, y vas a adiestrar a tu plantilla para que lo llene.
- **[Ángel]** **Alerta prioritaria**: si una cirugía programada ya pasó y no se registró ni como suspendida ni como completada, te llega un aviso para pedirle al médico que llene el formulario.
- **[Ángel]** En el formulario de compleción se sube la **foto de la hoja de consumo de enfermería**, para cotejar cada cirugía con su hoja si hay que hacer cuentas.
- **[Claude]** La alerta se dispara a las 24 horas de la fecha programada.
- **[No se habló]** Si las cantidades del contrato se llevan por pieza o por clave, si se maneja IVA, qué pasa al iniciar un año fiscal nuevo (si arrastra o arranca en cero), si hay aviso cuando un contrato se está agotando, y el formato exacto de los Exceles (lo vas a entregar).

## 5. Módulo de enfermería

- **[Ángel]** Integrar a enfermería: que llene su **hoja de consumo** en la plataforma, por cirugía, y la **imprima con el formato oficial**.
- **[Ángel]** Hoy es un formato a mano que ninguna plataforma controla. Si les das una computadora con impresora, el material ya precargado y lo llenan rápido y sin errores, "a huevo que lo va a querer hacer así".
- **[Ángel]** Hace falta poner una computadora en quirófano.
- **[Ángel]** "Puede que no lo usen, pero lo quiero dejar construido".
- **[Ángel]** En el formulario del médico, una opción que diga que el enfermero va a llenar la hoja de consumo.
- **[Ángel]** La idea es corroborar o normalizar lo que llena el médico contra lo que llena enfermería.
- **[Ángel]** El enfermero abre su hoja escaneando el código de barras de la hoja de la cirugía.
- **[Ángel]** **Decisión: el principal alimentador del devengo es el médico.** No tienes injerencia en enfermería, y "si no lo hacen o lo hacen mal… se va a afectar mi estadística". Rechazaste que enfermería capture y el médico solo valide.
- **[No se habló]** Cómo se cotejan las dos capturas y qué pasa cuando no coinciden, y el formato oficial de la hoja de consumo (insumo).

## 6. Conflictos con pacientes

### 6.1 El problema

- **[Ángel]** Es lo que más tiempo te comía: más del 80% de tu jornada. Todo lo de programación lo hacías fuera de horario.
- **[Ángel]** "Todo mundo manda a jefatura": que el médico se peleó, que no le quieren dar incapacidad, que se suspendió, que se cayó. Se hacían colas inmensas.
- **[Ángel]** Lo legítimo para jefatura es, por ejemplo, el paciente programado que pasa meses sin operarse, porque la agenda la lleva jefatura y no el médico.
- **[Ángel]** Lo que no debería llegar es el médico que, por no pelearse, le dice al paciente "es que no te pueden dar incapacidad porque jefatura no me deja, vete con el jefe".

### 6.2 Canal de acceso a jefatura

- **[Ángel]** Un canal para que los pacientes lleguen a jefatura por Telegram o con enlaces de la plataforma.
- **[Ángel]** Ahí se resuelven cosas como "cuándo me voy a operar" o "quiero una fecha probable", "sin siquiera tener que hablar con él".
- **[Ángel]** El que sí quiere hablar con el jefe saca turno o se le da cita.
- **[Ángel]** Un candado: "no cualquier paciente debe tener acceso". Si el enlace se corre, "cualquier pendejo va a empezar a mandar mierda". Tiene que ser un candado "no tan grande", algo para que el paciente piense dos veces antes de escribir.
- **[Ángel]** El candado es un registro con **CURP, número de afiliación, nombre completo y dirección**.
- **[Decidido 27-nov]** El paciente se identifica con afiliación y CURP.
- **[No se habló]** Qué responde exactamente la autoconsulta en cada caso, y si la dirección sigue siendo obligatoria.

### 6.3 Funnel y documento

- **[Ángel]** El formulario pregunta "¿por qué situación viene usted?": fecha de cirugía, conflicto u otra cosa.
- **[Ángel]** Si es conflicto, el paciente escribe cuál es el problema y **selecciona de la plantilla al médico** con el que lo tuvo.
- **[Ángel]** Se genera un **documento** que el paciente se lleva impreso como respaldo, para que "sienta que está siendo escuchado".
- **[Ángel]** Con un nombre rimbombante, tipo "formato para mejorar la calidad de atención al paciente", que suene a que el paciente tiene la razón "aunque no sea".
- **[Ángel]** Doble intención: también le sirve al médico de base para saber que hay un papel y que el paciente lo puede presentar en la instancia que corresponda. Así deja de mandarte pacientes por flojera y resuelve sus conflictos de manera asertiva.
- **[Claude]** Recomendación: que el texto diga "registrado y en seguimiento" y nunca prometa un resultado. No contestaste a esto.
- **[Claude]** Estadística de conflictos por médico, que sale sola porque el paciente elige al médico.
- **[No se habló]** El texto exacto del documento, quién lo imprime (paciente, tablet o jefe) y en qué momento.

### 6.4 Sistema de turnos tipo aeropuerto

- **[Ángel]** Un sistema de turnos para la jefatura: que el paciente saque ficha y que afuera haya una tele que diga "siguiente paciente, fulano de tal", controlada desde la app.
- **[Ángel]** No hace falta que haya fichas prioritarias.
- **[Ángel]** Lo ideal es pasar conforme van llegando. Si pasas solo a los rápidos y hay gente que lleva mucho esperando, "no sería justo y habría conflicto".
- **[Ángel]** Sí quieres ver para qué viene cada uno (a pelear o algo rápido) para decidir a quién pasar, pero eso **no se muestra en la tele**.
- **[Ángel]** En tu pantalla ves las horas en que llegaron, por qué vienen "con un vistazo rápido", y tú decides quién pasa.
- **[Ángel]** El turno se pide escaneando un **QR** con el celular. Para quien no traiga celular hay una **tablet** ahí.
- **[Ángel]** La tele de afuera dice quién sigue y quién está "en atención".
- **[Ángel]** "Tiene que estar bien pulido" y "lo más automático posible": a veces traes muchas cosas en la cabeza y se te olvida picar "pasar" o "atendiendo".
- **[Aceptada]** Un **botón grande** y único de "siguiente paciente".
- **[Aceptada]** Un aviso de "¿sigues aquí?" si llevas mucho rato sin avanzar.
- **[Ángel]** Ese aviso es un **flash en la pantalla, sin sonido**, porque si suena y suena te distrae.
- **[Ángel]** **Turnos limitados por horario y por día**: "de tal hora a tal hora es la atención de pacientes, no más, tantos pacientes". Al llegar al cupo o a la hora, se corta hasta el día siguiente. "Si yo no me organizo con los tiempos, no me da tiempo de hacer nada".
- **[Ángel]** Cuando se acaban las fichas, la tele dice "por hoy ya no hay citas", pero da opciones: "¿deseas otra cosa?, ¿vienes por una fecha?, ¿quieres preguntar algo?", con un enlace o un QR. Pueden ser cosas que el sistema responde solo, sin cita.
- **[Decidido 27-nov]** Válvula manual: **solo tú** puedes meter un turno fuera de cupo o de horario para un urgente legítimo, y queda marcado como tal.
- **[Claude]** Lo siguiente lo agregó Claude en el plan y tú no lo dijiste:
  - el aviso a los 20 minutos;
  - el cierre automático del turno anterior al picar "siguiente";
  - la hora estimada de atención para el paciente;
  - marcar cada turno al cerrarlo como resuelto, pendiente o canalizado;
  - cerrar los no atendidos como "no atendido por cierre";
  - la estadística de espera y saturación.
- **[No se habló]** El horario y el cupo concretos, dónde se pone la tablet, qué pasa con los que se quedaron sin pasar, y si la tele muestra el nombre o solo el número del turno.

## 7. Pendientes de jefatura y reportes

- **[Ángel]** Los correos de Outlook no se pueden ver desde la plataforma. Se manejan aparte.
- **[Ángel]** Lo que sí se puede automatizar, y te quita "un chingo de tiempo", es la estadística del servicio.
- **[Ángel]** Los indicadores vienen en el **manual metodológico** de segundo nivel. Se lo vas a pasar a Claude con lo que sirve.
- **[Ángel]** La autoridad pide censos específicos en "un formato de Excel culerísimo… con funciones mal programadas". Quieres sacar el concentrado desde la app.
- **[Ángel]** Ejemplos de lo que piden:
  - **censo de estancia prolongada**: "una filtración del censo" con los pacientes de **más de 7 días** de internamiento (definición IMSS);
  - censo de infecciones nosocomiales;
  - productividad del servicio;
  - procedimientos mensuales, que se mandan cada mes.
- **[Ángel]** "Vamos a ir agregando poco a poco", porque lo que pide la autoridad cambia "y se basan en mamadas que se les ocurren a ellos".
- **[Ángel]** Arrancar con los indicadores del segundo nivel, que llamaste "los Kaizen".
- **[Aceptada]** Exportar el concentrado ya acomodado en la plantilla oficial de Excel que pide la autoridad.
- **[Claude]** Reportes configurables por ti (qué columnas y qué filtro) en vez de fijos en el código.
- **[No se habló]** Las columnas exactas de cada reporte, las plantillas oficiales de Excel (insumo) y la periodicidad de cada uno.

## 8. Dashboard estadístico

- **[Ángel]** Lo pediste como "un dashboard donde vengan gráficos de diferentes tipos: de dispersión, de barras".
- **[Ángel]** Que enseñe atenciones, suspendidas y cómo mejoraste de un mes a otro.
- **[Ángel]** Proyecciones de cirugías a futuro, "siempre y cuando contemos con la información".
- **[Ángel]** "Top médico del mes, la verga, todas esas cosas".
- **[Ángel]** Indicadores de atención como uso de cama y de quirófano, y suspendidas, según el manual.
- **[Aceptada]** Dos vistas sobre los mismos datos: una ejecutiva para el director y una operativa para ti.
- **[Aceptada]** Cuatro familias de indicadores:
  1. eficiencia quirúrgica;
  2. flujo de pacientes;
  3. calidad y seguridad;
  4. productividad por médico.
- **[Aceptada]** Cada gráfica responde una pregunta real.
- **[Aceptada]** Comparador de periodos.
- **[Aceptada]** Metas del servicio configurables.
- **[Aceptada]** Alertas cuando un indicador se sale de rango.
- **[Claude]** Dejar las proyecciones apagadas hasta tener de 6 a 12 meses de datos. Lo advertí y no contestaste a eso en específico.

## 9. Indicadores

- **[Ángel]** Vas a pasar el manual operativo del IMSS, y tú dices qué aplica.
- **[Ángel]** Diferenciar bien los indicadores de segundo nivel de los de tercer nivel. Ticul es de segundo nivel.
- **[Ángel]** Las fórmulas vienen en el manual; no se inventan.
- **[Ángel]** Hay indicadores que no se van a poder sacar porque no se tiene el dato, por ejemplo los de consulta externa.
- **[Ángel]** Para esos, **calculadoras** con las fórmulas del manual, donde metes los datos cuando los consigas.
- **[Ángel]** Con todo eso armas el reporte de indicadores que piden en junta directiva.

## 10. Blindaje, continuidad y respaldo

- **[Aceptada]** Carpeta de respaldo legal por caso.
- **[Aceptada]** Registro de quién vio o tocó qué.
- **[Aceptada]** Historial de versiones de censos y reportes.
- **[Aceptada]** Modo "junta rápida".
- **[Aceptada]** Respaldo automático periódico.
- **[Aceptada]** Modo entrega de jefatura.
- **[Aceptada]** Línea de tiempo del paciente.
- **[Ángel]** Descartadas las plantillas de oficios y respuestas, porque el Outlook se maneja aparte.
- **[No se habló]** Cada cuánto se respalda y qué incluye exactamente el paquete de entrega de jefatura.

---

## 11. Agregados de Claude que no salieron de ti (confirmar)

1. La alerta de cirugía sin cierre a las 24 horas.
2. El texto del documento de conflicto: "registrado y en seguimiento", sin prometer resultados.
3. Estadística de conflictos por médico.
4. Del sistema de turnos: el aviso a los 20 minutos, el cierre automático del turno anterior, la hora estimada, el marcar resuelto/pendiente/canalizado, los "no atendido por cierre" y la estadística de espera.
5. Reportes configurables por ti en lugar de fijos.
6. Proyecciones apagadas de 6 a 12 meses.
7. Las guardias dentro del calendario maestro (tú no hablaste de guardias).

## 12. Lo que no se habló y frena la construcción

1. Contratos: si las cantidades se llevan por pieza o por clave, si se maneja IVA, qué pasa al cambiar de año fiscal, aviso de contrato agotándose, y el formato de los Exceles (insumo).
2. Cómo se cotejan la captura del médico y la de enfermería, y qué pasa si no coinciden.
3. El formato oficial de la hoja de consumo (insumo).
4. Otros ausentismos además de vacaciones, las guardias y la ficha del residente.
5. La lista completa de avisos, quién recibe cada uno y con cuánta anticipación.
6. El texto exacto del documento de conflicto, y quién lo imprime y cuándo.
7. Qué responde la autoconsulta en cada caso.
8. Turnos: el horario y el cupo concretos, la ubicación de la tablet, qué pasa con los que se quedaron sin pasar, y si la tele muestra nombre o número.
9. Los campos de cada acuerdo del COCOIT.
10. Las columnas, plantillas oficiales y periodicidad de cada reporte.
11. Cada cuánto se respalda y qué incluye el paquete de entrega de jefatura.
