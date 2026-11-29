# Maqueta del censo: reporte

Archivo: `censo.html` (169 KB, un solo archivo; empieza en `<title>`; sin recursos externos). Datos 100 % ficticios ("Paciente Prueba 01–19", "Dr. Prueba Uno/Dos/Tres", NSS inventados) y rótulo visible "Datos ficticios". Nada se persiste; `localStorage` solo recuerda la vista, dentro de try/catch.

Lenguaje visual: el de `docs/decisiones/2026-11-28-diseno.md`, con el material `.glass` de `interacciones.html` (vidrio claro: 6 px, 190 %, base 12 %, borde especular y brillo 1.06), tarjeta modal centrada (0.8 / 0.40 s, velo 22 %, fondo desenfocado 7 px, sin retracción), botones que se hunden con resorte (0.95; regreso 0.55 / 0.36 s), controles sobrios (1 / 0.24 s, casillas cuadradas), aviso y menús con fundido sutil, ficha empujada de lado en el teléfono (1 / 0.40 s, regreso deslizando), alertas llamativas (bloque sólido, sacudida, brillo que recorre, pulso continuo) y barra de pestañas en píldora flotante con lente (0.74 / 0.42 s). Los fondos decorativos ahora son azules clínicos, de profundos a claros. Los colores de las alertas y la iconografía no cambiaron.

## Interactivo

- **Teléfono (< 1024 px):** abre en Lista, agrupada por estado (graves arriba). Cada fila muestra:
  - cama, o reloj de arena si espera cama, o cama de otro servicio;
  - nombre con íconos rojos de alergia y anticoagulante;
  - **NSS bajo el nombre con botón de copiar**;
  - edad, género y diagnóstico;
  - días de estancia (rojos si > 7) y médico tratante;
  - semáforo en la esquina de la cama;
  - burbuja de pendientes.

  Una **pulsación larga** sobre la fila copia `Nombre · NSS · Agregado · Edad · Género · Cama · Diagnóstico`.
- **Cuatro vistas** con control segmentado: Lista, Tarjetas de pase de visita (deslizar con resorte, proyección de impulso, indicador, flechas del teclado), Tabla y Tablero por estados (desplazamiento horizontal dentro de su contenedor).
- **Ficha del paciente:** en el teléfono es una pantalla empujada desde la derecha, con píldora "‹ Censo" y regreso deslizando. En escritorio es un inspector a la derecha, con flechas ↑/↓ para pasar de paciente mientras la tabla sigue visible. Contiene:
  - alertas llamativas;
  - pendientes que se resuelven con un toque ("pedir laboratorios" encadena "¿ya se tomaron?"), y la burbuja baja su número;
  - agregar pendientes rápidos;
  - estados en tres grupos: antes de operar; las tres salidas del operado (alta, prealta, en evolución); y egreso (listo para alta, alta demorada), con motivos;
  - marcar o quitar grave;
  - valoraciones VPO/VPA de un toque;
  - laboratorios con lo fuera de corte en rojo;
  - datos, y "marcar actualizado hoy";
  - copiar datos y copiar NSS.
- **Egresar:** tarjeta modal centrada con tipo de egreso (alta, defunción, traslado, alta voluntaria) y confirmación. Se puede cerrar arrastrándola. Al egresar sale aviso con **Deshacer**, y todos los cambios tienen Deshacer.
- **Cirugías del día previo:** planeada contra realizada, quién operó, sangrado (si pasa de 100 ml propone pedir Hb posquirúrgica), complicaciones y material, con botones Alta, Prealta y Evolución que cambian el estado del paciente.
- **Filtros:** médico tratante, con pendientes, estancia > 7 días, sin actualizar hoy, estado (menú) y búsqueda por nombre o cama.
- **Contadores del día:** hospitalizados, ingresos, egresos, pendientes de egresar, estancia > 7 (número y %), cirugías realizadas y ocupación sobre 24 camas censables. Lo urgente aparece como "3 cirugías hoy · 2 listas · 1 en riesgo".
- **Escritorio (≥ 1024 px, estilo macOS):**
  - abre en la **tabla densa** (filas de 34 px, 13 px);
  - barra lateral de vidrio flotante: secciones; vistas guardadas "Para el jefe", "Pase de visita" y "Quirófano"; estados con conteos; filtros; médico tratante; ingresar paciente; apariencia;
  - barra de herramientas de vidrio unificada y pegajosa: título, vistas, búsqueda, copiar selección, densidad compacta o cómoda, mayor estancia, columnas (menú de vidrio) e imprimir;
  - franja compacta de contadores.
- **Tabla:**
  - **Columnas fijas a la izquierda:** casilla, Nombre y NSS. Nombre y NSS no se pueden ocultar.
  - **Demás columnas:** #, cama, agregado, edad·género, ingreso·estancia, diagnóstico, médico, estado, "listo para programar" con lo que le falta, laboratorios con fecha y fuera de corte en rojo, pendientes (burbuja y los dos primeros en texto) y VPO·VPA.
  - **Marcas junto al nombre:** grave, alergia, anticoagulante, tercer nivel y sin actualizar.
  - Columnas ocultables y ordenamiento por encabezado.
- **Copiar como función de primera clase:**
  - el texto se selecciona normalmente; un clic simple no abre la ficha (se abre con el chevron o con doble clic);
  - botón de copiar al pasar sobre el nombre y sobre el NSS;
  - "Copiar datos" por fila;
  - casillas y "Copiar selección", que copia en formato TSV con encabezados y se pega directo en una hoja de cálculo;
  - usa `navigator.clipboard.writeText`, y si falla recurre a `execCommand` o a dejar el texto seleccionado; confirma con "Copiado".
- Tema automático, claro u oscuro con botón. Se respeta `prefers-reduced-motion`, `reduced-transparency` y `contrast`. Foco visible, `id` estables, blancos táctiles ≥ 44 px en el teléfono.

## Solo demostrativo

- "Ingresar paciente": paso 1 del embudo con validación en línea de NSS y agregado, y lectura simulada de cartilla. No crea pacientes.
- Pestañas o secciones Quirófano, Avisos y Más: marcador sobrio.
- "Imprimir censo": solo un aviso.
- Las vistas guardadas son tres preajustes fijos; no se guardan vistas con nombre.

## Depende de Chromium

- View Transitions al cambiar de vista (sin ellas cambia sin transición).
- Consultas de contenedor para reacomodar la barra cuando se abre el inspector.
- `color-mix()`, `backdrop-filter` y máscaras.
- `@starting-style` no se usa; se degrada con dignidad.

## Verificación (Playwright y Chromium sin interfaz)

- **Errores:** cero errores de consola en todas las corridas.
- **Desbordamiento:** ningún desbordamiento horizontal del cuerpo a 390, 1280, 1440 ni 1920.
- **Capturas:** las cuatro vistas, la ficha y la tarjeta de egreso, en claro y oscuro, a 390×844, 1440×900 y 1920×1080; más 1280×800. Están en `capturas-censo/`.
- **Pacientes visibles sin desplazar (19 en el censo):**
  - 1440×900: los 19 (caben 20);
  - 1920×1080: los 19 (caben 26);
  - 1280×800: 17.
- **Funcional, todo correcto:**
  - resolver pendiente (la burbuja baja de 3 a 2, con encadenamiento de laboratorios);
  - cambiar estado (el paciente se mueve de grupo);
  - cerrar la ficha deslizando a la derecha;
  - egresar con tipo "Traslado" (desaparece y egresos pasa de 3 a 4);
  - cerrar el modal de ingreso arrastrándolo;
  - filtros (Dr. Dos → 6; más con pendientes → 3);
  - búsqueda ("312" → 1);
  - deslizar tarjetas (2 de 18);
  - ocultar columna;
  - salida del operado desde cirugías del día previo;
  - escritorio: el clic simple no abre la ficha, el doble clic sí, las flechas ↑/↓ navegan en el inspector, y los preajustes y filtros de la barra lateral funcionan.
- **Portapapeles** (con permiso concedido), resultados exactos:
  - nombre `Paciente Prueba 05`;
  - NSS `2049671183`;
  - fila: `Paciente Prueba 06 · 7782140395 · 4F1945ES · 81 años · Mujer · 310-B · Fractura intertrocantérica de cadera derecha`;
  - selección de 3 filas en TSV con encabezados;
  - en el teléfono, botón y pulsación larga.

## Lo que no quedó a nivel nativo

- **Vidrio:** `backdrop-filter` no refracta como Liquid Glass real; no hay lente con distorsión. Con base al 12 %, el segmentado del teléfono pierde algo de contraste sobre contenido muy cargado; así se eligió.
- **Barrido trasero en el teléfono:** se puede iniciar desde cualquier punto de la ficha, pero no hay gesto de borde del sistema.
- **Cajón de herramientas:** la tabla se desplaza dentro de su propio contenedor, así que la barra pegajosa "flota" sobre la tabla al desplazar la página, no sobre las filas.
- **Etiquetas de contadores:** en escritorio algunas se cortan con "…" a 1440 px; el texto completo está en el tooltip.
- **Escritura:** no hay hápticos reales (se usa `navigator.vibrate` donde existe), ni tipografía SF fuera de Apple.
- **Alertas:** alergia y anticoagulante siguen en rojo, según §11 de la especificación; la maqueta de interacciones pintaba el anticoagulante en morado.

## Persistencia

No se pudo crear el worktree ni la rama `maquetas/censo`: el permiso del entorno lo negó, en línea con la instrucción original de no tocar repositorios. No hubo commit ni push. Todo queda en el scratchpad (`censo.html`, este reporte, `capturas-censo/`) para que lo suba quien tenga permiso.
