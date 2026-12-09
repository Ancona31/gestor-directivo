# Especificación · Modo colegiado de Quirófano (borrador 1, 9-dic-2026)

**Estado: borrador para aprobación de Ángel. No autoriza a construir.** El origen de cada punto está
en `docs/especificacion/origen/colegiada.md` (etiquetas [Ángel], [Aceptada], [Claude], [No se habló]).
Aquí, lo que no salió de Ángel va marcado **(por confirmar)**.

Depende de: salas y turnos del hospital (Quirófano, etapa de configuración), «programar» del servicio
(mismas piezas de cirugía y hueco) y el módulo de **Acceso** (entrada con nombre y PIN, grupos de
usuarios).

## 1. Qué es

Dos vistas de Quirófano:

- **Mi servicio**: las cirugías del servicio, en sus salas y en las colegiadas.
- **Colegiado**: todas las salas del hospital con lo programado por todos los servicios.

La colegiada es un ciclo semanal: los servicios cargan su propuesta, la junta la ajusta, el moderador
la cierra y queda autorizada, con sus compromisos y su acta. Sirve para evitar suspensiones.

## 2. Personas y permisos

| Quién | Cómo entra | Qué hace en modo colegiado |
|---|---|---|
| **Moderador** (jefe de quirófano, de anestesiología, o el jefe dueño de la plataforma; puede haber varios) | Cuenta, contraseña y huella | Todo: configura el ciclo, mueve cualquier cirugía, palomea asistencia, anota compromisos, cierra, imprime el acta, cambia después del cierre |
| **Jefe del servicio** y su suplente | Cuenta, contraseña y huella | Carga y mueve lo de su servicio durante la carga preliminar; ve todo |
| **Médicos de la colegiada** (jefe o encargado de programación de otro servicio) | Nombre y PIN | Igual que el jefe, para su servicio. No ven Piso |
| **Asistentes** (enfermería, almacén, banco de sangre, otros no quirúrgicos) | Nombre y PIN | Ven el tablero y sus compromisos; marcan los suyos como cumplidos (por confirmar) |
| Médicos de base y residentes del servicio | Nombre y PIN | Ven el modo colegiado; no cargan ni mueven |

- Todos ven todo de cada cirugía (paciente, NSS, diagnóstico, operación, cirujano).
- El **directorio de la colegiada** guarda a médicos de la colegiada y asistentes con nombre, cargo y
  servicio. Se dan de alta una vez; se pueden dar de baja. Lo administran el moderador y el jefe.
- El catálogo de **servicios del hospital** (Cirugía general, Ginecología, Almacén…) se configura
  junto con el directorio; cada servicio lleva nombre, abreviatura y color, y si programa o solo
  asiste.

## 3. Salas, turnos y reparto

- Salas del hospital: cantidad y nombre configurables.
- Turnos de fábrica, editables: matutino 08:00–14:00, vespertino 14:00–20:30, nocturno 20:30 en
  adelante, jornada acumulada desde las 08:00 con los mismos tramos.
- **Reparto**: cada sala × turno × día es *de un servicio* o *colegiada*. Semana tipo y excepciones
  por fecha.
  - Sala propia: su servicio programa directo, sin pasar por la junta.
  - Sala colegiada: lo que se carga nace **propuesto** y se autoriza al cierre.
- **Huecos sin usar** de una sala propia: de fábrica se ofrecen a los demás en la colegiada, y el
  moderador los asigna. Cada sala tiene el interruptor **«No se ofrece»**.

## 4. Regla de oro: nada se encima

- Cada cirugía ocupa una sala de una hora de inicio a una hora de fin estimada (inicio + duración).
- En una misma sala no puede existir otra cirugía cuyo horario se encime. Lo impide la base de datos;
  si dos personas toman el mismo tramo a la vez, entra una y la otra recibe «Ese horario se acaba de
  ocupar».
- Caben las que quepan en el turno mientras no se pisen.
- Solo avisan, no bloquean (por confirmar): menos de 45 minutos de aseo entre dos cirugías; terminar
  después del fin del turno.
- Mover una cirugía es una sola operación: o queda en el lugar nuevo o se queda donde estaba.

## 5. El ciclo semanal

Configuración (moderador): día y hora de la junta; cuándo se abre la carga preliminar; qué semana
cubre (por confirmar: la semana siguiente, de lunes a domingo); hora de corte de la carga.

| Momento | Empieza | Quién mueve | Estado de las cirugías |
|---|---|---|---|
| **Carga preliminar** | Sola, el día configurado | Cada servicio lo suyo; el moderador todo | Propuestas |
| **En sesión** | Sola, a la hora de la junta | Solo el moderador | Propuestas |
| **Cerrada** | Cuando el moderador toca «Cerrar colegiada» | Solo el moderador, con motivo; queda marcado «cambio posterior» | Autorizadas |

- Controles manuales del moderador: abrir antes, adelantar o retrasar la junta, y **pausar por
  tiempo indefinido** (las semanas en pausa no abren ciclo; las salas colegiadas quedan sin
  autorizar hasta reanudar).
- Si el moderador no cierra: la carga queda congelada y la app avisa; no autoriza sola (por
  confirmar).
- Todo cambio queda registrado con quién, cuándo y de dónde a dónde, y se ve en vivo en todas las
  pantallas.
- Al abrir un ciclo se muestra lo del ciclo anterior: cirugías suspendidas con su causa y compromisos
  no cumplidos (por confirmar).

## 6. Pantallas

### 6.1 Tablero colegiado (todos)

- Semana del ciclo, día por día; por cada día, columnas de salas y filas de turno, con las cirugías
  en su horario. En teléfono: un día a la vez, sala por sala.
- Cada cirugía: hora y duración, servicio (color y abreviatura), paciente, operación, cirujano,
  marcas (propuesta / autorizada, material, sangre, compromiso pendiente, cambio posterior).
- Dueño de cada tramo a la vista («Ortopedia», «Colegiada», «Disponible», «No se ofrece»).
- Filtros: servicio, usuario («mis cirugías»), sala, día. Huecos libres resaltados.
- Encabezado con el momento del ciclo («Carga preliminar · la junta es el jueves 12:00»).

### 6.2 Agregar o mover una cirugía

- Tocar un hueco libre o «Agregar cirugía». Quien tiene censo elige de sus pacientes listos para
  programar; los otros servicios llenan el formulario corto: paciente, NSS, edad, diagnóstico,
  operación, cirujano, duración estimada, material sí/no y cuál, sangre sí/no.
- La app propone el primer horario libre del tramo; se puede cambiar la hora.
- Mover: arrastrar en computadora; en teléfono «Mover a…» con huecos propuestos.

### 6.3 Panel del moderador (solo en sesión y después)

- A un lado el tablero; al otro tres listas: **Asistentes** (directorio con palomita de presente),
  **Compromisos** y **Pendientes del ciclo anterior**.
- Compromiso: quién (persona o servicio del directorio), a qué (texto corto; rápidos: «Material
  listo», «Sangre disponible», «Cama de terapia», «Equipo», «Personal»), para cuándo (de fábrica la
  fecha de la cirugía) y de qué cirugía (opcional: puede ser general).
- Botón **«Cerrar colegiada»**: resume cuántas cirugías quedan autorizadas, cuántos compromisos y
  quiénes asistieron, y pide confirmar.

### 6.4 Compromisos (todos)

- Lista por responsable y por fecha; cada uno «Pendiente», «Cumplido» o «No cumplido».
- La cirugía muestra sus compromisos en el tablero y en la vista del servicio.

### 6.5 Acta (PDF)

1. Encabezado con la identidad de la unidad, fecha y hora de la junta, semana que cubre, moderador.
2. Asistentes: nombre, cargo, servicio.
3. **Tablero de la semana**: por día, sala por sala y turno por turno, cada cirugía con hora,
   paciente, NSS, diagnóstico, operación, cirujano y servicio.
4. Compromisos: responsable, compromiso, fecha, cirugía.
5. Pendientes del ciclo anterior y qué pasó con ellos.
6. Renglones de firma, uno por presente.

Se imprime y se firma a mano. La app guarda el acta generada (no la firmada).

### 6.6 Configuración de la colegiada (moderador)

Lista de ajustes: día y hora de la junta · apertura de la carga · semana que cubre · pausa ·
moderadores · directorio (servicios y personas) · salas que no se ofrecen.

## 7. Encaje con «Mi servicio» y con Piso

- Una cirugía del servicio en sala colegiada dice «Propuesta» hasta el cierre; el paciente pasa a
  «Programado» al quedar autorizada (por confirmar: o desde que se propone, con la marca
  «por autorizar»).
- En la ficha se nombra como siempre: día, turno y hora.
- Las reglas de programar del servicio (protocolo, «no apto», grave, camino 2) no cambian; los otros
  servicios no tienen esas reglas porque no usan Piso.

## 8. Fuera de alcance

- Conexión con PHEDS, INDOQ u otro sistema del IMSS.
- Firma del acta en pantalla.
- Ocultar datos del paciente entre servicios.
- Que los otros servicios usen Piso.

## 9. Preguntas abiertas

1. Si el moderador no cierra a tiempo: ¿se autoriza sola o solo se congela y avisa?
2. Semana que cubre cada colegiada y si puede haber más de una junta por semana.
3. Seguimiento de compromisos (cumplido / no cumplido) y quién lo marca.
4. ¿Se guarda la foto del acta firmada?
5. El paciente en sala colegiada: ¿«Programado» desde la propuesta o hasta la autorización?
6. Aseo de 45 minutos y fin de turno como avisos.
