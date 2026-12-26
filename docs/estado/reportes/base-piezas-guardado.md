# Base: lo que hay que saber de las piezas que protegen los guardados

26-dic-2026. Complementa el relevo de `docs/estado/modulos/base.md` y el plan `docs/propuestas/fase-1-guardados.md`. Las piezas están en los PR 233 (unido) y 234.

## Lo que las pruebas no cubren
- **Leídos, sin caso:** tratante, asignar pendiente, frecuencia de series, nota de prioritario, desprogramar, ordenar el turno, foto del acta, enlace público, turno fuera de cupo y deshacer destinos o columnas. Quien los proteja agrega su caso.
- **Códigos de cirugía y cerrar una fecha:** la base conserva al primero y contesta `cambio: false` o `repetido: true`; la pantalla dice que sí guardó. Se arregla en la pantalla, por eso no tienen caso.
- **«Deshacer» de equivalencias:** solo hay dos valores; comparar lo visto no distingue si otra persona lo quitó y lo volvió a poner.
- **Una sola persona, «Qué vigilar»** (leído, sin probar): si escribe y toca una etiqueta antes de 0.7 s, el guardado atrasado puede quitarla.
- Los casos llaman a la base como la pantalla de hoy. Al proteger una función hay que agregar lo visto y la clave a la llamada de su caso, o seguirá pendiente.
- El caso «Qué vigilar» depende de la hora; la prueba usa una zona donde es mediodía. Solo se corrió a algunas horas.

## Trampas
- **`app.ingreso_tras_cirugia`** deja pasar `serialization_failure` y convierte cualquier otro error en «no se pudo ingresar». Hoy nada dentro de ella avisa un choque. Si alguien le agrega uno, `PT409` quedaría escondido.
- **Editar después de perder la respuesta:** si el primer envío sí se guardó, el segundo choca con uno mismo. La tarjeta dice «Tú».
- **Colegiada y proveedor** no tienen `app.servicio_id()`; la regla toma el servicio de su sesión con `app.guardado_ambito()`.
- **La revisión automática** solo mira funciones `app.fn_*`. Una que escriba con otro nombre no la detecta.
- **Crear guardias a la vez** no se arregla comparando lo visto: falta apartar el renglón del servicio.
- **Un número de versión que solo suma no basta como prueba:** en cirujano, sangre y notas la versión es de otra tabla.

## Cómo se midió
Guardar antes y después de `PT409` y de las piezas, con `scripts/rendimiento/guardados.mjs` a 15 ms y 5 tomas: mismos viajes y diferencias de 0.008 s o menos. El egreso quedó sin medir porque el guion se atoraba al deshacer. PostgREST 16.6, el local, contesta `PT409` como 409. No se sabe qué versión tiene el ambiente de pruebas.
