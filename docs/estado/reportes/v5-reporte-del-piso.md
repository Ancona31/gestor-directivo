# v5 · Reporte del piso

Rama `v5-reporte-del-piso` (desde `origin/foundation`), migración **0596**. Origen:
`docs/especificacion/origen/reporte-del-piso.md`; maqueta aprobada (opción C, «el tablero»):
`docs/especificacion/origen/maquetas/reporte-del-piso.html`.

## Qué se construyó

- **Botón «Imprimir reporte del piso»** al pie del bloque «Piso» del tablero del servicio
  (`src/app/(personal)/jefatura/_componentes/ImprimirReporteDelPiso.tsx`). Un toque abre la vista
  previa del PDF y un solo «Imprimir», con la impresión de siempre (`src/componentes/impresion/`:
  diálogo de impresión en Mac y PC, hoja de compartir en teléfono e iPad, «Abrir» / «Descargar» si
  algo falla).
- **PDF** en `GET /api/reporte-del-piso/impreso` (`src/lib/servidor/reporte-del-piso-impreso.ts`,
  plantilla `src/lib/pdf/plantillas/reporte-del-piso.tsx`): carta vertical, UNA hoja. Membrete con
  los dos logotipos de la unidad (los del censo impreso, 0390), banda verde «REPORTE DEL PISO» con
  la fecha y la hora de corte en la zona de la unidad, cuatro cifras (Pacientes a cargo · Carga real
  · Sobreocupación · Graves con sus camas), barra de ocupación en verdes con la marca roja de
  capacidad, y los recuadros Ocupación, Movimiento, Quirúrgico y Estancia prolongada con renglones
  cebra «concepto · conteo · camas». Pie: «Información directiva», fecha y hora de generación, «sin
  nombres de pacientes» y la línea de firma del jefe (o «Encargado de la jefatura» si es suplente).
- **Una sola hoja siempre**: las camas se parten por cama con sangría (medidas con cifras tabulares,
  como se imprimen); si no cabe, la letra se compacta en pasos hasta 70 %; si aun así no cabe, cada
  lista se abrevia «… y N más» (topes 80, 60, 45, 34…). La estimación del alto se cotejó contra el
  PDF real (cajas de texto de `pdftotext -bbox`): ±2 pt, con 8 pt de holgura. Probado con 3, 30, 52,
  120 (en 30 camas) y 400 pacientes (en 120 camas).
- **Cálculos** en `src/lib/dominio/reporte-del-piso.ts` (puros). Las cifras que ya están en el
  tablero salen de `armarTablero` con las mismas lecturas (`app.hoy_en_el_piso`,
  `app.censo_del_dia`, hilos de valoraciones): papel y pantalla dan exactamente lo mismo (prueba
  con 3, 52 y 120 pacientes y e2e contra la pantalla).
- **0596** `app.reporte_del_piso()`: la puerta (solo `app.es_jefe()`: el jefe o su suplente
  vigente; a cualquier otro, 42501 → 403) y lo que las lecturas del tablero no traen: los egresos
  del día de guardia de ayer y de hoy (altas, voluntarias, defunciones, traslados, cambios de
  servicio) con el día de guardia del servicio (`app.dia_de_guardia_de` / `app.inicio_de_guardia`,
  07:00 a 07:00 en la zona de su unidad) y la firma. `app.reporte_del_piso_en(instante)` no se
  concede a nadie (solo pruebas). Servicio desde la sesión en la primera línea; sin tabla nueva.
- Cada impresión queda en la bitácora de lecturas (`registrar_lectura`, objeto
  `reporte_del_piso_impreso`, acción `exportar`), como el censo impreso.
- `valoracionesDetenidasConMotivo` (en `censo/valoraciones-jefe.ts`): la misma regla de
  `valoracionesDetenidas` del tablero, con el motivo de cada una para el papel.

## Decisiones

- **De dónde sale cada renglón** (sin definiciones nuevas):
  - Pacientes a cargo, carga real, sobreocupación, camas propias, esperan cama (y la más larga),
    graves, listos para programar, valoraciones detenidas: `armarTablero` (lo del tablero).
  - En camas de otros servicios: camas ajenas del censo. Manejo conjunto: `manejo_conjunto` del
    censo (0556).
  - Ingresos de ayer y de hoy: «Hoy en el piso» (`guardia_anterior.ingresos`, `ingresos`).
  - Altas y defunciones de ayer: 0596 (egresos del día de guardia anterior).
  - Altas proyectadas para hoy: «Por egresar» de Hoy en el piso (listo para alta).
  - De alta que siguen ocupando cama: «Altas detenidas» de Hoy en el piso, con su causa.
  - En protocolo: el estado visible «en protocolo». VPO y VPA pendientes: pendientes abiertos de
    ese tipo. Material: pendiente abierto de material de osteosíntesis o programación detenida por
    material (0510). Programados: con fecha quirúrgica (`tieneFechaQuirurgica`).
  - Estancia prolongada: los cortes del servicio (`estancia_prolongada_dias`, 7 de fábrica: 8 a 14
    y más de 14).
- **Altas voluntarias** cuentan como altas (se desglosan en el dato, no en la hoja). Los
  traslados y los pases a otro servicio de ayer salen en un renglón aparte solo si los hubo.
- **Balance de camas de hoy** = (altas proyectadas + de alta en cama) − los que esperan cama; en
  rojo si es negativo.
- **Rojo** solo en lo que pide atención: carga y sobreocupación por encima de la capacidad, graves,
  valoraciones detenidas, más de 14 días, balance negativo.
- **No se registra en `formatos_emitidos`** (0391): ahí solo van los formatos de un paciente
  (solicitudes); el censo impreso y Pendientes de hoy tampoco van. Queda en la bitácora de lecturas.
- El reporte **no se guarda**: se genera al momento (sin `"use cache"`, sin tabla).

## Preguntas abiertas (para Ángel)

1. **«Esperan traslado»** no existe como estado. Se usó el dato real más cercano: el envío a
   tercer nivel capturado o un pendiente abierto de envío a tercer nivel o a otra unidad. ¿Es eso, o
   también debe contar el alta con traslado en ambulancia?
2. **Estancia promedio**: es la de los internados hoy. ¿La quiere así, o la de los egresos de un
   periodo (como el indicador)?
3. **Altas voluntarias**: hoy cuentan dentro de «Altas de ayer». ¿Las quiere aparte?
4. ¿Se debe **guardar** cada reporte entregado (histórico para las juntas) o basta con imprimirlo?
5. La hoja dice «días de guardia de 07:00 a 07:00»: ¿el director espera el día natural?

## Pruebas

- `supabase/tests/596_reporte_del_piso.sql`: dos unidades en zonas distintas; privilegios; el
  residente, el residente vecino, el médico de base sin suplencia y la sesión vacía reciben 42501;
  el jefe sí; los cortes 06:59 / 07:01 / 23:55 / 06:58 / 07:02; registros inválidos fuera; la
  unidad vecina solo cuenta lo suyo y con su zona; el suplente vigente firma como suplente.
- `src/lib/dominio/reporte-del-piso.test.ts`: igualdad con el tablero, cuentas, balance, sin
  nombres, firma, reglas.
- `src/lib/pdf/plantillas/reporte-del-piso.test.tsx`: una hoja carta (612×792) con 3, 52 y 120
  pacientes; letra completa con el piso lleno; compacta con 120; abrevia con 400; sin logos; camas
  que no se parten.
- `e2e/reporte-del-piso.spec.ts` (modo CI): el jefe imprime desde el tablero, la vista previa y el
  papel llevan una hoja, el PDF dice lo mismo que la pantalla (150 %, 2/2, 1 grave en la 202) y no
  trae nombres; el residente no ve el botón y la URL le da 403.

## Muestras

`docs/capturas/v5-reporte-del-piso/`: `reporte-del-piso-3.pdf`, `-52.pdf`, `-120.pdf` (piso
ficticio de la prueba), `reporte-del-piso-e2e.pdf`, `tablero.jpg` y `vista-previa.jpg`.
