# Pendientes recurrentes

Ángel lo pidió el 5 de diciembre de 2026. Aquí queda lo que pidió y lo que se construyó con ello
(rama `x1-pendientes-recurrentes`, migración 0599). Cada punto lleva una etiqueta con su origen:

- **[Ángel]**: lo dijo él (entre comillas, sus palabras).
- **[Aceptada]**: lo propuso el orquestador y Ángel lo aceptó, con sus respuestas.
- **[Claude]**: lo decidió el escritor al construirlo.
- **[No se habló]**: queda abierto.

## Lo que dijo

[Ángel] «vamos a agregar una funcionalidad a los pendientes, pendientes recurrentes: son pendientes
que se asignan y que se tienen que estar actualizando cada cierto tiempo, ej. curación de la herida
con fotos diarias; eso ahorrará el tiempo de estar agregando manualmente cada pendiente. En caso de
que el pendiente no se complete en el intervalo especificado, se marcará que no se realizó el pasado
y deberá renovarse el nuevo periodo.»

Al aceptar la propuesta, respondió cuatro cosas:

1. [Ángel] La vuelta diaria va de 07:00 a 07:00, igual que la guardia. Aceptado.
2. [Ángel] «que también los médicos residentes los puedan agregar», además del jefe y de los
   médicos de base.
3. [Ángel] La vuelta no realizada no avisa a nadie en el momento, pero «que quede registrado en
   algún lugar discreto de la ficha del paciente, pero visible para cuando se pase visita o se abra
   la ficha se vea que no se realizó en tiempo y cuántos ciclos van de omisiones».
4. [Ángel] Si el paciente está en quirófano o fuera del piso, la vuelta cuenta como «no realizada»
   y se anota el motivo. Aceptado.

## Puntos

**1. Al pedirlo**
- [Aceptada] El interruptor «Se repite» está en «Agregar pendiente». Es el mismo componente en todos
  los caminos para pedir: la ficha, «＋ Pendiente» del pase, el jefe desde el censo con «Para» y
  «Prioritario», el médico de base con «Para» y la hoja «Prioritario» del jefe. Sirve para los
  pendientes rápidos y para el escrito con su categoría (0565).
- [Aceptada] La frecuencia se elige con un toque: cada turno, cada 12 h, diario (la opción por
  omisión), cada 2 días, cada 3 días o semanal.
- [Aceptada] Hasta cuándo: hasta el alta (por omisión), unas veces (de 1 a 60) o hasta una fecha
  (de hoy a 6 meses).
- [Aceptada] «Pide foto en cada vuelta»: la vuelta no se marca hecha si no tiene su foto. Usa la
  foto como evidencia que ya existía en el pendiente simple: se toma, se recorta, se guarda como
  PDF en los estudios del paciente y queda ligada al pendiente.
- [Aceptada] Lo crean el jefe (o su suplente), los médicos de base y los residentes. El jefe y el
  médico de base pueden asignarlo a un residente; si no lo asignan, queda para la guardia, como
  cualquier pendiente.
- [Claude] Se pueden repetir los rápidos del piso y los escritos: curación, transfundir, actualizar
  labs, Hb posquirúrgica, Rx de control, laboratorio especial, interconsulta, envío a otra unidad,
  donadores y el pendiente escrito. No se repiten los pendientes que tienen un flujo propio (VPO,
  protocolo, programar cirugía, etc.) ni nada de quirófano. Los rápidos que no se repiten se ocultan
  mientras «Se repite» está encendido.
- [Claude] Solo la curación, transfundir y el pendiente escrito pueden pedir foto, porque se cierran
  en un paso. Los que llevan solicitud o captura cierran con lo suyo.
- [Claude] «Prioritario» marca solo la vuelta en curso, no la serie entera.
- [Claude] Si se pide dos veces la misma serie viva (mismo paciente, tipo, texto y frecuencia), la
  base la rechaza con «Ya se repite».

**2. En el día a día**
- [Aceptada] La vuelta vigente es un pendiente normal: aparece en la ficha, en el pase, en modo
  pendientes y en «Pendientes de hoy», con la marca «se repite · diario» (o su frecuencia, más
  «· con foto» si la pide).
- [Aceptada] Al cerrarla con su foto o su nota, la siguiente vuelta nace cuando empieza su
  periodo, no antes. Nunca hay dos vueltas abiertas de la misma serie.
- [Aceptada] En la ficha hay una sección «Se repite» con la tira de vueltas de cada serie: hecha,
  no realizada (con su motivo) o vigente, con quién la hizo y cuándo. Cada vuelta hecha con foto
  tiene su botón para verla, así las fotos se ven en orden.
- [Claude] La tira muestra las 7 vueltas más recientes. Las fotos anteriores siguen en «Estudios y
  documentos» del paciente.
- [Claude] Las vueltas aparecen en «Pendientes de hoy» como lo pedido hoy, con «· se repite ·
  diario».

**3. Cuando no se hace**
- [Aceptada] Cuando vence el periodo, la vuelta abierta se cierra sola como «no realizada» y nace
  la del periodo nuevo. «No realizada» se distingue de «cancelada» y de «hecha».
- [Aceptada] Si el paciente estuvo en quirófano o fuera de la unidad durante el periodo, el motivo
  lo dice («estaba en quirófano», «estaba fuera de la unidad»), pero la vuelta cuenta igual como
  omisión.
- [Claude] Un periodo en espera de cama también se anota como motivo («estaba en espera de cama»).
- [Aceptada] No hay aviso en el momento. La marca es discreta pero visible:
  - en la ficha, bajo el nombre de la serie: «no se hizo ayer · 3 omisiones»;
  - en la tarjeta del pase: «Curación · no se hizo ayer · 3 omisiones».
- [Claude] Se muestran las dos cosas que pidió Ángel con «cuántos ciclos van de omisiones»: el
  total de omisiones de la serie y, si es distinta del total, la racha seguida: «3 omisiones (2
  seguidas)». «No se hizo ayer» (o «el turno pasado», «las 12 h pasadas», «la semana pasada») solo
  aparece si la última vuelta cerrada fue la omitida. Si ya se hizo después, queda solo el conteo:
  «3 omisiones».
- [Aceptada] El jefe lo ve en su tablero, sin rehacerlo. Dentro de la tarjeta del piso hay un
  renglón «Se repiten · N» con cuántas series no se hicieron en su último periodo, las omisiones en
  total y, cama por cama, cuál fue.
- [Claude] Un periodo que pasó completo sin que se abriera la app ni corriera la tarea también
  queda como «no realizada», sin pendiente.
- [Claude] Mientras la serie está en pausa no se cuentan omisiones.

**4. Control**
- [Aceptada] Con «Cambiar» en la serie se puede pausar, reanudar, cambiar la frecuencia o terminar.
  Cada cambio queda registrado con quién y cuándo, en su tabla y en la bitácora de auditoría.
- [Claude] Al pausar, la vuelta abierta se cierra como cancelada («La serie se pausó»). Al
  reanudar, nace la vuelta del periodo en curso.
- [Claude] Un cambio de frecuencia aplica al terminar la vuelta en curso. El primer periodo nuevo
  empieza donde acabó esa vuelta.
- [Claude] Pueden cambiar la serie todos los del servicio con captura (jefe, médicos de base y
  residentes), igual que cualquier pendiente.
- [Aceptada] La serie termina sola al egreso, por cualquier motivo:
  - «Egresar» (0593) termina las series del paciente antes de pedir decisión sobre lo abierto. Su
    vuelta abierta queda «terminada» («Al egreso: la serie termina») y no se pregunta por ella.
  - Un disparador en estancias hace lo mismo en cualquier otro egreso.
- [Aceptada] La vuelta no cuenta para «Dar de alta» (0530): `app.alta_bloqueos` y su gemela de la
  app no la ven. En «¿Para cuándo?» del alta aparece el aviso «Se repite Curación (diario): sigue
  hasta el egreso y ahí termina sola».
- [Claude] La excepción es una vuelta marcada prioritaria por el jefe: esa sí bloquea el egreso,
  porque es una marca explícita suya (0593).

**5. Por dentro**
- [Aceptada] Hay tres tablas nuevas:
  - `pendiente_series`: la serie.
  - `pendiente_serie_vueltas`: una fila por periodo. La vuelta vigente es un pendiente normal.
  - `pendiente_serie_cambios`: los cambios a la serie.
- [Aceptada] Los periodos:
  - diario: el día de guardia, de 07:00 a 07:00 en la zona de la unidad del servicio;
  - cada 12 h: 07–19 y 19–07;
  - cada turno: 07–14, 14–21 y 21–07;
  - cada 2 días, cada 3 días y semanal: bloques anclados al día de inicio.
- [Aceptada] Una sola función SQL (`app.periodo_de_serie`) calcula el periodo, y su gemela en la app
  es `periodoDeSerie`.
- [Aceptada] La tarea programada corre cada 5 minutos, servicio por servicio. Además, la pantalla
  pone al día las series antes de leer, así que no depende de que la tarea haya corrido justo a
  las 07:00.
- [Aceptada] La idempotencia usa la clave (servicio, serie, inicio del periodo).
- [Aceptada] Las pruebas usan `app.series_al_dia_en(servicio, instante)`, que no se concede a la app.

## No se habló

- Los turnos de «cada turno» (07–14, 14–21, 21–07). El dominio solo tenía el día de guardia, así
  que son una propuesta.
- Si al deshacer un egreso las series vuelven solas. Hoy no vuelven: se piden otra vez.
- Si el jefe quiere ver las omisiones en el reporte impreso del piso. Hoy solo están en el tablero.
- Si la foto de cada vuelta debe compararse lado a lado con la anterior. Hoy se ven en orden en la
  tira, una por una.
- En «Lo último» de la tarjeta del pase, la vuelta no realizada se lee «Curación · ya no aplica»,
  porque esa lectura (0480) solo conoce la decisión del pendiente. En la ficha y en la tira dice
  «No se realizó en su periodo».
