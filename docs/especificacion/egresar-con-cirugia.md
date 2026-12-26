# Egresar a un paciente con cirugía programada

Pedido 2026-12-26-72. Maqueta aprobada por Ángel el 26-dic-2026: `docs/maquetas/egresar-con-cirugia/`. **Aún no construido.** Migraciones, en orden de unión: Material 1368, Quirófano 1369 y Piso 1370.

## Palabras de Ángel (26-dic-2026)

> «cuando un paciente esté programado y se vaya a egresar, lance una alerta que diga, este paciente está programado para tal día, ¿cuál es el motivo del egreso? Y entonces ya va a desplegar las opciones de, no, pues alta voluntaria, alta por defunción, el paciente ya no se quiere operar, alguna otra causa. Y entonces así va a obligar al usuario a pensar por qué se está egresando si está programado. Si es un error, basta con darle cancelar y entonces así no se va a cancelar nada. En dado caso que se vaya a egresar sin cirugía, entonces el mismo flujo va a ir guiando al usuario para egresarlo sin que haya problema. Así ya no se va a tener que apartar la sala ni seguir conservando la petición de material.»

> «si un paciente programado se egresa por alguna cuestión, que se quite la cirugía».

> «Está bien que cuente esa como suspendida, pero el espacio del quirófano se tiene que liberar para poder usarlo otra vez.»

## Reglas

1. **La alerta** sale en todos los caminos de egreso, traslado incluido, solo si hay cirugía programada. Dice el día y pide el motivo. El motivo lleva directo a ese egreso, sin volver a preguntarlo. Sin cirugía programada, nada cambia.
2. **Motivos:** «Ya no se quiere operar» (alta normal, con ese motivo anotado) · «Alta voluntaria» (solo quien se va contra la indicación médica) · «Ya no necesita cirugía» (manejo conservador) · «Traslado a otra unidad» · «Defunción» · «Otra causa» (pasa a otro servicio, o se escribe).
3. **«Cancelar»** no cambia nada.
4. **Al confirmar el egreso, y no antes,** se quita la cirugía, quedan libres su sala y su hora, y se cancela su pedido de material. Todo o nada, en el mismo guardado. También el mismo día de la cirugía y con la programación ya liberada.
5. **En el historial** queda como suspendida, sin ocupar lugar. El mismo día cuenta como suspendida, salvo defunción.
6. **«Deshacer» el egreso** la regresa solo si su lugar sigue libre, nunca encima de otra; si no, queda por programar y se dice. El pedido vuelve igual si recupera su misma fecha; si queda por programar, vuelve a «Solicitado».
7. **En ambulancia,** la cirugía se quita cuando el paciente se va, no al pedirla.
8. **De hoy, con la hora pasada y sin cierre:** pudo operarse. No se quita sola: la alerta manda a cerrar la cirugía primero. (Propuesta de la maqueta aprobada.)
9. **Avisos** (Ángel): al jefe, lo hace Quirófano; al proveedor, solo un aviso discreto, lo hace Material. Piso no hace avisos.

## Quién hace qué

- **Piso:** la alerta, el egreso y «Deshacer». Aparta primero la estancia, pone `egreso_en` y luego llama a Quirófano.
- **Quirófano:** leer qué cirugía tiene, quitarla y regresarla. Llama a Material para el pedido.
- **Material:** cancelar y regresar el pedido.

## Prueba clave

Egresar, programar a otro en ese mismo lugar y luego deshacer.

## Lo que cambia de lo escrito

- `quirofano.md`: la cancelación es definitiva; «Deshacer» el egreso es la excepción.
- `censo.md`: irse sin operarse tenía tres motivos; se suman los de arriba.
