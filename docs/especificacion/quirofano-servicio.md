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
- **Ordenar y filtrar dentro de la cola:**
  - Piso: por días de estancia (de más a menos o al revés), además del orden sugerido.
  - Consulta externa: filtros **RT** y **EG** (sin ninguno marcado se ven todos; no hay filtro
    «Todos», «Prolongadas» ni «Sin incapacidad»); ordenar por días de incapacidad y por tiempo
    esperando fecha desde que el médico lo mandó (de más a menos o al revés). El contador de espera
    corre mientras no tenga fecha.
- **Suspendidas por reprogramar**: con su causa y qué falta; se reprograman sin volver a capturar.

## 4. Solicitud de consulta externa (médico de base, con su nombre y PIN)

Formulario corto, lista de ajustes:

- Paciente: NSS y **agregado** (obligatorios), nombre, edad.
- Diagnóstico (buscador CIE-10) y operación planeada (buscador CIE-9), con texto libre.
- Material de osteosíntesis: sí/no; si sí, se elige una **plantilla por cirugía** (p. ej. «DHS») que
  trae sus renglones con clave del catálogo y cantidad, ajustables; o se arma a mano buscando en el
  catálogo. Sangre: paquetes y tipo.
- Incapacidad: sí/no; tipo (riesgo de trabajo · enfermedad general); fecha de inicio. **«Prolongada»
  la calcula la app**: más de 100 días desde el inicio, sea riesgo de trabajo o enfermedad general;
  el médico no la marca. En compacto se ve como una píldora **«RT»** o **«EG»**, cada una con su
  color; al pasar de 100 días la misma píldora se pone **roja**. No se escribe «prolongada»; los
  días se ven en el detalle.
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

- **Diseño elegido: compacto con detalle al tocar.** La tarjeta de cada cirugía muestra hora,
  **nombre del paciente, diagnóstico y cirugía a realizar**, más colores e iconos (cama, material,
  sangre); todo lo demás se ve al tocar. El renglón de la cola: dos líneas como máximo.
- El detalle que se abre al tocar no se cierra al desplazar la página; se cierra al tocar fuera, con
  su botón o con Esc.
- Barras de desplazamiento delgadas, que solo aparecen mientras se desplaza y siguen el tema claro u
  oscuro.
- Arrastrar y soltar de la cola al tablero, con ratón y con el dedo; la tarjeta que se lleva se ve
  en la mano mientras se arrastra.
- En pantallas pequeñas no hay vista de mes: solo Día y Semana.
- Misma barra de calendario que el colegiado, con **Día | Semana | Mes**.
  - **Día**: las salas del servicio por turno (matutino, vespertino, nocturno), con cada cirugía.
  - **Semana**: días en columnas, salas del servicio y turnos en filas, y lo libre.
  - **Mes**: cada día con cuántas cirugías tiene (piso y externa) y cuánto tiempo queda libre;
    festivos y días sin quirófano marcados; tocar un día lo abre. Solo en pantallas grandes.
- **Solo el servicio**: el tablero muestra únicamente las salas del servicio (lo normal es una, con
  mañana, tarde y noche; crece a dos) y únicamente sus cirugías. No aparecen otras salas ni
  cirugías de otros servicios; eso es del modo colegiado, a un toque.
- Las cirugías del servicio que estén en una sala colegiada aparecen en un renglón aparte, «En sala
  colegiada», solo las propias, con su estado; ahí no se programa: para pedir tiempo en sala
  colegiada se va al modo colegiado.
- Cada cirugía: hora y duración, origen (piso con cama, o externa), paciente, operación, cirujano,
  material (sin pedir · solicitado · confirmado · no hay; en rojo si no está confirmado), sangre,
  estado («Programada», «Propuesta a la colegiada del jueves 10», «Cambió en la colegiada»).
- Nombre de la cirugía en toda la app: día + turno + orden u hora («3 de diciembre, turno matutino,
  primera hora»).

## 6. Programar

- Arrastrar un paciente de la cola al tablero, o «Programar» en su renglón: la app propone los
  primeros huecos (sala, día, hora) y se elige uno.
- La **duración la pone quien programa**, al programar; no viene de fábrica ni se pide en la
  solicitud. Hasta que se pone, el paciente no tiene tamaño en el tablero.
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
- **Mover una cirugía ya programada es instantáneo**: se arrastra a otro turno o día y queda ahí,
  con su misma duración y sus mismos datos, sin abrir ninguna hoja (aviso breve con «Deshacer»). Si
  ahí se encima con otra, no se deja soltar y dice «No alcanza el tiempo quirúrgico para esta
  cirugía». La hoja de programar solo sale la primera vez (paciente sin fecha).
- Mover y desprogramar: solo fechas futuras; el mismo día solo cambia sala, hora u orden.

## 6 bis. Material de osteosíntesis

- El material **se elige y se pide antes de programar**, no al programar: en Piso, al quedar listo
  para programar (pendiente de material y su vale), y en consulta externa, en la solicitud del
  médico. Programar es solo dar fecha.
- Catálogo precargado con claves y **plantillas por cirugía** con sus claves y cantidades (depende de
  los Exceles de contratos que entregará Ángel).
- En la hoja de programar, en las tarjetas y en el detalle, el material aparece en una línea: nombre
  de la plantilla (o «Material a medida») y su estado, **Solicitado** o **Confirmado**. El detalle
  completo, renglón por renglón, se abre aparte.
- Estados «sin pedir» y «no hay» no existen en la programación: una cirugía que requiere material y
  no lo tiene al menos solicitado **no se programa por el camino normal**; el paciente aparece en
  «Detenidos» con «Falta pedir el material» y acceso a pedirlo. La urgencia conserva su camino.
- **Dos opciones de material** por cirugía: la principal y una alternativa («DHS» y, si no hay,
  «PFN»). La alternativa es opcional pero se sugiere siempre.
- De «Solicitado» a «Confirmado»: lo marca el jefe o su suplente con un toque en el detalle; se marca
  solo cuando almacén cumple su compromiso en la colegiada; y se marca solo cuando **el proveedor
  confirma existencias** en su página («Confirmado por el proveedor · 12 dic 10:40», y si confirmó
  la alternativa, «Confirmado · opción 2: PFN»).
- Si el proveedor no tiene ninguna de las dos: la cirugía sigue programada y el material se marca en
  rojo «Sin existencia» con lo que falta; le llega aviso al jefe, que decide.
- Si la cirugía cambia de fecha después de confirmada, el material regresa a «Solicitado» y el
  proveedor reconfirma.

### Página del proveedor

- Entra con nombre y PIN, en un grupo propio «Proveedores» (módulo de Acceso). Solo ve su página.
- Dos secciones:
  - **Con fecha**: cirugías programadas con material solicitado. Vista por **día** y por **semana**.
    De cada una: nombre, NSS y agregado, diagnóstico, día y turno, y el material pedido (opción 1 y
    opción 2) con clave, descripción y cantidad. Marca clave por clave «sí hay» y cierra con
    «Confirmar».
  - **En espera** (informativa): pacientes con material pedido y aún sin fecha, con el aviso «Pueden
    cambiar». No se puede marcar nada.
- **Concentrado de material**: todas las claves pedidas en un periodo, sumadas (clave, descripción,
  cantidad total y para qué cirugías), imprimible.
- No ve nada más del paciente ni de la app.
- La pantalla de Piso donde se pide el material es de la sesión de Piso: el cambio a plantillas y
  catálogo se coordina con ella.

## 7. Pendiente de otras tandas

Publicación de la programación de mañana, día de quirófano (entró, salió, cierre), suspensiones,
urgencias, paso del paciente de externa al censo, agenda con ausencias y festivos, catálogo de
material y proveedor, estadística por cirujano.

## 8. Preguntas abiertas

Ninguna por ahora.
