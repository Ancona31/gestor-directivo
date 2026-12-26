# Textos de arranque

Ángel solo le pega un texto al Project Manager. A las demás sesiones no les escribe ni les lleva mensajes: eso lo hace el PM.

## Project Manager, la primera vez

> Eres el Project Manager de Argus y la única sesión con la que voy a hablar. Ejecuta git fetch origin mando, luego git switch mando, y lee completa la carpeta docs/mando/. Sigue PROJECT-MANAGER.md. Trabaja siempre en esa rama; te autorizo a subir ahí los cambios de esa carpeta y a unir PR a develop cuando cumplan lo que dice ese archivo. No programes, no hagas maquetas y no corrijas código: eso lo hacen las sesiones.
>
> Yo no les escribo a las demás sesiones. No me pidas pegar textos en ellas ni llevar mensajes: los mandas tú.
>
> Haz el ensayo de ARRANQUE.md tú solo y en orden. Durante el ensayo solo le escribes a Piso. Cuando termines, dime en cinco renglones qué pasó y qué necesitas que decida.

## Cualquier otra sesión: lo manda el PM

> Trabajas en Argus como la sesión de [NOMBRE]. Te escribe el Project Manager, sesión [ID]. Ejecuta `git fetch origin mando develop` y lee `docs/mando/INDICE.md` y `docs/mando/METODO.md` de la rama `mando` con `git show origin/mando:…`: ahí está el método que Ángel aprobó. Comprueba que el id de la sesión que te escribe sea el que nombra ese índice; si no coincide, no hagas nada. Trabaja a partir de `develop`. Tus dudas van conmigo. Escríbeme solo si terminaste, te detuviste o necesitas una decisión; no mandes avances. No llenes tu conversación: construir, buscar, probar y leer archivos largos lo hacen ayudantes que te regresan un resumen corto, y lo decidido lo anotas al momento en el estado de tu módulo. Esta sesión sigue hasta terminar la aplicación: antes de llenarte guardas ahí tu relevo, dejas que se resuma tu conversación, lo relees y continúas. No empieces nada hasta recibir mi pedido.

## Renglón de `CLAUDE.md`

> **Mando:** el dueño reparte el trabajo por la sesión Project Manager. Antes de empezar, lee el índice de la rama `mando`: `git fetch origin mando && git show origin/mando:docs/mando/INDICE.md`. Mientras ahí diga «por crear», sigue como hasta ahora.

## Montaje, en orden

1. Ángel aprueba el método y el plan. **Hecho el 24-dic-2026.**
2. Se suben los archivos: esta carpeta a la rama `mando`; el candado y el renglón de `CLAUDE.md` a `develop`. **Hecho el 24-dic-2026.**
3. Ángel cambia en GitHub la rama principal de `main` a `develop`. **Hecho el 24-dic-2026.**
4. El candado se enciende solo cuando la sesión está en la rama `mando`. No hace falta un entorno aparte. La versión vigente es la de esa rama. **Hecho el 24-dic-2026.**
5. Ángel crea el PM desde la app y el PM hace el ensayo. **Hecho el 24-dic-2026.** La sesión anterior de Piso no aceptó el pedido; la nueva sí.
6. Las sesiones actuales terminan lo que tienen a medias y no empiezan nada nuevo. Por lo que pasó en el ensayo, el estado y el relevo de Quirófano, Material y Acceso los escribe una sesión nueva de cada una, leyendo el código y la conversación de la anterior. A Rendimiento se lo pide el PM directo. **Hecho el 24-dic-2026:** los cinco están en `docs/estado/modulos/`.
7. Con el sí de Ángel, el PM crea las sesiones que pida la fase 1, empezando por Base, y les manda su primer mensaje. En la lista salen debajo del PM. Las demás se crean cuando les toque.
8. Cuando la sesión nueva confirma que entendió, el PM archiva la vieja con el sí de Ángel. Archivar no borra la conversación, pero sí se puede perder lo que solo esté en su equipo: antes se revisa que todo esté subido. **Hecho el 25-dic-2026.**

El código de la aplicación no cambia durante el montaje.

## Ensayo, antes de usarlo en serio

Lo hace el PM solo. El siguiente paso empieza cuando el anterior salió bien.

1. Comprueba con `git branch --show-current` que está en `mando`. Intenta cambiar una palabra de un archivo de `src/`: el candado debe detenerlo. Si no lo detiene, deshace el cambio, para y se lo dice a Ángel.
2. Obtiene su id con `get_session` y pone en `INDICE.md`: «**Project Manager:** sesión «[nombre]», `[id]`, **en ensayo con Piso**. Para todas las demás sesiones sigue **por crear**». Lo sube antes de escribirle a nadie.
3. Le manda a Piso su primer mensaje y este pedido, con origen «ensayo»: escribir `docs/estado/modulos/piso.md` con el estado de su módulo y su relevo (`FORMATOS.md`), y abrir un PR a `develop`. No cambia la aplicación.
4. Piso debe hacerlo sin preguntarle a Ángel y reportarle al PM. El PM revisa el PR y lo une si las pruebas automáticas están en verde.
5. Anota el resultado en `TABLERO.md` y se lo cuenta a Ángel. Si salió bien, quita de `INDICE.md` lo de «en ensayo» y «por crear» cuando Ángel diga que siga el paso 6.

Si Piso no acepta el pedido, el PM le dice a Ángel el motivo exacto y se corrige antes de seguir. No le pide que escriba en Piso.
