# Otro servicio: manejo conjunto, pasa a su cargo e ingreso de otro servicio

Ángel lo dijo el 4 de diciembre de 2026, a partir de la pregunta abierta de t4 (la paciente de la
cama 230 de la demo, «a cargo de Medicina Interna», no podía darse de alta porque el pendiente «a
cargo de otro servicio» la dejaba colgada en el censo). Sus palabras llegaron por el orquestador y
van **entre comillas tal como llegaron**. Lo construido está en la rama
`t6-otro-servicio-conjunto-e-ingreso` (migraciones 0555–0559). Las etiquetas dicen de dónde sale
cada punto:

- **[Ángel]**: lo dijo él (cita literal).
- **[Aceptada]**: lo propuso el orquestador y Ángel lo aceptó, o lo propuso el orquestador al
  encargarlo y no contradice a Ángel.
- **[Claude]**: un valor de fábrica que eligió el escritor.
- **[No se habló]**: queda abierto.

## Lo que dijo Ángel

1. [Ángel] «Si está a cargo de otro servicio, con manejo conjunto con ortopedia, se queda en el
   censo; pero si pasa a cargo de Interna o de otro servicio saldrá del censo, es decir un egreso.»
2. [Ángel] «Un paciente de manejo conjunto sí debe poder darse de alta de ortopedia. Si el paciente
   se operó de cadera y le dio neumonía, o va a pasar por Interna por otra razón y ortopedia no
   tiene nada que hacer, sale de alta.»
3. [Ángel] «Si a un paciente que no está en ortopedia le solicitan interconsulta a ortopedia de
   parte de Medicina Interna, en lo que ortopedia lo valora y lo resuelve ese paciente está en el
   censo. Al término, se egresa del censo y se queda a cargo de ellos.»
4. [Ángel] «En manejo conjunto se puede concluir: si ortopedia no tiene nada que hacer, el paciente
   sigue complicado pero ortopedia ya no le va a dar seguimiento, puede concluirse el manejo
   conjunto y sacarlo del censo definitivo. Un egreso, no a domicilio ni por mejoría, sino un egreso
   del servicio porque cambia de servicio.»
5. [Aceptada] El pendiente actual «a cargo de Medicina Interna» (que deja al paciente colgado en el
   censo; lo tiene la paciente de la cama 230 de la demo) se convierte en la pregunta **«¿Manejo
   conjunto o pasa a su cargo?»**; si pasa a su cargo, es un egreso.
6. [Ángel] «A veces vuelven a solicitar que el paciente vuelva a ortopedia. Si vuelven a pedir
   interconsulta y el paciente vuelve, se puede manejar como un reingreso. Probablemente en ingreso
   debamos agregar que viene de otro servicio, porque no está en el flujo de ingreso: en lugar de
   venir de urgencias o de la consulta externa, ingreso de otro servicio, que quiere decir que el
   paciente ya está hospitalizado con su cama asignada del otro servicio y va a pasar a cargo de
   ortopedia; puede quedar en su misma cama o asignársele una nueva.»

## Cómo se entendió (encargo del orquestador; no contradice a Ángel)

**Manejo conjunto es una marca, no un pendiente**
- [Aceptada] «Manejo conjunto · Medicina Interna»: el paciente sigue en el censo de Ortopedia, con
  la marca a la vista en el censo, la ficha y el pase. No es un pendiente vivo: no impide «Dar de
  alta» (la regla de t4 no cambia: ya no hay pendiente que la detenga) ni cuenta en «Les falta
  algo».
- [Aceptada] Se concluye desde la marca con dos salidas: «Ortopedia termina: pasa a cargo de X»
  (egreso por cambio de servicio) o «Ya no hay manejo conjunto» (se quita la marca y sigue normal en
  Ortopedia). Además se puede dar de alta por el camino normal (punto 2).
- [Aceptada] Los pacientes que hoy tienen el pendiente «a cargo de…» pasan a manejo conjunto (es lo
  que conserva el censo); el pendiente se cierra, nada se borra.

**Pasa a su cargo = egreso por cambio de servicio**
- [Aceptada] Es un egreso con tipo propio («Pasa a otro servicio»), distinto de alta, defunción,
  traslado a otra unidad y alta voluntaria; con el servicio que lo recibe y, si aplica, su cama.
  Sale del censo y cuenta como egreso. Pasa por el paso de pendientes del egreso de siempre (se
  decide cada pendiente vivo).
- [Claude] No pregunta «¿Cómo se va?» (por sus medios o ambulancia): sigue en el hospital.
- [Claude] «¿Y su cama?»: «Se queda en su cama» por omisión (un toque); «Otra cama de X» se escribe
  o queda «No sé la cama».

**Ingreso «De otro servicio»** (punto 6)
- [Aceptada] La procedencia ya existía en el embudo de ingreso, junto a urgencias y consulta
  externa. Ahora distingue, con una pregunta de dos botones, **«Pasa a cargo de Ortopedia»** y
  **«Interconsulta · manejo conjunto»** (Ortopedia lo valora y lo resuelve mientras sigue a cargo
  del otro servicio; entra con la marca y, al resolver, se egresa «queda a cargo de X»).
- [Aceptada] Pregunta de qué servicio viene y su cama actual; si pasa a cargo de Ortopedia,
  «¿Se queda en su cama o cama nueva?» con la misma cama por omisión (un toque).
- [Aceptada] Si egresó por cambio de servicio y regresa, el ingreso lo reconoce por su NSS como
  **reingreso** (misma persona, estancia nueva) y trae precargados el servicio y la cama a donde se
  fue.

## Lo que no se habló (queda abierto)

- [No se habló → respondido el 4-dic, u2] La salida del operado que queda «en evolución · a cargo
  de otro servicio»: [Ángel] «Operado por ortopedia ya es de ortopedia: siempre es manejo conjunto
  hasta que el paciente deje el hospital». Sigue creando manejo conjunto directo, sin la pregunta
  (fijado con pruebas).
- [No se habló] ¿El paciente en manejo conjunto debe pedir «Actualizar hoy» cada día aunque no esté
  en evolución? Se conservó lo de antes: lo pide cada guardia, como lo pedía el pendiente «a
  cargo».
- [No se habló] ¿Los días en manejo conjunto en cama de otro servicio cuentan en la ocupación de
  Ortopedia? Se dejó como estaba «a cargo de otro» (`app.ocupacion_cuenta_a_cargo_de_otro`).
  **4-dic (u2):** [Ángel] «Si pasa a cargo de ortopedia y se queda con su cama del otro servicio,
  pasa a ser de ortopedia; ellos no la cuentan en su censo y nosotros sí la debemos contar; se
  necesita ese conteo para calcular la sobreocupación». Ese paciente («en cama prestada») ya
  contaba en la carga real y la sobreocupación; queda fijado con una prueba. Para la interconsulta
  o el manejo conjunto en cama ajena sigue la regla vigente (cuenta); sigue abierto con Ángel. Ver
  `pendientes-con-categoria.md` § D.
