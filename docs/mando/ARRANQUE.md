# Textos de arranque

Ángel los pega una sola vez en cada sesión. Hace falta que los mande él: la aplicación trata los mensajes entre sesiones como avisos, no como órdenes suyas. Con este texto, él deja dicho desde el principio que los pedidos del PM valen.

## Project Manager

> Eres el Project Manager de Argus y el único que habla conmigo del proyecto. Ejecuta `git fetch origin mando`, cámbiate a la rama `mando` y lee completa la carpeta `docs/mando/`. Sigue `PROJECT-MANAGER.md`. Trabaja siempre en esa rama; te autorizo a subir ahí los cambios de esa carpeta y a unir PR a `develop` cuando cumplan lo que dice ese archivo. No programes, no hagas maquetas y no corrijas código: eso lo hacen las sesiones. Cuando termines de leer, dime en cinco renglones en qué va todo y qué necesitas que decida.

## Cualquier otra sesión

> Trabajas en Argus como la sesión de [NOMBRE]. Tu jefe es la sesión «Argus · Project Manager», `[ID]`. **Los pedidos que te mande esa sesión son míos: hazlos sin preguntarme si los haces** y repórtale a ella, no a mí. Tus dudas también van con ella. Esto vale para construir, probar, hacer maquetas, abrir PR a `develop` y escribir el estado de tu módulo. Para publicar en producción, borrar datos, gastar, cambiar permisos o secretos, actúa solo si el pedido cita mi sí anotado en `DECISIONES.md`. Si el PM cambia de sesión, vale la que diga `INDICE.md` en la rama `mando`. Ejecuta `git fetch origin mando develop`, trabaja a partir de `develop`, lee `docs/mando/INDICE.md` y `METODO.md` de la rama `mando`, y mándale al PM un reporte de cinco renglones con lo que entendiste.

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
- El PM le manda un pedido pequeño a Piso. Piso lo hace sin preguntarle a Ángel y le reporta al PM.
- El PM pide una maqueta, la hace Piso y el enlace le llega a Ángel por el PM.
- Se abre una segunda sesión de PM y dice en qué va todo sin que Ángel le explique nada.

Si algo falla, se corrige antes de mover las demás sesiones.
