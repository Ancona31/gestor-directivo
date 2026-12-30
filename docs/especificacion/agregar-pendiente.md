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
   - Ningún tipo se apaga porque el paciente ya tenga uno abierto: puede llevar varios del mismo
     tipo, cada uno con su texto (q1, Ángel 6 dic: «tiene que haber varios… ese más bien es un
     defecto»). Con «Se repite» encendido se apagan los tipos que la serie no admite: «No se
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

### Desde el pase de visita (Ángel, 29-dic)

- «Agregar» del renglón «Agregar pendiente…» abre esta hoja con lo escrito ya puesto y la lista de
  tipos desplegada. Ya no crea un pendiente simple, y el enlace «Tipo, para quién y más opciones…»
  se quitó porque hacía lo mismo.
- En el pase el tipo **siempre se elige**, también con «＋ Pendiente»: «Tipo» dice «Elige el tipo»,
  ninguno viene marcado y «Agregar» se enciende al elegir. En la ficha y el censo sigue viniendo
  «Pendiente simple».
- Lo escrito se queda en su renglón hasta que se manda. Cancelar, cerrar o Escape lo regresan, con lo
  que se haya corregido en la hoja. Es de cada paciente: sigue ahí al cambiar de cama, de pestaña y
  con «atrás» (`hoy/pase/escritos.ts`).
- Con el texto ya puesto, el cursor no entra al campo, para que el teclado no tape los
  tipos.
- La hoja que se está cerrando o guardando no manda otra vez.
- El segundo de dos toques seguidos en «Agregar» no cae en la hoja recién abierta: durante 0.8 s no
  recibe toques, como en Pendientes (`RECIEN_PROPIO_MS`). El teclado sí cuenta.
- Si un envío no se guardó, su hoja regresa con lo suyo. Cancelarla o mandarla otra vez no toca lo que
  ya se escribió de nuevo en el renglón: cada envío recuerda con qué texto abrió.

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
  - Material: ya no tiene segundo tiempo (0642): al imprimir la hoja o entregarla termina como
    «Material solicitado». «Confirmar que llegó: …» queda solo para los que ya estaban en él.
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

| Tipo de la lista            | `tipo` en la base        |
| --------------------------- | ------------------------ |
| Pendiente simple            | `otro`                   |
| Laboratorio                 | `lab_especial`           |
| Hb posquirúrgica            | `hb_posquirurgica`       |
| Estudio de imagen           | `rx_control`             |
| Valoración o interconsulta  | `interconsulta`          |
| Transfundir                 | `transfundir`            |
| Curación                    | `curacion`               |
| Material de osteosíntesis   | `material_osteosintesis` |
| Envío a otra unidad         | `otra_unidad`            |
| Donadores                   | `donadores`              |

- Todos se guardan con `datos.escrito = true` (el simple, desde q1).
- Varios abiertos del mismo tipo por paciente (q1, 0605), de cualquiera de los 10. Cada envío es su
  propio pendiente; se ven y se cierran por separado.
- La captura de una Hb cierra **una sola** Hb posquirúrgica: la que se recaba si se capturó desde
  ella; si no, la más antigua (0640; antes cerraba todas).
- La Hb posquirúrgica solo se puede pedir en un operado (cirugía realizada o ingreso por vía
  posquirúrgica; 0640). Sin operar, se ve apagada con «No está operado».
- Quitar un pendiente depende de su **origen real**, no de su tipo (0640): lo escrito aquí
  (`datos.escrito`) se **anula** (quien lo escribió, 10 min; el jefe, siempre); lo que nació por
  regla, cadena o flujo se marca **«No aplica»** con motivo de un toque (No lo necesita · Ya se
  hizo antes · Lo resolvió otro servicio · Otro), por cualquiera del servicio que completa
  pendientes. Ambos traen «Deshacer».
- Formatos, ciclo de dos tiempos, avisos, «¿Se difiere el alta?», idempotencia por apertura y
  `serie.admite` funcionan como antes.
- El doble toque no duplica: el diálogo genera una clave al abrirse (se renueva tras guardar) y la
  base devuelve el mismo pendiente si llega la misma clave (`public.pendiente_envios`, 0605). Un
  segundo envío, aunque diga lo mismo, es otro pendiente.
- Las series escritas (0599) no adoptan un pendiente suelto del mismo tipo: su vuelta nace propia, y
  nunca hay dos vueltas abiertas de la misma serie.
- Lo que nace por reglas (o de los rápidos de antes, sin `escrito`) sigue siendo uno abierto por
  tipo, como siempre, y no estorba a los escritos.
- Los pendientes de antes sin texto (de rápidos o de reglas) siguen con su nombre de siempre.
- No cambian los pendientes que nacen por reglas: Hb al ingreso posquirúrgico o al regreso de
  quirófano, laboratorios por captura, protocolo, hoja quirúrgica y consentimiento con
  «Programar cirugía».


### «Con foto» (Ángel, 25-dic; 1315)

Un interruptor más en las opciones, apagado de inicio, también en «Agregar pendiente prioritario». Con «Se repite» encendido su lugar lo toma «Foto en cada vuelta».

- **Con eso marcado el pendiente no queda hecho sin su foto.** La regla está en la base; la pantalla solo lo dice antes. En los que tienen etapas se exige en la última: imprimir la solicitud no la pide. «No aplica» y anular tampoco.
- **Todos los tipos de la lista menos el material de osteosíntesis**, que se cumple al elegirlo en su panel: con «Con foto» encendido se ve apagado, «No lleva foto». «Foto en cada vuelta» vale para todos los que se repiten.
- **Laboratorios:** primero la foto del reporte y, al guardarla, sigue sola la captura de los números. Si alguien los capturó por otro camino, se guardan y el pendiente espera su foto: capturar nunca se detiene.
- **Estudio de imagen:** su foto lo cierra, como siempre.
- **Al egresar** nadie se detiene: lo que pedía foto y no la tuvo queda «Al egreso: sin la foto que pedía», no como hecho. La hoja lo dice en «Ya se resolvieron», con cuáles, sin otra pregunta.
- **Un prioritario del jefe pedido «Con foto» sí detiene el alta** y el cambio de servicio hasta tener su foto, marcarse «No aplica» o que el jefe le quite la prioridad. La hoja del alta dice cuál falta y por qué. La defunción, el alta voluntaria y el traslado no esperan.
- **Lo que se cierra solo** (la captura de laboratorios y el egreso) se reconoce por una marca de la operación, nunca por el texto de la nota que escriba una persona.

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
