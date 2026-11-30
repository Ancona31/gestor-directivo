# Navegación por bloques (30 nov)

Ángel, al probar en la computadora: la barra de Jefatura mezcla todo (inicio, plantilla, rol, turnos) y no hay cómo ir a Hoy en el piso. Decisiones en entrevista:

- **Selector de bloque arriba.** Se elige el bloque (Piso, Quirófano, Administrativo, Indicadores) y la barra lateral muestra solo lo de ese bloque.
- **Inicio del jefe: tablero del servicio.** Resumen de ocupación, graves, pendientes del piso, cirugías de hoy y avisos de acceso; desde ahí se entra a cada bloque.
- **Configuración al fondo.** Plantilla, rol, turnos, servicio, camas y accesos viven en "Configuración", un renglón con engrane al final; no son un bloque de trabajo diario.

Se enseña en maqueta (artifact) antes de construir. Los bloques Quirófano, Administrativo e Indicadores aún no existen: en la maqueta aparecen como destinos, con contenido por estandarizar.

## Maqueta aprobada (30 nov)

Maqueta: https://claude.ai/artifact/StKJUoEba8WJxgCQYHWA9N (`docs/maquetas/navegacion-bloques.html`). Ángel la aprobó para construir, con estas respuestas:

- "Inicio" es un botón aparte, a la izquierda del selector de bloques.
- En el tablero, el protagonista es ocupación y graves.
- Los bloques que aún no existen (Quirófano, Administrativo, Indicadores) quedan **ocultos** hasta que existan.
- Los avisos de acceso van en el tablero, además del número en el engrane.
- En el teléfono del jefe hay menú de bloque arriba; médicos y residentes solo ven Piso.
- La tarjeta "Cirugías de hoy" se oculta hasta que exista el bloque de Quirófano.
