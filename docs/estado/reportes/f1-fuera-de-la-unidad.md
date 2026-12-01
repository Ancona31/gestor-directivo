# f1-fuera-de-la-unidad — "Fuera de la unidad" como estado temporal

Rama local `f1-fuera-de-la-unidad`, desde `origin/foundation` e3c0fb6; fusionada tres veces con
`origin/foundation`, la última en 7c68c62 (trae `f1-vigencia-listos` 0155–0157 y la navegación
inmediata). Conflictos de "ambos lados" en `config.ts`, `index.ts`, `999_guardas_globales.sql`,
`CensoServicio.tsx`, `censo-datos.ts` y `HoyEnElPiso.tsx`: se conservaron los dos; mis migraciones
modifican las funciones sobre su definición vigente y aplican sobre 0155–0157 sin cambios.
Manda `docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md`, punto
"Fuera de la unidad como estado temporal". Migraciones **0165–0168** (rango 0165–0169).

## Qué construí

### Base (0165–0167)

- **0165** (solo tipos, antes de usarlos): `motivo_salida_unidad` (`estudio`, `interconsulta`,
  `procedimiento`, `otro`) y `cierre_salida_unidad` (`regreso`, `egreso`, `deshecho`).
- **0166** `public.salidas_de_unidad`: una fila por salida — destino, motivo (y su texto si es
  "otro"), hora de salida, quién y cuándo la registró; y su cierre: cómo terminó, a qué hora
  (regreso: la hora anotada; egreso: la del egreso), quién y cuándo lo registró.
  - A lo más **una abierta por estancia** (índice único parcial): "ya está fuera" no se repite.
  - **Solo inserción**: un disparador impide editar lo de la salida y borrar; lo único que cambia
    es el cierre (abierta → cerrada, y de vuelta a abierta solo al deshacer un regreso o un
    egreso; un deshecho es final). RLS activa y forzada; `authenticated` solo `select` (jefe y
    personal del propio servicio); sin `insert/update/delete` directos; `service_role` sin
    `delete/truncate`; auditada (`auditoria.activar`). Grants explícitos de cada función (guarda
    16 y lista blanca de la guarda 12 actualizadas).
  - **La cama queda apartada sin tocar la estancia**: estar fuera es solo la fila abierta. La
    estancia conserva cama, estado, pendientes y grave; por eso `ocupacion_servicio`,
    `camas_libres`, `datos_para_ingreso` y la cama única (`censo_cama`) no cambian y la cama no se
    libera ni se ofrece (probado en SQL y e2e).
  - Funciones (security definer, `app.exigir_captura` vía `app.censo_tomar_estancia`: jefe o
    personal del servicio, paciente del servicio y no egresado):
    - `app.fn_sale_de_unidad(estancia, destino, motivo, motivo_texto, salio_en, clave)`: hora por
      omisión "ahora"; no en el futuro (2 min de holgura), no antes del ingreso, no de hace más de
      48 h. Idempotente por clave (doble toque o reintento).
    - `app.fn_regreso_a_unidad(estancia, regreso_en, clave)`: hora por omisión "ahora"; no antes de
      la salida ni en el futuro. Idempotente por clave.
    - `app.fn_deshacer_salida_unidad(salida, 'salida' | 'regreso')`: 10 minutos, quien lo registró o
      el jefe; deshacer el regreso lo vuelve a dejar fuera (la misma salida); la salida no se
      deshace por debajo de un regreso; si hubo otra salida después, el regreso anterior ya no.
    - `app.fn_configurar_alerta_fuera(horas)`: solo el jefe, de 1 a 72 h.
  - **Coherencia**, en la base:
    - no se marca fuera a quien ya está fuera ("Ya está fuera de la unidad desde las 10:30"), a
      quien está en **cama de otro servicio** (`cama_ajena`: a cargo de otro servicio con cama
      ajena o ingresado así) ni a un **egresado**;
    - pasar a una cama de otro servicio estando fuera se impide (disparador sobre `cama_ajena`:
      "registra primero que regresó"); "Pasa a otro servicio" conservando su cama sí se permite;
    - **egreso o traslado estando fuera** cierra la salida con ese evento (disparador sobre
      `egreso_en`, cierre "egreso" a la hora del egreso); deshacer ese egreso la vuelve a abrir;
      la anulación de ingreso también pasa por `egreso_en` y la cierra igual;
    - grave y fuera conviven (grave sigue siendo lo rojo).
- **0167** (sobre la definición vigente, con comprobación de texto, para no pisar a otros):
  - `app.censo_fila` agrega `fuera` (la salida abierta) y `salidas_unidad` (historial: las que
    ocurrieron, regreso o egreso, la más reciente primero, hasta 20). Van en un objeto aparte
    concatenado (`jsonb_build_object` admite 100 argumentos y la fila ya trae muchos). Con eso lo
    leen el censo, la ficha, Hoy en el piso, la entrega de guardia y el tablero sin lecturas nuevas.
  - `app.censo_valores_de_fabrica`: `fuera_alerta_horas = 8` (misma técnica que 0152).

### Interfaz

- **"Sale de la unidad"** en la ficha › Más › Acciones, junto a "Cambiar de cama" y antes de "Pasa
  a otro servicio / manejo conjunto" (con el detalle "su cama queda apartada" para que no se
  confunda). No aparece si ya está fuera ni si está en cama de otro servicio (la ruta directa lo
  explica con un estado vacío). Embudo `/censo/[id]/fuera` sobre `EmbudoPasos`/`EmbudoGuiado`
  (misma coreografía, pie fijo y niveles de efectos de f1-movimiento-limpio):
  1. ¿A qué unidad va? — la lista de unidades que teclea el jefe en Configuración › Servicio y
     "Otra unidad" escrita (sin lista: se escribe). Obligatoria (la marca dice "en <destino>").
  2. ¿A qué va? — Estudio, Interconsulta, Procedimiento, Otro (escrito).
  3. ¿A qué hora salió? — "Ahora · 17:22" (sugerida) u "Otra hora" (campo de hora; si es de
     antes de la medianoche se toma la de ayer: la más reciente no futura).
  4. Revisa y confirma — "Su cama 104 queda apartada · Sigue ocupada y con sus pendientes. Al
     volver, toca «Regresó» en su ficha." · botón "Registrar salida".
  "Hecho": "Fuera de la unidad · <paciente> · Estudio en HGZ de prueba 1 · desde 17:22 · su cama
  104 queda apartada", con Deshacer en su plazo.
- **Marca sobria** "Fuera · <motivo> en <destino> · desde hh:mm" (ícono neutro "salir", gris, sin
  rojo; "ayer 23:40" o "28 nov 23:40" si no es de hoy):
  - censo, lista del teléfono: ocupa la línea de datos del renglón (una sola línea, jerarquía del
    29-nov); tabla de escritorio: junto al nombre;
  - ficha: tarjeta bajo la línea de alertas con "hace 3 h", "cama 104 apartada", botón
    **"Regresó"** y el enlace "Regresó antes · otra hora";
  - Hoy en el piso: "· N fuera de la unidad" en la línea de ocupación (solo si hay alguno), que
    abre la lista con su antigüedad y "Regresó" de un toque por renglón;
  - entrega de guardia: la marca en la tarjeta de lectura de cualquier sección, "· fuera de la
    unidad" en la portada, un párrafo que se lee primero ("Está fuera de la unidad: estudio en HGZ
    1, desde las 10:30.") y su sección propia (abajo);
  - tablero del jefe: ver "Antigüedad";
  - impreso: `PacienteCenso.fuera` se imprime sobrio al inicio de la celda de pendientes
    ("Fuera: Estudio en … desde 10:30."). El impreso real aún no existe (solo la demo); no toqué la
    demo para no reformatear ese archivo.
  - Tarjetas del censo: esa vista no existe todavía (página del censo: "quedan para otro lote").
- **"Regresó"** de un toque (ficha y lista de Hoy en el piso): hora = ahora (la pone la base),
  aviso "Regresó · <paciente> · fuera 2 h · cama 104" con **"Otra cama"** (abre el cambio de cama
  de siempre: segundo paso opcional, sin duplicar lógica) y **Deshacer** (vuelve a "Sigue fuera").
  "Regresó antes · otra hora" abre `/censo/[id]/regreso` (Ahora o la hora escrita) y su "Hecho"
  ofrece "Volvió a otra cama" y Deshacer.
- **Historial** en la ficha › Más: "Salidas de la unidad · N" con motivo y destino, tramo
  ("10:30 a 12:45 · fuera 2 h"; "egresó estando fuera" si aplica), quién registró la salida y el
  regreso. Las deshechas no ocurrieron: no salen (quedan en la auditoría).

### Entrega de guardia: sección "Fuera de la unidad" (0168, aprobada por el dueño a media tarea)

- `app.entrega_de_guardia()` (modificada sobre la definición vigente, con comprobación) agrega la
  sección `fuera`, **después de "Egresos detenidos" y antes de "Laboratorios de la guardia"**:
  orden fijo `ingresos, posoperados, altas, prealtas, detenidos, fuera, laboratorios`
  (`044_censo_decisiones.sql` actualizada; `077` sigue: laboratorios al final). Trae
  `umbral_horas` (el del jefe) para el tono de atención.
- Lista a quien **está fuera al entregar** (primero, el más antiguo arriba; su fila trae
  `fuera`) y a quien **salió y regresó durante la guardia** (`salidas_guardia`: cada salida cuyo
  regreso cae en la guardia).
- Embudo de entrega: misma presentación (portada con la lista "103 · Paciente … · fuera de la
  unidad", un paciente por pantalla, "Ver imagen" si tiene estudios, coreografía y niveles de
  efectos de siempre). La tarjeta lleva la marca "Fuera · … · desde 08:44 · **hace 9 h**" (tono de
  atención si pasa del umbral) y, para los que regresaron, "Regresó · Estudio en … · 17:44 a 17:45
  · fuera 1 h". Párrafos: "Está fuera de la unidad: …, desde las 08:44." / "Lleva fuera 9 h; su
  cama sigue apartada." / "Salió a estudio en … de 10:30 a 12:45 (2 h)."
- **Vacía no agrega toques**: si nadie está fuera ni regresó en la guardia, la sección no se
  muestra (ni portada ni "Sección x de 7": siguen siendo 6). Las demás secciones vacías sí muestran
  su portada (así estaban); esta es la única que se omite, para cumplir "no agrega toques".
- No toqué el paso final (quién entrega y quién recibe) ni la página de la entrega.
- Toques de la entrega: **antes = después** sin nadie fuera (1 + 6 portadas + 1 por paciente +
  quien recibe; `salidas.spec.ts` sin cambios y en verde). Con gente fuera: **+1 portada + 1 por
  paciente** de la sección (e2e: 1 + 7 portadas + 3 ingresos + 2 fuera = 13 hasta "¿Quién recibe?").

### Antigüedad y umbral

- La salida lleva su hora (`salio_en`) y se muestra "hace 3 h" (`haceCuanto`, la misma de los
  pendientes). La regla de alerta es `pasaDelUmbral` (estrictamente más de N horas) con su propio
  umbral, `fuera_alerta_horas` (8 h de fábrica). Se calcula al leer: sin proceso en segundo plano.
- Pasado el umbral: tono de atención existente (`font-bold text-naranja-texto`, el de los
  pendientes antiguos) en la ficha y en Hoy en el piso (también la cifra "(1 más de 8 h)").
- **Configuración › Servicio**: lista "Fuera de la unidad" (Más de 4/6/8/12/24 h, "De fábrica" en
  8) justo después de "Pendientes antiguos", con aviso y Deshacer. Va en su propio componente y su
  propia acción (`UmbralFuera.tsx`, `acciones-fuera.ts`) y entra a `CensoServicio` con una línea,
  para chocar lo menos posible con `f1-vigencia-listos`.
- **Tablero del jefe** — decisión (la de menos ruido): **una línea propia dentro de los hechos de
  la ocupación**, no una tarjeta nueva ni la de pendientes antiguos (una salida no es un pendiente
  y la tarjeta de antiguos vive de `app.pendientes_antiguos()`). Solo aparece si alguien está
  fuera: "2 fuera de la unidad", y si alguno pasa del umbral, en tono de atención: "· 1 más de 8 h
  (103)". Se mide con la hora en que se generó la lectura. Cambio mínimo en `Tablero.tsx`
  (componente `Hechos`) y `tablero.ts` (`fuera` en el objeto del tablero).

## Toques medidos (e2e, desde la ficha; "Fila" = abrir al paciente = 1)

| Flujo | Toques | Escritos |
| --- | --- | --- |
| Sale de la unidad (lista del jefe, Estudio, Ahora, confirmar) | 7 | 0 |
| Regresó (desde la ficha) | 2 | 0 |
| Regresó y volvió a otra cama (aviso › Otra cama › cama libre) | 4 | 0 |
| Regresó a otra hora ("Regresó antes" › Otra hora › Guardar) | 4 | 1 (la hora) |
| Regresó desde Hoy en el piso (cifra › Regresó) | 2 | 0 |
| Entrega sin nadie fuera (antes = después) | igual que antes | 0 |
| Entrega con 2 en la sección (3 ingresos) | 13 hasta "¿Quién recibe?" (+3) | 0 |

## Resultados

Sobre el árbol final (fusión con `origin/foundation` 7c68c62), en este contenedor, con Supabase
propio `gd-fuera` (carpeta propia en el scratchpad, API 56621, base 56622,
`SUPABASE_BD_PUERTO=56622`, `E2E_PUERTO=3366`), detenido por nombre al terminar. Una sola corrida
seguida de todo, sin ajustar pruebas en medio:

- `npm run lint`: sin errores. `npm run tipos`: sin errores. `npm run verificar`: migraciones en
  orden, frontera y secretos limpios.
- `npx vitest run --maxWorkers=3`: 64 archivos, **678/678** pasan. (En una corrida anterior,
  antes de la última fusión, `regla-privilegiado.test.mjs` agotó sus 5 s con la máquina cargada;
  sola pasó 16/16 y en esta corrida pasa.)
- `npm run build`: compila.
- `BD_LOCAL=fuera npm run bd:todo`: 0001–0168 aplican; **47/47** pruebas SQL y guiones pasan
  (nueva `165_fuera_de_la_unidad.sql`; actualizadas `044_censo_decisiones.sql` —orden de la
  entrega— y `999_guardas_globales.sql` —lista blanca—).
- `scripts/bd-reloj.sh "07:05" "00:10" "2026-11-30 23:50"`: 47/47 en cada hora.
- `npm run supabase:probar` contra mi Supabase recién reiniciado: 47/47. (Sobre una base ya
  ensuciada por las e2e o por `e2e:primer-arranque` fallan 002, 020, 050 y 091 por datos
  acumulados de enlaces e instalación, ajeno a este cambio; con la base limpia pasan.)
- `src/tipos/bd.ts`: regenerado con la CLI 3.4.0; tras la última fusión, comparado contra la base
  0001–0168: al día.
- e2e completo (`npx playwright test`, Chromium y los de WebKit): **185 pasan, 61 se saltan**
  (capturas y opcionales por variable; `primer-arranque` corre aparte), **0 fallan**. Nuevas:
  `e2e/fuera-de-la-unidad.spec.ts` (5 pruebas: sale/regresó/otra cama con toques; deshacer, otra
  hora, Hoy y alerta de 8 h; cama ajena; sección de la entrega). `salidas.spec.ts` sin cambios
  (su entrega sin nadie fuera sigue en 6 secciones). En una corrida completa anterior falló una
  vez `recorte-fotos.spec.ts:662` (WebKit iPhone, intermitente ya anotada en ESTADO); repetida sola
  2/2 y en verde en esta corrida.
- `npm run e2e:primer-arranque` (con `SUPABASE_WORKDIR` apuntando a mi carpeta, para no reiniciar
  el Supabase de nadie): 6 pasan, 2 se saltan.
- Capturas (`CAPTURAS_FUERA=1 npx playwright test e2e/capturas-fuera.spec.ts`, 4/4): 18 × 390/1440
  × claro/oscuro = 72 en `docs/capturas/f1-fuera-de-la-unidad/`, revisadas: censo (lista y tabla),
  ficha (normal, más de 8 h en tono de atención, grave + fuera), embudo (destino, motivo, hora,
  resumen, hecho), Hoy en el piso (cifra y lista), regreso (hora, aviso, hecho), historial y la
  entrega (portada de la sección, paciente fuera con "hace 9 h", uno que salió y regresó). Sin
  captura del tablero del jefe ni de Configuración (requieren sesión de jefe; cubiertos por vitest
  de `tablero.ts` y por la prueba SQL del umbral).
- No corrí la medición de movimiento (`MEDIR_MOVIMIENTO`): no cambié transiciones.
- Nota de operación: el scratchpad es compartido entre escritores; a media tarea otro escritor
  escribió en un registro con el mismo nombre que uno mío. Los resultados de arriba salen de
  registros con prefijo `fuera-`. También intenté dejar una "tarea sugerida" (la sección de la
  entrega); la herramienta no respondió (tiempo agotado) y no devolvió identificador, así que no
  hay nada que retirar; el orquestador la convirtió en parte de esta tarea.

## Decisiones tomadas (por confirmar con Ángel)

1. "Sale de la unidad" vive en Más › Acciones, como "Pasa a otro servicio" y "Marcar grave"; el
   "Regresó" está a la vista en la ficha mientras está fuera (es la acción que importa entonces).
2. El destino es obligatorio (sin "Sin anotar"): la marca lo dice.
3. "Otra hora" se interpreta como la más reciente no futura (a las 00:10, "23:40" es de ayer).
   Límites: no futura, no antes del ingreso (salida) o de la salida (regreso), no de hace más de
   48 h.
4. Egresar estando fuera cierra la salida con el egreso (cierre "egreso"); deshacer el egreso la
   reabre.
5. Pasar a una **cama** de otro servicio estando fuera se impide (primero "Regresó"); conservando
   su cama, se permite.
6. Tablero: una línea en los hechos de la ocupación (no tarjeta nueva).
7. En la lista del teléfono la marca reemplaza la línea de datos mientras está fuera (una sola
   línea por paciente); se trunca si el destino es largo (la hora puede quedar cortada; la ficha
   la dice completa).
8. El "Regresó" de un toque usa la hora de ahora; para otra hora, "Regresó antes · otra hora".
9. El intercambio de camas que hace el jefe a propósito (`fn_cambiar_cama` con intercambiar) no
   se bloquea si uno está fuera: es una acción explícita, no "ofrecer" la cama.

## Requiere decisión

- Umbral de "lleva mucho fuera": 8 h de fábrica, opciones 4, 6, 8, 12 y 24 h. ¿Correcto?
- Entrega: la sección "Fuera de la unidad" se omite cuando está vacía (las demás muestran su
  portada vacía). ¿Correcto, o debe verse siempre como las otras (+1 toque)?
- ¿Pasar a otro servicio (cama ajena) estando fuera debería cerrar la salida sola en vez de pedir
  "Regresó" primero?
- ¿Debe "Sale de la unidad" ofrecerse también desde Hoy en el piso? (Hoy solo "Regresó".)
- El impreso real del censo no existe aún: cuando se arme desde `censo_fila`, llenar
  `PacienteCenso.fuera` con `queYDonde` y la hora.
