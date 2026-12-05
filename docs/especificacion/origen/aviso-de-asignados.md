# Aviso de pendientes asignados

Ángel lo pidió el 5 de diciembre de 2026, al probar el flujo de asignar pendientes a un residente.
Este documento guarda lo que pidió y lo que se construyó con ello (rama `v4-aviso-de-asignados`,
migración 0595). Las etiquetas indican de dónde sale cada punto:

- **[Ángel]**: lo dijo él (entre comillas, sus palabras).
- **[Aceptada]**: lo propuso el orquestador al encargarlo y Ángel lo aceptó (los cuatro puntos).
- **[Claude]**: una decisión del escritor al construirlo.
- **[No se habló]**: queda abierto.

## Lo que dijo

[Ángel] «Estoy probando el flujo de asignar pendientes a un residente. Y al residente que se le
asigne el pendiente, nunca le sale ninguna alerta de que el jefe le asignó un pendiente. Yo creo que
debe de salir una alerta que diga: el jefe te asignó un pendiente. Tienes tantos pendientes
asignados a ti del jefe. Porque si no, ¿cómo sabe el residente que le asignaron un pendiente? Se
tiene que meter directamente al censo, abrir la tarjeta del paciente y ahí sí sale que es para ti.
Pero de ahí en fuera no hay nada más de cómo se pueda ver que es para alguien en particular.»

[Ángel] Al aceptar la propuesta: «igual para los que asigna el médico de base, sí, también, que los
médicos de base también asignen pendientes y que le aparezcan a los residentes».

## Puntos

**1. Aviso al entrar**
- [Aceptada] En Resumen de piso (`/hoy`), arriba, una franja «El jefe te asignó N pendientes» con
  la lista: qué es, cama (o URG / REC), paciente, quién lo pidió y hace cuánto.
- [Aceptada] Un toque en un renglón abre la ficha EN ese pendiente (`useLlevarAlPendiente`).
- [Aceptada] De varios solicitantes: «Tienes N pendientes asignados a ti: X del jefe, Y del Dr. Z».
- [Claude] Se ven tres renglones; el resto con «y N más». El título despliega o pliega la lista.
- [Claude] «Del jefe» incluye a su suplente vigente (la base guarda la asignación como del jefe).
- [Claude] El médico se nombra como en el censo («Dra. Cámara»), con su artículo: «de la Dra.
  Cámara», «del Dr. Baeza».

**2. Aviso de lo nuevo**
- [Aceptada] Con la app abierta, sin recargar: «El jefe te asignó un pendiente» y debajo
  «<qué> · <cama> · <paciente>», con «Ver» (abre la ficha en ese pendiente). Es el banner de
  siempre (`Notificacion`), arriba; se va solo a los 10 s, al tocarlo o deslizándolo.
- [Aceptada] Con la infraestructura que ya había: la señal en vivo del servicio (0590, la misma
  conexión por pestaña del pase) dice «algo cambió» y la pantalla vuelve a preguntar SOLO lo
  asignado a quien mira; sin canal, pregunta cada 15 s con la pestaña a la vista. No es la etapa 2
  del tiempo real: ninguna pantalla se vuelve «en vivo», solo el aviso y su conteo.
- [Claude] Si llegan varios a la vez: «El jefe te asignó 2 pendientes» (o «Te asignaron 2
  pendientes» si son de distintas personas).
- [Claude] Lo que ya se vio al abrir la pantalla no vuelve a avisar: el aviso es solo de lo que
  llega con ella abierta; lo de antes ya está en la franja.

**3. Visible en todos lados**
- [Aceptada] La misma franja en el censo (teléfono y escritorio) y en modo pendientes (en el
  teléfono, plegada: el título a la vista y la lista a un toque, porque el modo es una cosa a la
  vez).
- [Aceptada] En el renglón del paciente del censo y en la tarjeta del pase, una marca sin abrir
  nada: «Para ti · del jefe», «Para ti · Dra. Cámara», «2 para ti · del jefe» o «2 para ti» (de
  varios).
- [Claude] En el renglón del teléfono la marca va arriba de la línea de datos, para no encoger el
  nombre.

**4. Se apaga sola**
- [Aceptada] Sin «marcar como leído»: el conteo baja cuando el pendiente se resuelve, se cancela,
  se anula, se reasigna a otro o se retira la asignación.
- [Aceptada] No cuenta pendientes de pacientes egresados (ni de registros retirados por error).

**5. Médico de base**
- [Ángel] El médico de base también asigna a un residente concreto, y avisa igual nombrándolo.
- [Claude] Ya podía: «Agregar pendiente» le ofrece «¿Para un residente?» (0352) y «Asignar» de la
  ficha llama a `fn_asignar_pendiente` (0401). No hizo falta construir otro camino; la prueba e2e lo
  usa.

**6. Convivencia con los prioritarios del jefe**
- [Claude] El conteo es de TODO lo asignado a quien mira, prioritario o no: es lo que Ángel pidió
  («tienes tantos pendientes asignados a ti»). El renglón de un prioritario dice «Prioritario» en
  rojo, para que se entienda que es el mismo de la franja roja y no otro.
- [Claude] El aviso de lo nuevo NO sale para un prioritario: ese ya tiene su hoja con «Enterado» y
  su realerta (0380). Así nadie recibe dos avisos de lo mismo.

**7. Un solo dato**
- [Aceptada] Una sola función de lectura, `app.mis_asignados()` (0595): servicio y persona de la
  sesión; la unidad vecina no ve nada. De ella salen la franja de las tres pantallas, las marcas del
  censo y del pase y el aviso de lo nuevo.

## Lo que no se construye

- Notificaciones fuera de la app (Telegram, push).
- «Marcar como leído» o historial de avisos.

## [No se habló]

- Si el jefe o el médico de base deben ver si el residente ya vio lo asignado.
- Si la franja debe salir también en «Pendientes de hoy» del residente (`/pendientes?vista=hoy`).
- La leyenda del renglón dentro de la ficha dice «Para ti · lo pidió <apellido del jefe>» (0352);
  la franja dice «del jefe». ¿Se unifica a «lo pidió el jefe»?
