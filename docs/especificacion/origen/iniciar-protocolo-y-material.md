# Iniciar protocolo quirúrgico y pedir material de osteosíntesis

Ángel lo dijo el 3 de diciembre de 2026, al probar la app. Señaló dos huecos. Este documento guarda
sus palabras y lo que se construyó con ellas (rama `t3-iniciar-protocolo-y-material`, migración
0510). Las etiquetas indican de dónde sale cada punto:

- **[Ángel]**: lo dijo él.
- **[Aceptada]**: lo propuso el orquestador al encargarlo, y no contradice a Ángel.
- **[Claude]**: un valor de fábrica que eligió el escritor.
- **[No se habló]**: queda abierto.

## A. Iniciar protocolo quirúrgico

### Lo que dijo

> «En dado caso que un paciente entre en evolución pero después requiera manejo quirúrgico no hay
> manera de solicitar VPO y VPA; además no hay manera de que el sistema sepa que tiene que iniciar
> protocolo quirúrgico.»

> «Puede marcarlo residentes, médico de base y jefe, cualquiera, eso no debe de haber problema. El
> chiste es que haya alguna forma de pedir el protocolo, de volverlo a pedir. Imagínate que llega un
> infectado, está en evolución y está en antibiótico, no mejora, entonces hay que pasarlo a
> quirófano. Si no tiene protocolo, lo van a pedir; debe de haber un flujo que haga eso, no como tal
> de "requiere cirugía", sino más bien "iniciar protocolo quirúrgico". Iniciar protocolo quirúrgico
> ya despliega VPO, tele de tórax, radiografía de la lesión, etcétera. Y hay cosas que a lo mejor ya
> no se ocupan, como radiografía de la lesión, o ya tiene.»

### Puntos

**Quién y cómo se llama**
- [Ángel] La acción se llama **«Iniciar protocolo quirúrgico»**, no «Requiere cirugía».
- [Ángel] La puede usar cualquiera: residentes, médicos de base y el jefe.
- [Ángel] Sirve también para **volver a pedir** el protocolo.
- [Aceptada] Cuando el paciente ya es quirúrgico, la misma acción se llama **«Volver a pedir el
  protocolo»**. Por ejemplo: valoraciones cerradas por la urgencia, valoración de un internamiento
  anterior o laboratorios vencidos.

**Qué despliega**
- [Ángel] Despliega lo que lleva el protocolo: VPO, tele de tórax, radiografía de la lesión, etcétera.
- [Aceptada] Es el mismo catálogo que genera el ingreso (0138):
  - laboratorios prequirúrgicos, electrocardiograma, tele de tórax y radiografía de la lesión;
  - VPO y VPA;
  - TSH si el paciente tiene tiroides.
- [Claude] Se suma un renglón opcional para el material de osteosíntesis (ver B).

**Lo que ya no se ocupa o ya tiene**
- [Ángel] Hay cosas que ya no se ocupan o que el paciente ya tiene, así que se pueden desmarcar.
- [Aceptada] Lo que falta va marcado. Lo que ya tiene va desmarcado, con su leyenda («Ya tiene ·
  ayer 21:52»), y se puede volver a marcar para repetirlo.
- [Aceptada] Lo que ya está pedido no se duplica.

**Al confirmar**
- [Aceptada] Cada pendiente nace en su primer tiempo («falta pedir»), que desemboca en su formato.
- [Aceptada] La VPO y la VPA nacen con el hilo vivo.
- [Aceptada] El paciente queda en protocolo y su estado automático pasa a «Completar protocolo».
- [Aceptada] Queda auditado y se puede deshacer durante 10 minutos.

**Decisiones del escritor**
- [Claude] Con la VPO o la VPA vigente y apta, volver a marcarla pide una revaloración. No crea una
  valoración nueva sin hilo.
- [Claude] La VPO y la VPA van marcadas cuando la regla del ingreso las pide (edad o crónicas). Si
  no, van desmarcadas con la leyenda «La regla no la pide (45 años o menos, sin crónicas)».
- [Claude] «Deshacer» anula solo lo que nadie ha tocado todavía. Lo que ya se imprimió o se pidió
  se queda.
- [Claude] La acción aparece a la vista en la ficha del paciente en evolución, sin operarse y sin
  protocolo abierto (el caso del infectado). En cualquier otro caso está en «Más → Acciones».

**Lo que falta decidir**
- [No se habló] Si también va en la tarjeta del pase. Por ahora el pase llega por la ficha.
- [No se habló] El candado de alta para un paciente operado que vuelve a protocolo (reintervención).

## B. Material de osteosíntesis

### Lo que dijo

> «No hay cómo agregarlo como pendiente; ningún pendiente desemboca en la generación del formato de
> osteosíntesis. Debe haber la opción de hacerlo a mano. No siempre es obligatorio, pero debe haber
> la opción de que un pendiente desemboque en el formato. El destino final de los pendientes de la
> parte 1 son los formatos, a menos que sean pendientes ambiguos como hablar con alguien. Pedir
> material de síntesis tiene que generar: imprimir la solicitud y entregarla.»

### Puntos

**El pendiente**
- [Ángel] El pendiente se agrega a mano. No siempre es obligatorio.
- [Ángel] Desemboca en el formato: se imprime la solicitud y se entrega.
- [Aceptada] Tiene dos tiempos:
  1. imprimir el vale de material, con folio;
  2. «Confirmar que llegó el material».
- [Aceptada] Es un renglón opcional, desmarcado, en «Iniciar protocolo quirúrgico».
- [Claude] El material se escribe en texto libre y queda en el primer renglón del vale.

**Los demás pendientes**
- [Ángel] Todo pendiente de «pedir algo» termina en su formato, salvo los ambiguos (hablar con
  alguien).
- [Aceptada] Se revisó el catálogo. La tabla está en `docs/estado/reportes/t3-iniciar-protocolo-y-material.md`.

**Lo que falta decidir**
- [No se habló] Qué formato llevan los donadores. La decisión del 3-dic dice «Sin formato propio
  en el Excel: preguntar».
