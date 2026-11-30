# Navegación por bloques: reporte

Archivo: `navegacion-bloques.html` (75 KB). Es un solo archivo y no carga recursos externos. Empieza con `<meta name="claude:viewport-fit-sides">`, `<title>Navegación por bloques</title>` y `<style>`. No lleva doctype, `html`, `head` ni `body`, y no usa fetch, `alert`, `confirm` ni `window.open`. `localStorage` solo recuerda la escena abierta, siempre dentro de try/catch. Todos los datos son ficticios: Paciente Prueba NN, Dr. Prueba Uno…Diez, R2 Prueba Siete. No hay NSS ni logos.

Aplica `docs/decisiones/2026-11-30-navegacion-por-bloques.md`. Respeta las reglas de `2026-11-29-jerarquia-visual.md` (un protagonista, nada parpadea, rojo solo para graves) y las de `2026-11-28-diseno.md`.

La estética es la de las maquetas aprobadas. Los tokens de color, el vidrio claro (6 px · 190 % · 12 % · 1.06), los íconos SVG, los mosaicos de color, la barra lateral de vidrio y la barra de pestañas en píldora se copiaron de `embudos-salida.html` y `censo.html`. También tiene modo claro, oscuro y automático, con el botón de apariencia arriba a la derecha.

## Escenas

Arriba hay un selector con 5 escenas. Cada una abre con una nota de 1 o 2 renglones que empieza con "**Decides**…".

1. **Tablero del servicio (jefe, escritorio).** Muestra la ventana tipo macOS:
   - La barra lateral es de vidrio y lleva los tres puntos de la ventana en neutro, no en rojo.
   - Arriba van el botón **Inicio** (casita) y el selector de bloque **Piso · Quirófano · Administrativo · Indicadores**.
   - El tablero se lee así:
     - **Protagonista:** una sola tarjeta con ocupación y graves. Ocupación: 19/24 camas censables, sobreocupación ninguna (0 de 3 no censables), 1 en espera de cama y 2 en otro servicio. Graves: 2, que es el único rojo.
     - **Tarjetas secundarias:** pendientes del piso por tipo, cirugías de hoy (con hora y estado), entrega de guardia (última: quién entregó a quién, y la anterior), carga por tratante (barras a escala) y avisos de acceso (dispositivo nuevo y PIN bloqueado).
   - Cada tarjeta tiene un enlace a su bloque (Piso, Quirófano, Censo, Configuración).
   - Es funcional: al tocar un bloque o un enlace cambian la barra lateral y el contenido.
2. **Bloque Piso.** La barra muestra Hoy en el piso, Censo, Ingresar y Entrega de guardia.
   - Hoy en el piso es un resumen con las mismas cifras que la maqueta aprobada de salidas: prioritarios, cómo va la guardia, pendientes por tipo, salidas y preparar para mañana.
   - Censo, Ingresar y Entrega son vistas cortas que remiten a la maqueta aprobada de cada una; no se rehicieron.
3. **Bloques por construir.** Un conmutador pequeño junto a la nota cambia entre Quirófano, Administrativo e Indicadores, y el selector de la ventana también funciona.
   - Los destinos vienen de la decisión y llevan la etiqueta "Por definir" en la barra.
   - El contenido es un recuadro punteado que dice **"Por definir contigo"**, con una sola línea de lo que imaginamos para ese destino. No hay pantallas inventadas.
4. **Configuración.** El paso 1, "Dónde está", muestra Piso con el renglón del engrane al fondo de la barra, resaltado y con un globo que lo explica. El paso 2, "Su lista", la muestra abierta:
   - La barra lateral cambia a "‹ Volver a Piso", Resumen, Plantilla, Rol, Turnos, Servicio, Accesos y Dispositivos.
   - El resumen agrupa en Personas y turnos, Servicio y Seguridad.
   - Servicio se abre en Camas (24 censables · 3 no censables), Modo del tratante y Unidades de traslado.
   - Accesos y Dispositivos muestran el caso pendiente con su botón.
   - Plantilla, Rol y Turnos dicen "Ya existe hoy" porque solo cambian de lugar.
5. **Teléfono.** Son dos teléfonos.
   - **Médico o residente:** solo Piso, con barra de pestañas Hoy · Censo · Ingresar · Más. En "Más" van Entrega de guardia, Mi acceso y Cerrar sesión. No hay selector de bloques ni configuración.
   - **Jefe:** arriba hay una píldora compacta "Piso ▾" que abre un menú con Inicio, los cuatro bloques ("Por definir" en los que no existen) y Configuración al fondo.
     - Las pestañas de abajo cambian según el bloque (Quirófano, por ejemplo: Programación · Calendario · Sala de hoy).
     - En Inicio y en Configuración no hay pestañas.
     - La escena abre con el menú desplegado.

Al final de la página está **"Lo que necesito que me digas"**: 5 preguntas de opción, con la opción que muestra la maqueta resaltada.

## Decisiones mías

- **Inicio es un botón aparte (casita) a la izquierda del selector**, no una quinta pestaña. Así el selector tiene exactamente los cuatro bloques que pidió el dueño. Cuando está en Inicio, la barra lateral solo muestra "Tablero del servicio" y una pista ("Elige un bloque arriba"). No se duplica el selector. Va como pregunta 1.
- **El protagonista del tablero es ocupación + graves en una sola tarjeta.** Los pendientes van como una tarjeta más. Va como pregunta 2.
- **La sobreocupación se muestra en cero ("ninguna")** para que las cifras coincidan con la maqueta de salidas (19/24). Se ve dónde iría la cifra, pero no cómo se ve con sobreocupación real.
- **Los bloques sin construir se ven en el selector, en gris**, y sus destinos llevan la etiqueta "Por definir". Va como pregunta 3.
- **El engrane lleva un contador neutro (2)**, la suma de los avisos de acceso. Los avisos aparecen además en el tablero. El PIN bloqueado usa ícono naranja, no rojo, porque no es un asunto clínico. Va como pregunta 4.
- **Al entrar a Configuración se reemplaza el contenido de la barra lateral** (como Ajustes en macOS) y aparece "Volver a…". Ningún bloque queda marcado en el selector y tocar uno sale de Configuración.
- **La ventana de escritorio se diseña a 1180 × 740 px y se escala** al ancho disponible. A 400 px no se reduce a menos del 42 %: desde ahí se desliza de lado dentro de su propio contenedor, con un aviso, y la página nunca se desplaza de lado.
- El movimiento es sobrio: el contenido aparece con un fundido de 0.22 s al cambiar de vista y el menú del teléfono con un fundido sutil. Nada late ni parpadea, y con `prefers-reduced-motion` no hay animaciones.

## Qué dejé fuera

- No rehíce Hoy en el piso, Censo, Ingresar ni la Entrega de guardia. Son resúmenes que remiten a sus maquetas aprobadas.
- No diseñé contenido de Quirófano, Administrativo ni Indicadores. Cada destino lleva solo una línea de intención.
- No diseñé las pantallas internas de Plantilla, Rol y Turnos (ya existen). Tampoco el flujo de desbloquear un PIN o revisar un dispositivo: los botones están, pero no hacen nada.
- No hay vista de tableta ni variante del tablero para otros roles (subjefe, coordinador de residentes).
- No toqué `src/` ni hice commits.

## Verificación

Probé con Playwright (Chromium) a 1440 × 1000 y 400 × 860, en claro y en oscuro (`colorScheme`), las 5 escenas: 20 capturas más 5 de interacción. Las capturas quedaron en la carpeta temporal, no en el repo.
- No hubo errores ni advertencias de consola, ni errores de página.
- No hay desborde horizontal de la página en ninguna escena ni ancho.
- Interacciones probadas:
  - el selector de bloque cambia la barra y el contenido;
  - el paso "Dónde está" y el engrane abren Configuración, y desde ahí Servicio;
  - en el teléfono del jefe, el menú cambia de bloque y las pestañas;
  - las pestañas del médico funcionan.
- Correcciones hechas en la revisión:
  - el texto de los bloques en gris tenía poco contraste en claro;
  - el renglón Servicio de Configuración tenía el valor pegado al nombre;
  - el globo del engrane era translúcido sobre el contenido; ahora es sólido;
  - las cifras de "Cómo va la guardia" se partían a media frase;
  - en el tablero, las cirugías se veían apretadas.
- No verificado: Safari/WebKit real (el desenfoque del vidrio puede verse distinto), lectores de pantalla y teléfono físico.
