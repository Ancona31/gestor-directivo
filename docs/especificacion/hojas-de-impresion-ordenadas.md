# Hojas de «Imprimir», ordenadas

Origen: `origen/modales-ordenados.md` (Ángel, 5–6 dic 2026: «Solamente estamos puliendo la
estética», «Adelante con los rediseños»), maqueta `origen/maquetas/modales/antes-y-despues.html`
secciones 1–5 y 14–16, con el lenguaje de `agregar-pendiente.md`. Construido en la rama
`m2-hojas-de-impresion-ordenadas`. **Solo se ordenó**: el contenido que se guarda y el PDF no
cambian; no se agregó ni se quitó ninguna opción, ayuda, valor precargado ni regla.

## Dónde

- `src/app/(personal)/_piso/formatos/HojaSolicitud.tsx`: las siete hojas de «Formatos» y de
  «Imprimir solicitud» de un pendiente.
- `src/app/(personal)/censo/ModalImprimir.tsx`: «Imprimir censo».
- Piezas: `formatos/PiezasDeHoja.tsx` (nuevas) y `_piso/AjustesDelPendiente.tsx` (reutilizadas sin
  cambios: `GrupoAjustes`, `ListaDeOpciones`, `RenglonInterruptor`, `useRenglonAbierto`).
- Lo que escribe cada toque: `formatos/captura.ts` (con su prueba).

## El lenguaje

- Grupos con título en versalitas chicas y renglones dentro de una tarjeta; las ayudas de siempre,
  al pie del grupo que les toca.
- **Elige uno, pocas opciones cortas** (prioridad, tipo, anestesia, mililitros, paquetes, papel,
  tamaño, estilo, color, filas, columnas): control segmentado, un toque. En tableta y escritorio la
  etiqueta va a la izquierda y el control a la derecha si cabe; si no, debajo a todo el ancho. En el
  teléfono siempre debajo, con la etiqueta chica arriba. Puede no tener nada elegido (hoja
  quirúrgica sin cirugía programada): sin píldora, como las pastillas apagadas de antes.
- **Elige uno, lista larga** (producto, especialidad y motivo del 4-30-8, «Para ser atendido por»
  del 4-30-200): renglón con su valor (hasta dos líneas) que abre la lista con palomita en el
  sitio; elegir la cierra; uno abierto a la vez. «Otro…» va al final y muestra «¿Cuál?» en el
  mismo grupo.
- **Elige varios con un toque** (estudios de laboratorio, proyecciones): rejilla de casillas
  iguales con `aria-pressed`, en acento con palomita al marcarse. «Otro…» con borde punteado.
- **Región de rayos X** (es de «varios» en el contenido): renglón con las elegidas que abre una
  lista de casillas con palomita (`role="checkbox"`); se queda abierta mientras se marcan.
- **Sí/no**: interruptor. «Transfusiones previas» encendido escribe `si` y muestra «¿Reacciones
  postransfusionales?»; apagado escribe `no` (lo mismo que tocar «Sí» o «No»).
- **Campos**: etiqueta visible chica arriba, el texto sin caja dentro del renglón; fecha y hora con
  el selector nativo a la derecha.
- **Vale de material**: dos tablas con encabezado visible «Clave · Descripción · Cant.»; siempre
  queda un renglón vacío al final para seguir escribiendo (como antes; sin botón «Agregar»).
- **Aviso del papel**: completo, con «Entendido, no volver a mostrar», abajo de las opciones (junto
  a «Imprimir»).

## Orden de cada hoja

1. **Laboratorio y rayos X**: Laboratorio (qué se pide · Otros estudios · Prioridad) · Rayos X
   (Región · Proyecciones · Datos clínicos y región interesada) · la nota de una o dos mitades.
2. **Hemoderivados**: Lo que se pide (Producto · ¿Cuál? · Prioridad · Paquetes) · Sangre
   (Disponible inmediata o en quirófano · Reserva) · Antecedentes (Transfusiones previas ·
   reacciones) · Cirugía (Operación el día · A las) · «Salen tres tantos en dos hojas…»: dos en la primera y el
   tercero, del mismo tamaño, en la segunda. Igual en la solicitud de donación y en la hoja en blanco.
3. **Hoja quirúrgica**: Cirugía (diagnóstico, operación, tiempo, fecha, hora) · Anestesia y sangre
   · Prioridad (Prioridad · Tipo) · «Solo se precarga la banda…».
4. **4-30-8**: Envío (Especialidad · Motivo · Prioridad · Unidad · Delegación) · Clínico
   (Diagnóstico(s) de envío · Resumen clínico con su ayuda).
5. **Imprimir censo**: resumen «Pacientes · Hojas» · Hoja (Papel · Tamaño · Estilo · Se ve en) ·
   Contenido (Filas · Columnas · Aplicar los filtros de la pantalla · Anexar recomendaciones, con
   sus ayudas) · aviso del papel. La columna pasa de 340 a 380 px y de 62 a 66 dvh, como la de los
   formatos.
6. **4-30-200**: un grupo (Para ser atendido por · Motivo de la solicitud y datos clínicos) ·
   «Salen dos tantos…».
7. **Consentimiento**: Cirugía (Tipo · Diagnóstico previo · Procedimiento proyectado) · Riesgos y
   beneficios.
8. **Vale de material**: la ayuda de siempre · Material solicitado · Material alternativo.

Las etiquetas de renglón son las de la maqueta aprobada donde la maqueta las nombra («Producto»,
«Paquetes», «Especialidad», «Motivo», «Región», «Disponible inmediata o en quirófano»); el resto
conserva su texto. Para lectores de pantalla, «Se ve en» sigue llamándose «Color».

## A nombre de quién sale cada hoja

- **El médico tratante.** Si hoy tiene una ausencia en el calendario, de cualquier tipo, su suplente. Si no hay suplente
  o tampoco está, el jefe (o quien suple la jefatura).
- **Sin tratante:** en consulta externa, el médico que la manda; en urgencia, su cirujano. Con la misma regla.
- **Tratante de baja, o suplente de fuera que ya terminó, con el paciente todavía a su nombre:** su suplente, si tiene
  una ausencia vigente con uno; si no, el jefe, hasta que se reasigne.
- **Quien imprime no firma:** sigue en el pie. En el 4-30-8, «Médico directivo que autoriza» es el jefe (o quien suple la
  jefatura) del día en que se emitió.
- **La reimpresión conserva los nombres de la primera vez**, también el de quien autoriza el 4-30-8 (1512). Una hoja de antes de esta regla toma el del día en que se
  reimprime por primera vez, y lo conserva.
- **Sin matrícula**, el renglón deja una raya para escribirla. Nunca sale la de otra persona. Si se captura después, la
  reimpresión ya la lleva.
- «Hoy» es el día de cada hospital. La regla vive en la base: `app.firma_de_formato` (1503).
