# Egresar a un paciente con cirugía programada

Pedido 2026-12-26-72. Maqueta (26-dic-2026) y pantallas reales aprobadas por Ángel. Piso: migración 1475; las piezas de Quirófano, en la 1424. El resumen para el censo está en `censo.md`.

## Palabras de Ángel (26-dic-2026)

> «cuando un paciente esté programado y se vaya a egresar, lance una alerta que diga, este paciente está programado para tal día, ¿cuál es el motivo del egreso? Y entonces ya va a desplegar las opciones de, no, pues alta voluntaria, alta por defunción, el paciente ya no se quiere operar, alguna otra causa. Y entonces así va a obligar al usuario a pensar por qué se está egresando si está programado. Si es un error, basta con darle cancelar y entonces así no se va a cancelar nada. En dado caso que se vaya a egresar sin cirugía, entonces el mismo flujo va a ir guiando al usuario para egresarlo sin que haya problema. Así ya no se va a tener que apartar la sala ni seguir conservando la petición de material.»

> «si un paciente programado se egresa por alguna cuestión, que se quite la cirugía».

> «Está bien que cuente esa como suspendida, pero el espacio del quirófano se tiene que liberar para poder usarlo otra vez.» (El 30-dic cambió la primera parte.)

> «no debe contar para el indicador […] que el sistema elimine la petición quirúrgica junto con material y todo, y ya […] simplemente se libera el lugar y ya.» (30-dic-2026)

## Reglas

1. **La alerta** sale en todos los caminos de egreso, traslado incluido, solo si hay cirugía programada o en lista de espera. Dice el día, o que espera fecha, y pide el motivo. El motivo lleva directo a ese egreso, sin volver a preguntarlo. Desde su ficha sale sobre ella; desde cualquier otro lugar, sobre la página del egreso. Sin cirugía, nada cambia.
2. **Motivos:** «Ya no se quiere operar» (alta normal, con ese motivo anotado) · «Alta voluntaria» (solo quien se va contra la indicación médica) · «Ya no necesita cirugía» (manejo conservador) · «Traslado a otra unidad» · «Defunción» · «Otra causa» (pasa a otro servicio, o se escribe).
3. **«Cancelar»** no cambia nada.
4. **Al confirmar el egreso, y no antes,** se quita la cirugía, quedan libres su sala y su hora, y se cancela su pedido de material. Todo o nada, en el mismo guardado. También el mismo día de la cirugía y con la programación ya liberada.
5. **En el historial** la que tenía sala y hora queda **cancelada** con su «Egresó: …», también el mismo día y con cualquier motivo, y **no cuenta como suspendida** (Ángel, 30-dic; 1529). Sale de los tableros, de la cola, de «Suspendidas» y de las solicitudes activas. La que esperaba fecha también queda cancelada. No se borra nada: el motivo se lee en palabras.
6. **«Deshacer» el egreso** la regresa solo si su lugar sigue libre, nunca encima de otra; si no, queda por programar y se dice. El pedido vuelve igual si recupera su misma fecha; si queda por programar, vuelve a «Solicitado». También vuelve la autorización de «Programar sin protocolo» que tuviera (1529). La que esperaba fecha regresa a la espera.
7. **En ambulancia,** la cirugía se quita cuando el paciente se va, no al pedirla. El motivo queda guardado y al irse no se vuelve a preguntar; se puede corregir. Si su cirugía cambió, se vuelve a avisar y a pedir el motivo, pero sigue saliendo en ambulancia: con «Ya se fue», la hoja dice «Ya se fue en ella». Se quita al deshacer la demora, cancelar el alta o cambiar de estado.
8. **De hoy, con la hora pasada y sin cierre:** pudo operarse. No se quita sola: la alerta manda a cerrar la cirugía primero.
9. **Avisos** (Ángel): al jefe, lo hace Quirófano; al proveedor, solo un aviso discreto, lo hace Material. Piso no hace avisos.

## Lo visto

Lo visto es lo que la persona tenía enfrente al contestar, no lo último que leyó la pantalla. Se guarda en el borrador.

- **Qué se compara:** cirugía (cuál es, sala, día y hora), su material y el motivo ya anotado.
- **Si algo cambió, desapareció o apareció otra cirugía:** se dice en el paso donde esté la persona, también en la hoja; lo contestado sigue y el primer toque no guarda. Ya con lo de ahora en pantalla y el aviso a la vista un segundo, el siguiente sí.
- **Sin cambios,** ni un toque más. Un borrador sin lo visto avisa que no se sabe y no guarda al primer toque.
- **Igual en los dos egresos:** el de su ficha y el de su página.
- **Con la alerta o la hoja abierta la pantalla no se relee sola.** El cambio se dice al tocar «Egresar»: la base lo rechaza, no guarda nada y la pantalla se pone al día. Lo mismo si cambió solo el material; ese cambio (confirmarlo o corregir el pedido) tampoco avisa en vivo a Piso.
  - Cirugía: «Su cirugía programada cambió mientras lo egresabas. No se guardó nada: revísala y vuelve a confirmar».
  - Material: «El material de su cirugía cambió mientras lo egresabas. No se guardó nada: revísalo y vuelve a confirmar», y al ponerse al día, «Cambió el material de su cirugía · Ahora: …».
- **Dónde vive:** la comparación, en `src/lib/dominio/censo/egreso-con-cirugia.ts`; la regla que manda, en `app.egreso_motivo_cirugia`.

## Quién hace qué

- **Piso:** la alerta, el egreso y «Deshacer». Aparta primero la estancia, pone `egreso_en` y luego llama a Quirófano.
- **Quirófano:** leer qué cirugía tiene, quitarla y regresarla. Llama a Material para el pedido.
- **Material:** cancelar y regresar el pedido.

## Contrato con Quirófano

Funciones internas; contestan jsonb. Servicio y unidad salen de la sesión. Piso aparta el internamiento antes de llamar.

1. **Leer:** `app.egreso_cirugias(p_estancia uuid)` → `{cirugias:[{cirugia_id, que, sala, fecha, turno, hora, es_hoy, oficial, por_cerrar, urgencia, estado, colegiada}], por_cerrar}`. Incluye la que espera fecha, sin sala, día ni hora. Lista vacía: sin alerta.
2. **Quitar:** `app.egreso_quitar_cirugias(p_estancia uuid, p_motivo text, p_detalle text default null)` → `{quitadas:[{cirugia_id, que, sala, fecha, turno, hora, tipo, motivo}], repetido}`. Después de poner `egreso_en`, en el mismo guardado.
   - `p_motivo`: `no_quiere`, `alta_voluntaria`, `no_necesita`, `traslado`, `cambio_servicio`, `otra` (con `p_detalle`, hasta 300 letras) y `defuncion`. Tuviera lugar o no, queda cancelada (1529).
   - Rechaza: P0001 `cirugia_por_cerrar` (el DETAIL trae cuáles; se detiene todo el egreso y primero se cierra), P0001 `sin_egreso`, 22023 `motivo` o `detalle`, P0002 si no es de este servicio. Sin cirugías o repetida, no falla.
3. **Regresar:** `app.egreso_regresar_cirugias(p_estancia uuid)` → `{cirugias:[{cirugia_id, que, sala, fecha, turno, hora, resultado, motivo, texto}]}`. `resultado`: `en_su_lugar`, `por_programar` o `sin_cambio`; `texto` es la frase para enseñar. Al final de deshacer, con `egreso_en` en null y los pendientes ya reabiertos; si sigue egresado, P0001 `sigue_egresado`.

Además:

- Cada cirugía leída trae su `material` (`que`, `confirmado`), o nulo.
- Al deshacer, si justo entonces otra persona acomoda ese turno, regresar contesta PT409 «vuelve a intentarlo»: se detiene todo y basta repetir.
- Quitar y regresar se llaman en **todo** egreso y en **todo** «Deshacer», aunque la lectura venga vacía: una cirugía que ya estaba suspendida también sale de «Suspendidas» al egresar, y no viene en la lectura. Sin cirugía viva, `p_motivo` puede ir nulo.
- Esas vienen aparte, en `ya_suspendidas`: `resultado` es `fuera` al quitar, y `en_suspendidas` o `sin_cambio` al regresar. Nunca en `quitadas` ni en `cirugias`; no liberan lugar ni avisan al jefe.
- En un egreso repetido, o que alguien ya regresó, no se vuelve a llamar a quitar.

## Prueba clave

Egresar, programar a otro en ese mismo lugar y luego deshacer.

## Lo que cambia de lo escrito

- El 30-dic (1529): la que tenía lugar queda cancelada, ya no suspendida, y no cuenta. La alerta ya no dice «Si se egresa hoy, la cirugía queda como suspendida».
- `quirofano.md`: la cancelación es definitiva; «Deshacer» el egreso es la excepción.
- `censo.md`: irse sin operarse tenía tres motivos; se suman los de arriba.
