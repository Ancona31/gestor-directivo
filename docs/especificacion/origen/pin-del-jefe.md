# PIN del jefe (5 dic 2026)

Lo que Ángel pidió el 5 de diciembre al usar la jefatura en la computadora, y cómo quedó. Construido
en la migración 0597 (`supabase/migrations/0597_pin_del_jefe.sql`).
Reporte: `docs/estado/reportes/v2-pin-del-jefe.md`.

## Lo que dijo

- [Ángel] «Es demasiado molesto tener que estar corroborando en la computadora así con el
  teléfono, tener que sacarlo y ponerle, escanear el QR, o sea, está chingón, pues, pero, o sea,
  para cuando estoy en la computadora, necesito el PIN del jefe, pues, y eso todavía no hay.»
- [Ángel] «PIN de 4 dígitos como residentes. Y ahora, si bloqueo el PIN, debe haber alguna forma de
  restablecerlo para mí. O sea, no me vas a dejar fuera nomás porque un pendejo se quiere entrar a
  mi computadora y me bloquee. Debe haber alguna otra forma.»

## Lo que se construyó

**Entrar con el PIN**
- [Aceptada] En la pantalla «Confirma que eres tú» (después de la contraseña), además de «Confirmar
  con huella o cara» (passkey, o el teléfono por QR en una computadora sin passkey propia), «Usar mi
  PIN»: 4 números, se envía solo al cuarto (en la computadora, cuatro teclas y listo).
- [Aceptada] Un PIN correcto da el segundo factor a ESA sesión igual que la passkey: las mismas
  12 h. Queda en los eventos de acceso que fue por PIN (`segundo_factor_pin`, con el equipo).
- [Claude] La pantalla recuerda con qué se confirmó la última vez en ese navegador: si fue con el
  PIN, abre directo en el PIN (cero toques extra); si fue con la passkey, el PIN está a un toque.
- [Claude] El PIN solo lo puede usar quien ya entró con su contraseña: el servidor comprueba que la
  sesión no es anónima y que se abrió con contraseña (claim `amr`), y la base que la cuenta está
  ligada a una persona activa. Sin contraseña no hay pantalla de PIN.

**Crear o cambiar el PIN**
- [Aceptada] Solo con la sesión confirmada CON PASSKEY (no con PIN), en Configuración › Tu cuenta ›
  «PIN de la computadora» (`/jefatura/mi-pin`). Con el PIN, esa pantalla ofrece confirmar con la
  huella o cara ahí mismo. Ahí también se quita.
- [Aceptada] El jefe titular y el suplente tienen cada uno el suyo (es de la cuenta de cada quien).
- [Claude] Va aparte del PIN de residentes (`privado.pines`): el PIN de dispositivo de un médico de
  base se crea desde su teléfono sin passkey, se usa en la computadora del piso y el titular lo
  restablece; no puede valer como segundo factor de su cuenta de suplente. Solo bcrypt; nunca en
  claro ni en la bitácora.
- [Claude] Con el PIN tampoco se registra otra passkey ni se crea la cuenta del suplente: eso pide
  la passkey (si no, un PIN visto por encima del hombro daría acceso permanente).

**Bloqueo que no lo deja fuera** (su exigencia)
- [Aceptada] 5 fallos en un equipo → el PIN queda bloqueado 10 min en ese equipo (como el de
  residentes). El equipo es una cookie propia del navegador (httpOnly).
- [Claude] Tope de toda la cuenta contra quien borre la cookie o pruebe desde muchos equipos: 15
  fallos en 24 h → el PIN se apaga en todos lados hasta que entre con la passkey y lo desbloquee.
- [Aceptada] **El bloqueo del PIN nunca bloquea la passkey.** La pantalla bloqueada dice «PIN
  bloqueado N min · entra con tu teléfono» y «Confirmar con huella o cara» sigue ahí mismo.
- [Aceptada] Al confirmar con la passkey ve el aviso «Intentaron tu PIN N veces en <equipo> a las
  HH:MM» (hora de su unidad), con «Desbloquear mi PIN» (al instante, en todos sus equipos),
  «Cambiar mi PIN» y «Ahora no». En «PIN de la computadora» ve los intentos de 30 días.
- [Claude] La recuperación de emergencia del titular (código de un solo uso, 0091) borra también
  su PIN.

## Lo que no se habló (el 5 dic) y se decidió el 6 dic

- Si el PIN debería rechazar los obvios (0000, 1234). → [Aceptada, 6 dic] Rechazarlos al crear o
  cambiar; el vigente sigue valiendo. [Claude] La lista (408 de 10 000, años incluidos) en
  `docs/estado/reportes/p2-pin-del-jefe-ajustes.md`. El PIN de residentes no cambia.
- Si las 12 h del segundo factor deberían contar desde el último uso en lugar de desde que se
  confirmó. → [Aceptada, 6 dic] Desde el último uso; al vencer, a confirmar (con el PIN si así
  confirmó) en vez de «sin acceso». [Claude] Tope absoluto de 7 días desde la confirmación y
  confirmar a media pantalla sin perder lo escrito. Migración 0603.
- [Aceptada, 6 dic] Renglón «PIN de la computadora» siempre visible, explicando qué falta.
