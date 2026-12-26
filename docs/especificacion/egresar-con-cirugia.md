# Egresar a un paciente con cirugía programada

Pedido 2026-12-26-72. Maqueta aprobada por Ángel el 26-dic-2026: `docs/maquetas/egresar-con-cirugia/`. **Aún no construido.** Migraciones, en orden de unión: Material, Quirófano y Piso; los números los da el Project Manager al abrir cada PR.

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

## Contrato con Quirófano (26-dic-2026)

Funciones internas; contestan jsonb. Servicio y unidad salen de la sesión. Piso aparta el internamiento antes de llamar.

1. **Leer:** `app.egreso_cirugias(p_estancia uuid)` → `{cirugias:[{cirugia_id, que, sala, fecha, turno, hora, es_hoy, oficial, por_cerrar, urgencia, estado, colegiada}], por_cerrar}`. Lista vacía: sin alerta.
2. **Quitar:** `app.egreso_quitar_cirugias(p_estancia uuid, p_motivo text, p_detalle text default null)` → `{quitadas:[{cirugia_id, que, sala, fecha, turno, hora, tipo, motivo}], repetido}`. Después de poner `egreso_en`, en el mismo guardado.
   - `p_motivo`: `no_quiere`, `alta_voluntaria`, `no_necesita`, `traslado`, `cambio_servicio`, `otra` (con `p_detalle`, hasta 300 letras) y `defuncion`. Todas quedan suspendidas, menos defunción, que queda cancelada.
   - Rechaza: P0001 `cirugia_por_cerrar` (el DETAIL trae cuáles; se detiene todo el egreso y primero se cierra), P0001 `sin_egreso`, 22023 `motivo` o `detalle`, P0002 si no es de este servicio. Sin cirugías o repetida, no falla.
3. **Regresar:** `app.egreso_regresar_cirugias(p_estancia uuid)` → `{cirugias:[{cirugia_id, que, sala, fecha, turno, hora, resultado, motivo, texto}]}`. `resultado`: `en_su_lugar`, `por_programar` o `sin_cambio`; `texto` es la frase para enseñar. Al final de deshacer, con `egreso_en` en null y los pendientes ya reabiertos; si sigue egresado, P0001 `sigue_egresado`.

**Ya construidas** en la rama `qx-egreso-programado` (ce05e9307), con `material` por cirugía; sin PR hasta que esté el de Material. Los nombres y lo que contestan no cambian.

- Para probar sin las piezas de Material, crearlas de prueba solo en la base local: `app.material_al_quitar_cirugia(uuid)` devuelve `uuid` (el pedido que apartó, o nulo) y `app.material_al_regresar_cirugia(uuid)` devuelve `text` (`igual`, `solicitado` o nulo).
- Al deshacer, si justo entonces otra persona acomoda ese turno, regresar contesta PT409 «vuelve a intentarlo»: se detiene todo y basta repetir.
- En Piso: el historial del pase debe decir el motivo en palabras y no su clave (`egreso_traslado`, y también `falta_insumos`): `src/lib/dominio/pase/historial.ts`.

**Precisiones de Quirófano (26-dic, 18:56 UTC; la firma no cambia; rama `qx-egreso-programado`, 28bf6c587):**

- Quitar y regresar se llaman en **todo** egreso y en **todo** «Deshacer», aunque la lectura venga vacía: una cirugía que ya estaba suspendida también sale de «Suspendidas» al egresar, y no viene en la lectura. Sin cirugía viva, `p_motivo` puede ir nulo.
- Esas vienen aparte, en `ya_suspendidas`: `resultado` es `fuera` al quitar, y `en_suspendidas` o `sin_cambio` al regresar. Nunca en `quitadas` ni en `cirugias`; no liberan lugar ni avisan al jefe.
- En un egreso repetido, o que alguien ya regresó, no se vuelve a llamar a quitar.

## Prueba clave

Egresar, programar a otro en ese mismo lugar y luego deshacer.

## Lo que cambia de lo escrito

- `quirofano.md`: la cancelación es definitiva; «Deshacer» el egreso es la excepción.
- `censo.md`: irse sin operarse tenía tres motivos; se suman los de arriba.
