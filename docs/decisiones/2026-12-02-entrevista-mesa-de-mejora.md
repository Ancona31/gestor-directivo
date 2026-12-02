# Entrevista del 2 de diciembre (tarde): mesa de mejora, Hoy en el piso, correcciones y formatos

Respuestas de Ángel en entrevista. «Recomendada» = aceptó la recomendación. Fuentes: `docs/propuestas/mesa/00-sintesis.md`, `docs/maquetas/hoy-en-el-piso.html` (v2), `docs/propuestas/formatos-imprimibles.md`, reportes de la ronda de correcciones.

## Hoy en el piso (opción B)
1. Escritorio: **acomodo 1, franja y tres columnas**.
2. Pantalla chica (1024): arriba queda **Listos para programar**; Preparar para mañana baja.
3. Teléfono: Listos para programar debajo de Requiere atención; Programados al final junto a Preparar para mañana.
4. **Tarjeta «Ahora» arriba de Hoy, desde la primera etapa** (un solo botón; escalera: prioritario del jefe → lo que dejé a medias → entrega → sugerencia → al corriente). Requiere atención baja un lugar.
5. Añadidos: renglón **caderas esperando cirugía con horas y nombres** dentro de Requiere atención; **«No se entregó» solo al jefe y a esa guardia**; **buscador de paciente**.

## Embudos
6. Ingreso: **se conservan las 19 preguntas** en un solo tiempo (NO «Ingresar ya»); solo se hace **más visible «Ir al resumen»**.
7. Embudos cortos (salida de la unidad, egreso de listo para alta, actualizar hoy): **sin «Revisa y confirma» ni «Listo»; el último toque guarda y deja «Deshacer»**.
8. **«Sigue igual» de un toque** en la lista de sin actualizar, con «Deshacer» y medición de uso.
9. Contador de los embudos: **solo la barra de avance** (sin «Pregunta N de M»).

## Entrega de guardia
10. **Graves primero, «qué vigilar» opcional y «Recibido»** de la guardia que entra. La cierra la guardia que entrega. Portadas vacías fuera.
11. Dentro del horario la ven todos en lectura; solo cierra la guardia que entrega.
12. **Bloquear también en la base** el cierre fuera del horario (antes de las 05:00).

## Prioritarios del jefe y pendientera
13. Realerta: **primer aviso a todos; la realerta que interrumpe, cada hora, solo a quien puede actuar** (asignado o guardia activa); los demás lo ven fijo en la franja.
14. Varios prioritarios: **uno a la vista y «y N más»** que despliega la cola.
15. Posponer: **tres botones (Empezar, Hecho, No ahora)**; «No ahora» ofrece «Más tarde» o «No se pudo» con motivo. Sustituye el «Después» de un toque.
16. Revisión diaria del adulto mayor con fractura: **sí, más adelante**, como primera rutina diaria (etapa 3), medida.

## Médico de base (palabras de Ángel)
17. Al abrir ve **sus pacientes**. Puede **agregar pendientes a los suyos y asignarlos a residentes** para que los realicen. Esos pendientes **no son prioritarios**: entran como uno más, solo con la leyenda de que los solicitó ese médico de base. «Los médicos de base rara vez completarán pendientes.»

## Censo
18. Orden de fábrica que enseña qué falta (Cama · Nombre · Diagnóstico · Estado · Pendientes); **«Mis pacientes» de un toque**; filtros rápidos visibles en teléfono.
19. Mi vista: puede mostrar columnas que el jefe apagó; en la Oficial solo el jefe oculta columnas. **Cambian dos cosas:** la columna **colapsada NO sale en el impreso**; y en la computadora compartida **Mi vista se guarda por persona**, igual que en el teléfono.

## Correcciones de ingreso
20. Laboratorios viejos: se capturan, pero vencidos no cuentan (vigencia de 30 días configurable). Queda como está.
21. **TAC o RM de la lesión también cierran «Radiografía de la lesión».**

## Formatos imprimibles
22. Se construyen los siete (ya decidido en la mañana). Rayos X y laboratorio: solo la mitad pedida; las dos si se piden a la vez.
23. Laboratorio: **lista corta de fábrica, editable por la jefatura**.
24. **Jefe o suplente ya impreso** (solo firma); **tantos como hoy** (dos en 4-30-200 con acuse «Recibió», tres en hemoderivados).
25. Consentimiento: **se corrigen ortografía y la cita a la NOM-004**; un texto de riesgos y beneficios del servicio, ajustable antes de imprimir.
26. Rayos X: se conservan **las doce regiones** del original.
27. Delegación y ciudad de la unidad, una vez en Configuración; dirección y hematocrito, renglón a pluma; vale de material con **clave, descripción y cantidad**.

## Sigue pendiente de Ángel
Horarios reales del hospital (laboratorio, ventanilla, rayos X, pase de visita) para los «momentos del día» de la pendientera.

## Tablero del servicio (2 de diciembre, noche)

Ángel rechazó la maqueta v1 (era una copia de Hoy en el piso) y fijó el criterio: **el tablero de jefatura es la visión global del servicio**, no un tablero de piso. De piso solo lleva números generales (ocupación y carga, camas propias, carga por médico tratante). Pendientes, listos para programar y demás van en piso. Faltan tres módulos (Quirófano, Administrativo, Indicadores) y el tablero debe darles lugar. Maqueta v2: `docs/maquetas/tablero-del-servicio.html`.

28. **Acomodo 1, cuatro bloques** (Piso, Quirófano, Administrativo, Indicadores), cada uno con pocas cifras y una puerta a su módulo; franja «Solo tú lo resuelves» arriba.
29. Los bloques que aún no existen quedan **a la vista, punteados, «En construcción», sin cifras** (tablero y menú). Sustituye la decisión del 30-nov de ocultarlos.
30. **«Hoy en el piso» pasa a llamarse «Resumen de piso»** (menú y título, para todo el personal).
31. Al salir del tablero, **«Les falta algo» (programación condicionada) y «Pendientes más antiguos» se mudan a Resumen de piso**, visibles para todos: la primera bajo «Listos para programar», la segunda junto a los pendientes por tipo.

## Censo: burbuja de las alertas (2 de diciembre)
32. Los íconos de alerta del censo muestran una **burbuja con el diseño de Argus** (no la del navegador) a **medio segundo** de dejar el cursor. **Clic o toque en el ícono abre esa burbuja** (fija hasta tocar fuera), no el cambio de estado; el cambio de estado se abre desde el chip. Texto limpio: título «Le falta» y lista. Lo de aplicar la misma burbuja a los demás íconos es criterio del orquestador.

## Censo impreso (2 de diciembre)
33. Ángel está conforme con el impreso; pide más diseño (color en cabecera, logos a color, jerarquía) **sin cambiar dimensiones ni reducir pacientes por hoja**. La cebra fue solo un ejemplo. Propuesta: `docs/propuestas/censo-impreso-diseno.md`.

## Vista previa y configuración de impresión del censo (2 de diciembre, noche)

Idea de Ángel al ver la maqueta `docs/maquetas/censo-impreso-diseno.html`: llevar esa pantalla a la aplicación. **Sustituye la decisión 18 de la ronda de correcciones** («sin pantalla de configuración de impresión»).

34. **«Imprimir» siempre abre un modal con la vista previa** del PDF real, ya con lo que el usuario tiene en pantalla y su último estilo; sin cambios, un toque más imprime (dos en total).
35. En el modal se elige: **estilo** (las tres variantes de la maqueta: banda, barra, tinta), **color o escala de grises**, **columnas** («Como en pantalla» de entrada, más los preajustes «Menos», «De fábrica» y «Más»; el preajuste solo cambia ese papel, no la vista), **si aplican o no los filtros**, y **tamaño** con tres preajustes: **Compacto** (el actual), **Normal** y **Grande**; el modal dice cuántas hojas salen.
36. **El jefe fija en Configuración el estilo, color y tamaño de fábrica del servicio**; cada usuario puede cambiarlos para su papel y la app recuerda su elección. La pestaña Oficial siempre puede imprimirse «como la jefatura» con un toque.
37. Criterios del orquestador (a confirmar al ver la pantalla): la vista previa es el PDF real del servidor, no una imitación; el modal muestra siempre cuántos pacientes salen («30 de 30» / «8 de 30 · filtrado»); sin deslizadores ni valores libres.
38. Censo impreso, encabezados que chocan en la vista cargada («Más»): **Género → «M/F»**; **Sangre → «Gpo/Rh»** (o «Rh» si no cabe); **fecha de ingreso → ícono de calendario** si el texto choca. Cualquier otro encabezado que no quepa se abrevia igual; ninguno debe encimarse. La simbología del pie está bien como quedó.
39. Tabla de **cirugías realizadas**: siempre se escribe **la cirugía que se realizó**, aunque sea la misma que la planeada; nunca la abreviatura «la planeada» («uno no tiene en la mente la programación del día previo»).
