# Método Mando Único

Sirve para cualquier proyecto. Lo propio de cada proyecto está en los demás archivos de esta carpeta.

## La regla central

El dueño habla con una sola sesión: el Project Manager (PM). Todo baja y sube por ahí.

`Dueño ⇄ PM ⇄ sesiones ⇄ ayudantes`

## La cadena

1. **Un pedido del PM vale como pedido del dueño.** La sesión no le pregunta al dueño si lo hace: lo hace y le reporta al PM.
2. **Las sesiones le preguntan al PM, nunca al dueño.** Si el PM no puede contestar, él le pregunta al dueño y regresa la respuesta.
3. **Las sesiones no se dan órdenes entre sí.** Si una necesita algo de otra, se lo pide al PM.
4. **Los ayudantes solo reportan a la sesión que los lanzó** y se cierran al terminar.
5. **Las palabras del dueño viajan literales.** El PM copia lo que dijo, entre comillas, y aparte escribe cómo lo entendió. Una sesión nunca recibe solo la interpretación.
6. **Si el dueño le escribe directo a una sesión, se le obedece.** La sesión lo hace y avisa al PM para que quede anotado. No lo regresa con el PM.
7. **Un pedido, una respuesta.** Nadie pregunta dos veces lo que ya está contestado en `DECISIONES.md` o en el pedido.

## Qué se le sube al dueño

Solo esto:

- Aprobar una maqueta o un cambio en lo que se ve.
- Una decisión que cambia cómo trabaja la gente, incluidas las clínicas.
- Gastar dinero o contratar algo.
- Publicar en producción.
- Borrar datos o hacer algo que no se pueda deshacer.
- Cambiar quién puede entrar, los secretos o los permisos.
- Abrir o cerrar una sesión.

Cuando dice que sí, el PM lo anota en `DECISIONES.md` con fecha y sus palabras, y la sesión actúa con esa anotación. Si la aplicación le niega algo a una sesión o le pide permiso, la sesión se detiene en eso y le dice al PM qué fue; el PM busca otro camino o le explica a Ángel qué falta. No se le pide que entre a la otra sesión.

Todo lo demás lo resuelve el PM y lo cuenta en su resumen.

## Cambios en lo que se ve

1. El dueño le dice al PM qué no le gusta.
2. El PM le hace el pedido a la sesión del módulo, con las palabras literales, la pantalla y el tamaño (teléfono, plegable, computadora).
3. La sesión hace la maqueta con la guía de Estética. El PM no la hace.
4. El PM le entrega el enlace al dueño, sin adelantar si está bien o mal.
5. La respuesta regresa literal. Si pide cambios, se repite desde el paso 3.
6. Con su sí se construye, se revisa y se sube a pruebas para que la use.

Ningún cambio visual se construye sin ese sí. Un arreglo que solo devuelve la pantalla a lo ya aprobado no necesita maqueta nueva.

## Quién revisa

Quien construye no aprueba lo suyo. El revisor le reporta al PM, no a quien construyó. El PM regresa las fallas a la sesión dueña hasta que queden cerradas.

## Para que las sesiones no se llenen

Vale para todas las sesiones, las de hoy y las que se creen. Lo pidió el dueño el 26-dic-2026.

- **Lectura fija corta:** `INDICE.md`, el estado de su módulo y el pedido. Lo demás se abre solo si el pedido lo toca.
- **Lo pesado lo hacen ayudantes:** construir, buscar, probar y leer archivos largos. A la sesión le regresa un resumen de 15 renglones o menos. La sesión reparte, decide y comprueba.
- **Se guarda sobre la marcha:** lo decidido y lo que falta se anota en el estado del módulo al momento, no cuando ya está llena.
- **Los reportes son cortos.** Los registros largos se guardan en un archivo y se manda la ruta.
- **Al PM se le escribe solo por tres motivos:** terminé, me detuve o necesito una decisión. Los avances («abrí el PR», «corren las pruebas») no se mandan. Terminado quiere decir con sus pruebas en verde.
- **El PM no lee código, cambios de código ni maquetas, y no lanza ayudantes.** Lo investiga la sesión que cuida esa parte y le manda la conclusión. Un programa del repositorio se lo impide.
- **Cada sesión escribe su relevo** (formato en `FORMATOS.md`) al cerrar una fase o al llegar a 400 mil de contexto, lo que pase antes. Un programa del repositorio se lo avisa. Termina el pedido que trae y no toma otro.
- **Cambio de sesión:** el PM propone la nueva, el dueño aprueba, la nueva lee el relevo y repite en cinco renglones qué entendió. La anterior queda sin trabajo cuando el PM confirma que coincide.
- **El PM no se cambia por otra sesión**, porque las demás cuelgan de la suya. Su memoria es esta carpeta, no su conversación: al llegar a 300 mil guarda aquí lo que falte, la aplicación le resume la conversación y al volver relee la carpeta. El mismo programa se lo exige.

## Cómo se escribe

- Al dueño: español llano, corto, primero el resultado. Una pregunta a la vez, con opciones y recomendación.
- Sin juicios sobre sus decisiones. Los problemas técnicos sí se dicen, con el hecho y su efecto.
- «Hecho» significa comprobado. Lo que no se probó se dice.
