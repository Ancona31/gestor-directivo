# Residentes aparte y sistema de guardias (Ángel, 30 nov)

Ángel, al revisar la plantilla: residentes y médicos de base estaban en una misma tabla, de modo que un médico de base quedaba con guardia y grado vacíos (nulos) y un residente con turno vacío. Son cosas distintas y se manejan distinto.

## Decisión

- **Identidad común, datos propios aparte.** Lo que comparten (nombre, acceso por enlace, dispositivos, PIN, firma de lo que capturan) sigue en la tabla de personal. Lo propio de cada tipo vive en su tabla: `residentes` (grado, guardia, rotación con fecha de fin) y `medicos_base` (matrícula, turno, si entra al rol de tratante). Ningún tipo guarda campos vacíos del otro.
- **Médicos de base:** turno matutino, vespertino o nocturno; periodos de ausentismo programados (vacaciones, etc.).
- **Residentes:** no tienen turno; están según su guardia. Datos: nombre, matrícula, grado, guardia a la que pertenecen (A, B, C, D…), vacaciones, y fecha de fin si son rotantes.
- **Sistema de guardias configurable:** cuántas guardias hay en el hospital (A, B, C; o A a E…) y cómo rotan. Al elegir un residente se sabe a qué guardia pertenece, y el sistema sabe qué guardia entrega hoy y a cuál.
- **Plantilla de residentes** con su propia pantalla y su propio flujo de alta (copia el de médico de base, con sus campos).
- **Entrega de guardia:** la hacen los residentes; los médicos de base rara vez reciben guardia (sigue disponible para todos).

## Respuestas de Ángel (30 nov)

- **Rotación en orden fijo, una guardia por día, sin saltar** (A, B, C, D, A…), calculada desde una fecha de arranque. Sin ajustes a mano por fecha ni intercambios, por ahora.
- **En la entrega, el sistema propone** quién entrega y quién recibe según el rol; se corrige de un toque.
- **Todos los residentes pertenecen a una guardia, de planta y rotantes.** La guardia es obligatoria al dar de alta a un residente.
- En la consola de Jefatura, médicos de base y residentes van en **dos plantillas separadas**, cada una con sus columnas propias; hoy aparecían mezclados en la misma tabla.
