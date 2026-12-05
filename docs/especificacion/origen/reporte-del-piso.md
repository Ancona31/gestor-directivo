# Reporte del piso

Ángel lo pidió el 5 de diciembre de 2026. Este documento guarda lo que pidió y lo que se construyó
con ello (rama `v5-reporte-del-piso`, migración 0596). Maqueta aprobada: opción **C, «el tablero»**,
en `maquetas/reporte-del-piso.html` (el archivo trae las tres opciones; la C es la de id `C`). Las
etiquetas indican de dónde sale cada punto:

- **[Ángel]**: lo dijo él (entre comillas, sus palabras, resumidas sin cambiar el sentido).
- **[Aceptada]**: lo propuso el orquestador al encargarlo, y no contradice a Ángel.
- **[Claude]**: una decisión del escritor al construirlo.
- **[Descartado]**: se habló y no se construye.
- **[No se habló]**: queda abierto.

## El hueco

[Ángel] «Necesito … para el jefe en el tablero de servicio … la capacidad nueva de imprimir un
reporte del piso. En el tablero de servicio sale piso: … a cargo, 30 camas en sala, 173 % de carga
real, camas propias, esperan cama, grave, listos para programar, valoraciones detenidas… Necesito un
reporte para entregar cuando llegue el director a hacer la gestión de camas: cuántos pacientes están
de alta, cuántos están esperando traslado, cuántas altas se dieron ayer, cuántas altas están
proyectadas para el día de hoy, cuántos graves hay.»

[Ángel] «Ese formato es únicamente para información directiva.» «Es un reporte para imprimirlo y
llevarlo a las juntas de gobierno.» «Debe ser accesible desde el tablero del servicio, porque eso
solamente lo ve el jefe.»

## Puntos

**Qué lleva**
- [Ángel] Cuántos de alta, cuántos esperando traslado, altas de ayer, altas proyectadas para hoy,
  graves.
- [Ángel] «Cuántos pacientes tienen valoración preoperatoria pendiente, cuántos preanestésica
  pendiente; si se pueden poner las camas, estaría bien.»
- [Ángel] «También lo que ya sale en el tablero (sobreocupación, graves…).»
- [Ángel] «Sí, agrega estancia prolongada.»
- [Aceptada] Cuatro recuadros como en la maqueta C:
  - **Ocupación**: en camas propias (n de N, %), en camas de otros servicios, esperan cama en
    urgencias (con la espera más larga), en manejo conjunto con otro servicio.
  - **Movimiento**: ingresos de ayer y de hoy, altas y defunciones de ayer; altas proyectadas para
    hoy; de alta que siguen ocupando cama (con su causa); esperan traslado o envío a otra unidad;
    «Balance de camas de hoy» = camas por liberar (altas proyectadas + de alta en cama) − los que
    esperan cama.
  - **Quirúrgico**: en protocolo, VPO pendiente, VPA pendiente, valoraciones detenidas (con su
    motivo), esperan material de osteosíntesis, listos para programar, programados.
  - **Estancia prolongada**: de 8 a 14 días y más de 14, cada cama con sus días; la estancia
    promedio.
- [Aceptada] Arriba, cuatro cifras grandes: Pacientes a cargo · Carga real · Sobreocupación ·
  Graves (con sus camas), y la barra de ocupación en tonos de verde con la marca roja de capacidad.
- [Aceptada] Cada renglón: concepto · conteo · camas.

**Cómo se ve**
- [Ángel] «Sin nombres, puras camas, para eso tengo el censo.» Tampoco médicos tratantes ni
  residentes. La única persona con nombre es quien firma (el jefe).
- [Ángel] «Una hoja carta vertical.»
- [Ángel] «Es un formato también y aquí también va a incluir el logo.» Membrete con los dos
  logotipos que la unidad ya configura para el censo impreso.
- [Ángel] «Formatos institucionales… como lo que hicimos con el censo: tiene color y está ordenado,
  mantiene la seriedad institucional… paleta de colores verde… que parezca un documento importante,
  no para jardín de niños.»
- [Ángel] «Me voy con la opción C, el tablero.»
- [Aceptada] El rojo solo marca lo que pide atención (carga y sobreocupación por encima de la
  capacidad, graves, valoraciones detenidas, estancia de más de 14 días, balance negativo).
- [Aceptada] Pie con «Información directiva», fecha y hora de generación y la línea de firma.
- [Aceptada] Siempre UNA hoja: si las camas no caben en un renglón se parten con sangría (nunca a
  media cama); si aun así no cabe, se compacta la letra (hasta 70 %); con muchísimas camas se abrevia
  «… y N más». Probado con 120 pacientes en 30 camas y con 400 en 120.

**De dónde salen los números**
- [Aceptada] Una sola fuente con el tablero: las cifras que ya salen en el tablero se calculan con
  las mismas lecturas y las mismas funciones (`armarTablero`), y papel y pantalla dan lo mismo.
- [Aceptada] Lo que el tablero no calcula sale de su fuente existente, sin definiciones nuevas.
- [Claude] Las altas, defunciones y demás egresos de ayer salen de las estancias con egreso en la
  ventana del día de guardia de ayer (0596). Las altas voluntarias cuentan como altas.
- [Claude] «Esperan traslado» no existe como estado: se toma el dato real más cercano (el envío a
  tercer nivel capturado, o un pendiente abierto de envío a tercer nivel o a otra unidad). Queda
  como pregunta abierta en el reporte del escritor.
- [Claude] «Ayer» y «hoy» son días de guardia (07:00 a 07:00) en la zona horaria del servicio.

**Quién y dónde**
- [Ángel] Solo el jefe. [Aceptada] También el suplente vigente de la jefatura, que firma como
  «Encargado de la jefatura». La base lo comprueba (no basta con esconder el botón).
- [Aceptada] Botón «Imprimir reporte del piso» en el bloque «Piso» del tablero, con la impresión
  de siempre (vista previa, imprimir en escritorio, compartir en teléfono o iPad).
- [Claude] Cada impresión queda en la bitácora de lecturas como exportación, como el censo.

## Descartado

- [Descartado] La versión «con colorcitos»: gráficas de colores en lugar de las tablas sobrias.
  Ángel pidió seriedad institucional en verde, «no para jardín de niños».
- [Descartado] Nombres de pacientes. «Sin nombres, puras camas, para eso tengo el censo.»
- [Descartado] La carga por médico tratante. «No tiene que ir la carga por médico tratante.»
- [Descartado] Las opciones A y B de la maqueta.

## No se habló

- [No se habló] Si el reporte se guarda (histórico de reportes entregados) o solo se imprime.
- [No se habló] Qué se considera exactamente «esperando traslado» (ver arriba).
- [No se habló] Si la estancia promedio debe ser de los internados hoy (lo que se construyó) o de los
  egresos de un periodo.
