# f1-censo-pantallas-3: laboratorios personalizados, estudios y documentos en la ficha

Rama `f1-censo-pantallas-3`, que sale de `foundation` (394939e). Fuentes:

- `docs/decisiones/2026-11-30-salidas-labs-adjuntos.md`, incluida "Compartir adjuntos";
- las firmas de `docs/estado/reportes/f1-censo-ronda3.md` (0076–0079);
- la precisión del dueño: una pestaña propia y un visor reutilizable.

**No hubo SQL nuevo:** todo va por los envoltorios existentes (`laboratorios.ts`, `adjuntos.ts`, `src/lib/servidor/adjuntos.ts`, `comprimirEstudio()`). Commits locales, sin push. Solo hay imágenes sintéticas: degradados generados en la prueba y una silueta en las capturas.

## Qué se hizo

### Pestaña "Estudios y labs" en la ficha (precisión del dueño)

- Bajo la identidad y las alertas hay un control segmentado: **Resumen · Estudios y labs**.
  - Cuando hay adjuntos, "Estudios y labs" lleva un contador sobrio, con etiqueta accesible ("Estudios y laboratorios, 2 adjuntos").
  - Al cambiar de paciente vuelve a "Resumen".
- **Resumen** conserva lo aprobado: siguiente paso, pendientes, diagnóstico y "Más" (acciones, valoraciones, datos, registro).
  - Si el paciente tiene adjuntos, bajo el diagnóstico aparece la tira "Ver estudios y documentos (2)". Es un acceso de un toque que no descarga nada hasta tocarlo.
- **Estudios y labs** reúne laboratorios fijos y personalizados, y estudios y documentos, con sus botones de agregar a la vista.

### 1. Laboratorios

- **Los cinco fijos siempre presentes** (Hb, TP, plaquetas, glucosa, TSH), con su valor y fecha o "— Sin dato". Mantienen el nivel del dominio.
- **"Otros laboratorios":** lista de personalizados (nombre, valor, unidad, fecha) y la línea discreta "Agregados a mano como respaldo: no entran al semáforo".
- **"Agregar laboratorio"** abre una tarjeta con:
  - nombre con sugerencias de lo ya usado en el servicio: chips filtrados con `filtrarSugerencias`, y un toque llena el nombre y la unidad;
  - valor en texto ("< 0.01", "1:160");
  - unidad con sugerencias (`datalist`);
  - fecha precargada a hoy;
  - Enter o "Guardar".

  El camino corto es **Agregar, tocar la sugerencia, escribir el valor y Guardar**.
- **Validación antes de enviar** con el espejo del dominio (`problemaLaboratorio`). Con clave de idempotencia.
- **Corregir:** se toca la fila y se usa la misma tarjeta precargada, con versión.
- **Anular:** con motivo, nunca delete.

### 2. Estudios y documentos

- **"Agregar estudio":**
  - un botón abre la cámara (`<input type="file" accept="image/*" capture="environment">`) y otro elige de la galería o de archivos, que también sirve en escritorio;
  - comprime con `comprimirEstudio()` y muestra una vista previa ("¿Se lee bien? Si no, toma otra", con el peso en KB);
  - tipo: Rx, TAC, RM u Otro; descripción corta opcional;
  - sube con **progreso real**: PUT por XHR a la URL firmada, porque fetch no da el progreso de subida; después confirma.
- **"Agregar documento":**
  - una o varias fotos: tomar o "Agregar página", elegir varias, reordenar con ↑ ↓ y quitar;
  - o elegir un PDF existente;
  - título corto obligatorio.
- **El PDF se arma en el navegador con un generador propio**, `src/lib/archivos/pdf-fotos.ts`. No usa dependencias:
  - cada foto ya comprimida (lado de 1600 px, calidad 0.72) es una página carta con el JPEG incrustado tal cual (DCTDecode), sin recomprimir;
  - es puro y está probado (`pdf-fotos.test.ts`: dimensiones del JPEG, ajuste a la página y tabla xref);
  - se carga de forma diferida (`import()`) y **pesa 2.2 KB (1.3 KB gzip)** en su propio chunk;
  - descarté `@react-pdf/renderer` (pesado en el cliente) y `pdf-lib`/`jsPDF` (cientos de KB) para algo que solo incrusta JPEG.
- **Lista de adjuntos:**
  - ícono según el tipo (sin miniaturas, para no abrir ni registrar una lectura por cada fila);
  - título, fecha, quién lo subió, páginas y peso;
  - pie con la cuota usada: "1 de 30 · 0.7 de 60 MB".
- **Visor:**
  - imagen con zoom: botones, doble toque y pellizco;
  - PDF con el visor del navegador (iframe sobre un `blob:`);
  - la URL firmada es de 60 s y la apertura la registra el servidor.
- **Compartir y descargar:**
  - en el teléfono, con Web Share de archivos: "Compartir". El registro (`registrarAdjuntoCompartido`) **sale antes** y el menú se abre en el mismo toque, para no perder el permiso del gesto;
  - sin Web Share de archivos, o en escritorio: "Descargar", con una URL nueva marcada como exportación;
  - antes de cualquiera de los dos, una alerta de privacidad con **un solo botón "Continuar"**: datos sensibles de un paciente, quien comparte es responsable, queda registrado.
- **Anular adjunto:** solo el jefe, con motivo, desde el visor.

### 3. Estados reales

| Situación | Qué ve la persona |
|---|---|
| Sin cámara o permiso negado | Siempre está "Elegir de la galería o de archivos", con la ayuda "Si la cámara no se abre, revisa el permiso del navegador o elige la foto de la galería". El navegador no avisa del rechazo cuando se usa `capture`. |
| Archivo que no es imagen | Mensaje claro. |
| Original de más de 40 MB | "No es una foto del teléfono". |
| Foto que pesa más de 3 MB aun comprimida | Pide tomarla de nuevo, más cerca. |
| PDF de más de 10 MB, o PDF armado que pasa de 10 MB | Mensaje con el peso real y qué hacer. |
| Cuota de la estancia llena | Se dice antes, desde la configuración: la ficha lo explica y desactiva "Agregar". Si la base la rechaza (`cuota_adjuntos`), se muestra su mensaje sin reintento. |
| Subida interrumpida | "Se interrumpió la subida. Lo capturado se conserva: toca Reintentar". El reintento sigue desde donde quedó: la reserva y la URL firmada (2 h) se reutilizan, o solo se repite la confirmación. |
| Sin conexión | Mismo mensaje, con reintento. |
| Sesión vencida | Aviso de "Volver a entrar". |

- **Service worker:** no cachea adjuntos ni URL firmadas. Agregué una salida explícita para cualquier petición de otro origen (Supabase). Los archivos se ven desde memoria (`blob:`) y se liberan al cerrar el visor.
- **Nombre neutro al descargar o compartir:** `estudio-tac-2026-11-29.jpg` o `documento-2026-11-29.pdf`. No lleva nombre, NSS ni cama del paciente.

### 4. Censo

- En la tabla, junto al nombre, y en la lista del teléfono, junto a la burbuja: un clip gris con el número de estudios y documentos (conteo del servidor), con etiqueta "Tiene 1 estudio y 1 documento".

## Piezas reutilizables (`src/componentes/censo/`, exportadas en `index.ts`)

Las dos usan `src/componentes/censo/adjuntos-acciones.ts`: acciones del servidor con la sesión de quien mira (leer la lista, URL firmada, registrar compartido, anular).

### `VisorAdjuntos`

```ts
interface PropsVisorAdjuntos {
  adjuntos: readonly Adjunto[];          // lista donde se navega; con uno solo, [adjunto]
  abierto: string | null;                // id (Adjunto.id) del que se muestra; null = cerrado
  alCerrar: () => void;
  alCambiar?: (id: string) => void;      // flechas ‹ › entre los de la lista (sin él, no hay)
  esJefe?: boolean;                      // muestra "Anular…" (la base lo exige al jefe)
  alAnular?: (a: Adjunto) => void;       // tras anular, para recargar la lista
}
```

- Abre con URL firmada de 60 s (la apertura queda registrada).
- Imagen con zoom; PDF con el visor del navegador.
- "Compartir" en el teléfono, o "Descargar" con nombre neutro, con el aviso de privacidad.
- Sus avisos se pintan dentro del `<dialog>` abierto.
- Exporta también `nombreNeutro(adjunto)`.

### `TiraEstudios` (para la entrega de guardia)

```ts
interface PropsTiraEstudios {
  adjuntos?: readonly Adjunto[];                     // ya leídos: un chip por adjunto
  estanciaId?: string;                               // sin `adjuntos`: lee la lista al primer toque
  conteo?: { estudios: number; documentos: number }; // de la fila del censo (FilaCenso.adjuntos)
  soloEstudios?: boolean;                            // solo imágenes (p. ej. en la entrega)
  esJefe?: boolean;
  className?: string;
}
```

- **Con `adjuntos`:** dibuja chips "Ver imagen · Radiografía · Muñeca izquierda" y "Ver documento · …".
- **Solo con `estanciaId` y `conteo`:** dibuja un chip "Ver estudios (2)" y pide la lista **solo al tocarlo**; luego abre el visor en el primero.
- **Nunca descarga imágenes por adelantado:** no hay miniaturas de todos los pacientes. Si `conteo` es 0, no dibuja nada.

Uso típico en la entrega:

```tsx
<TiraEstudios estanciaId={p.estancia_id} conteo={p.adjuntos} soloEstudios />
```

## Verificación

| Paso | Resultado |
|---|---|
| `npm run lint` | ✓ |
| `npm run tipos` | ✓ |
| `npm run pruebas` | ✓ 440, incluidas las nuevas de `pdf-fotos` |
| `npm run build` | ✓ |
| `BASE_REF=foundation npm run verificar` | ✓ |
| `npm run e2e -- --trace off --workers 1` | ✓ 71; 5 omitidas, que son las de capturas del ingreso y solo corren a pedido |
| `bd:todo` | No aplica: no hubo SQL. |

Las 4 pruebas nuevas están en `e2e/censo-adjuntos.spec.ts`, contra el Storage real de mi Supabase local:

1. **Laboratorios:** los cinco fijos con "Sin dato"; agregar "Troponina I < 0.01 ng/mL", corregir a 0.04 y anular con motivo (la fila sigue en la base, anulada y corregida).
2. **Estudio:**
   - PNG sintético comprimido a JPEG en el navegador y vista previa;
   - TAC con descripción;
   - la primera subida se corta (`page.route` aborta el PUT) y el reintento termina sin volver a capturar;
   - fila confirmada con SHA-256;
   - la pestaña lleva el contador;
   - visor con zoom;
   - la tira de "Resumen" abre el mismo visor;
   - descarga con aviso de privacidad y nombre neutro (`estudio-tac-AAAA-MM-DD.jpg`, sin "Paciente").
3. **Documento:** dos fotos, reordenadas, se convierten en **un PDF** (`%PDF-1.4`, `/Count 2`) que se descarga de Storage con la clave de servicio para comprobarlo.
4. **Cuota y otro servicio:**
   - con cuota 1, la ficha avisa y desactiva "Agregar", y la base responde `cuota_adjuntos`;
   - otro servicio no reserva, no lista y no abre el archivo.

Algunas pruebas eran inestables bajo carga:

- el radio oculto del segmentado ahora se activa de forma directa;
- `acceso.spec.ts:110` falló una vez en una corrida completa y pasó solo y en la siguiente corrida completa. Es intermitencia por carga del contenedor, no de este lote.

**Capturas:** `docs/capturas/f1-censo-3/`, 11 JPG (640 KB), a 390×844 y 1440×900, en claro y oscuro:

- ficha en Resumen con la tira;
- pestaña Estudios y labs (teléfono y escritorio);
- agregar estudio con vista previa;
- documento con páginas;
- agregar laboratorio con sugerencias;
- visor;
- aviso de privacidad;
- censo con el clip.

Mi Supabase usa la carpeta propia `scratchpad/f1-censo-pantallas-supabase/` y se detiene por nombre (`--project-id gestor-f1-censo`).

## Requiere decisión (dejé el supuesto conservador)

1. **Nombre de la pestaña:** "Estudios y labs", para que quepa a 390 px junto a "Resumen". La etiqueta accesible dice "Estudios y laboratorios". ¿Otro nombre?
2. **Valoraciones:** siguen en "Más", en Resumen. ¿Las quiere también en la pestaña de estudios?
3. **Lista de adjuntos sin miniaturas:** van íconos, porque cada miniatura sería una apertura registrada y una descarga. ¿Quiere miniaturas generadas al subir? Pediría guardar una miniatura aparte: una migración y otra subida.
4. **Momento del registro al compartir:** el registro sale en el mismo toque, antes de abrir el menú del teléfono, no esperando su respuesta, para que iOS no pierda el permiso del gesto. Si la red falla, el registro puede perderse aunque se comparta; se avisa, pero no se bloquea.
5. **Fecha de un laboratorio de un día anterior:** se guarda a las 08:00 de Mérida, porque solo se pide la fecha. ¿Hace falta pedir la hora?
6. **Compresión de las páginas de un documento:** lado de 1600 px y calidad 0.72 (entre 150 y 400 KB por página). Conviene confirmar con una hoja manuscrita real que se lee bien.
7. **Camino de un PDF elegido:** se sube tal cual si pesa hasta 10 MB, sin recomprimir; las páginas se cuentan de forma aproximada.
