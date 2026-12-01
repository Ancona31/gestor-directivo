# Asignador de vacaciones de residentes — análisis y propuesta

1 dic 2026. **Es análisis, no construcción.** Nada de esto se programa hasta que Ángel decida. Los médicos de base quedan fuera: sus periodos los asigna el Instituto y se siguen capturando a mano como ausencias.

## En corto

- La regla «toda guardia, el día que le toca, con al menos 2 residentes presentes» se traduce en una cuenta muy simple: **de una guardia de N residentes pueden faltar a la vez N − 2**. Guardia de 5: hasta 3. Guardia de 4: hasta 2. Guardia de 3: solo 1. **Guardia de 2: nadie, nunca.** Guardia de 1: ya incumple cada cuatro días aunque nadie tome vacaciones.
- El problema casi nunca es «no caben las vacaciones en el año» (sí caben, y sobra espacio en cuanto la guardia tiene 3 o más). El problema real es que **todos quieren las mismas semanas**, que **las guardias chicas no aguantan un imprevisto**, y que un rotante que termina su rotación deja a su guardia más delgada sin que nadie lo note.
- Como la regla se cumple guardia por guardia, el problema se parte en cuatro problemas chicos e independientes (uno por guardia, de 5 residentes y 10 periodos cada uno). **No hace falta ningún programa matemático especializado**: basta un método sencillo que corre en un instante.
- **Recomendación: por etapas.** Primero el *validador* con calendario de cobertura y aviso en el tablero (lo más barato y lo que de verdad protege el servicio). Después el *sugeridor* de fechas (lo que más trabajo le ahorra al jefe). El *planeador anual* solo si, tras usar los dos primeros, repartir el año a mano sigue siendo pesado.
- Lo ya construido sirve casi completo: la rotación, la pertenencia a guardias con fechas, las ausencias y la lectura «quién cubre / quién falta» de cada día. Falta: el número mínimo como dato configurable, una lectura del año completo, y (para las etapas 2 y 3) guardar periodos **planeados** aparte de las ausencias reales.

---

## 1. El problema bien planteado

### 1.1 Qué es lo que se decide

Para cada residente y cada periodo de vacaciones que le toca en el año: **en qué fecha empieza**. Todo lo demás son datos o reglas.

### 1.2 Los datos (variables de entrada)

| Dato | De dónde sale hoy | Comentario |
|---|---|---|
| Residentes activos | Plantilla de residentes | Ya existe. |
| Grado (R1–R8) | Plantilla | Ya existe. Importa solo si el mínimo exige mezcla de grados (pregunta 4). |
| Guardia de cada residente, **con fechas** | Asignación de guardia con «desde / hasta» | Ya existe y guarda historia: si alguien cambia de guardia en marzo, el cálculo usa la guardia que tenga **cada día**. |
| Rotantes y su fin de rotación | Plantilla | Ya existe. Desde el día siguiente al fin de rotación el sistema ya no lo cuenta en su guardia. |
| Qué guardia cubre cada día | Rotación fija desde una fecha de arranque | Ya existe; se puede calcular para cualquier fecha futura. |
| Ausencias ya registradas (vacaciones, incapacidad, permiso, comisión, otro) | Ausencias | Ya existe. Una persona no puede tener dos ausencias encimadas. |
| Cuántos periodos le tocan a cada residente al año y de cuántos días | **No existe** | Ver 1.3 y pregunta 1. |
| Fechas preferidas de cada residente | **No existe** | Solo hace falta para el sugeridor y el planeador. |
| Rotaciones fuera del servicio (otro hospital, rotación de campo) | **No existe como tal** | Hoy tendría que capturarse como ausencia «comisión» u «otro». Pregunta 6. |

### 1.3 Las constantes y los parámetros que el jefe debería poder mover

| Parámetro | Valor de partida | Notas |
|---|---|---|
| **Mínimo de residentes presentes por guardia** | **2** (regla del dueño) | Un solo número por servicio. Sugiero permitir, más adelante, un mínimo distinto por guardia solo si se pide. |
| Número de guardias y orden de rotación | 4 (A→B→C→D) | Ya es configurable. |
| Tamaño de cada guardia | El que resulte de la plantilla | No es un parámetro: es consecuencia de a quién se asigna a cada guardia. La app debe **mostrarlo** y avisar cuando una guardia quede en 2 o menos. |
| Periodos por año y duración | 2 periodos de 10 días hábiles | Es lo que dice la norma federal (ver 2.1); la institución puede tener su propia regla. **Por confirmar.** |
| Año que se planea | Ciclo académico (suele ir de marzo a febrero) | **No comprobado** para este hospital. Pregunta 2. |
| Bloques sin vacaciones | Ninguno | Cambio de año académico, exámenes, congresos, semanas de alta demanda. Los define el jefe: fecha inicial, final y motivo. |
| Máximo de residentes fuera a la vez en todo el servicio, o por grado | Sin límite | Si se activa, las guardias dejan de ser independientes entre sí (ver 3.3). Pregunta 5. |
| Días que se avisa con anticipación | 60 | Qué tan lejos mira el tablero para avisar de una guardia futura bajo el mínimo. |

### 1.4 Reglas duras y reglas deseables

**Duras (no se rompen; si no se pueden cumplir, la app lo dice y no propone nada que las viole):**

1. Cada guardia, cada día que le toca cubrir, tiene presentes al menos 2 residentes (el mínimo configurado).
2. Un residente no tiene dos ausencias encimadas (ya lo impide la base).
3. Las vacaciones caen dentro del tiempo en que el residente está en el servicio (un rotante no puede tener vacaciones después de su fin de rotación).
4. Las vacaciones no caen en un bloque prohibido por el jefe.
5. Cada residente recibe los periodos que le tocan, de la duración que le toca (si la regla institucional así lo exige).

**Deseables (se procuran; sirven para ordenar las sugerencias de mejor a peor):**

- Respetar las fechas que pidió el residente.
- **Dejar holgura**: preferir fechas en que la guardia queda con 3 o más, no en el mínimo exacto. Una guardia en el mínimo se rompe con una sola incapacidad.
- No dejar a la guardia sin residentes de mayor grado (o solo con R1), si el jefe lo considera importante.
- Separar los dos periodos del mismo residente (uno por semestre).
- Repartir parejo las fechas codiciadas (diciembre, Semana Santa, verano) entre años o por antigüedad.
- Que el periodo «cueste» menos días de guardia (ver 1.6).

### 1.5 La cuenta central: cuántos pueden salir a la vez

De una guardia con N residentes pueden estar fuera, el mismo día de guardia, **N − 2**.

| Tamaño de la guardia | Pueden faltar a la vez | Qué significa en la práctica |
|---|---|---|
| 5 | 3 | Cómodo. Conviene que el jefe se imponga «máximo 2 fuera» para tener un colchón ante una incapacidad. |
| 4 | 2 | Bien. Con 2 fuera ya no hay colchón. |
| 3 | 1 | Las vacaciones van **en fila, una tras otra**. Todo el tiempo que alguien esté de vacaciones la guardia está en el mínimo exacto. |
| 2 | 0 | **Nadie puede tomar vacaciones que toquen un día de guardia.** Y como cualquier periodo de 4 días o más toca al menos uno, en la práctica nadie puede tomar vacaciones. |
| 1 | — | La guardia **ya incumple** la regla cada vez que le toca, sin que nadie falte. |

Con 4 guardias de 5 (20 residentes): pueden estar de vacaciones a la vez hasta 3 de cada guardia, 12 en total. Es más de lo que nunca hará falta.

### 1.6 Cuántos días de guardia «cuesta» un periodo

Con 4 guardias, a cada una le toca 1 de cada 4 días (unos 91 días de guardia al año). Un periodo de N días seguidos de calendario toca entre N÷4 redondeado hacia abajo y N÷4 redondeado hacia arriba días de guardia, según dónde empiece.

| Cómo se cuentan «10 días hábiles» | Días de calendario | Días de guardia que toca |
|---|---|---|
| De lunes al viernes de la semana siguiente | 12 | **3, siempre** |
| De miércoles al martes de dos semanas después | 14 | 3 o 4 (mitad y mitad, según la fecha) |
| Con los dos fines de semana pegados (sábado a domingo) | 16 | **4, siempre** |
| Con un día festivo en medio | +1 día | Puede subir uno |

Dos cosas que hay que saber para contar bien:

- El día de guardia va de 07:00 a 07:00 y el sistema lo nombra por el día en que **empieza**. La guardia que empieza el domingo y termina el lunes a las 07:00 cuenta como del domingo: si las vacaciones empiezan el lunes, esa guardia sí la cubre. La que empieza el último día de vacaciones, no.
- Mover el inicio uno o dos días puede ahorrar una guardia descubierta. El sugeridor puede aprovecharlo.

**Cuenta anual por residente:** 2 periodos × 3 o 4 guardias = falta a 6–8 de sus ~91 guardias del año.

**Cuenta anual por guardia (¿caben?):**

| Guardia de | Periodos a acomodar al año | Cómo caben | Tiempo del año en el mínimo exacto |
|---|---|---|---|
| 5 | 10 | Hasta 3 a la vez; sobra espacio | Solo si coinciden 3 |
| 4 | 8 | Hasta 2 a la vez; sobra espacio | Cuando coinciden 2 |
| 3 | 6 | Uno por uno: 6 × 2 semanas = 12 de las 52 semanas | Esas 12 semanas enteras |
| 2 | 4 | **No caben** | — |

Conclusión: con guardias de 3 o más, las vacaciones del año **siempre caben** en número. Lo que aprieta son las fechas codiciadas y los bloques prohibidos: si todos los de una guardia de 3 quieren la segunda quincena de diciembre, solo uno la puede tener.

### 1.7 Guardias desiguales: lo que pasa hoy con los datos de prueba

Los datos de prueba integrados tienen 9 residentes repartidos **3, 3, 2 y 1** (A, B, C, D), con el rotante en la B y una residente de la A de vacaciones (comprobado en `supabase/seed/semilla.sql`). Con la regla del mínimo de 2:

- **Guardia A (3):** con una de vacaciones está en 2, justo en el mínimo. Nadie más de la A puede salir hasta que regrese.
- **Guardia B (3, uno es rotante):** puede salir 1 a la vez. **El día que el rotante termine, la B queda en 2 y ya nadie podrá tomar vacaciones.** Si para entonces alguien de la B ya tenía vacaciones aprobadas, la guardia quedaría en 1.
- **Guardia C (2):** nadie puede tomar vacaciones.
- **Guardia D (1):** incumple cada cuatro días, hoy mismo.

Con 9 residentes y mínimo de 2 no hay forma de tener 4 guardias en las que todos puedan tomar vacaciones: harían falta al menos 12 (4 guardias de 3). Las salidas son del jefe, no de la app: menos guardias, más residentes o repartirlos distinto. La decisión del 1 dic ya prevé que la demostración use 4 guardias de 5.

Regla práctica para mostrar en pantalla: **una guardia necesita por lo menos 3 residentes para que alguien pueda tomar vacaciones, y 4 para aguantar además un imprevisto.**

### 1.8 Cuándo NO hay solución y qué debe decir la app

| Caso | Qué pasa | Qué le dice la app al jefe |
|---|---|---|
| Guardia con 2 o menos | Ninguna fecha sirve, nunca | «La guardia C tiene 2 residentes: nadie puede salir sin dejarla bajo el mínimo. Para dar vacaciones hay que pasar a alguien a la C o cubrir con un suplente.» |
| Un rotante termina su rotación | La guardia baja de tamaño desde esa fecha | «Desde el 15 de marzo la guardia B queda con 2 (termina la rotación de …). Las vacaciones de … del 20 de marzo la dejarían en 1.» |
| Todos quieren las mismas fechas | No caben todos | «En la segunda quincena de diciembre la guardia A solo puede soltar a 1. La pidieron 3.» Y ofrece las fechas más cercanas para los otros dos. |
| Bloques prohibidos comen demasiado año | No alcanzan las semanas libres para ir uno por uno | «A la guardia A le quedan 9 semanas libres y necesita 12.» |
| Rotante de estancia corta con derecho a vacaciones | Su único hueco choca con otro | Muestra el choque y quién tendría que moverse. |
| Imprevisto (incapacidad, baja) sobre un plan ya aprobado | La guardia cae bajo el mínimo aunque el plan estaba bien | Aviso inmediato en el tablero (ver sección 4). |

En todos los casos la app no se queda en «no se puede». Ofrece, en este orden, las salidas que existan:

1. **Mover la fecha**: las ventanas más cercanas donde sí cabe.
2. **Pasar a un residente de otra guardia**: señala qué guardias tienen gente de sobra en esos días (la función de cambiar de guardia con fecha ya existe).
3. **Cubrir con un suplente esos días**: un residente de otra guardia cubre los 3 o 4 días de guardia afectados. Esto **no existe hoy**; la decisión del 30 nov fue «sin intercambios por ahora» y la base dejó previsto el lugar para agregarlo. Pregunta 7.
4. **Reprogramar las vacaciones de otro** que estén causando el choque.

La app nunca mueve a nadie por su cuenta: propone y el jefe decide.

---

## 2. Lo que no sabemos y hay que preguntarle

### 2.1 Lo que sí se pudo comprobar en documentos públicos

Fuente: **NOM-001-SSA-2023**, «Educación en salud. Para la organización y funcionamiento de residencias médicas en establecimientos para la atención médica», Diario Oficial de la Federación, 19 de marzo de 2024. Texto leído en la copia pública de la UNAM: <https://fmposgrado.unam.mx/wp-content/uploads/NOM-001-SSA-2023-NORMA-OFICIAL-MEXICANA.pdf> (la ficha del DOF es <https://dof.gob.mx/nota_detalle_popup.php?codigo=5720561>; no respondió al consultarla, así que **no cotejé contra el DOF directamente**).

- **9.12** — El residente tiene derecho a «dos periodos vacacionales por año de diez días hábiles cada uno, de conformidad con lo señalado en el programa operativo».
- **Apéndice A.7** — El programa operativo de la unidad incluye la «calendarización anual» de los periodos vacacionales, con el nombre y grado de los residentes en cada periodo. Es decir: el calendario anual de vacaciones es un documento que el hospital ya tiene que producir. El planeador de Argus podría entregar justo esa lista.
- **7.1** — Las guardias van calendarizadas en el programa operativo; «dos veces por semana como máximo» con «intervalos de por lo menos tres días». Una rotación de 4 guardias (A, B, C, D) da exactamente tres días entre guardia y guardia. Dato a tener presente si alguna vez se piensa en pasar a 3 guardias o en suplencias; lo valora el área de enseñanza, no la app.
- **7.6** — Las permutas o cambios de guardia programados los autoriza el jefe del servicio o el profesor titular, con visto bueno del área de enseñanza.
- **4.5** — Existe la «rotación de campo» de 3 a 6 meses en el último año de varias especialidades (la lista de especialidades no la revisé completa: **no comprobado si aplica a ortopedia**).

**No comprobado / incierto:**

- Las reglas propias del Instituto para sus residentes (si son los mismos 2 periodos de 10 días hábiles, quién los fija, si hay fechas fijas por generación). En la búsqueda apareció un procedimiento educativo publicado en un portal del propio Instituto; **no lo abrí**, por la frontera del proyecto con los sistemas institucionales. Si Ángel tiene el documento, basta con que nos diga la regla.
- Que el ciclo académico vaya de marzo a febrero en esta sede.
- La norma anterior (NOM-001-SSA3-2012) no se pudo consultar; ya fue sustituida y no hace falta.

### 2.2 Las preguntas (10)

1. **¿Cuántos periodos de vacaciones tiene un residente al año y de cuántos días?**
   Opciones: (a) 2 periodos de 10 días hábiles (lo que dice la norma federal); (b) otra regla de la institución; (c) depende del grado.
   *Recomendación:* dejarlo como parámetro con (a) de inicio, y que se pueda cambiar sin reprogramar.

2. **¿Quién fija las fechas y cuándo?**
   Opciones: (a) el jefe de servicio las reparte; (b) la jefatura de enseñanza las manda ya hechas y el servicio solo las captura; (c) enseñanza da un marco (p. ej. «un periodo por semestre») y el servicio reparte dentro.
   *Recomendación:* si es (b), basta el validador (etapa 1) y el sugeridor solo sirve para pedir cambios; si es (a) o (c), valen las tres etapas. **Esta respuesta decide hasta dónde conviene construir.**

3. **¿Cómo se decide quién escoge primero cuando dos quieren las mismas fechas?**
   Opciones: (a) por grado o antigüedad (el de mayor grado primero); (b) sorteo; (c) por turnos que se alternan cada año; (d) lo decide el jefe caso por caso.
   *Recomendación:* (d) en las etapas 1 y 2, que es lo que ya pasa; en el planeador, (a) como orden de partida que el jefe puede cambiar.

4. **¿Los 2 presentes pueden ser cualesquiera, o hace falta cierta mezcla?** Por ejemplo: «nunca dos R1 solos», «siempre al menos un R3 o mayor».
   Opciones: (a) cualesquiera 2 (lo que dijo hasta ahora); (b) al menos uno de cierto grado para arriba; (c) (a) como regla dura y (b) como aviso, sin bloquear.
   *Recomendación:* (c). Regla dura simple y un aviso amarillo cuando la guardia quede solo con residentes de los grados más bajos.

5. **Además del mínimo por guardia, ¿hay un tope de residentes fuera al mismo tiempo en todo el servicio, o por grado?** Las vacaciones también quitan manos del pase de visita y del quirófano en los días que no son de guardia.
   Opciones: (a) no, solo importa la guardia; (b) sí, un tope total; (c) sí, por grado (p. ej. no más de la mitad de los R4 fuera).
   *Recomendación:* empezar con (a). Si responde (b) o (c) el cálculo se complica un poco (ver 3.3), pero sigue siendo manejable.

6. **¿Qué otras cosas sacan a un residente de su guardia?** Incapacidades, rotaciones a otro hospital, rotación de campo, congresos, cursos, permisos, días académicos.
   Opciones: (a) todo lo que lo saque del servicio cuenta igual que una vacación para el mínimo; (b) algunas no lo sacan de la guardia (rota de día en otro lado pero sigue cubriendo su guardia aquí).
   *Recomendación:* (a) por omisión, con una casilla «sigue cubriendo su guardia» para los casos de (b). Hoy toda ausencia registrada cuenta como falta a la guardia.

7. **¿Existen suplencias o permutas?** Cuando una guardia queda corta, ¿un residente de otra guardia la cubre unos días? ¿Dos residentes pueden cambiarse una guardia?
   Opciones: (a) no, nunca (decisión del 30 nov); (b) sí, pero solo como remedio cuando una guardia queda bajo el mínimo y con autorización del jefe; (c) sí, libremente entre residentes.
   *Recomendación:* (b). Sin suplencias, la única salida ante un hueco es cambiar a alguien de guardia de forma permanente, que es más drástico.

8. **Si capturar una ausencia deja una guardia bajo el mínimo, ¿la app lo impide o solo avisa?**
   Opciones: (a) impide siempre; (b) avisa siempre y deja guardar; (c) impide en vacaciones y permisos (son planeables) y solo avisa en incapacidades e imprevistos (son un hecho, no una decisión).
   *Recomendación:* (c). Una incapacidad no se puede «no capturar»; lo que toca es que el tablero grite.

9. **¿Los rotantes toman vacaciones mientras están en el servicio?**
   Opciones: (a) no, las toman en su sede; (b) sí, y las autoriza el jefe de aquí; (c) sí, pero vienen ya fijadas por su sede.
   *Recomendación:* tratarlos como cualquier residente en el validador (si se captura su ausencia, cuenta) y dejarlos fuera del reparto anual, salvo que responda (b).

10. **¿Hay fechas en que nadie puede salir, y cómo se cuentan los 10 días hábiles?** Cambio de año académico, exámenes, congresos; y si los fines de semana pegados y los festivos cuentan como vacación.
    Opciones para los bloques: (a) ninguno; (b) los define el jefe cada año; (c) vienen de enseñanza.
    Opciones para el conteo: (a) de lunes a viernes de la semana siguiente y los fines de semana se trabajan normal; (b) el fin de semana previo o posterior también queda libre.
    *Recomendación:* (b) para los bloques. El conteo importa: según 1.6, cambia el costo de 3 a 4 guardias por periodo.

Pregunta de fondo que no cabe en las diez pero conviene tener presente: **¿las guardias se rearman cada año académico?** Si en marzo cambia quién está en cada guardia, el plan del año siguiente solo se puede hacer cuando ya se sepan las guardias nuevas.

---

## 3. Tres niveles de solución

### 3.1 Comparación

| | a. Validador | b. Sugeridor | c. Planeador anual |
|---|---|---|---|
| Qué hace | El jefe captura como hoy. Al elegir fechas, Argus dice al momento si alguna guardia baja del mínimo y qué días. Calendario de cobertura por guardia. Aviso en el tablero. | Dado un residente y una duración, propone las ventanas donde su guardia no baja del mínimo, de mejor a peor. | Reparte los periodos de todos para el año, con preferencias, cumpliendo las reglas. El jefe ajusta y aprueba. |
| Quién piensa | El jefe; la app vigila | La app propone una pieza; el jefe arma | La app arma; el jefe corrige |
| Datos nuevos que pide | El mínimo (un número) | Duración del periodo; bloques prohibidos | Periodos por residente, preferencias, bloques, estados propuesto/aprobado |
| Trabajo de construcción | **Chico** | **Mediano** | **Grande** |
| Riesgo | Bajo. Solo lee lo que ya existe. | Bajo-medio. El riesgo es que «mejor» no coincida con el criterio del jefe; se corrige afinando el orden. | Medio-alto. Depende de reglas que hoy no conocemos (preguntas 1–3). Si las reglas reales son otras, se rehace. |
| Utilidad | **Alta e inmediata**: es lo que hace cumplir «el servicio es primero», incluso ante bajas y rotantes. | **Alta**: quita el ensayo y error fecha por fecha. | Alta **una vez al año**; el resto del año se usa (a) y (b). Entrega la calendarización anual que pide el programa operativo. |
| Toques para el jefe | Los mismos que hoy; el aviso aparece solo | Residente → duración → elegir una ventana: 3 toques | Revisar una propuesta y aprobar; ajustes arrastrando |
| Sirve aunque las fechas las fije enseñanza | Sí | A medias | No |

### 3.2 a. Validador

- Se apoya en la lectura que ya existe de cada día: qué guardia cubre, quiénes cubren y quiénes faltan con su motivo.
- Al capturar una ausencia de un residente, antes de guardar, la app cuenta cuántos quedarían presentes en su guardia cada día de guardia del periodo. Si alguno baja del mínimo, lo muestra con fecha y nombres.
- La regla se comprueba **en la base de datos**, no solo en la pantalla, para que nadie la pueda saltar y para que valga igual en la captura, en el tablero y en cualquier pantalla futura.
- Calendario de cobertura: una fila por guardia, una columna por día que le toca, con el número de presentes y color (ver bocetos).
- Lo mismo vigila cualquier causa: vacaciones, incapacidad, baja de un residente, fin de rotación, cambio de guardia.

### 3.3 b. Sugeridor

Para un residente y una duración: recorre los posibles inicios de aquí a fin de ciclo (unos 365), descarta los que rompen una regla dura y ordena los demás por:

1. Holgura: en cuántos días la guardia queda en el mínimo exacto (menos es mejor).
2. Cercanía a la fecha que pidió, si pidió alguna.
3. Días de guardia que cuesta (3 mejor que 4).
4. Separación de su otro periodo.
5. Mezcla de grados que queda presente (si aplica la pregunta 4).

Enseña las tres o cuatro mejores y, para cualquier fecha descartada, **por qué** se descartó («ese día la guardia B quedaría en 1: García está de vacaciones y López termina su rotación»). La explicación vale tanto como la sugerencia.

### 3.4 c. Planeador anual: el método, en llano

Es un problema de **asignación con restricciones**: hay piezas (los periodos de cada residente), hay casillas (las fechas del año) y hay reglas que dicen qué piezas no pueden coincidir.

**Tamaño real.** Unos 20 residentes × 2 periodos = 40 piezas. Si los periodos empiezan en lunes hay unas 52 casillas por pieza; si pueden empezar cualquier día, 365. Y lo más importante: **la regla del mínimo es de cada guardia por separado**, así que el problema se parte en 4 problemas independientes de unas 10 piezas cada uno. Eso es diminuto para una computadora.

**Dos formas de resolverlo:**

- **Voraz con reparación** (acomodar y corregir): se ordenan los residentes empezando por los más difíciles (guardias chicas, rotantes con poco tiempo, quienes pidieron fechas codiciadas, o el orden de prioridad que diga el jefe). A cada uno se le da su mejor fecha disponible. Si alguien se queda sin lugar, se intenta mover a uno ya acomodado a su segunda opción para abrir hueco, y se repite. Es fácil de programar, de probar y, sobre todo, **de explicar**: cada decisión tiene un porqué que se le puede mostrar al jefe.
- **Resolvedor exacto**: un programa especializado que revisa todas las combinaciones y garantiza la mejor posible según una fórmula de puntos. Garantiza lo óptimo, pero es una dependencia más, es más difícil de explicar («¿por qué me mandó a agosto?») y obliga a convertir el criterio del jefe en una fórmula.

**¿Hace falta algo más que el voraz?** No, por tres razones:

1. Con guardias de 3 o más siempre hay solución en número (sección 1.6); la dificultad es de preferencias, no de factibilidad.
2. El problema es tan chico que, en el caso raro de que el voraz se atore, se puede hacer una búsqueda exhaustiva con retroceso dentro de una sola guardia (10 piezas) sin programas externos, y así distinguir con certeza «no hay solución» de «no la encontré».
3. El jefe va a ajustar el resultado de todos modos. Importa más que la propuesta sea razonable y explicable que matemáticamente perfecta.

Solo si Ángel responde que hay topes de todo el servicio o por grado (pregunta 5) las guardias quedan atadas entre sí; aun así son 40 piezas y el mismo método alcanza.

**Dónde correría.** En el servidor de la aplicación, como un cálculo puro: entra una foto de los datos (residentes, guardias, rotación, ausencias, reglas), sale una propuesta. No toca nada hasta que el jefe aprueba. Se puede probar con casos de mesa sin base de datos. La validación final de cada periodo aprobado la hace la base, con la misma regla del validador. Sin tareas programadas ni servicios externos.

### 3.5 Camino recomendado, por etapas

| Etapa | Qué se entrega | Depende de |
|---|---|---|
| **1. Validador** | Mínimo por guardia configurable; aviso al capturar una ausencia; calendario de cobertura por guardia; aviso en el tablero cuando una guardia futura queda bajo el mínimo; en la pantalla de Guardias, cuántos tiene cada una y cuántos puede soltar | Preguntas 4, 6 y 8 |
| **2. Sugeridor** | «Buscar fechas» para un residente; bloques sin vacaciones; explicación de por qué una fecha no sirve; salidas cuando no hay ninguna (mover de guardia; suplente, si se aprueba) | Preguntas 1, 7 y 10 |
| **3. Planeador anual** | Preferencias de cada residente; propuesta del año; estados propuesto / aprobado; lista anual por periodo para el programa operativo | Preguntas 2, 3, 5 y 9 |

Cada etapa sirve por sí sola y la siguiente se monta sobre ella. **La etapa 1 vale la pena aunque nunca se hagan las otras**, y aunque las fechas las fije enseñanza. La etapa 3 solo si la respuesta a la pregunta 2 es que el servicio reparte.

### 3.6 Qué del modelo actual ya sirve y qué faltaría

**Ya sirve, tal cual (comprobado en las migraciones 0016, 0171–0177 y 0185):**

- **Ausencias** (`ausentismos`): persona, tipo (vacaciones, incapacidad, permiso, comisión, otro), desde, hasta, nota; no se borran, se anulan; no permite dos encimadas. Las de residentes y médicos de base son la misma tabla.
- **Guardias, pertenencia con fechas y rotación** (`guardias`, `guardia_asignaciones`, `guardia_rotaciones`): permite saber qué guardia cubre cualquier día futuro y quién pertenece a ella ese día, aunque haya cambios programados.
- **Lectura de un día** (`app.cobertura_guardia`, y `app.guardia_en` para «ahora»): devuelve quiénes cubren y quiénes faltan, con motivo y hasta cuándo. Ya descuenta ausencias, bajas y rotantes vencidos. Es la pieza sobre la que se monta todo.
- **Calendario de guardias del jefe** (`app.calendario_guardias`): una fila por día con su cobertura.
- **Cambiar a un residente de guardia con fecha** (`app.fn_asignar_guardia`).
- **Captura de ausencias** desde la plantilla y desde la pantalla de Guardias.
- Aviso al jefe 7 días antes del fin de rotación de un rotante.

**Faltaría (propuesta, sin construir):**

| Pieza | Para qué | Etapa |
|---|---|---|
| Parámetro «mínimo por guardia» en la configuración del servicio | Hoy el 2 no existe en ningún lado | 1 |
| Lectura de cobertura de un periodo largo, resumida por guardia | El calendario actual tiene tope de 62 días y devuelve nombre por nombre; para el año hace falta una versión ligera (día, guardia, presentes, mínimo) | 1 |
| Comprobación del mínimo al guardar una ausencia | Hoy la ausencia se guarda directo, sin revisar la guardia | 1 |
| Aviso de «guardia futura bajo el mínimo» en el tablero | No existe | 1 |
| Bloques sin vacaciones | Fechas, motivo, opcionalmente a qué grados aplica | 2 |
| Suplencias por día (un residente cubre una guardia ajena una fecha) | Solo si Ángel aprueba la pregunta 7. La base dejó previsto el lugar; hoy no existe | 2 |
| **Periodos planeados, aparte de las ausencias reales** | Ver abajo | 3 (útil desde la 2) |
| Preferencias de fechas por residente | Entrada del planeador | 3 |
| Regla de periodos por año y duración | Parámetro | 2–3 |

**Por qué los periodos planeados van aparte de las ausencias.** Hoy una ausencia es un **hecho**: en cuanto existe, el rol de médico tratante y la cobertura de guardias la dan por cierta. Un plan anual pasa por borradores, y un borrador no debe hacer que la app diga que alguien «falta». Propuesta:

- Una tabla de **vacaciones planeadas**: residente, ciclo, número de periodo, desde, hasta, estado (**propuesto → aprobado → cancelado**), origen (a mano o sugerido por la app).
- Al **aprobar**, se crea la ausencia de siempre, ligada al periodo. Así todo lo demás sigue leyendo una sola fuente.
- El validador cuenta las ausencias reales **y** los periodos aprobados; los propuestos se muestran en el calendario con otro trazo para ver choques antes de aprobar.

Toda pieza nueva seguiría las reglas del proyecto para varias unidades (cada tabla con su unidad y servicio, lecturas filtradas por el servicio de la sesión, pruebas con dos unidades) y sin horario fijo de una ciudad en el código nuevo.

---

## 4. Efectos en lo ya construido

### 4.1 La entrega de guardia

La decisión del 1 dic es que la entrega es de guardia a guardia y la cierran los residentes. Lo integrado hoy (migración 0185) permite cerrarla a **cualquier residente activo del servicio** y deja anotado cuando quien cerró no era de la guardia que entrega ni de la que recibe. El encargo de este análisis menciona una regla más estricta —**solo cierra la guardia que entrega**— que **no encontré integrada** (existe una rama `f1-entrega-guardia-activa`, sin cambios todavía; no comprobado).

Con la regla estricta aparece un riesgo: si un día faltan todos los de la guardia que entrega, **nadie puede cerrar la entrega**. El mínimo de 2 lo previene así:

- Si nunca se aprueban vacaciones que dejen a una guardia con menos de 2, en lo planeado siempre hay al menos dos personas que pueden cerrar.
- Pero el mínimo protege **lo planeado**, no lo imprevisto: dos incapacidades el mismo día dejan la guardia en cero aunque el plan fuera correcto. Por eso hace falta, además, una salida: que el jefe nombre un **suplente** para ese día, y que el suplente cuente como parte de esa guardia para cubrir y para cerrar la entrega. Es la misma pieza de la pregunta 7: resuelve el hueco de cobertura y el candado de la entrega a la vez.
- Mientras no existan suplencias, conviene que la regla estricta conserve la salida actual (otro residente cierra y queda anotado), o la entrega se puede quedar sin cerrar.

### 4.2 Avisos en el tablero

Una tarjeta nueva, «**Guardias bajo el mínimo**», que mira los próximos 60 días (configurable) y aparece solo si hay algo que atender. No importa la causa; la app la nombra:

- vacaciones o permiso capturado;
- incapacidad;
- baja de un residente;
- fin de rotación de un rotante (hoy ya se avisa 7 días antes de que pierda el acceso; faltaría decir **qué le pasa a su guardia**);
- cambio de guardia de alguien;
- guardia que nació chica (2 o menos).

Tres niveles: **rojo** bajo el mínimo; **amarillo** en el mínimo exacto (cualquier falta la rompe); sin aviso si hay holgura. Se calcula al momento de abrir el tablero con los datos vigentes, sin guardar nada: así nunca queda un aviso viejo. Si más adelante se quiere mandarlo por Telegram, sería una revisión diaria servicio por servicio.

### 4.3 Otros efectos

- **Pantalla de Guardias:** hoy muestra quién cubre hoy y mañana y quién falta. Ganaría, por guardia, «5 residentes · pueden salir 3 a la vez» o «2 residentes · nadie puede salir».
- **Alta, baja y cambio de guardia de un residente:** al dar de baja o mover a alguien conviene el mismo aviso («la guardia C quedaría en 1 los días …»).
- **Rol de médico tratante:** no cambia; sigue leyendo las ausencias reales de los médicos de base.
- **Médicos de base:** sin cambios; sus vacaciones se capturan como hoy y no entran a ninguna cuenta de guardias.

---

## 5. Bocetos en texto

Son esquemas para decidir, no diseño final. Siguen la regla de mínimos toques: el jefe no escribe nada que la app pueda saber.

### 5.1 Calendario de cobertura por guardia (Jefatura › Guardias › Cobertura)

Una fila por guardia; solo aparecen los días que le tocan a cada una. El número es cuántos residentes presentes hay ese día.

```
Cobertura de guardias                         ‹  Marzo 2027  ›      Mínimo: 2

            L1  M2  M3  J4  V5  S6  D7  L8  M9  M10 J11 V12 S13 D14
Guardia A    5   ·   ·   ·   4   ·   ·   ·   4   ·   ·   ·   3   ·
Guardia B    ·   5   ·   ·   ·   5   ·   ·   ·   3   ·   ·   ·   2▲
Guardia C    ·   ·   4   ·   ·   ·   2▲  ·   ·   ·   1■  ·   ·   ·
Guardia D    ·   ·   ·   5   ·   ·   ·   5   ·   ·   ·   5   ·   ·

 ■ bajo el mínimo    ▲ en el mínimo (sin colchón)    número solo: con holgura
 Trazo punteado: periodos propuestos, aún sin aprobar

 A · 5 residentes · pueden salir 3 a la vez
 C · 4 residentes · pueden salir 2 a la vez
```

- Tocar una celda abre el día: quiénes cubren, quiénes faltan y por qué (la misma lectura que ya usa la pantalla de Guardias).
- En el teléfono: una guardia a la vez, con los días en lista hacia abajo; solo se resaltan los días en ▲ o ■.
- Vista de año: una tira por guardia con una marca por semana, para ver de un golpe las semanas apretadas.

### 5.2 Aviso de conflicto al capturar una ausencia

Aparece solo, en cuanto se eligen las fechas, antes de guardar.

```
Registrar ausencia · Dra. Residente Prueba Dos (R2 · Guardia C)

Tipo      [ Vacaciones ]
Desde     lun 8 mar 2027
Hasta     vie 19 mar 2027          3 guardias en el periodo

┌──────────────────────────────────────────────────────────┐
│ ■ La guardia C quedaría bajo el mínimo                   │
│                                                          │
│   jue 11 mar · quedaría 1 de 2                           │
│     Falta también: R. Prueba Cinco (incapacidad,         │
│     hasta el 14 mar)                                     │
│   lun 15 y vie 19 mar · quedarían 3  ✓                   │
│                                                          │
│   [ Ver otras fechas ]    [ Cubrir el 11 con suplente ]  │
└──────────────────────────────────────────────────────────┘

                                   [ Guardar ] (apagado)
```

- En vacaciones y permisos, «Guardar» queda apagado hasta resolver el choque (si Ángel elige la opción recomendada en la pregunta 8).
- En incapacidad el aviso es el mismo pero «Guardar» sigue encendido, con la leyenda «Se avisará en el tablero».
- Sin conflicto no aparece ningún cuadro: solo una línea verde, «La guardia C queda con 3 o más todos los días».
- Con una guardia de 2 el cuadro dice de entrada: «La guardia C tiene 2 residentes: nadie puede salir. Pasa a alguien a la C o cubre con un suplente.»

### 5.3 Sugerencia de fechas (etapa 2)

Tres toques: residente → duración (ya propuesta) → elegir.

```
Buscar fechas · Dr. Residente Prueba Siete (R3 · Guardia A)

Periodo    [ 2.º de 2 ]     Duración  [ 10 días hábiles ]
Prefiere   [ diciembre ]    (opcional)

Mejores fechas
┌──────────────────────────────────────────────────────────┐
│ ● lun 6 – vie 17 dic                                     │
│   Guardia A con 4 todos los días · 3 guardias            │
│   Dentro de lo que pidió                        [Elegir] │
├──────────────────────────────────────────────────────────┤
│ ● lun 29 nov – vie 10 dic                                │
│   Guardia A con 4 · 3 guardias                  [Elegir] │
├──────────────────────────────────────────────────────────┤
│ ▲ lun 20 – vie 31 dic                                    │
│   Guardia A en el mínimo (2) el 24 y el 28:              │
│   García y Pérez ya tienen esas fechas          [Elegir] │
└──────────────────────────────────────────────────────────┘

No se puede
  13 – 24 dic · el 16 la guardia A quedaría en 1
  1 – 12 mar  · bloque sin vacaciones: cambio de año académico

                                        [ Ver en el calendario ]
```

- «Elegir» guarda el periodo como propuesto o aprobado, según la etapa, y regresa a la pantalla anterior.
- Cuando no hay ninguna ventana, en lugar de la lista: «No hay fechas libres para la guardia A en lo que queda del ciclo», y las salidas de 1.8.

### 5.4 Tarjeta del tablero

```
┌ Guardias bajo el mínimo ─────────────────────────────────┐
│ ■ Guardia C · jue 11 mar · queda 1 de 2                  │
│     Vacaciones de Prueba Dos + incapacidad de Prueba Cinco│
│ ▲ Guardia B · desde lun 15 mar queda con 2               │
│     Termina la rotación de Prueba Nueve                  │
│                                             [ Resolver ] │
└──────────────────────────────────────────────────────────┘
```

«Resolver» lleva al día en el calendario de cobertura, con las salidas disponibles. Si no hay nada que atender, la tarjeta no aparece.

### 5.5 Planeador anual (etapa 3), solo la idea

```
Vacaciones del ciclo 2027–2028                [ Proponer reparto ]

Guardia A   Mar Abr May Jun Jul Ago Sep Oct Nov Dic Ene Feb
 García R4   ··  ██  ··  ··  ··  ··  ··  ██  ··  ··  ··  ··
 Pérez  R3   ··  ··  ░░  ··  ··  ··  ··  ··  ··  ██  ··  ··
 López  R2   ··  ··  ··  ··  ██  ··  ··  ··  ··  ··  ░░  ··
 …
 ██ aprobado   ░░ propuesto   ▒▒ bloque sin vacaciones

 Sin acomodar: 0        Guardias en el mínimo: 6 días en el año
                                       [ Aprobar todo lo propuesto ]
```

Cada barra se puede arrastrar; al soltarla, la app revalida al momento y marca en rojo si rompe algo. De aquí sale la lista anual por periodo, con nombre y grado.

---

## Lo que no comprobé

- No levanté la base ni corrí la aplicación: todo lo dicho del modelo sale de leer migraciones, semilla, reportes y pantallas.
- La regla «solo cierra la entrega la guardia que entrega» no está en lo integrado que leí (0185 permite a cualquier residente activo y lo anota).
- La NOM se leyó en una copia pública de la UNAM, no en el DOF (su sitio no respondió). No revisé reglas internas del Instituto ni abrí documentos de sus portales.
- Que el ciclo académico vaya de marzo a febrero en esta sede y que la rotación de campo aplique a ortopedia.
- Los tamaños «chico, mediano, grande» son estimaciones relativas, no un presupuesto.
- Las cuentas de la sección 1 son aritmética sobre los supuestos dichos (4 guardias, mínimo 2, periodos de 10 días hábiles); cambian si cambian las respuestas a las preguntas 1 y 10.
