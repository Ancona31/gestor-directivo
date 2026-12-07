# h1 · La VPO se cierra con su resultado y las vueltas de una serie dicen «Hecho»

**Rama:** `h1-vpo-candado-y-series-hecho`, con `origin/foundation` fusionada al empezar (trae 0670
y 0671 de g1).
**Origen:** respuestas del jefe a las preguntas de g1 (6 dic), anotadas en
`docs/especificacion/origen/fallas-de-fondo-6-dic.md` («Respuestas del jefe a g1»).
**Migración:** `0672_vpo_se_cierra_con_su_resultado.sql`.

## Lo que pidió el jefe

1. «que vpo sea igual que la preanestesica».
2. «quita el completado sin resultado capturado donde no tenga sentido». Acordado: las vueltas de
   una serie de «otro» y «transfundir» cerradas sin foto ni nota dicen solo «Hecho»; los sueltos
   de esos tipos conservan el aviso.
3. Anotado, sin construir: «el resultado tardío ya no es necesario si el paciente se egresó del
   censo de manera definitiva»; el texto «Capturar valoración» quedó aprobado.

## Lo que se ve

### VPO

- Igual que la VPA: la hoja de la VPO solo ofrece «Apto», «Apto con recomendaciones» y «No apto»;
  en el modo pendientes el botón dice «Capturar valoración». Esto ya era así en la pantalla (la VPO
  usa la misma hoja que la VPA desde antes de g1); lo nuevo es que la base lo impone.
- Si alguien intenta cerrarla por otro camino (un toque, la hoja con nota, una nota que imita el
  egreso, solo la foto), la base responde: «La VPO se cierra con su resultado: apto, apto con
  recomendaciones o no apto».
- «No apto» no la cierra (sigue abierta para revalorar).
- Siguen cerrándola sin resultado, cada uno con su motivo: el egreso; «No aplica»; anular;
  «consulta externa»; «Sin protocolo prequirúrgico»; «se opera con riesgo» y «se operó de urgencia
  sin valoración» (decisiones del jefe del flujo de valoraciones); y anular un «No apto» cuando la
  anterior era apta.

### Vueltas de una serie

- Una vuelta de una serie de «otro» (p. ej. «Revisar glucemia capilar», diario) o de «transfundir»
  cerrada sin foto ni nota dice «Hecho» en el renglón y en el detalle, sin el aviso naranja.
- Con nota o foto dice lo suyo, como siempre.
- El pendiente suelto de «otro» o «transfundir» cerrado sin nada sigue diciendo «Completado sin
  resultado capturado».
- Las series de los demás tipos (Hb posquirúrgica, Rx de control, laboratorio especial,
  interconsulta, otra unidad…) conservan el aviso: esas sí esperan un dato.

## Cómo se guarda (y por qué)

- **0672, parte 1.** El disparador de 0670 se generalizó: `app.vpa_pide_resultado` y su disparador
  se reemplazaron por `app.valoracion_pide_resultado` (disparador `valoracion_pide_resultado`), que
  corre para `vpa` y `vpo` con las mismas tres salidas (valoración apta capturada en la misma
  operación, anulación de un «No apto» con la vigente apta, marca del egreso) y compara siempre la
  valoración con el tipo del pendiente (una VPA capturada no cierra la VPO ni al revés). Mensaje y
  pista por tipo (`falta_resultado_vpa` / `falta_resultado_vpo`); el de la VPA no cambió.
- **Particularidades de la VPO revisadas, sin cambio:** nace solo si pasa de la edad configurada
  del servicio o tiene crónicas (0598); la dan Medicina interna o Cardiología y «pasa a otro
  servicio» deja viva la misma madre; el hilo de valoración (0461–0468) solo cierra la madre con una
  valoración, «No aplica»/anulado o «se operó de urgencia» (cancelado); «Iniciar protocolo» con «ya
  tiene» pide una revaloración nueva. Ninguno de esos caminos pasaba por un «hecho» sin valoración.
- **Lo ya cerrado no se toca y nada renace.** El disparador solo mira el cierre que ocurre. Las VPO
  cerradas antes con «Ya está» siguen igual (con su aviso naranja). `app.recalcular_estado` no
  cambia: desde 0643 no crea valoraciones y la VPO de regla es idempotente por su `regla_clave`
  (comprobado en la prueba 672: se simula un cierre viejo y se recalcula; no aparece otra).
- **0672, parte 2.** `app.resultado_de_pendiente` agrega `serie: true` cuando el pendiente es la
  vuelta de una serie (`datos.serie`, escrito una vez al nacer, 0599). Sale en todas las listas de
  completados que ya leen el resultado (historial, «Desde el último pase», «Lo último» del pase,
  «Pendientes de hoy»).
- **La regla del aviso sigue en un solo lugar:** `src/lib/dominio/censo/resultado.ts`
  (`TIPOS_QUE_ESPERAN_RESULTADO` y la función nueva `esperaResultado(tipo, serie)`, que usa
  `resumenResultado`).
- Varias unidades: sin tablas nuevas; el disparador filtra cada búsqueda por el servicio de la fila.
  No hubo que tocar `supabase/demo/vaciar-pacientes.sql` (no hay tabla nueva).

## Pruebas nuevas o cambiadas

- `supabase/tests/672_vpo_y_series_hecho.sql` (nueva, dos unidades): estructura (el disparador
  viejo ya no existe, el nuevo no se concede); VPO de regla por edad rechaza «Ya está», nota, nota
  falsa «Al egreso:», solo foto y la VPA de otra operación; «No apto» la deja abierta y «Apto con
  recomendaciones» la cierra con su valoración ligada; «Apto» sin pendiente cierra la abierta; «No
  aplica», «consulta externa» y «Sin protocolo»; anular un «No apto»; el egreso; lo cerrado antes no
  renace al recalcular; la VPA sigue con su candado; `serie: true` en la vuelta de «otro» y
  «transfundir» (también en el historial) y no en el suelto; la vecina no ve ni toca.
- `670_vpa_y_resultado_agregado.sql`: el nombre del disparador y la sección «La VPO no cambia» ahora
  comprueba que la VPO se rechaza con «Ya está» y se cierra con su valoración.
- `643_vpa_cerrada_no_renace.sql`: apaga el disparador nuevo para simular el cierre viejo.
- `136_historial_de_pendientes.sql`: cerraba la VPO con «Ya está» para luego deshacerla; ahora la
  cierra con «consulta externa» (sigue probando que el deshecho deja una sola fila).
- `src/lib/dominio/censo/resultado.test.ts`: vueltas de «otro» y «transfundir» sin nada → «Hecho»;
  sueltos con aviso; otras series con aviso; con nota o foto, lo suyo; lectura del booleano.
- `e2e/vpo-candado-y-series-hecho.spec.ts` (nueva): la base rechaza «Ya está» en la VPO, la hoja
  dice «¿Cómo salió la valoración preoperatoria?» sin «Ya está» y «Apto» la cierra; en los
  completados, las vueltas de «otro» y «transfundir» sin naranja y el «otro» suelto con él.
- Ninguna e2e existente cerraba la VPO con «Ya está».

## Verificación

Con stack propio (`BD_LOCAL=gd_h1`, proyecto `gd_h1`, puertos 56730–56732, app en 3681, reloj en
56745).

| Paso | Resultado |
| --- | --- |
| `npm run lint` | sin avisos |
| `npm run tipos` | sin errores (`tipos:bd:verificar`: `src/tipos/bd.ts` al día, sin cambios) |
| `npm run formato:verificar` | todo con el estilo de Prettier |
| `npm run pruebas` | 140 archivos, 1544 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden, frontera, secretos y aislamiento en verde |
| `npm run build` | compila |
| `BD_LOCAL=gd_h1 npm run bd:todo` | 132 en verde, ninguna falla (incluye 672 y las de concurrencia) |
| `scripts/bd-reloj.sh "07:02" "23:55"` | las dos horas en verde |
| `scripts/probar-vaciar.sh` | no aplica: no hay tabla nueva |
| e2e completa (`--trace off`) | 652: **513 pasan, 137 omitidas, 2 fallan** (55.5 min) |

Las dos fallas no tocan nada de h1:

- `e2e/fuera-cama.spec.ts:153` (deshacer la salida con la cama ya ocupada): sola pasó 3 de 3.
  **Intermitente** bajo la carga de la suite completa.
- `e2e/pase-de-visita.spec.ts:323` («1280 jefe: lista y tarjeta grande…»): sola falló 2 de 6
  veces, siempre en el mismo punto: no aparecen las opciones del jefe (`[data-opciones-jefe]`) en
  «Agregar pendiente» de la ficha. **Intermitente también corrida sola**; es la ficha del jefe, no
  las valoraciones ni el resultado de los completados. No se cambió; conviene revisarla aparte.

La e2e nueva (`vpo-candado-y-series-hecho`) y la de g1 (`decisiones-vpa-curacion-lab`) pasaron
dentro de la suite y solas. Las capturas que regeneran algunas pruebas e2e (`docs/capturas/m1-*`,
`m2-*` y `docs/estado/reportes/{f1,t1,u1}-capturas`) se devolvieron a su versión;
`supabase/config.toml` se restauró, `.env.local` se borró y el stack se detuvo.

## Otros casos donde el aviso naranja podría no tener sentido (no se cambiaron)

Para que el jefe decida; quedan como estaban:

1. **«Actualizar indicaciones: …»** que nace del hilo de una valoración (lo que pidió medicina
   interna o anestesia). Es un pendiente «otro» suelto; si se cierra con un toque sin nota dice
   «Completado sin resultado capturado», aunque actualizar indicaciones no trae dato que capturar.
2. **Lo que pide una valoración con texto libre («Otro»)**, también «otro» suelto: mismo caso que
   el anterior.

## Para que el jefe confirme

1. La VPO quedó exactamente como la VPA, también en lo que **sí** la cierra sin resultado: egreso,
   «No aplica», anular, consulta externa, «Sin protocolo», «se opera con riesgo» y «se operó de
   urgencia sin valoración». ¿Bien?
2. Las VPO que ya se habían cerrado con «Ya está» se quedan así, con su aviso naranja (no se
   reabren ni se piden de nuevo). ¿Bien?
3. Solo las vueltas de series de «otro» y «transfundir» dejaron el aviso. ¿Quitarlo también en
   alguno de los dos casos de arriba?
