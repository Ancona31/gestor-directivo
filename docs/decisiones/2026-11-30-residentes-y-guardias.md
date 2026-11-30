# Residentes aparte y sistema de guardias (Ángel, 30 nov)

Ángel, al revisar la plantilla: residentes y médicos de base estaban en una misma tabla, de modo que un médico de base quedaba con guardia y grado vacíos (nulos) y un residente con turno vacío. Son cosas distintas y se manejan distinto.

## Decisión

- **Identidad común, datos propios aparte.** Lo que comparten (nombre, acceso por enlace, dispositivos, PIN, firma de lo que capturan) sigue en la tabla de personal. Lo propio de cada tipo vive en su tabla: `residentes` (grado, guardia, rotación con fecha de fin) y `medicos_base` (matrícula, turno, si entra al rol de tratante). Ningún tipo guarda campos vacíos del otro.
- **Médicos de base:** turno matutino, vespertino o nocturno; periodos de ausentismo programados (vacaciones, etc.).
- **Residentes:** no tienen turno; están según su guardia. Datos: nombre, matrícula, grado, guardia a la que pertenecen (A, B, C, D…), vacaciones, y fecha de fin si son rotantes.
- **Sistema de guardias configurable:** cuántas guardias hay en el hospital (A, B, C; o A a E…) y cómo rotan. Al elegir un residente se sabe a qué guardia pertenece, y el sistema sabe qué guardia entrega hoy y a cuál.
- **Plantilla de residentes** con su propia pantalla y su propio flujo de alta (copia el de médico de base, con sus campos).
- **Entrega de guardia:** la hacen los residentes; los médicos de base rara vez reciben guardia (sigue disponible para todos).

## Criterios del orquestador, por confirmar con Ángel al verlo

- Rotación en orden fijo, una guardia por día a partir de una fecha de arranque, con ajustes a mano del jefe para un día concreto (festivos, cambios entre residentes).
- En la entrega, el sistema propone quién entrega y quién recibe según el rol; se corrige de un toque.
- Todo residente puede tener guardia, también los rotantes; la guardia es opcional (un residente puede estar sin guardia asignada), modelada como asignación y no como campo vacío.
