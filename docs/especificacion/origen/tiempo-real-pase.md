# Pase de visita en vivo y candado contra el doble trabajo

Ángel lo pidió el 4 de diciembre de 2026, después de probar el pase de visita con otras personas y
otros aparatos. Este documento guarda lo que pidió y lo que se construyó con ello (rama
`u4-tiempo-real-pase`, migraciones 0590 y 0591). Las etiquetas indican de dónde sale cada punto:

- **[Ángel]**: lo dijo él (entre comillas, sus palabras).
- **[Aceptada]**: lo propuso el orquestador al encargarlo, y no contradice a Ángel.
- **[Claude]**: una decisión del escritor al construirlo.
- **[No se habló]**: queda abierto.

## Lo que dijo

[Ángel] «Estuve usando el pase de visita con otros dispositivos y con otras personas. Mientras el
jefe marca pendientes, a los demás no les aparece, y el pase de visita es muy dinámico. Tendría que
actualizarse solo en todos los dispositivos que estén viendo esa pantalla. Si el jefe marca 3
pendientes, quita 3, agrega 2, los demás se quedan con los pendientes viejos. Inclusive pueden
seleccionar “yo voy por ese pendiente” cuando el jefe ya lo cerró. Es de las partes sensibles del
flujo de todo el piso: donde se valoran todos los pendientes en la mañana y se dan las mayores
decisiones del día.»

[Ángel] Sobre dos personas haciendo lo mismo: «con un piso de 50 pacientes va a ser un desmadre».

## Decisión de alcance

- [Ángel] **Etapa 1**: solo el pase de visita (`/hoy/pase`), en teléfono y computadora.
- [Ángel] **Etapa 2**: llevarlo a modo pendientes (y a Pendientes de hoy). No se conecta todavía:
  queda listo el gancho reutilizable para hacerlo.

## Puntos

**Que se actualice solo**
- [Ángel] Lo que otra persona del servicio cambia aparece solo en todos los aparatos que tienen el
  pase abierto.
- [Aceptada] En 1–2 segundos.
- [Aceptada] Sin mover a nadie: no cambia de paciente, no pierde el desplazamiento de la tarjeta, no
  cierra hojas ni embudos abiertos, no borra lo que se está escribiendo y no reacomoda el carril bajo
  el dedo. Respeta la lista congelada de «Faltan de ver» y el arreglo del carril de t5.
- [Aceptada] El canal en vivo es solo una SEÑAL («algo cambió en tu servicio»): los datos llegan por
  el camino de siempre, con los permisos de siempre.
- [Aceptada] Ráfagas juntas (300–500 ms), reconexión sola y, si el canal no está, un sondeo de
  respaldo.
- [Aceptada] Un aviso discreto «Sin conexión en vivo» cuando el canal no está.
- [Aceptada] El renglón que cambió otra persona se resalta un instante (respetando movimiento
  reducido).
- [Claude] El canal es privado por servicio y lo autoriza la base con la sesión de quien mira: otra
  unidad no puede oírlo aunque adivine el nombre. Por él viaja el id del internamiento y el id de
  quien lo cambió; nada del paciente.

**Que no se haga dos veces**
- [Ángel] Que nadie pueda decir «yo voy por ese pendiente» (tomarlo, completarlo, cerrarlo,
  avanzarlo) cuando otro ya lo cerró.
- [Aceptada] Vale en todos los caminos, no solo en el pase: cerrar, tomar, completar y avanzar.
- [Aceptada] Si dos cierran a la vez, uno gana y el otro recibe un rechazo que dice quién y cuándo:
  «Ya lo cerró Dr. X · hace 2 min», «Ya lo tomó R2 Y».
- [Aceptada] El doble toque de la misma persona sigue siendo idempotente (no es un rechazo).
- [Aceptada] La pantalla lo dice como aviso amable (no como error rojo), pone el renglón al día y no
  deja a nadie atorado; en modo pendientes pasa al siguiente.
- [Claude] La misma persona en otro aparato cuenta como «la misma persona»: recibe lo que ya estaba.

**Lo que no**
- [Aceptada] Nada de submit automático, scraping ni integración con PHEDS u otro sistema del IMSS.
- [No se habló] Quién está viendo el mismo paciente a la vez (presencia) y avisar «R2 Tun está
  cerrando esto»: no se pidió y no se construyó.
