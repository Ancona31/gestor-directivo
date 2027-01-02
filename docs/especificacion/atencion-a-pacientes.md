# Atención a pacientes · especificación final

27-dic-2026. Pedido 118. Junta turnos, conflictos y consultas de pacientes en un solo canal con jefatura. Ángel aprobó la maqueta completa el 27-dic: «Aprobar las dos». Maqueta: https://claude.ai/artifact/GBdWyw8fKVBPLXmUwV3oAg, versión `1798351577-ab57`. **No se construye nada que no esté en ella.**

Sustituye lo de «Turnos de jefatura» y «Conflictos y autoconsulta» de `administrativo.md`. Origen: `origen/administrativo.md` §6. Donde se contradigan, vale este documento.

**(Á)** lo dijo o aprobó Ángel. **(PM)** lo decidió el Project Manager y se puede deshacer.

## 1. Para qué
- Lo que más tiempo le quita al jefe es la gente que «todo mundo manda a jefatura»: más del 80 % de su jornada. (Á)
- «no solamente es turnos, sino es el canal completo por donde se comunica jefatura con los pacientes». (Á)
- Lo más simple que funcione: sin pasos ni opciones de más. (Á)

## 2. Reglas que no se rompen
- **Dos canales separados.** El paciente nunca ve información clínica, la operación ni la causa interna de una suspensión. Ve frases fijas de Argus y lo que el jefe le contestó. Lo que se le manda se arma con una **lista de lo permitido**, no quitando lo prohibido. (Á)
- **Sin chat.** El paciente escribe una vez y lee la respuesta al volver a entrar; no contesta. (Á)
- **Lo público** (entrada, página del paciente, documentos con QR y tele) cumple lo acordado por mensaje con el PM sobre identidad, contacto e intentos repetidos. Aquí solo va la regla: el detalle se pregunta al PM y no se escribe en el repositorio.
- Nada de otro servicio ni de otro hospital. El servicio, el hospital y los logos nunca van escritos fijos.
- Nada se manda solo ni se conecta con sistemas del IMSS.
- Las quejas y el conteo por médico **solo los ve el jefe**, o quien lo suple: todas. (Á)

## 3. El paciente, en su teléfono

### 3.1 Entrada
- Pide nombre completo, número de afiliación y CURP **del paciente**, aunque lo llene un familiar. Sin dirección. (Á)
- El nombre se compara por palabras, mínimo dos; lo que se escriba de más, hasta dos palabras. Al día, hasta diez nombres distintos por afiliación; repetir uno no cuenta. Al agotarse: «Se intentó muchas veces. Vuelva a intentar más tarde.» (PM, 1-ene)
- Topes, con el mismo aviso: por red, 120 entradas nuevas en 10 minutos; al día, 10 quejas y 20 mensajes sin turno por red, y 20 quejas y 30 mensajes por servicio. Quien ya tiene expediente en el servicio no cuenta ni se detiene, y volver a entrar desde el mismo teléfono tampoco cuenta. (PM, 1-ene)
- Dos formas de llegar: con el **QR de la tele**, que cambia cada día y es lo único que deja sacar turno; o desde casa, con la **dirección fija**, para lo demás. La queja también se manda solo con el QR del día. (Á)
- La dirección fija se copia, se imprime con su QR y se cambia en la parte Tele del jefe; al renovarla, la anterior deja de abrir. La hoja dice que con ese código no se saca turno, para no confundirla con el QR del día. (PM)
- Debajo de los datos, el renglón «Aviso de privacidad» abre ahí mismo el texto y se cierra con otro toque. Sin casillas ni pasos de más; el texto es fijo. (Á)
- Inicio, «¿Qué necesita?», con cinco opciones: *Mi paciente está en piso*, *Incapacidad*, *Tuve un problema con mi médico*, *Mi fecha de cirugía* y *Otro asunto*. (Á)
- En el inicio salen también la última respuesta de jefatura, su turno si tiene uno, sus documentos y su teléfono, con lo acordado por mensaje con el PM (§2).
- Si el paciente falleció, según su expediente del hospital, su página ya no enseña mensajes de jefatura, turno, fecha ni avances: solo «Pase con su médico tratante a recibir informes.» (Á, 30-dic), sin estado, fecha, nombre del médico ni ningún otro dato. Desde ahí no saca turno ni escribe «Otro asunto»; la queja y los comprobantes siguen. El jefe ya no tiene «Contestar» y lo que estaba sin contestar sale de su lista. Lo cumple la base y no se borra nada: si se corrige el egreso, todo vuelve. (PM) Si puede tratarse de otra persona, sí saca turno. (PM)

### 3.2 Datos de contacto
- Teléfono obligatorio y correo opcional. Se piden una sola vez, la primera vez que pide atención o consulta su fecha, y se pueden corregir. El jefe los ve en el caso. (Á)
- «el formulario de telefono a 10 digitos debe de detectar unicamente 10 digitos y no mas como ahora, el correo debe de estar en formato correcto». (Á) No deja escribir letras ni más de diez; con menos, no sigue y dice cuántos faltan. El correo avisa mientras se escribe: «Falta el @…», «Falta lo que va después del @…». Vacío sí se puede.
- Las dos cosas se comprueban también en la base.

### 3.3 Mi paciente está en piso
- «Así va …»: qué ya está, qué falta, fecha probable de su cirugía y la hora del último cambio. Sale solo de lo ya capturado; nadie escribe nada extra. (Á)
- Frases fijas: Estudios de laboratorio, Radiografías, Valoración antes de la cirugía, Donadores de sangre, Material para la cirugía.
- Una valoración de otro servicio que sigue abierta y detiene la cirugía (1507) sale en «Falta»: «Valoración por Cardiología», una por servicio, con el nombre de la especialidad, la que sea (Á, 30-dic): la del catálogo de interconsultas o una de las que la app conoce (`app.especialidades_conocidas`, 1516), aunque se haya escrito a mano, si el texto empieza con ella y no es un antecedente («cirugía cardiaca hace 2 años»). Si no se reconoce, «Valoración por otro servicio». Nunca lo escrito, el motivo ni el resultado. Las de seguimiento que se repiten no salen. (Á, 30-dic; 1508)
- **De quien está internado, «Mi paciente está en piso» y «Mi fecha de cirugía» dicen lo mismo** (Á, 30-dic; 1523). Solo cambia el final: aquí, su turno; allá, «Quiero mi fecha».
- **Siempre dice su médico tratante**; si hoy está ausente y tiene suplente, el suplente. (Á, 30-dic)
- **Va primero, en este orden:**
  1. Quien falleció: «Pase con su médico tratante a recibir informes.» y nada más. (Á, 30-dic) Si se registró por error y el mismo expediente ingresó después y sigue internado, se dice cómo va. (PM, 30-dic)
  2. Grave, también si está programado, es de urgencia o ya se operó: «El paciente está delicado. Pase con su médico tratante a recibir informes.» y nada más. Al quitárselo en Piso regresa lo normal. El turno, la incapacidad y la queja no cambian. (Á, 30-dic)
  3. Pasó a otro servicio: «El paciente actualmente no está con [servicio]. Acuda al servicio en donde se encuentra internado para más información.» El nombre sale de la configuración. En manejo conjunto siguen sus pendientes de aquí. (Á, 30-dic)
  4. Se va a otro hospital, lo diga su envío o la razón de su estado: que está en espera de traslado, sin fecha de cirugía. (Á, 30-dic)
- **Su estado:**
  - En evolución: solo eso y que se acerque a su médico tratante. Sin el motivo ni lo que ya está. Si tiene fecha, también, y la interconsulta o los donadores que falten. (Á, 30-dic)
  - Prealta, ya se puede ir, su salida está en trámite (papeles, material u otra causa que no sea que falta el familiar), y de alta en espera de la ambulancia. La prealta que ya venció se lee como que ya se puede ir. Si se queda, vuelve a su estado. De alta, solo la cirugía que ya tenga fecha. (Á, 30-dic)
  - Ya egresó: «El paciente ya no está en piso. Fecha de egreso: 29 de diciembre de 2026.», hasta 30 días después. Trasladado, o si se fue estando grave, lo mismo: sin decirlo ni enseñar la cirugía que tenía. Pasados los 30 días esa cirugía tampoco regresa, ni la de quien pasó a otro servicio. Si se la pidieron o le pusieron fecha después de irse, sí se dice, debajo de su aviso. En los demás, si tiene otra de consulta externa, debajo va cómo va esa, en las dos pantallas. (PM, 30-dic)
  - Ya se operó o se decidió que no: solo que está en piso, sin decir ni una cosa ni la otra. No llevar protocolo quirúrgico no es que no se opere: si tiene fecha, se dice. Si le falta otra cirugía, cómo va esa. (Á, 30-dic)
- **Su cirugía:**
  - Sin fecha: «Protocolo completo» solo si lo está de verdad, y «Listo, en espera de que le asignen fecha» si además Piso lo da por listo; si no, «Protocolo incompleto» y lo que falta. Si el jefe lo dejó pasar sin completarlo, solo «Listo, en espera de que le asignen fecha». Lo que lo detiene y no se nombra (un resultado, una valoración «no apto», la piel, la transfusión, una tomografía o la radiografía de control) deja «Protocolo incompleto», sin decir qué. (Á, 30-dic)
  - Con su lugar confirmado en Quirófano: «Su cirugía ya está programada», con el día, la hora y «Puede cambiar sin previo aviso, incluso un día antes». Nunca que es urgencia ni que se programó sin su protocolo. Siguen en «Falta» la interconsulta, los donadores y el material. (Á, 30-dic)
  - Apartada, por autorizar o todavía sin lugar: «Su cirugía está en programación. Falta confirmar la fecha.» Sin el día. (PM, 30-dic)
  - Su día ya pasó y nadie la ha cerrado ni movido: «Estamos actualizando su información; vuelva a consultar más tarde.» La urgencia, desde las 07:00 del día siguiente; si espera otra cirugía, se dice esa. (Á, 30-dic)
  - Suspendida y sin otro día: «Su cirugía se suspendió. Jefatura está revisando su caso», sin el motivo; también si todavía no se interna. (Á, 30-dic)
  - «Quiero mi fecha» no sale en una urgencia ni con el paciente grave. El jefe lee «En programación». (PM, 30-dic)
  - La valoración de otra especialidad que siga abierta se sigue diciendo en «Falta», aunque para Piso ya no detenga.
- En espera de cama, en cama de otro servicio o fuera por un estudio: lo mismo, con sus pendientes y su fecha. (Á, 30-dic)
- **Al internado nunca se le pide traer nada ni ir con nadie más:** sus estudios los hace el hospital. Solo se dice lo que falta, como parte de su protocolo. (Á, 30-dic)
- **De consulta externa, las dos pantallas dicen lo de §3.6.** (Á, 30-dic)
- Se encontró y no tiene nada pendiente (cancelada, solicitud retirada, ya operado y en su casa, ingreso anulado, o se fue hace más de 30 días): «En este momento no tiene una cirugía pendiente con [servicio]. Si tiene dudas, pregunte en el módulo de informes.» (PM, 30-dic) Solo si este servicio lo conoce.
- Si no se encontró a nadie con esos datos, y solo entonces (Á, 30-dic): «Revise bien el nombre y el número», con los que escribió ahí mismo para corregirlos, «Buscar otra vez» y «Si están bien, pregunte en el módulo de informes». (Á) No dice por qué ni si esa persona existe. Al corregirlos no se le vuelven a pedir la CURP ni el teléfono que puso en esa página. En «Mi fecha de cirugía», lo mismo.
- No se actualiza sola: lee al entrar, al abrir esta pantalla o «Mi fecha de cirugía», con «Buscar otra vez» y al recargar. Recargar siempre trae lo último, sin volver a pedir los datos ni contar como otra entrada. (Á) Si no hay internet lo dice, con «Volver a intentar»; no enseña lo de antes.
- Las dos listas las dicen las reglas de Piso, siempre con lo de su estancia. «Ya está» un grupo solo si en Piso hay un resultado o una valoración de verdad en todo lo que pide. Lo que nadie pidió, quedó en «No aplica» o el jefe dejó pasar no sale en ninguna lista. (PM) Una valoración «no apto» no es «ya está».
- Un laboratorio con un valor que detiene la cirugía no sale en ninguna lista. «Pregunte cómo sigue en el módulo de informes» sale siempre, para todos (PM), salvo donde se le manda con su médico o a otro servicio.
- La hora es la del último cambio de lo que ahí se ve: no la mueven la cama, otros pendientes, que alguien lo vea ni lo que se calla. Nunca retrocede: se queda la última que se enseñó, aunque un renglón desaparezca. (PM)
- Pide el teléfono una sola vez; sirve también para «Mi fecha de cirugía». (PM)
- Al final, su turno con el jefe: al jefe le sale como «Familiar en piso».

### 3.4 Incapacidad
Los textos de *a dónde ir*, *qué llevar* y las indicaciones se cambian en Jefe → Textos. Los del comprobante son fijos. Al final de cada opción: «¿Ya fue y no se resolvió?» y el turno con el jefe.

1. **No me han pagado mi incapacidad.** Solo la explicación, sin documento: (Á, texto del PM aprobado)
   «Lamentamos la demora con su pago. El pago de su incapacidad no se tramita en este servicio ni con su médico tratante: lo revisa el área de Prestaciones Económicas. Acuda a la ventanilla de Prestaciones Económicas de su clínica familiar o de esta unidad y explique que su incapacidad no ha sido pagada; ahí le dirán en qué va su pago y qué sigue. Si no sabe dónde está la ventanilla o necesita más detalles, acuda al módulo de TAOD de este hospital, donde le orientarán.»
2. **Mi incapacidad tiene un error.** Pide médico tratante, un solo campo «¿Qué está mal y cómo debe decir?» («se pide que se diga el error y luego que corregir, creo que es un poco redundante») y la razón social de su empresa. Lleva «una copia o foto de la incapacidad» con el error. (Á)
3. **Me hacen falta días de incapacidad.** Pide médico, del día al día y razón social. «el paciente debe llevar las ultimas 3 incapacidades, en foto o en copia». (Á)
4. **No me dieron mi formato ST-2**, de alta por riesgo de trabajo. Pide médico. «debera presentar de manera obligatoria ademas la copia de su ST7 ya calificada por salud en el trabajo». (Á)

En las tres últimas va con su médico tratante en los días y el horario de su consulta, y pregunta los días a la asistente médica. Sale un **comprobante** que se descarga o imprime, y se puede corregir. (Á)

### 3.5 Tuve un problema con mi médico
- Es para que el paciente se sienta escuchado y se le pueda dirigir: no es para darle seguimiento desde aquí. (Á)
- **Solo con el QR del día**, el de sacar turno. Desde la dirección fija la opción no se toca y dice en un renglón que se hace en el hospital. Ni el QR de ayer ni una página que se quedó abierta desde ayer sirven: se le pide escanear el de hoy. Lo decide la base, con el día del hospital. (Á)
- Una por paciente al día. (Á)
- Elige al médico y cuenta qué pasó. No cuenta como queja nada de Incapacidad. (Á)
- Lleva un folio que empieza cada año (2026-118), de control interno: el paciente no lo ve al mandarla ni vuelve a consultarla. Sale con el jefe y en la hoja que va al TAOD. (Á)
- Después de enviarla: «Sentimos mucho lo que le pasó. Gracias por decírnoslo. Todos los días nos esforzamos por darle un mejor servicio. Su queja quedó registrada.». (Á)
- Aviso: «Si el problema está relacionado con la expedición de incapacidades, le recomendamos sacar turno con el jefe». (Á)
- Dos salidas: (Á)
  - **Hablar con el jefe:** turno, si queda para hoy. Si no, o si está en su casa, que venga en el horario de jefatura y lo saque allá.
  - **Cambiar de médico tratante:** escribe el motivo y sale el documento, sin firma de jefatura. «Enséñela en el módulo de TAOD y Trato Digno. Ahí le ayudan con su cita».

### 3.6 Mi fecha de cirugía
- De quien está internado, lo de §3.3. Lo que sigue es de consulta externa, y es lo mismo en «Mi paciente está en piso».
- **Lo vencido, por su nombre:** «Sus laboratorios están vencidos. Acuda por favor a jefatura a renovarlos.»; igual la valoración preoperatoria y la preanestésica, y si son varias, juntas. (Á, 30-dic) No se repite en «Falta».
- Una urgencia de quien no se ha internado: «Su cirugía está en programación. Falta confirmar la fecha.», sin decir que es urgencia. (PM, 30-dic)
- En qué paso va (Solicitud, Estudios, Fecha, Cirugía), qué le falta y la fecha probable, con «Puede cambiar sin previo aviso, incluso un día antes». (Á) Con dos puestas, la más próxima; si su día ya pasó y Quirófano no la ha cerrado ni movido: «Su cirugía estaba programada para el [fecha]. Estamos actualizando su información; vuelva a consultar más tarde», con «Quiero mi fecha».
- Con fecha dice también la **hora programada**, aquí y en «Mi paciente está en piso»: «8:00 de la mañana». (Á, 29-dic)
- Con fecha, y solo si no está internado: «Esté atento al teléfono que le dio a su médico cuando programó su cirugía. Trabajo social le llamará ahí para confirmarla». No enseña el número ni se cambia desde aquí. Al internado no se le llama: no le sale. (Á, 29-dic) Sin teléfono en la solicitud de su cirugía tampoco sale. (Á, 29-dic)
- Sin fecha: «Quiero mi fecha», una vez al día. (Á)
- Suspendida: «Jefatura está revisando su caso», luego «Se está reprogramando» y después la fecha nueva. Si le falta algo que no ha llevado: «Le falta: …. Acuda por favor a jefatura.» (PM, 30-dic) Nunca la causa interna. (Á)

### 3.7 Otro asunto
- Antes de escribir le enseña los cuatro temas: «Antes, vea si es uno de estos». Si no, escribe por qué quiere hablar con el jefe: con el QR saca turno; desde casa, se envía. (Á)

### 3.8 Su turno
- Número, cuántas personas hay antes, y «Vale solo por hoy. Esté pendiente de la pantalla de la sala. Para ver aquí cómo va, vuelva a cargar esta página». No se aparta para otro día. (Á)
- No se actualiza sola: lee al entrar, al abrirla y al recargar, como las demás. (Á, 30-dic) Recién sacado no vuelve a preguntar. Al recargar se queda en esta pantalla, solo en esa pestaña y con la sesión viva; si volvió a leer el QR, empieza en el inicio. La tele de la sala sí sigue sola. Sin internet lo dice, con «Volver a intentar».
- Al terminar: a quien sí entró con el jefe, «Ya pasó. Gracias por venir.»; a quien no llegó, o abre un turno de otro día, «Su turno ya pasó.» (Á, 30-dic)
- Si el jefe se lo quitó hoy: «Su turno se canceló.» y «Si quiere hablar con el jefe, pregunte en jefatura.» Puede sacar otro con el QR del día. (Á, 2-ene-2027)

## 4. Los cuatro documentos
- Uno solo de diseño: en el teléfono y en hoja carta. «el header del documento debe ser un membrete similar a los documentos oficiales como solicitudes de servicio de la unidad»: institución, hospital y servicio en grande, con los dos logos que ya se suben en Configuración (hospital a la izquierda, servicio a la derecha). Sin logo, solo el nombre y sin hueco. Sin escudos ni claves de formato inventados. (Á)
- Se parte de `src/lib/pdf/plantillas/formatos/piezas.tsx`. Con el nombre de hospital más largo, sigue en una hoja.
- QR pequeño: abre **solo ese documento**, con dirección imposible de adivinar, y vence a los 30 días. (Á el QR; PM el plazo)
- Quien no tenga impresora lo imprime en el módulo de TAOD con ese QR. (Á)

**Solicitud de cambio de médico tratante** («esta bien el documento»), con el folio de la queja. Se abre al terminarla, para guardarla o imprimirla (Á):
> Yo, [nombre], con número de afiliación […], paciente del servicio de [servicio], deseo cambiar de médico tratante para recibir una segunda opinión. Actualmente me atiende: [médico]. Motivo: […]
> **Para el Técnico de Atención y Orientación al Derechohabiente (TAOD).** El servicio de [servicio] solicita su apoyo para dar seguimiento a la queja de este paciente y resolver su cambio de médico tratante. Favor de acompañarlo con el asistente médico del servicio para que se le asigne una cita de primera vez prioritaria, lo antes posible, con otro médico según disponibilidad.

**Comprobantes de incapacidad**, con folio aparte (INC-2026-043): *Solicitud de corrección de incapacidad*, *Solicitud de días de incapacidad* y *Solicitud de formato ST-2*.
> [Médico] · Servicio de [servicio]. De la manera más atenta le solicitamos su apoyo para dar solución a [nombre], con número de afiliación […], quien **refiere** que su incapacidad tiene un error / le faltan días de incapacidad / no recibió su formato ST-2.
> Corrección que solicita / Días sin cobertura que refiere · Razón social de su empresa · Presenta
> Atentamente, Jefatura de Servicio

| | Presenta | Nota para el paciente |
|---|---|---|
| Error | Copia o foto de la incapacidad con el error | La corrección está sujeta a la disponibilidad de su médico tratante, quien le indicará cuándo acudir para realizarla. |
| Días | Sus últimas 3 incapacidades, en foto o copia | La revisión de sus días está sujeta a la disponibilidad de su médico tratante, quien le indicará cuándo acudir. |
| ST-2 | **Obligatorio:** copia de la ST-7, ya calificada por Salud en el Trabajo | La entrega de su formato está sujeta a la disponibilidad de su médico tratante, quien le indicará cuándo acudir. |

## 5. El jefe: «Atención a pacientes», en Administrativo
Cuatro partes: Pacientes, Quejas, Textos y Tele.

- **Pacientes.** Una lista con filtro por motivo: Suspendidos, Buscan fecha, Incapacidad, Quejas, Otros y En piso. Arriba los que están afuera, por orden de turno, con «Siguiente paciente»; puede tocar a otro. Con quien llamó: «Ya entró» y luego «Terminó», que deja la tele libre; si no llega, «Siguiente paciente» y su turno queda como «No llegó», con lo que escribió todavía por atender. Abajo, los suspendidos sin fecha nueva y los que escribieron desde su casa. Quien solo consultó no sale. (Á)
- **El día, siempre a la vista** (Á, aprobada el 30-dic-2026, maqueta `origen/maquetas/pacientes-del-jefe.html`; 1505). Arriba de Pacientes, una tarjeta con cuántos lugares quedan, el horario, «Agregar turno» y una casilla por turno: ya pasó, no llegó, contigo, espera, fuera de cupo o libre. Al tocar un número se abre ese paciente. Abajo, cuándo son los turnos del siguiente día que toca. Llena, «Ya no hay lugares hoy» y cuántos faltan por pasar.
  - **Listos y sin fecha:** solo cuando nadie espera afuera, después de los suspendidos y de quienes escribieron. Son los de la lista de espera de Quirófano a los que no les falta nada, piso y consulta externa; primero quien lleva más días. «Programar» abre Quirófano con el paciente elegido. No pide datos nuevos. Quedan fuera los detenidos, los de protocolo incompleto o laboratorios alterados, los de estudios vencidos y los que no tienen pedido su material. Se leen solo cuando salen.
  - **Ya pasaron hoy:** al final, quiénes pasaron y quiénes no llegaron. Nadie captura nada.
  - Todo lo que la lista ya hace se queda.
- **Turnos de personas sin expediente** (Á, 2-ene-2027, «Sí, así»; 1568). En la tarjeta del día, «Hay N turnos de personas sin expediente aquí» y «Revisar», solo si alguno espera. Abre «Turnos de hoy»: todos los que esperan, con esos marcados «Sin expediente aquí» y su botón «Quitar». No tener expediente no dice nada de la persona: puede venir por primera vez. Nada se quita solo.
  - Un toque lo quita y se deshace en su renglón o, al cerrar, arriba. Sale de la lista y de la tele, y su lugar queda libre; su número no se vuelve a dar. No se borra de la base.
  - Lo que escribió al sacarlo se va con su turno y regresa al deshacer; si después escribe otra vez, sale. Si su lugar ya se dio, al deshacer hay uno más del límite. Si ya sacó otro turno, se queda con ese.
  - No cuentan los que agregó el jefe ni a quien ya llamó. Solo el jefe o su suplente, y solo los de hoy.
- **El caso:** motivo, lo que escribió, en qué va su cirugía, su médico, días de espera, si está listo o qué falta, cuántas veces pidió su fecha, contacto, y visitas anteriores con lo que se acordó. (Á)
- **Contestar:** con sus propias respuestas, que crea, cambia y borra, o con un texto directo. Siempre a la vista: «Esto lo lee el paciente o su familiar». (Á)
- **Buscan fecha:** primero quien lleva más días; desde ahí se programa. (Á)
- **Suspendidos:** la **misma lista que Quirófano**, piso y externos sin fecha nueva, primero los de hoy; salen al reprogramar, retirar o cancelar. La causa real, solo para él. (Á) Se le puede escribir a quien ya entró a la página y dejó su teléfono. Si no ha entrado, solo «Reprogramar».
- **Reprogramar:** abre lo que ya existe en Quirófano (`/quirofano?programar=<cirugía>`) con el paciente elegido y un botón temporal, «Regresar a Atención a pacientes», que se quita al programar o salir (`&regreso=<cirugía>`). De sala de la colegiada, abre la mesa (`/quirofano/colegiada?programar=<cirugía>`) y no lleva ese botón. Si algo lo detiene, dice por qué. No hay otra forma de programar. (Á)
- **Turnos:** horario, límite por día y el límite de un solo día. Solo el jefe agrega un turno fuera de cupo, y queda marcado; así entra también quien no trae teléfono. Sin tablet. (Á; PM)
- Si lleva 20 minutos con el mismo paciente, la pantalla avisa «¿sigues aquí?» sin sonido. (Á el aviso; PM el tiempo)
- **Quejas:** cuántas van en el año, por médico y una por una. (Á) Se puede pasar a los meses anteriores; el total es el del año del mes que se mira.
  - Están solo aquí: no se mezclan en Pacientes. Quien además sacó turno sale allá por su turno. (Á)
  - No se contestan por escrito. (Á)
  - **Descartar**, de un toque y con «Deshacer»: deja de verse y no cuenta en el total ni contra el médico. No se borra de la base. (Á)
- **Textos:** los de Incapacidad.
- **Quirófano, ojito** junto al nombre si el paciente ya vio esa fecha; al tocarlo, cuándo. Al mover la cirugía se apaga solo, sin preguntar nada. (Á) También si solo cambia la hora (Á, 29-dic): cuenta lo último que vio.

### 5.1 Apagar la página de los pacientes (Á, 30-dic; 1526)
- Arriba de todo, solo el jefe y su suplente: un botón apaga de una vez lo que pacientes y familiares abren sin cuenta, por seguridad. Pregunta antes de apagar; encender es un toque. Dice quién la apagó y cuándo.
- Se apaga: sacar turno, piso, fecha, incapacidad, quejas y cambio de médico, otro asunto, los comprobantes y solicitudes ya hechos, y el QR de la tele, de las hojas y de los comprobantes de cirugía. El paciente lee «Por el momento esta página no está disponible» y «Pregunte en jefatura.»; quien abre un comprobante, «Por el momento no se puede consultar este comprobante» y «Pregunte en jefatura.».
- El sello del QR de ese día se queda en la barra de direcciones del paciente hasta que se encienda y recargue.
- Sigue igual: lo guardado, los turnos ya sacados, la tele (sin QR), el trabajo del personal y los otros servicios. Los 30 días de un comprobante siguen corriendo. El jefe puede abrir la solicitud de una queja.
- Renovar el enlace no la enciende, y encender no cambia el enlace. El comprobante de cirugía que se imprime mientras está apagada sale sin dirección.
- La regla está en la base (`app.atencion_apagada`): cada función que contesta sin cuenta la revisa antes de leer nada más. Una función nueva del paciente debe partir de `app.atencion_persona_de`, y se anota en la prueba 1526. El estado y su historia, por servicio, en `privado.atencion_pagina`; sin renglón, encendida.
- Si se apaga mientras alguien escribe, lee el aviso ahí mismo y no pierde lo escrito; al encender, sigue con su sesión.

## 6. La tele
- **Lista de turnos** (Á, maqueta `origen/maquetas/lista-de-turnos-tele.html`; 1468). Ocupa dos tercios de la pantalla: una casilla por turno con su número y «María G.», nunca a qué viene, y las que faltan como «Libre». Cada una dice cómo va: espera, «Pase», «En atención», ya pasó (palomita) o «No llegó».
  - Arriba: quién pasa («Pase, turno 6»), quién está con el jefe («Turno 6 · Tomás V. está con el jefe») y cuántos lugares quedan. Sin nadie, «3 lugares libres para cita con jefatura de servicio» (Á, 30-dic).
  - Llena: «Por el momento ya no tenemos citas con el jefe», y el QR invita a preguntar sin turno.
  - Si hoy no toca, «Hoy no hay turnos con el jefe»; antes de abrir, «Los turnos se dan de 8:00 a 11:00»; pasada la hora, «La hora de turnos ya pasó». Con el mensaje del jefe o cuándo regresar.
  - Caben 30; con más de 20, de cinco en cinco. Si no caben, salen primero los que ya pasaron.
  - El jefe la prende o la apaga; no se borra. Apagada, queda solo quien pasa, en grande, y el QR. Sustituye al anuncio que se escribía solo («Quedan 6 de 20 turnos»), que ya no sale. (Á)
- A la derecha, los anuncios y el QR del día. (Á)
- Al cerrar la jefatura el día deja de enseñar turnos y nombres: quedan los anuncios y el horario. Cierra cuando pasó su hora y el jefe ya no tiene a nadie. (PM) Entre que termina con uno y llama al siguiente no se cierra: mientras alguien espere, da el tiempo de «¿Sigues aquí?» (20 minutos). (propuesta)
- Los anuncios cambian solos, con «gráficos discretos» y «un poquito de color»; «algo que no sea solo texto plano». El jefe los escribe, los prende o apaga, o sube una imagen. Ningún anuncio lleva pacientes. (Á)
- Cambian cada 7 segundos, con marcas de cuántos son. Sin ninguno sale «Jefatura del servicio». (Á, maqueta)
- En Jefe → Tele, cada uno se ve como sale: se cambia, se borra (con Deshacer) o se apaga. Cinco dibujos para escoger, hasta 60 letras y una segunda línea de 80, o una imagen, que va sola. Hasta 20. (Á, maqueta; el tope, propuesta) La imagen de un anuncio borrado deja de verse y, un día después, se borra al subir otra.
- Las imágenes se guardan en un almacén privado, vueltas a hacer en JPG y sin datos de la cámara; la tele las pide con su dirección y solo recibe las que enseña hoy. (1447)

## 7. Se quitó: no se construye
El documento anterior de la queja, que se imprimía y firmaba; la tablet; el turno desde casa o para otro día; la lista de espera; el chat; prometer respuesta o resultado; estados «resuelto, pendiente o canalizado», hora estimada y estadística de espera; «incapacidad original» en cualquier parte.

## 8. Lo que ya hay y se aprovecha
- `turnos`, `turnos_jornadas`, `app.tomar_turno`, `app.fn_turno_jefe` y el horario de `/jefatura/turnos` (0031, 1372, 1410): número por orden, cupo, hora del hospital y un solo turno abierto por paciente. No hay cómo llamar ni cerrar.
- Direcciones públicas que se pueden volver a copiar sin guardarlas (1394, 1415) y frenos por origen (0825).
- Membrete y logos de los formatos impresos; reprogramar y suspendidos de Quirófano.

## 9. Reparto en PR
Cada uno sirve por sí solo, con sus pruebas de dos hospitales.

| | Qué queda funcionando | Revisa |
|---|---|---|
| 1 | Turnos: el jefe agrega, llama y cierra; límite de un día; aviso de 20 minutos; la tele enseña los turnos y cuántos quedan | Acceso |
| 2 | Entrada del paciente, contacto, turno con el QR, «Otro asunto» y respuestas del jefe | Acceso |
| 3 | Incapacidad: los cuatro casos, tres comprobantes con QR y Textos | Acceso, Quirófano |
| 4 | Quejas con folio, por médico, y el documento de cambio de médico | Acceso, Quirófano |
| 5 | Mi fecha de cirugía, «Buscan fecha» y el ojito en Quirófano | Acceso, Quirófano |
| 6 | Suspendidos y Reprogramar, con el regreso | Quirófano |
| 7 | Mi paciente está en piso | Acceso, Piso |
| 8 | Anuncios de la tele, con plantillas e imagen | Acceso |

Migraciones provisionales, de la 1432 a la 1659. El número final lo da el PM al unir.
