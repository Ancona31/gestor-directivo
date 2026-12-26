# Especificación de Quirófano (índice y plan de construcción)

**Estado: aprobado por Ángel para construir (11-dic-2026):** «construir de jalón todos los pasos del
módulo de quirófano, lo que tenemos decidido», empezando por lo que no pise a Acceso. Este documento
manda sobre `quirurgico.md` (v2 del 1-dic, superada) y sobre las propuestas de `docs/propuestas/`
anteriores al 8-dic.

## Documentos que mandan

| Tema | Especificación | Origen (palabras de Ángel) | Maqueta aprobada |
|---|---|---|---|
| Tablero del servicio, colas, programar, mover, solicitud de consulta externa, material en la programación | `quirofano-servicio.md` | `origen/programacion-del-servicio.md` | `docs/maquetas/quirofano-servicio.html` |
| Publicar, hoja del día, hojas quirúrgicas con QR, cierre, causas, urgencias, festivos | `quirofano-dia.md` | `origen/dia-de-quirofano.md` | `docs/maquetas/quirofano-dia-y-hojas.html` |
| Modo colegiado, salas y turnos, personas, servicios, acta, enlace público | `quirofano-colegiada.md` | `origen/colegiada.md` | `docs/maquetas/quirofano-colegiada.html` |
| Solicitud de material y página del proveedor | `quirofano-servicio.md` («Material de osteosíntesis») | `origen/proveedor-de-material.md` | `quirofano-material.html` (boceto), `quirofano-proveedor.html` |
| Reglas de protocolo y «Programado» | — | `origen/fallas-de-fondo-6-dic.md` | — |
| Lo dicho en planeación (27-nov) | — | `origen/quirurgico.md` | — |

Catálogo de material, sistemas, partidas, proveedores y precios: lo planea la sesión «Argus ·
Material de osteosíntesis» (rama `material`). Avisos por Telegram y correo: sesión «Argus ·
Telegram». Entrada, grupos y PIN: Acceso (en `develop` desde el 10-dic).

## Etapas

1. **Salas, turnos y festivos** — salas del hospital (agregar, renombrar, quitar), turnos y
   preparación de sala, qué turnos opera cada sala, sala fija o de varios servicios, semana tipo y
   excepciones, catálogo de servicios del hospital, festivos.
2. **Tablero del servicio y programar** — colas (Piso, Consulta externa, Suspendidas) con orden y
   filtros, tablero Día / Semana / Mes, programar (duración al programar), mover al instante, nada se
   encima (en la base), solicitud de consulta externa (protocolo con fechas y vigencias,
   incapacidad), catálogos CIE-10 y CIE-9 completos, «Programado» con día, turno y hora en Piso.
3. **Día de quirófano** — publicar, hoja del día, hojas quirúrgicas con QR, cierre (QR o a mano),
   suspender y cancelar con causas oficiales, urgencias con su paquete, sin cierre registrado.
4. **Colegiada** — tablero global, ciclo semanal automático, panel del moderador, compromisos, acta,
   solicitudes de cambio, personas, enlace público.
5. **Material y proveedor** — solicitud con hasta tres opciones, estados, página del proveedor;
   catálogo según cierre la sesión de Material.

Después: agenda del servicio con ausencias y guardias, estadística por cirujano, informes.

## Reglas de obra

- Rama de integración `quirofano`; migraciones **0850 en adelante**. No se sube a `develop` hasta que
  las correcciones de Acceso (0822+) estén en `develop`: staging rechaza un número menor después de
  uno mayor.
- Etapas 1 a 3 no dependen de lo que Acceso corrige; 4 y 5 usan sus grupos (colegiada, proveedor) y
  se prueban en staging cuando Acceso termine.
- Pantallas y funciones de Piso no se tocan sin coordinarlo con Ángel: buscador del censo con CIE
  completo (etapa 2), paso al censo del paciente de externa que se interna (etapa 3, falta
  diseñar), vale de material por el panel nuevo (etapa 5).
- Plan técnico: `docs/propuestas/quirofano-plan-tecnico.md`.

## Decisiones sueltas

- Hb de control: se pide sola solo si el sangrado pasa de 100 ml. Urgencia de madrugada: cuenta en la
  guardia que empezó el día anterior a las 07:00. Laboratorios de urgencia con renglones en blanco;
  banco de sangre con tabla de cruce; sin sangre, paquete de dos hojas (Ángel, 11-dic).
- Hoja quirúrgica sin recuadro de «Anotaciones en quirófano» (Ángel, 11-dic).
- **Decisiones del 11-dic sobre las dudas del plan técnico** (mandan sobre sus recomendaciones):
  - El ajuste del buscador de diagnósticos para el catálogo completo lo hace Quirófano junto con la
    carga; el catálogo no entra a staging sin ese ajuste; se avisa a Piso.
  - El turno nocturno termina de fábrica a las **07:00** del día siguiente, con el cambio de guardia
    («a pesar de tu recomendación»).
  - Salas, turnos y festivos del hospital los configuran **el jefe y su suplente**. Los festivos del
    Seguro vienen de fábrica; se quitan o agregan.
  - La sangre de los pacientes de piso se captura **al programar**, con el tipo precargado del
    expediente.
- Pendientes de preguntar (plan técnico §8.1): una sola hoja quirúrgica (3), «sin cierre registrado»
  sin botón de entrada (3), cancelar a un hospitalizado (7).

## Decisiones del 11-dic (segunda tanda de entrevista)

- **Entrada a Quirófano para médicos de base y residentes** [Ángel]: «mejor que tengan su propio botón en la barra lateral así como el jefe, pero solo verán lo que tienen autorizado: sus peticiones… la colegiada no la ven ellos; de quirófano solo verán lo que cada uno programó y el tablero de cirugías del servicio». «Solicitar cirugía» y «Mis solicitudes» van dentro de la pestaña de Quirófano, no en «Más».
- **Turnos viejos en Jefatura › Servicio** [Ángel, autorizado]: Quirófano los quita y deja un enlace a la configuración nueva.
- **Retirar una solicitud de externa** [Aceptada]: el médico de base puede, mientras no tenga fecha; ya programada, solo jefe o suplente.
- **Jornadas electorales** [Aceptada]: solo 2027 de fábrica; las siguientes las agrega el jefe.
- **Una sola hoja quirúrgica** [Aceptada]: la de Quirófano con QR; la de Piso se retira (encargo a Piso).
- **Cirugía sin cierre** [Ángel]: «El cierre debe agregarse como pendiente prioritario a la guardia donde se realizaron estas cirugías, incluidas las de urgencias; debe haber aviso al jefe de que no están cerradas».
- **Cirugía que no se hace a un internado** [Ángel]: «Debe regresar a la cola, pero no siempre listo para programar; solo debe regresar a listo para programar si los motivos de suspensión no fueron inherentes al paciente… Si la suspensión fue por falta de material, falta de tiempo, falla en la infraestructura del quirófano, etc., entonces sí regresa como listo para programar; tienes que coordinarte con Piso para esto». Pendiente de confirmar: la clasificación causa por causa.
- **Causas y regreso a la cola** [Aceptada, 11-dic]: suspensión por Material, Recursos del hospital, Fuerza mayor y «Mal programado» → regresa listo; «Por indicación médica», «Protocolo administrativo incompleto» y todo el grupo Paciente (incluidas «No se presentó» y «Sin vigencia de derechos») → regresa detenido. **La cancelación es definitiva y no regresa a ninguna cola**; el internado sigue en el censo sin cirugía pendiente.
  - **Excepción (26-dic):** lo que quitó un egreso se puede deshacer junto con él, también la cancelada por
    defunción. Ver «Egresar a un paciente con cirugía programada».

## Egresar a un paciente con cirugía programada (26-dic; maqueta aprobada por Ángel)

- [Ángel] «Está bien que cuente esa como suspendida, pero el espacio del quirófano se tiene que liberar para
  poder usarlo otra vez.» Del aviso: «el jefe sí, al proveedor, pues solamente un aviso discreto, que tal
  cirugía se canceló. Y ya.»
- **Al confirmar el egreso** se quitan todas las cirugías vivas de ese internamiento, también las de urgencia con
  fecha, las de consulta externa ligadas y las que están en salas de la colegiada, aunque quien egresa no modere.
  Sala y hora quedan libres en ese momento, también si es hoy o si el día ya se liberó.
- **Cómo queda:** suspendida, con «Egresó: ya no se quiere operar», «… alta voluntaria», «… ya no necesita
  cirugía», «… traslado a otra unidad», «… pasa a otro servicio» u «… otra causa» y lo que se escribió. Son motivos
  aparte: no están en la lista oficial de causas. **Defunción** no cuenta como suspendida: queda cancelada con su
  causa oficial. No sale en «Suspendidas», no se ofrece reprogramarla y su solicitud de consulta externa se cierra.
- **Su hora ya pasó y nadie la cerró:** no se quita sola, porque pudo operarse. Se detiene todo el egreso, aunque
  tenga otras, y primero se cierra. Una realizada no se toca.
- **La que ya estaba suspendida y sin resolver** también deja de esperar: sale de «Suspendidas», no se ofrece
  reprogramarla ni cuenta como pendiente. En el historial sigue contada una sola vez, con su causa, fecha y autor de
  origen, y dice además que dejó de esperar porque el paciente egresó. Vale igual para defunción. Al deshacer regresa
  a «Suspendidas» tal como estaba; si alguien ya la resolvió o la anuló, no se toca. Como no libera ningún lugar, no
  avisa al jefe. Su pedido de material vivo también se aparta al egresar y se regresa al deshacer, para que el
  proveedor no prepare material para quien ya se fue; sin pedido no pasa nada.
- **Al deshacer el egreso** vuelve a su mismo lugar (sala, día, turno, espacio y hora fija) solo si sigue libre. Nunca
  encima de otra: si se ocupó, ya no cabe, el turno se cerró, la sala ya no la usa su servicio, su hora pasó o su lugar
  esperaba autorización, queda por programar y dice por qué. Si otra persona ya la cambió, se queda como está.
- **Aviso al jefe y a su suplente** en el tablero del servicio: qué cirugía, por qué y qué lugar quedó libre; uno por
  egreso. Si alguien ocupa el lugar, lo dice; al deshacer se retira, o dice en qué quedó si ya se había leído o si queda
  por programar.
- **Enlace público del día:** «Ya no va» en menos de un minuto, sin esperar otra versión y sin decir por qué
  (`quirofano-colegiada-mesa.md` §11).
- **Construcción (1485):** `app.egreso_cirugias`, `app.egreso_quitar_cirugias` y `app.egreso_regresar_cirugias`, internas:
  las llama solo la función de egreso de Piso dentro de su guardado. El pedido lo apartan y lo regresan las piezas de
  Material. Orden de candados: internamiento, paciente, turno, cirugía.
  Las que ya estaban suspendidas vienen aparte, en `ya_suspendidas`. Al regresar, `material.resultado` dice `igual` (nada
  cambió) o `solicitado` (hay que confirmarlo otra vez), en las dos listas; nulo si no había pedido o ya vale otro. Se llaman en todo egreso y al deshacerlo,
  aunque la lectura no traiga ninguna viva; en un egreso «repetido» o que otra persona ya regresó, no.

## Código y complemento (decisión de Ángel, 18-dic)

- [Ángel] «Se guardan dos datos, tanto del diagnóstico como del CIE-9: el código… y aparte el
  complemento». Ejemplo: diagnóstico **M48.0** (catálogo: «Estenosis espinal») + complemento
  «Estenosis L4-L5 Schizas C»; operación CIE-9 de fusión lumbar por técnica posterior + complemento
  «Instrumentación transpedicular L4-L5 con resección del arco posterior».
- [Ángel] El código es lo que estandariza la estadística (quién opera más, qué se opera: columna,
  rodilla, cadera, mano); el complemento es para que el médico lo identifique y para el expediente.
- [Aceptada] Se guardan **solo el código y el complemento**; el nombre oficial vive una vez en el
  catálogo y se obtiene por el código. Nunca un código con el nombre de otro.
- Buscador (CIE-10 y CIE-9, igual): al elegir se ve el código con su nombre del catálogo; el
  complemento es aparte, **opcional**, y empieza vacío; lo tecleado en la búsqueda se ofrece con
  un toque («También escribiste: … · Añadir al complemento»), nunca se escribe solo. «Cambiar»
  reemplaza código y nombre; lo que escribió el médico se queda (lo puede borrar él).
- Se muestra código + complemento; sin complemento, código + nombre del catálogo (pantallas e
  impresos: hoja quirúrgica, hoja del día, paquete de urgencia, acta).
- Construcción: migraciones 1134–1135 (las columnas `*_texto` conservan su nombre porque Piso las
  lee, y significan el complemento).
