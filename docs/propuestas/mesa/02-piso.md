# Mesa de trabajo · 02 · Piso tal como está construido

Auditoría de fricción del producto real, 2 de diciembre de 2026. Voz: quien usa Piso toque por toque. Son **propuestas**; qué se construye lo decide el Dr. Ángel. Nada aquí toca Quirófano ni sistemas del Instituto. Solo datos ficticios (demo de `supabase/demo/`).

## Resumen

- **Lo que ya es un embudo de verdad:** cerrar un pendiente (1 toque y «Deshacer»), «Regresó» (1 toque), «Preparar para mañana» (1 toque por tarea), el botón azul de la ficha que dice qué sigue, y una pregunta por pantalla en todos los embudos. Eso no se toca.
- **Lo que hoy cansa:** ingresar (19 toques y 19 pantallas), la entrega (24 toques para 13 pacientes, 9 de ellos en pantallas que no entregan a nadie), y los embudos cortos que terminan con dos pantallas de trámite («Revisa y confirma» y «Listo»).
- **Lo que hoy pierde gente:** en computadora a 1280 px el censo Oficial no enseña ni el estado ni los pendientes sin desplazar a la derecha; «Sale de la unidad» y «Egresar» viven al fondo de la ficha dentro de «Más»; en teléfono filtrar es una hoja de cálculo.
- **Un defecto que importa:** «Preguntar alergias» se cierra con un toque sin anotar la respuesta; la ficha sigue diciendo «Alergias sin preguntar» y el pendiente ya no existe.

## Cómo se midió

- App compilada de `origin/foundation` (`7c764a3`), Supabase local propio con la demo sembrada (42 internados), Chromium con Playwright: teléfono 390 × 844 (perfil iPhone 15) como residente R1 de la Guardia A y computadora 1280 × 860 como médico de base.
- **Toque** = cada pulsación del camino más común, contada por el guion. Teclear se anota aparte. **Pantalla** = cada vista distinta que hay que mirar. **Tocables** = controles visibles y no tapados en la ventana.
- Tiempos con la base en la misma máquina (sin la latencia real a Supabase): son un piso, no lo que se verá en el hospital. «Lento» = procesador 4 veces más lento y red de 1.6 Mb/s.

### Qué se recorrió de verdad y qué no

| Recorrido en la app | Solo leído en código o documentos |
|---|---|
| Hoy en el piso (390 y 1280) y sus listas; censo (buscar, pestañas, filtros, imprimir hasta «Generando…»); ficha; cerrar y deshacer pendientes; agregar pendiente rápido y escrito; ingreso por urgencias a mano, completo, sin cama; paso de cama con camas libres; salir de la unidad completo; regresar; egreso de un «listo para alta» completo y de un «en evolución» hasta la tercera pregunta; preparar para mañana; actualizar hoy; completar protocolo (dos pasos); entrega de guardia de 13 pacientes hasta la revisión final; mensajes de error del NSS. | Cierre real de la entrega (la hora real ya había pasado el corte; se recorrió adelantando el reloj del navegador y el botón final se leyó en `EntregaGuardia.tsx`); lector de cartilla y fotos (piden cámara); PIN y desbloqueo; vías posquirúrgico, otro servicio y consulta externa; programar cirugía; cambiar de cama; pantallas del jefe; modo oscuro; Safari (solo Chromium); contenido del PDF impreso. Ingreso con cama: recorrido hasta elegir cama; el resto es el mismo camino. |

## Lo que ya quedó decidido (no se duplica aquí)

- **Hoy en el piso, opción B «Lo urgente primero»**, con «Listos para programar», programados a la vista, tipos en 0 ocultos y el escritorio rehecho (`2026-12-02-ronda-de-correcciones-piso.md`). Lo construido hoy es todavía la versión anterior: encabezado en texto corrido y «Preparar para mañana» al fondo. Las propuestas de abajo sobre Hoy son **añadidos** a B, no otra maqueta.
- **Pendientera inteligente, opción B «¿Ahora qué hago?»** (tarjeta «Ahora», «Lo tomo», «Después», «No se pudo») y **prioritarios del jefe** (`2026-12-02-pendientera-inteligente.md`). Aún no construidas. Las listas por tipo de Hoy quedan como el «ver todo».
- **Formatos imprimibles** y solicitudes de estudios: en espera de plantillas.
- **Orden de la entrega de guardia** (ingresos, posoperados, altas, prealtas, detenidos) lo dictó Ángel el 29-nov; cualquier cambio de orden se le pregunta.

## Tabla de flujos (teléfono 390 px, residente; desde Hoy en el piso salvo nota)

| # | Flujo | Toques | Pantallas | Decisiones | Qué compite en pantalla | Problemas observados |
|---|---|---|---|---|---|---|
| 1 | Llegar a Hoy | 0 (enlace → Hoy en 0.8 s; 2.9 s lento) | 1, de 2,483 px de alto (casi 3 ventanas) | Ninguna; hay que leer | Primera ventana: 15 tocables, ~200 palabras, 7 avisos de color. Toda la pantalla: 38 tocables, 284 palabras | Encabezado con 9 datos en texto corrido; «Entrega de hoy: No se entregó» en naranja para todos todo el día; «Preparar para mañana» a dos ventanas de distancia (B ya lo corrige) |
| 2 | Encontrar un paciente | 3 + teclear (Censo, buscador, fila) | 2 | 1 (qué escribir) | Censo: 11–13 tocables por ventana; 51 en total; 5,064 px de alto para 42 pacientes | Hoy no tiene buscador. Al buscar, título, pestañas, filtros, aviso azul y tres tarjetas de cifras se quedan arriba: el primer resultado empieza a media pantalla, justo donde sale el teclado |
| 3 | Ver qué le falta | 0 más (la ficha abre en 0.2 s) | 1 | 0 | Ficha: 10–12 tocables y ~125 palabras por ventana | Bien resuelto: botón azul «Completar protocolo · faltan 6» y lista. En prealta y alta la lista de protocolo **completo** (6 renglones grises) ocupa la primera ventana |
| 4 | Cerrar un pendiente | 1 desde la ficha; 2 desde Hoy (tipo, ✓) | 0 nuevas | 0 | Lista «Rayos X»: 28 renglones, 85 tocables (3 por renglón) | Excelente: un toque y aviso con «Deshacer» y «Foto». Fallas: las preguntas se cierran sin respuesta (defecto D1); el aviso tapa «‹ Censo»; en la lista por tipo el mismo paciente sale dos veces y el nombre se corta («Martha Elena Rosado …») |
| 5 | Agregar un pendiente | 2 en la ficha (Agregar, uno rápido); escrito: 2 + teclear. Desde Hoy: 5 | 1 hoja | 1 | Hoja: 10 tocables (campo, 6 rápidos, Agregar, Cancelar, ✕) | Bien en la ficha. Desde Hoy no hay camino corto. El botón «Agregar pendiente» gris pesa casi lo mismo que el azul de «qué sigue» |
| 6a | Ingresar, urgencias, a mano, **sin cama** | **19** + 4 campos tecleados | **19** (vía, 16 preguntas, revisión, aterrizaje) | 16 | 3–11 tocables y 50–120 palabras por pregunta | «Pregunta 1 de 13» que crece a 14, 15 y 16; «Faltan 9» tres pantallas seguidas; el atajo «Ir al resumen» es un enlace pequeño; el aterrizaje deja «Ir al censo» bajo el pliegue |
| 6b | Ingresar **con cama** | 18 + 4 campos (la cama libre es 1 toque; sin cama son 2) | 18 | 16 | Paso de cama: 4 caminos (escribirla, libre, apartada, sin cama) | Igual que 6a |
| 7 | Salió de la unidad | **8** + teclear la unidad, desde la ficha | 6 (4 preguntas, revisión, hecho) | 4 | 3–7 tocables | «Sale de la unidad» está dentro de «Más», al fondo de la ficha (dos desplazamientos). La unidad se teclea siempre. Revisión y «Listo» son dos toques de trámite |
| 8 | Regresó | 2 (aviso «fuera de la unidad», «Regresó»); 1 en la ficha | 0 nuevas | 0 | — | Excelente: aviso con «Deshacer», «Otra hora» y «Volvió a otra cama» |
| 9a | Egresar a un «listo para alta» | 4 desde la ficha (Egresar, medio, Egresar · Alta, Listo) | 3 | 1 | 6 tocables | La mitad de los toques son confirmar y «Listo». Sobra texto: «Sale del censo y cuenta como egreso. Se puede regresar hasta el corte de las 07:00; después, solo el jefe.» |
| 9b | Egresar a uno «en evolución» con pendientes | 7 o más (Más, Egresar, tipo, medio, pendientes, confirmar, Listo) | 6 | 3 | 5–7 tocables | «Egresar» escondido en «Más»; el contador pasa de «1 de 2» a «2 de 3» |
| 10 | Preparar para mañana | 1 por tarea (4 por paciente) | 0 nuevas | 0 | — | Funciona de un toque y el contador ya no parpadea. Solo queda lejos (B lo sube) |
| 11 | Entrega de guardia (13 pacientes) | **24** (Entrega, 22 «Siguiente», Entregar guardia) | 23 | 0: solo leer y avanzar | Tarjeta: 3 tocables, 90–120 palabras | 7 portadas de sección que no entregan a nadie, 2 de ellas vacías («Posoperados · 0»); barra de avance que salta atrás y adelante; si pasa la hora de corte a media entrega, se entera hasta el final (D7) |
| 12 | Censo: Oficial, Mi vista, filtrar, imprimir | Oficial 1; Mi vista 2; filtrar por médico: 2 en computadora (barra «Médico»), **6** en teléfono; imprimir 1 + espera | 1 | 1–2 | Computadora: 76 tocables y 732 palabras por ventana; 8 de 42 pacientes visibles | A 1280 px Estado y Pendientes quedan fuera de pantalla; tres maneras de filtrar a la vez (pestañas rápidas, barra, encabezados); en teléfono «Filtros» abre una lista de 14 columnas |
| 13 | Actualizar hoy (extra) | 3 desde la ficha (Actualizar hoy, Sigue igual, Listo) | 2 | 1 | 7 tocables | La pantalla «Actualizado» no trae «Deshacer»; son 3–4 toques por cada paciente sin actualizar |

Tiempos percibidos (rápido / lento): Hoy → Censo 0.9 s / 1.6 s; regresar de un embudo a la ficha 0.9 s / 1.4 s; «Deshacer» 0.9 s / 1.5 s; cerrar un pendiente 0.2 s / 0.7 s; abrir una lista de Hoy 0.1 s / 0.3 s.

## Defectos encontrados

| # | Gravedad | Qué pasa | Cómo se reproduce | Evidencia |
|---|---|---|---|---|
| D1 | **Alta** | «Preguntar alergias» se resuelve con un toque sin pedir la respuesta. El pendiente desaparece y la ficha sigue diciendo «Alergias sin preguntar». Por código pasa igual con «Preguntar crónicas» y «Preguntar anticoagulante» (`Ficha.tsx`, `filaAbierta`: todo lo que no tiene embudo llama a `piso.resolver`). | Ficha de un ingreso con alergias en «Después» → tocar «Preguntar alergias». | `390-14`, `390-15` |
| D2 | Media | La clave CIE-10 sale en minúscula dentro de frases: entrega («Ingresó por urgencias a las 07:09 con **s52.5** - Fractura…») y egreso («Sugerido por su diagnóstico: **s32.0** - …»). | Entrega → cualquier tarjeta de ingreso. Egreso de un paciente de columna → «¿Cómo se va?». | `390-31` |
| D3 | Baja | Título repetido: «Preguntas pendientes del ingreso **pendientes**». | Hoy → «Preguntas pendientes del ingreso». | `390-04` |
| D4 | Media | El contador de los embudos crece mientras se avanza: ingreso «1 de 13» → «5 de 14» → «6 de 15» → «9 de 16», con «Faltan 9» tres pantallas seguidas; egreso «1 de 2» → «2 de 3». Quien va cansado siente que no avanza. | Ingresar por urgencias y mirar el contador en diagnóstico, complemento, lado y cama. | `390-23`, `390-24` |
| D5 | Baja | En la ficha del teléfono, al desplazar, el nombre compacto queda debajo de la píldora «‹ Censo» («Jonathan» pierde la J). | Ficha de un nombre largo → desplazar hasta «Más». | `390-10` |
| D6 | Baja | A 1280 px, con un filtro puesto, las pestañas rápidas se recortan: «+7 dí…», «Sin a…», «Egre…». | Censo → «Médico» → elegir uno. | `1280-03` |
| D7 | Media (reproducido adelantando el reloj del navegador) | Si la entrega se empieza dentro de la ventana y la hora de corte pasa antes de cerrar, la revisión final dice «No se entregó: se podía cerrar hasta las 09:00» después de 22 toques. No hay aviso al entrar ni cuenta regresiva. | Reloj del aparato 06:30 con el servidor ya pasado el corte → recorrer la entrega. Falta confirmarlo con una entrega real que cruce las 09:00. | `390-33` |
| D8 | Baja | Ayuda duplicada en el NSS: «10 dígitos. Si trae el verificador, 11.» y debajo «10 dígitos; 11 si incluye el verificador.» | Ingresar → Escribir a mano → NSS. | — |
| D9 | Baja | «Completar protocolo» pregunta la fecha de los laboratorios dos veces: «Sí, ¿de cuándo son? Hoy» y en la pantalla siguiente otra vez «Fecha de la toma: Hoy · Ayer · Antier · Otra fecha». | Ficha → Completar protocolo → Hoy. | `390-29` |
| D10 | Baja | El aterrizaje del ingreso dice «Se **crearán** 6 pendientes» cuando ya existen, y «Ir al censo» queda bajo el pliegue a 390 px. | Terminar un ingreso. | `390-27` |
| D11 | Por confirmar | En «Mi vista», el filtro de la barra «Médico» no seguía puesto al volver a entrar; los de encabezado sí se guardan (decisión 19). Puede ser que no alcanzó a guardarse antes de cerrar. | Mi vista → Médico → cerrar y volver. | — |
| D12 | Baja | Las listas de Hoy cuentan renglones como pacientes: «28 pacientes · toca un nombre para abrir su ficha» sobre 28 estudios pendientes de menos pacientes (al cierre: 30 pendientes de 20 pacientes). | Hoy → «Rayos X». | `390-03` |
| D13 | Por confirmar | Tarjeta de entrega con «Tiene: Rx.» y enseguida «Le falta: … radiografía de la lesión». Puede ser dato de la demo. | Entrega → primer ingreso. | `390-31` |

Observaciones que no son defecto: el ingreso acepta un nombre de una sola palabra («Rosa»); «Hb posquirúrgica 0» sigue en la lista de Hoy (ocultar los ceros ya está decidido, falta construirlo).

## Propuestas, por prioridad

Tamaño: chico (horas a un día), mediano (días), grande (más de una semana).

### Las cinco primeras

**1. Ingreso en dos tiempos: «Ingresar ya» al tener cama.**
- Flujo: ingresar (6a, 6b).
- Problema: 19 toques y 19 pantallas para que el paciente exista. El atajo «Ir al resumen» ya está desde la pregunta 8, pero es un enlace azul pequeño junto al contador (`390-25`).
- Cambio: al contestar la cama, el botón grande es «Ingresar ya»; antecedentes, protocolo, laboratorios, estudios y valoraciones pasan a «Seguir con el protocolo» (el mismo embudo que hoy abre «Completar protocolo»), con sus pendientes creados solos como ya ocurre con «Después».
- Toques: 19 → 11 con cama (12 sin cama) para que aparezca en el censo; el resto se contesta cuando haya un respiro. No se quita ninguna pregunta.
- Tamaño: mediano. Riesgo: más ingresos a medias; se compensa porque cada «Después» ya nace como pendiente y el botón azul de la ficha lo sigue pidiendo. Ángel aprobó la maqueta del ingreso: se le enseña antes.

**2. Embudos cortos sin «Revisa y confirma» ni «Listo»: guardar al último toque y deshacer.**
- Flujo: salir de la unidad, egreso de un «listo para alta», actualizar hoy.
- Problema: entre un tercio y la mitad de los toques son trámite (`390-18`, `390-19`, `390-21`, `390-22`). Cerrar un pendiente ya demuestra el patrón correcto: un toque y «Deshacer».
- Cambio: la última respuesta guarda, regresa a la ficha y deja el aviso con «Deshacer»; la revisión se conserva solo en ingreso y entrega.
- Toques: egreso 4 → 2; salir de la unidad 8 → 6; actualizar 3 → 2.
- Tamaño: chico a mediano. Riesgo: un egreso por error; ya se puede deshacer hasta las 07:00 y el aviso lo diría («Egresado · Deshacer»).

**3. Entrega: una tarjeta por paciente y nada más.**
- Flujo: entrega de guardia (11).
- Problema: 24 toques para 13 pacientes; 7 son portadas de sección y 2 de ellas dicen «Nada que entregar en esta sección» (`390-32`). La barra de avance retrocede al entrar a cada sección.
- Cambio: la sección pasa a rótulo sobre la tarjeta («Ingresos de la guardia · 1 de 6»), las vacías se listan solo en la revisión, y el avance es uno solo («5 de 13»). Al entrar, una línea: «Se cierra a las 09:00 · quedan 40 min»; lo empezado antes del corte se puede cerrar (arregla D7).
- Toques: 24 → 16 con 13 pacientes (pacientes + 3). Mismo orden que dictó Ángel.
- Tamaño: chico. Riesgo: bajo; se pierde el texto que explica cada sección, que se lee una vez y no más.

**4. Lo que es pregunta se contesta al cerrarlo (arregla D1).**
- Flujo: cerrar un pendiente (4).
- Problema: «Preguntar alergias» se palomea sin dato; es justo la lista que «se palomea sin hacer» de la investigación (§6.3). VPO y VPA también se cierran sin resultado.
- Cambio: tocar «Preguntar alergias / crónicas / anticoagulante» abre la misma hoja de opciones del ingreso («Sin alergias conocidas», Penicilina, Sulfas…) y guarda la respuesta; para VPO y VPA el aviso ofrece «Apto · Condicionada · No apto» igual que hoy ofrece «Foto».
- Toques: 1 → 2 en las preguntas (el segundo es la respuesta); VPO y VPA siguen en 1 con el resultado opcional.
- Tamaño: mediano. Riesgo: bajo; las piezas ya existen en el ingreso.

**5. Censo que enseña «qué le falta» sin desplazar.**
- Flujo: censo en computadora (12) y encontrar paciente (2).
- Problema: a 1280 px el Oficial muestra Cama, casilla, NSS, Agregado, Nombre, Edad, Ingreso, Días y medio Diagnóstico; Estado y Pendientes no se ven (`1280-02`). Con la ficha abierta quedan cuatro columnas. Caben 8 de 42 pacientes.
- Cambio: orden de fábrica Cama · Nombre · Diagnóstico · Estado · Pendientes · Médico, con NSS, Agregado, Edad e Ingreso después (siguen ahí para copiar); y un filtro de un toque «Mis pacientes» para el médico de base.
- Toques: ver pendientes en computadora, de desplazar a 0; «mis pacientes» 2 → 1 en computadora y 6 → 1 en teléfono.
- Tamaño: chico. Riesgo: el Oficial lo define el jefe (decisión 19): esto es el valor de fábrica y una recomendación para él, no un cambio a su vista ya guardada.

### Las demás

| # | Flujo | Problema observado | Cambio | Toques | Tamaño | Riesgo |
|---|---|---|---|---|---|---|
| 6 | Encontrar paciente | Hoy no tiene buscador; buscar son 3 toques y al teclear los resultados quedan bajo el teclado (`390-07`) | Campo «Cama o apellido» fijo arriba de Hoy (se suma a la maqueta B); al enfocar cualquier buscador se esconden tarjetas de cifras y aviso | 3 → 1 + teclear | Chico | Un elemento más en Hoy: va en lugar del texto corrido, no además |
| 7 | Salir de la unidad, egresar | Las dos acciones más usadas de la ficha están al fondo, dentro de «Más», junto con datos y registro de cambios (`390-10`) | «Más» abre una hoja desde abajo con las 7 acciones en botones grandes; datos y registro quedan en la ficha | Mismos toques, 2 desplazamientos menos | Chico | Bajo |
| 8 | Salir de la unidad | La unidad se teclea siempre («Escribe la unidad tal como la dicen», `390-17`) y la hora se pregunta aunque casi siempre es «Ahora» | Chips con las unidades ya usadas por el servicio; la hora queda en «Ahora» y se cambia desde el aviso («Otra hora», como en «Regresó») | 8 → 5 junto con la 2, sin teclado | Mediano | Unidades mal escritas se repetirían: mostrar solo las usadas más de una vez |
| 9 | Actualizar hoy | 3–4 toques por paciente sin actualizar; la pantalla final no trae «Deshacer» (`390-30`) | En la lista «Sin actualizar hoy», botón «Sigue igual» por renglón con aviso y «Deshacer»; «Actualizar» queda para lo demás | 4 → 1 por paciente | Chico | Que se palomee sin ver al paciente: es la regla «posponer cuesta, cumplir no» (principio 9), pero conviene que Ángel la apruebe |
| 10 | Cerrar pendientes desde Hoy | En la lista por tipo el paciente se repite por cada estudio y el nombre se corta (`390-03`); cada estudio es un renglón: 30 renglones para 20 pacientes al cierre del recorrido | Un renglón por paciente con sus estudios como palomitas; nombre en dos líneas | Igual; 30 → 20 renglones | Chico | Bajo. Es el «ver todo» de la pendientera ya decidida |
| 11 | Ver qué le falta | En prealta, alta y alta demorada la primera ventana son 6 renglones de protocolo ya hecho (`390-11`) | Protocolo completo plegado en una línea («Protocolo completo ✓»); arriba queda lo que falta para irse | 0 | Chico | Bajo |
| 12 | Todos los embudos | Contador que crece (D4) y doble aviso «Pregunta 8 de 15 · Faltan 7» | Solo la barra y «Faltan 3» cuando falten 3 o menos; sin «de N» | 0 | Chico | Bajo |
| 13 | Palabras | «Encadenado» (`390-13`), «Sin act.», «Pend.», «bitácora desde las 07:00», «Sobreocupación +28 %» junto a «94 %»; dos relojes iguales (espera de cama y horas de fractura de cadera) junto al nombre | «Sigue de: pedir laboratorios», «Sin actualizar», «Con pendientes»; el reloj de cadera con su palabra («Cadera · 44 h de 48») | 0 | Chico | Bajo |
| 14 | Hoy (añadido a B) | «Entrega de hoy: No se entregó · le tocaba a la Guardia A» sale en naranja a todos todo el día; es un aviso que no pide nada (principio 5) | Verlo solo el jefe y la guardia que debía entregar; para los demás, nada | 0 | Chico | Que el jefe quiera que todos lo vean: se le pregunta |
| 15 | Entrega | 3 de los 4 graves de la demo no aparecen en la entrega porque no caen en ninguna sección | Graves al principio, antes de los ingresos, junto con los prioritarios del jefe que ya están decididos ahí | +1 tarjeta por grave | Chico | Cambia el orden que dictó Ángel el 29-nov: **se le pregunta antes** |
| 16 | Aterrizaje del ingreso | Tres salidas, la más natural bajo el pliegue; «Se crearán» (`390-27`) | Un botón principal «Listo» (vuelve a donde estaba) y dos enlaces: «Seguir con el protocolo» e «Ingresar otro» | 1 | Chico | Bajo |
| 17 | Aviso de «Resuelto» | Sale arriba y tapa «‹ Censo» y el nombre (`390-12`); el texto se corta («Electrocard…») | Aviso abajo, sobre la barra de pestañas, al alcance del pulgar, con el nombre completo en dos líneas | 0 | Chico | Bajo |
| 18 | Censo en teléfono | «Filtros» en Mi vista abre 14 columnas (`390-08`); son 6 toques para un filtro | En teléfono, chips rápidos («Mis pacientes», «Con pendientes», «+7 días», «Sin cama»); el filtro por columna queda para computadora | 6 → 1 | Mediano | Menos poder en teléfono; quien lo necesite lo tiene en computadora |
| 19 | Respuesta al toque y movimiento | El cierre de un pendiente es correcto pero discreto: casilla gris y texto atenuado; el botón azul cambia de «faltan 5» a «faltan 4» sin que se note | Casilla que se llena con resorte y palomita dibujada, la cifra del botón azul que baja con un giro, y al llegar a cero el botón pasa a verde «Listo para programar»; vibración corta donde el aparato la permita; todo apagado con «reducir movimiento» (skill `apple-design`) | 0 | Chico a mediano | Que estorbe: cada animación menor de 0.3 s y nunca bloquea el siguiente toque |
| 20 | Esperas | Cambiar de Hoy a Censo y regresar de un embudo tarda 0.9 s (1.4–1.6 s en un teléfono lento) | Precargar la ruta del censo al llegar a Hoy y pintar al instante lo último visto mientras llega lo nuevo, sin caché de datos en servidor (regla del proyecto) | 0 | Mediano | Mostrar un dato viejo un instante: marcarlo mientras refresca |

## Capturas

En `docs/capturas/mesa-piso/` (38 archivos; `390-…` teléfono, `1280-…` computadora). Las citadas arriba llevan su número: por ejemplo `390-14` es `390-14-alergias-resuelto-sin-respuesta.png` y `1280-02` es `1280-02-censo-oficial-pendientes-fuera-de-vista.png`.
