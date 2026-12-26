# Recién ingresado, ingresos nuevos y la guardia que se reinicia con la entrega

Ángel lo pidió el 4 de diciembre de 2026. Este documento guarda lo que pidió y lo que se construyó
con ello (rama `u5-recien-ingresado-y-guardia`, migraciones 0580–0582). Sus palabras llegaron por el
orquestador; lo que va entre comillas son sus frases tal como llegaron. Las etiquetas indican de
dónde sale cada punto:

- **[Ángel]**: lo dijo él.
- **[Aceptada]**: lo propuso el orquestador al encargarlo y no contradice a Ángel (o Ángel lo
  aceptó).
- **[Claude]**: una decisión del escritor para que lo anterior funcione.
- **[No se habló]**: queda abierto.

## El hueco

[Ángel] La guardia va de 07:00 a 07:00 (zona de la unidad). El sistema contaba los ingresos mientras
ocurrían y reiniciaba a las 07:00, justo cuando quien recibe llega a ver cuántos nuevos llegaron:
«lo que primero llega a ver uno: ¿cuántos nuevos llegaron?, ¿cuántos tenemos de alta?, ¿cuántos no
se han ido?». «La guardia los entrega como ingresos nuevos y los presenta… ahí es cuando se van
marcando los pendientes.» El censo del día 5 muestra las cirugías realizadas el día 4; con los
ingresos debe pasar lo mismo.

## A. «Recién ingresado»

- [Ángel] El paciente lleva la marca «Recién ingresado» desde que la guardia lo ingresa.
- [Ángel] Dura lo que resta de ese día de guardia **más** todo el día de guardia siguiente: «si un
  paciente ingresa el día 4 a las 5 de la tarde, su recién ingresado va a durar lo que resta del
  día 4, el día 5, y cuando sea el día 6 [07:00] ya no va a ser recién ingresado».
- [Aceptada] Uno que ingresa a las 03:00 del día 5 pertenece a la guardia del 4: misma regla, hasta
  las 07:00 del 6.
- [Ángel, aceptado por él] **Convive** con su estado real: es una marca derivada (del instante de
  ingreso y el corte de guardia), no un estado nuevo. A las 07:00 solo desaparece la marca.
- [Ángel] Se ve en el censo (chip), la ficha, la tarjeta del pase y el censo impreso (sobrio).
- [Aceptada] Reingresos e «ingreso de otro servicio» (t6) también cuentan: la marca sale de la hora
  de ingreso de la estancia, sea cual sea su vía.
- [Claude] Reconciliación con lo que había: existía el **estado guardado** `recien_ingresado` (lo
  pone la base al ingresar, 0137) que el censo mostraba como «Recién ingresado» las primeras 12 h y
  después como «Completar protocolo» (0420, `recien_ingresado_horas`). Para no tener dos «Recién
  ingresado» con reglas distintas:
  - el estado guardado se muestra siempre como **«Completar protocolo»** (`estadoVisible`), que es lo
    que es: un paciente al que le falta su protocolo;
  - «Recién ingresado» es solo la **marca** nueva (`esRecienIngresado`, gemela de
    `app.recien_ingresado_hasta`), que puede acompañar a cualquier estado;
  - la regla de 12 h deja de usarse; la configuración se queda (no se borra nada). Ver preguntas
    abiertas.
- [Claude] Una sola regla en TS (`src/lib/dominio/corte-guardia.ts`) y su gemela en SQL que recibe
  el servicio (`app.dia_de_guardia_de`, `app.inicio_de_guardia`, `app.recien_ingresado_hasta`,
  0580), con la zona de la unidad.

## B. «Ingresos nuevos» a la vista

- [Ángel] En Resumen de piso (`/hoy`) y en el tablero de jefatura, arriba y sin desplegar nada:
  **Ingresos nuevos**, los que entrega la guardia anterior (los que entraron en el día de guardia
  previo), con cuántos tienen pendientes y cuántos esperan cama.
- [Aceptada] Un toque abre la lista: cama, paciente, diagnóstico, hora, vía, lo que ya trae y lo que
  le falta.
- [Ángel] Junto a ello, también a la vista: cuántos están de alta y cuántos de alta no se han ido.
- [Aceptada] Sin duplicar: «de alta» son los listos para alta más las altas demoradas, y «no se han
  ido» las demoradas; salen de los mismos datos de «Salidas».
- [Ángel] «Cómo va la guardia» conserva sus «ingresos que van» de la guardia en curso: «eso se puede
  quedar ahí».
- [Claude] En el tablero del jefe la tarjeta no abre listas: lleva a Resumen de piso, donde están.
- [Aceptada] La barra de contadores y el censo impreso siguen el patrón de las cirugías (el día 5 se
  reportan las del día 4). Lo que se encontró: «Cirugías ayer» ya contaba el día de guardia anterior;
  «Ingresos» contaba los del día en curso. [Claude] Ahora «Ingresos» cuenta el día de guardia
  anterior, igual que las cirugías. En pantalla se llama «Ingresos ayer»; en el membrete impreso
  sigue «Ingresos», junto a «Cirugías», como ya estaba.

## C. «Cómo va la guardia» se reinicia con la entrega, no a las 07:00

- [Ángel] «el widget de cómo va la guardia no se reinicie hasta que se complete la entrega de
  guardia. Si los residentes no completan su entrega, el cuadrito seguirá mostrando la guardia
  pasada y tiene que aparecer una nota roja que diga “No se ha entregado guardia, entregar guardia
  para actualizar”. Evidentemente los nuevos ingresos, los nuevos pendientes ya van contando en el
  contador de la nueva guardia.»
- [Aceptada] La nota dice «No se ha entregado la guardia A · entregar guardia para actualizar» (con
  la letra de la guardia que la debe; 5 dic) y la ven **todos** (antes el «no se entregó» solo lo
  veían el jefe y la guardia a la que le tocaba).
  Por debajo, la guardia nueva ya acumula desde las 07:00; la nota lo dice («La de hoy ya lleva…»).
- [Aceptada] Al entregarse, el cuadro pasa a la guardia nueva con lo acumulado desde las 07:00 (no en
  cero).
- [Aceptada] La guardia sin entregar también se ve en el tablero del jefe.
- [Aceptada] **El jefe la cierra con un toque** («Dar por entregada»): queda registrado que la cerró
  él (`entregas_guardia.cierre = 'jefe'`, auditado), distinto de una entrega normal. La regla
  `entregas_guardia_cierra_la_guardia` sigue igual para los residentes; solo se suma el caso del
  jefe.
- [Aceptada] **Prioritario del jefe con un toque** desde el aviso: «Entregar la guardia · la pidió el
  jefe», con el texto editable antes de mandar, a todos los residentes; se quita solo cuando la
  guardia se entrega o el jefe la da por entregada.
  - [Claude] Cómo se ancla: los prioritarios del jefe son por paciente. Este no tiene paciente: va
    en su propia tabla (`entregas_pedidas`, 0582), anclada al relevo (una por relevo), y se lee por
    el mismo camino que los prioritarios (`app.prioritarios_en` → `entrega_pedida`, su versión y
    la franja roja de arriba). Se ve en la franja como un renglón con «Entregar».
- [Ángel] **Cadena**: si la guardia A no entregó y llega el momento en que le toca entregar a la B,
  la de A se cierra sola, queda anotada como «no entregada» en el historial y la B entrega a la C
  con normalidad: «la guardia B no tiene la culpa de que la A no haya entregado». Nunca se acumulan
  dos guardias atrasadas en el cuadro.
  - [Descartado] (5 dic) Subir la hora de corte de fábrica a 19:00 para que «se cierra sola» ocurra a
    las 19:00. Ángel lo corrigió (abajo): la hora de corte vuelve a las 09:00 con sus opciones de
    siempre y solo dice qué es «a tiempo».
- [Ángel] (5 dic, la regla que manda) «si los residentes de una guardia no entregan, permanezca en
  rojo en todas las aplicaciones de todos los usuarios: la guardia no ha entregado. Para que todo el
  día se esté viendo que la guardia no entregó. Para que lo vea el jefe. Pero eso no quiere decir
  que los pendientes de la guardia B no estén en background: ellos siguen avanzando. Cuando por fin
  los de la guardia A se dignen a entregar, entonces aparece la pantalla de la guardia B.»
  - [Aceptada] **Entrega tardía.** La hora de corte (de fábrica 09:00; 08, 09, 10, 12 o todo el
    relevo) solo marca hasta cuándo es «a tiempo». Pasada, la guardia A todavía entrega, hasta las
    07:00 del día siguiente; queda como «entregada tarde» (`entregas_guardia.tarde`) y cuenta en
    «Entregas no hechas», marcada como tardía (0592).
  - [Aceptada] **La guardia que se debe manda todo el tramo**, también de 19:00 a 07:00: la entrega
    de los residentes, «Dar por entregada» y «Pedir que la entreguen» apuntan a la A
    (`app.relevo_que_se_debe`, `app.relevo_para`). Desde las 05:00 del día siguiente la B ya puede
    entregar su propio relevo: la A no la bloquea («la guardia B no tiene la culpa»).
  - [Aceptada] **La nota roja para todos los roles**: «No se ha entregado la guardia A · entregar
    guardia para actualizar», en «Cómo va la guardia» (plegado y abierto) y en el tablero del jefe.
    El cuadro sigue congelado en la A y por debajo la B acumula; al entregar la A aparece la B.
  - [Aceptada] **A las 07:00 del día siguiente** la A queda «no entregada» (cuenta en el historial) y
    el cuadro pasa a la B. Nunca hay dos guardias atrasadas.
  - [Ángel] (26 dic: «Sí, está bien») **Quien debía recibir la tardía ve las dos.** Si la guardia A
    entrega tarde, de 05:00 a 07:00, la B ve la de A y la suya; cada una dice de qué guardia es. Toca
    «Recibido» en la de A sin que le estorbe para entregar la propia: el botón principal sigue siendo
    «Entregar guardia», con los mismos toques. Solo la acusa quien ya podía (1403).
    - [Claude] A las 07:00, si no se acusó, ya no se puede: es lo que la base ya hacía. Queda «Sin
      acuse» en Entregas anteriores.
    - [Claude] Igual al revés: si a la C le entregan a tiempo mientras la A todavía debe la suya, la C
      puede tocar «Recibido» desde ese momento.
    - [Claude] Si la A entregó tarde pero antes de las 19:00, la B la puede recibir también de 19:00 a
      07:00; antes desaparecía a las 19:00 aunque la base la aceptara.
- [Aceptada] **Servicio sin residentes o sin guardias configuradas**: no se reclama la entrega a
  nadie ni hay nota roja; sale una nota gris («Guardia sin entregar · la cierra el jefe») y el jefe
  la cierra con el mismo toque, que queda registrado.
- [Ángel] Quién entrega no cambia: solo la guardia a la que le toca (lo preguntó y se dejó así).

## Preguntas abiertas

- [No se habló] El 3 de diciembre se pidió que «Recién ingresado» pasara a «Completar protocolo»
  tras 12 h. Con la marca nueva, el estado guardado se muestra siempre como «Completar protocolo» y
  la marca dura hasta las 07:00 del día de guardia siguiente. ¿Está bien retirar la regla de 12 h?
- [No se habló] En un servicio sin residentes, el cuadro se queda en la guardia pasada (nota gris)
  hasta que el jefe la cierra o hasta las 07:00 siguientes. ¿Está bien?
- [No se habló] Si el jefe da por entregada una guardia pasada la hora de corte, queda como cerrada
  por el jefe (cuenta como no hecha por eso), no además como «tardía». ¿Está bien?
