# h2 · Formatos imprimibles e identidad de la unidad

Rama `h2-formatos-imprimibles` desde `origin/foundation` (`98d824e`). Fuentes:
`docs/propuestas/formatos-imprimibles.md` (análisis), `docs/maquetas/formatos-imprimibles.html`
(maqueta aprobada), ronda del 2 dic (puntos 5–7 y 25, «se construyen los siete»), entrevista del 2 dic
(puntos 22–27) y `docs/propuestas/censo-impreso-diseno.md` («Identidad de la unidad»). Solo datos
ficticios; ningún logo institucional; nada se envía a ningún sistema: **hojas en papel que se
entregan en mano**.

| Commit | Qué |
|---|---|
| `b8e4a14` | Etapa 1 · Identidad de la unidad (0390), logos en Storage, Configuración y censo |
| `275273d` | Etapas 2 a 4 · Solicitudes registradas (0391), «Imprimir» tras «Hecho», «Formatos» de la ficha, catálogos y las siete hojas |
| (último) | E2E, capturas, PDF revisados, ajustes de celdas largas y este reporte |

**Etapas completas: 1, 2, 3 y 4.** Las plantillas de las etapas 3 y 4 entraron en el mismo commit
que la infraestructura (etapa 2): la vista previa de la etapa 2 es el PDF real y necesita el motor de
las hojas; separarlas habría dejado un commit intermedio sin vista previa.

## Etapa 1 · Identidad de la unidad

- **0390.** `configuracion_servicio.membrete` (ya existía, versionado por `versionar` y auditado; sin
  escritura directa desde 0250) guarda: renglones de la institución (hasta 3), unidad como se imprime
  (vacío = `unidades.nombre`), delegación, ciudad y la ruta de cada logo (principal y secundario). El
  servicio es `servicios.nombre` (se reutiliza; se cambia en Configuración › Servicio). Escriben solo
  `fn_configurar_identidad`, `fn_registrar_logo`, `fn_quitar_logo` (solo el jefe, servicio de
  `app.exigir_captura()`); lee `fn_identidad` (jefe, personal, quirófano). Lo viejo de la semilla
  (`institucion`, `leyenda`) se lee con tolerancia.
- **Bucket privado `identidad`** (PNG, 2 MB): carpeta = id del servicio. Políticas
  `gestor_identidad_leer`/`gestor_identidad_subir` filtran por `app.servicio_id()`; subir exige jefe y
  la forma exacta de la ruta. Sin update ni delete (cambiar logo = subir otro; el viejo se queda); sin
  URLs públicas. **Sin clave de servicio:** el servidor sube y descarga con la sesión de quien llama;
  la carpeta sale de la cuenta del jefe (`jefeVigente`), nunca del cliente.
- **Validación del archivo** (`src/lib/dominio/identidad.ts`, `src/lib/servidor/identidad.ts`): tipo
  por los bytes (PNG, JPG o SVG; nada por el nombre), 1 MB, SVG sin scripts/manejadores/entidades/
  referencias externas; se convierte con `sharp` a PNG de lado mayor ≤ 1000 px (nunca se guarda ni
  sirve un SVG). La **escala de grises se genera al imprimir** (`enGrises`), no se guarda.
- **Pantalla** Configuración › «Identidad y formatos» (`/jefatura/identidad`, solo jefe): vista previa
  en vivo de la cabecera, logos (subir/cambiar/quitar), renglones, unidad, delegación, ciudad;
  Guardar con Deshacer. El logo se sirve a la pantalla por `/api/identidad/logo` con la sesión.
- **Censo impreso:** usa institución, delegación, unidad, servicio y logos en el hueco que dejó g1 (a
  color o en grises según el papel). Prueba: `censo-estilos.test.tsx` corre los tres estilos con la
  identidad más cargada (3 renglones, unidad larga, dos logos) y exige los **mismos pacientes por
  hoja** que sin identidad y que el impreso medido en `e647fcc`: pasa (la cabecera no crece).
- `sharp` pasó a dependencia explícita (ya venía en el lockfile como opcional de Next).

## Etapa 2 · Infraestructura de solicitudes

- **0391 · `public.formatos_emitidos`**: una fila por hoja emitida y una por cada reimpresión
  (`reimpresion_de` apunta al original y conserva su **folio**, consecutivo por servicio: índice único
  `(servicio_id, folio)` entre originales). `unidad_id`/`servicio_id` obligatorios, llaves compuestas
  a servicios, estancias, pendientes (se agregó `pendientes (id, servicio_id)` único) y personal.
  `contenido`: lo capturado, con llaves cerradas por formato y tamaño acotado (`contenido_formato_valido`).
  Inmutable (`impedir_cambios`), auditada, RLS activa y forzada por `app.servicio_id()`, solo
  `select` para `authenticated`, clave de idempotencia única con servicio.
- Funciones (servicio y persona de la sesión en la primera línea; ids solo dentro del servicio):
  `fn_emitir_formato` (valida que el pendiente sea del paciente y admita ese formato), 
  `fn_reimprimir_formato`, `fn_formatos_de_estancia`, `fn_datos_formato` (lo que se imprime solo),
  `fn_formatos_config`/`fn_configurar_formatos` (catálogos, solo el jefe).
- **Catálogos del servicio** en `banderas.formatos` (versionado): lista corta de laboratorio (de
  fábrica, las doce de la maqueta), lo que abre marcado «Laboratorios prequirúrgicos» (★) y el texto
  habitual de riesgos y beneficios del consentimiento. Editables en «Identidad y formatos», con
  «Restablecer de fábrica»; ahí mismo, **plantillas en blanco** de los siete.
- **Flujo:** al tocar un pendiente de pedir estudios, la barra «Sigue» (y el aviso fuera de la ficha)
  ofrece **«Imprimir»** como último paso opcional: el pendiente ya quedó cerrado, nunca bloquea. Abre
  la hoja de captura con lo que el pendiente implica premarcado y la **vista previa del PDF real** al
  lado (debajo en el teléfono), patrón del modal del censo; cada toque regenera la vista previa
  (cancela la anterior). «Imprimir» registra la hoja (folio, qué se pidió, quién, cuándo) y la entrega
  (diálogo de impresión, hoja de compartir o descarga, como el censo). **Caso común: tres toques**
  («Hecho» → «Imprimir» → «Imprimir»).
- **Ficha › Más › «Formatos»**: emitir cualquiera de los siete sin pendiente y la lista «Ya emitidas»
  con «Reimprimir» (mismo folio, leyenda «Reimpresión»).
- API `POST /api/formatos` (modos `vista`, `emitir`, `reimprimir_vista`, `reimprimir`, `blanco`):
  normaliza todo contra listas cerradas; servicio, unidad y persona de la sesión; sin caché; cada PDF
  con datos queda en la bitácora de lecturas (`formato_impreso`, `exportar`).

### Qué pendiente dispara cada formato

| Pendiente | Formato que se ofrece al «Hecho» |
|---|---|
| `labs_prequirurgicos`, `actualizar_labs`, `tomar_tsh`, `hb_posquirurgica`, `lab_especial` | Laboratorio |
| `rx_lesion`, `rx_torax`, `rx_control` | Rayos X |
| `vpo`, `vpa`, `ecg`, `a_cargo_otro_servicio` | 4-30-200 |
| `envio_tercer_nivel` | 4-30-8 |
| `donadores`, `transfundir` | Hemoderivados |
| `otro` | ninguno solo (no se sabe si es dentro o fuera): se emite 4-30-200 o 4-30-8 desde «Formatos» y queda ligable |
| `programar_cirugia` | se cierra sola al programarse: hoja quirúrgica, consentimiento, vale y hemoderivados van por «Formatos» |

La base admite la misma tabla (`app.formatos_de_pendiente`); una prueba de Vitest compara las dos.

## Etapas 3 y 4 · Las siete hojas

Motor en `src/lib/pdf/plantillas/formatos/` (`@react-pdf`, Inter incrustada, carta vertical, tinta
negra, sin fondos grises), misma cabecera (logo en grises + identidad + título y clave) y pie (marca
`marcaDePie()`, «Impreso fecha hora · quién · folio · DATOS DE PRUEBA», «Hoja en papel · se entrega en
mano» o el número de tanto). Firmas con nombre, matrícula y cargo ya impresos; **jefe o suplente de
hoy** (de `suplencias_jefatura`) ya impreso, solo firma. Casillas de 10.5 pt con X, renglones grises
cada 16.5 pt. Las piezas van por props (en el servidor no hay `createContext`).

| Formato | Se llena solo (de dónde) | Se captura | A pluma |
|---|---|---|---|
| **Laboratorio** | paciente (`pacientes`), edad, sexo, cama, diagnóstico+CIE-10+lado (`estancias`), servicio, fecha, externo sí/no (cama), tratante con matrícula | estudios (lista del servicio, premarcado por pendiente), «Otros», prioridad | fecha de siguiente consulta, firma |
| **Rayos X** | ídem + CURP, unidad de adscripción, IDX | 12 regiones del original (premarcado Huesos / Tórax PA / Columna), proyecciones, datos clínicos (borrador «Rx AP y lateral de [región] [lado]» desde `cat_diagnosticos.region_anatomica`) | firma |
| **4-30-200** (2 tantos, «Recibió») | paciente, diagnóstico, «Enviado por», fecha, quien solicita | «Para ser atendido por» (frecuentes u otro; VPO→Medicina Interna, VPA→Anestesiología), motivo (borrador con cirugía, antecedentes y labs) | firmas, acuse «Recibió» |
| **4-30-8** | paciente, fecha, unidad que envía y su delegación (Configuración), destino si ya se capturó (`envio_tercer_nivel_destino`), diagnóstico, tratante y jefe | prioridad, especialidad, unidad y delegación destino, **resumen clínico precargado y corregible**, motivo 1–8 | fecha de cita, método anticonceptivo/especifique, tres firmas |
| **Hoja quirúrgica** | **solo la banda de solicitud**: paciente, teléfono, fecha, fecha solicitada (`cirugia_preparacion`), prioridad, tipo (`cirugias.origen`), diagnóstico, operación planeada, tiempo estimado (`cat_procedimientos`), grupo y Rh, cirujano (tratante) y jefe | anestesia proyectada, sangre en quirófano y en reserva (botones 0/300/600/900) | dirección, programación del quirófano y todo el registro en sala |
| **Consentimiento** | paciente, lugar (ciudad de Configuración) y fecha, diagnóstico, procedimiento, tipo, tratante | riesgos y beneficios (texto del servicio, ajustable) | firmas del paciente/responsable y dos testigos |
| **Vale de material** | fecha, hora, paciente, diagnóstico, fecha de cirugía, médico que solicita | renglones libres: clave, descripción, cantidad (sin catálogo todavía) | n.º de vale, firmas de almacén y CEyE |
| **Hemoderivados** (3 tantos) | paciente, edad, sexo, cama, diagnóstico, grupo y Rh (o «Se desconoce»), Hb (labs vigentes o `hb_ultima`), externo/hospitalizado, quien solicita, fecha y hora | producto, prioridad, paquetes, ml inmediatos y en reserva, transfusiones previas, reacciones, fecha y hora de la operación | Ht, fecha de la última reacción, embarazos previos, productos con enf. hemolítica, firma, «Recibió» |

- **Rayos X y laboratorio** comparten hoja **solo si se piden los dos** (dos mitades con corte); si se
  pide uno, esa solicitud ocupa la hoja completa (cabecera grande, más renglones).
- **Consentimiento:** ortografía y puntuación corregidas («médico», «informó», «fístula»,
  «reacción», «posquirúrgico», «infarto», «sangrado» una vez, punto final) y la cita actualizada a la
  **NOM-004-SSA3-2012, numeral 10.1**; el sentido se conserva íntegro (no se reescribió ninguna
  frase).
- **Una hoja**: `formatos.test.tsx` cuenta páginas de los siete llenos, en blanco y con **todos los
  campos al máximo** (nombres, camas y textos larguísimos): 1 hoja carta (612 × 792) cada uno; también
  laboratorio solo, rayos solo y los dos. Para garantizarlo, cada texto libre tiene un largo máximo
  que cabe en su lugar (`LIMITE`: resumen 1400, motivo 700, datos clínicos 300, riesgos 800…), el
  mismo en la pantalla de captura.

## Diferencias con la maqueta

- Sin logo, el hueco queda **vacío** (la maqueta dibuja un recuadro punteado «Logo de la unidad», que
  en papel real confundiría). La vista previa de Configuración sí lo marca «Sin logo».
- Inter de la app no trae 700: lo que la maqueta pone en negrita va en 600.
- Pie con «DATOS DE PRUEBA» (como el censo, mientras solo haya datos ficticios) y «Vista previa · sin
  folio» / «Reimpresión» cuando aplica.
- Laboratorio solo o rayos solo: hoja completa (la maqueta solo dibuja las dos mitades).
- En hemoderivados, «Otros» puede bajar a un segundo renglón en su celda.
- Medidas en puntos con la rejilla de 12 columnas; diferencias de milímetros con el HTML.

## Verificación (resultados reales, en esta máquina)

- `npm run lint` ✓ · `npm run tipos` ✓ · `npm run pruebas` ✓ · `npm run build` ✓ ·
  `npm run formato:verificar` ✓ · `BASE_REF=origin/develop npm run verificar` ✓ (migraciones,
  frontera, secretos, aislamiento).
- `BD_LOCAL=h2_formatos npm run bd:todo` ✓ (Postgres 16 propio en el puerto 55439; incluye
  `390_identidad_de_la_unidad.sql`, `391_formatos_emitidos.sql` con dos unidades y `999` con las
  guardas de Storage ampliadas al bucket `identidad`). `bd:demo:probar` ✓.
- Supabase local con Storage propio (`--workdir` en el scratchpad, proyecto `h2-formatos`, API 55521,
  base 55522); `src/tipos/bd.ts` regenerado de ahí.
- E2E completa en Chromium (`--trace off`): **297 pasaron, 124 saltadas** (capturas y las que piden
  otro motor), 0 fallas, 15.6 min. Vitest: 97 archivos, 1005 pruebas. `e2e/formatos-imprimibles.spec.ts`:
  completar «Hb posquirúrgica» → «Imprimir» → vista previa (lo premarcado, un toque más) → el PDF
  sale con folio 000001, solo la mitad de laboratorio, y la fila guarda formato, pendiente, estudios y
  hora; emitir un 4-30-200 desde «Formatos» y reimprimirlo (mismo folio, «Reimpresión», fila nueva
  ligada); el jefe sube el logo (y un archivo falso se rechaza) y sale en el formato en blanco, en la
  vista previa del residente y en el censo; el residente no sube logo (403), no entra a la pantalla y
  la base le niega `fn_configurar_identidad`; otra unidad recibe 404 y sin sesión 401.

## Capturas y PDF

`docs/capturas/h2-formatos-imprimibles/` (Chromium completo con visor de PDF, modo claro):
`escritorio-1280-captura-y-vista-previa.png`, `telefono-390-captura-y-vista-previa.png`,
`telefono-390-vista-previa.png`, `escritorio-1280-identidad.png`, `telefono-390-identidad.png`.
`pdf/`: primera hoja **en escala de grises** de los siete formatos llenos, en blanco y con datos al
máximo, laboratorio solo, rayos solo, los dos y el paquete prequirúrgico (datos ficticios de la
maqueta; los genera `FORMATOS_PDF_DIR=… npx vitest run src/lib/pdf/plantillas/formatos`). Revisados
uno por uno: una hoja, sin cortes ni encimados, legibles en gris.

## Preguntas para Ángel

1. **Cita del consentimiento:** quedó «NOM-004-SSA3-2012, Del expediente clínico, numeral 10.1». ¿Tu
   texto institucional cita otros numerales?
2. **Paquete prequirúrgico:** hoy la hoja quirúrgica, el consentimiento, el vale y hemoderivados se
   imprimen uno por uno desde «Formatos». ¿Los quieres en un solo PDF al programar la cirugía (cuando
   exista el módulo de Quirófano)?
3. **«Otro» pendiente:** no ofrece hoja al «Hecho» (puede ser dentro o fuera de la unidad). ¿Que pregunte
   «¿4-30-200 o 4-30-8?» en ese momento?
4. **Reimpresión:** repite lo capturado y el folio, pero los datos del paciente (cama, diagnóstico) son
   los de hoy. ¿Debe repetir los de la primera vez?
5. **Laboratorio o rayos solos:** ¿en hoja completa (como quedó) o media hoja con la otra mitad en
   blanco para ahorrar papel?
