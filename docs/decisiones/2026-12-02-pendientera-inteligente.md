# Pendientera inteligente — decisiones de Ángel (2 dic 2026)

Análisis previo: `docs/propuestas/pendientera-inteligente.md`. Especificación de construcción: `docs/especificacion/pendientera-inteligente.md`. Página resumen: `docs/maquetas/pendientera-inteligente.html`.

Origen de cada punto: **[Ángel]** lo dijo él con sus palabras · **[Aceptada]** recomendación de la propuesta que él aceptó · **[Criterio]** criterio por omisión del analista, anotado y sin contestar expresamente (se confirma al ver la maqueta).

## Qué se construye

1. **[Ángel]** Para qué: los residentes trabajan «sin orden de pensamiento». Una parte de la app que cualquier residente en piso activa en su celular y le sugiere con qué pendiente empezar y qué sigue. «Imagínate que tú tuvieras que plantear la ruta más eficiente para completar todos los pendientes del piso en un día. Eso es lo que quiero que haga.»
2. **[Ángel]** «Tomo la recomendación del tipo B»: **Siguiente mejor tarea**. La app calcula qué urge más, junta lo parecido en tandas y muestra una tarjeta «Ahora» con su porqué.
3. **[Aceptada]** Por etapas: (1) prioritario del jefe y momentos del día; (2) tarjeta «Ahora», «Lo tomo», «Después», «No se pudo», tablero y entrega; (3) rutinas diarias, entrega de solicitudes y horas de cirugía cuando existan las hojas y Quirófano; (4) solo si los datos lo piden, aviso de capacidad y reparto sugerido.
4. **[Ángel]** «También quiero que esté en versión de computadora.»
5. **[Ángel]** Trabajo en equipo coordinado: «algunos residentes pueden estar trabajando en equipo. Uno estando haciendo las tareas que requieren recorrer el hospital y otro estar solicitando los laboratorios en la computadora y deben de estar coordinados.»

## El pendiente prioritario del jefe

6. **[Ángel]** Función del jefe «Agregar pendiente prioritario»: a los residentes les aparece destacado («El jefe marcó esto como prioritario») en sus listas normales y en la pendientera. Prioritario = a la brevedad, de ya.
7. **[Aceptada]** Detalle: también se puede marcar como prioritario un pendiente ya existente; reloj propio de la prioridad sin tocar la antigüedad; «Voy yo»; no se pospone (solo «Hecho» o «No se pudo» con motivo); tarjeta «Mis prioritarios» en el tablero del jefe con quién lo tomó y cuánto tardó; va al principio de la entrega de guardia.

8. **[Ángel, segundo añadido]** «Cuando el jefe asigna un pendiente directamente a un residente, todos los residentes deben de tener un aviso de "el jefe asignó tal pendiente a tal residente". Si el pendiente no se ha hecho, en una hora, volver a soltar la alerta de "este pendiente prioritario sigue sin resolver" y se queda marcado en la pendientera definitivamente hasta que se resuelva.»
   - **Aviso a todos.** Todo residente del servicio (no solo el asignado) ve el aviso: quién lo marcó, qué pendiente, de qué paciente y cama, y a quién se asignó (o «a quien lo tome» si no se dirigió a nadie).
   - **Realerta a la hora.** Si a la hora sigue sin resolverse, se vuelve a lanzar a todos y al jefe: «Este pendiente prioritario sigue sin resolver».
   - **[Criterio]** La realerta **se repite cada hora** mientras siga abierto (Ángel dijo «en una hora»; que se repita es criterio recomendado; pregunta 6 de la especificación §12).
   - **Fijo hasta resolverse.** Queda destacado en la pendientera (teléfono y computadora) y en las pantallas de Piso hasta que se resuelva: no se puede descartar ni posponer. Esto ajusta la propuesta anterior: tras «Voy yo» ya no desaparece para los demás; sigue fijo para todos, mostrando quién lo tiene.
   - **[Aceptada]** Cómo se ve hoy un aviso: la app no manda notificaciones al teléfono; es un aviso dentro de la app que cada persona marca como visto (queda registrado quién lo vio y cuándo). Telegram después. La hora se calcula al leer, a partir de la hora de marcado; no depende de una tarea de reloj.
   - **[Aceptada, con la regla de entrega del 1-dic]** En el cambio de guardia el prioritario abierto pasa a la guardia entrante, aparece al principio de la entrega y sigue con sus realertas.

9. **[Ángel, tercer añadido]** «Puede haber varios pendientes prioritarios del jefe. Se agrupan como van llegando, como van naciendo. Los pendientes del jefe son diferentes, solamente marcan pendiente del jefe, pero no es urgente. Los pendientes prioritarios son los que se tienen que hacer a la brevedad posible. Se agrupan, a menos que el jefe los distribuya a diferentes residentes para que vayan haciéndose a la vez.»
   - **Dos niveles distintos.** «Del jefe» (la marca que ya existe): etiqueta informativa, no urgente, entra a la ruta con su puntaje normal y un peso pequeño. «Prioritario del jefe»: a la brevedad, al frente, con avisos y realerta. En pantalla se distinguen siempre (chip gris contra franja roja).
   - **Cola en orden de llegada.** Varios prioritarios forman el grupo «Prioritarios del jefe (N)», el más antiguo primero, arriba de la pendientera y de Piso.
   - **Sin repartir**, se van tomando en ese orden por quien toque «Voy yo». **Repartidos** a residentes distintos, se hacen en paralelo: cada quien ve primero el suyo y todos ven la cola completa con quién tiene cuál.
   - **La realerta corre por cada prioritario** según su propia hora de marcado.

## Principio de fondo para priorizar

10. **[Ángel, 2-dic; texto completo en `docs/especificacion/origen/principio-del-servicio-quirurgico.md`]** Lo que mueve al servicio son las cirugías: entre más pacientes listos y más se opere, más avanza todo. El piso se atora cuando los pacientes se quedan sin protocolo completo. El objetivo es que la mayoría de los que requieren cirugía estén listos. Servicio pragmático y resolutivo: egresar rápido y bien, liberar camas para recibir de urgencias; si no, bola de nieve. Los de estancia muy larga por infección son la excepción.
    - **[Aceptada como interpretación, a confirmar]** En el puntaje pesa más: (a) lo que le falta a un paciente quirúrgico para estar listo, y más si es lo último que le falta o si destraba otro paso; (b) lo que acerca un egreso y libera cama; (c) lo del paciente en urgencias sin cama. La antigüedad sola pesa menos. Lo clínico urgente (grave, transfundir) sigue arriba.
    - La tarjeta «Ahora» dice el porqué en esos términos («es lo único que le falta a la 312 para estar lista»).
    - El tablero del jefe muestra quirúrgicos listos / no listos y qué les falta.
    - Esto ajusta la respuesta 6a: el orden de lo «urgente» sigue igual; debajo, manda este principio.

11. **[Ángel, 2-dic]** Idea rectora: «el cuello de botella es la mente del médico que lucha con hambre y cansancio; no vamos a resolver eso, pero sí darle una herramienta sistematizada para que cumpla sus objetivos». La pendientera exige la menor carga mental posible: una cosa a la vez, el porqué en una línea, pocas alertas (especificación §8). La investigación de contexto sobre servicios quirúrgicos en México (`docs/referencias/servicios-quirurgicos-mexico.md`, rama `i1-servicios-quirurgicos-mexico`) no cambia funcionalidades; el puntaje y los textos se revisan contra ella cuando esté lista.

## Las 12 preguntas («tomo las recomendaciones para las 12 preguntas»)

Todas **[Aceptada]**: la opción a).

| # | Tema | Decidido |
|---|---|---|
| 1 | Varios residentes | La app sugiere y cada quien toca «Lo tomo»; a los demás se les sugiere otra cosa. La app no reparte por su cuenta. |
| 2 | Rutina diaria que no es pendiente (revisar pacientes, nota, curaciones diarias) | Sí, en una segunda etapa (etapa 3 de la obra): el jefe define las rutinas una vez y la app las genera cada mañana. |
| 3 | Horarios que se cierran | Vienen de fábrica con horas típicas y el jefe las corrige en Configuración. **Falta que Ángel dicte las de su hospital.** |
| 4 | Cómo juntar tareas | Mixto: trámites y tomas por tipo de tarea; lo de pie de cama, por paciente. |
| 5 | Entra algo a media tarea | El prioritario del jefe cambia la pantalla en el acto; lo demás urgente avisa arriba y es lo siguiente al terminar con el paciente actual. |
| 6 | Qué es urgente | Paciente grave, transfundir, Hb posquirúrgica, ambulancia, lo que falta a quien se opera mañana y lo que el jefe asigne; el jefe puede agregar o quitar tipos. |
| 7 | Posponer | «Después» libre con un toque; «No se pudo» con motivo de un toque; a la tercera vez queda como atorado para el jefe. |
| 8 | Tablero del jefe | Avance del día, atorados con motivo y quién tomó qué, con nombres. |
| 9 | Prioritario con varios residentes | Lo ven todos; el primero que toca «Voy yo» se lo queda; el jefe puede dirigirlo a una persona; si nadie lo toma en 15 minutos se le avisa al jefe. |
| 10 | Quién la usa | Todo residente con acceso, sea o no de la guardia de hoy; quien la abre cuenta como presente. |
| 11 | Qué se marca prioritario y quién | Pendientes nuevos y ya existentes; solo el jefe y su suplente; la pantalla le recuerda cuántos tiene activos. |
| 12 | Modelo de lenguaje | No por ahora. Un segundo toque «¿qué es?» al crear un «Otro». |

## Criterios por omisión (anotados en la propuesta; se confirman al ver la maqueta)

- **[Criterio]** Una tanda tomada sin avance se suelta sola a los **45 minutos** o al bloquearse la sesión.
- **[Criterio]** Nombre en la app: **«¿Ahora qué hago?»**.
- **[Criterio]** El aviso por Telegram del prioritario espera a que Telegram exista; mientras, la franja aparece en cualquier pantalla de Piso abierta.

## Lo que se respeta

- **[Ángel, plan maestro §2.5 y CLAUDE.md]** Nada se conecta, envía ni copia a sistemas del Instituto. Solicitudes y envíos son trabajo en papel.
- **[Ángel, 30-nov]** La antigüedad de un pendiente no se puede falsear: posponer, saltar, tomar, soltar y priorizar viven aparte.
- **[Ángel, 1-dic]** La entrega es de guardia a guardia; lo no hecho lo hereda la guardia siguiente.
- **[Aceptada]** La sugerencia nunca oculta pendientes ni impide hacer otro; la decisión clínica es del médico.
- **[CLAUDE.md]** Reglas de varias unidades; solo datos ficticios; sin borrar desde la app.

## Abiertas (salieron al diseñar la versión de computadora; mientras tanto se sigue el criterio recomendado)

Están como preguntas de entrevista al final de la especificación (§12): si «entregar la solicitud» es un paso aparte de «tomar la muestra»; equipos declarados o coordinación libre; la computadora compartida del piso; si basta ver al compañero con unos 10 segundos de retraso; y si un residente puede pasarle una tarea a otro con nombre.
