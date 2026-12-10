# Especificación · Tablero de programación del servicio (borrador 1, 10-dic-2026)

**Estado: borrador para aprobación de Ángel. No autoriza a construir.** Origen:
`docs/especificacion/origen/programacion-del-servicio.md`, `origen/quirurgico.md`,
`docs/decisiones/2026-12-01-quirofano-y-agenda-rondas-1-6.md` y `origen/fallas-de-fondo-6-dic.md`.
Lo que no salió de Ángel va marcado **(por confirmar)**. El modo colegiado está en
`quirofano-colegiada.md`; aquí solo lo del servicio.

## 1. Qué es

La pantalla del jefe para programar las cirugías de su servicio: a un lado las colas «Por programar»
y al otro el tablero de sus cirugías por día, semana y mes. Solo el jefe y su suplente dan fecha.

## 2. Personas

| Quién | Qué hace |
|---|---|
| Jefe y suplente | Programan, mueven, desprograman, publican, imprimen |
| Médicos de base | Mandan pacientes de consulta externa a la cola; ven el tablero; meten urgencias; «programar sin protocolo / de urgencia» según el 6-dic |
| Residentes | Ven el tablero y la hoja del día |

## 3. Colas «Por programar»

Dos colas separadas, en pestañas, más las suspendidas:

- **Piso**: entran solos al quedar «Listo para programar». Cada renglón: cama, días de estancia,
  edad, reloj de cadera si aplica, diagnóstico, operación, médico tratante, material («Material
  solicitado» con quién y cuándo), sangre (paquetes y tipo), avisos del protocolo (analíticas
  anormales, «Sin protocolo completo»). Orden sugerido: cadera con reloj → mayor estancia → niños y
  adultos mayores; el jefe reacomoda.
- **Consulta externa**: las solicitudes de los médicos. Cada renglón: días esperando (semáforo al
  acercarse a 20 días hábiles), grupo de incapacidad (riesgo de trabajo · enfermedad general ·
  prolongada · sin incapacidad) con días desde su inicio, prioridad que marcó el médico, quién lo
  mandó, diagnóstico, operación, material, sangre, ambulatoria o con ingreso, y vigencia del
  protocolo («Vence VPA en 12 días»). Orden sugerido: riesgo de trabajo y prolongados → enfermedad
  general → sin incapacidad; el jefe reacomoda.
- **Suspendidas por reprogramar**: con su causa y qué falta; se reprograman sin volver a capturar.

## 4. Solicitud de consulta externa (médico de base, con su nombre y PIN)

Formulario corto, lista de ajustes:

- Paciente: NSS y **agregado** (obligatorios), nombre, edad.
- Diagnóstico (buscador CIE-10) y operación planeada (buscador CIE-9), con texto libre.
- Material de osteosíntesis: sí/no y cuál. Sangre: paquetes y tipo.
- Incapacidad: sí/no; tipo (riesgo de trabajo · enfermedad general); fecha de inicio. **«Prolongada»
  la calcula la app**: más de 100 días desde el inicio, sea riesgo de trabajo o enfermedad general;
  el médico no la marca. El tipo se conserva («Prolongada · riesgo de trabajo · 132 días»).
- Prioridad: prioritario o puede esperar. Ruta: ambulatoria o con ingreso.
- **Protocolo**: tres puntos, cada uno con palomita y **su fecha**: laboratorios, valoración
  preoperatoria (apto) y valoración preanestésica (apto). Queda registrado que el médico lo declaró.
  No se piden radiografía de la lesión, tele de tórax ni electrocardiograma: se dan por hechos si el
  médico ya lo mandó y ya hay valoraciones.
- **Archivos** (opcional): PDF o captura por cada punto. Mensaje fijo: «Se recomienda ampliamente
  subir el documento o una captura para corroborar el protocolo si hiciera falta».
- Solo se puede enviar con el protocolo completo y vigente; lo que falta o está vencido se dice en
  llano. No se aparta fecha a un incompleto.
- Vigencias de fábrica para consulta externa, configurables por el jefe: valoración preoperatoria 6
  meses, preanestésica 3 meses, laboratorios 3 meses. Son más largas que en Piso (laboratorios 30
  días) porque son pacientes programados, no hospitalizados; la de Piso no cambia.
- El médico ve sus solicitudes y su estado (en cola, programada con fecha, suspendida).

## 5. Tablero del servicio

- **Poco texto a simple vista**: la tarjeta de cada cirugía y cada renglón de la cola muestran lo
  mínimo (hora, paciente, colores e iconos); el resto se ve al tocar. Los colores y códigos de color
  se conservan.
- Arrastrar y soltar de la cola al tablero, con ratón y con el dedo.
- En pantallas pequeñas no hay vista de mes: solo Día y Semana.
- Misma barra de calendario que el colegiado, con **Día | Semana | Mes**.
  - **Día**: salas donde el servicio tiene tiempo (propias y colegiadas) por turno, con cada cirugía
    en detalle.
  - **Semana**: días en columnas, salas y turnos en filas, cirugías en compacto y lo libre.
  - **Mes**: cada día con cuántas cirugías tiene (piso y externa) y cuánto tiempo queda libre en las
    salas del servicio; festivos y días sin quirófano marcados; tocar un día lo abre.
- Solo cirugías del servicio. En sala colegiada, las de otros servicios se ven como «Ocupado · CG»
  sin detalle, para saber qué está libre; el detalle está en el modo colegiado, a un toque.
- Cada cirugía: hora y duración, origen (piso con cama, o externa), paciente, operación, cirujano,
  material (sin pedir · solicitado · confirmado · no hay; en rojo si no está confirmado), sangre,
  estado («Programada», «Propuesta a la colegiada del jueves 10», «Cambió en la colegiada»).
- Nombre de la cirugía en toda la app: día + turno + orden u hora («3 de diciembre, turno matutino,
  primera hora»).

## 6. Programar

- Arrastrar un paciente de la cola al tablero, o «Programar» en su renglón: la app propone los
  primeros huecos (sala, día, hora) y se elige uno.
- Hoja de programar (lista de ajustes): fecha, sala, hora y duración, cirujano (de fábrica el
  tratante; aviso si está ausente o no es su día), material, sangre, notas. Regla de oro: nada se
  encima en la sala.
- Avisos que no impiden: pasarse del turno, menos preparación de sala, cirujano ausente, material sin
  confirmar, protocolo que vence antes de la fecha («Los laboratorios vencen el 3 de enero, antes de
  la cirugía»).
- Piso: reglas del 6-dic (bloquean protocolo incompleto o vencido, «no apto» y grave; única salida,
  «programar sin protocolo / de urgencia»). El paciente pasa a «Programado» de inmediato.
- Sala propia: queda programada. Sala colegiada o hueco disponible de otro servicio: entra como
  propuesta al ciclo de la colegiada de esa semana (los hospitalizados quedan programados directo).
- Al terminar se ofrece el paquete de hojas (hoja quirúrgica, consentimiento, vale de material,
  hemoderivados) y la hoja del día en PDF.
- Mover y desprogramar: solo fechas futuras; el mismo día solo cambia sala, hora u orden.

## 7. Pendiente de otras tandas

Publicación de la programación de mañana, día de quirófano (entró, salió, cierre), suspensiones,
urgencias, paso del paciente de externa al censo, agenda con ausencias y festivos, catálogo de
material y proveedor, estadística por cirujano.

## 8. Preguntas abiertas

Ninguna por ahora.
