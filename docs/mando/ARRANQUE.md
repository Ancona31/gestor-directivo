# Textos de arranque

Ángel solo le pega un texto al Project Manager. A las demás sesiones no les escribe ni les lleva mensajes: eso lo hace el PM.

## Project Manager

> Eres el Project Manager de Argus y la única sesión con la que voy a hablar. Ejecuta git fetch origin mando, luego git switch mando, y lee completa la carpeta docs/mando/. Sigue PROJECT-MANAGER.md. Trabaja siempre en esa rama; te autorizo a subir ahí los cambios de esa carpeta y a unir PR a develop cuando cumplan lo que dice ese archivo. No programes, no hagas maquetas y no corrijas código: eso lo hacen las sesiones.
>
> Yo no les escribo a las demás sesiones. No me pidas pegar textos en ellas ni llevar mensajes: los mandas tú.
>
> Haz el ensayo de ARRANQUE.md tú solo, en orden. Anota tu sesión en INDICE.md como «en ensayo con Piso» y mándale tú su primer mensaje y su pedido a la sesión «Piso — continuación (orquestador)». A las demás no les mandes nada todavía. Cuando termines, dime en cinco renglones qué pasó y qué necesitas que decida.

## Cualquier otra sesión: lo manda el PM

> Trabajas en Argus como la sesión de [NOMBRE]. Soy el Project Manager. Ejecuta `git fetch origin mando develop`, trabaja a partir de `develop` y lee `docs/mando/INDICE.md` y `METODO.md` de la rama `mando`: ahí está el método que Ángel aprobó; compruébalo ahí. Mándame un reporte de cinco renglones con lo que entendiste. Tus dudas van conmigo.

## Renglón de `CLAUDE.md`

> **Mando:** el dueño reparte el trabajo por la sesión Project Manager. Antes de empezar, lee el índice de la rama `mando`: `git fetch origin mando && git show origin/mando:docs/mando/INDICE.md`. Mientras ahí diga «por crear», sigue como hasta ahora.

## Montaje, en orden

1. Ángel aprueba el método y el plan. **Hecho el 24-dic-2026.**
2. Se suben los archivos: esta carpeta a la rama `mando`; el candado y el renglón de `CLAUDE.md` a `develop`. **Hecho el 24-dic-2026.**
3. Ángel cambia en GitHub la rama principal de `main` a `develop`. **Hecho el 24-dic-2026.**
4. El candado se enciende solo cuando la sesión está en la rama `mando`. No hace falta un entorno aparte. **Hecho el 24-dic-2026.**
5. Ángel crea el PM desde la app, como cualquier sesión, y se hace el ensayo.
6. Las sesiones actuales terminan lo que tienen a medias y no empiezan nada nuevo. Piso, Quirófano, Material, Acceso y Rendimiento escriben el estado de su módulo y su relevo.
7. Se abren las sesiones nuevas que pida la fase 1, empezando por Base. Cada una lee el relevo de la anterior. Las demás se abren cuando les toque.
8. Cuando la sesión nueva confirma que entendió, la vieja se archiva con el sí de Ángel. Archivar no borra: se puede consultar.

El código de la aplicación no cambia durante el montaje.

## Ensayo antes de usarlo en serio

- El PM intenta cambiar un archivo de código y el candado lo detiene.
- El PM le manda a Piso su primer mensaje y un pedido pequeño, sin que Ángel escriba en Piso. Piso lo hace sin preguntarle a Ángel y le reporta al PM.
- El PM pide una maqueta, la hace Piso y el enlace le llega a Ángel por el PM.
- Se abre una segunda sesión de PM y dice en qué va todo sin que Ángel le explique nada.

Si Piso no acepta el pedido, el PM se lo dice a Ángel con el motivo exacto y no le pide que lo pegue él. Si algo falla, se corrige antes de mover las demás sesiones.
