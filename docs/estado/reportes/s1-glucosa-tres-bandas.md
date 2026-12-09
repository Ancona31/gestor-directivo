# s1 · Glucosa en tres bandas

Rama local `s1-glucosa-tres-bandas`, sale de `origin/foundation`. Sin push ni PR. Migración
`0711_glucosa_tres_bandas.sql`. Datos ficticios. Nada de PHEDS ni de otros sistemas del IMSS.

**Origen:** decisión de Ángel del 9 dic (un paciente con glucosa 86 salía marcado como baja con el
normal 100–180 de 0710). Registrada en `docs/especificacion/origen/historico-de-laboratorios.md`
(decisión 1, que sustituye a la anterior).

## La regla

| Glucosa (mg/dL) | Banda | Color | Efecto |
|---|---|---|---|
| menor de 60 | hipoglucemia | rojo | se marca; no toca semáforo, protocolo ni pendientes |
| 60–125 | normal (extremos incluidos) | verde (banda) / sin color | — |
| 126–190 | alerta | amarillo | se marca; no bloquea cirugía ni genera pendiente |
| mayor de 190 | descontrol metabólico | rojo | no operable (semáforo rojo, como antes con 200) |

Dos números editables por el jefe en Jefatura → Servicio → «Rangos de laboratorio»: el **normal**
(60–125, el rango de la glucosa: su mínimo es el corte de la hipoglucemia y su máximo el principio
del amarillo) y el **corte de no operable** (190). El rojo de arriba de la gráfica y el «no operable»
son el mismo número: no hay un tercero que se pueda desalinear. El máximo del normal siempre va
debajo del corte (lo exigen las dos funciones del jefe y la pantalla; la lectura lo garantiza).
«Restaurar valores de fábrica» deja 60–125 y 190.

## Qué cambió

**Base (0711):**

- `app.censo_valores_de_fabrica`: `glucosa_no_operable` 190 (antes 200) y dos claves de solo
  lectura, `glucosa_normal_min` / `glucosa_normal_max`, que `app.config_censo` resuelve desde el
  rango de la glucosa (`app.glucosa_normal(servicio)`). Así todo lo que lee la configuración del
  censo (alertas del censo y de la ficha, ingreso, protocolo, resultado de un pendiente, censo
  congelado) ve el mismo normal que la gráfica.
- `app.labs_de_fabrica`: glucosa 60–125. `app.config_labs` toma el rango de la glucosa de
  `app.config_censo` (una sola lectura de verdad).
- `app.fn_configurar_rango_lab`: la glucosa lleva mínimo y máximo, y el máximo debajo del corte.
  `app.fn_configurar_corte_lab`: el corte de no operable va arriba del máximo del normal.
- `app.bateria_resultado_json`: la glucosa está «fuera» si es hipoglucemia o descontrol, y lleva
  `alerta` en la banda amarilla.
- Datos, servicio por servicio (`app.glucosa_de_fabrica_al_dia`, interna): ver «Decisiones».
- Funciones nuevas en la lista blanca de `999_guardas_globales.sql`; tipos regenerados
  (`src/tipos/bd.ts`).
- El semáforo SQL no cambió de forma: sigue siendo «glucosa > corte»; el corte vale 190.

**App:**

- `src/lib/dominio/glucosa.ts` (nuevo): bandas, textos y avisos, con los límites del servicio.
- Reglas del censo (`reglas.ts`): alerta `glucosa_alerta` (amarilla) e `hipoglucemia` (roja);
  `glucosa_no_operable` dice «Glucosa mayor de 190: descontrol metabólico, no operable».
- Dónde se pinta el amarillo:
  - **Gráfica** del histórico: banda amarilla «Alerta» sobre la verde, punto en rombo ámbar,
    lectura «↑ alerta», leyenda «Alerta» y «En alerta», minigráfica con la banda.
  - **Tabla** del histórico: celda en ámbar, rango «60–125 · alerta hasta 190».
  - **Hoja impresa** del histórico: rojo en negritas, alerta subrayada sin negritas (se distingue
    en blanco y negro) y una nota que lo explica cuando hay glucosa.
  - **Mosaicos de la ficha** y su renglón de avisos; **columna «Laboratorios» del censo**: vienen
    de las alertas del censo, ya distinguían amarillo.
  - **Censo impreso**: ↑ en ámbar sin negritas para la alerta; ▲/▼ en negritas para el rojo.
  - **Tarjeta del pase**: casilla amarilla (`data-alerta`), «en alerta» en su etiqueta.
  - **Captura** (batería de la ficha, ingreso y protocolo) y **resultado de un pendiente**:
    «Mayor de 125 · alerta, no bloquea» en ámbar.
- Jefatura → «Rangos de laboratorio»: el corte se llama «Glucosa: descontrol, no operable»; el
  editor explica las tres bandas y valida lo mismo que la base.
- `laboratorios.ts` (fuera de rango del ingreso): glucosa < 60 o > 190.
- Textos que decían 200: `semaforo.ts` (comentario), demos de `/muestra`,
  `docs/especificacion/censo.md`, comentario de `e2e/capturas-ingreso.spec.ts`.

## Decisiones para que el jefe confirme

1. **El normal es el rango de la glucosa y el amarillo va de su máximo al corte.** Dos números, no
   tres. El máximo del normal debe quedar estrictamente debajo del corte; si no, la base lo rechaza.
2. **La glucosa lleva siempre mínimo y máximo** (los demás laboratorios pueden tener solo uno).
3. **Servicios con valores viejos:** quien tenía guardado el corte 200 (el de fábrica viejo) pasa a
   190; quien tenía guardado 100–180 pasa a 60–125. **Lo personalizado se queda:** un corte distinto
   de 200 sigue igual (es una decisión del jefe sobre cuándo no operar); un rango distinto de
   100–180 se queda solo si tiene mínimo y máximo y su máximo queda debajo del corte; si no, vuelve
   al de fábrica. En una base nueva no hay ninguno personalizado; staging y producción no los
   revisé.
4. **Hipoglucemia y alerta no tocan semáforo, protocolo ni pendientes.** La hipoglucemia es roja
   pero no «no operable» (Ángel solo dijo no operable para > 190).
5. **El pase ahora usa los cortes del servicio** para Hb, TP, plaquetas y glucosa (antes los de
   fábrica, aunque el jefe los cambiara). La TSH en el pase sigue igual.
6. **Censo impreso:** la glucosa sigue la configuración del servicio; ↑ ámbar sin negritas para la
   alerta. No agregué leyenda nueva al censo impreso.
7. **Censos congelados (0680):** no se reescriben; al abrirlos se pintan con las reglas de hoy sobre
   los datos guardados (las copias viejas sin configuración toman la de fábrica nueva).
8. **Sin línea de hipoglucemia** en la gráfica: el borde de abajo de la banda verde la marca. La
   línea punteada de arriba dice «Descontrol, no operable 190».
9. Solo la glucosa: los demás laboratorios siguen con dos estados.

## Capturas

`docs/capturas/s1-glucosa-tres-bandas/` (paciente ficticio con glucosas 86 → 195 → 150):
`01-ficha-390.png`, `01-ficha-1440.png`, `02-grafica-390.png`, `02-grafica-1440.png`,
`03-pase-390.png`, `03-pase-1440.png`. Se regeneran con
`CAPTURAS_S1=1 npx playwright test e2e/glucosa-tres-bandas.spec.ts`.

## Pruebas nuevas o cambiadas

- Unitarias: `glucosa.test.ts` (bordes 59, 60, 125, 126, 190, 191; 86 normal; decimales; límites
  del servicio) y ajustes en reglas, semáforo, motivos del protocolo, flujo de ingreso, histórico,
  pase, resultado y laboratorios.
- SQL: `711_glucosa_tres_bandas.sql` (dos unidades: la vecina no ve ni cambia nada; bordes;
  semáforo 190/191/59; validaciones del jefe; restaurar; ajuste de datos viejos), `710` y `040`
  al día, `999` con las funciones nuevas.
- E2E: `glucosa-tres-bandas.spec.ts` (86 normal; 150 amarilla en ficha, pase y gráfica; 195 roja y
  no operable; 390 y 1440 px; las tomas son relativas a «ahora») y `historico-de-laboratorios.spec.ts`
  al día (el jefe ya no puede subir el normal arriba del corte; ahora lo baja a 60–160).

## Verificación

Corrida el 9 dic, con la base local propia (`gd_s1`) y un stack de Supabase propio (puertos
54730–54732, `project_id` temporal `gd-s1`).

| Comando | Resultado |
|---|---|
| `npm run lint` | ✓ sin avisos |
| `npm run tipos` | ✓ |
| `npm run formato:verificar` | ✓ (181 archivos contra `origin/develop`) |
| `npm run pruebas` | ✓ 148 archivos, 1636 pruebas |
| `BASE_REF=origin/develop npm run verificar` | ✓ migraciones, frontera, secretos, aislamiento |
| `npm run build` | ✓ |
| `BD_LOCAL=gd_s1 npm run bd:todo` | ✓ 139 de 139 (la primera corrida falló en `999_guardas_globales`: faltaban las funciones nuevas en la lista blanca; corregido) |
| `scripts/bd-reloj.sh "07:02" "23:55"` | ✓ las dos horas, 139 de 139 cada una |
| `npm run supabase:local` + `reiniciar` + `npm run supabase:probar` | ✓ 139 de 139 |
| `npm run tipos:bd:verificar` | ✓ (después de `npm run tipos:bd`: 4 funciones nuevas en `bd.ts`) |
| `npx playwright test --trace off` (completa) | 537 pasan, 140 omitidas, **5 fallan** (ajenas, abajo) |
| `e2e/glucosa-tres-bandas` + `e2e/historico-de-laboratorios` | ✓ 6 de 6 (1 omitida: capturas de r3) |

**Fallas ajenas:** 5 de `e2e/residentes-guardias.spec.ts` (entrega de guardia: «Guardia B entrega
a Guardia A» contra «Guardia A entrega a Guardia B», etc.). Dependen de la hora: la corrida fue a
las 05:50 de Mérida, dentro de la ventana de cierre de la entrega (05:00–07:00), y vuelven a fallar
igual corridas solas. No tocan laboratorios ni archivos de esta rama.
