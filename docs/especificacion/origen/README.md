# Especificaciones de origen

Documentos tal como salieron del chat de planeación (27-nov-2026), con el origen de cada punto: [Ángel], [Aceptada], [Decidido 27-nov], [Claude], [No se habló].

- `quirurgico.md`: bloque quirúrgico.
- `administrativo.md`: bloque administrativo, reportes, tablero e indicadores.
- `iniciar-protocolo-y-material.md` (3-dic-2026, al probar): iniciar o volver a pedir el protocolo quirúrgico y el pendiente de material de osteosíntesis. Desde t5 (4-dic), también los donadores con la solicitud de hemoderivados e «Iniciar protocolo» en la tarjeta del pase.
- `dar-de-alta-al-corriente.md` (4-dic-2026, al probar el pase de visita): «Dar de alta» al paciente en evolución sin nada vivo, con «¿Para cuándo?». Desde t5, «Diferir alta» (al agregar un pendiente a un paciente de alta, y en la ficha).
- `otro-servicio-conjunto-e-ingreso.md` (4-dic-2026): manejo conjunto (sigue en el censo) o pasa a cargo de otro servicio (egreso por cambio de servicio); ingreso «De otro servicio» y la vuelta a Ortopedia como reingreso. Desde u2, el operado siempre en manejo conjunto y el conteo en la sobreocupación.
- `pendientes-con-categoria.md` (4-dic-2026, u2): «Valoración o interconsulta» con su servicio y dentro/fuera de la unidad (4-30-200 o 4-30-8); el pendiente escrito con su categoría (Laboratorio, Estudio de imagen, Interconsulta o valoración, Envío a otra unidad, Pendiente simple); la «Solicitud de donación» con los paquetes.
- `pendientes-de-hoy.md` (4-dic-2026): la hoja de lo que salió hoy en el pase, como la bitácora impresa del jefe: lo pedido hoy por paciente y cama, lo hecho palomeado, «Quedó de ayer», e imprimible.
- `recien-ingresado-y-guardia.md` (4-dic-2026): la marca «Recién ingresado» (hasta las 07:00 del día de guardia siguiente), «Ingresos nuevos» a la vista en Resumen de piso y el tablero, y «Cómo va la guardia» que se reinicia con la entrega (nota roja, «Dar por entregada» y «Pedir que la entreguen» del jefe, cadena de guardias).
- `tiempo-real-pase.md` (4-dic-2026, u4; 6-dic-2026, l1): el pase de visita se pone al día solo en todos los aparatos (etapa 1), luego toda la app del piso (etapa 3, «la íbamos a aplicar para toda la app») sin estorbar a quien escribe, y el candado contra el doble trabajo: lo que otra persona ya cerró se rechaza diciendo quién y cuándo.
- `aviso-de-asignados.md` (5-dic-2026, v4): al residente le aparece lo que el jefe o un médico de base le asignó: franja «El jefe te asignó N pendientes» en Resumen de piso, censo y modo pendientes, «Para ti» en el renglón y la tarjeta, y el aviso de lo nuevo sin recargar. Se apaga sola.
- `hb-posquirurgica-y-prioritarios-al-egreso.md` (5-dic-2026, noche): capturar resultados cierra el pendiente que se recaba y dice qué falta si sigue abierto; con un prioritario del jefe abierto no se sale del censo (salvo defunción), y ningún egreso deja pendientes sin decidir.
- `reporte-del-piso.md` (5-dic-2026): el reporte del piso que el jefe imprime desde el tablero para la gestión de camas y las juntas de gobierno: una hoja carta vertical, sin nombres (puras camas), con logotipos, en verde institucional (maqueta C, «el tablero», en `maquetas/reporte-del-piso.html`).
- `pin-del-jefe.md` (5-dic-2026): el jefe confirma su cuenta en la computadora con un PIN de 4 números en vez de sacar el teléfono; lo crea solo con la passkey; 5 fallos lo bloquean 10 min en ese equipo (y un tope de la cuenta), pero el bloqueo nunca quita la passkey, y con ella ve los intentos y lo desbloquea al instante.
- `pendientes-recurrentes.md` (5-dic-2026, x1): «Se repite» en «Agregar pendiente» (cada turno a semanal; hasta el alta, unas veces o una fecha; «pide foto en cada vuelta»), también para residentes. La vuelta de cada periodo (día de 07:00 a 07:00) es un pendiente normal. La que vence se cierra sola como «no realizada», con su motivo si el paciente estaba en quirófano o fuera, y sin avisar a nadie. La marca discreta con el conteo de omisiones sale en la ficha y el pase, y el jefe la ve en su tablero. La serie se pausa, se reanuda, cambia de frecuencia o se termina con registro, y termina sola al egreso sin bloquear el alta.
- `resultados-en-completados.md` (6-dic-2026, t1): todo pendiente completado muestra su resultado ahí mismo (valor, fuera de rango en rojo, miniatura, comentario o «Completado sin resultado capturado»); al tocarlo, el detalle completo con fotos en grande; arriba, «Desde el último pase».
- `historial-de-censos.md` (6-dic-2026, k1): cada día a las 7:00 se guarda una copia congelada del censo de cada servicio (si la tarea se atrasa, la toma después y lo dice). En Jefatura, «Censos anteriores»: año → mes → día, de solo lectura, con «Imprimir» en la misma hoja del censo impreso. Solo el jefe del servicio; sin modificar ni borrar.
- `tarjeta-del-pase.md` (8-dic-2026, n2): la tarjeta del pase muestra «Evidencia reciente» (Rx de la lesión, la Rx de control más reciente, la última foto de cada serie activa con «falta la de hoy» y lo subido desde el último pase con su punto de «nuevo»; hasta 4 y «+N»; un toque abre el visor de siempre y «Ver evolución» sin salir del pase); los pendientes ya no se esconden tras «y N más»: la lista completa se desplaza dentro de su recuadro, prioritarios arriba y luego lo más reciente; «Lo último» completo en el iPad y la computadora.
- `historico-de-laboratorios.md` (9-dic-2026, r3): histórico de laboratorios del internamiento en gráfica y tabla, con la banda del rango normal (Hb ≥ 10, glucosa 100–180, TP, INR, TTPa, plaquetas, creatinina, PCR en mg/L o mg/dL, procalcitonina), solo la cirugía como evento, los «otros» viejos reconocidos, impresión carta horizontal; rangos, cortes, unidad de la PCR y los 5 labs de la tarjeta del pase editables por el jefe; INR, TTPa, creatinina, PCR y procalcitonina en la batería.
- `ficha-secciones-plegables.md` (11-dic-2026, u1): en la ficha del paciente, «Protocolo prequirúrgico» y «Pendientes» se pliegan como «Más» (mismo gesto y resorte); plegadas dicen qué falta («Faltan 2: ECG, VPA», «Completo») y cuántos pendientes quedan («3 sin resolver · 1 prioritario», «Sin pendientes»); quedan como se dejaron, por aparato y para todos los pacientes; de fábrica abiertas.
- `labs-por-pendiente-y-listo.md` (11-dic-2026, t1): el pendiente «Laboratorio» con botones de estudios (Hb, TP, plaquetas, glucosa, creatinina, TSH, INR, TTPa, PCR, procalcitonina y el raro), un solo pendiente capturado por partes cuyos números entran a laboratorios; Hb menor de 10 o glucosa mayor de 190 sacan del «Listo para programar», «Programar de todos modos» del jefe y los de base con motivo, y al programado no se le desprograma (aviso urgente y letrero rojo). Ángel cambió lo de 0671 y lo de 0640.
- `estado-en-la-tarjeta.md` (26-dic-2026, pedido 99): en la tarjeta del paciente, el estado con su chip de color y el motivo completo (quién y por qué), con el mismo orden en «Sin actualizar hoy» del Resumen de piso y en la franja «Sigue» del pase.

No son todavía la fuente única del bloque. Antes de construir cada uno se estandariza con Ángel (como se hizo con el censo) y el resultado queda en `docs/especificacion/<bloque>.md`, que es lo que mandan a seguir los escritores.

## Puntos de estos documentos que ya quedaron resueltos el 28-nov-2026

Ver `docs/decisiones/2026-11-28-censo.md` y `docs/especificacion/censo.md`.

| Documento | Punto abierto | Resolución |
|---|---|---|
| Quirúrgico §3 y §20.3 | ¿Duración estimada por cirugía? | Sí: se pone al programar; de fábrica menor 60, mayor 150, alta 360 min |
| Quirúrgico §7 y §20.2 | "Turno autorizado" | Turno y cirujano se asignan al programar; "programado" = tiene fecha en el calendario |
| Quirúrgico §9 y §20.8 | Cómo se detecta la fractura de cadera | Por CIE-10 (S72.0, S72.1, S72.2); el reloj cuenta desde el ingreso a piso |
| Quirúrgico §15 y §20.9 | Hora de entrada y salida | Se capturan en el cierre: inicio precargado con la hora programada, editable; y término |
| Quirúrgico §8 | Aviso de suspensión en autoconsulta | Sin motivo: suspendida, pendiente de reprogramación, acuda con su médico tratante |
| Quirúrgico §11 | Hoja por cirugía | Plantilla construida, con QR y código de barras |
| Censo §15 (cierre) | Campos obligatorios y sangrado | Se operó, cirugía realizada, complicaciones y sangrado en ml son obligatorios; sugerir Hb si > 100 ml |
| Administrativo §6.2 | Qué responde la autoconsulta | Tercera persona; programado muestra fecha tentativa con leyenda de sujeta a cambios |
| Administrativo §6.4 y §12.8 | Tele: nombre o número | Solo número de fábrica (decisión del orquestador, pendiente de confirmar) |
| Administrativo §2 | Otros ausentismos | Existe la tabla mínima de ausentismos (vacaciones y otros tipos); el médico ausente sale del rol |
| Administrativo §11.3 | Conflictos por médico | Solo los ve el jefe |

## Cotejo del 1-dic-2026

Ángel volvió a pegar los dos documentos en el chat del orquestador; son idénticos a los guardados aquí (cotejados por frases distintivas en todas las secciones). No faltaba nada.

### Lo que cambió por decisiones posteriores de Ángel (mandan las decisiones nuevas)
- Quirúrgico §3: de «dos turnos» a cuatro configurables (matutino, vespertino, nocturno, jornada acumulada). Ver `docs/decisiones/2026-12-01-quirofano-y-agenda-rondas-1-6.md`.
- Administrativo §2: los residentes ya no son «nomás para saber»: tienen plantilla propia, guardias y regla de mínimo 2 por guardia; sus vacaciones las reparte el jefe. Los médicos de base siguen igual: periodos dados por personal (máximo cuatro al año), captura a mano.
- Administrativo §11.7: las guardias dentro del calendario maestro quedaron confirmadas (agenda única con capas).
- Administrativo §7 y §9: «los Kaizen» son los indicadores CAISN; tercer nivel usa CUMAE; el tipo de hospital lo elige el jefe. Ver `docs/indicadores/`.

### Puntos de Administrativo que tocan bloques que se construyen antes
- §4: alerta prioritaria de cirugía programada que ya pasó sin registrarse como hecha ni suspendida; el cierre muestra el material planeado y el médico confirma, cambia o ajusta cantidad; foto de la hoja de consumo. (Bloque quirúrgico, cierre.)
- §2: días quirúrgicos y de consulta por médico; al programar en vacaciones el calendario avisa y se busca suplente; recordatorio «buscar suplencia para tal periodo». (Agenda.)
- §1: el formulario de consulta externa lleva tipo de incapacidad y fecha de inicio; días naturales; aviso al acercarse a 100 días. (Solicitud de externa.)
- §3: avisos al estilo Spinus, también por Telegram; el servicio se rige por quincenas.
- §9: para los indicadores sin dato en Argus (p. ej. consulta externa), **calculadoras con las fórmulas del manual** donde el jefe mete los datos; con eso arma el reporte de junta directiva.
- §7: censos que pide la autoridad (estancia prolongada >7 días, infecciones nosocomiales, productividad, procedimientos mensuales), exportables en la plantilla oficial de Excel.
