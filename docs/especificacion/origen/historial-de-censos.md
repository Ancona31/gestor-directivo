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
  **Resuelto el 8 dic** (abajo, «Exportar, depurar y límite»): para siempre, salvo que el jefe
  depure a mano.

**Pantallas**
- [Aceptada] En Jefatura, «Censos anteriores» (junto a «Imprimir reporte del piso» en el tablero):
  años con sus meses → días del mes → el censo del día. Estilo lista de ajustes, teléfono y
  escritorio.
- [Aceptada] El día dice claramente que es de solo lectura: «Censo del 6 de diciembre de 2026 ·
  tomado a las 7:00 · Copia de solo lectura», con «Imprimir».
- [Aceptada] Los días sin copia se ven atenuados, sin enlace («Sin copia»). El día de hoy, antes de
  las 7:00, dice «Todavía no se toma: se toma a las 7:00».
- [Claude] Desde el día se pasa al anterior o al siguiente con un toque.

## Exportar, depurar y límite (8 dic; construido en m1)

Rama `m1-censos-exportar-depurar-limite`, migración `0691_censos_exportar_depurar_limite.sql`,
reporte `docs/estado/reportes/m1-censos-exportar-depurar-limite.md`.

[Ángel] «las copias del censo que se queden para siempre, agrega un boton de exportar uno por uno o
exportar todos, asi como boton de depurar el almacenamiento. seria bueno añadir un limite de
almacenamiento para los censos»

En la entrevista (transmitida por el orquestador) eligió: exportar «uno por uno» (un día en PDF) y
«todos» como **ZIP por mes o año**; depurar **«con candados»**; el límite **«avisar y seguir
guardando»**.

**Se guardan para siempre**
- [Ángel] Las copias se quedan para siempre. Solo se borran si el jefe depura a mano.

**Exportar**
- [Ángel] Un día: botón «Exportar» en el día, baja el PDF (la misma hoja del censo impreso) con
  nombre claro: `censo-<servicio>-AAAA-MM-DD.pdf`.
- [Ángel] Todos: «Exportar el mes (ZIP)» en el mes, y «Exportar un mes o un año» en Censos
  anteriores. Un ZIP por mes con un PDF por día (`censos-<servicio>-AAAA-MM.zip`).
- [Claude] **Un año = un ZIP por cada mes**, que se bajan uno tras otro («Preparando marzo de 2024
  (3 de 12)…»). Un solo ZIP de un año tardaría unos 4 minutos (medido: ~20 s por mes de 31 días con 30
  pacientes) y quedaría al borde del tiempo máximo de una función de Vercel; por mes queda muy lejos.
  El ZIP sale por partes (streaming): en memoria solo está el PDF del día en curso. Sin dependencias:
  un ZIP «sin comprimir» propio (los PDF ya vienen comprimidos), ~120 líneas con su prueba.
- [Aceptada] Cada exportación queda registrada (quién, cuándo, qué periodo, cuántas copias) en
  `exportaciones_censos`, sin datos de pacientes. Se registra cuando el servidor terminó de armar el
  archivo; si falla a medias, no cuenta.
- [Claude] Exportar un solo día también cuenta como «exportado» para ese día.
- [Claude] Una copia tomada mientras se armaba un ZIP no cuenta como exportada por ese ZIP.
- [Claude] El suplente con la jefatura vigente también exporta (ve el historial; ver «Quién lo ve»).

**Depurar «con candados»**
- [Ángel] Con candados. Lo aceptado al encargarlo:
  - [Aceptada] Solo el jefe, un mes entero o un año entero.
  - [Aceptada] Solo lo ya exportado (todas las copias del periodo).
  - [Aceptada] Con su PIN de la computadora (el de 0597/0603) y escribiendo «DEPURAR».
  - [Aceptada] Nunca los últimos 12 meses: el periodo entero debe terminar antes de «hoy − 12
    meses» (hoy del día de guardia del servicio).
  - [Aceptada] Registro permanente (`depuraciones_censos`): quién, cuándo, qué periodo, cuántas
    copias y cuánto ocupaban; sin datos de pacientes. La pantalla lo muestra en «Depurado».
  - [Aceptada] El diálogo dice qué se borra (periodo, número de censos, tamaño) y que no se puede
    deshacer, o por qué no se puede (falta exportar N, es de los últimos 12 meses, sin PIN…).
- [Claude] **Solo el jefe titular depura**; el suplente exporta y ve, pero no depura.
- [Claude] Los fallos del PIN cuentan igual que al entrar con PIN: 5 en este equipo lo bloquean 10
  minutos; 15 en 24 horas lo apagan.
- [Aceptada] **Excepción a «sin delete desde la app»**: es el único borrado de censos y vive solo en
  `app.fn_depurar_censos` (security definer; el servicio sale de la sesión en su primera línea). El
  disparador que vuelve inmutable el historial sigue bloqueando cualquier otro update o delete: solo
  deja pasar el borrado de esa transacción y de ese periodo, con un permiso que no se puede falsificar
  (una fila en `privado.depuracion_en_curso` con el id de la transacción, como en 0680; nunca
  `set_config`). `authenticated` no tiene permiso de delete.

**Límite «avisar y seguir guardando»**
- [Ángel] Avisar y seguir guardando.
- [Aceptada] Por servicio, en Jefatura › Servicio junto al espacio de adjuntos; de fábrica 500 MB.
- [Claude] Opciones de 250 MB, 500 MB, 1 GB, 2 GB y 5 GB (la base acepta de 50 MB a 50 GB).
- [Aceptada] Medidor en Censos anteriores: usado de límite, número de copias y desde cuándo. Aviso
  naranja desde el 80 %, rojo desde el 100 %. La copia diaria nunca se detiene. El aviso sugiere
  exportar y depurar.
- [Claude] El tamaño de una copia es lo que ocupa su contenido en la base (más un fijo por fila).
  Medido en la base local: una copia con 24 pacientes ocupa ~60 KB y una con 60 pacientes
  ~157 KB (≈ 57 MB al año): 500 MB alcanzan para unos 9 años con 60 pacientes diarios.

**Demo**
- [Claude] Al vaciar los pacientes de la demo, los registros de exportaciones y depuraciones se
  vacían junto con el historial de censos.
