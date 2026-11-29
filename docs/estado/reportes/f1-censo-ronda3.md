# f1-censo-ronda3: laboratorios personalizados y adjuntos (servidor, sin pantallas)

Rama `f1-censo-ronda3`, que sale de `foundation` (f83eae9). Lo que manda es `docs/decisiones/2026-11-30-salidas-labs-adjuntos.md`. Todo está construido sobre el módulo de archivos (0018, F0-14).

El aviso al jefe por egreso por alta lo construye el escritor de acceso y no se toca aquí.

Hay cuatro migraciones nuevas, **0076–0079**. Corren limpias sobre 0001–0075 con datos (ver la simulación al final). Solo datos ficticios.

## Firmas nuevas (para las pantallas)

### Laboratorios personalizados (`app.*`)

Las escrituras son security definer, con `search_path` fijo y `exigir_captura` (personal o jefe del servicio). Las lecturas son SECURITY INVOKER y las decide la RLS.

| Función | Qué hace |
|---|---|
| `fn_agregar_laboratorio(p_estancia, p_nombre, p_valor, p_unidad?, p_tomado_en?, p_clave_idempotencia?) → laboratorios_personalizados` | <ul><li>Nombre de hasta 60 caracteres, valor de hasta 40 y unidad de hasta 20, todos libres; los espacios se normalizan.</li><li>`tomado_en` es ahora por omisión. No puede ser futuro (hay 5 min de margen) ni de más de 30 días antes del ingreso.</li><li>Rechaza los fijos: Hb/hemoglobina, TP/tiempo de protrombina, plaquetas, glucosa y TSH (22023, hint `laboratorio_fijo`).</li><li>Es idempotente con la clave.</li></ul> |
| `fn_corregir_laboratorio_personalizado(p_laboratorio, p_nombre, p_valor, p_unidad?, p_tomado_en?, p_version_leida?)` | Se manda el laboratorio completo; sin unidad, la unidad se quita. Marca `corregido_en` y `corregido_por`. Con versión vieja responde 40001. Sobre un anulado responde P0001. |
| `fn_anular_laboratorio_personalizado(p_laboratorio, p_motivo)` | Exige motivo y es definitivo; repetirlo no hace nada. No hay delete. |
| `laboratorios_personalizados_de(p_estancia, p_incluir_anulados = false) → jsonb[]` | Lista completa para la ficha. Cada elemento: `{id, nombre, valor, valor_numero, unidad, tomado_en, creado_en, version, capturado_por{id,nombre}, corregido_en, anulado_en, anulado_motivo}`. |
| `sugerencias_laboratorio(p_prefijo?) → [{nombre, unidad, usos}]` | Para autocompletar sin catálogo: lo usado en el servicio en 365 días, hasta 30, con la unidad más usada de cada nombre. Se pide una vez y se filtra en el cliente con `filtrarSugerencias`. |
| `censo_labs_personalizados(estancia) → {total, de_la_guardia, ultimos[≤3]}` | Va en cada fila del censo. |

**El valor es texto.** Así se conservan resultados como "negativo", "1:160", "< 0.01" o "positivo débil" sin inventar códigos. Cuando el texto es un número simple ("1450", "-2.5"), la base deriva `valor_numero` como columna generada, para ordenar o graficar después. Nadie lo declara, así que no puede contradecir al texto.

**No entran al semáforo**; `semaforo_prequirurgico` no cambia y la prueba 077 lo comprueba.

### Adjuntos (`public.adjuntos` + módulo de archivos)

- **`tipo_archivo` tiene dos valores nuevos:**
  - `estudio`: imagen JPEG, PNG o WebP, con tope de **3 MB**.
  - `documento`: PDF, con tope de **10 MB**.

  Los dos van al bucket privado `evidencia` y los leen jefe y personal del servicio.
- **Tope por tipo:** está en `app.limite_bytes_tipo_archivo`, más el CHECK `archivos_limite_tipo`. `insertar_archivo` ya lo usa.
- **Sin otra vía de reserva:** `cargadores` de los dos tipos queda vacío, así que `fn_reservar_archivo` los rechaza (42501). Solo entran por su propia reserva, que guarda los datos y aplica la cuota.

| Función | Qué hace |
|---|---|
| `fn_reservar_adjunto(p_estancia, p_tipo, p_mime, p_bytes, p_modalidad?, p_descripcion?, p_titulo?, p_fecha?, p_paginas?) → {adjunto_id, archivo_id, bucket, ruta, mime, bytes, cuota{archivos, bytes, max_archivos, max_bytes}}` | <ul><li>Estudio: `p_modalidad` es obligatoria (`rx`, `tac`, `rm` u `otro`); región o descripción opcional, de hasta 80 caracteres.</li><li>Documento: `p_titulo` obligatorio, de hasta 80 caracteres; `p_paginas` de 1 a 50.</li><li>`p_fecha` es la del estudio o documento; por omisión, hoy, y no puede ser futura.</li><li>Aplica la cuota por estancia; si se llena responde 22023 con hint `cuota_adjuntos`, que en TS es el código `cuota_adjuntos`.</li><li>Bloquea la estancia antes de contar.</li></ul> |
| `fn_confirmar_archivo` (0018, sin cambios) | El servidor calcula el SHA-256 y la base comprueba tamaño y tipo en Storage. |
| `fn_abrir_archivo` (0018) | Da lo necesario para la URL firmada (60 s) y registra la apertura en `auditoria.lecturas` (`ver` o `exportar`). |
| `fn_anular_archivo` (0018) | Solo el jefe, con motivo. El personal deja de verlo, deja de contar y libera cuota. |
| `fn_editar_adjunto(p_adjunto, p_modalidad?, p_descripcion?, p_titulo?, p_fecha?, p_version_leida?)` | Cambia los datos, no el contenido. Se mandan todos. Un adjunto anulado no se edita. |
| `fn_registrar_compartido(p_archivo) → {archivo_id, registrado_en}` | **Solo registra** que el adjunto salió de la plataforma (menú del teléfono). Queda en `auditoria.lecturas` con la acción nueva `compartir`: quién (sesión, persona declarada y ámbito), cuándo y cuál. Exige un adjunto confirmado, sin anular y legible por la sesión. |
| `adjuntos_de_estancia(p_estancia) → jsonb[]` | Ficha: los confirmados, de fecha más reciente a más antigua. Cada elemento: `{id, archivo_id, estancia_id, tipo, modalidad, descripcion, titulo, fecha, paginas, mime, bytes, subido_en, creado_en, version, creado_por, anulado_en, anulado_motivo}`. Los anulados solo los ve el jefe, por RLS. |
| `adjuntos_de_paciente(p_paciente)` | Historial: todos sus internamientos en el servicio, más `ingreso_en`. |
| `censo_adjuntos_conteo(estancia) → {estudios, documentos}` | Va en cada fila del censo; solo cuenta los vivos. |

- **Cuota** en `banderas.censo`:
  - `adjuntos_max_por_estancia` (30 de fábrica);
  - `adjuntos_mb_por_estancia` (60 de fábrica).

  Cuentan los confirmados y las reservas de las últimas 2 h, sin anular.
- **`paciente_id`** se guarda en cada adjunto para el historial futuro entre internamientos.

### Lecturas (0079)

- **`censo_fila`**: agrega `labs_personalizados` y `adjuntos`. La usan `censo_del_dia`, `hoy_en_el_piso` y `entrega_de_guardia`.
- **`entrega_de_guardia`**: suma al final la sección `laboratorios` ("Laboratorios de la guardia"). Incluye a los pacientes con laboratorios personalizados tomados o capturados en la guardia, cada uno con `laboratorios_guardia[]`.

### TypeScript

- **`src/lib/datos/censo/laboratorios.ts`**: `agregarLaboratorio`, `corregirLaboratorio`, `anularLaboratorioPersonalizado`, `leerLaboratoriosPersonalizados`, `leerSugerenciasLaboratorio`.
- **`src/lib/datos/censo/adjuntos.ts`**: `leerAdjuntos`, `leerAdjuntosDelPaciente`, `editarAdjunto`, `anularArchivo` (jefe).
- **`src/lib/servidor/adjuntos.ts`**, siempre con la sesión del usuario; la clave de servicio solo se usa dentro de `privilegiado/archivos.ts` para el hash:
  - `prepararSubidaAdjunto(cliente, estanciaId, entrada)`: reserva y firma la subida;
  - `confirmarSubidaAdjunto`;
  - `urlDeAdjunto`;
  - `registrarAdjuntoCompartido`.
- **`src/lib/archivos/`**:
  - `BYTES_MAXIMOS_ESTUDIO` y `BYTES_MAXIMOS_DOCUMENTO`;
  - `OBJETIVO_ESTUDIO`: lado mayor de 2000 px, que baja hasta 1600, y calidad de 0.82 a 0.6, con meta de 500 KB;
  - `siguienteIntentoEstudio` (pura, probada);
  - `comprimirEstudio()` para el navegador, que reintenta bajando calidad y luego tamaño, y falla si no cabe en 3 MB.
- **`src/lib/dominio/censo/laboratorios.ts`**: espejo con los mismos casos que la 077: `textoCorto`, `valorNumerico`, `esLaboratorioFijo`, `problemaLaboratorio`, `textoLaboratorio`, `filtrarSugerencias`, `textoAdjunto`, `ETIQUETA_MODALIDAD`, y los tipos `LabPersonalizado`, `Adjunto`, etc.
- **`FilaCenso`** agrega `labs_personalizados?` y `adjuntos?`. **`SeccionEntrega`** agrega `"laboratorios"`.
- **`ConfigCenso`** agrega las dos claves de la cuota.
- **`src/tipos/bd.ts`** regenerado: con 0001–0075 se reproduce exacto el de `foundation`.

## Pruebas

- **`supabase/tests/077_censo_ronda3.sql`**:
  - laboratorios: alta, idempotencia, valores no numéricos, rechazos, semáforo sin cambio, corrección con versión, anulación con motivo y sin escritura directa ni delete;
  - lecturas de laboratorios: ficha, censo, entrega y sugerencias;
  - adjuntos: reserva con topes, formatos, datos y cuota; el camino de la reserva genérica está cerrado;
  - flujo del archivo: subida, confirmación solo del servidor, apertura y compartido registrados en `lecturas`, edición, anulación del jefe (personal y jefe ajeno rechazados), cuota liberada;
  - RLS: otro servicio, quirófano y anónimo;
  - auditoría y cadena.
- **Ajustes:**
  - `044`: orden fijo de las secciones de la entrega, con `laboratorios` al final;
  - `020`: la semilla nueva;
  - `999`: lista blanca.
- **Vitest**: espejos de laboratorios y adjuntos, objetivo de compresión, envoltorios de datos y de servidor.

## Semilla

- **Laboratorios** (claves fijas; sigue idempotente):
  - NT-proBNP 1450 pg/mL (paciente 8, de la guardia);
  - Anticuerpos antinucleares 1:160 (paciente 3);
  - Troponina I < 0.01 ng/mL (paciente 1).
- **Adjuntos con metadatos ficticios y sin archivo real:**
  - TAC "Cráneo simple" (paciente 9);
  - Rx "Cadera derecha AP" (paciente 20);
  - documento de 2 páginas "Valoración de Medicina Interna (manuscrita)" (paciente 8).

  La fila de `archivos` queda confirmada con el SHA-256 de un texto fijo y no hay objeto en Storage. En un Supabase local, abrirlos no firma nada. No hay ninguna imagen.

## Verificación

- `npm run lint`, `npm run tipos`, `npm run pruebas` (37 archivos, 418 pruebas) y `BASE_REF=foundation npm run verificar`: ok.
- `BD_LOCAL=f1_censo npm run bd:todo` dos veces: 30/30 cada vez.
- Semilla dos veces y `probar` sobre la base sembrada: 30/30.
- **Simulación de staging:**
  1. Base con 0001–0075 y la semilla de `foundation`.
  2. 0076–0079, cada una en su transacción (`psql -1`): ok.
  3. La semilla nueva dos veces: ok.
  4. Cadenas rotas: 0.
  5. `probar` sobre esa base: 30/30.
- `npm run build`: ok (corrido sin otro proceso pesado en curso).

## Supuestos (conservadores) y "Requiere decisión"

1. **Quién corrige o anula un laboratorio personalizado:** cualquiera con captura en el servicio, como los laboratorios fijos (`fn_anular_laboratorio`). La bitácora guarda quién y qué había antes. Si se quiere "solo quien lo capturó o el jefe", es un cambio de una línea.
2. **Los nombres de los fijos se rechazan solo por coincidencia exacta.** "Glucosa capilar" sí entra como personalizado; "glucosa" no, porque iría por el semáforo.
3. **Adjuntos y laboratorios solo en una estancia activa**, como el resto del censo. Después del egreso se siguen leyendo, incluido el historial del paciente, pero no se agregan.
4. **Quirófano lee los laboratorios personalizados** (como los fijos) pero **no los adjuntos**. Si quirófano debe ver la Rx el día de la cirugía, se agrega a `lectores_de_tipo_archivo`.
5. **Cuota de fábrica:** 30 adjuntos y 60 MB por internamiento. Un anulado no cuenta. Una reserva cuenta 2 h aunque no se suba.
6. **Topes y objetivo de compresión:**
   - Estudio: 3 MB en la base. En el cliente, el objetivo es ≤ 500 KB a 2000 px, bajando hasta 1600 px y calidad 0.6. Una Rx fotografiada de la pantalla queda legible a esa escala; conviene confirmarlo con una foto real en el teléfono.
   - Documento: 10 MB. El **PDF se arma en el cliente** a partir de las fotos comprimidas; aquí no se construyó, y `@react-pdf/renderer` ya es dependencia. `paginas` lo declara el cliente y solo sirve para mostrar.
7. **"Compartido"** queda en `auditoria.lecturas` con la acción nueva `compartir`. No guarda el medio (WhatsApp, Telegram…), porque el teléfono no lo informa de forma fiable. La pantalla debe registrar **antes** de abrir el menú. Si el dueño no aprueba compartir, la función puede quedarse sin uso.
8. **Anular un adjunto** usa la anulación del módulo de archivos: solo el jefe, con motivo, definitiva. No hay restitución.
9. **Editar un adjunto o corregir un laboratorio** es un reemplazo completo: un campo opcional que no se manda queda vacío.
10. **"De la guardia"** para un laboratorio significa que lo tomaron o lo capturaron dentro de la guardia (`greatest(tomado_en, creado_en)`).
11. **`app.configurar_almacenamiento()` no se volvió a llamar.** Los formatos del bucket `evidencia` ya incluían JPEG, PNG, WebP y PDF, y sus límites no cambian.

## Sin probar contra Supabase real

- La subida real a Storage y la URL firmada de estos dos tipos (la ruta y las políticas son las mismas de 0018, ya probadas en e2e).
- `comprimirEstudio()` en un teléfono (la parte pura está probada).
- `ALTER TYPE … ADD VALUE` en `auditoria.accion_lectura` en staging (el mismo patrón que 0044 y 0072).
