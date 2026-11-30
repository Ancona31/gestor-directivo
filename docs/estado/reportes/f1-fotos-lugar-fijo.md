# F1 · Lugar fijo de la foto, estudios con foto completa, PDF sin márgenes e historial de pendientes

Rama local `f1-fotos-lugar-fijo`, creada desde `origin/foundation` (213b368). Fusioné `foundation` dos veces sin conflictos:

- dc31bb3: decisión del historial de pendientes y de la foto en espejo;
- 3cba6af: tema oscuro (0130), semilla.

`src/tipos/bd.ts` coincide con la base después de la segunda fusión. No hice push.

Migraciones nuevas:

- `0135_foto_de_pendiente_lugar_fijo.sql`
- `0136_historial_de_pendientes.sql`

Decisiones que mandan:

- `docs/decisiones/2026-11-30-fotos-recorte-y-valoraciones.md`, sección «Ajustes tras verlo construido»;
- `docs/decisiones/2026-11-30-historial-de-pendientes.md`.

El punto B de esta última («Voltear»/«Girar» por la foto en espejo) **se canceló**: el espejo lo produce la cámara del sistema antes de tomar la foto. No construí nada de eso.

## 1. PDF sin márgenes blancos (prioridad, defecto de Ángel en el iPhone)

**Causa exacta.** `src/lib/archivos/pdf-fotos.ts` armaba cada página con estos parámetros:

- tamaño **carta fijo**: `MediaBox [0 0 612 792]`;
- **margen de 18 pt** por lado;
- foto escalada **«contain»** y centrada: `ajustarAPagina()`.

Toda foto cuya proporción no fuera exactamente la de la carta menos sus márgenes quedaba con franjas blancas arriba y abajo, o a los lados. Además, el margen de 18 pt dejaba un marco blanco siempre, en cualquier proporción. De ahí el efecto de «instantánea».

**Arreglo.**

- La página toma la **proporción exacta de la imagen**: `paginaDeImagen()` da 792 pt al lado mayor, para que se imprima a un tamaño razonable.
- La imagen se dibuja desde `0 0` con el tamaño completo de la página: `MediaBox` = imagen.
- Una página por imagen.
- El borde del PDF es exactamente el borde del recorte, o de la foto completa cuando no se recorta.
- Aplica a **todo** lo que arma PDF, porque todo pasa por `pdfDeJpegs`:
  - «Agregar documento», con una o varias páginas;
  - el formato de alta voluntaria;
  - la foto de VPO, VPA y ECG (`useFotoComoPdf`).

**Revisé el resto:**

- **Estudios guardados como imagen (JPEG):** `comprimirFoto` pinta la foto en un lienzo del tamaño exacto (`dimensionesReducidas`), sin lienzo extra ni relleno.
- **Visor (`VisorAdjuntos`):** la imagen va sobre fondo negro con `object-contain`. Eso es presentación en pantalla y no entra al archivo, y no es blanco. El PDF se abre en el visor del navegador, cuyo marco es del navegador, no del archivo.
- **Miniaturas de páginas en «Agregar documento»:** `object-cover`, sin marco propio.

**Pruebas.**

- Unitarias en `pdf-fotos.test.ts`: proporción, `MediaBox` = imagen y que no aparezca la carta.
- En e2e, la hoja sintética ahora es **gris cálido `#cfc8b6`, no blanca**. Así un relleno blanco se distingue del papel.
- Cada PDF guardado se **descarga de Storage** y `pdfSinMargen()` comprueba dos cosas:
  - que la proporción del `MediaBox` sea la de la imagen incrustada (a 3 decimales);
  - que la página renderizada con `pdftoppm` tenga **0 píxeles casi blancos (≥ 245)** en su anillo exterior de 2 px.
- Lo hace en: documento de 2 páginas, VPA desde la ficha, ECG desde Hoy, lugar fijo (2 fotos), historial (ECG), y en el iPhone en WebKit (documento y VPA).

## 2. Radiografías y estudios de imagen: foto completa por omisión

- **«Agregar estudio»** guarda la **foto completa**. La vista previa dice «Foto completa.» y ofrece **«Recortar»**, que abre el mismo paso de recorte, siempre desde la foto original. Después de recortar dice «Recortada.».
- **Documentos en papel siguen proponiendo el recorte detectado:** documentos, formato de alta voluntaria y VPA/VPO/ECG.
- **Pendientes de imagen** (tele de tórax y Rx de control): la foto se guarda como **estudio** con modalidad Rx por omisión, editable, y descripción igual al nombre del pendiente. Queda ligada al pendiente.

## 3. Lugar fijo de la foto e historial de pendientes

### Base de datos

**`0135`** amplía 0120.

- `app.pendientes_con_foto(tipo de archivo)` define qué pendiente lleva foto y en qué formato:
  - documento: VPO, VPA, ECG;
  - estudio: tele de tórax, Rx de control.
- Sale la restricción «solo documento» de 0120. La pareja la valida `fn_reservar_adjunto`, que es la única vía de escritura. La llave compuesta sigue obligando a que adjunto y pendiente sean del mismo internamiento.
- `app.fotos_de_pendientes(estancia)`: los pendientes con foto de un internamiento, abiertos y resueltos, cada uno con sus fotos.

**`0136`.** Un pendiente cerrado **ya no se borra ni se reabre** desde 0040; deshacer abre otro encadenado (0070). El historial es pura **lectura**.

- `app.historial_pendientes(estancia)` devuelve `{protocolo, otros}`:
  - **protocolo:** los renglones de `fn_requiere_protocolo` en cualquier estado, sin los que cerró «Sin protocolo prequirúrgico»;
  - **otros:** los demás ya cerrados, del más reciente al más antiguo.
- Ninguna de las dos listas incluye un cierre que se deshizo.
- Cada renglón trae: fecha, quién, comentario y sus fotos.

Ambas funciones son *security invoker*: decide la RLS de pendientes, adjuntos y archivos. Los permisos son `EXECUTE` solo para `authenticated`, sin privilegios de tabla nuevos (guarda 16). La lista blanca de 999 está actualizada.

**Pruebas SQL:**

- `135_foto_de_pendiente_lugar_fijo.sql`: parejas válidas e inválidas, modalidad editable, otra estancia, abiertos y resueltos sí, cancelados no, solo fotos confirmadas, otro servicio y quirófano no ven nada.
- `136_historial_de_pendientes.sql`: hecho con fecha, quién y comentario; la cadena de «¿ya se tomaron?»; deshacer sin duplicar renglón; orden del protocolo; «otros» solo cerrados; foto después de resuelto; «Sin protocolo» fuera; nada se borra; otro servicio y quirófano vacíos.
- `120` ajustada al nuevo mensaje y sin la restricción eliminada.

### Ficha, pestaña «Resumen»

- **Protocolo prequirúrgico**, siempre a la vista: labs, «¿ya se tomaron?», TSH, ECG, tele, VPO, VPA.
  - Lo pendiente manda: casilla vacía y un toque resuelve, como siempre (`Resolver: …`).
  - Lo hecho queda **en su lugar, apagado y con palomita gris**: «Hecho 30 nov · Residente …», y «· 1 foto» si la tiene. Al palomear se ve hecho de inmediato y luego se confirma con el servidor.
  - El encabezado dice «2 de 6 hechos» o «Completo».
- **Pendientes · N:** solo los abiertos que no son del protocolo, igual que antes. Al final, «**Otros pendientes completados** · N» abre su historial agrupado **por día**. Nada infinito en la pantalla principal.
- **Detalle de un renglón hecho:**
  - muestra Hecho/No aplica con fecha y hora, quién, el comentario y las fotos (Ver, en el visor de siempre);
  - si el pendiente lleva foto, ofrece **«Agregar foto»** o «Agregar otra foto», aunque ya haya pasado el día;
  - **«Deshacer»** usa la misma operación de siempre: quien lo cerró y dentro de 10 min, lo decide la base. Si la base lo rechaza, el motivo se muestra en el detalle.
- No hay rojo ni botones llamativos en los renglones hechos.

### Otros lugares

- **«Estudios y labs»:** sección «Fotos de valoraciones y estudios», con un renglón por pendiente.
  - Sin foto: tocar el renglón abre la cámara.
  - Con foto: abre el visor, y una cámara discreta agrega otra.
- **Tarjeta de valoraciones** (dentro de «Más»): «Tomar foto» o «Ver foto» en texto.
- **Hoy en el piso:** sigue mostrando solo lo pendiente. En los renglones de VPO, VPA, ECG, tele y Rx de control hay una **cámara gris discreta** junto a la ✓.
- **Aviso «Resuelto»:** «Foto» sigue ahí, ahora también para tele y Rx de control.

**Cámara en el mismo toque.** La entrada se crea al momento dentro del `<dialog>` abierto, si lo hay. Antes vivía fija y dependía del último aviso.

**«Reemplazar».** Es agregar otra foto y que el jefe anule la anterior en el visor, como el resto de los adjuntos. No hay `delete`.

**Entrega de guardia e impresos:** sin cambios. Las fotos ligadas aparecen en la entrega como los demás adjuntos.

## Toques por flujo (antes → ahora)

«cámara» = disparador más «Usar foto» del teléfono.

| Flujo | Antes (f1-recorte-fotos) | Ahora |
|---|---|---|
| Agregar estudio (Rx en pantalla) | Agregar estudio · Tomar foto · cámara · Usar así · Guardar = **4 + cámara** | Agregar estudio · Tomar foto · cámara · Guardar = **3 + cámara** (recortar es opcional: +2) |
| Foto de tele o Rx de control desde Hoy | sin vínculo; por la ficha ≥ 6 + cámara | cámara del renglón · cámara · Guardar = **2 + cámara**, ligada |
| Tele o Rx de control al palomear | — | ✓ · Foto · cámara · Guardar = **3 + cámara** |
| Foto de VPA, VPO o ECG ya resuelto (pasó el aviso) | imposible ligarla | renglón hecho · Agregar foto · cámara · Usar así = **3 + cámara** (o desde «Estudios y labs»: renglón · cámara · Usar así = **2 + cámara**) |
| VPA, VPO o ECG al palomear | ✓ · Foto · cámara · Usar así = 3 + cámara | igual |
| Resolver un pendiente | 1 | 1 (igual) |
| Saber si el paciente tuvo un pendiente ya resuelto | imposible en la ficha | protocolo: 0 (se ve); otros: 1 («Otros pendientes completados») |
| Documento, formato de alta voluntaria | sin cambio | sin cambio |

## Verificaciones (resultados exactos)

| Verificación | Resultado |
|---|---|
| `npm run lint` | sin errores ni avisos |
| `npm run tipos` | sin errores |
| `npm run pruebas -- --maxWorkers=3` | 51 archivos, **570 pruebas pasan** (nuevas: historial, PDF sin márgenes) |
| `npm run build` | compila |
| `npm run verificar` | migraciones en orden · frontera · sin secretos |
| `BD_LOCAL=fotos2 npm run bd:todo` | todo ✓ (incluidas 120, 130, 135, 136 y 999) **salvo `044_censo_decisiones.sql`** |
| `supabase:probar` (mi Supabase, `SUPABASE_BD_PUERTO=58322`) | todo ✓ **salvo `044_censo_decisiones.sql`** |
| `src/tipos/bd.ts` | regenerado con la CLI; idéntico tras la última fusión |
| `e2e/recorte-fotos.spec.ts` | **10/10** (incluido WebKit iPhone 390 claro y oscuro) |
| `e2e/historial-pendientes.spec.ts` | **2/2**, más las 4 de capturas (390 y 1440, claro y oscuro) |
| Suite E2E completa (Chromium, `--workers=3`, incluida la de WebKit-iPhone) | **132 pasan, 1 falla, 39 omitidas** (8.3 min). La que falla es `jefatura.spec.ts` «cada persona tiene su enlace» (el botón «Cerrar» de la alerta «no está estable» a los 30 s). No toca nada de esta rama. Corrida sola: falló 2 veces seguidas y luego pasó; en `origin/foundation` limpio pasó 3 de 3; todo `jefatura.spec.ts` con `--repeat-each=2` pasó 18 de 18 en mi rama. Es inestable bajo carga, no una regresión mía. |
| `npm run e2e:primer-arranque` (reinicia mi base; `SUPABASE_WORKDIR` propio) | **6 pasan, 2 omitidas** como siempre; incluye el piso en WebKit iPhone con el estudio en foto completa |

**`044_censo_decisiones.sql` falla también en `origin/foundation` sin mis cambios.** Lo comprobé en un worktree limpio de 213b368 con su propia base.

- Falla la aserción de `cirugias_hoy` (línea ~428), que depende de la fecha y hora en que se corre.
- En ese mismo momento fallaba `020_semilla.sql`, por la fecha futura de un laboratorio. `foundation` la corrigió en 3cba6af y ya pasa.
- No toqué 044.

## Capturas (`docs/capturas/f1-fotos-lugar-fijo/`, revisadas)

**Historial**, en 390 y 1440, claro y oscuro:

- `01-protocolo-parcial-*`
- `02-otros-completados-*`
- `03-renglon-hecho-agregar-foto-*`
- `04-protocolo-completo-*`

**Fotos:**

- `00-estudio-foto-completa-{claro,oscuro}`: vista previa con «Recortar».
- `05-pdf-documento` y `08-pdf-vpa`: PDF de Storage renderizado; el borde es el papel gris, sin marco blanco.
- `10/11-lugar-fijo-*`: sección de «Estudios y labs».
- `12-hoy-rayos-x-camara`: la cámara gris en Hoy.
- `13-rx-foto-completa`.
- Las demás del paso de recorte en claro y oscuro, regeneradas con la hoja gris.

## No verificable sin un teléfono real

- Que la cámara abra en iOS desde una entrada creada en el momento del toque. En WebKit emulado se probó con el selector de archivos.
- Memoria con fotos de 12 MP o más en el paso de recorte; sin cambios respecto a f1-recorte-fotos.

## Requiere decisión

1. **Dos lugares para la misma foto.** El detalle del renglón del protocolo y la sección «Fotos de valoraciones y estudios» de «Estudios y labs» hacen lo mismo (más la tarjeta de valoraciones). ¿Quitamos alguno para reducir ruido? Yo dejaría el renglón del protocolo y la sección de «Estudios y labs».
2. **«Tele de tórax» y «Rx de control» en «Otros».** Se tratan como pendientes de imagen con foto. La tele es del protocolo; la Rx de control no, así que al resolverse se va a «Otros pendientes completados» (su foto sigue en «Estudios y labs»). ¿Debe la Rx de control quedarse siempre a la vista como el protocolo?
3. **«Deshacer» en el detalle.** Se ofrece siempre que esté hecho, y la base decide (quien lo cerró, 10 min). ¿Lo ocultamos pasados los 10 min, para no mostrar un botón que va a fallar?
4. **Altura de los renglones hechos en 390 px.** Con nombres largos ocupan 3 líneas («Hecho 30 nov · Residente …»). ¿Mostramos solo la fecha en la lista y dejamos el «quién» para el detalle?
