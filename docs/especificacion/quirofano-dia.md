# Especificación · Día de quirófano: publicar, hojas, cierre, suspensión y urgencias (borrador 1, 10-dic-2026)

**Estado: aprobado por Ángel para construir (11-dic-2026); ver `quirofano.md`.** Origen:
`docs/especificacion/origen/dia-de-quirofano.md`, `origen/quirurgico.md` §8, §10, §11 y §15,
`docs/decisiones/2026-11-30-cirugias-sin-salida.md` y `docs/especificacion/censo.md` §15 (formulario de
cierre). Lo que no salió de Ángel va marcado **(por confirmar)**.

## 1. Publicar la programación de mañana

> **22-dic:** ya no la publica el jefe. El día de todos los servicios queda publicado cuando un
> moderador libera la programación oficial (`quirofano-colegiada-mesa.md` §11). Lo demás de esta
> sección sigue igual.

- La programación de un día es **tentativa** hasta que el jefe la **publica**; después, todo cambio
  queda marcado («cambió después de publicar»).
- Al publicar se ofrecen dos impresos: **Hoja del día** y **Imprimir hojas quirúrgicas** (todas las
  de las cirugías de ese día, una por cirugía, con su QR). Se imprimen a más tardar un día antes y
  se entregan a la jefatura de anestesia; se anexan al expediente del paciente en quirófano.
- La vista de mañana (y la de hoy) es el mismo tablero del servicio: las cirugías **se arrastran y
  sueltan** para cambiar de turno u hora, igual que en el tablero y en la colegiada, con las mismas
  reglas (nada se encima; mover es instantáneo, con «Deshacer»). Si ya estaba publicada, el cambio
  queda marcado y se ofrece reimprimir su hoja.
- Es del servicio, no de la colegiada.

## 2. Impresos (todos con la estética del censo impreso)

Barras verdes, logo e identidad de la unidad configurados en Jefatura, texto ajustado sin encimarse.

- **Hoja del día**: por sala y turno, en orden: hora, paciente, NSS y agregado, cama o «consulta
  externa», diagnóstico, cirugía, cirujano, material (sistema y estado), sangre (paquetes y tipo) y
  avisos.
- **Hoja quirúrgica por cirugía**: datos del paciente y de la cirugía, cirujano con nombre completo y
  matrícula, material, sangre, **QR** para cerrar la cirugía y código de barras para la hoja de
  consumo de enfermería (bloque Administrativo). El QR deja de servir al cerrarse la cirugía (por
  confirmar).
  La hoja quirúrgica no lleva recuadro de «Anotaciones en quirófano» (Ángel, 11-dic: quitarlo,
  «para que quede más limpia»).
- **Paquete de urgencia**, tres hojas, una por página: solicitud quirúrgica de urgencia (es la que
  lleva el QR para registrar cómo terminó), laboratorios de urgencia (biometría hemática y tiempos)
  y solicitud al banco de sangre (con esa misma hoja se hace el cruce; no hay hoja aparte de
  pruebas cruzadas).

## 3. Cierre de la cirugía (QR)

- El residente o el médico de base escanea el QR de la hoja: abre directo el cierre de esa cirugía.
  Al guardar pide nombre y PIN; si el teléfono ya está registrado, no pide nada. Queda a nombre de
  quien lo llenó.
- No hay botones de «entró» y «salió» en vivo: las horas se capturan en el cierre.
- Formulario, en este orden y con el menor número de toques (objetivo: 6):
  1. **¿Se operó?** Sí / No se operó. Ya en su día viene en «Sí» (el caso común); desde la misma
     pantalla se registra también que se suspendió o se canceló (QR, «Cerrar a mano» o el pendiente
     de «sin cierre»: el jefe, 16-dic).
  2. Si sí: **¿Fue la planeada?** Sí / No (si no, cuál se hizo, con el buscador CIE-9).
  3. Complicaciones: No / Sí (cuál).
  4. Sangrado en ml (rápidos) y horas de entrada y salida de quirófano.
  5. Quién operó (precargado; solo el jefe y los médicos de base: si operó un residente se elige al
     médico responsable, y un suplente se da de alta como médico de base; la ayuda está ahí mismo.
     Ángel, 23-dic), cirugía mayor y **tipo de herida, que siempre se elige** (limpia,
     limpia contaminada, contaminada, sucia o infectada); no viene marcada.
  6. **Material usado**: qué opción se usó, o «No se usó», y de cada pieza sus medidas y cuántas. **No
     detiene el cierre** (Ángel, 22-dic): lo que falte queda «Falta material usado»
     (`material-de-osteosintesis.md` §7 ter).
  7. Guardar. Dispara lo ya decidido en Piso (radiografía y Hb de control, salidas del operado).
- **«Salió como se planeó»** (Ángel, 23-dic; en todos los tamaños): un botón arriba de «¿Se operó?»
  que de un toque contesta lo normal: se operó, fue la planeada, sin complicaciones. El
  material usado no lo contesta: ahora lleva medidas y se anota ahí mismo o después. Las horas, quién operó y cirugía mayor ya venían puestas.
  - Solo pide el **sangrado** y el **tipo de herida**, que nunca se precargan («Limpia» de fábrica está
    descartado). Si falta otra cosa obligatoria, también la pide: quién operó (nunca se propone a
    quien captura), «¿Cómo sale?» del internado o «¿A dónde va?» sin contestar.
  - Lo que llena queda a la vista y se puede cambiar antes de guardar. En el teléfono sale en
    renglones («Ya contestado») que se abren al tocarlos, y el botón de abajo dice qué falta.
  - No aparece si la cirugía todavía no es de su día.
- Si **no se operó**: «Se suspendió» (se reprograma) o «Se canceló» (ya no), y su causa.
- Internado: **¿Cómo sale?** (alta, prealta o en evolución y por qué) se decide en el cierre, no en
  Piso. Si una cirugía ya cerrada se quedó sin decirlo, al abrirla en Quirófano pide solo eso y el
  tablero lo marca en su detalle («Falta decir cómo sale»).
  - Se dice una sola vez: si mientras tanto otra persona (o Piso) ya marcó otra cosa, queda la suya y la
    pantalla dice cuál, de quién y cuándo. Piso puede cambiarla después.
- Consulta externa: **¿A dónde va?** viene contestado según la solicitud (§3 bis).
- También se puede cerrar a mano desde el módulo de Quirófano.
- Cirugía sin cierre: reglas del 30-nov (tope de 6 horas, «Sin cierre registrado», nunca se inventa
  una hora, lista para el jefe).

### La suspendida que se opera de urgencia (Ángel, 30-dic; 1528)

- Al cerrar una **urgencia**, si el paciente tenía una suspendida por reprogramar del **mismo código y lado**, esa
  sale sola de Suspendidas. El cierre lo avisa («Salió de Suspendidas la del 12 de enero») con «Deshacer», que
  sigue ahí al volver a abrir la ya cerrada.
- Si el código o el lado difieren, si falta el lado, o si coinciden dos, **sigue pendiente**: no se adivina. El lado
  es el de la cirugía, el escrito en la operación o el diagnóstico, o el del ingreso con el mismo diagnóstico. Si
  el diagnóstico no lleva lado, debe ser el mismo diagnóstico.
- La suspensión conserva su motivo, su fecha y quién la registró, y **sigue contando** en la estadística. Su ficha dice
  «Ya se operó»; Solicitudes y el acta, «Se operó de urgencia». El paciente y su familia nunca leen eso.
- Se cancela **solo el material pedido para ella**. Si ese pedido se hizo después de salir de la urgencia, alguien
  todavía la espera y no se cierra.
- Con «Deshacer», o al anular el cierre, todo regresa: la suspendida, su material y su pendiente. Si mientras tanto se
  pidió otro material, vale el nuevo. Con el paciente ya egresado no se puede deshacer.

## 3 bis. A dónde va el paciente de consulta externa (Ángel, 22 y 23-dic)

Al guardar el cierre de una cirugía de consulta externa:

- **«¿A dónde va?»** viene contestado con lo que decía la solicitud: cero toques en el caso normal. Si el
  cierre llega pasado el tope (§3), no viene contestado: se pregunta, porque quizá ya se fue.
- **Se queda internado** (en evolución o prealta): entra solo a la bitácora de Piso desde la hora en que
  salió de quirófano, en Recuperación y esperando cama. Los residentes completan enfermedades crónicas,
  alergias, anticoagulante, imagen de la lesión y el lado, si falta. Las alergias que ya están en su ficha
  no se vuelven a preguntar.
- **Se va a casa:** no genera ingreso. Las ambulatorias no entran.
- **Falleció:** pide la hora (nunca viene puesta); entra y egresa por defunción en el mismo acto, sin
  ocupar cama, para que cuente en el servicio.
- **Ya estaba internado aquí:** la cirugía se liga a ese ingreso, que conserva a su tratante, y se pregunta
  «¿Cómo sale?». **Internado en otro servicio:** se cierra sin crear otro ingreso y Piso se entera.
- **Médico tratante** (22-dic): quien pidió la cirugía; si no puede ser tratante, quien operó, si es médico
  de base; si tampoco, entra igual con el tratante por elegir. Nunca queda quien llenó el cierre. En Piso,
  un residente puede elegirlo solo si está vacío («Sí, si está vacío»); cambiar uno ya puesto es solo del
  jefe.
- **El lado** ya no se pregunta en la solicitud de consulta externa (Ángel, 26-dic, «Propuesta 1 con
  aviso»: «o le damos un uso o se elimina»; antes sí se preguntaba). Se lee de lo escrito en el diagnóstico
  o en la operación, que siempre está a la vista; si falta y el código lo amerita, se avisa sin detener.
  Si aun así no lo dice, queda en blanco y Piso lo completa. Detalle: `quirofano.md`.
- Después de cerrar se puede cambiar: «Se quedó internado», o «No se quedó, se fue a casa», que retira el
  ingreso si nadie lo ha tocado.
- **«Falta ingresarlo»:** un problema del ingreso nunca impide cerrar la cirugía. Se avisa en el cierre y en
  la ficha de «Mi servicio», con reintento. Si el complemento de una solicitud vieja pasa de 300 letras,
  se ve entero y se escribe a mano: no se recorta ni se inventa.

La marca «Por completar» de la bitácora y la hoja para completar son de Piso
(`docs/propuestas/quirofano-ingreso-contrato-piso.md`).

## 3 ter. Anular un cierre (Ángel, 23-dic)

- Solo el jefe o su suplente, siempre con motivo. Queda quién, cuándo, por qué y lo que decía el cierre.
- La cirugía vuelve a estar por cerrar, con su fecha; el QR de su hoja vuelve a servir.
- Si el ingreso nació de ese cierre y nadie lo ha tocado, se retira junto con él. Si Piso ya le puso cama o
  datos, no se puede anular: primero el jefe retira ese ingreso en Piso.
- Si el paciente ya estaba internado, su internamiento sigue: se cancelan la radiografía y la Hb de control
  que pidió ese cierre y vuelve al estado que tenía, si nadie se lo ha cambiado.
- **Corregir un solo dato del cierre no está:** por ahora se anula y se cierra de nuevo.

## 4. Causas

Lista oficial del IMSS (procedimiento 2430-003-006), agrupada en los cinco grupos de Ángel para
elegirla en dos toques:

- **Material**: falta de material de osteosíntesis y endoprótesis · falta de insumos · falta de
  instrumental · falta de hemocomponentes.
- **Paciente**: no se presentó · patología agregada · preparación inadecuada · sin vigencia de
  derechos.
- **Valoración**: por indicación médica · protocolo administrativo incompleto · mal programado.
- **Recursos del hospital**: falta de cobertura de personal · falta de camas · falta de equipamiento ·
  falta de servicios integrales · falta de tiempo quirúrgico · quirófano no funcional · remodelación
  de quirófano.
- **Fuerza mayor**: por urgencia.

**Cancelada** (no se reprograma): el paciente ya se operó · defunción · sin vigencia de derechos o
cambio de adscripción · negativa del paciente · cambio en la indicación terapéutica.

La suspendida vuelve a la pestaña «Suspendidas» de la cola con su causa y lo que falta.

La que quitó el egreso del paciente lleva un motivo aparte («Egresó: …»), fuera de esta lista, y no vuelve a
«Suspendidas» (`quirofano.md`, «Egresar a un paciente con cirugía programada»).

## 5. Cirugía de urgencia

- Al entrar a Quirófano, botón **«Solicitar cirugía de urgencia»**, para cualquiera del servicio
  (residentes, médicos de base, jefe).
- Es un registro: no reserva sala ni hora; la hoja oficial sale del sistema institucional.
- Datos mínimos: paciente (del censo, o nuevo aunque no tenga NSS), diagnóstico, cirugía, motivo de
  la urgencia, cirujano, sangre (paquetes y tipo) y material si aplica.
- Permite imprimir el paquete de urgencia y queda anotada en la guardia en la que entró.
- Se cierra con el QR de su hoja o a mano, con el mismo formulario de cierre.

## 6. Festivos

- Festivos del contrato colectivo IMSS–SNTSS de fábrica, editables por el jefe: 1 de enero; primer
  lunes de febrero; tercer lunes de marzo; jueves, viernes y sábado santos; 1 de mayo; 10 de mayo;
  15 y 16 de septiembre; tercer lunes de noviembre; 25 de diciembre; jornada electoral; 1 de octubre
  cada seis años.
- No bloquean: al programar en uno, la app pregunta «Es día festivo. ¿Seguro que quieres programar
  aquí?». En el tablero el día se ve marcado.

## 7. Paciente de consulta externa que se interna

- El ingreso ya existe en Piso con la vía «De la consulta externa»; llega con su médico tratante.
- Desde el 23-dic, quien se opera de consulta externa «con ingreso» entra solo al cerrar la cirugía
  (§3 bis). Lo que sigue queda para el ingreso a mano en Piso.
- En ese flujo de Piso se pregunta **para qué se ingresa**:
  1. **Posoperado**: entró programado de la consulta a quirófano y sube a piso ya operado.
  2. **Se interna para operarse** (al día siguiente o en fecha próxima).
  3. **Otra razón que no es cirugía** (impregnación antibiótica, toma de un estudio, etcétera).
- En los casos 1 y 2, al capturar el NSS la app ofrece ligar la cirugía que ese paciente ya tiene
  programada (o cerrada) en Quirófano, para no capturar dos veces: en el 2 entra «Programado» con su
  día, turno y hora; en el 1 entra como operado con los datos del cierre (confirmado por Ángel el
  11-dic).
- La pantalla de ingreso es de Piso: Quirófano entrega la función que busca y liga la cirugía; el
  cambio de la pantalla se encarga a la sesión de Piso.
