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

## Donadores con la solicitud de hemoderivados (4-dic-2026, t5; 0551)

Responde «Qué formato llevan los donadores».

### Puntos
- [Aceptada] El pendiente «Donadores de sangre» lleva la solicitud de hemoderivados (la hoja de
  transfusión). Va en dos tiempos, como el material:
  1. imprimir la solicitud;
  2. «Confirmar donadores» → «Ya están los donadores».
- [Aceptada] La hoja es la misma de t2 (`HojaSolicitud`); no cambió su mecánica.
- [Claude] La solicitud no se duplica:
  - si el paciente ya tiene impresa la hoja de «Transfundir» y ese pendiente sigue abierto, los
    donadores nacen directo en «Confirmar donadores» con esa hoja y su folio;
  - si la hoja de «Transfundir» se imprime después, los donadores que esperaban la comparten;
  - deshacer esa impresión deshace lo compartido.
- [Claude] Al revés no: «Transfundir» siempre lleva su propia hoja (prioridad urgente).
- [Claude] En modo pendientes, el primer tiempo es «Imprimir solicitud de donadores» (escritorio)
  y el segundo «Confirmar donadores», agrupados por clase.
- [No se habló] ¿La hoja de los donadores debe decir algo distinto, como «reposición de
  donadores» en las observaciones? Hoy sale con producto «concentrado» y prioridad ordinaria.
  **Respondido el 4-dic (u2), abajo.**

## Solicitud de donación (4-dic-2026, u2; 0566)

Detalle en `pendientes-con-categoria.md` § C.

- [Ángel] «La hoja de donación para el familiar va con los datos del paciente y con la cantidad de
  paquetes globulares que se solicitan para donar». «Debe ser el mismo documento prácticamente,
  pero debe decir: “Se requieren 2 paquetes globulares, gestionar donación de sangre”, y eso se le
  entrega al familiar para que vaya a trabajo social, banco de sangre… Es un recordatorio de
  cuántos paquetes globulares se le están pidiendo; hay cirugías que piden 3 o 4, de un tipo de
  sangre en específico».
- [Aceptada] «Donadores» pregunta cuántos paquetes (1 · 2 · 3 · 4 de un toque; «Otro» hasta 10) y
  el tipo de sangre solo si el expediente no lo trae.
- [Aceptada] Su hoja: la de hemoderivados titulada «Solicitud de donación», con «Se requieren N
  paquetes globulares · gestionar donación de sangre» (y el tipo de sangre si se sabe).
- [Aceptada] **Ya no comparte la hoja de «Transfundir»**: lo de t5 de arriba («La solicitud no se
  duplica») queda sin efecto para lo nuevo. Lo ya compartido se queda y se deshace igual.

## «Iniciar protocolo» en la tarjeta del pase (4-dic-2026, t5)

### Puntos
- [Aceptada] «Iniciar protocolo quirúrgico» también va en la tarjeta del pase de visita.
  - Se muestra con la misma regla que la ficha: en evolución, sin operarse y sin nada del
    protocolo abierto.
- [Aceptada] Convive con «Dar de alta», «＋ Pendiente» y «Visto».
  - Con alta y protocolo a la vez van en un renglón compartido, mitad y mitad, arriba de
    «＋ Pendiente» y «Visto».
  - Cabe a 390×560, 320×568 y 844×390; a 320 el texto baja a dos renglones y no se corta.
- [Claude] A la vista dice «Iniciar protocolo»; para lectores de pantalla, el nombre completo.
- [Aceptada] Al terminar o cerrar el embudo se regresa al pase, en el mismo paciente: la
  dirección del pase lleva `?paciente=`.
