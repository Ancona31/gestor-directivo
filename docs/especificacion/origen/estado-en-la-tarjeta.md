# El estado y su motivo completo en la tarjeta (26 dic 2026)

Pedido 99. Sin migraciones. Prueba: `e2e/estado-en-la-tarjeta.spec.ts`.

Origen de cada punto: [Ángel] lo dijo él; [Aceptada] estaba en la maqueta o en lo que se le
propuso y lo aprobó; [Claude] lo decidió el escritor (a confirmar); [No se habló].

## Lo que dijo

- [Ángel] «En la tarjeta de paciente, el estado debe ser un poco mas visible, sugiero que los
  estados es decir, en evolucion, listo para programar, prealta, ya tienen un color y chip, que
  dichos colores o chips aparezcan tambien en la tarjeta del paciente, y con el agregado completo
  (ej. En evolucion. Por peticion del medico debase: ¨para impregnacion ant…..) este texto debe
  aparecer completo, busca una manera de que se vea ordenado, muestrame la maqueta de la tarjeta de
  paciente con estos cambios».
- [Ángel] Al ver la maqueta (por el Project Manager): «Aprobar en las tres»: la tarjeta del
  paciente, «Sin actualizar hoy» del Resumen de piso y la franja «Sigue» del pase.
- [Ángel] Sobre «Sin actualizar hoy», donde solo se ofrecía «Sigue igual»: «ese flujo de que ya se
  puede ir de alta, de que mejoró, empeoró, sigue igual, ya existe. No quiero que se invente uno
  nuevo. Solamente que conecte esa parte con dicho flujo para que el paciente pueda progresar de
  estado». Antes pidió que ahí también se pueda «cambiar el escrito de por qué sigue en evolución».

## Cómo quedó

- [Aceptada] Siempre en el mismo orden: chip del estado (el del censo), quién en negrita («Por
  petición del médico de base») y, debajo, el motivo. Nunca se corta: crece hacia abajo.
- [Aceptada] El motivo corto sin quién va en el mismo renglón del chip. Sin motivo, solo el chip.
- [Aceptada] En la tarjeta el estado se dice una vez: se quitó junto a la edad, y el motivo cortado
  de «Actualizar hoy».
- [Aceptada] Quién y motivo se separan solo por los inicios que la app escribe (médico de base,
  manejo conjunto, a cargo de, complicación, cirugía cancelada). Lo demás va entero.
- [Claude] En «Sin actualizar hoy» el motivo ocupa el ancho del renglón, debajo del nombre y de
  «Sigue igual», y tocarlo también abre al paciente. Ya no repite «falta la actualización de hoy»:
  es el título de la lista.
- [Ángel] Cada paciente de «Sin actualizar hoy» ofrece «Actualizar hoy», que abre el mismo flujo de
  la ficha (`/censo/<estancia>/actualizar`) con ese paciente; «Sigue igual» queda como estaba. Al
  terminar regresa a la lista, ya sin él. Lo ve quien ve «Sigue igual».
- [Claude] La franja del pase no lleva chip: la tarjeta del pase ya lo tiene arriba. Si el motivo
  cambia en vivo mientras hay un dedo en la pantalla, espera a que lo suelten.
- [Claude] «Programado» lleva su fecha y turno junto al chip; «Prealta (24 h)» dice «24 h».

## Corregir el motivo (27 dic 2026, 1442)

Prueba: `e2e/corregir-motivo.spec.ts` y `supabase/tests/1442_corregir_motivo.sql`.

- [Ángel] «Sí, poder corregirlo» (por el Project Manager).
- [Aceptada] En «Actualizar hoy» el motivo sale ya escrito en su propio renglón. Sin tocarlo no
  cambia nada ni suma toques; corregido, se guarda con la opción que se toque. La nota va aparte.
- [Aceptada] «Deshacer» lo regresa con lo demás. Si otra persona ya lo cambió, sale el aviso.
- [Aceptada] «Ya puede irse» y «Empeoró» escriben su motivo automático solo si no se corrigió.
- [Aceptada] «Por petición del médico de base» y el manejo conjunto se conservan: solo se corrige el
  texto. En manejo conjunto se corrige el motivo de la marca, que es el que se leía ahí.
- [Claude] Borrado: con la opción que escribe su motivo, queda el automático. En lo demás, las reglas
  de antes: «en evolución» y «alta demorada» lo exigen; los otros estados y la marca, no.
- [Claude] La línea de ayuda ya no repite el motivo, porque está en su renglón. Sin motivo escrito no
  hay renglón.
- [Aceptada] Lo que escribió la persona se lee y se guarda tal cual: ya no se cambia la inicial
  («pH bajo», «TEP»), tampoco en la frase del manejo conjunto.
- [Claude] Si después alguien corrigió el motivo, «Deshacer» no deshace nada: lo dice, con el motivo de
  ahora. También cuando lo que se deshace es «Ya puede irse» o «Empeoró».
- [Claude] Sin respuesta, se repite el mismo guardado. Si ya había quedado y ahora se manda otra cosa, no
  dice «Actualizado»: avisa qué motivo hay y el siguiente toque ya es otro guardado. Lo mismo si lo
  guardado ya no está. Lo que la persona vio solo cambia cuando un aviso le enseñó el motivo de ahora.

## No se habló

- La franja con el motivo solo la ve quien ya la veía: el médico de base. Al residente y al jefe,
  «Sin actualizar hoy» del pase les sigue saliendo con «Sigue igual», sin el motivo.
- En el censo, el chip se pone naranja cuando el paciente lleva demasiado en su estado; en la
  tarjeta conserva su color, como en la maqueta.
