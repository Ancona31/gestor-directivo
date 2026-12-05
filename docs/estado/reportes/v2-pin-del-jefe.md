# v2 · PIN del jefe

Rama local `v2-pin-del-jefe`, desde `origin/foundation`. Migración **0597**
(`supabase/migrations/0597_pin_del_jefe.sql`); no se editó ninguna anterior. Lo que pidió Ángel
(5 dic) y su origen en `docs/especificacion/origen/pin-del-jefe.md`. Sin push. Solo datos ficticios.

> «Para cuando estoy en la computadora, necesito el PIN del jefe.» · «No me vas a dejar fuera nomás
> porque un pendejo se quiere entrar a mi computadora y me bloquee.»

## Qué quedó

| Pieza | Qué hace |
|---|---|
| `/entrar/verificar` | Tras la contraseña: «Confirmar con huella o cara» (passkey, o el teléfono por QR) y, si la cuenta tiene PIN, «Usar mi PIN». 4 números; se envía solo al cuarto. Si en ese navegador la última vez se confirmó con PIN, abre directo en el campo (cero toques extra: cuatro teclas). |
| Base | Un PIN correcto escribe la misma marca que la passkey en `privado.segundo_factor_sesiones` (mismas 12 h, solo ESA sesión de Auth), ahora con `metodo = 'pin'`, y deja el evento `segundo_factor_pin` con el equipo. `app.jefe()` no cambió. |
| Crear / cambiar / quitar | Configuración › Tu cuenta › «PIN de la computadora» (`/jefatura/mi-pin`). La base lo exige con la sesión verificada **con passkey**; con la de PIN la pantalla ofrece confirmar con la huella o cara ahí mismo. |
| Bloqueo | 5 fallos en un equipo → bloqueado 10 min en ese equipo. Tope de la cuenta: 15 fallos en 24 h (en cualquier equipo) → apagado en todos lados hasta desbloquear con la passkey. |
| Passkey nunca bloqueada | La pantalla bloqueada dice «PIN bloqueado N min · entra con tu teléfono» (cuenta los minutos) y la passkey sigue en esa misma pantalla. |
| Aviso | Al confirmar con la passkey, si hubo intentos sin ver: «Intentaron tu PIN 5 veces en Windows · Chrome a las 14:32» (hora de su unidad), con «Desbloquear mi PIN» (al instante, todos los equipos y el tope), «Cambiar mi PIN» y «Ahora no». En `/jefatura/mi-pin`, los intentos de 30 días por equipo. |
| Recuperación | El código de recuperación del titular (0091) borra también su PIN (disparador en `privado.recuperaciones_usadas`). |

Archivos: `src/lib/servidor/privilegiado/pin-cuenta.ts` (clave de servicio),
`src/lib/servidor/pin-jefe.ts` (acciones), `src/lib/servidor/pin-cuenta-lectura.ts` (lecturas de las
páginas), `src/lib/servidor/confirmar-con.ts` (cookie del último método), `src/lib/acceso/pin-jefe.ts`
(textos puros), `src/lib/acceso/equipo.ts` (nombre del equipo; `MiAcceso` ya lo usa),
`src/app/(publico)/entrar/ConfirmarCuenta.tsx`, `AvisoIntentosPin.tsx`, `verificar/page.tsx`,
`src/app/(personal)/jefatura/mi-pin/`, fila en Configuración.

## Decisiones

1. **Solo llega a la pantalla de PIN quien ya puso la contraseña correcta.** El PIN es el segundo
   factor, no reemplaza la contraseña. Doble cierre: el servidor solo llama a la base si el JWT de
   la sesión (verificado por Supabase con `getClaims`) no es anónimo, trae `session_id` y su `amr`
   dice `password`; la base solo acepta una cuenta ligada a una persona activa (jefe o médico de
   base) no anónima y nunca toma la sesión de Auth de otra cuenta. Una sesión abierta por correo de
   recuperación (amr `recovery`/`otp`) no puede usar el PIN; usa la passkey.
2. **Tabla propia (`privado.pines_cuenta`), no `privado.pines`.** El PIN de dispositivo de un
   médico de base se crea desde su teléfono sin passkey, se escribe en la computadora compartida
   del piso y el titular lo restablece: si fuera también el segundo factor de su cuenta de
   suplente, cualquiera de esas tres vías daría la jefatura. El titular y el suplente tienen cada
   uno el suyo (por persona).
3. **«Equipo» = cookie httpOnly `gd_equipo`** (32 bytes al azar, 400 días; la base solo guarda su
   SHA-256). La cuenta del jefe no tiene sesión de dispositivo; la sesión de Auth no sirve de
   clave porque se renueva con cada contraseña. La cookie se puede borrar: por eso el **tope de la
   cuenta** (15/24 h), que es la barrera real contra la fuerza bruta. Con eso, 10 000 PIN posibles
   a 15 por día = más de un año y medio para probar la mitad, y Ángel lo ve en el aviso.
4. **Con PIN no se hace lo que solo da la passkey:** cambiar/quitar/desbloquear el PIN, ver los
   intentos, registrar otra passkey (`passkeys.ts`) y crear la cuenta del suplente
   (`crearInstalacionSuplente`). Sin eso, un PIN visto por encima del hombro se volvería acceso
   permanente. El resto de la jefatura (12 h) sí funciona con PIN: es lo que pidió.
5. **Una sesión ya verificada con passkey no baja a PIN**; una de PIN sube a passkey al confirmar
   con la huella (así se cambia el PIN sin salir).
6. **La pantalla decide tras la passkey**: confirmar con passkey refresca `/entrar/verificar`, que
   muestra el aviso de intentos o manda a donde iba. (Hacerlo en el cliente no sirve: la acción de
   la passkey escribe una cookie y Next refresca la página, que redirigía antes del aviso.)
7. Freno extra por IP (30 PIN cada 15 min): cada intento cuesta un bcrypt en la base.

## Riesgos de seguridad

- **Quien sabe la contraseña y ve el PIN** (por encima del hombro en la computadora) entra 12 h
  como jefe en cualquier navegador. Es el costo de no sacar el teléfono; lo acotan las 12 h, que con
  PIN no puede cambiar el PIN ni registrar passkeys ni crear cuentas, y los eventos `segundo_factor_pin`
  con el equipo. Ángel puede quitar el PIN cuando quiera.
- **PIN de 4 números**: el tope de la cuenta hace inviable la fuerza bruta en línea; no hay forma
  fuera de línea (solo bcrypt costo 10 en `privado`, que ningún rol de la app lee).
- **Bloqueo como molestia** (alguien con la contraseña bloquea el PIN a propósito): no deja fuera a
  Ángel, la passkey sigue; pero si alguien tiene su contraseña, debe cambiarla. El aviso lo dice.
- La cookie del equipo y el nombre del equipo (del navegador) los controla el cliente: solo sirven
  para contar y para que Ángel reconozca dónde pasó; el texto se muestra como texto.
- `pin_cuenta_*` son de `service_role`; ningún id viene del cliente (inventario actualizado en
  `docs/propuestas/multiunidad-auditoria-app.md` §3).

## ¿Cada cuánto se le pide hoy la verificación al jefe en la computadora? (punto 5)

- **Al entrar** (cada sesión de Auth nueva, es decir, cada vez que pone su contraseña) y
  **cada 12 h desde que confirmó, aunque esté a media sesión.** `app.jefe()` exige que ESA sesión
  se haya confirmado en las últimas 12 h; la ventana no se renueva con el uso. La sesión de Supabase
  no vence (sin `timebox` ni inactividad en `config.toml`; cookies de 400 días), así que cerrar el
  navegador no la pide otra vez: lo que la vuelve a pedir es el reloj de 12 h.
- **Lo que encontré de más (no lo cambié):**
  1. Al cumplirse las 12 h a media jornada, el proxy lo manda a `/entrar/verificar` en las
     pantallas de la jefatura, pero **en las del piso (/censo, /hoy, /pendientes) lo manda a
     `/sin-acceso`** («necesitas el enlace vigente de tu servicio»), porque esa rama del proxy
     (`src/proxy.ts`, «Revocada, vencida…») solo conoce sesiones de dispositivo. Debería mandarlo a
     confirmar como en la jefatura.
  2. Una acción del servidor en vuelo justo al vencer las 12 h no se redirige (a propósito) y
     falla por permisos con un error genérico.
  3. Las 12 h fijas (no por inactividad) hacen que si confirma a las 07:00, a las 19:00 se la vuelva
     a pedir aunque esté trabajando. Con el PIN ahora son cuatro teclas, pero vale preguntarle si
     prefiere «12 h sin usarla».

## Pruebas

- SQL `supabase/tests/597_pin_del_jefe.sql`: dos unidades; nadie de la app ejecuta las funciones ni
  lee las tablas; crear el PIN exige passkey (con PIN no); bcrypt; sin contraseña no hay PIN
  (anónimo, cuenta sin ligar, sin sesión, equipo inválido, sesión de otra cuenta); PIN correcto →
  `app.jefe()` en esa sesión y no en otra; 5 fallos → bloqueado (ni el correcto pasa), otro equipo
  sigue, la passkey sigue, intentos/visto/desbloquear; tope de 15 en equipos distintos → apagado en
  todos, la passkey sigue y cambiar el PIN lo enciende; la vecina no ve eventos, intentos ni PIN de
  la otra y lo suyo no la toca; la recuperación borra el PIN. 999 con las funciones nuevas.
- Vitest `src/lib/acceso/pin-jefe.test.ts` (textos, minutos, `amr`, hora en la zona de la unidad).
- E2E `e2e/pin-del-jefe.spec.ts`: sin contraseña no hay PIN; registra passkey y crea el PIN; entra
  con «Usar mi PIN»; con PIN no cambia el PIN; la pantalla abre en el PIN; 5 PIN malos → «PIN
  bloqueado 10 min · entra con tu teléfono», recargar no lo quita y la passkey sigue; con la
  passkey, el aviso «Intentaron tu PIN 5 veces en … a las HH:MM» y «Desbloquear mi PIN»; el PIN
  vuelve a servir en ese equipo.

Verificación: ver el resumen al final de este reporte.

## Preguntas abiertas para Ángel

1. ¿Rechazar los PIN obvios (0000, 1234, 1111)? Hoy, como el de residentes, se acepta cualquiera.
2. ¿Las 12 h del segundo factor por inactividad en lugar de fijas? (punto 5.3)
3. ¿Arreglamos que a las 12 h en las pantallas del piso lo mande a confirmar y no a «sin acceso»?
4. ¿El suplente también debe poder usar PIN? Hoy sí (cada quien el suyo); el titular no lo ve ni lo
   restablece: el suplente lo maneja con su propia passkey.

## Verificación (tras mezclar `origin/foundation` con 0595)

Numeración: la migración y su prueba pasaron de 0594 a **0597** por indicación del coordinador
(0595 aviso de asignados y 0596 reporte del piso suben antes).

- `npm run lint`, `npm run tipos`, `npm run formato:verificar`, `BASE_REF=origin/develop npm run
  verificar`, `npm run tipos:bd:verificar`: en verde.
- `npm run pruebas`: 123 archivos, 1370 pruebas en verde.
- `npm run build`: en verde.
- `npm run bd:todo` (Postgres 16 propio, `BD_LOCAL=gd_pinjefe`): todas en verde, 597 y 999 incluidas.
- `scripts/bd-reloj.sh "2026-12-05 07:05" "2026-12-05 00:10" "2026-12-31 23:50"`: las tres en verde.
- `scripts/probar-demo.sh`: en verde.
- E2E completo en modo CI (`CI=1`, build + `next start`, `--trace off`) antes de la última mezcla:
  461 pasaron, 0 fallaron, 3 inestables que pasaron al reintentar (columnas-tipo-hospital 390,
  pase-de-visita 390 y 1280; no tocan el acceso). El resultado después de la mezcla va abajo.
- E2E completo en modo CI después de la mezcla (HEAD con 0595): 465 pasaron, 0 fallaron, 1
  inestable que pasó al reintentar (impresion-fiable, censo 390; no toca el acceso), 130 omitidas.
