# Pendientes de hoy

Ángel lo pidió el 4 de diciembre de 2026. Este documento guarda lo que pidió y lo que se construyó
con ello (rama `u3-pendientes-de-hoy`, migración 0575). Las etiquetas indican de dónde sale cada
punto:

- **[Ángel]**: lo dijo él (entre comillas, sus palabras).
- **[Aceptada]**: lo propuso el orquestador al encargarlo, y no contradice a Ángel.
- **[Claude]**: una decisión del escritor al construirlo.
- **[No se habló]**: queda abierto.

## El hueco

[Ángel] «Regularmente el jefe va anotando en su bitácora impresa qué pendientes salieron [en el
pase], hacer esto, hacer lo otro, y esa hoja de papel se queda con los pendientes que el jefe marcó,
para que al final del día o al otro día con esa misma hoja haga el checklist de lo que se hizo y lo
que no se hizo, y para tenerlo a lo largo del día con las labores de piso.»

[Ángel] Lo quiere «sin hacer un desmadre y agregar más cuestiones que sobrecarguen la aplicación»,
como «referencias rápidas de los pendientes durante el día».

## Puntos

**Dónde vive**
- [Aceptada] No es una pantalla nueva: es una vista de `/pendientes` (la del modo pendientes).
  Para el médico de base y el jefe, `/pendientes` ya es esta vista (antes decía «solo residentes»);
  el residente la abre con `/pendientes?vista=hoy` y desde ahí vuelve a su modo.
- [Aceptada] Se llega con **un toque** desde el final del pase de visita (enlace «Pendientes de hoy»
  bajo «Pase completo» / «Faltan N de ver») y desde Resumen de piso (botón junto a «Pase»).
- [Aceptada] La ve todo el personal; el jefe ve el servicio completo. Respeta «Mis pacientes» (el
  filtro de siempre por médico tratante; el médico de base que tiene pacientes abre en él).

**Qué muestra**
- [Aceptada] Lo que se pidió **hoy**, agrupado por paciente y cama, con quién lo pidió.
- [Claude] «Hoy» es el día de la guardia de la unidad: de las 07:00 a las 07:00, en la zona horaria
  del servicio. Es el mismo día del pase y de «vistos hoy», y el de la hoja de papel: lo que se pide a
  las 23:55 o a las 00:05 cae en la misma hoja; a las 07:02 empieza otra.
- [Claude] «Pedido» es un pendiente capturado a mano (`origen = 'manual'`). Los que crea el sistema
  solo (el protocolo al ingresar, las cadenas) no se anotaban en la bitácora y no entran.
- [Aceptada] Lo hecho no desaparece: queda palomeado, con quién lo hizo, la hora y la nota si la
  tiene. Lo que falta va arriba.
- [Aceptada] Lo cancelado o anulado se ve distinto de lo hecho (tachado, sin palomita).
- [Aceptada] «Quedó de ayer»: lo que se pidió ayer y sigue abierto, en su propia sección.
- [Aceptada] Los de dos pasos (imprimir la solicitud → recabar el resultado) muestran en qué paso
  van, en un solo renglón.
- [Claude] «Deshacer» no duplica el renglón: el pedido muestra el estado del último eslabón de su
  cadena (mismo tipo, `anterior_id`).
- [Aceptada] Si no hay nada: «Hoy no se ha pedido nada», con un enlace al pase.

**Qué se puede hacer desde un renglón**
- [Aceptada] Abrir la ficha del paciente.
- [Aceptada] Marcar hecho con el mecanismo que ya existe donde ya existe (la misma acción del
  renglón del censo). No hay mecánicas nuevas de cierre.

**Papel**
- [Aceptada] Imprimible en carta con la infraestructura de impresión de siempre, sin logos, sobrio:
  cama, paciente, pendiente, quién lo pidió y una casilla de hecho / no hecho.
- [Claude] Cada impresión queda en la bitácora de lecturas como exportación.

**Técnico**
- [Aceptada] Una sola consulta por servicio (`app.pendientes_de_hoy()`, 0575), sin N+1, con índices.
  Queda reutilizable para el tiempo real del pase.

## Lo que no se construye

- Nada fuera de lo de arriba: ni avisos, ni notas nuevas, ni otro tipo de pendiente, ni historial
  de días anteriores a ayer.

## [No se habló]

- Si la hoja debe incluir los pendientes que crea el sistema (protocolo al ingresar).
- Si el jefe quiere la hoja de un día pasado (hoy solo hay hoy y lo abierto de ayer).
- Si el enlace debe estar también en el menú de navegación.
