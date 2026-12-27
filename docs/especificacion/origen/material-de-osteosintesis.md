# Catálogo de material de osteosíntesis: origen de cada punto

Sesión de análisis y planeación abierta el 10 de diciembre de 2026 a petición de Ángel. Nada está
construido. Las palabras de Ángel anteriores a esta sesión están en `proveedor-de-material.md`
(«Catálogo, sistemas, partidas y precios»), `quirurgico.md` §12, §13 y §18, y `administrativo.md` §4
y §5; aquí no se repiten. Etiquetas: **[Ángel]** · **[Aceptada]** (propuesta que Ángel eligió) ·
**[Claude]** · **[Descartado]** · **[No se habló]**.

## Tanda 1 de decisiones (10 de diciembre, modo entrevista)

- [Aceptada] **Dónde vive el proveedor: en el contrato, por sistema.** Cada sistema del contrato del
  año pertenece a un proveedor (por su partida). Las plantillas de pedido ya no llevan proveedor: al
  pedir un sistema, el proveedor sale solo del contrato vigente. Si cambia el proveedor, las
  plantillas no se tocan. [Descartado] proveedor escrito en cada plantilla; [Descartado] asignar
  proveedor clave por clave a mano.
- [Aceptada] **Pieza suelta que traen dos proveedores** (el tornillo 4.5): se le pide al mismo
  proveedor de esa opción; solo va con otro cuando el de la opción no tiene esa clave en su
  contrato. [Descartado] proveedor principal por clave; [Descartado] prohibir mezclar.
- [Aceptada] **Medidas: clave + medida opcional.** Se pide por clave y cantidad, con un campo corto
  de medida («135°, 4 orificios») que el médico llena si quiere y el proveedor ve junto a la clave.
  [Descartado] solo clave y cantidad; [Descartado] catálogo con cada medida dada de alta.
- [Aceptada] **Cambio de contrato o proveedor con pedidos abiertos: según la fecha de la cirugía.**
  Las cirugías con fecha dentro del contrato viejo se quedan con su proveedor; las que caen después
  o no tienen fecha pasan solas al proveedor nuevo y vuelven a «Solicitado». Antes de aplicar, la
  app enseña la lista de pedidos que cambian. [Descartado] pasar todos; [Descartado] uno por uno.

## Tanda 2 de decisiones (10 de diciembre, modo entrevista)

- [Aceptada] **«A medida» se queda, sin pedir proveedor.** El médico arma el pedido escogiendo
  claves del catálogo, sin plantilla; el proveedor sale solo del sistema de cada clave.
  [Descartado] obligar a partir siempre de una plantilla.
- [Ángel] **Pieza que no está en el catálogo: no se permite.** «No se debe permitir, si no se hará
  un desmadre. En el formulario que llena el médico hay que poner un espacio para que el médico de
  base pueda añadir observaciones; ahí podrá poner alguna situación que tenga. Ahora, dicho campo no
  debe de etiquetarse con el fin de "ponga aquí lo que no encontró", porque los médicos van a
  ponerse a llenar eso en lugar de seleccionar el material del catálogo.»
  [Descartado] pedir piezas «sin clave» y que jefatura las arregle después; [Descartado] la bandeja
  de piezas sin clave; [Descartado] que el médico elija el sistema de una pieza escrita a mano.
- [Aceptada] **Solo jefe y suplente** entran a la configuración, suben contratos y ven precios.
  Médicos y residentes ven claves y nombres, nunca precios; el proveedor tampoco ve precios.
  [Descartado] que médicos de base vean precios; [Descartado] una persona de apoyo con permiso.
- [Aceptada] **Del contrato se guardan también cantidades y montos si vienen** (cantidad máxima por
  clave, monto mínimo y máximo por partida); si no vienen, no estorban. [Descartado] solo monto
  total a mano; [Descartado] solo precios.

## Tanda 3 de decisiones (10 de diciembre, modo entrevista)

- [Aceptada] **Opción repartida entre dos proveedores:** cada uno ve y confirma solo sus claves; la
  opción queda «Confirmado» hasta que los dos confirmaron; en el detalle se ve quién falta.
  [Descartado] que baste el proveedor del sistema.
- [Aceptada] **Plantillas de pedido: solo jefatura** las crea y corrige. Los médicos las usan y
  ajustan cantidades en su pedido, pero no guardan plantillas. [Descartado] plantillas personales
  por médico; [Descartado] «Guardar como plantilla» para cualquiera (estaba en la maqueta y en
  `quirofano-servicio.md`: hay que quitarlo).
- [Ángel] **Observaciones: solo las ve jefatura.** No le llegan al proveedor. [Descartado] que las
  vea el proveedor.
- [Aceptada] **Claves distintas que son la misma pieza: se marcan como equivalentes.** La app sugiere
  pares parecidos al subir el contrato; jefatura dice «son la misma» o «son distintas». Cada clave
  conserva su clave y su precio; al médico le sale una sola en el buscador, la del sistema que está
  pidiendo. [Descartado] solo avisar; [Descartado] esconder las repetidas.

## Tanda 4 de decisiones (10 de diciembre, modo entrevista)

- [Aceptada] **Nombres cortos: la app propone y jefatura corrige.** Al subir el contrato se sugiere
  un nombre corto por sistema y por pieza nueva; se revisa una sola vez y el año siguiente las
  claves que se repiten lo conservan. [Descartado] escribirlos todos a mano; [Descartado] nombre
  corto solo para sistemas.
- [Ángel] **Fin del contrato sin contrato nuevo:** «Regularmente cuando se acaba el contrato hay una
  cláusula… donde se realizan extensiones de contrato. O sea, se autoriza más dinero para completar
  ese término de contrato en lo que inicia el nuevo. Hasta no tener contratos nuevos, seguimos con
  lo mismo. Evidentemente, en algún momento, a pesar de las peticiones que hagamos nosotros, el
  servicio de finanzas del hospital nos dice que ya no va a haber disponibilidad. Y aunque yo pida,
  no va a haber solvencia para los materiales. En ese caso, el jefe de ortopedia debe seguir
  pidiendo material, porque es la evidencia de que las cirugías siguen faltando. Otra cosa es que
  no se surtan, eso ya no es asunto nuestro.»
- [Claude] Lectura de lo anterior (por confirmar): el contrato sigue vigente solo hasta que se sube
  el nuevo, con un letrero «En extensión desde…»; jefatura puede anotar cada extensión (fecha y
  dinero autorizado); **la app nunca impide pedir material** por fecha vencida ni por dinero
  agotado. [Descartado] pedidos sin proveedor durante el hueco.
- [Aceptada] **Observaciones: las escribe quien hace el pedido** (médico de base o residente); queda
  registrado quién. [Descartado] solo médico de base.
- [Ángel] Autorizó hacer la maqueta del área de configuración.

## Respuestas clínicas y uso sin contrato (11 de diciembre)

- [Ángel] «Adelante con la construcción», de acuerdo con que esta sesión construya la configuración;
  pidió avisar a Quirófano (hecho; Material usa las migraciones 1020–1069).
- [Ángel] Placas anguladas: «olvídalo, ya nadie la usa.» (Se quitaron de los sugeridos las de 130°,
  120° y 95°; [Claude] se conservó la infantil para osteotomías, por confirmar.)
- [Ángel] Clavo de cadera con tornillos deslizantes: «habría que ver el contrato en específico. Con
  la plantilla que metiste está bien.»
- [Ángel] Rondana de 13 mm: «no tengo idea… puedes dejarlo así para fines prácticos; se puede
  editar después.»
- [Ángel] Tumoral de rodilla: «está bien como lo dejaste; son cirugías muy caras, regularmente son
  las menos. Tendríamos que revisar el contrato para ver cómo viene.»
- [Ángel] Desechables de artroscopia: «no los pongas como sistemas. Regularmente eso ya lo trae el
  proveedor, no sé cómo los cobren, pero lo puedes poner como extras o agregados para que
  complementen los sistemas… sí lo puedes meter en la artroscopia de rodilla para poder pedir eso.»
- [Ángel] Los sugeridos se quedan y se usan desde ya: «En general están bien los catálogos, los
  sistemas sugeridos; esos van a quedar y cuando tengamos los contratos se van a homologar.
  Ahorita, para probar la aplicación, van a quedar estos para poderlos usar para la programación.
  Todo esto debe quedar para la programación, para que se puedan usar como si fueran los sistemas
  directamente, aunque no tengamos contrato.»

## Visto bueno a la cuarta maqueta y sistemas sugeridos (11 de diciembre)

- [Ángel] «Se siente bien. Creo que ya es lo correcto.»
- [Ángel] Faltan sistemas: «aparecen muy pocos… los sistemas se pueden exportar directamente del
  catálogo nacional. Estos únicamente son los del contrato de prueba que te pasé, pero del catálogo
  nacional puedes sacar muchas cosas: clavículas, placas de húmero distal anatómicas, medial,
  lateral, placa de húmero proximal, reconstrucción para antebrazo, radio, cúbito, olécranon,
  placas de radio distal, sistema de minifragmentos 2.0, como para dedos, mano, placas de
  reconstrucción para pelvis, placas de fémur distal, placas de fémur proximal, todos los huesos de
  fractura; además las endoprótesis: hemiartroplastia de Thompson, prótesis total de cadera,
  prótesis total de rodilla, prótesis total de hombro. Hay muchos sistemas que faltan… en los
  sugeridos ya los podrás poner, nada más para que estén presentes como opciones.»
- [Ángel] «No sé qué hace falta más para que puedas empezar a construir como tal.»

## Dónde vive y cómo se llama (10 de diciembre, tras la tercera maqueta)

- [Ángel] «¿Dónde va a vivir la configuración del material en la aplicación? Debe de ser de
  administrativo, configuración de proveedores, y ahí se tiene que gestionar la cuestión de los
  contratos… hay que ver dónde va a vivir todo esto.»
- [Ángel] «No me gusta la entrada que te dice primeramente plantillas. Si esto es la configuración
  global de material de osteosíntesis, no puede ser directamente la plantilla; eso no es la
  configuración, tiene que ser algo más global. Está bien la entrada de proveedores, catálogo de
  claves, eso también está bien. Y en lugar de plantillas de pedido debemos cambiarle el nombre a
  algo diferente, así como sistemas de osteosíntesis en lugar de plantilla.»
- [Descartado] el nombre «Plantillas de pedido» y que sea la entrada principal.

- [Ángel] (respuesta a la propuesta de Claude) «Procede con las correcciones con tus
  recomendaciones. Sí, es cierto que no debe de haber dos nombres iguales para cosas diferentes. Y
  sí, está bien que esté en jefatura, configuración. Después voy a valorar que se pase a lo mejor a
  administrativo, ya que administrativo esté construido… déjalo por el momento en jefatura.»
- [Aceptada] Vive en **Jefatura → Configuración → Material de osteosíntesis**, con tres secciones en
  este orden: Proveedores y contratos · Catálogo de claves · Sistemas de osteosíntesis.
- [Aceptada] **«Sistemas de osteosíntesis»** es una sola cosa: lo que el médico pide (DHS, DCP
  3.5, clavo de tibia), definido por jefatura con claves del catálogo. La agrupación con que viene
  el Excel del proveedor es solo un dato del contrato y lleva otro nombre («grupo del contrato»).
- [No se habló] Si más adelante la entrada se muda a Administrativo.

## Partida opcional, sistema exclusivo y cotejo contra el catálogo (10 de diciembre)

- [Aceptada] La partida queda como **dato opcional** del contrato; lo que manda es proveedor →
  contrato → sistemas. La entrada suelta «Contrato del año» desaparece: el contrato vive dentro de
  su proveedor.
- [Ángel] **Un sistema, un solo proveedor:** «El mismo sistema no se puede traer entre proveedores;
  no puede haber dos contratos con el mismo sistema porque sería una incongruencia, además sería
  una pérdida de dinero.»
- [Ángel] **Cotejo al subir el contrato:** «cuando se sube el contrato con el proveedor, el sistema
  debe cotejar el contrato junto con nuestra base de datos de claves. Así las puede parear para
  asignarlas ya con las claves que trae el proveedor en su contrato nuevo a una probable plantilla.
  Las plantillas están en base a las claves del catálogo nacional. Cuando uno sube el contrato, lo
  que tiene que hacer el sistema es cotejar las claves junto con las descripciones para ver que
  sea el mismo material, y entonces homologar el contrato ya con los precios.»
- [Ángel] **Discrepancias: decide el humano.** «Si hay una incongruencia entre alguna clave y algún
  material o alguna descripción, la aplicación tiene que notificar esa discrepancia para que la
  persona, el humano, diga qué se va a hacer: si se homologa con la misma clave o si hace una
  excepción.»
- [Ángel] **Por qué importa:** «Imagínate que el proveedor mañoso meta una clave que vale 5,000
  pesos y que la descripción sea una placa que vale 30 pesos. Por cirugía estaría chingando un
  chingo de dinero solamente por un error de dedo en una clave o por mañosos, porque ya me ha
  pasado: cobran una clave con otra descripción y así cobran más.»

## Crítica a la segunda maqueta (10 de diciembre)

- [Ángel] «Está bien cómo se ve todo.»
- [Ángel] **La plantilla no dice cuántas ni qué medidas; eso lo dice quien pide.** «La plantilla no
  debe decir cuánto se va a usar, eso lo va a decir el médico. La plantilla solamente es para que
  él no la tenga que buscar completa, material por material, clave por clave, porque está en la
  consulta y eso quita un chingo de tiempo. La cantidad de orificios y todas esas cosas, él las
  tiene que poner. La plantilla solamente tiene que decir: la plantilla de diáfisis de radio tiene
  placas DCP y tornillería 3.5 completa. ¿Qué es lo que quieres? O selecciónalo de aquí. Y él tiene
  que poner literalmente el escrito de 5, 6, 7 orificios. Ese campo es para llenar por el usuario
  que está pidiendo, no la plantilla… También el que está pidiendo es el que va a decir cuántas
  quiere. No tiene sentido que la plantilla le imponga al médico cuántas placas va a usar. La
  plantilla no tiene por qué mandar sobre el médico.» [Descartado] cantidad y complemento
  precargados en la plantilla.
- [Ángel] **Falta dónde se liga proveedor, contrato y sistemas.** «No dice en la parte de
  proveedores cómo es que se asignan las partidas a los proveedores, cómo asignamos qué sistema a
  qué proveedor. La maqueta ya lo da por sentado, pero eso no está en ninguna parte. Esto debe de
  estar en la pantalla donde se agregan proveedores: se agrega el proveedor y entonces se debe
  poder agregar el contrato por el cual este proveedor fue contratado. Y en base a eso, ahí
  directamente se asignarán qué sistemas o qué partidas tiene cada proveedor… El acceso solamente
  da el acceso al proveedor y su cuenta… Recuerda que es así: cada proveedor viene contratado con
  un contrato. Y en base a ese contrato son los sistemas que ese proveedor trae. Así es como se va
  a identificar qué le pertenece a cada quien.»
- [Ángel] Pidió que Claude explique qué entiende por partida y por sistema antes de seguir.

## Cantidad, complemento de medidas, equipo de colocación y observaciones (10 de diciembre)

- [Ángel] Cantidad: «en la petición también debe estar un campo para agregar la cantidad de placas
  que se pueden usar. ¿Cuántas vas a ocupar? Por decir, una placa.»
- [Ángel] Complemento: «y entonces sí un campo corto donde se puede escribir 5, 6 y 7 orificios o 4
  orificios, como el complemento de la placa, porque en el catálogo solamente dice placa DCP 3.5
  milímetros y no dice cuántos orificios… Y en el campo deben venir unas pequeñas sugerencias de
  llenado, para que el médico sepa qué se puede poner en ese campo.»
- [Ángel] Equipo de colocación: «cuando se pide un set de clavo centromedular, el equipo de
  aplicación del clavo, las guías, todo eso ya debe venir dentro del equipo; eso regularmente no lo
  pedimos porque el clavo no se va a poner solo. El proveedor tiene la obligación de traer el
  sistema completo de colocación… no creo que haya necesidad de añadir otro campo.» [Descartado] un
  campo o renglón para pedir instrumental.
- [Ángel] Observaciones: «si el médico quiere algo en especial, para eso está el campo de
  observaciones, donde puede poner "favor de traer completo el set de colocación" o "la vez pasada
  la regleta del clavo estaba averiada, favor de cambiarla". Para eso sirve.»
- [Ángel] Clavos Kirschner: «es el clavo solo, no hay sistema. El proveedor debe saber que tiene que
  traer un perforador; si el médico lo quiere agregar, para eso está el campo de observaciones.»
- [Ángel] Las observaciones **las ve también el proveedor** (cambia la tanda 3): «ya viéndolo de esa
  manera, que la vea también el proveedor». [Descartado] «solo las ve jefatura».
- [Claude] Juegos completos: por lo dicho, solo las tornilleras; no se agregan juegos de
  instrumental.

## Cómo se pide de verdad y cómo se anota lo consumido (10 de diciembre)

- [Ángel] Sobre rehacer la maqueta con el embudo de plantillas: «igual lo tengo que probar para ver
  cómo se siente. Todavía no es la versión final.»
- [Ángel] El pedido no es tan específico: «Te voy a poner un ejemplo de una fractura de diáfisis de
  radio, donde vamos a usar el sistema 3.5, placa DCP. No creas que la petición se hace de que
  placa de 6 orificios y 6 tornillos de 30 milímetros cada uno. Las medidas en cada paciente pueden
  variar. Lo que el médico regularmente pide es: 3 opciones de placas, o sea, placa de 5, 6 y 7
  orificios 3.5, para ajustar la que más se ajuste al paciente. Y regularmente pedimos la
  tornillera 3.5, que incluye tornillos corticales 3.5 y tornillos de esponjosa 4.0.
  Evidentemente pedimos todas las medidas. Es muy raro que un traumatólogo pida "quiero un
  tornillo de 30 milímetros, otro de 20, otro de 25", porque regularmente lo medimos de manera
  transquirúrgica. Cuando el médico pide, regularmente pide la tornillera, pero que venga completa.
  En ese caso podemos poner en la plantilla "tornillería 3.5 completa". El proveedor sabe que tiene
  que tener la tornillera completa.»
- [Ángel] Lo fino va en el consumo: «La cosa cambia cuando enfermería registra lo consumido durante
  la cirugía. Ahí sí anotamos el tornillo que se consumió: se anota la placa que se consumió, placa
  de 6 orificios 3.5 milímetros, y luego tornillo cortical 3.5 de medida 20 milímetros, tornillo
  cortical 3.5 de medida 22 milímetros, y a un lado la cantidad: si se consumió uno de 22, al lado
  1; si se consumieron 3 de 20, se anota tornillo cortical 3.5, de largo 20 milímetros y entre
  paréntesis los que se hayan consumido de esa misma medida. Así también aplica para los clavos
  Kirschner, etcétera. Lo fino ya se apunta, lo consumido, ya que el implante está colocado en el
  paciente, en la hoja de consumo.»
- [Ángel] Varias medidas y a veces dos placas: «Para la petición regularmente pedimos, de un
  sistema, una placa de 4, 5 y 6 orificios. También tienes que considerar eso en la plantilla del
  médico y para la petición del proveedor. Solamente se usará una placa por paciente o, de manera
  excepcional, 2 placas: un antebrazo, para radio y cúbito, o placas de húmero distal, una lateral
  y una medial. La plantilla de petición, así como lo ve el proveedor, también tiene que permitir
  esto.»
- [Claude] Consecuencia: pedido y consumo son dos cosas distintas. El pedido lleva piezas con las
  medidas a traer y juegos completos («tornillería 3.5 completa»); el detalle por medida y cantidad
  solo existe en lo consumido.

## Catálogo nacional y crítica a la primera maqueta (10 de diciembre)

- [Ángel] Catálogo nacional: «Para que veas cuál es como tal el catálogo de osteosíntesis y
  endoprótesis a nivel nacional que da el seguro. Se supone que todos los proveedores se tienen que
  adaptar a este catálogo. Este es el más reciente que encontré… Primeramente tenemos que dar de
  alta todo el catálogo del material en base a los estándares nacionales, que es con este formato.
  Y así nosotros ir armando las plantillas y también ir agrupando los sistemas.»
- [Ángel] Qué entra: «Únicamente vas a agarrar todo lo que corresponda con trauma y ortopedia.
  Cardiología, urología, implantes que no sean de ortopedia, no los vas a meter.» Después:
  «Maxilofacial por el momento se queda fuera. De columna sí entra todo: cervical, torácica,
  lumbar. Lo de neurocirugía que tenga que ver con cráneo, eso no.»
- [Ángel] «El catálogo nacional es público. Sí lo puedes guardar en el repo directamente.» (Queda en
  `docs/referencias/catalogo-nacional/`. El Excel del contrato sigue fuera del repositorio.)
- [Ángel] Sin depender de inteligencia artificial: «la aplicación no va a tener un bot con
  inteligencia artificial para que los agrupe… eso hay que dejarlo completamente automatizado por
  la aplicación con el código». Después matizó: «no es que sea mala la inteligencia artificial… pero
  genera un gasto extra y requiere conectar mediante API. Si hay alguna cuestión de IA que sea
  gratis y que podamos integrar, adelante, pero probablemente no lo haya.»
- [Ángel] La primera maqueta no le gustó: «No me agrada para nada, hay muchas cosas que le faltan.
  Aquí tenemos las plantillas, pero no hice cómo editarlas fácilmente, cómo agregarlas.» «Debe de
  ser fácil la creación de plantillas, edición de plantillas también. Eso debe de ser fácilmente
  accesible, no debe estar tan rebuscado… tus maquetas se ven bonitas, pero son difíciles de ver y
  de usar. Hay que estarle pensando cómo hacerle. Tiene que ser, como hemos planteado toda la
  aplicación, un funnel primeramente. Ya tenemos las claves, por un lado está el catálogo de
  claves; entonces debe de haber algo de agregar plantilla, crear plantillas o plantillas
  sugeridas, agregar o no claves, y así. Lo vamos a ir puliendo entre los dos.»
- [Ángel] Pidió investigar la ley de licitaciones y Compranet: cómo compiten los proveedores y
  cómo se dan de alta los catálogos.
- [Aceptada] (propuesta de Claude que Ángel no objetó, por confirmar al ver la maqueta) La base es
  el catálogo nacional precargado; el Excel del contrato solo dice qué claves están contratadas,
  a qué precio y con qué proveedor, empatando por clave exacta; el sistema se lee de la columna del
  Excel con código; los nombres cortos y en lenguaje ortopédico se preparan una sola vez y quedan
  como datos fijos. [Descartado] «la app propone nombres cortos» al subir cada contrato.

## Cotejo del Excel de ejemplo contra el catálogo nacional (solo conteos)

- De 199 claves del Excel, 190 existen en el catálogo nacional con descripción correspondiente
  (una de ellas con descripción distinta); 9 no aparecen: una parece error de un dígito, cuatro son
  de neurocirugía y las demás pueden ser de una versión anterior del catálogo.
- Lección para el diseño: al subir un contrato hay que señalar «clave que no está en el catálogo
  nacional» y «clave que existe pero con otra descripción», y que jefatura decida.

## Forma del Excel que compartió Ángel (10 de diciembre)

- [Ángel] «Aquí te comparto un contrato de prueba. Más o menos son así regularmente, pero pueden
  variar dependiendo de las unidades, pero para que te des una idea de cómo vienen y de la
  información que traen.»
- El archivo **no se copió al repositorio ni se cita ningún dato suyo**; aquí solo queda su forma:
  - Varias hojas: la tabla principal, una de presupuesto por hospital, una de sets e instrumental
    (texto, no sirve al catálogo) y hojas ocultas de resumen.
  - La tabla principal empieza varias filas abajo, tras títulos con celdas combinadas, y termina
    con una fila de totales.
  - Columnas: partida (una sola celda combinada para toda la tabla: «única»), renglón, **región
    anatómica**, **sistema (por nombre largo, sin número)**, la clave **partida en tres columnas**
    (grupo, genérico, específico), descripción oficial (muy larga, de cientos de letras), unidad,
    cantidad, precio unitario, monto y monto con IVA.
  - Algunas partes de la clave vienen como número y pierden los ceros de la izquierda.
  - Unos doscientos renglones, unos cuarenta sistemas, unas quince regiones anatómicas.
  - No trae el nombre del proveedor ni cantidades por clave; los mínimos y máximos vienen **por
    hospital** (procedimientos y presupuesto, con y sin IVA), en otra hoja.
- [Claude] Consecuencias: se agrega la región anatómica como agrupador de sistemas; la clave se
  arma juntando las tres columnas y reponiendo ceros; el proveedor se elige al subir; los montos
  mínimo y máximo se guardan por hospital; hacen falta nombres cortos para sistemas y claves.

## Propuesto por Claude en la primera respuesta (Ángel no lo ha objetado ni confirmado)

- [Claude] Orden: contrato del año → proveedor → partida → sistemas → claves con precio.
- [Claude] Cada clave tiene nombre oficial y nombres en lenguaje ortopédico (sinónimos).
- [Claude] Los precios nunca se sobrescriben; cada cirugía guarda el precio del día.
- [Claude] Carga del Excel en cuatro pasos: subir y elegir proveedor y año; confirmar qué columna es
  clave, nombre, sistema y precio; revisar diferencias contra lo vigente (nuevas, desaparecen,
  precio cambiado, posibles duplicados, sin juntar nada sola); aplicar todo o nada, con deshacer.
- [Claude] Empezar solo con Excel; PDF fuera por poco fiable en claves y precios.
- [Claude] Un precio de $1.00 o «no lo requiere» no es error (así vienen contratos públicos del IMSS).
- [Claude] El Excel real del contrato nunca va al repositorio; sirve solo para ver la forma.

## Hallazgos de la investigación (contratos públicos del IMSS de otros estados; solo para entender)

- Una partida agrupa varios sistemas, es de un solo proveedor y tiene importe mínimo y máximo.
- La numeración de sistemas es local de cada delegación.
- La clave se escribe 060.GGG.EEEE; una clave suele cubrir muchas medidas; una misma clave puede
  estar en dos sistemas.
- Vigencia anual o menor, hasta el 31 de diciembre; precio fijo durante la vigencia; ampliación de
  hasta 20 % por convenio.
- El anexo de precios trae: sistema, clave, descripción, presentación, marca, cantidad mínima y
  máxima, precio unitario sin IVA.
- El pago sale del vale de consumo firmado y foliado; el proveedor factura mensual.

## No se habló todavía

- Si el proveedor ve la medida opcional (se propuso que sí al elegir «clave + medida opcional»).
- Si la app avisa cuando el dinero del contrato se está agotando (bloque Administrativo).

## Cierre de la construcción (11-dic, modo entrevista)

- [Ángel] Si se cierra la pantalla a medio cotejo se pierden las decisiones: «Déjalo así» (sin
  borrador guardado).
- [Ángel] Operaciones (CIE-9) sugeridas por sistema: «Activas y luego corriges». Quedan puestas de
  fábrica y la jefatura las corrige desde la pantalla del sistema.
- [Ángel] Devengo: «Dejarlo listo y esperar». Material no construye pantalla de devengo ni captura
  consumo; se conecta cuando Administrativo tenga la hoja de consumo.
- [Ángel] Placa angulada infantil: «Dejarla activa».
- [Ángel] Desactivar un contrato o quitar una clave cuenta «Desde hoy»; lo anterior no se toca.
- [Ángel] Subida a pruebas: Quirófano avisa cuándo, integra `material` con lo suyo y sube todo el
  módulo junto; Material avisa a Quirófano cuando termine.

## A un operado no se le pide material (25 de diciembre)

- [Ángel, por el Project Manager: «Confirmar y repartir»] Un paciente ya operado, con su material elegido, decía
  «Falta elegir el material». A un operado no se le pide elegirlo: se enseña en solo lectura el de esa cirugía. Si
  tiene otra por hacer, esa sí pide el suyo.
- [Claude] «Va a otra cirugía» es: tiene otra en cola, programada o suspendida; se inició otra vez su protocolo;
  se le agregó un pendiente de material; o ya se eligió el nuevo. Si vuelve al protocolo sin marcar material, se
  le pregunta otra vez si requiere.

## Material de punta a punta: respuestas antes de la maqueta (22-dic, modo entrevista)

Encargo de Ángel, transmitido por la sesión de Quirófano: material completo lo lleva Material; primero
decirle en llano qué se construye, luego la maqueta de todo; no se construye hasta que la autorice.

- [Ángel] Cambio de hora o de turno el mismo día con el material ya confirmado: «No, solo ve la hora
  nueva». Sigue «Confirmado»; solo el cambio de DÍA lo regresa a «Solicitado».
- [Ángel] Urgencia o cirugía programada para hoy mismo: «No se pide confirmación». Se imprime el vale
  y se queda en «Solicitado»; nadie confirma en la app.
- [Ángel] Material usado al cierre: «No bloquea, queda pendiente». Se cierra sin llenarlo y queda
  marcado «Falta material usado» hasta que alguien lo complete.
- [Ángel] Vale impreso: «Un vale con las opciones». Una sola solicitud por paciente con sus opciones
  en orden, impresa al pedir.

### Correcciones a la 1.ª vuelta de la maqueta de punta a punta (22-dic)

- [Ángel] Longitudes al cierre: «además del calibre hay medidas de longitud, dichas medidas de longitud
  tendrán que ponerse a mano al completar la cirugía». Se captura en el cierre, por pieza usada:
  medida y cuántas. Sustituye lo de dejar la medida solo para la hoja de consumo de Administrativo.
- [Ángel] Al elegir una plantilla, «que la plantilla agregue todo de golpe, ej. Sistema DHS que incluye
  placa con barril corto, tornillo deslizante, tornillo de bloqueo de DHS, clavos K 2.0 mm y
  tornillería 4.5 mm, para no tener que agregar una por una».
- [Claude] Consecuencia: entra todo puesto y se quita lo que no se quiera. Cantidad y complemento
  siguen vacíos (la plantilla no manda sobre el médico) y dejan de ser condición para pedir.
- [Claude] Las otras dos placas del DHS (135° estándar y 150°) quedan opcionales, a un toque.
- [Ángel] «Podemos meter por default la mayoría, pero también debe de existir una forma de crear
  plantillas desde argus, y guardarlas para que los médicos de base las usen, las plantillas solo las
  podrá crear el jefe.»
- [Claude] Se crean en Configuración › Material › Sistemas y, como atajo solo para la jefatura, desde
  el panel de pedir. «Guardar como plantilla» sigue descartado para médicos y residentes. «El jefe»
  incluye a su suplente vigente, como ya estaba aceptado.
- [Ángel] «Una plantilla para un cerclaje obenque que incluya clavos K 2.0, 1.6 y alambre 2.0 mm por
  ejemplo, no es un sistema como tal pero son materiales que se usan en conjunto para una cirugía.»
- [Claude] Consecuencia: la misma clave puede ir varias veces en un sistema y en un pedido con distinta
  medida (K liso 2.0 y 1.6 son la misma 060.046.1263). Lo construido hoy lo impide (el pedido a medias
  no admite claves repetidas en la opción): hay que cambiarlo al construir.
- [Claude] El alambre blando del catálogo (060.046.0315) solo cubre 1.0 a 1.25 mm; no hay de 2.0.
  Preguntado a Ángel.

### Autorización de la maqueta de punta a punta (22-dic, 2.ª vuelta)

- [Ángel] «Autorizo todo», a la pregunta «¿Autorizas la maqueta para empezar a construir, incluido el
  cambio en Piso?». Manda `docs/maquetas/material-completo.html` (2.ª vuelta). El panel nuevo sustituye
  el vale de material de texto libre de Piso.
- [Aceptada] Venían dichas junto con la pregunta: una pieza sin contrato solo avisa y no detiene la
  confirmación de lo demás (la maqueta aún la detiene: se cambia al construir); en placas se anota el
  número de orificios, sin lado; el tornillo de bloqueo del DHS pide longitud; si las piezas de una
  opción son de dos proveedores, confirman los dos.
- [Aceptada] De la 1.ª vuelta: si al proveedor le falta una pieza de una opción, esa opción cuenta como
  que no la tiene; opción 2 confirmada con la 1 sin respuesta queda «Solicitado»; al reconfirmar, sus
  marcas anteriores vienen puestas; el concentrado suma todas las opciones; «No se usó» en el cierre;
  antes de aplicar un contrato se ven los pedidos que cambian; en la mesa, el material de Argus se lee
  del pedido.

### Alta del proveedor (23-dic)

- [Ángel] Eligió «Alta en un paso»: al darle acceso a un proveedor se elige su empresa y queda ligado.
  Autorizó cambiar la pantalla de Accesos solo para esto.

### Solicitud externa, cierre y subida a pruebas (23-dic)

- [Ángel] Ya enviada una solicitud de consulta externa, el médico no puede cambiar su material: «No, solo
  jefatura».
- [Ángel] «Salió como se planeó» no marca material usado: eligió «No marca nada». Cada quien marca solo
  lo que usó.
- [Ángel] Autorizó subir material al ambiente de pruebas de una vez y correr después las pruebas en
  GitHub: «Súbelo de una vez a pruebas y después inicia las pruebas».

### Piso, fecha quirúrgica, impresión y consulta externa (23-dic)

Lo marcado «por Piso» lo respondió Ángel a la sesión de Piso, que nos transmitió sus palabras.

- [Ángel, por Piso] Ingreso: «cuando se selecciona que sí, nada más continúa el flujo del ingreso. Y al
  último […] se va a generar el pendiente de elegir material de osteosíntesis. […] dentro de ese
  pendiente, ahí se tiene que abrir directamente la petición […] al elegir ese material, se queda guardado
  como tal en el paciente. Y ahí hay 2 opciones. 1, imprimir el vale. 2, no imprimir.»
- [Ángel, por Piso] «eso de ya lo entregué sin imprimir, no es necesario, solamente se selecciona el
  material y guardar material. Después del guardado, que se presente el botón de imprimir la solicitud».
- [Ángel] En toda la app: «Guardar y luego imprimir». Nada se abre solo. Sustituye lo de imprimir al pedir
  (22-dic).
- [Ángel, por Piso] Al programar: «si no tiene material, pues jefatura entonces tendrá que elegir el
  material».
- [Ángel, por Piso] Proveedor: «puede aparecerle al proveedor también, pero sin fecha […] para que sepa que
  está presente, pero que aún no tiene fecha. Eso se me hace mejor.»
- [Ángel, por Piso] «Cuando el paciente esté en piso sin fecha, el pedido del material se puede modificar.
  Pero una vez que el jefe ya le haya asignado fecha quirúrgica, eso solo será intercambiable por parte de
  jefatura. Residentes y médicos de base ya no pueden cambiar.»
- [Ángel, por Piso] «está bien quitarlo de deshacer, y está la cuestión de cambiar siempre disponible ahí en
  el piso. Evidentemente mientras no tenga fecha. Y sí, lo del vale en blanco pues lo puedes dejar.»
- [Ángel, por Piso] Con fecha y sin material todavía: «que un paciente de piso se le asigne fecha por parte
  de jefatura y todavía no se selecciona material, efectivamente cualquiera le puede poner su material
  directamente desde piso.»
- [Ángel, por Piso] Consulta externa: «desde que se genera la solicitud, y si van a ocupar material, deben de
  venir ya con su material. […] En dado caso que el médico elija que sí se va a ocupar material, entonces el
  siguiente paso en el flujo sería elegir qué material va a ocupar. Y entonces así el paciente siempre va a
  nacer con material.»
- [Claude] Un pedido que solo quedó escrito (el vale de antes) cuenta como ya pedido: con fecha, solo lo
  completa la jefatura.

## «Sin contrato» solo en la gestión (25 de diciembre)

- [Ángel, por el Project Manager: «Confirmar y repartir»] «Sin contrato» solo en la gestión de material:
  sistemas, proveedores y Excel. Ya no sale en cada pieza al pedir, ni en la tarjeta del pedido, ni «Sin
  proveedor este año» al elegir el sistema. Cambia lo aceptado el 22-dic («una pieza sin contrato solo
  avisa»). Sigue sin detener nada.
- [Claude] La misma regla quitó «Sin proveedor» de cada opción en la tarjeta de la jefatura.

## La misma clave con distinta terminación (27 de diciembre)

- [Ángel, por el Project Manager] La misma clave del catálogo con terminación .01 y .02: «Son piezas distintas».
- [Project Manager] Cada una con su precio y su terminación a la vista, también al pedir material y en la hoja de
  consumo. Al volver a subir un contrato guardado, ni se duplican ni se pierde lo pedido. Donde ya se juntó alguna,
  avisar que conviene subirlo de nuevo, sin cambiar nada solo.
- [Claude] No elegir la terminación no impide pedir ni guardar lo usado: se dice que falta. Todas las terminaciones de
  una clave las trae el mismo proveedor a la vez.
- [Claude] La clave sola junto a otras con terminación es una pieza más, con su renglón y su precio.
