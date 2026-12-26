# Pedido 97 · Plan para construir «No se imprimió»

Leído en develop `43763385` y contrastado con `d6cb2f85` (develop de hoy) y `435de784` (rama `piso/foto-al-recabar`, PR 302). Nada construido ni probado todavía. `P` = `src/app/(personal)`.

## 0. Decidido y por decidir
**Decidido por el PM, 26-dic:**
- «Dejar pendiente» sale desde el primer aviso, junto a «No se imprimió».
- El vale de material se queda **sin** «Ya la entregué sin imprimir» (Ángel, 23-dic: «no es necesario»).

**Falta:**
1. **Quién regresa después de 10 minutos.** Propuesta: quien la imprimió y el jefe, sin límite de tiempo, mientras nada haya cambiado. Otra persona del turno sigue solo con «Reimprimir».
2. **Número de migración:** lo da el PM. En el tablero están apartados hasta el 1395.

## 1. Orden de trabajo
1. Esperar a que entre el 302: toca los mismos archivos. Partir de ahí.
2. PR 1 (Piso): migración, un pendiente, «Imprimir todas» y hoja con folio.
3. PR 2 (Piso): «Formatos» avanza el pendiente.
4. PR 3 (Material, con Quirófano): el vale.

## 2. Qué pasa al tocar «No se imprimió»
1. Se pide a la base deshacer **esa** impresión.
2. Si contesta bien, el pendiente ya está en «Falta pedir» y se llama a `print()` con las hojas ya dibujadas.
3. Si el diálogo se abre, se marca otra vez **con la misma hoja y folio**, y sale el mismo aviso con sus dos botones.
4. Si no se abre, queda en «Falta pedir» y se dice, con «Imprimir» a la mano.
5. Si la base dice que algo cambió, no se deshace ni se imprime: se enseña qué y quién.

«Dejar pendiente» hace solo el paso 1.

Se espera a la base antes de imprimir a propósito: así no sale papel de algo que otro ya movió. En el código de Chromium y de WebKit que leí, `print()` no exige un toque vigente; la hoja de compartir del teléfono sí, y para eso ya existe el segundo botón «Compartir o imprimir» (`toqueVigente`).

## 3. Misma hoja, mismo folio, sin duplicar
- `fn_marcar_solicitud_impresa(hoja, clave)` acepta la misma hoja original después de deshacer. Hace falta **clave nueva**: con la anterior contesta «repetida» y no marca.
- Quedan: una hoja en `formatos_emitidos`, y en `pendiente_solicitudes` la deshecha más la vigente. El índice `pendiente_solicitudes_vigente` impide dos vigentes. Falta revisar que el historial no enseñe la deshecha como otra solicitud.
- Las hojas dibujadas hoy se sueltan (`soltarEmitida`; 60 s en «Imprimir todas»). Se guardan en memoria las de la última impresión, para reabrir sin volver a pedir el PDF.
- Si ya no están (recargó, otro equipo, más tarde), se piden de nuevo por el id de la hoja original. No usar `fn_reimprimir_formato`: agrega una fila y pone «Reimpresión» en un papel que nunca salió. Va un modo nuevo en `/api/formatos` que entrega el original sin escribir.
- Hoja con folio en «Falta pedir»: se abre la que ya existe. Si cambian lo que se pide, nace otra con folio nuevo.
- «Imprimir todas»: hoy `generarSolicitudesJuntas` emite por clave. Tiene que aceptar hojas ya emitidas y solo las elegidas.

## 4. Migración (una, de Piso)
- `app.fn_no_se_imprimio(p_solicitud uuid, p_clave uuid)`: recibe **la solicitud**, no el pendiente. Así solo toca esa impresión.
- Primera línea: servicio de la sesión; toda búsqueda filtra por él. Candados en el orden de siempre: estancia, pendiente, solicitud. Idempotente con su clave.
- Permite a quien la registró o al jefe, sin los 10 minutos. `fn_deshacer_pendiente` conserva los suyos para lo demás.
- Rechaza, diciendo quién y qué, si después de imprimir: se cerró el pendiente, se contestó, otra persona la deshizo o la volvió a pedir, o le agregaron foto, resultado, nota o asignación. Piezas para reusar: `app.rechazar_por_cambio`, `app.quien_le_puso_algo` y `app.rechazar_si_otra_persona_anoto` (1386); hay que ver si cubren pendientes abiertos.
- La pantalla necesita el id de la solicitud vigente (hoy recibe el de la hoja, `formatoEmitidoId`): agregarlo al JSON de `solicitud` y regenerar `src/tipos/bd.ts`.
- Varias: una llamada por solicitud. Si una falla, las demás siguen y se dice cuál.
- Prueba SQL nueva con dos unidades: la vecina no ve ni toca; a los 11 minutos sí regresa; con foto o cierre posterior, no; repetir la clave no duplica.

## 5. Regla de «Deshacer»
«No se imprimió», «Dejar pendiente» y el «Deshacer» de «Ya la entregué sin imprimir» deshacen solo la solicitud que ese aviso nombra, nunca la más reciente del pendiente. Si algo cambió después, no tocan nada y lo enseñan.

## 6. Archivos de Piso y choque con el PR 302

| Archivo | Para qué | ¿Lo toca el 302? |
|---|---|---|
| `P/_piso/contexto.tsx` | Avisos, reabrir, círculo recién impreso | **Sí, mucho** |
| `P/pendientes/vista/RenglonPendiente.tsx` | Botones en la tarjeta | **Sí** |
| `P/hoy/pase/PendientesDelPase.tsx` | Lo mismo en el pase | **Sí** |
| `P/pendientes/ModoPendientes.tsx` | «Uno por uno» | **Sí** |
| `P/_piso/Ficha.tsx` | Lo mismo en la ficha | **Sí** |
| `P/_piso/acciones.ts` | Acción nueva | **Sí** |
| `src/lib/dominio/censo/ciclo.ts` | Recién impresa | **Sí** |
| `docs/especificacion/censo.md` | Especificación | **Sí** |
| `P/_piso/formatos/HojaSolicitud.tsx` | Misma hoja, «Ya la entregué» siempre | No |
| `P/_piso/formatos/HojaFormatos.tsx` | Avanzar o preguntar | No |
| `P/_piso/CicloPendiente.tsx` | Opciones en la hoja de recabar | No |
| `P/pendientes/vista/ImprimirTodas.tsx`, `DocumentosPendientes.tsx` | Todas, una o elegidas; «Ya las entregué» | No |
| `src/lib/datos/censo/operaciones.ts`, `src/lib/servidor/formatos.ts`, `src/app/api/formatos/` | Datos y PDF | No |

**El 302 cambia el riesgo 6.** Electro y radiografías ya no se cierran con un toque: abren la hoja de fotos, que ya trae «Reimprimir»; ahí debe ir también «No se imprimió». Lo que no es imagen y se recaba con un toque (la firma, los donadores) sigue cerrándose así. La maqueta muestra el círculo de antes del 302.

**Compartidos, avisar antes:** `src/componentes/impresion/entrega.ts` (conservar hojas) y `src/componentes/ui/Notificacion.tsx` (dos botones con texto; hoy uno, más otro de ícono; y contar desde que se vuelve a la página).

## 7. «Formatos»: más preguntas que en la maqueta
Los formatos no son por estudio. «Laboratorio y rayos X» sirve para ambos, y la 4-30-200 para electro e interconsulta, entre otros. Regla propuesta:
- Candidatos: pendientes del paciente en «Falta pedir» que usan ese formato **y** cuyo estudio quedó marcado en la hoja.
- Uno: avanza. Varios: pregunta, con «De ninguno». Ninguno: imprime y no avanza.
- Una hoja se liga a un solo pendiente (`formatos_emitidos.pendiente_id`). Si pide laboratorio y radiografía a la vez, avanza el elegido; cumplir dos con un papel sería otra decisión.
- La pregunta va antes de emitir, porque la hoja nace ligada a su pendiente.

## 8. De Material y de Quirófano: no son de Piso
- **Material:** `P/_material/PanelConVale.tsx`, `MaterialDe.tsx`, `acciones.ts`, `src/componentes/material/ValeDeMaterial.tsx`, `TarjetaMaterial.tsx`, `src/lib/datos/material/pedido.ts` y `app.fn_marcar_vale_impreso`. El #297 acaba de cambiar varios.
- **Quirófano:** `P/quirofano/_urgencias/FormularioUrgencia.tsx`, `P/quirofano/_externa/FormularioSolicitud.tsx`, `src/app/api/quirofano/pdf/route.ts`.
- **Compartido:** `src/componentes/impresion/HojaImprimirPDF.tsx` imprime el vale y también actas, hoja del día y reportes. Los botones nuevos deben ser opcionales, para no cambiar esas pantallas.
- **Qué lleva el vale:** «No se imprimió» (lo reabre) y «Dejar sin imprimir». Sin «Ya la entregué». El pendiente de material se cumple al guardar, así que ninguno lo regresa.
- **Necesita migración suya:** hoy solo hallé cómo marcar el vale impreso (`impreso_en`, `impreso_por` y la nota «, impreso»), no cómo quitarlo.

## 9. ¿Se puede reabrir `print()` en el mismo toque?
**Chromium, por código:** con vista previa (lo normal en Chrome y Edge de escritorio) no se frena un segundo `print()`. Sin vista previa se ignora el que llega antes de 2 s, espera que sube hasta 32 s, salvo que venga de un toque ([`IsScriptInitiatedPrintAllowed`](https://github.com/chromium/chromium/blob/main/components/printing/renderer/print_render_frame_helper.cc)). Si aún hay una impresión en curso, el nuevo se ignora.

**Safari, sin comprobar y con riesgo:**
- `print()` no revisa el toque en [WebKit](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/page/LocalDOMWindow.cpp). No hallé documentación de Apple que garantice reabrirlo.
- [WebKit 225178](https://bugs.webkit.org/show_bug.cgi?id=225178), de 2021, sigue abierto: **tras cancelar, la segunda vista previa sale en blanco** en Safari 14.1, y en 13.1.2 no salió ventana.
- Hay reportes de usuarios de que, tras cancelar, Safari pregunta si quieres imprimir la página. No pude abrir el hilo de Apple para confirmarlo.
- Es justo nuestro caso. Un `print()` en blanco puede avisar «abierto», y Argus lo marcaría. Hay que probarlo en una Mac antes de unir. Salida si falla: en Safari, dejar en «Falta pedir» y ofrecer «Abrir el documento».

**Cómo probarlo**
1. Chromium con ventana real (Xvfb), a partir de `pruebas/zz-inv97-real.spec.ts`: imprimir, cancelar, «No se imprimió»; comprobar que aparece una segunda vista previa, con hojas y no en blanco, y que la base tiene un folio y una solicitud vigente. Repetir tres veces seguidas.
2. Lo mismo con la base lenta (3 s) y con `print()` anulado: debe quedar en «Falta pedir» y decirlo.
3. Pruebas e2e simuladas: uno, todas, elegidas, «Dejar pendiente», 11 minutos, y otra persona que agrega foto antes de tocar.
4. A mano, porque aquí no se puede: Safari de Mac, Edge, iPhone, iPad y una impresora real.
5. `npm run lint`, `tipos`, `pruebas`, `build`, `bd:todo` y `scripts/verificar-capas.mjs`.
