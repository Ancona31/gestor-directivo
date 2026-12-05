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

## 5 dic: la VPA para todos

Dicho por Ángel, textual:

> «todos los pacientes arriba de 45 años requieren valoración por medicina interna, así como todos los pacientes, aunque sean jóvenes, con alguna enfermedad crónica… Creo que cuando seleccionas las enfermedades o la edad, solito el sistema te asigna la VPO automáticamente… necesito que lo corrobores en el código. Ahora, otra cosa. Todos los pacientes, ya sean enfermos, no enfermos, mayores de 45 o no, van a requerir valoración preanestésica. Eso siempre es parte del protocolo prequirúrgico, a menos que sea una urgencia. Entonces todos los ingresos que lleguen de cualquier lado, que vayan a requerir cirugía, tienen que tener valoración preanestésica como pendiente. En el flujo de ingreso hay una parte donde te pregunta qué tiene del protocolo, y tú seleccionas: ya tiene electro, ya tiene laboratorios. Ahí debe ir valoración preanestésica también, para que cuando el paciente se ingrese ya nazca directamente con ese pendiente. Es muy raro que un paciente ingrese ya con valoración preanestésica, a menos que venga de la consulta externa. Por eso tiene que estar en los checkbox donde dice si ya tiene parte del protocolo, junto a electrocardiograma, laboratorios y tele de tórax. Todos los pacientes ingresados de nuevo de cualquier lugar, su protocolo debe nacer con el pendiente de valoración preanestésica, sí o sí. Y si el usuario dice que ya lo tiene… se va a marcar como hecho, pero si no, tiene que nacer con este pendiente.»

Sobre la urgencia, primero:

> «El flujo de qué cuenta como urgencia no se usa en el piso. Eso lo meteremos en el módulo de quirófano [una sección de "programar de urgencia" / "sin protocolo", que se salta todo el protocolo y admite pacientes que no estén en el censo]… Todo lo que esté en piso regularmente requiere protocolo… ya que esté construido quirófano.»

Y luego se corrigió:

> «no es que no existe en piso, me corrijo. Sí existe, pero cuando se programa una urgencia se salta todo el protocolo. Regularmente lo único que se usan son laboratorios, pero no debe de ser bloqueante en caso de que no los tenga.»

### Aceptado y construido (0598)
- **Corroborado:** la VPO ya nacía sola al ingresar con más de 45 años (configurable, `edad_valoracion`) o alguna crónica, y al cambiar la edad o las crónicas. Esa regla no cambia.
- **Antes**, la misma regla decidía también la VPA: el joven sano con protocolo nacía sin VPA y podía quedar «Listo para programar» sin ella. **Ahora** las reglas van separadas, con la misma definición en dominio (`valoracionesDelProtocolo`) y en SQL (`app.valoraciones_del_protocolo`):
  - **VPO:** más de 45 o alguna crónica.
  - **VPA:** todo paciente con protocolo quirúrgico.
- **Por todos los caminos** el paciente nace con la VPA pendiente:
  - ingreso nuevo con protocolo, de cualquier vía;
  - reingreso;
  - paciente de otro servicio que entra a protocolo;
  - «¿Requiere protocolo?» contestado después;
  - «Iniciar protocolo quirúrgico».
- **Lo que no cambia:** el ingreso ya operado (vía posquirúrgica) sigue sin protocolo y sin VPA. El manejo médico tampoco pide valoraciones.
- **Ingreso.** En «¿Qué estudios ya tiene?» hay una casilla «Valoración preanestésica (VPA)» junto al electrocardiograma, la radiografía y la tele de tórax.
  - Sin marcarla, la VPA nace pendiente.
  - Marcada, se pregunta su resultado (apto / apto con recomendaciones / no apto, con su texto) y nace hecha.
  - Para quien también necesita VPO, la VPO es otra casilla en la misma pantalla. Desapareció la pantalla aparte «¿Ya tiene valoraciones?»: nada se pregunta dos veces y, si no trae ninguna, no hay toques extra.
  - Los laboratorios se siguen preguntando en su paso propio, como antes.
- **«Listo para programar»** exige la VPA apta (o apta con recomendaciones) a todo paciente en protocolo antes de operarse, aunque su pendiente se haya cancelado.
  - Un «No apto» vigente es rojo («detiene la programación»). Ver la pregunta abierta abajo.
  - El tablero, el reporte del piso («Valoración preanestésica pendiente») y los pendientes de hoy leen los mismos pendientes; no hay una lista aparte.
- **Datos existentes:** cada paciente activo en protocolo, sin operar y sin ninguna VPA registrada ni pedida, recibe su pendiente. Esto es idempotente.

### No construido: programar de urgencia / sin protocolo (pendiente del módulo de Quirófano)
- Según la corrección de Ángel, la urgencia **sí existe en el piso**: cuando se programa una urgencia, se salta todo el protocolo. Lo que suele usarse son los laboratorios, pero **no deben ser bloqueantes** si no los tiene.
- La sección «programar de urgencia» / «sin protocolo» va en el módulo de Quirófano. Ahí también entran los pacientes que no están en el censo.
- Esto **no se construye hoy**. En piso no hay excepción de urgencia al nacer: todo el que entra a protocolo nace con su VPA pendiente.
- **Para no cerrarle la puerta:** ninguna función de la base impide hoy programar a un paciente con VPA, VPO o laboratorios pendientes. «Listo para programar» es un estado que se calcula y se lee; no es un candado. El camino futuro de urgencia podrá programar sin pasar por él.
- Ya existe «Se opera aceptando el riesgo» (0467), que decide el jefe ante un «no candidato». Pone el semáforo en verde y no es este flujo.

### Preguntas abiertas para Ángel
1. **¿Un «No apto» de la preanestésica detiene la programación?** Así quedó, por decisión del orquestador: el semáforo queda en rojo y la VPA sigue abierta hasta revalorar. Falta confirmarlo.
2. **VPO como casilla.** ¿Te parece bien que la VPO también se marque en «¿Qué estudios ya tiene?», junto a la VPA, en vez de en una pantalla aparte?
3. **VPA cancelada.** Si alguien cancela o declara «no aplica» la VPA de un paciente en protocolo, ¿debe seguir faltando? Hoy sí falta, salvo la urgencia aceptada por el jefe.
