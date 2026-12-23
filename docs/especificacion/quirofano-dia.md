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
- Formulario, en este orden y con el menor número de toques (objetivo: 7):
  1. **¿Se operó?** Sí / No se operó. Ya en su día viene en «Sí» (el caso común); desde la misma
     pantalla se registra también que se suspendió o se canceló (QR, «Cerrar a mano» o el pendiente
     de «sin cierre»: el jefe, 16-dic).
  2. Si sí: **¿Fue la planeada?** Sí / No (si no, cuál se hizo, con el buscador CIE-9).
  3. Complicaciones: No / Sí (cuál).
  4. Sangrado en ml (rápidos) y horas de entrada y salida de quirófano.
  5. Quién operó (precargado), cirugía mayor y **tipo de herida, que siempre se elige** (limpia,
     limpia contaminada, contaminada, sucia o infectada); no viene marcada.
  6. **Material usado**: la lista del sistema pedido, para palomear lo usado y ajustar cantidades;
     foto de la hoja de consumo.
  7. Guardar. Dispara lo ya decidido en Piso (radiografía y Hb de control, salidas del operado).
- Si **no se operó**: «Se suspendió» (se reprograma) o «Se canceló» (ya no), y su causa.
- Internado: **¿Cómo sale?** (alta, prealta o en evolución y por qué) se decide en el cierre, no en
  Piso. Si una cirugía ya cerrada se quedó sin decirlo, al abrirla en Quirófano pide solo eso y el
  tablero lo marca en su detalle («Falta decir cómo sale»).
- También se puede cerrar a mano desde el módulo de Quirófano.
- Cirugía sin cierre: reglas del 30-nov (tope de 6 horas, «Sin cierre registrado», nunca se inventa
  una hora, lista para el jefe).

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
