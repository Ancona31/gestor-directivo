# Material de osteosíntesis: catálogo, proveedores, contratos y sistemas (especificación)

Estado: **configuración construida** (etapa A, 23-dic, rama `material-a`); **construidos el
pedido, el vale, la base del proveedor y el material usado** (etapa B, 23-dic, rama `material-b`), sin
ponerlos todavía en las pantallas; **construida la página del
proveedor** (etapa D, 23-dic, rama `material-d`; §7 bis); **conectados el pedido y el material usado en
Quirófano** (etapa C, 23-dic, rama `material-c`; §7 ter). Falta Piso, que lo conecta su sesión. El origen de cada punto,
con las palabras de Ángel, está en `origen/material-de-osteosintesis.md` y
`origen/proveedor-de-material.md`. Maqueta que manda: `docs/maquetas/material-completo.html`
(autorizada por Ángel el 22-dic; antes, `material-configuracion.html`). Este documento sustituye lo que dicen de material
`quirofano-servicio.md` §6 bis, `auditoria/MODELO-DE-DATOS.md` §5 y la maqueta
`quirofano-material.html` (ver §12).

## 1. Dónde vive y quién entra

- **Configuración → Material** (`/configuracion/material`). Solo jefe y suplente. Mudarlo a
  Administrativo se valorará cuando ese bloque exista.
- Tres secciones, en este orden: **Proveedores y contratos · Catálogo de claves · Sistemas de
  osteosíntesis**.
- Médicos y residentes: buscan y piden; ven claves y nombres, **nunca precios**.
- Proveedor: solo sus piezas de los pedidos que le tocan y las observaciones; nunca precios.
- Los precios se filtran en la base, no en pantalla.
- La palabra «plantilla» no se usa aquí (en la app es la plantilla de personal).

## 2. El modelo, en llano

| Cosa | Qué es |
|---|---|
| **Catálogo de claves** | El catálogo nacional del IMSS (osteosíntesis y endoprótesis), solo trauma, ortopedia y columna: 548 claves precargadas (`docs/referencias/catalogo-nacional/`). Fuera: maxilofacial, cráneo y otras especialidades. Cada clave: clave de 10 dígitos (060.GGG.EEEE), descripción oficial, **nombre corto**, otros nombres con que se busca, y estado vigente o excluida. No se borran. |
| **Clave propia del servicio** | La que agrega la jefatura cuando la pieza no está en el catálogo nacional: la clave que usa el servicio (2 a 20 letras, números, puntos, guiones o diagonales) y la descripción del componente. Solo existe en ese servicio y siempre se ve marcada «Propia del servicio». |
| **Proveedor** | La empresa que trae material. Sus personas entran con nombre y PIN (Acceso). |
| **Contrato** | De un proveedor: número, año, vigencia desde–hasta, partida (dato opcional), montos mínimo y máximo si se conocen, extensiones anotadas. |
| **Grupo del contrato** | La agrupación con que viene el Excel del proveedor («Grupo 3 · Placas y tornillos para pequeños fragmentos»). Dato del contrato; el médico no lo ve. |
| **Clave contratada** | Una clave dentro de un contrato: precio unitario sin IVA, grupo, y si vienen: cantidad máxima, marca, fabricante, registro sanitario. |
| **Sistema de osteosíntesis** | Lo que el médico escoge al pedir («DHS», «Diáfisis de radio», «Clavo de tibia»): nombre corto, para qué se sugiere, y una lista de **piezas** (claves) y **juegos completos**. Sin cantidades ni proveedor; medida fija solo si define la pieza. Solo jefatura los crea. |
| **Juego completo** | Una tornillería con nombre («Tornillería 3.5 completa» = corticales 3.5 y esponjosa 4.0, todas las medidas), definida una vez con sus claves. Solo tornillería. |
| **Equivalencia** | Dos claves que jefatura declaró «son la misma pieza». |

Reglas:

- **El proveedor sale de la clave**: cada clave contratada pertenece al contrato de un proveedor.
- **Una clave (y un grupo) solo puede estar con un proveedor en un mismo periodo.** Si se intenta
  repetir, la app detiene y pregunta: «Pasarlo a este proveedor» o «Dejarlo donde está». El cambio
  cuenta desde la fecha de inicio del contrato nuevo.
- Los precios nunca se sobrescriben: cada contrato guarda los suyos. Un precio de $1.00 es válido.
- Solo se puede pedir lo que está en el catálogo: las claves nacionales y las propias del servicio
  (Ángel, 29-dic-2026; antes, solo las nacionales). No existe la pieza «sin clave».
- **No puede haber dos claves para la misma pieza** (Ángel). Al agregar una propia, la base no acepta la misma
  clave ni la misma pieza, y enseña las parecidas antes de dejar agregarla.
- Sin inteligencia artificial dentro de la app: nombres cortos, otros nombres y sistemas sugeridos
  son datos preparados una vez y revisados por jefatura; el cotejo es por código.
- No se guardan lotes ni devoluciones (descartado por Ángel).

## 3. Proveedores y contratos

Embudo: **Agregar proveedor** (nombre, contacto) → **Agregar contrato** (número, año, vigencia,
partida opcional) → **¿Qué trae?**: «Subir su Excel» (recomendado) o «Agregar grupos a mano» (salen
primero los grupos sin proveedor; las piezas llegan sin precio y se les pone después).

Ficha del proveedor: datos; contrato vigente abierto y anteriores plegados; dentro del contrato sus
grupos y claves con precio, «Agregar grupo», «Quitar grupo», «Mover pieza a otro grupo», «Subir su
Excel», «Discrepancias resueltas»; «Agregar contrato» para el año siguiente; personas con acceso en
solo lectura (se administran en Acceso).

**Fin del contrato sin contrato nuevo:** sigue vigente solo, con el letrero «En extensión desde…»,
mismo proveedor y precios. Jefatura puede anotar cada extensión (fecha y dinero autorizado). **La
app nunca impide pedir material**, ni por fecha vencida ni por dinero agotado: el pedido es la
evidencia de que la cirugía hace falta.

## 4. Subir el Excel del contrato y cotejarlo

1. **Archivo.** Se lee en el navegador; no se guarda el archivo, solo sus renglones. Solo Excel
   (PDF fuera).
2. **Columnas.** La app propone hoja, fila de encabezados y qué columna es clave, descripción,
   grupo y precio; jefatura confirma («Así está bien»). Mientras falte la columna de la clave o la de
   la descripción, quede una duda o ningún renglón salga con una clave válida, ese botón no se puede
   tocar y junto a él dice qué falta. Si salen válidas menos de 1 de cada 5, avisa y deja seguir. Las palabras del encabezado dicen qué columna
   puede ser y los renglones de abajo, cuál es (CLAVES, CÓDIGO, DESC o GEN/ESP solo cuentan si abajo hay
   claves o textos). Entre hojas, primero las que sí sacan claves. Con varios precios se toma el unitario
   solo si el encabezado lo dice («unitario», «P.U.») o el que dice «sin IVA»; un máximo, un mínimo o un
   total nunca se toma solo. Si dos columnas de clave, descripción, precio o cantidad máxima no traen lo
   mismo, el campo queda «Sin reconocer» y hay que señalarlo o elegir «No viene». Sin columna de precio
   se sigue como siempre. El acomodo se recuerda por proveedor y se reconoce por los encabezados: sirve
   aunque la hoja cambie de nombre o la fila se mueva. Si cambió un encabezado señalado, esa columna no se
   adivina: se propone de nuevo o queda «Sin reconocer»; lo guardado sin encabezados no se usa. Los
   encabezados se buscan en las primeras 60 filas, primero en las hojas a la vista. Antes de confirmar se
   ven hasta tres renglones del archivo (si hay, uno al que se le agregaron ceros; de grupos distintos):
   de qué hoja y fila salió, cómo venía la clave, cómo quedó, su descripción y su precio; cambian al
   señalar otra columna. Debajo, una línea: con qué catálogo se comparan y que nada se guarda hasta
   aplicar. Debe aguantar: encabezados
   abreviados (GPO · GEN · ESP, CLAVES, DESC), varias hojas (algunas ocultas o que no son tabla), títulos y celdas combinadas, fila de
   totales, partida en una sola celda combinada, **clave partida en tres columnas** (grupo,
   genérico, específico) a veces sin ceros a la izquierda, descripciones muy largas, mínimos y
   máximos por hospital en otra hoja.
   Dice cuántos renglones con algo escrito se saltó y en qué filas (títulos, notas, totales); si después de los
   totales quedan claves, avisa aparte. Una clave con terminación (060.725.5338.00.01) se compara con la parte del
   catálogo, se guarda completa y se ve en los ejemplos.
3. **Cotejo contra el catálogo nacional, por clave y por descripción** (palabras y medidas en
   común). Cajas con conteo:
   - **Cuadran:** solo si se cumplen las tres (migración 1404):
     1. El catálogo trae el 75 % de lo que dice el contrato, o el contrato trae el 90 % de lo que dice el
        catálogo con todos sus números.
     2. Todos los números del contrato están en el catálogo. «3.5mm» es «3.5 mm».
     3. Ninguna otra clave del catálogo corresponde mejor, igual o casi igual (a 0.05 o menos, en una escala de
        0 a 1). No compite una clave a la que le falte un número del contrato. Si el contrato copia palabra por
        palabra lo que dice la clave, solo cuenta el empate exacto.
   - **La descripción no coincide** (la clave existe, pero el texto es de otra): el caso de
     «cobran una clave con otra descripción». Aquí cae también **todo lo dudoso**: un número que no
     coincide y los empates. Nunca se acepta solo.
   - **La clave no está en el catálogo** (error de dígito, o clave de una versión anterior).
   - **Precio fuera de lo esperado** (más de 3 veces o menos de un tercio del año anterior).
   - **Clave o grupo que ya trae otro proveedor.**
   Cada diferencia se ve lado a lado, **«El contrato dice» / «El catálogo dice»**, con lo que no
   coincide marcado y, si aplica, «Esa descripción corresponde a la clave…» o, si no hay una segura,
   «También puede ser la clave…». Acciones: «Homologar
   con el catálogo» · «Es otra clave» (con sugerencia) · «Excepción» (con nota; queda quién y
   cuándo) · «Dejar fuera». En precio: solo excepción o dejar fuera.
   Las que **no están en el catálogo** se pueden dejar fuera juntas: un botón enseña cuáles son (y a
   qué clave se parecen), se confirma y queda «Deshacer» a la vista hasta aplicar. Lo demás se decide
   siempre una por una; nada se homologa en bloque.
   Los porcentajes salieron de un solo contrato: con otro proveedor hay que volver a medir. Cambiar la
   regla solo afecta los cotejos nuevos; lo aplicado queda como estaba.
4. **Aplicar**, todo o nada, solo cuando no queda ninguna por decidir. Muestra el resumen, los
   **pedidos abiertos que cambian de proveedor** y qué sistemas quedaron completos o con piezas no
   contratadas. Se puede deshacer. Las decisiones quedan en «Discrepancias resueltas» del contrato,
   como respaldo de jefatura.

## 5. Catálogo de claves

Buscador en lenguaje ortopédico («tornillo cortical» encuentra la clave) y categorías con conteo;
nunca una lista de cientos. Ficha: nombre corto (editable), nombre oficial plegado, otros nombres,
«Contratada este año · proveedor · precio» o «No contratada este año», sistemas que la llevan,
equivalentes. Actualizar el catálogo nacional es una carga nueva de datos; una clave que el IMSS
excluye queda marcada «excluida» y un contrato vivo puede seguir usándola.

**Clave personalizada** (Ángel, 29-dic-2026: «en catalogo de claves se puede añadir, clave personalizada, donde
se agrege la clave especial y la descripcion del componente»; maqueta aprobada ese día):

- La agrega solo la jefatura (jefe o suplente), con «Agregar clave personalizada», arriba del catálogo o en «Sin
  resultados», que ya trae puesto lo que se buscó. Pide dos cosas: clave y descripción.
- Mientras se escribe, compara con las nacionales y las propias, también las que ya no se ofrecen:
  - la misma clave, sin contar puntos, guiones, espacios ni mayúsculas: «Esa clave ya existe», no se agrega;
  - la misma pieza con otras palabras: «Esa pieza ya tiene clave», no se agrega;
  - una parecida: «Se parece a esta». Con «Es esta» se abre la que ya existe y no se agrega nada; con «Es otra
    pieza: agregarla» sí se agrega.
- Desde ese momento todo el servicio la encuentra y la pide, y puede ir en sistemas, en juegos y en lo usado.
  Sale en la categoría «Propias del servicio», la primera.
- «Deshacer» la quita solo si nadie la ha usado. Después, en su ficha: «Ya no ofrecerla» y «Volver a ofrecerla». Lo que
  ya se pidió con ella se conserva.
- Su ficha dice quién la agregó y cuándo. No tiene nombre oficial ni se declara equivalente de otra.
- Los contratos y el cotejo del Excel siguen solo con las claves nacionales: con una propia, el pedido queda
  sin proveedor.

## 6. Sistemas de osteosíntesis

- Lista con buscador; cada sistema dice quién lo trae este año («Repartido entre 2 proveedores»,
  «1 sin contrato» si aplica). **Sistemas sugeridos** ya preparados (por hueso y tipo de fractura, y
  endoprótesis), con «Usar», «Ajustar» o «Descartar».
- **Crear sistema**: nombre y región (o tomar las piezas de un grupo del contrato) → piezas y juegos,
  buscar y tocar → qué viene puesto y qué es opcional → Guardar. **Duplicar y ajustar** hace lo mismo
  a partir de otro. No se permiten dos sistemas con el mismo nombre. Cada uno dice «De fábrica» o «De
  la jefatura».
- **«Viene puesta» u «Opcional»** en cada renglón: al elegir el sistema entra de golpe todo lo que
  viene puesto; lo opcional queda a un toque. Al menos algo tiene que venir puesto.
- **Medida fija**, opcional y solo cuando define la pieza («2.0 mm» del clavo Kirschner). La misma
  clave puede ir varias veces con distinta medida; lo que no se repite es clave y medida. Fuera del
  rango del catálogo se avisa, no se impide.
- **Los sistemas sugeridos quedan activos desde el primer día** (141, en
  `docs/referencias/catalogo-nacional/sistemas-sugeridos.csv`) y **se pueden pedir aunque no haya
  contrato cargado**: sin contrato, el pedido sale sin proveedor y lo confirma jefatura a mano; al subir
  los contratos se homologan solos por clave.
- **«Sin contrato» y «Sin proveedor este año» solo se dicen aquí, en la gestión del material** (sistemas,
  proveedores y Excel), nunca al pedir ni en el pedido (Ángel, 25-dic).
- De fábrica son opcionales los desechables de artroscopia y las otras dos placas del DHS; lo demás
  viene puesto. «Cerclaje obenque»: clavo K de 2.0 y de 1.6 mm y alambre de cerclaje.
- No se pide instrumental ni equipo de colocación: el proveedor está obligado a traerlo.
- Vista previa «Así lo verá el médico» y «Así lo verá el proveedor».

## 7. El pedido

- Hasta tres opciones, la primera obligatoria. Cada opción: un sistema de osteosíntesis, o un
  pedido a medida (piezas escogidas del catálogo). Nadie elige proveedor.
- **La plantilla no manda sobre el médico.** De cada pieza, quien pide llena **«¿Cuántas vas a
  ocupar?»** y el **complemento** en un campo corto («5, 6 y 7 orificios»), los dos vacíos de
  inicio, con sugerencias de llenado según la pieza. Los juegos completos no llevan campos.
- **«Observaciones»**, opcional y corto, con ese nombre y nada más (no debe invitar a escribir
  material que no se encontró). Lo escribe quien pide; lo ven jefatura y el proveedor.
- Pieza suelta que traen dos proveedores: va con el proveedor que ya está en esa opción.
- Opción repartida entre dos proveedores: cada uno ve y confirma su parte; queda «Confirmado» cuando
  los dos confirmaron.
- **Estados:** Falta elegir el material → Solicitado → Confirmado (dice qué opción si había varias) o Sin existencia.
  Una pieza sin contrato no detiene lo demás y no se avisa, ni a la jefatura: eso solo se ve en la gestión
  del material (Ángel, 25-dic; cambia lo del 22-dic). Si nadie trae nada, lo confirma jefatura. Quién trae
  cada opción sí se le dice a la jefatura.
- **Ya operado** (Ángel, 25-dic): no se le pide elegir material. Se ve el de esa cirugía en solo lectura (piezas
  y vale); si se operó sin pedido, se dice. Si va a otra cirugía (tiene otra por hacer, volvió al protocolo o
  se le agregó un pendiente de material), esa pide el suyo y no hereda ni el pedido ni la respuesta de la
  anterior. Lo que se agrega después de salir de quirófano ya es de la siguiente, aunque la nota se cierre más
  tarde. Con la nota abierta, si la cirugía no tiene pedido, lo que se elija es de ella
  (aunque vaya retrasada); si ya lo tiene y pasó su hora, otro pendiente abre un pedido aparte. Al cerrar se cancela el pendiente de material de esa cirugía. Anular el cierre lo devuelve a «por hacer».
- **Lo que jefatura marca a mano** manda sobre lo anterior; una respuesta del proveedor posterior y
  contraria la quita. También caduca si cambia el día o el proveedor.
- **Cambiar el pedido:** la opción que queda igual conserva su respuesta; la que cambia en piezas,
  medidas o cantidades vuelve a «Solicitado».
- **Solo cuenta lo pedido como material** (1413): un laboratorio u otro pendiente pedido no sale como material en la ficha ni crea un
  pedido al programar. Lo que ya había nacido así, sin elegirse ni confirmarse, quedó anulado.
- **Se egresa a un paciente programado** (1413): su pedido se aparta y deja de contar para todos. Si se deshace
  y la cirugía recupera su día, vuelve igual: piezas, respuestas y lo marcado a mano (a otra hora, con «Hora
  nueva»). Si no lo recupera, o cambió quién trae una pieza, queda «Solicitado». Si entre tanto alguien pidió otro,
  vale ese. Solo el egreso aparta; las demás suspensiones siguen igual. Si la cirugía ya estaba suspendida, su pedido
  también se aparta y, al deshacer, regresa con lo contestado y lo marcado. La que quitó un egreso no se reprograma: el
  camino es deshacerlo. Si alguien ya la cambió, su pedido no regresa.
- **Cambia el día:** vuelve a «Solicitado». **Cambia la hora, el turno o la sala:** sigue confirmado,
  con aviso. **El mismo día** no se pide confirmación: vale el papel.
- **Vale:** uno por paciente, con sus opciones en orden y su folio propio, con prefijo para no
  confundirlo con el vale de Piso («M-000005»); queda anotado si se imprimió. Lo que no lleva número sale en
  blanco para llenarse a mano.
- **Guardar y luego imprimir,** en toda la app: «Guardar material» y, ya guardado, «Imprimir solicitud», sin
  obligar. Nada se abre solo.
- **«No se imprimió» y «Dejar sin imprimir»** (Ángel, 26-dic; 1414): el navegador no dice si la hoja salió, así
  que queda como impresa y se ofrece corregirlo, en el aviso y, por 10 minutos, en la tarjeta. La primera quita
  solo esa impresión y abre otra vez la impresión; la segunda solo la quita. Si había otra impresión, queda la
  anterior; la de otra persona no se quita. No reabren el pendiente ni tocan el material. Si no se pudo guardar, se dice.
- **Quién lo pide y quién lo cambia** (lo decide la base; la jefatura es el jefe o su suplente vigente):

  | | Sin pedido | Ya pedido |
  |---|---|---|
  | Internado sin fecha | Cualquiera del servicio | Cualquiera del servicio, aunque ya esté confirmado |
  | Internado con fecha | Cualquiera del servicio | Solo la jefatura |
  | Consulta externa, ya enviada | Quien la envía (o completa el pedido si falló) | Solo la jefatura |
  | Urgencia | Cualquiera del servicio | Solo la jefatura |

  «Con fecha» es que ya ocupa un lugar en el quirófano; si se le quita, vuelve a poder cambiarse. Ver e
  imprimir es de todos. Quien no puede cambiarlo ve por qué.
- **Lo consumido es fino** (Administrativo): pieza por pieza, con su medida y cuántas, escogida del
  catálogo y no escrita, para que clave y descripción vayan siempre juntas. Se dice qué opción se
  usó, o «No se usó»; longitud en mm u orificios. Lo que falta se marca en la lista «Material usado»
  y nunca detiene el cierre.

## 7 bis. La página del proveedor (`/proveedor`)

- **Al entrar:** solo lo que ya tiene fecha, de hoy a un mes, por semana o por día. En la computadora,
  lista y cirugía lado a lado; en el teléfono, una y luego la otra.
- **Cada cirugía:** paciente, NSS y agregado, diagnóstico, día, turno y hora, médico, observaciones y
  su material por opciones en orden. Nunca precios, ni la operación, ni nombres de otras empresas.
- **Confirmar:** una casilla por renglón (un juego completo es una sola), «Tengo todo» o «No la tengo»
  por opción, nota opcional y un botón. Lo que no se marca cuenta como que no lo tiene. No se confirma
  hasta que cada opción diga algo. Puede cambiar su respuesta hasta el día anterior.
- **Cambió de día:** sus marcas vienen puestas (también «No la tengo») y dice qué día era. **Cambió de
  hora o turno:** solo se avisa. **Opción nueva** entre las ya contestadas: dice cuál es. **Hoy y
  urgencias:** solo se ven.
- **Si el pedido cambia mientras marca,** no se guarda nada: se pone al día y lo dice. Sin conexión o con
  la sesión terminada, sus marcas siguen a la vista.
- **Concentrado:** «Esta semana» o «Hasta un mes»; suma todas las opciones y cuenta aparte lo pedido sin
  número; se imprime.
- **Cirugía cancelada** (Ángel, 26-dic: «solamente un aviso discreto, que tal cirugía se canceló. Y ya.»): un
  renglón gris arriba de la lista, con el paciente y el día, solo para quien llevaba material en ella. No dice el
  motivo ni que se egresó. Se quita si se deshace o al pasar ese día. La que ya no tenía fecha no se avisa.
- **Próximos por programar:** aparte y discreto, solo lectura, con los textos de Ángel y «Sin fecha». Sale
  desde que se guarda en Piso.
- **Ligar la cuenta con su empresa:** alta en un paso: en Accesos, al dar el acceso (o en «Cambiar
  datos») se elige su empresa de Material y queda ligada. Si la empresa no está activa en Material, la
  cuenta se crea y Accesos avisa que no verá cirugías. De respaldo, Configuración › Material ›
  Proveedores, ficha de la empresa › Personas con acceso › «Ligar una persona». Sin liga, el proveedor ve «Falta ligar tu cuenta: avisa a la jefatura». Una cuenta ve una
  sola empresa; una empresa puede tener varias cuentas.

## 7 ter. Dónde se ve en Quirófano

- **Mi servicio:** cada bloque lleva una caja con su color (verde confirmado, naranja por confirmar o por
  elegir, rojo sin existencia) y cada renglón de «Por programar», su estado. Desde ahí, «Elegir material» o
  «Ver material»; en la ficha, la tarjeta completa. Pide, cambia y confirma a mano la jefatura; médicos y
  residentes ven el pedido e imprimen la solicitud.
- **Mesa de la colegiada:** «Material» entre los requisitos, leído del pedido, con «Ver pedido»; si falta, la
  jefatura lo pide ahí mismo, también en el teléfono. No impide apartar. En las cirugías de otros servicios, como siempre.
- **Solicitud de consulta externa:** al tocar «Sí», lo que sigue es elegir el material: el panel se abre solo
  (con las flechas del teclado, hasta Enter o Espacio). Sin material elegido no se envía; con «No», ningún
  toque de más. Se pide al enviar y, al final, queda «Imprimir solicitud». Si algo
  falla, el paciente ya quedó en la cola y se reintenta con lo mismo que eligió; no se duplica. Ya enviada
  la solicitud, su material solo lo cambia la jefatura.
- **Urgencia:** «Elegir material» en el formulario, solo si aplica; se pide al guardar. Al final queda
  «Imprimir solicitud» junto al paquete de urgencia, y el material, «Solicitado» sin pedir confirmación. Si el pedido falla, la urgencia ya quedó y se
  pide otra vez con lo mismo. En «Urgencias de la guardia», su estado y «Ver material»; mientras no se haya
  pedido, lo pide cualquiera del servicio; después lo cambia la jefatura.
- **Cierre:** qué opción se usó, o «No se usó», con sus medidas. **Nunca detiene el cierre.** «Salió como se
  planeó» no marca material usado: cada quien marca solo lo que usó. Lo que falte
  queda en «Falta material usado» (barra o campana de Mi servicio, y la página del cierre) y lo completa
  cualquiera del servicio. También si el material se había pedido solo escrito.
- **Si el jefe anula el cierre,** lo anotado no se borra: no sale pendiente mientras la cirugía no esté
  cerrada, viene puesto al volver a cerrar y se puede corregir.

## 8. Cambio de contrato o de proveedor con pedidos abiertos

Manda la fecha de la cirugía: con fecha dentro del contrato anterior, se queda con su proveedor;
con fecha posterior o sin fecha, pasa solo al proveedor nuevo y vuelve a «Solicitado». La lista se
ve antes de aplicar (al aplicar el Excel y en «Pasarlo a este proveedor»). Se marcan aparte los pedidos con una clave que ya no está contratada (se
ofrece su equivalente) y los sistemas que quedaron con piezas sin contrato.

## 9. Lo que queda listo para el devengo (Administrativo)

Cada pieza usada guardará clave, medida, cantidad, contrato, proveedor, cirujano, fecha y **el
precio de ese día, congelado**. Con eso se puede sumar por contrato, proveedor, sistema, cirugía,
cirujano y mes, y comparar contra el monto máximo y sus extensiones. La captura de lo usado ya existe
(etapa B; el precio solo lo lee jefatura); las gráficas y los avisos son de Administrativo.

## 10. Contrato de datos

Toda tabla con unidad y servicio obligatorios, seguridad por fila forzada, únicos que incluyen el
servicio, sin borrado desde la app y prueba con dos unidades. Nombres propuestos:

`claves_material` (catálogo, nombres y búsqueda) · `claves_material_propias` (las que agrega cada servicio) · `claves_equivalentes` · `empresas_proveedoras` ·
`contratos_material` · `contrato_extensiones` · `contrato_grupos` · `contrato_claves` (precio y
datos por clave) · `contrato_discrepancias` · `importaciones_contrato` e `importacion_renglones` ·
`sistemas_material` y `sistema_renglones` (pieza o juego) · `juegos_material` y `juego_claves`.

- **Para el pedido (Quirófano):** buscar claves por texto (sin precios); listar sistemas con sus
  renglones; función que, dadas las claves de una opción y la fecha, devuelve el proveedor de cada
  una. El pedido guarda por renglón: clave o juego, cuántas, complemento y proveedor resuelto.
- **Para la programación:** estado por opción y por proveedor, y el aviso «vuelve a Solicitado».
- **Para la página del proveedor:** sus renglones y las observaciones. La `referencia` de su sesión
  (Acceso) es el id de `empresas_proveedoras`.
- **Para Administrativo:** la clave contratada y su precio en una fecha.
- Migraciones: 1265–1290. Plan técnico: `docs/propuestas/material-plan-tecnico.md`.

## 11. Plan de construcción por etapas

1. **Catálogo de claves**: tablas, carga del catálogo nacional con nombres cortos, buscador,
   ficha, permisos y pruebas de dos unidades.
2. **Proveedores y contratos a mano**: proveedor, contrato, grupos, claves con precio, extensiones,
   regla de una clave un proveedor.
3. **Sistemas de osteosíntesis**: juegos, sistemas, sugeridos, vistas previas.
4. **Subir el Excel y cotejo**: columnas, cotejo, decisiones, aplicar, deshacer, registro.
5. **Proveedor solo y cambio de contrato**: la función que resuelve el proveedor y la lista de
   pedidos que cambian; entrega del contrato de datos a Quirófano.
6. **Listo para devengo**: precio congelado al registrar lo usado (con Administrativo).

Las etapas 1 a 4 no dependen de Quirófano; la 5 se coordina con ellos.

## 12. Qué cambia en lo ya escrito (avisar a Quirófano)

- `quirofano-servicio.md` §6 bis y `quirofano-material.html`: ya no hay «plantilla» con proveedor;
  el médico escoge un sistema de osteosíntesis; «a medida» no pide proveedor; fuera «sin clave» y
  «Guardar como plantilla»; entran «¿Cuántas vas a ocupar?», complemento, juegos completos y
  «Observaciones» (las ve el proveedor); una opción puede tener dos proveedores.
- `MODELO-DE-DATOS.md` §5: lo que ahí se llama «partida» es una clave contratada; el catálogo base
  es el nacional.
- El vale de Piso (texto libre) se cambia por el pedido nuevo cuando Quirófano lo construya.

## 13. Lo aprendido de la ley y las convocatorias públicas (solo para entender)

Ley de adquisiciones de 2025 y reglamento de diciembre de 2025; en osteosíntesis gana el precio
más bajo entre quienes cumplen y la partida completa va a un solo proveedor; cada delegación agrupa
y numera a su modo cada año; lo estable es la clave de 10 dígitos, cuyas altas y bajas hace el IMSS
central; el pago sale del vale de consumo firmado. La app no se conecta con ningún sistema del
gobierno ni del IMSS.

## 14. Pendiente

1. Revisión de Ángel de los nombres cortos y de los sistemas sugeridos (propuestas en
   `docs/referencias/catalogo-nacional/`).
2. Quién construye y con qué números de migración (acordar con Quirófano).
3. Si se puede pasar una sola clave a mano de un proveedor a otro (hoy: solo el grupo entero, o
   desde el cotejo).
