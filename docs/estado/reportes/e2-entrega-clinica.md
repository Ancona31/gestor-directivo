# E2 · Entrega clínica: sin portadas, graves primero, «Qué vigilar», «Recibido» y horario en la base

Rama `e2-entrega-clinica`, desde `origin/foundation` (c55e530). Fuente de verdad:
`docs/decisiones/2026-12-02-entrevista-mesa-de-mejora.md`, puntos 10–12, con las reglas vigentes de
`2026-12-01-urgencias-sin-cama-y-entrega.md` (guardia a guardia; cierra la guardia que entrega; el
jefe solo lee; una por relevo; corte configurable; si nadie de la que entrega estuvo, cierra la que
recibe; «No se entregó»). Migración **0330**. Datos ficticios en todo.

## Qué quedó, por punto

### 1. Sin portadas: una tarjeta por paciente

- `src/componentes/censo/salidas/pantallas-entrega.ts` (reglas puras, con pruebas): una pantalla
  por paciente, sección tras sección; las secciones vacías no agregan nada y solo se nombran en la
  revisión final («Sin pacientes»). «Fuera de la unidad» vacía ni ahí (como antes).
- `EntregaGuardia.tsx` reescrito sin portadas: un solo avance («5 de 13», barra que no retrocede),
  un solo botón «Siguiente». La sección va en una **etiqueta discreta** en la esquina de la tarjeta
  («Ingresos de la guardia · 2 de 6», con el tinte del color de la sección) y en un **separador
  ligero** (punto de color, nombre y cuenta, filete) solo en la primera tarjeta de cada sección.
- Orden de Ángel intacto después de graves: ingresos, posoperados, altas, prealtas, detenidos,
  fuera, laboratorios.
- Toques: `1 (abrir) + (pacientes − 1) + 1 al concentrado (si hay pendientes) + 1 a la revisión +
  1 «Entregar guardia»` = **pacientes + 3**. Con 13 pacientes: **24 → 16** (`toquesDeEntrega`).

### 2. Graves primero, todos, sin repetir

- `app.entrega_de_guardia` (0330): sección **«graves»** al principio con **todos** los pacientes
  graves del servicio, caigan o no en otra sección. Un grave sale **solo** en graves: las demás
  secciones lo excluyen. Trae lo de las secciones donde estaría (cirugía de la guardia, salidas,
  laboratorios) y la lista `tambien`.
- Tarjeta del grave (`parrafosEntrega(…, "graves")`): sexo y edad y lo de cada sección donde
  también estaría, sin repetir renglones (ni el diagnóstico suelto si otro renglón ya lo dijo); si
  no cae en ninguna, diagnóstico, espera/fuera y pendientes. El motivo de gravedad va en la línea
  roja y el chip «Grave» de la tarjeta (no se repite en el texto). Etiqueta y separador en rojo.
- En la demo: **4 graves**; antes, 2 de ellos no salían en ninguna sección (con la siembra de
  hoy; la mesa contó 3 de 4 con la de su día); ahora salen los 4, primero.

### 3. «Qué vigilar» (opcional)

- Tabla `public.entrega_vigilar` (unidad y servicio obligatorios, llaves compuestas a servicio,
  estancia y personal; una fila por servicio + relevo + estancia; RLS activa y forzada; solo
  lectura para `authenticated`; sin borrar —disparador— ni escribir directo; auditada).
- `app.fn_guardar_vigilar(estancia, etiquetas, texto)`: servicio y persona de la sesión
  (`app.exigir_captura`); la escribe **quien puede cerrar** (misma regla que «Entregar guardia»:
  guardia que cierra, dentro del horario, antes de cerrarla). Etiquetas sin repetir (≤ 8 de ≤ 40),
  texto ≤ 280; vacío deja de decir algo (no borra). Cerrada la entrega se **congela**.
- En la tarjeta (`VigilarTarjeta.tsx`), entre las alertas y el texto que se lee: un toque en «Qué vigilar · opcional» abre un campo corto
  con sugerencias de un toque («Sangrado», «Dolor», «Estado neurológico», «Signos vitales»,
  «Pendiente de resultado») y texto libre. Cada sugerencia se guarda al tocarla; el texto al dejar
  de escribir (0.7 s) o al salir del campo; «Guardando… / Guardado» discreto. Nunca bloquea
  «Siguiente».
- Quien recibe, el jefe, los médicos de base y el historial lo leen en la misma tarjeta: «Vigilar:
  Sangrado · Signos vitales · Hb de control a las 12 · quien lo anotó». La entrega cerrada dice
  cuántos pacientes llevan qué vigilar (`entrega_guardia_json → vigilar`).

### 4. «Recibido»

- Tabla `public.acuses_entrega` (un acuse por entrega, solo inserción —inmutable—, unidad y
  servicio, llaves compuestas a la entrega y al personal, RLS forzada, auditada).
- `app.fn_acusar_entrega(entrega)`: un **residente de la guardia que recibe** (su día de guardia,
  el del corte), con la entrega **ya cerrada** y mientras sea la del relevo de ahora (hasta las
  19:00 del día del corte). Idempotente: el segundo toque, o el de otro de la misma guardia,
  devuelve el primer acuse. **No cierra ni bloquea nada**: la entrega la sigue cerrando la guardia
  que entrega.
- Si la cerró la propia guardia que recibe (nadie de la que entrega estuvo, regla de 0219), su
  cierre **es** el acuse (`automatico = true`, misma hora).
- `app.estado_entrega` agrega `puedo_recibir`, `inicio`, `antes_de_hora` y la entrega cerrada trae
  `recibida {por, en, automatico}`.
- Pantalla: a la guardia que recibe, ya cerrada, la entrega abre con «La Guardia A la entregó a las
  07:42 · [Recibido]» (2 toques desde Hoy); en la revisión final el botón del pie es «Recibido».
  Hecho: «Entregada a las 07:42 · Recibida por … a las 07:50». A los demás: lo mismo o «Sin
  acuse».
- Tablero del jefe: debajo de la última entrega, «✓ Recibida por … a las …» o «Sin acuse»; la
  anterior, «· recibida» / «· sin acuse»; en teléfono, en el renglón de la entrega.

### 5. Horario también en la base

- `app.inicio_entrega(servicio, corte)`: las **05:00** del día del relevo en la zona de la unidad
  (`app.zona_horaria_servicio`, como `app.limite_entrega`). Sin `'America/Merida'` nuevo.
- `app.fn_entregar_guardia` (misma firma) rechaza antes de las 05:00: P0001 «La entrega se cierra
  de las 05:00 a las 09:00; todavía no es hora», pista `antes_de_hora`. Después del corte ya lo
  rechazaba 0219 (`fuera_de_hora`). `estado_entrega.puedo_cerrar` exige también la ventana.
- `/hoy/entrega` fuera del horario: se recorre **en lectura**, con un aviso en la primera pantalla
  («Fuera del horario de la entrega · Se entrega de las 05:00 a las 09:00; mientras, aquí solo se
  lee») y el **historial**: la última entrega cerrada con su acuse («Última: Guardia A → Guardia B
  · 2 dic 07:40 · Recibida por …»). Sin «Entregar guardia» ni «Qué vigilar». Lo decide la base
  (`antes_de_hora`/`vencida`) y el reloj del aparato (como el acceso, punto 3 de c3).
- Pruebas SQL sin depender de la hora: las que cierran reemplazan `app.inicio_entrega` dentro de su
  transacción (como 219 con `app.limite_entrega`); 330 prueba el cálculo con fechas fijas (y otra
  zona) y el rechazo «dentro de una hora». Además, la suite completa bajo `scripts/bd-reloj.sh`
  (libfaketime) a las 04:30 y 21:30.
- E2E: el reloj del navegador dentro de la ventana (`e2e/apoyo/entrega.ts`); las que **cierran de
  verdad** se omiten si la base (hora real) está fuera del horario: `cierreAbiertoEnBD`.

### 6. Quién ve

Sin cambios: dentro del horario la ven todos en lectura y solo cierra la guardia que entrega (o la
que recibe si nadie de la que entrega estuvo).

## Toques de una entrega de la demo (antes → después)

Medido en la app con la demo sembrada (Supabase local, 2 dic 13:00; `toques.json` en las capturas),
desde Hoy hasta «Entregar guardia», como quien cierra:

| | Pantallas de paciente | Portadas | Toques |
|---|---|---|---|
| Antes (con portadas, mismo dato) | 15 (2 graves no salían; 1 grave salía en 2 secciones) | 7 | **25** |
| Después (sin portadas, graves primero) | 16 (los 4 graves + 12) | 0 | **19** (real) |

`antes = 1 + 7 portadas + 15 pacientes + 1 concentrado + 1 Entregar` (calculado de la misma
lectura con la regla de la pantalla anterior); `después = 1 + 15 Siguiente + 1 al concentrado +
1 a la revisión + 1 Entregar` (contados por el guion). Con 13 pacientes, la cuenta de la mesa:
**24 → 16** (`toquesDeEntrega(13, true)`; e2e `salidas.spec.ts`: 4 pacientes, 13 → 7). «Qué
vigilar» suma 1 toque al abrirlo y 1 por sugerencia, solo si se usa. «Recibido»: 2 toques desde
Hoy (abrir y «Recibido»).

## Verificación (resultados reales)

Supabase propio `gd-e2entrega` (API 58521, base 58522; carpeta en mi scratchpad), app de e2e en
`E2E_PUERTO=3847`, Postgres 16 desechable (puerto 58432) para `bd:todo` y `bd:demo:probar`.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores ni avisos |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 87 archivos, 905 pruebas, todas pasan (con la máquina cargada por otro escritor, `pdf.test.tsx` pasó el tiempo de 30 s; solo, 18/18 en verde) |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (solo el aviso de huecos), frontera, secretos y aislamiento ✓ |
| `npm run formato:verificar` | en verde |
| `npm run build` | compila |
| `BD_LOCAL=e2_entrega npm run bd:todo` | 76 de 76 pruebas SQL ✓ (incluida la nueva 330) |
| `scripts/bd-reloj.sh "04:30" "21:30"` (suite completa, libfaketime) | ✓ las dos horas (152 ✓) |
| `BD_LOCAL=e2_demo npm run bd:demo:probar` | ✓ (entrega: graves 4, ingresos 6, altas 1, prealtas 1, detenidos 2, fuera 2) |
| `BD_RELOJ_ACCION=demo scripts/bd-reloj.sh "07:02" "07:47" "00:10"` | ✓ las tres |
| e2e completa, Chromium, `--trace off --workers=3` | **275 pasan, 0 fallan, 106 omitidas** (capturas, mediciones y primer arranque: por diseño) |
| e2e de entrega tras el último ajuste de la tarjeta (8 archivos) | 68 pasan; 2 ajenas a la entrega (D1 ficha, enlaces del jefe) fallaron por tiempo con la máquina a carga 30 y pasan solas |
| e2e nueva `entrega-clinica.spec.ts` | graves primero sin portada, «Qué vigilar» guardado y leído por un médico de base, fuera del horario en lectura |

## Capturas

`docs/capturas/e2-entrega-clinica/` (demo de staging sembrada en el Supabase local; Chromium; claro):

- `390-0-fuera-de-horario`, `1280-0-fuera-de-horario`: reloj a las 04:30, aviso «Fuera del horario
  de la entrega» con el historial, sin «Qué vigilar» ni «Entregar».
- `390-1-tarjeta-grave`: primera pantalla, separador «Graves · 4», etiqueta «Graves · 1 de 4», chip
  Grave, motivo en rojo, «Qué vigilar · opcional».
- `390-2-que-vigilar`: Sangrado y Signos vitales marcados + texto, «Guardado».
- `390-3-revision-final`: secciones con «Sin pacientes» solo aquí, «Entregar guardia».
- `390-4-recibido-pendiente`, `390-5-recibida`: la guardia que entra, «Recibido» y luego «Recibida
  por … a las …».
- `1280-1-tarjeta-grave-que-vigilar`: lectura de quien recibe: «Vigilar: Sangrado · Signos vitales ·
  Hb de control a las 12 · quien lo anotó».
- `1280-2-revision-recibida`: revisión final con el acuse.

El corte del servicio de la demo se puso en 19:00 solo en esa base local para poder capturar a
mediodía (de ahí «Corte 19:00» en las imágenes). Vistas una por una; tras verlas se quitó del
texto el «Grave: …» repetido, se evitó el diagnóstico doble y «Qué vigilar» subió arriba del texto
(en la primera captura quedaba bajo el pliegue a 1280).

## Decisiones tomadas (sin preguntar)

1. **«Qué vigilar» se guarda al tocar**, en su propia tabla por relevo, no al cerrar: no se pierde
   si se cierra la pantalla o se bloquea por inactividad, y quien recibe puede verlo mientras se
   entrega. Se congela al cerrar. Solo lo escribe quien puede cerrar (misma regla de la base).
2. **«Qué vigilar» se ofrece en todas las tarjetas**, discreto («· opcional»), no solo en graves u
   operados: el punto 3 lo pide «en la tarjeta» y cualquier paciente puede necesitarlo. No cuesta
   toques si no se usa.
3. **«Recibido» solo con la entrega ya cerrada** (es acuse de lo entregado) y hasta las 19:00 del
   día del corte; fuera de la ventana de cierre también se puede dar (solo el cierre se bloquea).
   El primero de la guardia que recibe vale por la guardia (de guardia a guardia, nunca persona a
   persona).
4. **Si la cerró la guardia que recibe, su cierre es el acuse** (automático, misma hora), en vez
   de pedir otro toque a la misma guardia.
5. **El grave no se repite**, pero no pierde lo de su otra sección: la tarjeta de graves suma los
   párrafos de las secciones donde estaría. Los no graves que caen en dos secciones (p. ej. ingreso
   y fuera) siguen saliendo en ambas, como antes (no se pidió cambiarlo).
6. Los graves se ordenan por cama.
7. Las pruebas SQL que cierran neutralizan el inicio de la ventana dentro de su transacción (el
   mismo mecanismo que 219 usa con el corte); el reloj de la base no se puede mover desde SQL por
   diseño (ver `scripts/bd-reloj.sh`), y la suite se corrió además bajo libfaketime a 04:30 y 21:30.
8. E2E que cierran de verdad: `test.skip` cuando la base está fuera del horario (19:00–05:00 con el
   corte de 19:00 de las pruebas). Lo que se omite de noche lo cubre 330 en SQL.
9. 230 ya no compara `entrega_de_guardia` con su copia anterior a 0230 (cambió a propósito); su
   forma nueva la prueba 330.
10. Las capturas de las rondas anteriores (`capturas-*.spec.ts`, apagadas por variable) que
    recorrían portadas no se reescribieron; la nueva `capturas-entrega-clinica.spec.ts`
    (`CAPTURAS_ENTREGA_E2=1`) cubre la entrega de ahora.

## Pendiente o anotado

- **Hoy en el piso** (otro escritor): conviene exponer ahí el «Recibido» a la guardia que recibe
  cuando `estado_entrega.puedo_recibir` (un renglón en «Requiere atención» con el botón) y que el
  renglón «Toca entregar la guardia» use `estado_entrega.inicio`. No se tocó `HoyEnElPiso.tsx` ni
  su lectura; la línea «Entrega de hoy: …» (`LineaEntrega`) no cambió.
- **Hallazgo de la primera tanda (arreglado en la segunda, 0331):** ver «Segunda tanda» abajo.

## Segunda tanda: el periodo de la entrega es el del relevo (0331)

**Defecto.** `app.entrega_de_guardia` (y `app.egresos_de_la_guardia`) tomaban «la guardia» de
`app.guardia_desde()`, que desde las 07:00 ya es la guardia **entrante**. De 07:00 al corte (la
mayor parte de la ventana de cierre) la guardia saliente veía los ingresos, operados, laboratorios,
regresos y egresos de la entrante, no los suyos.

**Arreglo (migración 0331, parche sobre las definiciones vigentes como 0220):**

- `app.periodo_de_la_entrega()` (security definer, servicio de la sesión): `{corte, desde, hasta}`
  del relevo de ahora (`app.relevo_de_entrega`: rotación y zona de la unidad) = de las **07:00 del
  día anterior al corte a las 07:00 del corte**. Sin `'America/Merida'`.
- `app.entrega_de_guardia`: ingresos, posoperados, regresos (fuera) y laboratorios «de la guardia»
  salen de ese periodo; `guardia` trae `corte`. Las secciones de estado (altas, prealtas,
  detenidos, fuera ahora, graves) siguen siendo el estado de ahora. El concentrado de pendientes
  sale de los pacientes de la entrega (sin cambio de regla).
- `app.egresos_de_la_guardia`: el mismo periodo.
- `app.fn_entregar_guardia`: `entregas_guardia.guardia_desde` = inicio de la guardia que entrega.
- `app.entrega_guardia_json`: agrega `periodo {desde, hasta}` de su relevo; el historial de una
  entrega cerrada dice su propio periodo. En pantalla: la revisión final dice «Guardia del 1 dic
  07:00 al 2 dic 07:00» y el historial fuera de horario «Última: guardia del … al …, Guardia A →
  Guardia B · … · Recibida por …» (`textoPeriodoDelRelevo`, con pruebas de cambio de mes y año).
- De 19:00 a 07:00 el resultado es **idéntico** al de antes (el relevo de ahora es el de la guardia
  en curso); cambia solo de 07:00 a 19:00. Lo ocurrido después de las 07:00 del corte (guardia
  entrante) no entra: es de la siguiente entrega.

**Pruebas.**

- `supabase/tests/331_entrega_periodo_del_relevo.sql`: dos unidades; periodo esperado calculado
  aparte con la zona de cada unidad; «antes de las 07:00 idéntico a `guardia_desde()`», «de 07:00 a
  19:00, la guardia que entregó»; el ingreso de la guardia que entrega sí, el de antes no, el de la
  entrante (si ya existe a esa hora) no, la vecina no; egresos con el mismo periodo; al cerrar,
  `guardia_desde` y `cerrada.periodo` son los del relevo. Corrida con el reloj fijado por
  libfaketime (`scripts/bd-reloj.sh`) a **06:30, 07:30, 08:45** y 21:30.
- Pruebas SQL que miraban la entrega con cosas creadas «ahora» (044, 076, 077, 093, 165, 221, 330):
  dicen lo correcto según la hora (de la guardia que se entrega antes de las 07:00 del corte; de la
  siguiente entrega después), o fechan lo creado dentro del periodo (330).
- E2E: lo que se crea para verlo en la entrega se fecha dentro de la guardia que se entrega con
  `enLaEntrega(servicio, minutos)` (`e2e/apoyo/entrega.ts`: 5 min antes de ahora o, de 07:00 a
  19:00, antes de las 05:00 del corte): salidas, entrega-correcciones, defectos-piso, fuera-de-la-
  unidad (ingresos, salida y regreso), espera-cama, entrega-clínica, salidas-bloqueo, egresos-de-
  hoy (dos egresos dentro del periodo), movimiento-limpio, medición, recorte-fotos. Ninguna prueba
  nueva se desactivó ni se omite para pasar.

**Demo.** Siembra bien bajo libfaketime a 07:02, 07:47 y 00:10 y la entrega muestra pacientes a esas
horas: 07:02 → graves 4, ingresos 11, posoperados 1, altas 1, prealtas 1, detenidos 2, fuera 2;
07:47 → igual; 00:10 → graves 4, ingresos 8, altas 1, prealtas 1, detenidos 2, fuera 2.

**Hoy en el piso.** Sin efecto: `app.hoy_en_el_piso` (sus ingresos de la guardia en curso) no se
tocó, ni `estado_entrega` cambió de reglas; la línea «Entrega de hoy» se ve igual. Solo la entrega
(y su resumen de egresos) cambió de periodo.

**Verificación de la segunda tanda (resultados reales, 2 dic ~14:00–14:45 de Mérida, es decir en el
tramo de 07:00 a 19:00 que cambia):** Supabase propio `gd-e2entrega` movido a API 58541 / base 58542
(otro proceso ocupó 58522), Postgres 16 desechable 58432.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores ni avisos |
| `npm run tipos` (y `src/tipos/bd.ts` regenerado: `periodo_de_la_entrega`) | sin errores |
| `npm run pruebas` | 906 pruebas; todas pasan (`pdf.test.tsx` agotó su tiempo con la máquina a carga ~30 por otros escritores; sola, 18/18) |
| `BASE_REF=origin/develop npm run verificar` | migraciones, frontera, secretos y aislamiento ✓ |
| `npm run formato:verificar` | en verde |
| `npm run build` | compila |
| `BD_LOCAL=e2_entrega npm run bd:todo` | 77 de 77 ✓ (incluida 331) |
| `bd-reloj.sh` suite completa a 06:30, 07:30, 08:45 y 21:30 | ✓ las cuatro (en paralelo, dos guiones de concurrencia ajenos —mensajes y auditoría— fallaron por tiempo a 06:30 y 08:45; repetidas en serie, ✓) |
| `BD_LOCAL=e2_demo npm run bd:demo:probar` | ✓ |
| `bd-reloj.sh` demo a 07:02, 07:47 y 00:10 | ✓ las tres, con pacientes en la entrega (arriba) |
| e2e completa, Chromium, `--trace off --workers=2` | **275 pasan, 0 fallan, 106 omitidas** (las mismas por diseño: capturas, mediciones, primer arranque); a las 14:45, con las que cierran corriendo |
