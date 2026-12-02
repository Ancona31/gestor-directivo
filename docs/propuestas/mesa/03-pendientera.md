# Mesa de trabajo · 03 · La voz de la pendientera («¿ahora qué hago?»)

**2-dic-2026 · propuesta, no decisión.** Nada aquí se construye hasta que Ángel lo apruebe. No toca Quirófano (en espera) ni ningún sistema del Instituto (prohibido).

Leído para escribir esto: `docs/especificacion/pendientera-inteligente.md` (v1), `docs/decisiones/2026-12-02-pendientera-inteligente.md`, `docs/propuestas/pendientera-inteligente.md`, `docs/referencias/servicios-quirurgicos-mexico.md` (los 14 principios de §7), `docs/especificacion/origen/principio-del-servicio-quirurgico.md`, `docs/decisiones/2026-12-02-ronda-de-correcciones-piso.md`, `docs/propuestas/formatos-imprimibles.md`, `docs/estado/reportes/integracion-correcciones-piso.md`, las capturas de `docs/capturas/integracion-correcciones-piso/` y el código de `src/app/(personal)/hoy/`, `_piso/`, `censo/ingresar/` y `src/lib/dominio/censo/siguiente-paso.ts`.

Marcas: **[P n]** = principio n de la investigación (§7) · **[Ángel]** = lo dijo él · **[Aceptada]** = recomendación que aceptó · **[Diseño]/[Criterio]** = decisión de la especificación, no de Ángel · **[Inferencia]** = conclusión mía.

---

## En corto

1. **La especificación acierta en el fondo y se pasa en la superficie.** El orden (qué va primero y por qué) está bien y sigue el principio de Ángel. Pero al residente le pide aprender nueve palabras nuevas, siete botones y hasta siete clases de aviso. Eso es lo contrario de «burro con los ojos tapados».
2. **Propongo que el residente conozca tres botones: «Empezar», «Hecho» y «No ahora».** Todo lo demás (modo, tomar, soltar, saltar, relevos, tandas) lo hace la app sin decírselo.
3. **Una sola entrada:** al abrir la app, arriba de «Hoy en el piso» hay **una tarjeta «Ahora» con un botón**. Es la misma tarjeta para el prioritario del jefe, para lo que dejó a medias, para la entrega y para la sugerencia. No hay cuatro listas que elegir: hay un botón y, debajo, el piso para leer.
4. **Después de cada «Hecho», la app dice qué sigue.** En la ficha, al terminar un embudo, al imprimir una hoja, al cerrar la entrega. Hoy cada pantalla termina en sí misma.
5. **Reglas duras de atención** (una acción principal por pantalla, una interrupción por hora como máximo, cero cosas que dependan de la memoria) para aceptar o rechazar cualquier pantalla futura.
6. **Medir sin pedirle nada a nadie** si la plataforma se está usando en el momento o se llena al final «para cumplir».

Cinco de las quince propuestas (3, 4, 6, 10 y 12) tocan algo que Ángel ya decidió o aceptó. Están formuladas como pregunta en §6, junto con una sexta sobre el médico de base, y **mientras no conteste, vale lo decidido**.

---

## 1. Dónde le pedimos demasiado al residente

### 1.1 La cuenta

| Lo que la especificación pone frente al residente | Cuánto | Dónde |
|---|---|---|
| Palabras nuevas | 9: prioritario, momento, lugar, modo, tanda, toma, aplazamiento, relevo, atorado | §1 |
| Botones de la tarjeta y de la tanda | 7: Lo tomo, Hecho, Después, Saltar, No se pudo, Soltar, Ver todo; más el conmutador de modo | §3.4, §3.5 |
| Bloques de la pantalla de teléfono | 8 (encabezado con conmutador, prioritarios, urgente nuevo, Ahora, Luego, del otro modo, equipo, Ver todo) | §3.5 |
| Mesa de computadora | Franja + 3 columnas + registro de relevos + 5 tandas en fila + 4 atajos de teclado: más de 20 elementos a la vista | §3.6 |
| Clases de aviso | 7: aviso de prioritario, realerta cada hora, punto rojo, franja de urgente nuevo, «Dra. Pech te pasó 4 tomas», «¿Sigues con esto?», «Ya lo tomó…» | §2.4, §3.4, §3.7 |
| Interrupciones posibles con 3 prioritarios abiertos | Hasta 3 hojas por hora, a cada residente del servicio, de día y de noche, esté o no de guardia | §2.3, §2.4 |
| Controles de configuración para el jefe | 27 tipos × 3 controles + momentos + 3 perfiles + 3 tiempos + «Probar» | §2.5.7, §3.3 |

### 1.2 Contra los 14 principios

| Principio | Cómo queda la especificación | Veredicto |
|---|---|---|
| 1. Primero lo que acerca a quirófano o a casa | El puntaje (§3.3) lo hace bien y con las palabras de Ángel. | Bien. No se toca. |
| 2. Reloj de 48 h del adulto mayor | No aparece en la tarjeta ni en las razones. | Hueco. Lo lleva la voz de evidencia; aquí solo: si entra, entra como **razón** («lleva 40 h sin operarse»), no como aviso nuevo. |
| 3. Nada depende de la memoria | Lo aplazado vuelve, lo olvidado se suelta. Pero **«Lo tomo» y el modo sí dependen de que el residente se acuerde de declararlos**, y no hay «sigue» después de un «Hecho» fuera de la pendientera. | A medias. Propuestas 1, 3, 5 y 14. |
| 4. Todo lo que se pide se cierra | La cadena pedir → tomar existe. Resultado visto queda fuera. | Fuera de mi parte. |
| 5. Pocos avisos, cada uno pide algo concreto | Siete clases. La realerta va a todos aunque no puedan hacer nada. Cada aviso extra baja 30 % el caso que se hace a todos (Ancker 2017). | **Choca.** Propuesta 4. |
| 6. No interrumpir: ordenar | El relevo y el urgente nuevo ya se comunican con el orden; el aviso encima sobra. | Sobra. Propuesta 4. |
| 7. La prioridad la calcula el sistema | Bien. «Prioritario» solo lo marca el jefe y la pantalla le recuerda cuántos lleva. | Bien. |
| 8. Mostrar poco: lo siguiente y unas cuantas | Teléfono: bien en la intención, pero 8 bloques. Mesa: más de 20 elementos (la memoria de trabajo maneja unos 4; Cowan 2001). | **Choca la mesa.** Propuestas 3 y 6. |
| 9. Lo correcto es lo más fácil a las 4 a. m.; posponer exige decir por qué | «Después» es libre, de un toque, y está junto al botón principal. El médico cansado pospone (Persson 2019). | **Choca con una decisión aceptada (7a).** Pregunta A. |
| 10. Capturar una vez | Bien: «Hecho» es la operación de siempre. | Bien. |
| 11. La entrega se arma sola | Bien. | Bien. |
| 12. Paquete diario del adulto mayor | Etapa 3 (rutinas). | Sin cambio. |
| 13. Qué le falta y por qué espera | Los motivos de «No se pudo» lo cubren, pero lo que no depende del residente **le vuelve a salir** a los 30 min. | Propuesta 12. |
| 14. Lista corta, usada y medida; antes de agregar, qué se quita | La medición (§3.9) mide resultados, no si se usa en el momento. | Propuestas 8 y 9. |

### 1.3 Recortes concretos a la especificación

**Regla general del recorte:** se conserva todo lo que la app calcula y registra (tomas, tandas, relevos, modo, aplazamientos: son el motor). Se quita de la vista del residente lo que él tendría que **entender o decidir** para que el motor funcione.

#### Etapa 1

| # | Hoy dice | Propongo | Por qué | ¿Toca decisión? |
|---|---|---|---|---|
| R1 | §2.5.3: sección fija «Prioritarios del jefe» arriba de Hoy, con toda la cola y un «Voy yo» pequeño por renglón. | El prioritario ocupa **la tarjeta «Ahora»** (§2 de este documento). El residente ve **uno** con su botón: el que le asignaron, o el primero sin tomar. Los demás, en una línea fija: «y 2 más · los llevan Ku y Cámara ›». | [P 8] Una cosa a la vez. La línea fija cumple «queda marcado hasta que se resuelva». | Sí, ligera: decisión 9 («todos ven la cola completa»). **Pregunta C.** |
| R2 | §2.4: el aviso y la realerta van a **todo residente** con sesión, de guardia o no, cada hora, día y noche, una por prioritario. | El **primer aviso** se queda como está (a todos) [Ángel]. La **realerta** interrumpe solo a quien puede hacer algo: el asignado, quien lo tomó, los presentes de hoy y el jefe. A los demás les cambia la línea fija («lleva 2 h») sin hoja. Y **una sola hoja por persona por hora**, con todos los que sigan abiertos. | [P 5] Avisar a quien no puede actuar enseña a tocar «Enterado» sin leer; se descarta entre 49 y 96 % de los avisos (van der Sijs 2006). | Sí: decisión 8 [Ángel] y pregunta 6 aceptada. **Pregunta B.** |
| R3 | §2.4: punto rojo en el encabezado mientras hay un embudo abierto. | Se queda (no interrumpe). El aviso sale al terminar el embudo, **dentro** de la pantalla de «terminaste», no encima. | [P 6] | No. |
| R4 | §2.5.7: Configuración › Rutina del piso con momentos **y** tabla de 27 tipos con tres controles cada uno. | Etapa 1: **solo las horas de los momentos** (lo único que Ángel debe dictar). La tabla de tipos queda de fábrica y se abre bajo «Avanzado». | [P 14] 81 controles que nadie va a mover el primer mes. El embudo de configuración inicial ya será de 25 a 30 minutos (punto 35 de la ronda). | Ligera: «el jefe puede agregar o quitar tipos urgentes» (6a) sigue disponible en «Avanzado». **Pregunta F.** |
| R5 | §2.5.8: en Hoy, los grupos de pendientes se reordenan por momento, con «Cierra a las 9:00» y «Atrasado». | Hoy en el piso B **no se reordena** (Ángel acaba de elegir su acomodo). El momento vive en la tarjeta «Ahora» como razón («cierra a las 9:00»). | Evita mover una pantalla recién decidida y una quinta forma de ordenar lo mismo. | No (precisa un punto de [Diseño]). |
| R6 | La sección actual de Hoy se llama **«Prioritarios»** y contiene «Pacientes graves» (`HoyEnElPiso.tsx`, línea 516). | Renombrarla al construir Hoy B («Requiere atención»). «Prioritario» queda reservado para el del jefe. | Dos cosas distintas con la misma palabra en la misma pantalla. | No. |

#### Etapa 2

| # | Hoy dice | Propongo | Por qué | ¿Toca decisión? |
|---|---|---|---|---|
| R7 | Conmutador «Recorrido \| Escritorio» en el encabezado (§3.5, §3.7.2). | **El modo lo pone el aparato** (teléfono = camina; computadora = escritorio), como ya es el valor de fábrica. El conmutador sale del encabezado y queda dentro de «Ver todo» («Estoy en la computadora»). La palabra «modo» no aparece. | [P 3] Si hay que acordarse de cambiarlo, se va a quedar mal puesto y la sugerencia saldrá mal sin que nadie sepa por qué. | No ([Diseño]). |
| R8 | Tarjeta «Ahora» con «Lo tomo», «Después», «Ver todo». Tanda con «Hecho», «No se pudo», «Saltar». Aparte «Soltar». | **Tres botones.** «**Empezar**» (hace lo que «Lo tomo»: toma la tanda y abre el primer paciente). «**Hecho**». «**No ahora**» (secundario, abre una hoja con opciones cerradas: «Luego lo hago» · «No se pudo: …motivos…» · «Ya lo hizo alguien»). «Saltar» y «Después» son la misma opción («Luego lo hago»). «Soltar» desaparece como botón: la app suelta sola (45 min, bloqueo, entrega) y «Luego lo hago» sobre toda la tanda la suelta. «Ver todo» queda como enlace de texto. | [P 8, P 9] Siete verbos son siete decisiones. Con «No ahora» en un segundo plano, lo más fácil es cumplir. | Sí: 7a («Después» libre **con un toque**; pasaría a dos). El nombre «Lo tomo» es de la decisión 1. **Pregunta A.** |
| R9 | Bloques «Luego» (dos tandas), «Del otro modo: 6 de escritorio» y línea del equipo en la pantalla de entrada. | En la entrada: **solo la tarjeta «Ahora»** y una línea gris «Sigue: Curaciones (2)». El equipo y lo del otro lugar viven en «Ver todo». | [P 8] | No ([Diseño]). La coordinación que pidió Ángel sigue ocurriendo: es la sugerencia la que reparte. |
| R10 | Aviso suave «Dra. Pech te pasó 4 tomas» (§3.7.5). | Se quita como aviso. Es la siguiente tarjeta «Ahora», y su razón ya lo dice: «Dra. Pech las acaba de pedir». | [P 6] La prioridad se comunica con la posición. | No. |
| R11 | Franja de «urgente nuevo» arriba de la tarjeta (§3.5.3). | No es una franja aparte: es la línea «Sigue:» en rojo («Sigue: **urgente** · transfundir 302»). Mismo lugar, sin bloque nuevo. | [P 5] | Roza 5a («avisa arriba y es lo siguiente»): sigue avisando arriba y siendo lo siguiente. Lo anoto; no creo que requiera pregunta. |
| R12 | A los 35 min: «¿Sigues con esto?» (§3.4). | Se quita. A los 45 min se suelta sola, sin preguntar; si la persona sigue ahí, su próximo «Hecho» la vuelve a tomar sin que lo note. | [P 5] Es un aviso que no pide nada clínico. | No ([Criterio]). |
| R13 | Mesa de computadora de tres columnas con registro de relevos y cinco tandas en fila (§3.6). | **Una zona.** La misma tarjeta «Ahora», que en computadora se abre como tabla (la tanda completa, casillas, Enter = hecho) porque el trabajo de escritorio sí es por lote. Arriba, la línea del prioritario. A la derecha, plegado, «El equipo» (una línea por persona: «Dr. Ku · Tomar muestras 3 de 4»). «Lo que sigue»: una línea. El registro de relevos pasa al tablero del jefe. Atajos: solo Enter y flechas; N y D se quitan. | [P 8] Ángel pidió versión de computadora y que el equipo esté coordinado; las tres columnas son [Diseño]. Baja la etapa 2 de «mediana a grande» a «mediana». | No toca sus palabras. Conviene que lo vea en maqueta antes de construir. |
| R14 | Perfiles («Equilibrado», «Primero cirugías…», «Primero lo que cierra»), «Probar con el piso de ahora», tres tiempos ajustables (§3.3). | Fuera de la etapa 2. Un solo perfil de fábrica. Se agregan si la medición muestra que hacen falta. | [P 14] Antes de agregar un renglón, qué se quita. | Ligera: «cómo lo ajusta la jefatura» [Aceptada]. **Pregunta F.** |
| R15 | Cola de prioritarios en la pendientera con «Voy yo» grande en uno y pequeño en los demás, «No se pudo», dos relojes. | Igual que R1: uno a la vista con su botón; un solo reloj en la tarjeta («hace 1 h 12 min»); la antigüedad del pendiente, en el detalle. | [P 8] | Ver pregunta C. |
| R16 | «No se pudo» resta 30 puntos durante 30 min y luego vuelve a sugerirse, sea cual sea el motivo. | Si el motivo no depende del residente (sin material, falta otro servicio, espera resultado), el pendiente **se estaciona** como «Esperando: …» hasta que cambie algo (otro turno, el jefe, un resultado), y sube al jefe como causa. Los prioritarios no se estacionan [Ángel]. | [P 13] y nota final de §7: lo que no está en sus manos no debe reprochársele; si no, la lista pierde credibilidad. | No. |

**Lo que no se recorta** (para que quede claro que no se toca): sugiere y no manda; «Ver todo» siempre a un toque; nada modifica la fila del pendiente ni su antigüedad; solo el jefe marca y dirige prioritarios; el prioritario no se pospone y queda fijo; el primer aviso llega a todos; cada quien con su acceso en la computadora compartida; unos 10 s de retraso; un solo paso «tomar muestra / entregar solicitud»; sin parejas declaradas.

**Nota para el orquestador (no es propuesta):** la especificación reserva las migraciones 0290–0296 y 0300–0308, pero la integración de correcciones de Piso ya usó **0290** y **0300**. Hay que renumerar antes de repartir.

---

## 2. Una sola entrada: qué ve el residente y cuál es su botón

### 2.1 El problema

Al sumar lo ya decidido, la pantalla de entrada del residente tendría cuatro cosas que compiten por «empieza aquí»:

1. «Prioritarios del jefe» (especificación §2.5.3).
2. «Requiere atención» (Hoy en el piso B).
3. «Preparar para mañana», programados y «Listos para programar» (Hoy B).
4. El acceso a «¿Ahora qué hago?» con su tarjeta «Ahora» (especificación §3.5), en otra pantalla.

Más el botón de entrega de guardia, el botón grande de la ficha (`siguientePaso`) y las pestañas. Cuatro listas obligan al residente a priorizar él, que es justo lo que la fatiga deteriora [P 8].

### 2.2 La regla

> **En cada pantalla de Piso hay un solo botón relleno, y es «lo que sigue».**
> Una sección puede **informar** o puede **mandar**. Solo una manda.

- **Manda:** la tarjeta «Ahora». Una por pantalla, arriba, con un botón.
- **Informan:** todo lo demás de Hoy en el piso B («El piso ahora», «Requiere atención», «Preparar para mañana», programados, «Listos para programar», pendientes por tipo). Se quedan donde Ángel los puso y siempre visibles. Sus renglones llevan a la ficha con una flecha; **no llevan botones rellenos ni casillas sueltas**.

Así las cuatro listas dejan de competir: una es el botón, las otras son el tablero que se mira.

### 2.3 Qué muestra la tarjeta «Ahora»: una escalera fija

La tarjeta siempre muestra **el primer escalón que aplique**. Es una función pura, hermana de `siguientePaso` (que decide el botón de **un paciente**); esta decide el botón de **una persona**. Propongo `src/lib/dominio/pendientera/siguiente-del-piso.ts`, con sus pruebas.

| Escalón | Cuándo | Qué dice la tarjeta | Botón |
|---|---|---|---|
| 1 | Hay un prioritario del jefe asignado a mí, o el primero de la cola no lo tiene nadie | «El jefe marcó esto como prioritario · 308 Ku Canché · Interconsulta a Hematología · hace 54 min» | **Voy yo** (y, ya tomado, **Hecho**; secundario «No se pudo») |
| 2 | Dejé algo a medias (una tanda empezada, un ingreso en borrador) | «Ibas en: Tomar muestras · 2 de 4» | **Continuar** |
| 3 | Soy de la guardia que entrega y falta una hora o menos para el corte | «Entrega de guardia · cierra a las 9:00 · 6 pendientes quedan» | **Entregar guardia** |
| 4 | Hay algo que sugerir | «Tomar muestras · 4 pacientes · camas 301 a 305 · es lo único que le falta a la 312 para estar lista» | **Empezar** |
| 5 | Nada | «Piso al corriente · lo siguiente cierra a las 13:00» | (sin botón) |

Notas:

- **El prioritario que ya lleva otra persona no ocupa mi tarjeta.** Queda como línea fija roja encima («Prioritario del jefe · 308 · lo tiene Dr. Ku · 54 min ›»). Sigue fijo y a la vista de todos [Ángel]; no me quita mi botón.
- **Dentro de la ventana de entrega (5:00 al corte) pero a más de una hora:** la tarjeta sigue sugiriendo trabajo (escalón 4) y debajo hay un enlace de texto «Entregar guardia ›». El botón de entrega del encabezado que ya existe se conserva; no se le quita nada a la regla de quién cierra.
- **«Requiere atención» alimenta el escalón 4, no compite con él.** Un paciente grave o uno en urgencias sin cama ya suma puntos en §3.3; si tiene algo por hacer, llegará a la tarjeta. En su sección solo se ve y se abre.
- **La tarjeta «Ahora» de la especificación (§3.5) es esta misma tarjeta.** «¿Ahora qué hago?» deja de ser una pantalla a la que hay que ir: es la primera cosa de Hoy en el piso. Al tocar «Empezar» se abre a pantalla completa, un paciente a la vez (ruta `/hoy/ahora`, como ya está previsto). **No se agrega pestaña.**
- **Reanudar:** si al abrir la app hay una tanda mía en curso, se abre directo en el paciente donde iba (escalón 2 sin toque). Propuesta 14.

### 2.4 Su botón, por persona

| Quién | Al abrir la app ve | Su botón |
|---|---|---|
| **Residente e interno** | Hoy en el piso, con la tarjeta «Ahora» arriba | El de la escalera: Voy yo / Continuar / Entregar guardia / Empezar |
| **Médico de base** | Hoy en el piso; la tarjeta dice «Tus pacientes: 2 necesitan algo» (el `siguientePaso` de los suyos) | **Ver mis pacientes** (abre el primero) |
| **Jefe** | Su tablero (como hoy). En Hoy en el piso ve la tarjeta en lectura | En la ficha: **Marcar como prioritario** |

El médico de base no toma tandas (la especificación lo deja en lectura); su embudo es por paciente, que ya existe. [Inferencia: qué hace exactamente el médico de base en la app lo corrige Ángel.]

### 2.5 «Hecho → sigue» en toda la app

Hoy cada pantalla termina en sí misma: se palomea un pendiente en la ficha y la ficha se queda igual; el ingreso termina en un aterrizaje con cuatro salidas (`Aterrizaje.tsx`: completar protocolo, ingresar otro, ver en el censo, deshacer). El residente tiene que decidir adónde ir después. Propongo un solo patrón:

> **Barra «Sigue».** Después de cualquier «Hecho», abajo aparece una barra que no tapa nada: «✓ Hecho · Deshacer» a la izquierda y **un botón** a la derecha con lo que sigue. No se va sola en menos de 10 s y no es un diálogo.

| Dónde | Qué pasa hoy | Qué pasaría |
|---|---|---|
| **Ficha, al palomear un pendiente** | La casilla se marca. Nada más. | Barra: «Sigue: Electrocardiograma ›» (el siguiente del mismo paciente, que ya calcula `siguientePaso`). Si el paciente quedó al corriente: «308 al corriente · **Siguiente paciente** ›» (escalón 4). |
| **Dentro de una tanda** | (por construir) | «Hecho» pasa solo al siguiente paciente. Al último: «Terminaste: 4 muestras» y **un** botón con la tarjeta siguiente. |
| **Fin del ingreso** | Cuatro salidas del mismo peso. | **Un** botón relleno: «Completar protocolo» si le falta; si no, «Listo». «Ingresar otro», «Ver en el censo» y «Deshacer» como texto. |
| **Fin de un egreso o salida** | Vuelve al censo. | Pantalla «Egresado · cama 307 libre» con **un** botón: lo que sigue de la escalera. (La cama liberada es justo lo que el principio de Ángel premia: vale decirlo.) |
| **Fin de «Programar»** | Vuelve a la ficha. | «Listo para programar · espera la fecha del jefe» y el botón de lo que sigue. |
| **Cierre de la entrega** | Termina. | «Guardia entregada a la Guardia C · 9:02». Sin botón. **Es el único final verdadero del embudo del día** y debe verse como tal. |
| **Aviso de prioritario pendiente al salir de un embudo** | Hoja encima. | Va dentro de la pantalla de «terminaste», como lo que sigue. |

La barra «Sigue» no depende de la pendientera completa: con `siguientePaso` (ya existe) cubre la ficha y los embudos **desde hoy**.

### 2.6 El pendiente que termina en una hoja

Los siete formatos se van a construir como hojas en papel. `formatos-imprimibles.md` §4 y §5 ya proponen «Hecho → hoja de captura → Imprimir solicitud / Solo anotar». Para que la hoja sea **el final del embudo y no un desvío**:

1. **Un paciente:** «Hecho» abre la hoja con lo habitual ya marcado → botón relleno **«Imprimir solicitud»**; «Solo anotar, sin imprimir» como texto. Dos toques en el caso común.
2. **El pendiente se cierra al tocar «Imprimir» o «Solo anotar».** La app no pregunta después «¿sí salió la hoja?». Si no salió, «Reimprimir» está en la barra «Sigue» y en el historial.
3. **Una tanda en computadora** (pedir laboratorios de 6): cada renglón se confirma con Enter («así está bien»; lo habitual ya viene marcado) y la impresión es **una sola al final**: «Imprimir las 6» → un PDF. Nunca seis diálogos de impresión.
4. **Lo que sigue lo dice la barra:** «6 solicitudes impresas · Sigue: llevarlas al laboratorio antes de las 9:00». Hoy eso es el recordatorio dentro de «Tomar muestra» [Aceptada, pregunta 1a]; cuando «Entregar solicitud» sea paso propio (etapa 3), la barra apunta a él. No se adelanta nada.
5. **A quien camina le llega solo:** su siguiente tarjeta es «Tomar muestras (6) · Dra. Pech las acaba de pedir». Sin aviso (R10).
6. **Nada sale de Argus más que a la impresora.** Ningún envío. [CLAUDE.md]

---

## 3. Presupuesto de atención: reglas duras para cualquier pantalla

La investigación dice con honestidad que **no hay un número probado** de cuántos avisos tolera alguien cansado [P 5]. Los topes de abajo son prudencia derivada de la evidencia [Inferencia], no cifras de un estudio. Sirven porque son **contables**: una pantalla cumple o no cumple.

### 3.1 Las reglas

| # | Regla | Cómo se comprueba | De dónde sale |
|---|---|---|---|
| A1 | **Una acción principal por pantalla.** Un solo botón relleno. Hasta dos secundarias a la vista; lo demás, bajo «más» o como texto. | Prueba automática: contar botones de variante principal visibles a 390 px y a 1280 px. Tope: 1. | [P 8, P 9] El cansado toma la opción de menor esfuerzo (Persson 2019; Hsiang 2019): que sea la correcta. |
| A2 | **Solo interrumpen cuatro cosas:** el aviso de prioritario del jefe, su realerta, la confirmación de algo que no se puede deshacer y el bloqueo de sesión. Todo lo demás se comunica con el orden. | Catálogo único de avisos en el código (un archivo). Agregar uno exige aprobación de Ángel **y decir cuál se quita**. | [P 5, P 6, P 14] Cada interrupción suma 12 % de errores (Westbrook 2010). |
| A3 | **Tope de interrupciones no pedidas: una por persona por hora.** Si se juntan varias, van en una hoja. | Medición 7 de §4. Meta: mediana de 0; ninguna guardia con más de 2 por hora. | Cada aviso adicional baja 30 % el caso que se le hace a todos (Ancker 2017). |
| A4 | **Nunca se interrumpe a media captura.** Con un embudo o una hoja abiertos, el aviso espera. | Prueba E2E: marcar prioritario con un ingreso abierto; no aparece hoja. | Segundos de interrupción bastan para perder el hilo (Altmann 2014). Ya está en §2.4 de la especificación; se vuelve regla general. |
| A5 | **Una sola franja de aviso fija por pantalla** (hoy: la del prioritario). El rojo se reserva para: prioritario del jefe, paciente grave, alergia y anticoagulante. | Revisión de capturas: contar franjas y usos de rojo. | [P 5] Si todo es rojo, nada lo es (77 % de «alta prioridad» en Cheng 2020). |
| A6 | **En una pantalla de entrada, cuatro renglones como máximo antes de «ver más».** Las listas completas existen (censo, «Ver todo») pero se piden; no reciben. | Revisión de capturas a 390 px. | La memoria de trabajo maneja unos 4 elementos (Cowan 2001), y menos con sueño (Philibert 2005). |
| A7 | **Nada depende de la memoria.** (a) Todo lo que se deja a medias se reanuda solo. (b) Después de cada «Hecho» hay un «Sigue». (c) Lo aplazado vuelve solo. (d) Toda hora límite está escrita en el renglón («cierra a las 9:00»). (e) Nada importante vive solo en un mensaje que desaparece. (f) El residente no configura nada. | Lista de verificación por pantalla, seis casillas. | [P 3] 95.7 % de los errores son omisiones (Hayward 2005). |
| A8 | **Vocabulario cerrado del residente.** Botones: Empezar, Continuar, Hecho, No ahora, Voy yo, Siguiente, Imprimir, Enterado. No aparecen en su pantalla: tanda, modo, toma, relevo, aplazamiento, ronda, puntaje. | Prueba automática de textos (lista de palabras vetadas en las pantallas de Piso). | [P 8] Cada palabra nueva es algo que retener. |
| A9 | **Dos toques de abrir la app a estar haciendo algo.** Un toque para cerrar lo que ya se cierra con un toque. Lo reversible **no pide confirmación**: se deshace. | Prueba E2E que cuenta toques. | Regla 0.7 de la especificación; [P 9]. |
| A10 | **Cero texto obligatorio** para cerrar o aplazar. Opciones cerradas; solo «otro» abre el teclado. | Revisión de formularios. | [P 9]. |
| A11 | **Un embudo, una pregunta por pantalla,** con la respuesta habitual ya marcada cuando es seguro, y siempre termina en una pantalla con una sola salida. | Revisión; medición 4 de §4 (dónde se abandona). | [P 9, P 14]. |
| A12 | **El toque responde al instante** (el cambio se ve antes de que conteste el servidor; si falla, se dice y se reintenta). | Ya es práctica en `tareas-optimistas`; se vuelve criterio. | La poca tolerancia a la frustración que describe Ángel. |
| A13 | **Nada en la cola del residente que no pueda mover.** Lo que espera a otro se ve como causa. | R16; medición 3. | Nota final de §7 de la investigación. |
| A14 | **Sin sonido ni vibración.** | — | Ya decidido en §2.4. |

### 3.2 Cómo queda cada aviso de la especificación

| Aviso | Hoy | Con el presupuesto |
|---|---|---|
| Prioritario del jefe, primera vez | Hoja a todos | **Se queda** [Ángel] |
| Realerta cada hora | Hoja a todos, una por prioritario | Hoja a quien puede actuar, una por hora; línea fija a los demás (pregunta B) |
| Punto rojo durante un embudo | Punto | Se queda |
| Urgente nuevo | Franja | Línea «Sigue:» (R11) |
| «Te pasó 4 tomas» | Aviso suave | Se quita; es la siguiente tarjeta (R10) |
| «¿Sigues con esto?» | Pregunta a los 35 min | Se quita (R12) |
| «Ya lo tomó Dr. Ku» | Mensaje al tocar | Se queda: es respuesta a un toque propio, no interrupción |
| «Sin conexión · datos de hace 2 min» | Leyenda | Se queda |

De siete clases de aviso quedan **dos que interrumpen** (aviso y realerta) y **una franja fija**.

---

## 4. Medir si la plataforma está fallando, sin capturar nada extra

**Principio:** el residente no llena nada para que midamos. Todo sale de lo que ya hace (crear, cerrar, entregar, imprimir) y de un registro pasivo de uso.

**Lo que hace falta y hoy no existe:** los borradores de los embudos viven en el navegador (`borrador-ingreso.ts`, sessionStorage), así que **hoy no se puede saber en qué paso se abandona un embudo**. Propongo una tabla chica de eventos de uso (nombre tentativo `uso_eventos`): `unidad_id`, `servicio_id`, `persona_id`, `superficie` (embudo o pantalla), `paso`, `evento` (`abrio` · `avanzo` · `regreso` · `termino` · `salio`), `ocurrio_en`. **Sin datos clínicos ni texto libre.** Con las reglas de varias unidades de CLAUDE.md (RLS forzado por servicio, solo inserciones por función, prueba con dos unidades). Fallar al registrar nunca rompe la pantalla.

### 4.1 Qué medir

| # | Señal | De dónde sale | Qué significa si sale mal |
|---|---|---|---|
| 1 | **Cobertura por guardia:** de las personas que el rol pone hoy, cuántas hicieron al menos una acción en la app. | Rol de guardias + autor de cada cierre o toma. | Menos de 7 de cada 10 durante dos semanas: no la están adoptando. |
| 2 | **Captura al final:** qué parte de los cierres de una guardia ocurre en la última hora antes del corte, y cuántas veces alguien cierra 5 o más pendientes en menos de 2 minutos fuera de una tanda. | Hora de cierre de cada pendiente (ya existe). | Se está llenando «para cumplir» y no en el momento. Es la falla que describe Catchpole: se palomea sin hacer. **La señal más importante de todas.** |
| 3 | **Tiempo de cierre** por tipo (mediana de nacimiento a cierre) y cuántos pasan del umbral de 72 h; aparte, los estacionados por causa ajena. | Ya previsto en §3.9 de la especificación. | No baja con el tiempo: la herramienta no está moviendo el piso. |
| 4 | **Embudos abandonados y en qué paso.** Abiertos contra terminados, paso de salida, veces que se regresa, segundos por paso. | `uso_eventos`. | Un paso con mucho abandono es un paso mal hecho. Es la lista de trabajo de diseño. |
| 5 | **Entrega:** guardias con entrega cerrada dentro de la ventana; pendientes abiertos al corte; heredados dos guardias seguidas; **olvidados** = pendientes que estuvieron abiertos toda una guardia sin que nadie los tocara (ni cierre, ni toma, ni «No ahora»). | Entregas y pendientes (ya existe); tomas y aplazamientos (etapas 1 y 2). | Los olvidados son las omisiones que la herramienta existe para evitar. |
| 6 | **¿Siguen la guía?** De los cierres, cuántos vinieron de la tarjeta «Ahora» y cuántos de la lista o la ficha; sugerencias empezadas contra «No ahora»; segundos de abrir la app a la primera acción. | `pendientera_sugerencias` (ya previsto) + `uso_eventos`. | Si casi todos van a «Ver todo» antes de actuar, la sugerencia no convence: se corrigen los pesos. |
| 7 | **Avisos:** cuántos recibió cada persona por guardia; mediana de segundos hasta «Enterado»; cuántos se cerraron en menos de 2 s. | `prioridad_avisos_vistos` (ya previsto) + hora en que se mostró. | «Enterado» en menos de 2 s es descartar sin leer: fatiga de avisos. Más de 2 por hora rompe A3. |
| 8 | **Papel en paralelo:** impresiones del censo por guardia. | Bitácora de lecturas (`app.registrar_lectura`, ya existe). | Suben las impresiones y bajan las acciones: están trabajando en la hoja. |
| 9 | **Tropiezos:** veces que se toca «Deshacer», errores mostrados, minutos sin conexión. | `uso_eventos` y registros de error. | Frustración directa. |
| 10 | **Uso por persona y por guardia.** | Todo lo anterior, agrupado. | Ver la advertencia de abajo. |

### 4.2 Cómo se muestra

Una tarjeta en el tablero del jefe, **«¿Se está usando?»**, semanal, con **cuatro números** (su propio presupuesto de atención): cobertura, captura al final, olvidados y embudo con más abandono. El resto, a un toque.

**Advertencia.** La evidencia es clara en que lo impuesto y vigilado no se adopta (Urbach 2014; Catchpole y Russ 2015), y en que **medir y devolver el resultado al equipo** sí cambia la conducta (Neuburger 2015). Recomiendo que los números de equipo se muestren también a los residentes («esta semana: 31 de 37 pendientes cerrados antes del corte») y que el detalle por persona sea solo del jefe, como ya aceptó para el tablero (8a). [Inferencia: cómo usar los datos por persona lo decide Ángel.]

**Línea base ya.** Las señales 2, 3, 5 (sin «olvidados») y 8 se pueden calcular **hoy** con lo que hay. Conviene empezar a guardarlas antes de construir la etapa 1 para tener el «antes».

---

## 5. Propuestas, en orden de importancia

Tamaño: chico (días, un escritor) · mediano (una entrega con base de datos y pantallas) · grande (varias piezas en paralelo).

### Las cinco primeras

| # | Problema (fuente) | Cambio en una frase | Tamaño | Riesgo | ¿Modifica una decisión? |
|---|---|---|---|---|---|
| **1** | Cuatro listas compiten por «empieza aquí» en la entrada (§2.1); una lista larga obliga a priorizar al cansado [P 8]. | **Entrada única:** una tarjeta «Ahora» con un botón, arriba de Hoy en el piso, decidida por una escalera fija (prioritario → lo que dejé → entrega → sugerencia → al corriente); el resto de Hoy B informa y no manda. | Mediano | Que la tarjeta empuje hacia abajo el acomodo que Ángel eligió para Hoy B: hay que verla en la maqueta que se está rehaciendo. | No. Ocupa el lugar que §2.5.3 ya daba a «Prioritarios del jefe». |
| **2** | Cada pantalla termina en sí misma; el residente decide adónde ir después de cada cosa [P 3, P 9]. El aterrizaje del ingreso tiene cuatro salidas iguales. | **Barra «Sigue»:** después de cada «Hecho» (ficha, fin de embudo, impresión, entrega) la app ofrece un solo botón con lo siguiente. | Mediano | Que estorbe a quien quería quedarse en la ficha: por eso es barra y no diálogo. | No. Usa `siguientePaso`, que ya existe. |
| **3** | Siete botones y nueve palabras nuevas (§1.1); posponer cuesta lo mismo que cumplir [P 9]. | **Tres botones para el residente:** «Empezar», «Hecho» y «No ahora»; el modo lo pone el aparato; se esconden Saltar, Soltar, Luego, equipo y conmutador. | Chico (recorta la especificación antes de construir) | Que «No ahora» en dos toques se sienta más lento que «Después». | **Sí: 7a y el nombre «Lo tomo». Pregunta A.** |
| **4** | Siete clases de aviso; la realerta interrumpe cada hora a quien no puede hacer nada [P 5, P 6]. | **Dos avisos que interrumpen y una franja:** la realerta va en hoja solo a quien puede actuar y una vez por hora; se quitan «¿Sigues con esto?», el aviso de relevo y la franja de urgente como bloques aparte. | Chico | Que un prioritario pierda presión si menos gente recibe la hoja; lo compensa la línea fija y el jefe, que sí la recibe. | **Sí: decisión 8 [Ángel]. Pregunta B.** |
| **5** | Sin regla contable, cada pantalla nueva agrega «solo un botón más» [P 14]. | **Presupuesto de atención (§3) como criterio de aceptación** de toda pantalla, con dos pruebas automáticas (un botón principal; palabras vetadas) y un catálogo único de avisos. | Chico | Que se vuelva trámite; por eso son pocas reglas y contables. | No. |

### Las siguientes

| # | Problema (fuente) | Cambio en una frase | Tamaño | Riesgo | ¿Modifica una decisión? |
|---|---|---|---|---|---|
| 6 | Tal como está por etapas, la etapa 1 no guía al residente: solo le da prioritarios y avisos. El embudo que pidió Ángel llegaría hasta la etapa 2. | **«Ahora» sencillo desde la etapa 1:** la tarjeta con escalera, y en el escalón 4 una regla fija sin puntaje (lo de quien se opera mañana → lo del momento que corre → lo más antiguo), sin tomas ni tandas. | Mediano | Dos órdenes sucesivos (regla fija y luego puntaje) pueden confundir si difieren mucho; se prueba con la misma fixtura. | **Sí: el reparto por etapas [Aceptada 3]. Pregunta D.** |
| 7 | No se puede saber si la app se usa en el momento o se llena al final; hoy no queda rastro de embudos abandonados (§4). Nadie mide si se usa [P 14]. | **Medición pasiva de adhesión** (`uso_eventos` + tarjeta «¿Se está usando?»), empezando ya por la línea base con lo que existe. | Chico a mediano | Que se viva como vigilancia; se devuelve al equipo en números de grupo. | No. Amplía §3.9. |
| 8 | La mesa de computadora tiene más de 20 elementos a la vista [P 8] y sube la etapa 2 a «grande». | **Mesa de una zona:** la misma tarjeta «Ahora» abierta como tabla, más una línea del equipo plegada. | Recorta (de grande a mediano) | Que quien está en la computadora quiera ver más del equipo; está a un toque. | No toca palabras de Ángel (§3.6 es [Diseño]); que lo vea en maqueta. |
| 9 | Con los formatos en papel, imprimir puede volverse un desvío de varios diálogos [P 9, P 10]. | **La hoja es el último paso del embudo:** lo habitual ya marcado, «Imprimir» como botón principal, una sola impresión por tanda, y la barra dice adónde llevarla. | Mediano (va con la construcción de los formatos) | Depende de cómo se llene cada formato, que falta detallar. | No. Concreta `formatos-imprimibles.md` §4 y §5. |
| 10 | Tres prioritarios abiertos son tres franjas con botones para cada residente [P 8]. | **Un prioritario a la vista con su botón;** los demás en una línea fija con quién los lleva, y la cola completa a un toque. | Chico | Que alguien no vea uno que podría tomar; la tarjeta le muestra siempre el primero sin dueño. | **Sí, ligera: decisión 9. Pregunta C.** |
| 11 | Lo que no depende del residente le vuelve a salir cada 30 min y termina «atorado» a su nombre (nota final de §7 de la investigación). | **Causa ajena estaciona:** «No se pudo» por material, otro servicio o resultado saca el pendiente de su cola y lo sube al jefe como causa. | Chico | Estacionar de más; el pendiente sigue en «Ver todo» y en la entrega. | No (los prioritarios no se estacionan). |
| 12 | 81 controles de configuración, tres perfiles y «Probar» antes de tener un solo dato [P 14]. | **Configuración mínima:** en la etapa 1 solo las horas de los momentos; lo demás, de fábrica y bajo «Avanzado» hasta que la medición lo pida. | Recorta | Que Ángel quiera mover un tipo el primer día; «Avanzado» lo permite. | **Ligera: «cómo lo ajusta la jefatura». Pregunta F.** |
| 13 | Quien cierra la app a media tanda o a medio ingreso tiene que acordarse de dónde iba [P 3]. | **Reanudar donde iba:** al abrir, si hay algo mío a medias, la app abre ahí. | Chico | Abrir en algo que ya no quiere; «Salir» lo deja en Hoy. | No. |
| 14 | «Prioritarios» nombra hoy a los pacientes graves en Hoy (`HoyEnElPiso.tsx`) y mañana a los del jefe; el rojo se usa para ambos. | **«Prioritario» y la franja roja se reservan para el jefe;** la sección de graves toma el nombre de Hoy B. | Chico | Ninguno relevante. | No. |
| 15 | El médico de base y el jefe no tienen «su botón» definido en Piso; la pendientera los deja «en lectura». | **Un botón por persona** (§2.4): el médico de base entra a «mis pacientes que necesitan algo». | Chico | Suponer mal qué hace el médico de base en la app. | No decide nada; **pregunta E.** |

---

## 6. Preguntas para Ángel (solo donde una simplificación toca algo que ya decidió)

Mientras no conteste, vale lo decidido.

**A. Posponer.** Usted aceptó «Después» libre con un toque. La investigación encontró que el médico cansado pospone, y recomienda que cumplir sea lo más fácil y que posponer cueste un poco más.
- a) Dejarlo como está: «Después» de un toque junto al botón principal.
- b) **(recomendada)** Un solo botón secundario «No ahora» que abre tres opciones: «Luego lo hago», «No se pudo» con motivo, «Ya lo hizo alguien». Posponer pasa a dos toques y se quitan «Saltar» y «Soltar».
- c) Que posponer siempre pida motivo.
- Y aparte: ¿el botón principal dice «Lo tomo» o «Empezar»? Hace lo mismo.

**B. La realerta de cada hora.** Usted dijo que si en una hora no se ha hecho, se vuelve a soltar la alerta. Hoy está escrita para que le salga una hoja a todos los residentes, estén o no de guardia, cada hora, por cada prioritario.
- a) Dejarlo así.
- b) **(recomendada)** El primer aviso, a todos, como usted dijo. La realerta en hoja solo a quien puede hacer algo (el asignado, quien lo tomó, los que están hoy y usted); a los demás les cambia la línea fija a «lleva 2 h». Y si hay varios abiertos, una sola hoja por hora con todos.
- c) Realerta en hoja a todos, pero una sola por hora con todos los abiertos.

**C. Varios prioritarios.** Hoy cada residente vería toda la cola con un botón en cada renglón.
- a) Dejarlo así.
- b) **(recomendada)** Ve uno con su botón (el suyo, o el primero que nadie ha tomado) y una línea fija «y 2 más · los llevan Ku y Cámara» que abre la cola completa.

**D. ¿Guiar desde la etapa 1?** Tal como se aceptó, la etapa 1 trae prioritarios y momentos, y la tarjeta «Ahora» llega en la etapa 2.
- a) Dejarlo así.
- b) **(recomendada)** Que la etapa 1 ya traiga la tarjeta con una regla sencilla y fija, y que la etapa 2 solo le cambie el motor por el puntaje.

**E. El médico de base.** ¿Qué debe hacer en la app al abrirla: ver a sus pacientes y lo que les falta, o también cerrar pendientes como un residente?

**F. Configuración.** ¿Le basta con dictar las horas de los momentos al principio y dejar lo demás de fábrica hasta ver cómo se usa, o quiere poder mover cada tipo desde el primer día?

---

## 7. Qué cambia en los criterios de aceptación de la especificación (si se aprueban)

- §2.6: «a **cada** residente con Piso abierto le aparece el aviso» se mantiene para el primer aviso; para la realerta depende de la pregunta B.
- §2.6: «la franja está en ficha, Hoy, censo y entrega» pasa a «la tarjeta o la línea fija del prioritario está en…»; sigue sin poder ocultarse.
- §3.10: se agregan A1 (un botón principal), A3 (interrupciones por hora) y A8 (palabras vetadas) como pruebas.
- §3.10: «la mesa de computadora se opera completa con teclado» se mantiene, con Enter y flechas.
- §3.10: se agrega «después de cada "Hecho" hay un "Sigue"» y «abrir la app con una tanda en curso lleva a ella».
- §3.11: `siguiente-del-piso.test.ts`, una prueba por escalón y una de precedencia.
