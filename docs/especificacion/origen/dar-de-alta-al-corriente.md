# Dar de alta al paciente al corriente

Ángel lo señaló el 4 de diciembre de 2026, al probar el pase de visita. Este documento guarda lo
que pidió y lo que se construyó con ello (rama `t4-dar-de-alta-al-corriente`, migración 0530). Sus
palabras llegaron resumidas por el orquestador; aquí van parafraseadas, no entre comillas. Las
etiquetas indican de dónde sale cada punto:

- **[Ángel]**: lo dijo él.
- **[Aceptada]**: lo propuso el orquestador al encargarlo, y no contradice a Ángel.
- **[Claude]**: un valor de fábrica que eligió el escritor.
- **[No se habló]**: queda abierto.

## El hueco

[Ángel] En el pase de visita, un paciente en evolución que ya tiene todo hecho (su ejemplo: el de la
cama 230, fractura de C6 estable) no tiene manera de iniciar el alta.

## Puntos

**Cuándo aparece**
- [Ángel] Cuando el paciente está **completamente al corriente**, aparece a la vista el botón
  **«Dar de alta»**, en la tarjeta del pase de visita y en la ficha. Al corriente quiere decir: sin
  pendientes abiertos, sin protocolo, sin cirugía por programar ni programada, sin valoración viva;
  nada vivo.
- [Ángel] No va dentro de «＋ Pendiente».
- [Ángel] Si se le agrega un pendiente, el botón desaparece.
- [Aceptada] «Al corriente» sale de **una sola regla** (`alCorriente` en
  `src/lib/dominio/censo/alta.ts`, con pruebas), y la base revisa lo mismo (`app.alta_bloqueos`,
  0530). La regla: estado guardado «en evolución», ningún pendiente abierto de ningún tipo (los del
  protocolo, «programar cirugía», las valoraciones, «a cargo de otro servicio»… todos son
  pendientes), ninguna cirugía en cola ni programada y en la unidad (no fuera de ella).
- [Claude] Esperar cama no lo impide: el paciente puede irse aunque esté en una cama prestada o en
  espera.

**Con pendientes vivos**
- [Ángel] Si tiene pendientes vivos, no hay botón; y cualquier otro camino al alta o al egreso dice
  **«Este paciente todavía tiene pendientes»** y los muestra: primero se cierran o se cancelan.
- [Aceptada] Caminos revisados:
  - «Actualizar hoy» → «Ya puede irse»: con pendientes vivos (que no son del protocolo) ya no se
    guarda; dice «Este paciente todavía tiene pendientes», los lista y ofrece «Ver sus pendientes»
    (lleva a su ficha). Con el protocolo abierto sigue mandando el candado de 0421 («¿Por qué se va
    sin operarse?»), igual que antes.
  - «Egresar»: el paso de los pendientes abiertos ahora dice «Este paciente todavía tiene
    pendientes» y los nombra antes de «¿qué pasa con ellos?». Ahí se cierran o se cancelan; el
    egreso sigue siendo posible siempre (defunción, traslado, alta voluntaria).
    **Cambió el 5 dic (noche):** con un prioritario del jefe abierto solo sale por defunción, y
    ningún egreso deja pendientes sin decidir. Ver `hb-posquirurgica-y-prioritarios-al-egreso.md`.
  - `/estado` ya no cambia estados a mano (0422); `alta-demorada` solo anota por qué no se ha ido.
  - La prealta del operado (salida del quirófano) y la alta voluntaria quedan como estaban.

**Quién**
- [Ángel] Cualquiera: residentes, médicos de base y el jefe.

**Una pregunta**
- [Ángel] Una sola pregunta: **«¿Para cuándo?»** · Hoy · Mañana · En 2 días · En 3 días · Otra
  fecha.
- [Ángel] Hoy → «Listo para alta». Otro día → «Prealta» con esa fecha: ese día aparece entre las
  altas.
- [Claude] La prealta vence ese día a las 07:00 de la unidad (inicio de la guardia), y entonces pasa
  sola a «Listo para alta» (la tarea de 0017). «Otra fecha» admite de hoy a 30 días.
- [Claude] Las opciones viajan como «días desde hoy»; el día lo calcula la base con el calendario de
  la unidad, no el aparato.
- [Aceptada] Menor número de toques: tarjeta → «Dar de alta» → «Hoy» = 2 toques.

**Qué hace y qué no**
- [Ángel] No genera pendientes de egreso: solo cambia el estado.
- [Ángel] El egreso real sigue siendo el paso aparte que ya existe («Egresar»).

**Si se complica**
- [Ángel] Se puede cambiar la fecha o cancelar; cancelar regresa al estado de antes.
- [Aceptada] «Deshacer» inmediato, como en «Iniciar protocolo quirúrgico».
- [Claude] En la ficha queda una tarjeta «Alta para hoy / para mañana / en N días» con quién la
  inició, «Cambiar día» y «Cancelar alta». Cancelar está para cualquiera, en cualquier momento.
- [Claude] Si se agrega un pendiente con el alta ya iniciada, **el alta no se cancela** (no se
  bloquea agregar pendientes): el egreso ya obliga a decidir cada pendiente abierto. Si se usa
  «Actualizar hoy» → «Empeoró» o «Iniciar protocolo quirúrgico», el estado sale de los de salida y
  el alta iniciada se da por terminada sola. Si se deshace un egreso, el alta iniciada vuelve.

**Nombre**
- [Ángel] El botón se llama «Dar de alta».
- [No se habló] ¿Conviene que el egreso real se siga llamando «Egresar» junto a «Dar de alta», o
  cambiarle el nombre para que no se confundan?

## Abierto

- [No se habló] El paciente del ejemplo (cama 230 en la demo) está «a cargo de Medicina Interna»:
  tiene abierto el pendiente «a cargo de otro servicio», así que con la regla no está al corriente
  y no muestra el botón. ¿Ese pendiente debe contar como «algo vivo»? La demo trae otro paciente
  al corriente (cama 228, fractura de C6 estable) para probarlo.
- [No se habló] ¿«Cambiar día» y «Cancelar» también para la prealta que nace en la salida del
  operado? Hoy solo para el alta iniciada con «Dar de alta».
- [No se habló] «Ya puede irse» de «Actualizar hoy» con el paciente al corriente sigue pasándolo a
  «Listo para alta» sin la tarjeta del alta iniciada. ¿Se queda así o se reemplaza por «Dar de
  alta»?

## Diferir alta (4-dic-2026, t5; 0550)

> «Cuando un paciente está de alta y se complica debe haber opción de diferir alta; al agregar un
> pendiente a un paciente de alta el sistema debe preguntar si se difiere alta; en caso de que no,
> el pendiente no impide el estado de alta; en caso de que se elija diferir alta el sistema
> pregunta ¿está grave?; el paciente debe cambiar de estado a evolución.» (Ángel)

### Puntos

**Cuándo se pregunta**
- [Ángel] Al agregar un pendiente a un paciente de alta, la app pregunta **«¿Se difiere el
  alta?»**.
- [Aceptada] Vale para cualquier camino:
  - la ficha: rápidos, texto libre, prioritario del jefe, pedido del médico de base y «Pedir
    revaloración»;
  - el pase: «＋ Pendiente»;
  - el censo del jefe.
- [Claude] El pendiente se agrega primero y en todos los casos; la pregunta sale después.
  Cerrar la hoja equivale a «No».
- [Claude] «De alta» quiere decir:
  - prealta: la del operado, o la de «Dar de alta» con fecha;
  - listo para alta: «Hoy» o «Ya puede irse»;
  - alta demorada.

  Es la misma lista que la base (`app.estados_de_alta()`).

**Las respuestas**
- [Ángel] «No, sigue de alta»: el pendiente no impide el alta y nada cambia (+1 toque).
- [Ángel] «Sí, diferir» → «¿Está grave?» → el paciente pasa a **en evolución**:
  - [Ángel] siempre a «en evolución», no al estado de antes;
  - [Claude] «No» = +2 toques;
  - [Claude] «Sí» pide el motivo de un toque, de la misma lista que «Marcar grave», o «Otro» con
    texto (+3 toques). La base exige motivo para grave, igual que siempre.
  - [Claude] Si ya estaba grave con motivo, «Sí» lo conserva sin preguntar.
  - [Claude] «No» nunca le quita una marca de grave que ya tenía.

**En la ficha**
- [Aceptada] La tarjeta del alta (t4) cambia «Cancelar alta» por **«Diferir alta»**, que lleva
  directo a «¿Está grave?» (2 o 3 toques).
- [Aceptada] «Cambiar día» se queda.
- [Claude] La tarjeta sale para cualquier paciente de alta, no solo el del alta iniciada.
  Responde las dos preguntas que quedaron abiertas en t4:
  - la prealta del operado;
  - «Ya puede irse».

  Las dos muestran «Diferir alta»; «Cambiar día» sale solo con el alta iniciada.

**Registro y deshacer**
- [Aceptada] Queda quién difirió y cuándo, en la tabla `altas_diferidas`. Guarda:
  - el estado de antes;
  - grave sí/no y su motivo;
  - el pendiente que lo provocó.

  La valida la base: solo un paciente de alta, y grave exige motivo.
- [Claude] Diferir **cancela** el alta iniciada a nombre de quien difiere (no «terminada por
  estado»).
- [Aceptada] El aviso trae «Deshacer»:
  - [Claude] dura 10 minutos y lo puede usar quien difirió o el jefe;
  - [Claude] regresa el estado, el reloj de la prealta, la marca de grave y el alta iniciada con
    su mismo día.
- [Aceptada] «Esperar cama» no bloquea el alta y la prealta sigue venciendo a las 07:00. No se
  tocó.

**Abierto**
- [No se habló] ¿Pasado «Deshacer», debe poder «re-darse de alta» con un toque? Hoy se vuelve a
  dar de alta con «Dar de alta» cuando quede al corriente.
