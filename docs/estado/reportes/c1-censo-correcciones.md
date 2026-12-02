# c1 · Censo: ronda de correcciones del 2 de diciembre

Rama `c1-censo-correcciones` desde `foundation` (`2d68183`). Fuente: `docs/decisiones/2026-12-02-ronda-de-correcciones-piso.md`, puntos 8, 9, 10, 11, 12, 13, 14, 16, 17, 18 y 19. Datos de prueba ficticios en todo.

| Commit | Qué |
|---|---|
| `f92f41a` | Presentación: fuera bajo el nombre, diagnóstico y pendientes completos, médico por apellido, estados en chips, «Tarea» apagada |
| `0815e14` | Pestañas «Oficial» / «Mi vista» (0290), filtros por columna con aviso, colapsar columnas |
| `ab2b7e9` | Imprimir = lo que está en pantalla (pestaña, columnas, orden y filtros) con la leyenda en el encabezado |

## Por punto

- **8. «Fuera · …» bajo el nombre.** La celda Nombre es de dos líneas: nombre con sus íconos arriba y la marca «Fuera · estudio en … · desde …» abajo, completa (parte renglón, sin «…»: `MarcaFuera` recibe `envolver`). La columna baja de 248 a 196 px.
- **9. Diagnóstico completo.** `TablaDatos` acepta columnas que «envuelven» (`envolver`): el contenido toma el ancho fijo de la columna y parte renglón; la columna no crece. En el teléfono el diagnóstico tampoco se recorta.
- **10. Médico por apellido.** `src/lib/dominio/censo/medicos.ts`: «Dra. Ana Cámara Ruiz» → «Dra. Cámara»; si dos médicos comparten el paterno, a los dos se les agrega el materno. Partículas («de la», «del») van con su apellido. El nombre completo queda en el título de la celda. El impreso usa el mismo mapa (y, como ya hacía, sin «Dr./Dra.»: «Cámara»).
- **11. Estados en chips** con los colores e íconos de la maqueta (`ChipEstado.tsx`; tokens nuevos `--color-sistema-cian` y `--color-sistema-cafe`, claro y oscuro). El semáforo prequirúrgico sigue delante.
- **12. Pendientes.** Todos, completos, en el mismo bloque: chips discretos en línea que llenan cada renglón (los cortos no se parten; los largos sí). Columna de 210 → 380 px de fábrica. Se quitó la burbuja con el número y el recorte a dos.
- **13. Colapsar.** Doble clic (ratón) o doble toque (dos toques en < 380 ms sobre el mismo encabezado) colapsa la columna a una franja de 30 px con su inicial; otro doble la expande. El primer clic ya había ordenado: el doble devuelve el orden anterior. También desde el menú de la columna («Colapsar columna») y con Enter sobre la colapsada (teclado).
- **14. Filas de doble línea** donde hace falta, consecuencia de 8, 9 y 12.
- **16. «Tarea» apagada de fábrica** y se prende o apaga desde «Columnas». En la oficial es una casilla aparte «Tarea · Solo la ves tú» (se guarda en la vista del jefe, `tareaOficial`); en «Mi vista» es una columna más (orden, ocultar, colapsar).
- **17. Filtros por columna** (solo en «Mi vista»): un embudo discreto en cada encabezado abre el menú: ordenar asc/desc (con nombres según la columna: «Más días primero»…), colapsar y filtrar. Cama, género, médico, estado, VPO·VPA: lista de valores con casillas y su cuenta («Todos» para volver); ingreso: rango de fechas; días, Hb, #: «Más de» y «Hasta»; nombre, NSS, agregado, diagnóstico, laboratorios, pendientes: «Contiene…». Se aplica al instante, sin botón. En el teléfono (sin encabezados) el botón «Filtros» junto a las pestañas lista las columnas y abre el mismo menú.
- **18. Imprimir = lo que está en pantalla.** «Imprimir» manda la pestaña abierta, sus filtros y (en «Mi vista») sus columnas y su orden por POST; el servidor lo normaliza y aplica con las MISMAS funciones puras que la pantalla (`aplicarPresentacion`, `src/lib/dominio/censo/vista.ts`). Con filtro, el encabezado del PDF lleva en negrita «Viendo N de M pacientes · filtros: …» (y «Mi vista (vista personal, no la oficial)» cuando aplica). La oficial sin filtros sigue igual (GET, mismo PDF de antes). Sin pantalla de configuración.
- **19. Dos pestañas.** «Oficial»: orden y columnas del jefe; solo él la cambia; para los demás es de solo lectura (sin arrastrar ni ocultar; el panel «Columnas» lo explica y ofrece «Ir a «Mi vista»»). «Mi vista»: cada persona (también el jefe) acomoda, oculta, colapsa, ordena y filtra; se guarda por persona y servicio en la base (teléfono y computadora); arranca como copia de la oficial (y la sigue mientras no se acomode); «Restablecer a la oficial» en «Columnas». La app recuerda la última pestaña por persona. Aviso fijo «Viendo 8 de 30 pacientes · Quitar filtros» arriba de la tabla (y pegado bajo la barra al desplazar en el teléfono) siempre que la lista no sea el piso completo, con cualquier filtro.

## Decisiones que tomé (sin preguntar; revisar con Ángel si alguna no le cuadra)

1. **En la oficial nadie guarda filtros.** Los filtros por columna (embudo) existen solo en «Mi vista». En la oficial siguen la búsqueda y los filtros rápidos de la barra (Pend., +7 días, Estado, Médico) como antes, sin guardarse; también disparan el aviso y, si se imprime, salen en el impreso con su leyenda (es «lo que está en pantalla»).
2. **Colapsar en la oficial** se permite pero solo en esa pantalla (no se guarda ni lo ve nadie más); en «Mi vista» se guarda. Ordenar por encabezado en la oficial sigue siendo efímero.
3. **«Mi vista» puede mostrar columnas que el jefe apagó en la oficial.** Arranca con las mismas ocultas; los datos son los mismos para todos, solo cambia qué se ve. La regla de 0218 («las apagadas no salen en la pantalla de nadie») queda para la oficial.
4. **Las columnas colapsadas sí salen en el impreso** (colapsar es ahorro de espacio en pantalla); las ocultas no.
5. **Computadora compartida del piso:** «Mi vista» funciona en esa pantalla pero no se guarda (no hay de quién) y la pestaña no se recuerda; lo dice junto a las pestañas.
6. **Nombre corto del médico:** se deduce del texto `nombre_completo` (no hay columnas de apellidos). La desambiguación se hace entre los médicos que aparecen en el censo (la pantalla y el impreso usan la misma lista), no con todo el personal del servicio.
7. **Filtro por valores** guarda la lista marcada: un valor que aparezca después (un médico nuevo) no entra solo, como en una hoja de cálculo. Desmarcar todo no deja el censo en cero: es el paso intermedio para «solo este».
8. **Teléfono:** la lista sigue agrupada por estado; si «Mi vista» está ordenada por otra columna, se muestra una sola lista en ese orden.
9. **Quien no es jefe ya no oculta columnas en la oficial** (antes podía ocultar en su pantalla, con «Ingreso» y «VPO·VPA» ocultas de fábrica). Ahora eso es «Mi vista», que arranca como la oficial.
10. **«Egresos»** (lista de egresos de hoy) no cambia el impreso del censo.

## Base de datos (0290)

`supabase/migrations/0290_vistas_de_censo.sql` (rango reservado 0290–0299):

- `public.vistas_de_censo`: `unidad_id` y `servicio_id` obligatorios, llave compuesta a `servicios (id, unidad_id)` y a `personal (id, servicio_id)`; `unique (servicio_id, personal_id)`; `vista jsonb` (null = copia de la oficial) acotada por `app.vista_censo_valida` (objeto, ≤ 16 KB, solo las llaves conocidas); `pestana` ('oficial' | 'mi_vista'). RLS activa y forzada; una sola política de lectura (su servicio, su persona, nunca en la computadora compartida); `authenticated` solo SELECT; sin insert/update/delete directos; auditada; disparador que impide cambiar persona o servicio.
- `app.fn_mi_vista_censo()`, `app.fn_guardar_vista_censo(jsonb)` (null = restablecer) y `app.fn_guardar_pestana_censo(text)`: `security definer`, servicio de la sesión en la primera línea, persona de la sesión (`app.persona_vista_censo`, sin grant); ningún id llega del cliente. Solo escriben en esta tabla. La forma fina (columnas, filtros) la normaliza la app al leer y al guardar.
- Lista blanca de funciones en `999_guardas_globales.sql`. `src/tipos/bd.ts` regenerado con la CLI 3.4.0 contra el stack local.
- Prueba `supabase/tests/290_vistas_de_censo.sql`: dos unidades; un residente guarda y lee; otro residente del MISMO servicio no ve ni toca la vista ajena; el jefe no ve las de su personal; la unidad vecina (jefe y residente) no ve ni toca nada; nada directo (insert/update/delete); llaves desconocidas, no-objeto, tamaño y pestaña inventada rechazados; la computadora del piso no guarda; la configuración del servicio queda intacta; sin sesión, nada.

Rendimiento: el censo sigue en una lectura (`app.censo_filas`); se suma una lectura pequeña en paralelo (`fn_mi_vista_censo`). Filtros y orden van en el cliente sobre las filas ya leídas.

## Verificación (árbol final, `ab2b7e9` + este reporte)

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 81 archivos, 846 pruebas, todas pasan |
| `npm run verificar` | migraciones en orden (0290 después de 0280; base origin/develop y origin/foundation), frontera, secretos y aislamiento en verde |
| `npm run formato:verificar` | en verde |
| `npm run build` | compila |
| `BD_LOCAL=c1_censo npm run bd:todo` (Postgres 16 desechable propio, puerto 58140) | **73 ✓, 0 ✗** (incluye 290 y 999) |
| e2e del censo (`--trace off`, 3 trabajadores, Supabase propio `gd-c1censo` en 58121/58122, app en 3582): censo-pantallas, -2, contraido, impreso, adjuntos, cambiar-estado, columnas-tipo-hospital, egresos-de-hoy, espera-cama, fuera-de-la-unidad, fuera-cama, muestra-censo y la nueva censo-vistas | **76 pasan, 0 fallan, 1 omitida** (la de movimiento reducido a 2000 px, por diseño) |

Nota: con el Postgres de la imagen de Supabase, `bd:todo` en una base que no se llama `postgres` falla `017_tareas_programadas.sql` (pg_cron disponible pero ligado a la base `postgres`); por eso corrí `bd:todo` en un Postgres 16 propio (`initdb` desechable), como `bd-reloj.sh`.

### Pruebas nuevas o cambiadas

- `src/lib/dominio/censo/medicos.test.ts`: apellidos, partículas, desambiguación.
- `src/lib/dominio/censo/vista.test.ts`: filtros por valores/número/texto, lista de valores, descripción en palabras, normalización de la vista (claves desconocidas, filtros mal formados, nombre/NSS no se ocultan), impreso de «Mi vista», presentación del impreso.
- `src/lib/datos/censo/impreso.test.ts`: PDF con «Mi vista» filtrada («Viendo 1 de 45 pacientes», sin la columna oculta) y oficial con búsqueda; sin filtros, sin leyenda.
- `e2e/censo-vistas.spec.ts`: oficial de solo lectura; «Mi vista» filtra con aviso, se guarda por persona (se comprueba en la base), vuelve abierta en «Mi vista», quitar filtros; la configuración del servicio no cambia; colapsar con doble clic (se recuerda al volver; otro doble expande); imprimir con filtro (el botón manda POST con la pestaña y el filtro; el PDF dice «Viendo 1 de 3 pacientes»; la oficial sin filtros va por GET sin leyenda); «Tarea» del jefe apagada y se prende en «Columnas».
- `e2e/columnas-tipo-hospital.spec.ts` y `e2e/censo-pantallas-2.spec.ts`: ajustadas a lo decidido (la oficial es de solo lectura para el residente; ocultar es en «Mi vista»; el jefe prende «Tarea» antes de usarla).
- `e2e/capturas-censo-vistas.spec.ts` (solo con `CAPTURAS_CENSO_VISTAS=1` y la demo sembrada).

## Capturas (modo claro, demo de datos ficticios)

`docs/capturas/c1-censo-correcciones/`:

- `escritorio-1280-oficial.png` y `escritorio-1280-oficial-derecha.png` (diagnóstico, médico, chips de estado y pendientes completos)
- `escritorio-1280-mi-vista-filtro.png` (filtro por médico, aviso, «Agregado» colapsada, «Fuera» bajo el nombre)
- `telefono-390-oficial.png`, `telefono-390-mi-vista-filtro.png` y `telefono-390-mi-vista-filtro-desplazado.png` (aviso pegado bajo la barra)
- `impreso-con-filtro-1.png` (primera hoja del PDF con «Viendo 11 de 42 pacientes · filtros: con pendientes; Médico: Dr. Baeza»)

Las revisé una por una: legibles; corregí lo que vi (la marca «Fuera» se salía de su celda; los pendientes partían renglón a mitad de palabra; la nota de «Mi vista» se cortaba a 1280).

## Pendientes y avisos

- No corrí `npm run tipos:bd:verificar` (usa el proyecto de Supabase por omisión del repo); `bd.ts` salió de `supabase gen types` 3.4.0 contra mi stack con 0001–0290 y solo agrega lo de 0290.
- La e2e completa (todas las suites) no la corrí; sí todas las del censo.
- Al limpiar un servidor de prueba huérfano usé un `pkill` demasiado amplio y pudo cerrar un `next-server` huérfano de otro escritor (PID 512) que corría en la máquina compartida. Si a alguien se le cayó su app de e2e alrededor de las 06:15 UTC, fue eso.
- Columnas `Hb`/`Laboratorios`: en el impreso comparten celda (como antes); ocultar una sola en «Mi vista» no quita la celda del PDF si la otra queda.
