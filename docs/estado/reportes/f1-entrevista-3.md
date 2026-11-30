# f1-entrevista-3: decisiones de la entrevista 3 en el censo

Rama `f1-entrevista-3`, que sale de `origin/foundation` (c1ea547). Lo que manda es `docs/decisiones/2026-11-30-entrevista-3.md`. Hay cuatro migraciones nuevas, **0092–0095**. Solo datos ficticios. No hay nada de PHEDS ni del IMSS, y la clave de servicio no se usa fuera de `privilegiado/`.

## Por punto

| # | Decisión | Estado antes | Qué cambió |
|---|---|---|---|
| 1 | "Anular ingreso" solo para quien ingresó y el jefe | La base ya lo exigía (`fn_anular_ingreso`). La ficha mostraba el botón a todos. | `censo_fila.ingreso.puede_anular` (0095) usa la función nueva `app.puede_anular_ingreso`. La lectura del censo deja `anulableHasta = null` si la fila dice `false`, así que el botón no aparece ni en la ficha ni en el aterrizaje. **Regla más estricta, en la base y en la pantalla:** si se sabe quién ingresó (`ingresado_por`), solo esa persona puede anular. Antes también bastaba "el mismo dispositivo", y en la computadora compartida del piso eso dejaba anular a cualquiera que la desbloqueara. `fn_anular_ingreso` se redefine con esa misma regla (0094). |
| 2 | Ambulancia "hay que pedirla" → alta demorada | **Ya estaba.** `fn_egresar_censo` no egresa y deja alta demorada con motivo «Sin ambulancia», más el pendiente «Solicitar ambulancia». Se egresa después con "Sí, ya está". Lo cubre el e2e de 4 toques. | Nada. |
| 3 | Prealta sin hora estimada | **Ya estaba.** El embudo no la pregunta y la base la fija en 24 h. | Nada. |
| 4 | Entrega: quien entrega elige a quien recibe; queda registrado | No se elegía a nadie ni quedaba registro. | Tabla `public.entregas_guardia` (0093): RLS activo y forzado, solo inserción, disparador `inmutable` y auditoría. Función `app.fn_registrar_entrega_guardia(recibe, clave, pacientes, secciones)`: idempotente, no acepta a uno mismo ni a alguien de otro servicio. El último paso de la entrega ahora es **"¿Quién recibe la guardia?"**. Ofrece la lista del personal activo sin quien entrega: residentes, luego médicos de base, luego el jefe. **Tocar a la persona cierra la entrega y la registra**, así que cuesta los mismos toques que el antiguo "Cerrar entrega". El resumen por secciones queda debajo. "Volver a la entrega" abre otro cierre con clave nueva. |
| 5 | Unidad de destino (tercer nivel / otra unidad): lista del jefe + "Otra" | No se guardaba. | La lista vive en `banderas.censo.unidades_destino` (vacía de fábrica) y se cambia con `app.fn_configurar_unidades_destino`, solo el jefe. Quita vacíos y repetidos, admite hasta 40 y queda en el historial de configuración. Columnas nuevas: `estancias.envio_tercer_nivel_destino` y `estancias.egreso_destino` (esta solo con traslado; deshacer el egreso la borra). `fn_envio_tercer_nivel` y `fn_egresar_censo` reciben `p_destino`. En pantalla: **Jefatura › Servicio › Unidades de destino** (agregar varias, una por renglón; quitar con Deshacer). En el envío a tercer nivel aparece primero "¿Qué unidad lo recibe?". En el egreso por traslado, "¿A qué unidad va?" antes de "¿Cómo se va?". En los dos: un toque en la lista, "Otra unidad" escrita o "Sin anotar", que no bloquea. Sin lista, se escribe directo. La ficha muestra la unidad en el envío en curso. |
| 6 | Alta voluntaria: foto del formato firmado opcional | No existía. | `FotoFormato.tsx` en el **resumen** del egreso por alta voluntaria. Si no se toma la foto, no suma ningún toque. Reusa los adjuntos: comprime la foto, arma un PDF de una página y la guarda como documento «Formato de alta voluntaria firmado» del internamiento, con URL firmada, cuota y auditoría. Se sube antes de egresar porque la base no acepta adjuntos de un egresado. Si falla, lo dice y se puede egresar igual. |
| 7 | Lateralidad: Derecho, Izquierdo, Bilateral, No aplica | Solo había tres valores. | `lado_diagnostico` agrega `no_aplica` (0092, en su propia migración). En el ingreso aparece "No aplica" en "¿De qué lado?". Con `sufijoLado()`, "No aplica" no se agrega al texto del diagnóstico (ficha, salidas, entrega, protocolo, resumen del ingreso). |
| 8 | Cirugía mayor Sí/No del médico en el posquirúrgico | Era solo regla (procedimiento o CIE-10). | Columnas `cirugias.mayor_medico` (con `mayor_marcada_por` y `mayor_marcada_en`) y función `app.fn_marcar_cirugia_mayor`. `app.cirugia_hb_control` ahora respeta la marca, y con eso `censo_fila.cirugia.mayor` y la sugerencia de Hb de `fn_salida_operado`. Ingreso posquirúrgico: paso nuevo "¿Fue cirugía mayor?" después de la cama, con "Sugerido" según la regla. La marca decide si se pregunta la Hb de control (también la sugiere un sangrado > 100 ml). Se guarda en la cirugía registrada antes que la salida. |
| 9 | Incapacidades fuera del censo | **Casi ya estaba.** Ni `censo_fila`, `censo_del_dia`, `hoy_en_el_piso`, `entrega_de_guardia`, el semáforo ni la interfaz del censo tenían contador o alertas de incapacidad. Lo único visible eran los 3 umbrales "Incapacidades" en Jefatura › Servicio. | Esos umbrales se quitaron de `UMBRALES_EDITABLES`. No se borró ninguna tabla, dato ni valor: siguen en `configuracion_servicio.umbrales` y en `public.incapacidades`. La prueba 093 comprueba que ninguna lectura del censo dice "incapacidad". |

## Fricción

| Recorrido | Antes | Ahora |
|---|---|---|
| Ingreso posquirúrgico (cirugía registrada) | 8 | **9** (+1 por cirugía mayor) |
| Ingreso posquirúrgico con suplencia | 10 | **11** |
| Envío a tercer nivel | 7 · 1 escrito | **8** · 1 escrito (+1 por la unidad) |
| Egreso por traslado (desde un listo para alta) | 6 | **7** (+1 por la unidad) |
| Alta voluntaria | igual | igual (la foto es opcional y está en el resumen) |
| Entrega de guardia | … + "Cerrar entrega" | … + toque en quien recibe (igual) |

## Archivos

- **SQL:**
  - `supabase/migrations/0092_entrevista3_tipos.sql`
  - `0093_entrevista3_modelo.sql`
  - `0094_entrevista3_operaciones.sql`
  - `0095_entrevista3_lectura.sql`
  - `supabase/tests/093_entrevista3.sql`
  - `999_guardas_globales.sql`: lista blanca con las firmas nuevas.
- **Datos:** `src/lib/datos/censo/operaciones.ts` agrega `configurarUnidadesDestino`, `marcarCirugiaMayor` y `registrarEntregaGuardia`, más `destino` en egreso y tercer nivel. En `lectura.ts` cambia `anulableHasta`.
- **Dominio:** `config.ts` (`unidades_destino`), `etiquetas.ts` (`no_aplica`, `sufijoLado`), `fila.ts`, `configuracion.ts`.
- **Pantallas:**
  - `flujo-salidas.ts` (`pasosDestino`, `destinoElegido`, `textoDespues`), `EmbudoPasos.tsx`, `EmbudosSalida.tsx`, `PaginaSalida.tsx`;
  - `FotoFormato.tsx` (nuevo);
  - `EntregaGuardia.tsx` y `hoy/entrega/page.tsx`;
  - `acciones-salidas.ts` (`registrarEntregaAccion`);
  - ingreso: `flujo-ingreso.ts`, `EmbudoIngreso.tsx`, `ingresar/acciones.ts`;
  - Jefatura: `CensoServicio.tsx`, `censo-acciones.ts`, `censo-datos.ts`;
  - `Ficha.tsx` y `protocolo/page.tsx` (lado).
- **`src/tipos/bd.ts`:** regenerado con la CLI 3.4.0 contra mi Supabase local. Coincide exacto con lo que genera.

## Verificación (resultados exactos)

- `npm run lint`: limpio.
- `npm run tipos`: limpio.
- `npm run pruebas` (vitest, `--maxWorkers=3`): **43 archivos, 484 pruebas, todas pasan.**
- `npm run build`: correcto, salida 0. Corrió antes del último ajuste, que solo tocó archivos e2e.
- `BASE_REF=origin/foundation npm run verificar`: migraciones en orden (solo el aviso de huecos de siempre), frontera y secretos en verde.
- `BD_LOCAL=entrevista3 npm run bd:todo`: **34/34 ✓**, incluidas `093_entrevista3.sql` y `999_guardas_globales.sql`.
- **Simulación de staging:**
  1. Base 0001–0091 con la semilla.
  2. 0092–0095, cada una con `psql -1`: ok.
  3. Semilla otra vez: ok.
  4. Cadenas rotas: 0.
  5. `bd:probar` sobre esa base: 34/34 ✓.
- Mi Supabase local (proyecto `e3-entrevista3`, puertos 56320–56322) aplicó 0001–0095 sin error.
- **E2E afectados** (`salidas`, `ingreso`, `censo-pantallas-2`, `salidas-bloqueo`; un trabajador; contra mi Supabase):
  - Primera corrida completa: **32 pasan, 1 falla.** Fue mi prueba nueva de traslado: puse un tope de 6 toques y el camino real es de 7, igual que la defunción más la unidad y cómo se va. Corregí el tope, y agregué esperas de pregunta antes de cada toque en la segunda mitad, que hacía clic durante la transición.
  - Después: traslado **3/3** (`--repeat-each=3`), alta voluntaria **2/2**, y tercer nivel y entrega pasan.
  - No volví a correr la suite completa de los cuatro archivos después de esos ajustes. Solo cambiaron las dos pruebas nuevas.
- **No corrí** el resto del e2e (acceso, archivos, jefatura, lector, humo, capturas…) porque no lo toca este lote. Tampoco las capturas (`CAPTURAS_*`). En `capturas-ingreso.spec.ts` agregué el toque de cirugía mayor, sin correrlo.

## Requiere decisión

1. **Cirugía mayor fuera del ingreso posquirúrgico.** La marca se pide en el ingreso posquirúrgico. Para un paciente que se opera estando ya en el piso, la salida del operado sigue usando la regla, salvo que alguien la haya marcado. ¿Se pregunta también "¿Fue cirugía mayor?" en la salida del operado cuando no está marcada? Sería +1 toque.
2. **Posquirúrgico de urgencia sin cirugía registrada.** No hay fila de cirugía donde guardar la marca, así que solo decide si se ofrece la Hb. Con "No" no se ofrece, porque no hay sangrado registrado. ¿Está bien, o se ofrece siempre en urgencia?
3. **Anular en la computadora del piso.** Ahora cuenta la persona que ingresó, no el dispositivo, tanto en pantalla como en la base. Es más estricto que antes. Confirmar.
4. **Entrega cerrada dos veces.** "Volver a la entrega" y cerrarla otra vez deja un segundo registro, y vale el más reciente. No hay "anular entrega". ¿Hace falta?
5. **Destino en traslado con ambulancia que no está.** "Ya se pidió / hay que pedirla" no egresa (alta demorada) y la unidad elegida no se guarda. Se vuelve a elegir al egresar. ¿Se guarda desde ese momento?
6. **Lectura de las entregas.** Quedan en `entregas_guardia` (las lee el personal del servicio por RLS), pero ninguna pantalla las muestra todavía: ni "última entrega" en Hoy en el piso ni historial en Jefatura.
7. **Umbrales de incapacidad.** Siguen guardados y sin uso. ¿Se dejan así o se retiran después por migración?
