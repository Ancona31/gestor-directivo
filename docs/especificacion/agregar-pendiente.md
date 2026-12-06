# Agregar pendiente (un solo camino)

Origen: `origen/agregar-pendiente-ordenado.md`. La primera vuelta es del 5 dic 2026 (maqueta A,
`origen/maquetas/agregar-pendiente-lista-de-ajustes.html`, rama `z1-agregar-pendiente-ordenado`).
La segunda vuelta es del 6 dic 2026 y deja un solo camino, sin rápidos (rama
`n1-pendiente-un-solo-camino`, migración 0604). Las reglas de «Se repite» son las de
`pendientes-recurrentes.md` (0599); aquí solo cambia cómo se ven.

## Dónde

Hay un solo diálogo, `AgregarPendiente` (`src/app/(personal)/_piso/Ficha.tsx`), que aparece en la
ficha, en «＋ Pendiente» del pase de visita y en el censo. La hoja del jefe «Agregar pendiente
prioritario» (`MarcarPrioritario.tsx`) sigue el mismo camino con las mismas piezas
(`TipoDelPendiente` en `PedidoConPreguntas.tsx`, renglones de `AjustesDelPendiente.tsx`). La hoja
«Asignar» de un pendiente que ya existe no agrega pendientes.

## El camino

Se escribe el pendiente, se elige el **Tipo**, se completa lo que pida el tipo y se toca
**Agregar**. Ya no hay accesos rápidos. Ángel lo pidió así: «No nos sirve de nada un pendiente
aplicado rápido si los demás no saben qué es».

1. **Pendiente**: el campo, con autofoco. Es obligatorio: sin texto, «Agregar» queda apagado y la
   base lo rechaza (0604).
2. **Tipo**: aparece con la primera letra y con su lista **ya desplegada**, sin tocar el renglón.
   «Pendiente simple» viene elegido. Cada opción lleva su icono y su línea de ayuda.
   - Lista completa: Pendiente simple, Laboratorio, Hb posquirúrgica, Estudio de imagen,
     Valoración o interconsulta, Transfundir, Curación, Material de osteosíntesis, Envío a otra
     unidad y Donadores.
   - Al elegir, la lista se cierra y el renglón muestra el icono y el nombre del tipo. Se vuelve a
     abrir tocándolo. Solo hay un renglón abierto a la vez en todo el diálogo.
   - Si el paciente ya tiene abierto un tipo que solo admite uno (Hb posquirúrgica, Transfundir,
     Curación, Material de osteosíntesis, Donadores), la opción se ve apagada y dice «Ya hay uno
     abierto». Con «Se repite» encendido, también se apagan los tipos que la serie no admite: «No se
     repite», o «No pide foto en cada vuelta» si la foto está encendida.
   - Debajo del grupo va la ayuda del tipo elegido. Si el tipo ya no es válido (por ejemplo, porque
     se encendió «Se repite»), en su lugar aparece el motivo en rojo y «Agregar» se apaga.
3. **Subpasos del tipo**, como renglones del mismo grupo y bajo «Tipo»:
   - Valoración o interconsulta: «¿Dentro o fuera de la unidad?» (segmentos, «Dentro» por omisión)
     y «Servicio» (lista de un toque más «Otro», que abre «¿Qué servicio?»). Si el texto ya nombra
     un servicio de la lista, se toma de ahí; si no, «Servicio» se abre solo.
   - Donadores: «Tipo de sangre» (solo si el expediente no lo trae; admite «No lo sé») y
     «Paquetes» (segmentos 1 a 4 y «Más», que abre el campo).
4. **Para / Prioritario / Se repite**, igual que en la primera vuelta:
   - «Para» (jefe y médico de base) abre la lista con la guardia de ahora y «Otros residentes · N».
   - «Prioritario» es un interruptor rojo, solo para el jefe.
   - «Se repite» muestra «Cada cuánto», «Hasta cuándo» y «Foto en cada vuelta».
5. **Agregar** y **Cancelar**.

## El texto es el nombre (regla de presentación)

Lo escrito es lo que todos leen, en todas partes: ficha, pase, censo, pendientera, impreso y
solicitudes. El tipo decide el comportamiento (ciclo, formato, captura, avisos), no el nombre.

- El nombre es el texto **tal cual**.
- Hay una excepción: si la primera palabra es un conector (a, al, antes, cada, con, de, del,
  desde, después, en, hasta, para, por, sin, y; sin distinguir mayúsculas ni acentos) o el texto
  empieza con un número, se antepone el nombre del tipo y la primera letra del texto pasa a
  minúscula. Esto no aplica al pendiente simple, que siempre va tal cual.
- En Donadores se añade «· N paquetes globulares» (y «· O+» si se conoce), salvo que el texto ya
  diga «paquete».
- El segundo tiempo del ciclo antepone su verbo al nombre:
  - Laboratorio y Hb: «Recabar resultado: …».
  - Imagen: «Recabar estudio: …».
  - Interconsulta: «Revisar si ya contestó: …».
  - Envío: «Esperar respuesta: …».
  - Material: «Confirmar que llegó: …».
  - Donadores: «Confirmar que llegaron: …».
  - Transfundir: «… · solicitud impresa, en espera de paquetes».

| Tipo         | Escrito                              | Se lee                                          |
| ------------ | ------------------------------------ | ----------------------------------------------- |
| Curación     | De herida quirúrgica cada 24 h       | Curación de herida quirúrgica cada 24 h         |
| Transfundir  | 2 paquetes globulares antes de cirugía | Transfundir 2 paquetes globulares antes de cirugía |
| Laboratorio  | Solicitar PCR de tuberculosis        | Solicitar PCR de tuberculosis                   |

La regla vive en `nombreEscrito` (`src/lib/dominio/censo/pedido.ts`). El nombre se guarda ya
compuesto en `pendientes.descripcion`, así que el impreso y la base leen lo mismo que la pantalla.

## Qué hace cada tipo (sin cambios de comportamiento)

| Tipo de la lista            | `tipo` en la base        | Uno abierto por paciente |
| --------------------------- | ------------------------ | ------------------------ |
| Pendiente simple            | `otro`                   | no                       |
| Laboratorio                 | `lab_especial`           | no                       |
| Hb posquirúrgica            | `hb_posquirurgica`       | sí                       |
| Estudio de imagen           | `rx_control`             | no                       |
| Valoración o interconsulta  | `interconsulta`          | no                       |
| Transfundir                 | `transfundir`            | sí                       |
| Curación                    | `curacion`               | sí                       |
| Material de osteosíntesis   | `material_osteosintesis` | sí                       |
| Envío a otra unidad         | `otra_unidad`            | no                       |
| Donadores                   | `donadores`              | sí                       |

- Todos, salvo el simple, se guardan con `datos.escrito = true`.
- La captura de una Hb cierra la Hb posquirúrgica escrita (0593), igual que antes.
- Formatos, ciclo de dos tiempos, avisos, «¿Se difiere el alta?», idempotencia por apertura y
  `serie.admite` funcionan como antes.
- En los tipos de uno abierto, repetir el mismo toque devuelve el mismo pendiente. Escribir otro
  texto con uno ya abierto lo rechaza la base (0604): «Ya hay un pendiente de ese tipo abierto:
  «…». Complétalo o elige otro tipo.». Las series (0599) siguen adoptando el abierto.
- Los pendientes de antes sin texto (de rápidos o de reglas) siguen con su nombre de siempre.
- No cambian los pendientes que nacen por reglas: Hb al ingreso posquirúrgico o al regreso de
  quirófano, laboratorios por captura, protocolo, hoja quirúrgica y consentimiento con
  «Programar cirugía».

## Otros cambios de n1

- **Iconos**: Transfundir lleva la gota de su grupo y Donadores, personas
  (`iconoDePendiente` en `_piso/formato.ts`). Se usan en la lista, la ficha, el historial y las
  fotos.
- **Hoja de hemoderivados de Donadores**: «Transfusiones previas» arranca en «No»
  (`formatos.ts`).
- **Tipo de hospital** (jefatura → servicio): se guarda al tocar la opción. Mientras guarda dice
  «Guardando…» y, si falla, el error queda bajo las opciones para volver a tocar. El botón
  «Guardar» desaparece, aunque con el teclado Intro todavía guarda (`Pregunta` con
  `guardarConToque`).
- **Anillo de foco del renglón con campo**: ya no se recorta en las esquinas. Es una sombra
  interior que sigue el redondeo del grupo (`claseRenglonCampo`).

## Interruptor

`src/componentes/ui/Interruptor.tsx`: el riel, las marcas y la perilla son `span`. El `input`
(role="switch") va encima, invisible, con ancho y alto explícitos (65 × 45, el área táctil de 44
px). Acepta `tono="rojo"`.
