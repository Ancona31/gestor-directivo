# Valoraciones preoperatoria y preanestésica: cómo funcionan en piso

Dicho por Ángel el 3 de diciembre de 2026, al probar staging. Es de los flujos más delicados de Piso: según él, los protocolos incompletos explican cerca del 80 % de las estancias prolongadas.

## Lo que dijo

### «Condicionado» está mal entendido en la aplicación
- En el hospital, **programar condicionado** significa: radiografía, electro, tele de tórax, medicina interna y anestesiología dieron **apto**, pero con una condición menor: tomar el antihipertensivo antes de la cirugía, premedicar con tal medicamento, contar con 2 paquetes globulares, medias compresivas. En la bitácora de papel ese paciente sale «listo para programar».
- En la aplicación hoy «condicionado» dice «le falta valorar por otro servicio». Eso **no** está para programar: es protocolo incompleto. Si baja a quirófano así, lo suspenden por falta de protocolo.
- **Cambia el nombre: «Programar con recomendaciones».** Las recomendaciones **siempre se escriben a mano, en texto libre** («hay miles, se les puede ocurrir cualquier cosa»). No son pendientes bloqueantes: se resuelven con un plumazo en las indicaciones; la logística es mínima.
- Defecto visto: capturó la valoración preoperatoria con el comentario «agregar medias compresivas antes de la cirugía» y la recomendación no aparece en ningún lado.

### El botón de programar no pregunta
- Cuando aparece «Listo para programar» / el botón de programar, **ya no debe preguntar** «¿está listo o algo hizo falta?». Eso se resuelve antes. Si sale el botón, es que ya tiene todo.

### Quién condiciona
- Las condicionantes vienen de los interconsultantes del protocolo: **medicina interna (valoración preoperatoria, VPO)** y **anestesiología (valoración preanestésica, VPA)**. El flujo se aborda desde ahí.

### No apto: el pendiente evoluciona, no desaparece
- Si la valoración sale **no apta**, se pregunta **por qué** y qué pidieron. De ahí nacen pendientes nuevos (interconsulta a otro servicio, actualizar laboratorios, cambiar indicaciones, estudios).
- **El pendiente principal de la valoración no desaparece:** queda otra vez pendiente, porque hay que revalorar cuando el paciente esté en condiciones.

### Anestesiología
- Ejemplo: no apto por infección de vías aéreas superiores. El paciente pasa a evolución; nace interconsulta a neumología o a medicina interna, según toque.
- **La revaloración siempre vuelve a anestesiología** (reinterconsulta preanestésica).

### Medicina interna: dos caminos
1. **Pide corregir algo** (descontrol de glucosa, de presión, desequilibrio hidroelectrolítico): nacen pendientes (tomar laboratorios, actualizar indicaciones, cambio de soluciones). La VPO queda pendiente otra vez. Cuando se cumplan, **se reinterconsulta a medicina interna**.
2. **Pide valoración por cardiología** (antecedente cardiaco): la valoración preoperatoria **pasa a ser del cardiólogo**. Ya **no** se reinterconsulta a medicina interna; el cardiólogo cierra el flujo.

### Cardiología
- El cardiólogo suele pedir más: ecocardiograma, enzimas cardiacas, péptido natriurético. Nacen más pendientes; la valoración preoperatoria principal sigue sin completarse. Se va ramificando hasta el último escalón.
- Al terminar, dos salidas:
  - **No apto para cirugía, riesgo inminente de muerte:** decisión de la jefatura; se habla con la familia; suele terminar en alta con manejo conservador y secuelas.
  - **Apto con recomendaciones** (ajustar medicamentos, agregar antiarrítmico): ahí por fin se completa la valoración preoperatoria.

### Por qué importa
- Lo que suma días: el interconsultante tarda en venir, los estudios tardan en salir, medicina interna tarda en pedir cardiología, y el residente no manda la interconsulta o se le olvida el pendiente. De ahí los pacientes con 80 días de estancia.

## Pendiente
Ángel pidió una propuesta de flujo pensada con calma (agente con contexto limpio). Nada de esto se construye hasta que la apruebe.

## Criterio de diseño (3 dic)
Dicho por Ángel después de encargar la propuesta:
- **No se recortan ramas del flujo para ahorrar toques.** Capturar las decisiones es parte del trabajo; lo que se busca es sistematizar y automatizar el flujo completo, con todas sus ramificaciones.
- La herramienta existe para ir **dirigiendo al médico paso a paso**: un residente de unos 25 años, sin dormir ni comer, que lleva él solo los pendientes de unos 40 pacientes. Él es el cuello de botella y no se puede ampliar («no podemos mejorar el hardware; hay que optimizar el programa»).
- Por tanto: **cada pantalla hace una sola pregunta clara, con opciones grandes, y la aplicación decide sola el siguiente paso** (qué pendiente nace, a quién se reinterconsulta, cuándo vuelve la revaloración). El residente no debe tener que recordar ni decidir la logística. Se optimiza la carga mental y el olvido, no el número de toques. Los toques se siguen contando, pero como dato, no como motivo para quitar ramas.

## Quién puede dar la valoración preoperatoria (3 dic, al revisar la propuesta)

Dicho por Ángel; corrige la pregunta 4 de la propuesta.

- **La valoración preoperatoria, es decir, el riesgo cardiaco (Lee, Detsky, Goldman), solo la ponen medicina interna o cardiología.**
- Si medicina interna pide **cardiología**, la valoración pasa al cardiólogo y él pone el riesgo (ya no vuelve a interna).
- Si medicina interna pide **cualquier otro servicio** (neumología, nefrología, geriatría…): ese servicio hace sus ajustes, pide sus cosas y al terminar dice «por mi parte no hay inconveniente en que se opere», solo con sus recomendaciones. **El pendiente vuelve a medicina interna**, que hace la valoración preoperatoria.
- Está bien que la lista incluya los demás servicios; lo que cambia es adónde regresa la valoración.
