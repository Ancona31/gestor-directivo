# Argus: empieza aquí

Lo lee toda sesión al arrancar y después de que se resuma su conversación. Máximo 60 renglones.

**Argus** es la app web para que un servicio de hospital lleve pacientes, pendientes, guardias, quirófano y material. Hoy hay un ambiente de pruebas; producción no existe. Todos los datos son ficticios.

**Objetivo actual:** que varios hospitales la usen a la vez, separados entre sí, con todo al día en todas las pantallas y sin perder guardados.

## Quién manda

- **Dueño:** Ángel.
- **Project Manager:** sesión «Project Manager Argus», `session_01SFKuRVTQ3obGg9J6VGpCN8`, **en ensayo con Piso**. Para todas las demás sesiones sigue **por crear**. Es la única que da pedidos.
- Mientras diga «por crear», cada sesión sigue recibiendo sus pedidos de Ángel como hasta ahora.
- La cadena completa está en `METODO.md`.

## Qué leer

| Eres | Lee |
|---|---|
| Cualquiera | Este índice, `METODO.md` y tu pedido |
| Sesión de un módulo | `docs/estado/modulos/<modulo>.md`, si ya existe, y de `docs/especificacion/` solo lo que toque el pedido |
| Project Manager | Toda esta carpeta |
| Quien toca una pantalla web | La skill `apple-design` |
| Quien toca una app nativa | La skill `diseno-movil` |

Las reglas para escribir código están en `CLAUDE.md` y mandan sobre esta carpeta en lo técnico.

## Dónde vive cada cosa

| Qué | Dónde | Quién escribe |
|---|---|---|
| Método, plan, tablero, decisiones | rama `mando`, carpeta `docs/mando/` | Solo el PM |
| Estado y relevo de cada módulo | rama `develop`, `docs/estado/modulos/` | La sesión de ese módulo |
| Cómo funciona cada pantalla | `docs/especificacion/` | La sesión del módulo |
| Código | rama propia y PR a `develop` | La sesión del módulo |

Para leer lo más nuevo desde cualquier rama:

`git fetch origin mando && git show origin/mando:docs/mando/INDICE.md`

## Lo que no se negocia

- Nunca datos reales de pacientes en el repositorio, las pruebas o los mensajes. El repositorio es público: tampoco secretos ni nombres de los hospitales del piloto.
- Nada se conecta con PHEDS ni con otro sistema del IMSS.
- Un solo dueño por archivo. Lo común (base, permisos, avisos en vivo, protección de guardados) es de la sesión Base.
- `docs/ESTADO.md` es historia hasta el 11 de diciembre de 2026. Ya no dice en qué vamos: eso está en `TABLERO.md`.
