# Historial de censos

Ángel lo pidió el 6 de diciembre de 2026. Este documento guarda lo que pidió y lo que se construyó
con ello (rama `k1-historial-de-censos`, migración 0680). Las etiquetas indican de dónde sale cada
punto:

- **[Ángel]**: lo dijo él (entre comillas, sus palabras).
- **[Aceptada]**: lo propuso el orquestador al encargarlo, y no contradice a Ángel.
- **[Claude]**: una decisión del escritor al construirlo.
- **[Descartado]**: se habló y no se construye.
- **[No se habló]**: queda abierto.

## El pedido

[Ángel] «si al jefe de servicio necesita ver el censo de un dia en especifico de hace meses, debe
haber una parte donde el jefe ingrese y pueda consultar censos pasados e inclusive imprimir dicho
censo o compartirlo en pdf. es decir un historial de censos por dia, que se ordenen por año, mes y
dia, evidentemente ya no seran modificables pero la app debe de guardar ese snapshot del censo en
especifico»

[Ángel] Sobre las fotos de ocupación que ya existían (`fotos_ocupacion`): «está bien, pero no me
sirve para lo que quiero». No se tocaron.

## Puntos

**Cuándo se toma la copia**
- [Aceptada] Una copia por servicio y por día, a las 7:00 hora local del servicio (el inicio del día
  de guardia). Una tarea programada la toma servicio por servicio: si un servicio falla, los demás
  siguen. Idempotente: nunca más de una por servicio y día.
- [Aceptada] Si la tarea no corrió a las 7:00, la siguiente corrida la toma tarde y lo dice
  («tomado tarde, a las 9:14»).
- [Aceptada] La zona horaria sale de una función que recibe el servicio; ninguna zona fija nueva.
- [Claude] La tarea corre cada minuto (`tomar_censos_diarios`, pg_cron) y solo toma la copia de los
  servicios cuyo día de guardia ya empezó y aún no la tienen; así una caída de minutos se recupera
  sola. Más de 15 minutos después de las 7:00 cuenta como «tarde».
- [Claude] El día que se despliegue, la primera copia sale tarde (a la hora del despliegue) y lo
  dice.

**Qué guarda**
- [Aceptada] Por paciente, lo mismo que el censo impreso de hoy; sin fotos ni adjuntos. Arriba:
  servicio, fecha, hora de toma y totales.
- [Aceptada] Congelada de verdad: los datos ya resueltos (nombres, camas, médicos, pendientes), no
  referencias que cambien después.
- [Claude] Para que la copia sea idéntica a lo que veía el piso, la base la arma con las mismas
  lecturas del censo de la app (`app.censo_del_dia`, pendientes, prioritarios, valoraciones, altas,
  guardia), corridas «como» el servicio durante la tarea (un contexto de tarea ligado a la
  transacción, que se borra al terminar; no un parámetro de sesión, que cualquiera podría fijar).
  La prueba 680 compara la copia contra la lectura de un dispositivo del mismo servicio.
- [Claude] El PDF no se guarda: se dibuja al pedirlo con la misma hoja del censo impreso y los datos
  de la copia, marcado «Copia del censo del … · solo lectura».
- [Claude] Cada copia ocupa unos 3.7 KB por paciente (comprimida); con 40 pacientes, unos 150 KB
  por día y unos 55 MB por servicio al año.

**Desde cuándo**
- [Aceptada] No se reconstruyen días anteriores. La pantalla dice «El historial empieza el …».

**Quién lo ve**
- [Aceptada] Solo el jefe del servicio (RLS y permiso en el servidor). Los demás no ven la entrada.
- [Claude] Cuenta como jefe quien tiene la jefatura vigente (`app.es_jefe()`), así que un suplente
  con la jefatura delegada también lo ve.
- [Claude] Abrir un día y pedir su PDF quedan en la bitácora de lecturas (`censo_historico`, «ver» y
  «exportar»).

**Cómo se imprime o comparte**
- [Aceptada] «Imprimir» abre la misma hoja del censo impreso; para PDF, «Guardar como PDF» del
  diálogo de impresión o compartir desde el teléfono, como las demás hojas.

**Que no cambie**
- [Aceptada] Sin actualizar ni borrar: un disparador lo impide en la base (como en
  `fotos_ocupacion`).
- [No se habló] Cuánto tiempo se guardan. Por ahora nunca se borran; la retención la decide el jefe.

**Pantallas**
- [Aceptada] En Jefatura, «Censos anteriores» (junto a «Imprimir reporte del piso» en el tablero):
  años con sus meses → días del mes → el censo del día. Estilo lista de ajustes, teléfono y
  escritorio.
- [Aceptada] El día dice claramente que es de solo lectura: «Censo del 6 de diciembre de 2026 ·
  tomado a las 7:00 · Copia de solo lectura», con «Imprimir».
- [Aceptada] Los días sin copia se ven atenuados, sin enlace («Sin copia»). El día de hoy, antes de
  las 7:00, dice «Todavía no se toma: se toma a las 7:00».
- [Claude] Desde el día se pasa al anterior o al siguiente con un toque.
