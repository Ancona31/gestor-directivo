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

## Decisiones del 12 al 17-dic

Vienen de la rama `quirofano`, comprobadas contra `develop` el 30-dic. Aquí va la regla; el detalle de lo
construido está en el documento que se cita.

**Material de los pacientes de piso (12 y 16-dic)**

- [Ángel] «llega una fractura y al ingreso debe decir: ¿este paciente requiere cirugía? Sí. ¿Requiere material de
  osteosíntesis? Sí o no.» La pregunta es obligatoria al ingresar con protocolo y al iniciar el protocolo. Construido
  (0968).
- [Ángel, 16-dic; sustituye lo del 10-dic] «al programar al paciente me dé la opción de agregar material de
  osteosíntesis, ya sea desde piso o desde el tablero… no me debe bloquear». Construido (`quirofano-servicio.md`
  §6 bis).
- [Ángel, 23-dic; sustituye elegir el material desde el propio ingreso] El ingreso «nada más continúa»: guarda el sí o el
  no, y al final queda el pendiente «Elegir material de osteosíntesis». También se puede elegir al programar. Construido.

**Ingreso posquirúrgico de urgencia (12 y 16-dic)**

- [Ángel] «Evidentemente es un ingreso, pero también debe contar como cirugía… Y debe registrarse como posoperados.»
  Registra o liga su urgencia, pide su cierre y sale en la entrega de guardia como ingreso y como posoperado.
  Construido (0967 y 0969).
- [Ángel] Si ese ingreso se anula, «la cirugía se quita también: no hubo procedimiento quirúrgico, no hubo cirugía».
  Construido (0972 y 0977).

**Cierre (14 y 16-dic; `quirofano-dia.md` §3)**

- Cerrar, suspender o cancelar no es un cambio después de publicar ni pide reimprimir la hoja. Construido (0963).
- [Ángel] «Piso no tiene nada que ver con el cierre quirúrgico.» Solo si la cirugía pasó sin cierre sale en Piso «Cerrar la
  cirugía», que abre el cierre completo y no se palomea. Construido (0970 y 0971).
- [Ángel] «piso no decide cómo se va a ir el paciente, lo decide el médico de base después de que lo opera». «¿Cómo
  sale?» (alta, prealta o en evolución) va en el cierre, por QR y a mano. Construido.
- Quinta razón para quedar en evolución: **«Por petición del médico de base»**, que obliga a escribir por qué; debe salir
  igual en el cierre y donde Piso pregunta la razón: en «Salida del operado» y en el ingreso de quien llega ya operado.
  Construido en los tres.

**Hoja quirúrgica (16-dic)**

- [Ángel] «Quisiera que fuera uno por evento»: un QR por cirugía, el mismo en cada impresión. Construido (0966).
- [Ángel] «Que cualquiera pueda imprimir la primera impresión también»: jefe, suplente, médicos de base y residentes.
  Construido (0972). Imprimir de golpe todas las del día sigue siendo del jefe y su suplente.

**Buscador de procedimientos (16-dic)**

- [Ángel] Solo procedimientos quirúrgicos, con las palabras que usa el cirujano, sugerencias de respaldo y complemento.
  Las biopsias abiertas y las infiltraciones se quedan. También en el ingreso de Piso, «¿Qué cirugía se le hizo?».
  Construido.

**Concentrado de solicitudes (14 y 16-dic)**

- [Ángel] «debe poder ver las solicitudes de cirugía de la consulta externa… a modo tabla, un concentrado de todas las
  solicitudes del servicio». Jefe y suplente ven todas, por médico de base y por patología, también en el teléfono; el
  médico de base ve las suyas. Construido (maqueta: `docs/maquetas/quirofano-solicitudes-concentrado.html`).
- [Ángel] De ahí saldrá la estadística: «qué médico programa más, qué médico programa menos, qué médico opera más, qué
  médico opera menos… qué diagnósticos son los más frecuentes». **Falta, por decisión:** va con Indicadores.

**Colegiada y tablero (16 y 17-dic)**

- [Ángel] El moderador que no es jefe sí edita los días y las horas de la junta. Construido.
- [Ángel, 17-dic] Operada, verde; suspendida, roja; cancelada, roja y tachada. Construido en «Mi servicio»
  (`quirofano-servicio.md` §5). En la mesa de la colegiada manda lo posterior: las operadas siguen en su lugar y las
  suspendidas y canceladas no se ven ahí (`quirofano-colegiada-mesa.md` §3).
- [Ángel, 17-dic] El envío del enlace al cerrar la junta y el aviso de junta sin cerrar, por Telegram, quedan para el final.
  **Falta, por decisión:** hoy el enlace lo comparte el moderador y el aviso sale dentro de la app.
- [Ángel] El PDF del Cuadro Básico del IMSS es público y se queda en el repositorio.

## Egresar a un paciente con cirugía programada (26-dic; maqueta aprobada por Ángel)

- [Ángel] «el espacio del quirófano se tiene que liberar para poder usarlo otra vez.» El 26-dic dijo además que estaba
  bien que contara como suspendida; **lo cambió el 30-dic:** «simplemente se libera el lugar y ya», sin contar. Del
  aviso: «el jefe sí, al proveedor, pues solamente un aviso discreto, que tal cirugía se canceló. Y ya.»
- **Al confirmar el egreso** se quitan todas las cirugías vivas de ese internamiento, también las de urgencia con
  fecha, las de consulta externa ligadas y las que están en salas de la colegiada, aunque quien egresa no modere.
  Sala y hora quedan libres en ese momento, también si es hoy o si el día ya se liberó.
- **Cómo queda:** cancelada, tuviera lugar o no (1529), con «Egresó: ya no se quiere operar», «… alta voluntaria», «… ya
  no necesita cirugía», «… traslado a otra unidad», «… pasa a otro servicio» u «… otra causa» y lo que se escribió. Son
  motivos aparte: no están en la lista oficial de causas; la defunción lleva su causa oficial. No cuenta como
  suspendida, sea del día que sea. Sale de los tableros, de «Hoy», de la cola y de «Suspendidas»; no se ofrece
  reprogramarla y su solicitud de consulta externa se cierra. En el historial del paciente se lee «Se canceló: …».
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
- **Construcción (1424):** `app.egreso_cirugias`, `app.egreso_quitar_cirugias` y `app.egreso_regresar_cirugias`, internas:
  las llama solo la función de egreso de Piso dentro de su guardado. El pedido lo apartan y lo regresan las piezas de
  Material. Orden de candados: internamiento, paciente, turno, cirugía.
  Las que ya estaban suspendidas vienen aparte, en `ya_suspendidas`. Al regresar, `material.resultado` dice `igual` (nada
  cambió) o `solicitado` (hay que confirmarlo otra vez), en las dos listas; nulo si no había pedido o ya vale otro. Se llaman en todo egreso y al deshacerlo,
  aunque la lectura no traiga ninguna viva; en un egreso «repetido» o que otra persona ya regresó, no.

### Qué cuenta como suspendida (Ángel, 30-dic; 1529)

- La regla está en `quirurgico.md` §9.2, punto 2. La decide la base al suspender o cancelar y la guarda en
  `cirugia_suspensiones.cuenta_en_estadistica`; nadie la cambia después. Lo ya registrado se clasificó igual.
- **La leen todos los conteos:** «Cirugías» del tablero de jefatura y de la guardia, por el día que tenía la cirugía y no por
  cuándo se registró; las veces suspendida de cada solicitud; el acta y la junta colegiada.
- Lo que solo enseña la cirugía (listas del día, «Suspendidas», su ficha) no depende de este dato.
- El porcentaje de suspensión todavía no se construye.

### Cuando el ingreso fue un error (27-dic)

- «Retirar por error» y «Anular ingreso» no son un egreso: ese ingreso no debió existir.
- [Ángel] **La que ya venía de consulta externa** conserva su fecha, su sala y su material. Solo se separa del ingreso y
  vuelve a ser de un paciente externo; si estaba suspendida, sigue en «Suspendidas».
- **La pedida dentro de ese ingreso, y la urgencia,** quedan canceladas con «Registro por error»: se libera la sala, se
  cancela el material y se avisa al jefe. No cuentan como suspendidas. No se detiene porque su hora ya haya pasado. La
  urgencia sale también de la guardia y de la entrega.
- **Una realizada no se toca.** Al anular el ingreso, la que no se pidió desde Piso se separa, como antes.
- **Al regresar al censo** vuelve a su lugar si sigue libre y, si no, queda por programar. La que se separó se liga otra vez
  si nadie la canceló ni la ligó a otro ingreso; si le cambiaron la fecha, conserva la nueva.
- Todo egreso de verdad sigue quitando también la de consulta externa.
- **Construcción (1476):** las mismas funciones de arriba, con el motivo `registro_error` y el ingreso ya invalidado. Al quitar,
  las separadas vienen en `separadas`; al regresar, en `ligadas` (`ligada` o `sin_cambio`). `app.egreso_cirugias` dice el
  `origen` de cada una (`piso`, `externa` o `urgencia`).

## Código y complemento (decisión de Ángel, 18-dic)

- [Ángel] «Se guardan dos datos, tanto del diagnóstico como del CIE-9: el código… y aparte el
  complemento». Ejemplo: diagnóstico **M48.0** (catálogo: «Estenosis espinal») + complemento
  «Estenosis L4-L5 Schizas C»; operación CIE-9 de fusión lumbar por técnica posterior + complemento
  «Instrumentación transpedicular L4-L5 con resección del arco posterior».
- [Ángel] El código es lo que estandariza la estadística (quién opera más, qué se opera: columna,
  rodilla, cadera, mano); el complemento es para que el médico lo identifique y para el expediente.
- [Aceptada] Se guardan **solo el código y el complemento**; el nombre oficial vive una vez en el
  catálogo y se obtiene por el código. Nunca un código con el nombre de otro.
- Buscador (CIE-10 y CIE-9, igual): al elegir se ve el código con su nombre del catálogo y, aparte,
  el complemento, obligatorio (1136). Lo que lleva y el lado: sección siguiente. «Cambiar» reemplaza
  código y nombre; lo que el médico editó se queda (lo puede borrar él).
- Se muestra código + complemento; sin complemento, código + nombre del catálogo (pantallas e
  impresos: hoja quirúrgica, hoja del día, paquete de urgencia, acta).
- Construcción: migraciones 1134–1135 (las columnas `*_texto` conservan su nombre porque Piso las
  lee, y significan el complemento).

### Lo escrito ya es el complemento, y el lado se lee de ahí (Ángel, 26-dic)

**Cambia lo del 18-dic** («nunca se escribe solo», con su botón «Añadir al complemento») y **quita la
pregunta «¿De qué lado?»** de la solicitud de consulta externa.

- [Ángel] «Aquí se tiene que reteclear el complemento, si bien es cierto que hay un botón que dice
  añadir al complemento, eso solo agrega clics; en la parte del complemento debe aparecer lo escrito ya
  listo para completar el complemento o agregar más caracteres según sea el caso, esto aplica tanto para
  el diagnóstico como para el procedimiento».
- [Ángel] «Hay una pregunta que dice ¿de qué lado? Esto a pesar de seleccionarlo no veo que aparezca en
  ningún lado, o le damos un uso o se elimina, sugiero que se elimine […] y qué pasa si le elige algo que
  no tiene nada, como apendicitis o diverticulosis».
- [Aprobada] «Propuesta 1 con aviso», y «Aprobar la lista» de los códigos que avisan.
- **Dónde:** las pantallas de Quirófano que usan el buscador: solicitar, programar («Falta el código» y
  «Sin código»), urgencia, «No, fue otra» del cierre y pendientes de la colegiada.
- [Ángel] «Dejar Piso igual»: ni su diagnóstico, ni su pregunta del lado, ni la cirugía de urgencia que
  se registra al ingresar cambian.
- **Al elegir**, lo tecleado queda en el complemento con mayúscula inicial y el cursor al final. Una
  palabra a medias se completa con el nombre del código; las siglas se respetan. Si se buscó por código,
  queda vacío. Se acepta un complemento igual al nombre del código.
- **Al cambiar de código:** si nadie tocó el texto, entra lo nuevo; si ya se editó, no se pisa y se dice
  «Cambió solo el código. Lo que escribiste se quedó igual.»
- **El lado se lee de lo escrito.** Si el diagnóstico dice derecha o izquierda y su código amerita lado,
  la operación lo trae puesto, a la vista, con su porqué («"derecha" se puso solo porque lo dice el
  diagnóstico. Bórralo si no va.»). Si se borra, no vuelve.
- **Si ninguno lo dice** y el código lo amerita: «No dice de qué lado.» con Derecha, Izquierda y Ambos.
  Si dicen lados contrarios: «El diagnóstico y la operación dicen lados distintos. Revísalo.» Ningún
  aviso detiene.
- **Qué códigos avisan:** solo los de `quirofano-codigos-con-lado.md`. Es una lista de Quirófano, aparte
  de `admite_lado`, que es de Piso.
- Lo que se lee se guarda en `cirugias.lado` y sigue llegando a Piso. Lo ya guardado no cambia. Una
  página vieja abierta, que todavía manda el lado, sigue funcionando.
- Construcción: migración 1408; `src/lib/dominio/quirofano/complemento-escrito.ts` y
  `codigos-con-lado.json` (la única lista).
