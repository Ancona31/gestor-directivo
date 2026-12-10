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

- Si se queda «Material a medida»; qué pasa con una pieza escrita a mano que no está en el catálogo.
- Quién entra a la configuración y quién ve precios.
- Qué más se carga del contrato (cantidades, montos por partida, IVA).
- Cómo se confirma una opción que termina repartida entre dos proveedores.
