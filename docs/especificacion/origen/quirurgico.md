# Especificación del Bloque Quirúrgico — todo lo que se habló

**Plataforma de gestión de ortopedia (Ticul)** · Dr. Ángel M. Ancona Pérez · 27-nov-2026

Cada punto lleva su origen:
- **[Ángel]** lo dijiste tú.
- **[Aceptada]** lo propuso Claude y tú lo aceptaste.
- **[Decidido 27-nov]** lo escogiste al final, al cerrar el plan.
- **[Claude]** default o agregado de Claude que tú no dijiste (confirmar o ajustar).
- **[No se habló]** hueco real; requiere tu decisión.

El formulario de cierre de cirugía (si se operó, sangrado, si fue la planeada, etc.) está en la *Especificación del Censo* §15. Lo del material usado y la foto de la hoja de consumo está en la del Administrativo §4.

---

## 1. Lo más importante del servicio

- **[Ángel]** "Lo más importante en un servicio quirúrgico es la programación quirúrgica": que todas las cirugías del día salgan bien y no se suspenda ninguna. Para eso la gestión se hace el día previo.
- **[Ángel]** La programación es lo primero que se revisa en el pase de visita.
- **[Ángel]** El esqueleto debe servir para todos los servicios quirúrgicos: "prácticamente son las mismas". Ortopedia es la beta.

## 2. Calendario con agenda

- **[Ángel]** "Tengo que tener sí o sí un calendario con agenda", tanto para eventos quirúrgicos como para ausentismos programados de médicos.
- **[Ángel]** El layout, más o menos el de Google Calendar.
- **[Ángel]** Reciclar el calendario de Spinus, "algo muy sólido", que es FullCalendar.
- **[Ángel]** Que muestre "más o menos cómo está un día de programación".
- **[Ángel]** Cruza con la plantilla: si un médico está de vacaciones, el calendario dice "ya no lo puedes programar" y hay que buscar suplente (detalle en Administrativo §2).

## 3. Configuración de quirófanos y turnos

- **[Ángel]** "Es muy variable y esto debe ser adaptable".
- **[Ángel]** Se configura la cantidad de quirófanos, por servicio.
- **[Ángel]** Lo normal son dos turnos: el **matutino empieza a las 8 a.m.** y el **vespertino a las 2 p.m.**
- **[Ángel]** Hay horarios muertos: al terminar cada cirugía, "una media hora o una hora inclusive de aseo en la sala". También antes del cambio de turno: si una cirugía termina a la 1:30, "es poco probable que a las dos inicie".
- **[Ángel]** Cómo lo simplificabas: cada quirófano dividido en turno matutino y vespertino, con **dos cirugías por turno**.
  - Una cirugía de **alta complejidad** ocupa el **turno completo**.
  - Si son muy sencillas, se agrupan hasta **tres** por turno.
  - "Es muy raro que en un turno… salgan más de tres cirugías" en ortopedia; eso pasa más en oftalmología.
- **[Ángel]** Poner cuatro cirugías o pasarse de la duración del turno **no debe bloquear**. La app sí avisa que probablemente no alcancen a salir todas por los tiempos muertos.
- **[Claude]** Default de tiempo muerto entre cirugías: 45 minutos. Tú dijiste de 30 a 60.
- **[No se habló]** Si cada cirugía lleva una duración estimada, o solo se cuentan cirugías por turno.

## 4. Cómo programas (tu proceso)

- **[Ángel]** 1) Del censo detectas a los pacientes que ya están listos para operar.
- **[Ángel]** 2) De esos ves cuáles son prioritarios:
  - el de **mayor estancia hospitalaria** ("ese era mi criterio de descarte");
  - **niños pequeños**, "que les afecta mucho estar en el hospital";
  - **adultos mayores** "que se están posiblemente complicando".
  - "Eso ya es a criterio de quien programa".
- **[Ángel]** 3) Luego revisas el material de osteosíntesis disponible.
- **[Ángel]** Ordenabas la programación de la semana **hasta con cinco días de antelación**.
- **[Ángel]** Movías cirugías de un día a otro cuando te decían que no había quirófano o material.
- **[Ángel]** Ortopedia no entraba a la junta colegiada "porque dependen muchas otras cosas", sobre todo el material de un proveedor externo, y tenía quirófano propio. Cirugía general y ginecología sí se colegian porque no dependen de material externo.
- **[Ángel]** Al inicio mencionaste como tarea del jefe la "asistencia a comités colegiados para programación de cirugías durante la semana".
- **[No se habló]** Si la plataforma debe modelar los comités colegiados.
- **[No se habló]** Cómo se programa en pantalla. Propuse arrastrar al paciente de la lista al calendario, o un botón "programar" en la ficha, y dijiste "tendría que valorarlo".

## 5. Doble flujo: piso y consulta externa

- **[Ángel]** "Todos los servicios quirúrgicos tienen una agenda de programación por consulta externa": los médicos de consulta externa también mandan programar. Es un **doble flujo** que tienes que equilibrar entre los pacientes de piso con cirugía prioritaria y los ambulatorios.
- **[Ángel]** Lo resolvías con Google Forms conectado a hojas de cálculo en tu Drive. "Tiene que estar sí o sí integrado".
- **[Ángel]** Campos del formulario de consulta externa:
  - número de afiliación;
  - nombre;
  - diagnóstico;
  - edad;
  - si ya tiene valoración preoperatoria o no ("algo importantísimo");
  - tipo de incapacidad: riesgo de trabajo, enfermedad general, prolongada o no;
  - si es prioritario o puede esperar.
- **[Ángel]** Después agregaste el campo de **fecha de inicio de la incapacidad**, para contar los días (Administrativo §1).
- **[Ángel]** El médico también **elige el material de osteosíntesis** en el formulario.
- **[Ángel]** Lo llena el propio médico. Es un **enlace público**, sin logueo. El médico **selecciona su propio nombre de una lista desplegable** en cada programación. Con eso sabías de quién era cada paciente y sacabas estadística por médico: quién programa más, quién menos, quién tiene más riesgos de trabajo.
- **[Ángel]** Que se pueda **agregar a la pantalla de inicio** del celular, sin loguearse.
- **[Ángel]** Prioridad en consulta externa:
  1. incapacitados por riesgo de trabajo y riesgos de trabajo prolongados;
  2. enfermedades generales;
  3. procedimientos ambulatorios de pacientes no incapacitados.
- **[Ángel]** Si alguno es prioritario, el médico te lo dice directamente para buscarle un lugar antes.
- **[Ángel]** "Para mí siempre es prioritario lo que está en piso", por eso lo manejabas separado.
- **[Aceptada]** Una sola cola donde caen las dos fuentes, "porque a final de todo es el mismo quirófano".
- **[Claude]** Distinguir en la cola con color o etiqueta "piso" y "externa", y que piso pese más en el orden.

## 6. Rutas del paciente de consulta externa

- **[Ángel]** Hay dos rutas, "puede ser ambos":
  - **Ambulatoria**, que se va el mismo día. Ejemplos: quiste sinovial, túnel del carpo, retiro de material, curación simple en quirófano.
  - **Con ingreso**, que es "regularmente la mayoría": fracturas, "cirugías no recientes" o cualquiera que requiera una incisión grande.
- **[Claude]** El día de la cirugía la app pregunta si el paciente ingresa a piso o es ambulatorio.
- **[No se habló]** En qué momento y quién decide la ruta, y qué hace la app para convertir al paciente de externa en ingreso del censo.

## 7. Datos de cada cirugía programada

- **[Ángel]** Nombre del paciente, diagnóstico, material que se va a utilizar y turno quirúrgico.
- **[Ángel]** "Y muy importante… el médico que lo va a operar, **nombre completo y su matrícula**". Tiene que estar en el formulario de programación.
- **[Ángel]** "Así se cierra todo el ciclo": paciente, médico, diagnóstico y material.
- **[Ángel]** La cirugía programada trae su procedimiento planeado (ej. "RAFI de radio con placa").
- **[No se habló]** Qué significa "turno autorizado" en la app y quién lo autoriza.

## 8. Suspensiones

- **[Aceptada]** Cuando una cirugía programada no se realizó, el formulario de cierre pregunta "¿se suspendió?" y la causa, en cinco grupos. Dijiste "se quedan todos":
  1. **Material**: no llegó, el proveedor falló, llegó incompleto.
  2. **Paciente**: no llegó en ayuno, se descompensó, no suspendió la anticoagulación, le subió la presión, se arrepintió.
  3. **Valoración**: faltó la prequirúrgica, o interna lo rechazó a última hora.
  4. **Recursos del hospital**: no hubo quirófano, no hubo anestesiólogo, no hubo cama de recuperación, faltaron insumos.
  5. **Fuerza mayor**: una urgencia desplazó a la programada.
- **[Ángel]** La reprogramación **no es inmediata**: "primero ver la causa". Si fue por medicina interna hay que pedir la valoración; si fue por material hay que pedir material, y no siempre está de inmediato.
- **[Ángel]** Las suspendidas quedan "en una bandeja que esté recordando continuamente": "estas son las cirugías suspendidas", con la razón.
- **[Ángel]** Desde ahí se reprograma "y ya no tenga que llenar todo lo que llenó la vez pasada, simplemente que lo agregue a la programación".
- **[Aceptada]** Cada suspendida muestra qué le falta (esperando material, esperando valoración) y parpadea si lleva mucho tiempo ahí.
- **[Claude]** Default del parpadeo: más de 7 días.
- **[Aceptada]** El motivo de suspensión queda ligado al paciente.
- **[Aceptada]** Mapa de calor de suspensiones por día y por causa.
- **[Ángel]** **No** marcar ni avisar automáticamente al paciente después de una suspensión: genera inconformes, "que la aplicación les dijo que van a ser reprogramados a la brevedad y no es cierto". Lo dejaste en stand-by.
- **[Ángel]** Solo para pacientes de consulta externa con Telegram o correo registrado: avisar la suspensión "con una razón leve" y que "acuda con su médico tratante para ver los detalles de la reprogramación".
- **[No se habló]** Ese aviso a externa no está cerrado: dijiste "lo dejamos entre comillas porque necesito pensar bien ese flujo".

## 9. Reloj de fractura de cadera

- **[Aceptada]** Cuando ingresa una fractura de cadera, arranca un cronómetro visible. La meta es operar en las primeras 24 a 48 horas, y se pinta en amarillo y rojo conforme se acerca al límite.
- **[Ángel]** "Que se pueda activar y desactivar".
- **[Ángel]** "Debe estar encendido por default".
- **[Claude]** Amarillo a las 24 horas y rojo a las 48.
- **[Claude]** Que sea un "reloj de metas de tiempo" configurable para otros diagnósticos y servicios, que empuje al paciente arriba en la cola y que dé el indicador de porcentaje de caderas operadas en menos de 48 horas.
- **[No se habló]** Cómo se detecta que un diagnóstico es "fractura de cadera" (lista, código o texto).

## 10. Hoja de programación diaria (PDF)

- **[Ángel]** Las hojas quirúrgicas oficiales las imprime PHEDS, así que la plataforma no las imprime.
- **[Ángel]** Lo que sí quieres es un **reporte de las cirugías programadas**: paciente, diagnóstico, cirugía planeada, material por paciente y "lo necesario para llenar el formulario directamente en PHEDS".
- **[Ángel]** El flujo: tú programas, imprimes esa hoja y se la das al residente para que la capture en PHEDS. "Solamente va a tener que copiarlo".
- **[Ángel]** En PDF, para mandarlo por WhatsApp o darlo en físico.
- **[Ángel]** "Toda la aplicación tiene que tener formatos imprimibles".
- **[Ángel]** Informes de la programación de los próximos cinco días o del próximo mes, con días, horarios, nombre del paciente y número de afiliación.

## 11. Hoja por cirugía con QR y código de barras

- **[Ángel]** Por cada cirugía se imprime una hoja con el nombre del paciente, el procedimiento "y todo, inclusive con logos institucionales", que se **anexa al expediente**.
- **[Ángel]** Lleva un **QR** que el médico o el residente escanea con el celular para abrir directo el formulario de conclusión de esa cirugía, sin entrar a la plataforma ni loguearse.
- **[Ángel]** Lleva un **código de barras** que el enfermero escanea con un lector barato en una computadora de quirófano, para llenar su hoja de consumo (Administrativo §5).
- **[Claude]** Que el QR deje de servir al cerrarse el formulario.

## 12. Catálogo de material de osteosíntesis

- **[Ángel]** El material se rige por un manual y por el contrato. Cada material trae una **clave**, y con esa clave cobra el proveedor, no con el nombre.
- **[Ángel]** El problema: el traumatólogo conoce "la placa semitubular", pero en el catálogo es la del folio "00.02.3". Eso le complica la vida a quien maneja el material y al médico que programa.
- **[Ángel]** Vas a conseguir el catálogo completo de los contratos anuales y precargarlo **todo**.
- **[Ángel]** Antes de subirlo, analizarlo con Claude para estandarizar. "Hay muchos nombres de materiales duplicados o claves diferentes que son el mismo equipo": tienes que revisarlo a fondo antes.
- **[Ángel]** Plantillas por cirugía, como las que tenías. Ejemplo: cirugía de tobillo con placa semitubular (código tal, tantos orificios) y tornillo cortical (código tal, tantos tornillos).
- **[Ángel]** El doctor escribe en lenguaje ortopédico ("quiero un tornillo cortical") y el catálogo **detecta el código y lo imprime con el código**.
- **[Ángel]** Al proveedor le va el nombre y la clave, porque para él es más fácil buscar por código de catálogo.
- **[Ángel]** Como el contrato se actualiza cada cierto tiempo, debe haber una forma fácil de actualizar la tabla: drag and drop de los documentos, o convertirlos a un formato como Markdown para que la app jale todas las tablas.
- **[Aceptada]** Plantilla de material precargada por tipo de cirugía.
- **[Claude]** La app sugiere las coincidencias del catálogo y el médico confirma cuál es, en vez de que el sistema adivine.
- **[No se habló]** Qué pasa cuando lo que escribe el médico no coincide con nada del catálogo.

## 13. Confirmación de material con el proveedor

- **[Ángel]** Al programar, ya con el material específico seleccionado, una opción de **enviar el draft de la programación al proveedor por correo**. Los proveedores son externos.
- **[Ángel]** El proveedor contesta si tiene el material o no.
- **[Ángel]** Idealmente, una parte de la plataforma donde el proveedor entra y **palomea** de la lista de material solicitado: "esto sí, esto sí, esto no lo tengo". Un feedback de ida y vuelta.
- **[Ángel]** Si no tiene, te enteras mucho antes y puedes corregir la programación o cambiar el material, "porque siempre tenemos varias opciones".
- **[Claude]** Versión ligera: un enlace único por programación, sin cuenta para el proveedor, que caduca a los 7 días o al responder. Correo enviado con Resend.
- **[No se habló]** Qué pasa en la app cuando el proveedor dice "no tengo" (si se avisa al jefe, se marca la cirugía en rojo, etc.), y cuántos días antes de la cirugía se manda la solicitud.

## 14. Aviso al paciente de su cirugía

- **[Aceptada]** Aviso al paciente de su cirugía, con las instrucciones de ayuno y qué suspender. Lo llamaste "una puta chingonería".
- **[Ángel]** Por la API de WhatsApp no, porque exige número, plataforma de autorización o tener el WhatsApp abierto. Mejor por **Telegram**.
- **[Ángel]** Al programar se le indica al paciente que se le puede avisar por correo o por Telegram.
- **[Ángel]** Trabajo social igual avisa; el aviso de la plataforma es un extra.
- **[No se habló]** El texto exacto del aviso y con cuánta anticipación se manda.

## 15. Más funciones aceptadas

- **[Aceptada]** "Cirugía lista" ligada al material: si la osteosíntesis no está confirmada, la cirugía sale en rojo en el calendario.
- **[Aceptada]** Lista de espera quirúrgica histórica, con los días que lleva esperando cada paciente.
- **[Aceptada]** Tiempos reales de quirófano: hora de entrada y de salida al cerrar la cirugía.
- **[Aceptada]** Resumen semanal de productividad quirúrgica: cirugías hechas, suspendidas y por qué, tiempos de quirófano.
- **[Aceptada]** Equipo quirúrgico del día.
- **[Aceptada]** Cirugías de urgencia que entran fuera de programa, por un camino rápido, y que igual quedan registradas.
- **[Aceptada]** Vista de ocupación de quirófano con los huecos libres de la semana.
- **[No se habló]** Quién captura la hora de entrada y salida, qué roles lleva el equipo quirúrgico (cirujano, ayudante, anestesiólogo) y qué campos lleva una cirugía de urgencia.

## 16. Estadística por cirujano

- **[Ángel]** "Necesito tener estadísticas por cirujano": qué cirugías hace cada uno, quién opera más, quién suspende más, quién se tarda más operando.
- **[Ángel]** "Más que el equipo, es el cirujano, porque prácticamente la cirugía es responsabilidad de él".

## 17. Preferencias de material por cirujano

- **[Ángel]** Si cada cirujano tuviera cuenta, chocaría con el enlace público, "y muy probablemente no van a querer estarse logueando".
- **[Ángel]** Tu solución: que la pantalla de programación guarde en el celular de cada quien los materiales que ha escogido, "y nos ahorraríamos lo de la cuenta de los cirujanos".
- **[Ángel]** Queda en **segundo plano**. Las cuentas por cirujano, para después, "si es que el cirujano está interesado".

## 18. Descartado

- **[Ángel]** Devolución de material no usado: el material suele quedarse en resguardo, así que no sirve.
- **[Ángel]** Consentimiento informado: ya lo genera PHEDS.
- **[Ángel]** Trazabilidad de lotes de implantes: los proveedores son informales y traen material sin etiquetar ni número de lote. Queda para futuras funciones.
- **[Ángel]** Conteo de segunda suspensión con aviso automático al paciente: descartado (§8).

---

## 19. Agregados de Claude que no salieron de ti (confirmar)

1. Tiempo muerto de 45 minutos entre cirugías.
2. Color o etiqueta para distinguir "piso" de "externa" en la cola, con piso pesando más en el orden.
3. Que la app pregunte el día de la cirugía si el paciente de externa ingresa o es ambulatorio.
4. Parpadeo de la bandeja de suspendidas a los 7 días.
5. Reloj de cadera en amarillo a las 24 h y rojo a las 48 h, y que sea configurable para otros diagnósticos y servicios.
6. QR que deja de servir al cerrarse el formulario.
7. Que el catálogo sugiera coincidencias y el médico confirme.
8. Enlace único para el proveedor, sin cuenta, que caduca a los 7 días, y correo por Resend.

## 20. Lo que no se habló y frena la construcción

1. Cómo se programa en pantalla: arrastrar o botón. Dijiste "tendría que valorarlo".
2. Qué es "turno autorizado" y quién lo autoriza.
3. Si cada cirugía tiene una duración estimada.
4. Si la plataforma modela los comités colegiados.
5. Cuándo y quién decide si el paciente de externa va ambulatorio o con ingreso, y cómo pasa al censo.
6. Qué pasa cuando el proveedor dice que no tiene el material, y cuántos días antes se le manda la solicitud.
7. El flujo de aviso de suspensión a pacientes de externa, que dejaste en "necesito pensarlo".
8. Cómo se identifica una fractura de cadera para arrancar el reloj.
9. Quién captura la hora de entrada y salida, qué roles lleva el equipo quirúrgico y qué campos lleva una cirugía de urgencia.
10. El texto y la anticipación del aviso al paciente.
11. Qué pasa cuando lo que escribe el médico no coincide con el catálogo.

## Añadido del 3 de diciembre de 2026 (dicho por Ángel al probar Piso): cómo se nombra una cirugía programada

- Siempre que un paciente esté programado, en la ficha y donde se mencione debe decir **para qué día y a qué hora o turno**, «para que sepamos cuánto tenemos de rango de error». «Cirugía programada» a secas no sirve.
- Su forma habitual: «Paciente Socorro Puc Novelo programado para el día 3 de diciembre, **turno matutino, primera hora**»: con eso se sabe que es la primera cirugía de la mañana sin escribir horario. Es decir: **día + turno + orden dentro del turno** (primera hora, segunda hora…).
- También puede manejarse con hora («8 de la mañana»). Sale directamente de la programación (módulo de Quirófano, aún sin construir).
- Mientras no exista Quirófano: mostrar al menos la **fecha** que ya se guarda al programar.
