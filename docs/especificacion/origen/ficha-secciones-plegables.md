# Secciones plegables de la ficha (11 dic 2026)

Lo pidió Ángel el 11 de diciembre sobre la ficha del paciente (lo que se abre al tocar un paciente
en el censo). Construido en u1: reporte `docs/estado/reportes/u1-ficha-secciones-colapsables.md`,
capturas en `docs/capturas/u1-ficha-secciones-colapsables/`. Sin migraciones.

Origen de cada punto: [Ángel] lo dijo él; [Claude] lo decidió el escritor por ser lo más
conservador (a confirmar); [No se habló].

## Lo que dijo

- [Ángel] En la ficha hay secciones: «Protocolo prequirúrgico», «Pendientes», «Más»… Hoy «Más» se
  puede colapsar. Quiere que «Protocolo prequirúrgico» y «Pendientes» también se colapsen, igual
  que «Más»: mismo patrón, mismo gesto, misma animación.
- [Ángel] Colapsada, cada sección muestra su resumen en el encabezado:
  - Protocolo: «Completo» si ya está completo; si no, qué le falta («Faltan 2: VPO, TP»; si son
    muchos, recortado: «Faltan 5: VPO, TP y 3 más»).
  - Pendientes: «3 sin resolver», marcando los prioritarios («3 sin resolver · 1 prioritario»);
    «Sin pendientes» si no hay.
- [Ángel] Queda como la dejó: si la colapsa, sigue colapsada al volver a abrir la ficha.
- [Ángel] Se recuerda por dispositivo y para todos los pacientes (no paciente por paciente).
- [Ángel] De fábrica, las dos salen abiertas, como hoy.
- [Ángel] Solo cambia la ficha: la tarjeta del pase, el censo y los impresos quedan igual.

## Cómo quedó

- [Ángel] Tocar el encabezado de «Protocolo prequirúrgico», «Pendientes» o «Más» abre o cierra; la
  flecha gira y el contenido crece en su lugar con el resorte de la app (sin movimiento con
  «reducir movimiento»). Botón con `aria-expanded` y `aria-controls`; Enter y espacio.
- [Claude] El resumen va **debajo del título**, en gris (en el teléfono cabe entero). Para no repetir
  lo que ya está a la vista:
  - Protocolo abierto: la cuenta de siempre («2 de 6 hechos» o «Completo»); plegado: qué falta.
  - Pendientes abiertos: «Pendientes · 3» y «Toca para resolver» (o «asignar»), como antes;
    plegados: «Pendientes» y «3 sin resolver · 1 prioritario», con lo prioritario en rojo (el
    color de su marca).
- [Claude] «Qué falta» es lo mismo con que la ficha decide «Completo»: los renglones del protocolo
  abiertos y los laboratorios hechos pero vencidos, en el orden de la lista y con nombre corto
  (Laboratorios, TSH, ECG, Rx de la lesión, Tele de tórax, VPO, VPA; «Laboratorios vencidos»).
  Pedir y recabar laboratorios cuentan como uno. Hasta tres nombres; si son más, dos y «y N más».
  No baja al detalle de cada analítica (TP, Hb): eso lo dice el botón de «Completar protocolo».
- [Claude] «Sin resolver» cuenta lo mismo que la lista de «Pendientes» (los abiertos que no son del
  protocolo ni la Rx de control, que va en «Resultado de la cirugía»).
- [Ángel] Se recuerda en el aparato, para todos los pacientes y para quien use ese aparato
  (`localStorage`, llave `gd:ficha-secciones`). Sin almacenamiento (navegación privada) se pliega
  igual y solo no se recuerda. Vuelto a como viene de fábrica, la llave se borra.
- [Claude] **«Más» también se recuerda** (antes se volvía a plegar con cada paciente): las tres
  secciones se portan igual. De fábrica sigue plegada.
- [Claude] Un enlace que abre la ficha «en ese pendiente» (Resumen de piso, avisos de asignados,
  antigüedad, modo pendientes) **abre su sección de momento** si estaba plegada y lleva al
  renglón; lo recordado no cambia (la siguiente ficha sale como estaba). Lo mismo «Resolver
  pendientes» del botón azul con varios pendientes.
- [Claude] El «en vivo» actualiza el resumen con la sección plegada (un pendiente nuevo cambia la
  cuenta sin abrirla).

## No se habló

- [No se habló] Recordarlo por persona (no por aparato) ni por paciente.
- [No se habló] Un «Volver a como viene de fábrica» en la ficha (en el Resumen de piso sí lo hay):
  no se puso; basta con volver a abrirlas.
