# Acceso — especificación (9 dic 2026; al día con lo construido el 10 dic)

Fuente: `docs/especificacion/origen/acceso.md` (palabras y decisiones de Ángel) y las maquetas
aprobadas `docs/especificacion/origen/maquetas/acceso.html` y `acceso-telegram.html` (esta manda en
códigos, teléfono, envío y proveedores), que mandan en textos y pantallas. Sustituye lo del 30-nov en
lo que choque (`docs/decisiones/2026-11-30-acceso.md`). Rama `acceso`; migraciones 0800–0849 (hoy
hasta 0826). Detalle técnico: `docs/propuestas/acceso-plan-tecnico.md` §9.

## 1. Quién entra y cómo

**Regla del jefe (10 dic): todos los usuarios entran igual.** Un solo flujo de entrada, un PIN de
**6** números y códigos de un solo uso de **4** números para todos los grupos. Las únicas diferencias
aprobadas son las tres de §1.1.

El PIN de la **cuenta del jefe** (Jefatura › Mi PIN, en lugar de la huella o cara en la computadora)
es otro y no cambia esta regla: **4 o 6** números (10 dic, tarde; 0821). El de 4 que ya tiene sigue
sirviendo y nadie lo obliga a cambiarlo; al crearlo o cambiarlo elige 4 o 6. Al entrar se envía solo
al último número: el servidor dice cuántos tiene el guardado (solo el largo, después de la contraseña).

| Grupo | Entra con | Ve |
|---|---|---|
| Médico de base del servicio | Nombre + PIN de 6, o huella/cara | Todo lo del personal (como hoy) |
| Residente (incluye rotante con fecha de fin) | Igual | Igual que hoy |
| Médico de la colegiada (otro servicio, misma unidad) | Igual | Solo el «modo colegiado» de Quirófano; nunca Piso |
| Asistente de la colegiada (enfermería, almacén…) | Igual | Solo calendario de la colegiada y sus compromisos |
| Proveedor de material (empresa externa) | Igual | Solo su página de solicitudes de material (`/proveedor`, la llena Quirófano); nunca Piso ni la colegiada |
| Jefe, suplente, moderador de la colegiada | Cuenta, contraseña y huella | Jefatura; el moderador, `/colegiada` |

Acceso da la entrada, la identidad y el grupo. Lo que ve cada grupo lo define Quirófano (§9).

### 1.1 Las tres diferencias aprobadas

1. **Cuenta con contraseña** (y huella) para jefe, suplente y moderador de la colegiada.
2. **Foto:** obligatoria para residentes, opcional para médicos de base; **sin foto** la colegiada y
   los proveedores.
3. **PIN anterior de 4** de quien aún entra con su enlace viejo: sirve 30 días en su teléfono de
   siempre (y en la computadora del piso, como estaba) mientras crea el de 6 (decisión «1A», 10 dic).

Consecuencia, no variante: quien no usa Piso (colegiada y proveedores) no tiene computadora del piso,
así que sus textos del PIN dicen «Con él entras en un equipo nuevo» sin «y en la computadora del
piso» (bienvenida y Mi acceso).

## 2. Entrada

1. **Una dirección fija por hospital** (`/h/<código>`), con QR para pegar en el servicio. La unidad
   sale de un código que el servidor canjea; nunca se toma tal cual de la URL.
2. **Teléfono recordado:** abre con huella o cara. Respaldo «Usar mi PIN». Tras 30 días sin entrar
   pide PIN. Sin huella ni cara: PIN cada vez que se bloquea (15 min sin uso, como hoy).
3. **Equipo nuevo:** «Entrar con huella o cara» (si su huella está guardada en su cuenta de Apple o
   Google) o nombre + PIN. Queda recordado y avisa al equipo anterior: «¿No fuiste tú? Cerrar ese
   equipo».
4. **Nombre:** en todos los equipos, incluida la computadora del piso, se escribe nombre o apellido;
   con 3 letras salen las coincidencias (sin distinguir acentos ni mayúsculas) con nombre y grupo
   («Proveedor · empresa» para un proveedor). **Nunca se muestra la lista completa.**
5. **Máximo 2 equipos recordados** por persona (parámetro del servicio). Con 2 ocupados: cerrar uno
   o «Entrar solo esta vez».
6. **Computadora del piso:** equipo registrado por la jefatura. Nombre (punto 4) + el mismo PIN; solo
   médicos de base y residentes. «Terminar» a la vista; se bloquea a los 3 min. Nunca recuerda a
   nadie ni guarda huellas.
7. **«Tengo un código»:** primero el nombre (punto 4), luego el código de 4 números. Desde el QR de
   la hoja, la persona y su código llegan en el fragmento de la dirección (nunca al servidor ni a sus
   registros) y la pantalla abre directo en «Hola, [nombre]».

## 3. Alta y códigos

1. Dan de alta el jefe y el suplente (médicos de base, residentes y proveedores) y el moderador (su
   colegiada).
2. **Formulario por persona** (objeción del jefe: nunca nombre y teléfono en un mismo texto): un
   renglón por persona con su nombre y su teléfono en casillas separadas, revisado al escribir (10
   números exactos, sin repetidos; «Faltan 2 números.», «Mismo teléfono que…»). No deja avanzar con un
   teléfono mal escrito. «Pegar una lista de nombres» solo pega nombres. Luego **«Revisa antes de
   enviar»** (nombre y teléfono en grande; quien ya está, marcado y no se agrega), **«Enviando
   códigos…»** y el **resultado**: «Entregados» y «Faltan por entregar» (con el motivo: sin
   Telegram, sin teléfono…), «Compartir» por persona, «Intentar de nuevo por Telegram» si Telegram no
   respondió e «Imprimir hoja (N)» solo de los que faltan. Arriba de las personas, los campos de toda
   la lista: grupo y «Termina el» (personal), empresa (proveedores) o grupo y servicio de origen
   (colegiada).
3. **Códigos de un solo uso de 4 números** («0000», sin espacio; decisión del jefe del 10 dic: «no
   quiero códigos largos»): el de **alta** (7 días) y el de **PIN nuevo** (10 minutos). Lo que los
   protege: **atados a la persona** (se elige el nombre primero y el código solo se compara con los de
   ella), **anulados al quinto fallo** («Código anulado: mándale otro»), un solo uso, vencimiento y
   frenos por equipo, unidad e IP. Se evitan los triviales (0000, 1234, años…).
4. **Envío por Telegram** (servicio de códigos «Gateway», por acción directa de quien da de alta; sin
   bot ni cuenta personal): a quien tenga teléfono le llega su código. Si Telegram no está
   configurado, no se envía nada: el botón dice «Agregar» y todo queda en «Faltan por entregar».
5. **Compartir a mano:** el menú de compartir del teléfono (o «Copiar mensaje» en computadora) con el
   mensaje completo: dirección del hospital, pasos y código. Al volver, «¿Le enviaste su código a…?»
   lo marca como entregado.
6. **Hoja impresa** (respaldo): carta, una tira por persona con su nombre, su código, el QR, la
   dirección, «Válido hasta…» y 3 pasos.
7. **Primer ingreso:** código → «Hola, [nombre]» («No soy yo») → PIN de 6 dos veces → «Tu foto»
   (§6, si le toca) → «Abrir con huella o cara en este teléfono» → listo.
8. **Quien aún no crea su PIN:** desde su renglón, «Mandar otro código de alta» (el anterior deja de
   servir), y en el contador, **«Entregar códigos a los N que faltan»**: tras «Se mandará un código
   nuevo a N personas; su código anterior deja de servir.», un código nuevo a cada quien del personal
   sin PIN, por Telegram a quien tenga teléfono, y la misma hoja de resultado (compartir por persona,
   «Imprimir hoja (N)»). Quiénes son lo decide el servidor, no el navegador.

## 4. PIN

1. **6 dígitos, definitivo para todos** («Todos los pines deben de quedar de 6», 10 dic). Se rechazan
   los obvios (repetidos, secuencias, fechas, los más comunes): «Ese PIN es fácil de adivinar».
2. Dos personas pueden tener el mismo PIN; se comprueba siempre junto con el nombre.
3. Se cambia en «Mi acceso».
4. **Olvidado, con teléfono recordado:** «Olvidé mi PIN» → huella o cara → PIN nuevo.
5. **Olvidado, sin teléfono:** solo el jefe o el suplente (a la colegiada, el moderador) le mandan
   un código de PIN nuevo (10 minutos, un solo uso) desde «⋯», confirmando con su huella; le llega
   por Telegram o se lo comparte. «Código enviado…» con su cuenta regresiva, «No le llegó: ver el
   código» y «Anular este código». No da de alta a nadie. Avisa al afectado («¿No fuiste tú? Cerrar mis
   accesos») y queda registrado. **Descartado:** que lo dé un médico de base u otro compañero.

## 5. Seguridad

1. **Intentos:** 5 fallos pausan ese nombre 10 min; cada tanda siguiente espera más (hasta 1 h). A
   los 10 fallos el PIN se apaga y el dueño crea otro (§4.4 o §4.5). Los fallos de un código se cuentan
   **durante toda su vida** (sin reinicio diario, 0824): al quinto, ese código se anula (aviso a la
   jefatura y, si tiene un equipo abierto, a la persona). Tope diario por hospital: al llegar a 30
   códigos equivocados en el día, aviso urgente a la jefatura (solo avisa).
2. El conteo es por persona y separado para equipos desconocidos: **los fallos de un extraño no
   bloquean el teléfono recordado del dueño** ni su huella.
3. **Tope por hospital** de intentos fallidos desde equipos desconocidos, y límite a las búsquedas
   de nombres (200 cada 2 min por IP y hospital, ventana deslizante: si alguien la agota, el resto
   espera un minuto, no el resto del día; el de cada equipo está en la base; la búsqueda solo da
   nombre, grupo y servicio o empresa). El freno por IP del servidor cuenta **solo los fallos** del
   PIN y del código, y aparte los **comprobados** (había un PIN o un código vigente de esa persona:
   150 y 100 cada 15 min) de los que no (refs inventadas, gente sin PIN: 600 cada 15 min); nunca los
   «ok», «en espera», «pausado» ni «apagado». Antes de cualquier freno se comprueba que el hospital
   existe (si no, nada se escribe). En una **red de confianza** todos esos máximos son 10 veces
   mayores. Si un freno se llena, la jefatura recibe un aviso (uno al día). Sin la IP del cliente en
   producción no se entra con PIN ni con código («problema del servidor»); en local y en pruebas sí.
   **Freno de la entrada con PIN** (0825 y 0828, cuarta y quinta auditoría; la matriz de escenarios
   que lo decide está en `supabase/tests/825_acceso_frenos_escenarios.sql` y
   `828_acceso_frenos_confianza.sql`). Una «red» es una IP (IPv6: su /48; una IPv4 dentro de IPv6 es
   esa IPv4); el teléfono de siempre de la persona no es una red.
   - **Red de confianza** (0828): una red por la que en los últimos 7 días entraron bien al menos 5
     personas distintas del hospital (IPv6: su /64). La del hospital lo es desde el primer relevo o
     las primeras altas con código; la de un atacante no, sin las credenciales de 5 personas. Sin IP
     nunca hay confianza.
   - **Pareja (persona, red), en todas partes:** 4 intentos al momento; el 5.º también, y luego a
     las 2 h, 8 h y 24 h. Entre tanto, «en espera», sin comprobar nada. Un PIN nuevo deja sin efecto
     las parejas anteriores.
   - **Pausa y apagado** (5 y 10 fallos): desde un equipo que no es suyo un fallo cuenta solo
     mientras la persona lleve menos de 4 desde su último acierto. **Nadie pausa ni apaga el PIN de
     otro**; la pausa y el apagado quedan para sus propios equipos. Una red que juntó 10 contados en
     7 días está «barrida»: lo suyo ya no cuenta para nadie; ahí se entra igual.
   - **En una red de confianza** no hay más límite que la pareja: un atacante que agota todo desde
     fuera no deja esperando a nadie del relevo.
   - **Fuera de ella, techo diario del hospital:** 30 fallos contados y 100 sin contar en 24 h (y 10
     sin contar por persona). Pasado el techo, desde esas redes «en espera» hasta que haya lugar
     (aviso urgente a la jefatura; con el de la persona, aviso con su nombre). En la red del
     hospital, en el teléfono de siempre y con la huella todo sigue igual. Desde fuera se comprueban
     a lo más 130 PIN por hospital y día, sean cuantas sean las redes (≈ 3 900 al mes).
   - **Escenarios medidos** (828, quinta auditoría): un atacante con 3 IP y 1 500 peticiones agota el
     día con 130 PIN comprobados; el relevo de 150 (37 errores: 13 personas una vez, 6 dos y 4 tres)
     entra completo en la red del hospital; la víctima con un error de dedo entra al segundo; 10 IP
     y 12 cookies sin IP contra una persona: ni pausa ni apagado; 75 IP en 3 horas: el tope del
     hospital no se dispara (30 contados); 300 refs inventadas: ninguna «comprobada»; muchos
     orígenes contra 10 personas en 3 días: 1 IP 90, 3 IP 238, 20 IP 340, 360 IP 340 PIN comprobados
     (el techo de la persona manda); un insider en la red de confianza, 90 (la escalera); el primer
     relevo de un hospital nuevo entra y deja su red de confianza. Antes (825): relevo de 150 con 26
     errores; insider con refs falsas; quien está en pausa no frena a nadie; la víctima elegida entra
     a la primera desde el hospital; barrido de 30 días acotado; el tope del hospital no se dispara.
   «Quitar pausa» de la jefatura (y «Quitar la espera del PIN» del moderador, con su colegiada) y
   un PIN nuevo limpian los frenos. La dirección del hospital es al azar (12 símbolos, ~59 bits;
   0822) y se cambia a lo más una vez al día (la siembra no cuenta).
   **Pendiente** (quinta auditoría, preexistente): el código de alta se anula a los 5 fallos de
   quien sea (alguien que conoce el nombre puede anular el código de otro; la jefatura recibe aviso
   y manda otro). Se deja así hasta decidir con Ángel si el código de alta debe tener escalera por
   red como el PIN.
4. **Misma respuesta** y mismo tiempo si el nombre no existe, no tiene PIN o el PIN está mal.
5. **Guardado:** el PIN y los códigos pasan por una clave secreta del servidor (pimienta) antes del
   hash; una copia de la base no basta para sacarlos. La clave vive solo en el servidor.
6. **Teléfono:** solo lo captura y lo ve completo la jefatura (o el moderador, su colegiada), en la
   ficha; en listas y menús va tapado («···· 0177»). La persona no lo cambia en «Mi acceso». Único
   entre las personas activas del servicio. En la bitácora de envíos nunca va el código ni el
   teléfono (solo sus 4 últimos números); nunca se registran en los logs.
7. **Avisos** (dentro de la app por ahora): equipo nuevo, PIN restablecido, PIN apagado, código
   anulado por intentos. Todo queda en el registro de accesos.
8. Baja o fin de rotación cierran sus equipos y apagan PIN y huellas.

## 6. Foto de perfil

1. Cada quien sube la suya en el primer ingreso, tras crear el PIN: «Tomar foto» o «Elegir de mis
   fotos», encuadre dentro del círculo, «Usar esta foto». El encargado no sube fotos.
2. **Obligatoria para residentes**; opcional para médicos de base («Ahora no»), con recordatorio
   discreto en «Mi acceso». **Sin foto** la colegiada y los proveedores (§1.1).
3. Sustituye a las iniciales en toda la app. Sin foto, iniciales (sin el tratamiento: «Lic. Pablo
   Representante Demo» → «PD»).
4. La persona la cambia en «Mi acceso». El jefe puede quitarla desde «⋯» en Accesos; al residente se
   le pide otra al volver a entrar.
5. Privada: solo la ve quien ya entró. **Antes del PIN (búsqueda de nombre) siempre iniciales.**
6. Técnica: se recorta y reduce en el teléfono antes de subir; archivo privado por unidad y
   servicio. En pruebas, solo imágenes generadas.

## 6 bis. Mi acceso (cada usuario)

Foto (si le toca); cambiar PIN; huella o cara en este equipo; mis equipos (cerrar uno); bloquear
ahora; cerrar todos mis accesos. El proveedor vuelve a `/proveedor` y no tiene «Tema».

## 7. Jefatura › Accesos

1. **Personal:** lista con estado por persona (Activo, Falta crear PIN, Código vencido, Código
   anulado: mándale otro, PIN apagado, Termina rotación el…, Falta su foto) y, donde iba «Código
   hasta el…», cómo va la entrega («Entregado por Telegram · 10:42», «Falta entregar su código»);
   filtro por grupo y búsqueda; contador «N de M ya crearon su PIN» con «Entregar códigos a los N que
   faltan» (§3.8); «Agregar personas».
2. **«⋯» y ficha:** «Mandar otro código de alta» o «Mandar código para crear PIN nuevo», «Teléfono:
   ···· 0177» (completo solo en la ficha), «Cambiar fecha de fin», «Cerrar sus equipos», «Anular su
   código», «Ver sus equipos», «Quitar foto», «Dar de baja».
3. **Proveedores** (maqueta acceso-telegram.html, 9A–9B): en su propia lista **debajo del personal**;
   no cuentan en «N de M» ni entran en los filtros. Renglón con nombre, empresa, estado y entrega
   (los mismos estados que el personal). Vacío: «Aún no hay proveedores con acceso.» Pie: «Solo ven
   su página de solicitudes de material. No ven Piso ni la colegiada.» **«Agregar proveedores»:** la
   empresa arriba, la misma para toda la lista, con las que ya existen sugeridas al escribir (al
   elegir una se conserva su referencia de Quirófano), y el mismo formulario por persona, revisión y
   resultado. Su «⋯» es el mismo del personal más **«Cambiar datos»** (nombre y empresa: «Verá las
   solicitudes de material de esa empresa.») y «Dar de baja» («Lo que confirmó se conserva.»). Sin
   foto. Los dan de alta y de baja solo el jefe y el suplente.
4. **Dispositivos:** las sesiones de cada quien, con su nombre (el proveedor, «Proveedor · empresa»).
5. Ya no existen «regenerar enlace» ni «restablecer PIN».

## 8. Transición

Los enlaces personales actuales sirven 30 días desde que la primera persona del servicio entra con
su código o su PIN nuevo (0823); hasta entonces, sin fecha tope (Ángel, 11 dic). Al abrirlos: «Los enlaces se van a
apagar el [fecha]. Crea tu PIN ahora» → mismo flujo de crear PIN. Mientras tanto, el PIN anterior de
4 sigue sirviendo (§1.1). Después se apagan y las sesiones sin nombre se cierran. Jefatura ve «N de M
ya crearon su PIN» y quiénes faltan.

## 9. Contrato con Quirófano

Acceso entrega, para la sesión actual (`app.contexto_acceso()`): la persona, su unidad, su **grupo**
(médico de base, residente, médico o asistente de la colegiada, proveedor, jefe, suplente,
moderador), el servicio de origen de la colegiada y, para la colegiada y el proveedor, la
`referencia` uuid de Quirófano (y la empresa del proveedor). El proveedor aterriza en `/proveedor`,
con el hueco `[data-reservado-quirofano]`. Firmas: plan técnico §9 y §9.2.

## 10. Frontera

Sin correo, SMS ni WhatsApp; los códigos salen por el servicio de códigos de Telegram (Gateway),
nunca por un bot ni por una cuenta personal, y siempre por acción directa de la jefatura o el
moderador. Sin preguntas de seguridad. Ninguna integración con sistemas del IMSS. Solo datos
ficticios en pruebas y maquetas.

## 11. Para ponerlo en producción

Regla del jefe (10 dic, noche): nada del acceso depende de un paso que alguien pueda olvidar. Lo que
vive en la base se hace solo; lo que por seguridad vive fuera se **comprueba al desplegar**
(`/api/salud` responde 503 solo ante faltas comprobadas, y `npm run humo` falla diciendo qué falta;
si Supabase no responde a tiempo, es una advertencia con 200) y **Jefatura › Accesos lo dice en
rojo**. Lista completa y en orden: `docs/operacion/primer-arranque.md`.

1. **`ACCESO_PIMIENTA`** en el servidor (Vercel), larga y aleatoria; nunca en el repo ni en la base.
   Rotarla: ver `.env.example`. Se comprueba (falta o mal escrita). Si la que está no es con la que se
   guardaron los PIN o los códigos, **no es un intento fallido**: la base responde «configuracion», no
   cuenta, no pausa ni apaga, avisa a la jefatura y la persona ve «La entrada con PIN no está disponible
   por un problema del servidor. Avisa a tu jefatura.» (0824).
2. **Inicios anónimos encendidos** en Supabase Auth (cada entrada abre una sesión anónima). Se
   comprueba con `/auth/v1/settings`, sin crear usuarios.
3. **Límite de inicios anónimos por hora** (Supabase › Authentication › Rate Limits): la app los abre
   desde el servidor, así que Supabase los cuenta contra la IP de Vercel, como un tope de todo el
   hospital. Recomendado 1000 por hora (local: 300 en `supabase/config.toml`). No se puede leer desde
   la app; cuando Supabase responde 429, la persona ve «Hay demasiadas entradas en este momento.
   Espera un minuto e inténtalo de nuevo.», queda en la bitácora y Jefatura › Accesos lo muestra en
   rojo con qué ajustar.
4. **`pg_cron` con `app.mantener_accesos()` programada** (0083). Se comprueba (`app.salud_acceso()`,
   0826).
5. **`TELEGRAM_GATEWAY_TOKEN`** (opcional): cuenta en Telegram Gateway a nombre del servicio, con saldo
   (0.01 USD por código entregado); cada persona debe haber dado su número sabiendo que es para su
   acceso. Sin él, todo funciona con «Compartir» y la hoja.
6. **Dirección del hospital:** ya no se pone a mano. Cada unidad nace con la suya, al azar, en la misma
   transacción (0822); el jefe titular la cambia en Jefatura › Accesos si se filtra.
7. **Plazo de los enlaces anteriores:** ya no se fija a mano. Empieza solo (30 días) cuando la primera
   persona del servicio entra con su código o su PIN (0823); mientras no, los enlaces siguen sirviendo
   **sin fecha tope** («Déjalos sin fecha tope», Ángel, 11 dic) y Jefatura › Accesos lo avisa. Descartado:
   un corte fijo pase lo que pase.
