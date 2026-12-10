# Material de osteosíntesis: catálogo, contratos y proveedores (especificación)

Estado: **planeación, nada construido** (10 de diciembre de 2026). El origen de cada punto está en
`origen/material-de-osteosintesis.md` y `origen/proveedor-de-material.md`. Esta especificación
corrige lo que dicen de material `quirofano-servicio.md` §6 bis, `auditoria/MODELO-DE-DATOS.md` §5 y
la maqueta `quirofano-material.html` (ver «Qué cambia en lo ya escrito»).

## 1. El modelo, en llano

| Cosa | Qué es | Dura |
|---|---|---|
| **Empresa proveedora** | La empresa que trae material. Las personas que entran con nombre y PIN (Acceso) pertenecen a una empresa. | Años |
| **Contrato** | El del año: número, ejercicio, vigencia (desde–hasta), estado (en revisión · vigente · terminado). Un contrato puede repartirse entre varias empresas. | Un año o menos |
| **Partida** | El paquete que gana una empresa dentro del contrato: número, nombre, **una sola empresa**, monto mínimo y máximo si vienen. | Lo que el contrato |
| **Región anatómica** | Agrupador de sistemas tal como viene en el contrato (cadera, rodilla, grandes fragmentos…). Sirve para navegar y filtrar. | Años |
| **Sistema** | El implante con todo lo que ocupa (DHS, grandes fragmentos, PFN…). Es del servicio y **sobrevive de un año a otro**; cada contrato dice en qué partida cae ese año (y por tanto qué empresa lo trae). | Años |
| **Clave** | La clave con que cobra el proveedor (060.xxx.xxxx): nombre oficial, nombre corto y nombres en lenguaje ortopédico. Sobrevive de un año a otro. | Años |
| **Renglón del contrato** | Una clave dentro de un sistema en un contrato: precio unitario sin IVA, cantidad mínima y máxima, presentación y marca si vienen, y la marca «no se requiere». Una misma clave puede estar en dos sistemas, con renglón propio en cada uno. | Lo que el contrato |
| **Equivalencia** | Dos claves que jefatura declaró «son la misma pieza» (o «son distintas», para que no se vuelva a sugerir). | Años |
| **Plantilla de pedido** | Un pedido armado para una cirugía («DHS», «Tobillo con semitubular»): un sistema, sus claves y cantidades. **Sin proveedor.** Solo jefatura las crea. | Años |

Reglas del modelo:

- Un sistema solo puede estar en una partida vigente a la vez; así el proveedor de un sistema en una
  fecha es siempre uno.
- Los precios **nunca se sobrescriben**: un contrato nuevo es una versión nueva; lo viejo queda
  como estaba. Un precio de $1.00 es válido; «no se requiere» no es precio cero, es una marca.
- La medida no forma parte de la clave: se escribe aparte, opcional, en cada renglón del pedido.
- No existe la pieza «sin clave»: **solo se puede pedir lo que está en el catálogo vigente**.

## 2. Cómo se asigna solo el proveedor

Nadie elige proveedor al pedir. La app lo resuelve así, tomando como fecha la de la cirugía (o la de
hoy si aún no tiene fecha):

1. **Opción con plantilla o con sistema:** el proveedor es la empresa de la partida donde está ese
   sistema en el contrato vigente en esa fecha.
2. **Pieza suelta agregada a la opción:** si el proveedor de la opción tiene esa clave en su
   contrato (en cualquiera de sus sistemas), se le pide a él. Solo si no la tiene, va con la empresa
   que sí la trae.
3. **Pedido a medida:** el médico escoge claves en el buscador; cada resultado dice de qué sistema
   es («Tornillo cortical 4.5 · Grandes fragmentos») y el proveedor sale de ese sistema. Para la
   siguiente pieza se prefiere al proveedor que ya está en el pedido (regla 2).
4. **Equivalentes:** en el buscador sale una sola, la del sistema que se está pidiendo.

Si una opción queda repartida entre dos empresas, cada una ve y confirma solo sus claves y la opción
queda «Confirmado» cuando las dos confirmaron; el detalle muestra quién falta.

## 3. El pedido de material (lo construye Quirófano; aquí solo lo que toca al catálogo)

- Hasta tres opciones, la primera obligatoria. Cada opción: una plantilla, o a medida.
- Cada renglón: clave (del catálogo), cantidad y **medida opcional** (texto corto).
- Un campo **«Observaciones»**, opcional y corto. Se llama solo así: no debe invitar a escribir
  material que no se encontró. Lo escribe quien hace el pedido (médico de base o residente) y queda
  registrado quién. Lo ven jefatura **y el proveedor** (corregido el 10-dic: sirve para «traer completo el set de
  colocación», «cambiar la regleta averiada»).
- Se quita «Guardar como plantilla» y se quita «Agregar sin clave».
- El médico ve claves y nombres; nunca precios ni proveedor que elegir.

## 4. Subir el contrato (Excel)

Solo jefe y suplente. Cuatro pasos:

1. **Subir**: se arrastra el archivo y se dice de qué empresa y de qué contrato es. El archivo se lee
   en el navegador; **no se guarda el archivo**, solo sus renglones.
2. **Reconocer la tabla**: la app propone la hoja, la fila de encabezados y qué columna es clave,
   nombre, sistema, partida, precio, cantidades. Las filas-título («SISTEMA 3: …») se arrastran a
   los renglones de abajo; subtotales y totales se apartan, visibles. Jefatura confirma con un
   toque. El acomodo se recuerda por empresa para el año siguiente.
3. **Revisar diferencias** contra lo vigente, en pestañas con su conteo y «ver solo problemas»:
   claves nuevas · claves que desaparecen · precio cambiado (con porcentaje; alerta si cambia más
   de 20 %) · nombre cambiado · sistema cambiado · posibles duplicados (pares lado a lado: «son la
   misma», «son distintas», «después»). Errores que impiden aplicar: clave vacía, precio que no es
   número, la misma clave dos veces en el mismo sistema con precios distintos. La app no junta ni
   corrige nada sola.
4. **Aplicar**: todo o nada. Antes muestra el resumen (cuántas claves, cuántos sistemas, monto) y la
   **lista de pedidos abiertos que cambian** (§5). Se puede deshacer: se descarta la versión nueva
   y vuelve la anterior.

Lo que debe aguantar, visto en un Excel de contrato (su forma, no sus datos):

- Varias hojas, algunas ocultas y otras que no son tabla (sets e instrumental): se propone la hoja
  buena y las demás se ignoran.
- Títulos y celdas combinadas arriba; fila de totales al final.
- **Partida en una sola celda combinada** para toda la tabla (partida única): se arrastra a todos
  los renglones. Con partida única, todo el contrato es de una empresa.
- **Clave partida en tres columnas** (grupo, genérico, específico), a veces guardadas como número y
  sin ceros a la izquierda: la app las junta como 060.GGG.EEEE reponiendo los ceros, y avisa de las
  que no cuadren.
- Sistema por nombre largo y sin número; región anatómica en su propia columna.
- Descripción oficial muy larga: se guarda completa, pero para pedir hace falta un **nombre corto**
  por clave y por sistema (ver §13).
- El archivo no dice quién es el proveedor: se elige al subir, por partida.
- Mínimos y máximos por hospital en otra hoja: se toma solo el renglón del hospital propio, o se
  captura a mano. Se guarda el precio sin IVA y se muestra también con IVA.
- Otros hospitales mandan otra forma; por eso el acomodo se confirma siempre y se recuerda.

Fuera de la primera versión: PDF (poco fiable justo en claves y precios; se pide el Excel) y
cualquier uso de inteligencia artificial sobre precios. También debe poder corregirse a mano un
renglón, un sistema o una partida sin subir archivo.

## 5. Cambio de contrato o de proveedor con pedidos abiertos

Regla: **manda la fecha de la cirugía.**

- Cirugía con fecha dentro del contrato viejo: se queda con su proveedor y su estado.
- Cirugía con fecha posterior, o sin fecha: pasa sola al proveedor nuevo y vuelve a «Solicitado».
- Antes de aplicar el contrato nuevo, jefatura ve la lista de los pedidos que cambian.
- Casos que la lista marca aparte para que jefatura decida: pedidos con una clave que ya no existe
  en el contrato nuevo (se ofrece su equivalente si la hay) y plantillas que quedaron incompletas.
- Reprogramar una cirugía a una fecha de otro contrato vuelve a resolver el proveedor.

## 6. Permisos

- **Jefe y suplente**: toda la configuración, subir contratos, ver precios.
- **Médicos y residentes**: buscan y piden; ven claves y nombres, nunca precios.
- **Proveedor**: solo sus claves de los pedidos que le tocan; nunca precios; sí las observaciones del pedido.
- Los precios no viajan al teléfono de quien no puede verlos (se filtra en la base, no en pantalla).

## 7. Área de configuración (jefatura)

Lista angosta a la izquierda y editor ancho a la derecha. Secciones: **Contratos** (el vigente, los
anteriores, subir uno nuevo) · **Proveedores** (empresas) · **Sistemas** (con su partida y empresa
de este año, y sus claves) · **Claves** (buscador, nombres en lenguaje ortopédico, equivalentes) ·
**Plantillas de pedido**. Avisos a la vista: plantillas incompletas, sistemas sin partida este año,
duplicados por revisar.

## 8. Lo que queda listo para el devengo (bloque Administrativo)

Cada pieza usada en una cirugía guardará: clave, cantidad, sistema, partida, contrato, empresa,
cirujano, fecha y **el precio de ese día, congelado**. Con eso Administrativo puede sumar por
contrato, partida, proveedor, sistema, cirugía, cirujano y mes, y comparar contra el monto máximo de
cada partida y la cantidad máxima de cada clave. La captura de lo usado, las gráficas y los avisos
de agotamiento son de Administrativo, no de aquí.

## 9. Contrato de datos (lo que consumen los demás)

Toda tabla lleva unidad y servicio obligatorios, seguridad por fila forzada, únicos que incluyen el
servicio, sin borrado desde la app, y prueba con dos unidades. Nombres propuestos:

- `empresas_proveedoras` · `contratos_material` · `contrato_partidas` (empresa, montos) ·
  `sistemas_material` · `contrato_sistemas` (sistema ↔ partida, número local) · `claves_material`
  (nombres y búsqueda) · `contrato_renglones` (clave en sistema: precio, cantidades, «no se
  requiere») · `claves_equivalentes` · `plantillas_material` y `plantilla_renglones` ·
  `importaciones_contrato` y `importacion_renglones`.
- **Para el pedido (Quirófano):** buscar claves por texto dentro de un sistema o en todo el
  catálogo vigente (sin precios); listar plantillas activas y completas; y una función que, dada la
  opción y la fecha, devuelve la empresa de cada renglón. El pedido guarda por renglón: clave,
  cantidad, medida, y la empresa resuelta.
- **Para la programación:** estado por opción y por empresa («Solicitado» / «Confirmado» / quién
  falta) y aviso de «vuelve a Solicitado» al cambiar de fecha o de contrato.
- **Para la página del proveedor:** sus renglones (clave, nombre, cantidad, medida) de los pedidos
  donde es la empresa resuelta. La `referencia` de su sesión (Acceso) es el id de
  `empresas_proveedoras`.
- **Para Administrativo:** el renglón del contrato y su precio en una fecha.
- Migraciones: Quirófano usa del 0850 en adelante; el rango exacto se acuerda con esa sesión antes
  de construir. El rango 0335–0349 del plan viejo ya no sirve.

## 10. Qué cambia en lo ya escrito (avisar a Quirófano)

- `quirofano-servicio.md` §6 bis y maqueta `quirofano-material.html`: la plantilla ya no lleva
  proveedor; «a medida» no pide proveedor; fuera «sin clave» y «Guardar como plantilla»; entra la
  medida opcional y «Observaciones»; una opción puede tener dos empresas.
- `MODELO-DE-DATOS.md` §5: lo que ahí se llama «partida» es un renglón; faltaban partida y sistema.
- El vale de Piso (texto libre) se cambia por el pedido nuevo cuando Quirófano lo construya; aquí no
  se toca.

## 11. Plan de construcción por etapas (sin construir todavía)

1. **Cimientos**: empresas, contratos, partidas, sistemas, claves y renglones, con permisos y
   pruebas de dos unidades; captura y corrección a mano en la configuración.
2. **Subir el Excel**: reconocer tabla, revisar diferencias, aplicar y deshacer.
3. **Buscador y equivalentes**: nombres en lenguaje ortopédico, pares parecidos, «son la misma».
4. **Plantillas de pedido** de jefatura, con aviso de incompletas.
5. **Proveedor solo y cambio de contrato**: la función que resuelve la empresa, la lista de pedidos
   que cambian; entrega a Quirófano del contrato de datos.
6. **Listo para devengo**: precio congelado al registrar lo usado (junto con Administrativo).

Las etapas 1 a 4 no dependen de Quirófano; la 5 se coordina con ellos.

## 12. Fin del contrato sin contrato nuevo

- El contrato **sigue vigente solo** hasta que se aplica el nuevo; pasada su fecha de fin se muestra
  «En extensión desde…». Mismo proveedor y mismos precios.
- Jefatura puede anotar cada extensión: fecha y dinero autorizado (se suma al máximo para el
  devengo).
- **La app nunca impide pedir material**, ni por fecha vencida ni por dinero agotado: el pedido es
  la evidencia de que la cirugía hace falta. Que se surta o no ya no depende del servicio.
- Al aplicar el contrato nuevo vale la regla de la fecha de la cirugía (§5).

## 13. Nombres cortos

Al subir el contrato la app propone un nombre corto para cada sistema y cada pieza nueva, a partir
del nombre oficial; jefatura los revisa en una lista y corrige. Las claves que se repiten al año
siguiente conservan su nombre. El nombre oficial completo se guarda y se imprime junto a la clave.

## 14. El catálogo nacional es la base (cambia §1, §4 y §13)

- La app trae cargado el catálogo nacional del IMSS (osteosíntesis y endoprótesis), **solo trauma,
  ortopedia y columna**: 548 claves, en `docs/referencias/catalogo-nacional/catalogo-ortopedia.csv`
  (14 marcadas «revisar»). Fuera: maxilofacial, cráneo y demás especialidades.
- El Excel del contrato **ya no crea el catálogo**: solo dice qué claves están contratadas, a qué
  precio, en qué sistema y con qué proveedor. Se empata por clave exacta (10 dígitos).
- Al subir, la app señala y jefatura decide: clave que no está en el catálogo nacional (posible
  error de dígito o clave de una versión anterior; se puede aceptar como «clave local del
  contrato»), y clave que existe pero cuya descripción no se parece.
- Las claves no se borran: tienen estado vigente o excluida; un contrato vivo puede seguir usando
  una clave excluida y la app lo muestra sin impedirlo. Actualizar el catálogo nacional es una
  carga nueva de datos, hecha por código.
- **Sin inteligencia artificial dentro de la app.** El sistema se lee de la columna del Excel; si
  no viene, jefatura agrupa a mano. Los nombres cortos y en lenguaje ortopédico se preparan una
  sola vez, los revisa Ángel y quedan como datos fijos (sustituye a §13).
- Plantillas sugeridas: preparadas de antemano para las cirugías comunes; jefatura las acepta,
  ajusta o descarta.

## 15. Lo que enseñó la ley y las convocatorias públicas (solo para entender)

- Ley de adquisiciones nueva (2025) y su reglamento (dic-2025). En osteosíntesis se adjudica por
  precio más bajo entre quienes cumplen, **una partida o agrupamiento completo a un solo
  proveedor**; la ley permite repartir una partida entre varios, pero no se usa. El modelo lo
  admite sin depender de ello.
- Cada delegación numera y agrupa sus sistemas a su modo, cada año: partida → sistemas → claves son
  datos de cada contrato, nunca fijos.
- Lo estable es la clave de 10 dígitos. Las altas, cambios y bajas de claves las hace el IMSS
  central; el hospital no.
- El contrato trae por clave marca, fabricante y registro sanitario; el número de catálogo del
  fabricante no es público. Se guardan si vienen; no se exigen.
- Todo se publica en la plataforma de compras del gobierno y en el repositorio de transparencia del
  IMSS; la app no se conecta con ninguno.

## 16. Pedido amplio, consumo fino (cambia §3)

- **El pedido es amplio.** Cada renglón de una plantilla o de un pedido es de uno de dos tipos:
  - **Pieza**: clave + «¿cuántas vas a ocupar?» (1 por omisión; 2 en antebrazo o húmero distal) +
    **complemento** en un campo corto («5, 6 y 7 orificios»), con sugerencias de llenado según la
    pieza (orificios, largo, diámetro, lado). La plantilla lo trae ya lleno; el médico lo cambia.
  - **Juego completo**: un renglón con nombre («Tornillería 3.5 completa») que jefatura define una
    vez con las claves que lo forman (corticales 3.5, esponjosa 4.0). Se prende o se apaga; sin
    cantidades ni medidas. El proveedor debe traerlo entero.
- No se pide instrumental ni equipo de colocación: el proveedor está obligado a traerlo. Lo
  especial («traer completo el set», «cambiar la regleta») va en Observaciones.
- **El proveedor** ve y confirma renglón por renglón: «Placa DCP 3.5 · 5, 6 y 7 orificios · se
  usará 1», «Tornillería 3.5 completa».
- **Lo consumido es fino** (Administrativo): pieza por pieza con su medida y cuántas. La app ofrece
  primero lo pedido; de un juego completo se escogen la clave, la medida y la cantidad usadas.

## 17. Correcciones del 10-dic tras la segunda maqueta (mandan sobre lo anterior)

**La plantilla no manda sobre el médico (cambia §16).** La plantilla solo dice qué piezas y juegos
lleva. «¿Cuántas vas a ocupar?» y el complemento («5, 6 y 7 orificios») llegan **vacíos** y los
llena quien hace el pedido, con sugerencias de llenado. En la configuración, una plantilla es una
lista de piezas y juegos que se prenden o apagan, sin cantidades ni medidas.

**Proveedor → contrato → sistemas (cambia §1, §4 y §7).**

- Todo se captura desde **Proveedores**: agregar proveedor (nombre, contacto) → dentro, «Agregar
  contrato» (número, año, vigencia; partida como dato opcional) → dentro del contrato, qué trae:
  subiendo su Excel o agregando sistemas a mano.
- Cada proveedor tiene su contrato; los sistemas que trae salen de ese contrato.
- **Un sistema solo puede estar con un proveedor a la vez.** Si se intenta asignar uno que ya tiene
  otro en el mismo periodo, la app lo impide y pregunta a quién se le queda.
- Al año siguiente: otro contrato en el mismo proveedor, o un proveedor nuevo con el suyo.

**Cotejo obligatorio al subir el contrato.**

- Cada renglón del Excel se empata con el catálogo nacional **por clave y por descripción**. La
  comparación de descripciones es por código (palabras y medidas en común), sin inteligencia
  artificial.
- Resultado por renglón: «Cuadra» (misma clave, misma pieza) · «La clave existe pero la descripción
  es de otra pieza» · «La clave no está en el catálogo» · «Precio fuera de lo esperado» (muy
  distinto al año anterior o al de piezas del mismo tipo).
- Toda discrepancia **detiene ese renglón** hasta que jefatura decide: «Homologar con el catálogo»
  (vale la descripción del catálogo nacional para esa clave), «Es otra clave» (se corrige a la
  clave que sí corresponde a esa descripción, con sugerencias), «Excepción» (se acepta tal cual,
  con nota y quedando registrado quién y cuándo) o «Dejar fuera». Nada se aplica solo.
- Ya homologado, el contrato pone precio y proveedor a las claves, y las plantillas (que están
  hechas con claves del catálogo nacional) quedan ligadas solas: cada plantilla muestra qué piezas
  suyas están contratadas este año y cuáles no.
- Queda guardado un registro de discrepancias por contrato, como respaldo de jefatura.
- En el consumo (Administrativo) las piezas se eligen del catálogo, no se escriben: clave y
  descripción siempre van juntas, para que no se cobre una clave con otra descripción.

## 18. Dónde vive y nombres definitivos (10-dic; manda sobre lo anterior)

- **Lugar:** Jefatura → Configuración → **Material de osteosíntesis** (solo jefe y suplente).
  Quirófano y Administrativo consumen lo que ahí se configura; no tienen pantallas propias de
  proveedores ni contratos. Mudar la entrada a Administrativo se valorará cuando exista.
- **Tres secciones, en este orden:** Proveedores y contratos · Catálogo de claves · Sistemas de
  osteosíntesis. La palabra «plantilla» no se usa aquí (en la app ya significa plantilla de
  personal).
- **Sistema de osteosíntesis** (antes «plantilla de pedido»): lo que el médico escoge al pedir.
  Jefatura lo define con nombre corto y una lista de piezas y juegos completos tomados del catálogo
  de claves. No lleva cantidades, medidas ni proveedor.
- **Grupo del contrato** (antes «sistema» del contrato): la agrupación con que viene el Excel del
  proveedor. Es un dato del contrato; sirve al subirlo y como punto de partida para armar un
  sistema («traer las piezas de este grupo»). El médico no lo ve.
- **El proveedor sale de la clave:** cada clave contratada pertenece al contrato de un proveedor.
  **Una misma clave no puede estar contratada con dos proveedores en el mismo periodo**; si se
  intenta, la app detiene y pregunta a quién se le queda (aplica igual a un grupo completo).
- Un sistema muestra «Este año lo trae: …»; si sus piezas quedan repartidas entre dos proveedores
  o alguna no está contratada, lo avisa. Si está repartido, cada proveedor confirma su parte (§2).
- En el modelo de datos: `sistemas_material` y sus renglones sustituyen a `plantillas_material`; el
  agrupador del contrato queda como `contrato_grupos`.

## 19. Pendiente de confirmar con Ángel





1. La lectura de §12 (sigue solo, extensiones anotadas, nunca se impide pedir).
3. El embudo de plantillas (lista → nueva → elegir sistema → llega armada → apagar y ajustar →
   nombre y guardar) antes de rehacer la maqueta.
