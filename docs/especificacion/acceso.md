# Acceso — especificación (9 dic 2026)

Fuente: `docs/especificacion/origen/acceso.md` (palabras y decisiones de Ángel) y la maqueta aprobada
`docs/especificacion/origen/maquetas/acceso.html`, que manda en textos y pantallas. Sustituye lo del
30-nov en lo que choque (`docs/decisiones/2026-11-30-acceso.md`). Rama `acceso`; migraciones 0800–0849.

## 1. Quién entra y cómo

| Grupo | Entra con | Ve |
|---|---|---|
| Médico de base del servicio | Nombre + PIN de 6, o huella/cara | Todo lo del personal (como hoy) |
| Residente (incluye rotante con fecha de fin) | Igual | Igual que hoy |
| Médico de la colegiada (otro servicio, misma unidad) | Igual | Solo el «modo colegiado» de Quirófano; nunca Piso |
| Asistente de la colegiada (enfermería, almacén…) | Igual | Solo calendario de la colegiada y sus compromisos |
| Jefe, suplente, moderador de la colegiada | Cuenta, contraseña y huella (sin cambios) | Jefatura; el moderador, lo que defina Quirófano |

Acceso da la entrada, la identidad y el grupo. El directorio de la colegiada y lo que ve cada grupo
los define Quirófano (contrato en §9).

## 2. Entrada

1. **Una dirección fija por hospital**, con QR para pegar en el servicio. La unidad sale de un
   código que el servidor canjea; nunca se toma tal cual de la URL.
2. **Teléfono recordado:** abre con huella o cara. Respaldo «Usar mi PIN». Tras 30 días sin entrar
   pide PIN. Sin huella ni cara: PIN cada vez que se bloquea (15 min sin uso, como hoy).
3. **Equipo nuevo:** «Entrar con huella o cara» (si su huella está guardada en su cuenta de Apple o
   Google) o nombre + PIN. Queda recordado y avisa al equipo anterior: «¿No fuiste tú? Cerrar ese
   equipo».
4. **Nombre:** en todos los equipos, incluida la computadora del piso, se escribe nombre o apellido;
   con 3 letras salen las coincidencias (sin distinguir acentos ni mayúsculas) con nombre y grupo.
   **Nunca se muestra la lista completa.**
5. **Máximo 2 equipos recordados** por persona. Con 2 ocupados: cerrar uno o «Entrar solo esta vez».
6. **Computadora del piso:** equipo registrado por la jefatura (como hoy). Nombre (punto 4) + el
   mismo PIN; solo médicos de base y residentes. «Terminar» a la vista; se bloquea a los 3 min.
   Nunca recuerda a nadie ni guarda huellas.

## 3. Alta

1. Solo jefe y suplente dan de alta (a la colegiada, quien defina Quirófano).
2. **En bloque:** «Agregar personas» → pegar lista (un nombre por renglón), grupo y fecha de fin
   opcional → vista previa (marca a quien ya está en la plantilla) → «Imprimir hoja de códigos».
   Crea a la persona con lo mínimo; lo demás se completa en Plantilla.
3. **Hoja carta** de tiras recortables: nombre, código de un solo uso, QR, dirección del hospital,
   «Válido hasta…» (7 días) y 3 pasos.
4. **Primer ingreso:** código → «Hola, [nombre]» («No soy yo») → PIN de 6 dos veces → «Tu foto»
   (§6.1) → «Abrir con huella o cara en este teléfono» (Activar / Ahora no) → listo. Estados: código vencido, ya usado.
5. Código vencido: la jefatura genera otro desde el renglón de la persona.

## 4. PIN

1. 6 dígitos. Se rechazan los obvios (repetidos, secuencias, fechas, los más comunes): «Ese PIN es
   fácil de adivinar».
2. Dos personas pueden tener el mismo PIN; se comprueba siempre junto con el nombre.
3. Se cambia en «Mi acceso».
4. **Olvidado, con teléfono recordado:** «Olvidé mi PIN» → huella o cara → PIN nuevo.
5. **Olvidado, sin teléfono:** solo el jefe o el suplente (para la colegiada, el moderador) dan un
   código de 10 minutos y un solo uso desde Jefatura › Accesos («⋯» del renglón), confirmando con su
   huella. No da de alta a nadie. Avisa al afectado («¿No fuiste tú? Cerrar mis accesos») y queda
   registrado. **Descartado:** que lo dé un médico de base u otro compañero.

## 5. Seguridad

1. **Intentos:** 5 fallos pausan ese nombre 10 min; cada tanda siguiente espera más (hasta 1 h). A
   los 10 fallos el PIN se apaga y el dueño crea otro (§4.4 o §4.5).
2. El conteo es por persona (no se reinicia al reabrir la página) y separado para equipos
   desconocidos: **los fallos de un extraño no bloquean el teléfono recordado del dueño** ni su
   huella.
3. **Tope por hospital** de intentos fallidos desde equipos desconocidos, y límite a las búsquedas
   de nombres.
4. **Misma respuesta** («Nombre o PIN incorrectos») y mismo tiempo si el nombre no existe, no tiene
   PIN o el PIN está mal. «Acceso terminado» solo aparece tras un PIN correcto.
5. **Guardado:** el PIN pasa por una clave secreta del servidor antes del hash; una copia de la base
   no basta para sacarlo. La clave vive solo en el servidor, nunca en el repo ni en la base.
6. **Avisos** (dentro de la app por ahora): equipo nuevo, PIN restablecido, PIN apagado por
   intentos. Todo queda en el registro de accesos.
7. Baja o fin de rotación cierran sus equipos y apagan PIN y huellas (como hoy).

## 6. Foto de perfil

1. Cada quien sube la suya en el primer ingreso, tras crear el PIN: «Tomar foto» o «Elegir de mis
   fotos», encuadre dentro del círculo, «Usar esta foto». El encargado no sube fotos.
2. **Obligatoria para residentes** (no terminan el ingreso sin foto). Opcional para médicos de base
   y colegiada («Ahora no»), con recordatorio discreto en «Mi acceso».
3. Sustituye a las iniciales en toda la app. Sin foto, iniciales.
4. La persona la cambia en «Mi acceso». El jefe puede quitarla desde «⋯» en Accesos; al residente se
   le pide otra al volver a entrar.
5. Privada: solo la ve quien ya entró. **Antes del PIN (búsqueda de nombre) siempre iniciales.**
6. En la transición, el mismo paso tras crear el PIN.
7. Técnica: se recorta y reduce en el teléfono antes de subir; archivo privado por unidad y
   servicio; al cambiarla, la anterior deja de servirse. En pruebas, solo imágenes generadas, nunca
   fotos de personas reales.

## 6 bis. Mi acceso (cada usuario)

Foto; cambiar PIN; huella o cara en este equipo; mis equipos (cerrar uno); bloquear ahora; cerrar todos
mis accesos.

## 7. Jefatura › Accesos

Lista con estado por persona (Activo, Falta crear PIN, Código vencido, PIN apagado, Termina rotación
el…), filtro por grupo, contador de la transición, «Agregar personas» y, en «⋯»: nuevo código de
alta, código de 10 min, quitar foto, cerrar equipos, dar de baja. Estado extra: «Falta su foto». Ya no existen «regenerar enlace» ni
«restablecer PIN».

## 8. Transición

Los enlaces personales actuales sirven 30 días desde el estreno. Al abrirlos: «Los enlaces se van a
apagar el [fecha]. Crea tu PIN ahora» → mismo flujo de crear PIN. Después se apagan y las sesiones
sin nombre se cierran. Jefatura ve «N de M ya crearon su PIN» y quiénes faltan.

## 9. Contrato con Quirófano (por cerrar a través de Ángel)

Acceso entrega, para la sesión actual: la persona, su unidad, su **grupo** (médico de base,
residente, médico de la colegiada, asistente de la colegiada, jefe, suplente, moderador) y, para la
colegiada, el servicio al que pertenece. Quirófano decide con eso qué muestra. Pendiente de acordar:
quién captura el directorio de la colegiada y cómo se nombra al moderador.

## 10. Frontera

Sin correo, SMS ni WhatsApp. Sin preguntas de seguridad. Ninguna integración con sistemas del IMSS.
Solo datos ficticios en pruebas y maquetas.
