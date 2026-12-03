# Integración · estados automáticos (l1) y censo impreso centrado (j1) sobre i1 + k1

Rama local `integracion-estados`, desde `origin/foundation` (`03707e7`: ya trae «Pendientes con
ciclo» —i1, 0400–0401— y «Espera cama» —k1, 0410—). Fusiones con `git merge --no-ff`:

| Commit | Qué |
|---|---|
| `198db03` | Fusión de `l1-estado-en-protocolo` (`6011cba`, 0420–0422) |
| `1f1b4a6` | Fusión de `j1-censo-impreso-centrado` (`8e5b335`, 0430) |
| `1aa6fd0` | Costuras: prueba SQL 423, prueba de impreso «espera cama × completar protocolo», pruebas de j1 al día con k1, texto del modal |
| `b20b06c` | E2E del modal de impresión determinista (causa real abajo) |
| `04a4882` | Capturas con la demo y e2e del jefe |
| (último) | Este reporte |

Sin push ni PR. Ninguna migración editada; **no hizo falta migración de costura 0423** (abajo).
Solo datos ficticios.

## Cruces de texto (resueltos conservando los dos lados)

| Archivo | l1 | i1 / k1 | Resultado |
|---|---|---|---|
| `_piso/Ficha.tsx` | Línea del estado en texto (sin enlace «Cambiar»), «Alta voluntaria» en «Más», enlaces bajo «Egresar» | i1: «Programado · jueves 3 de diciembre» (`textoEstadoConFecha`) | `<p data-estado-ficha>` de l1 con el texto con fecha de i1. Acciones de pendientes («Asignar», «Otro»), «Asignar cama» y textos de cama entraron sin cruce |
| `censo/Censo.tsx` | Chip sin enlace, `ORDEN_ESTADO`/grupos desde `vista.ts` | i1: chip con fecha de cirugía | `ChipEstado` sin enlace y con `cirugia`. La celda «Espera cama» y `valorOrden("cama")` (vacío = al final) de k1 viven en `vista.ts` y entraron solos |
| `ChipEstado.tsx` | `corto` («En protocolo»), `EstadoVisible` | i1: `cirugia` | Ambas props; con `cirugia` arma «Programado · mañana» sobre la etiqueta (corta o larga) |
| `TarjetaEntrega.tsx` | chip `corto` | i1: chip con fecha | `corto` y `cirugia` juntos |
| `Aterrizaje.tsx` | `estado: EstadoVisible` | k1: `espera` («Espera cama · Recuperación») | Los dos campos |
| `PaginaSalida.tsx` | importa `PENDIENTES_PROTOCOLO`, `protocoloPendiente` | k1 cambió `lugarEspera` → `dondeEspera` | Imports de ambos (sin el `lugarEspera` que ya no se usa) |
| `999_guardas_globales.sql` | 0421/0422 | 0401 | Las dos listas blancas (y j1 añadió las suyas de 0430 sin cruce) |
| `src/tipos/bd.ts` | — | — | **Regenerado** con `supabase gen types` 3.4.0 (public y app) contra el Supabase local con 0001–0430; tras la fusión de j1 la fusión de texto ya coincidía byte a byte con el generador. `tipos:bd:verificar` ✓ sobre base recién reiniciada |

La fusión de j1 no tuvo cruces de texto. Los de comportamiento sí (abajo).

## Lecturas SQL que redefinen las mismas funciones

| Migración | Funciones que cambia |
|---|---|
| 0401 (i1) | `fn_emitir_formato`, `fn_decidir_pendiente`, `fn_deshacer_pendiente`, `fn_pendiente_solicitar`, `fn_asignar_pendiente`, `pendientes_con_foto`, `grupo_pendiente`… |
| 0410 (k1) | `espera_cama_json`, `fn_espera_cama`, `llegada_urgencias*`, `ocupacion_*`, `sincronizar_espera_cama`; por reemplazo de texto: `ultimo_hecho_de_estancia`, `guardar_foto_ocupacion`, `fn_datos_formato`, `egresos_entre` |
| 0420–0422 (l1) | Por reemplazo de texto con guarda (falla si el texto esperado no está): `censo_valores_de_fabrica`, `rango_bandera_censo`, `censo_filas`, `hoy_en_el_piso`, `entrega_de_guardia`, `fn_actualizacion_diaria`; completas: `fn_cambiar_estado`, `fn_anular_actualizacion`; nuevas: candado y estado vigente |
| 0430 (j1) | `fn_impreso_censo` y funciones nuevas de filas |

**Ninguna función la redefinen dos ramas.** Las de l1 se escriben sobre la definición viva
(`pg_get_functiondef` + `replace`) y comprueban que encontraron el texto, así que conservan lo que
hayan hecho antes 0401/0410. Por eso no hizo falta 0423. Comprobado aplicando 0420–0430 encima de
0001–0410 con la demo sembrada (abajo): las guardas no saltaron y las lecturas responden.

## Costuras de comportamiento

| | Qué | Cómo quedó | Dónde se prueba |
|---|---|---|---|
| a | Candado de alta × pendientes en «recabar» (i1) | `app.protocolo_pendiente` cuenta el pendiente en cualquier tiempo: con la Rx de la lesión **impresa (folio)** y los laboratorios entregados sin imprimir, «alta demorada» y «Ya puede irse» se niegan. «Se va sin operarse» los cierra como `no_aplica` con su nota; la solicitud impresa queda registrada (el papel ya salió). «Deshacer» los reabre **todavía en «recabar»**, con la misma hoja, folio y «desde» (el disparador `solicitud_sigue` de 0401 sobre la reapertura encadenada de 0421) | `supabase/tests/423_costuras_estados.sql` §a |
| b | «Espera cama» (k1) con protocolo incompleto ≥ 12 h | Se guarda `recien_ingresado` y se ve «Completar protocolo» en ficha, censo e impreso. En el impreso por grupos sigue en **«Esperando cama»**, con el texto «Completar protocolo»; en «Como en pantalla» por cama (asc y desc) va al final. El candado le aplica igual | `impreso.test.ts` («costura l1 × k1 × j1»), 423 §b, capturas `*-05` |
| c | Jefe | Sin «Cambiar estado a mano» (la base se lo niega igual que a todos: `fn_cambiar_estado` a listo para alta / prealta → P0001; a listo para programar → 22023), ve «Alta voluntaria» en «Más» y su toque principal en el renglón sigue siendo **«Asignar»** (relleno); «Completarlo yo», secundario | 423 §c; e2e `pendientes-con-ciclo` «jefe» (se añadió la parte de estados) |
| d | Médico de base | No completa pendientes (0401: 42501 «asígnalo a un residente»). El candado le aplica igual: «Ya puede irse» y «alta demorada» con el protocolo abierto → mismo P0001. **Sí puede elegir «¿por qué se va sin operarse?»** (`fn_se_va_sin_operarse` no pasa por `exigir_quien_completa`): se trató como decisión clínica, igual que el egreso, que también cierra pendientes. Los pendientes quedan cerrados a su nombre. Ver pregunta 1 abajo | 423 §d; e2e de l1 «médico de base: tampoco hay Cambiar estado a mano» |
| e | Demo | l1 no cambió la siembra ni `retirar.sql` (estado derivado al leer); j1 tampoco. **Se queda `corrida=6`** (la de foundation). `retirar.sql` verificado en `bd:demo:probar` (deja solo lo del jefe y 999 en verde) | `bd:demo:probar`, reloj |
| f | j1 × k1 en el impreso | «Esperando cama» (k1) y la marca PRIORITARIO sin altura (i1) conviven con los márgenes, la cabecera y `porGrupos` de j1. «Como en pantalla» usa `aplicarPresentacion`/`valorOrden`, así que hereda la espera al final (k1) y el orden por estado con «Completar protocolo» (l1). Las pruebas de j1 esperaban «En espera de cama · 5» y sembraban esperas con `ubicacion` (forma de antes de 0410): se pusieron al día; `censo-papel.test.tsx` ahora cuenta «REC»/«Espera» como palabra de cama (como hizo k1 en `censo-estilos`). La ayuda del modal dice «esperando cama» | `impreso.test.ts`, `censo-papel.test.tsx`, `censo-estilos.test.tsx` |

## La e2e intermitente del modal de impresión

**Causa real:** no es una doble petición de la app (el modal no pide desde efectos: pide al abrir y
en cada cambio, y aborta la anterior). Es la prueba: su `ctx.route` reenvía con `ruta.fetch()`, que
lleva la petición al servidor **aunque el navegador ya la haya cancelado**. Al tocar «Escala de
grises» y «Grande» seguidos, la de «grises» se cancela en la página pero sigue en el servidor; con
la máquina cargada termina **después** de la de «grande». Eso rompía dos cosas: el conteo
(«4 en vez de 3», que j1 ya arregló esperando a que no quede ninguna en camino) y, en la versión con
el endurecimiento de j1, `servidos.at(-1)` (la última en llegar) ya no era la de «grande»: falló 2 de
30 en la primera tanda de 10 repeticiones con 4 trabajadores.

**Arreglo (una sola solución, en la prueba):** se conserva el `enCamino` de j1 y la espera de
«grande» busca entre lo servido la petición con esas opciones en lugar de mirar la última en llegar
(`e2e/censo-impreso.spec.ts`, comentario en el sitio). **El código del modal no se tocó** salvo una
palabra de la ayuda («esperando cama»). Resultado: `censo-impreso.spec.ts` ×10 con 4 trabajadores
60/60, y `censo-impreso.spec.ts` + `censo-impreso-papel.spec.ts` ×10 con 6 trabajadores 80/80 (10
omitidas: WebKit en el papel, como siempre).

**Para quien siga con el modal (j1 o posterior):** el cambio es solo en la prueba; si se cambia la
secuencia de toques del «dos toques», mantener «buscar por opciones» y «esperar `enCamino = 0`
antes de contar».

## Verificación (sobre el árbol final, resultados reales)

Entorno propio: Postgres 16 en `/tmp/pg-integestados` (puerto 57610; bases `integ_estados`,
`integ_staging`, `integ_demoprueba`); Supabase local con Storage en el scratchpad (`sb/`, proyecto
`integ-estados`, API 57621, base 57622); app de e2e en 3761; reloj en 57650+.

| Comando | Resultado |
|---|---|
| `npm run lint` | ✓ sin errores |
| `npm run tipos` | ✓ |
| `npm run pruebas` | ✓ 102 archivos, **1062 pruebas** |
| `BASE_REF=origin/develop npm run verificar` | ✓ migraciones en orden (0420–0422, 0430 tras 0410; solo el aviso de huecos de siempre), frontera, secretos, aislamiento (ningún `America/Merida` nuevo) |
| `npm run formato:verificar` | ✓ |
| `npm run build` | ✓ |
| `BD_LOCAL=integ_estados npm run bd:todo` | ✓ **92/92** (incluye 421, 422, 423 nueva, 430, 401, 410, 230, 999) |
| `supabase:probar` sobre base recién reiniciada | ✓ **92/92**; `tipos:bd:verificar` ✓ |
| Como staging: 0001–0410 + demo sembrada (corrida 6), luego 0420–0430 | aplican limpio; estados guardados idénticos antes y después (22 recién, 10 listos, 2 programados, 7 en evolución, 1 prealta, 1 listo, 1 alta demorada) e historial 78 → 78 (ninguna estancia de la demo tenía el defecto que 0422 §5 corrige); lecturas sin error (censo 179 ms, Hoy 59 ms, entrega 47 ms, solicitudes 0.6 ms); resiembra encima idempotente; 999, 230, 360, 401, 410, 421, 422, 423, 430 ✓ |
| `bd:demo:probar` | ✓ (siembra, idempotencia, conteos, 999, 230 sobre la demo, corrida nueva, retirar) |
| `bd-reloj.sh` demo a 07:02, 07:47, 00:10 (en paralelo) | ✓ ✓ ✓ |
| e2e completa Chromium (`--trace off`, 3 trabajadores) | ✓ **319 pasan, 0 fallan**, 130 omitidas (capturas por su variable, WebKit/condiciones; 14.1 min) |
| `censo-impreso.spec.ts` ×10 | 60/60 (y con el de papel ×10, 6 trabajadores: 80/80) |

Antes de esta corrida final, una e2e completa intermedia dio 318 ✓ y 1 ✗: la parte nueva de la
prueba del jefe cerraba la ficha con Esc (el Esc cierra la ficha, no solo «Más»); se corrigió
abriendo la ficha de nuevo y pasó 3/3.

## Capturas (`docs/capturas/integracion-estados/`, con la demo, Chromium completo, claro)

Se regeneran con `PW_CHROMIUM=/opt/pw-browsers/chromium CAPTURAS_INTEG_ESTADOS=1 npx playwright
test e2e/capturas-integracion-estados.spec.ts` sobre un Supabase local con `demo.sh simular` y
`sembrar`. Revisadas una por una.

- `390-01-censo-estados` (página completa: Graves, Esperando cama, Recién ingresados, **Completar
  protocolo**, Listos para programar, Programados, En evolución, Prealta, Listo para alta, **Alta
  demorada**) y `1280-01-censo-estados` (tabla por estado, chip sin enlace).
- `*-02-ficha-completar-protocolo`: la línea del estado en texto, sin «Cambiar».
- `*-03-ficha-mas-alta-voluntaria`: «Más» abierto, sin «Cambiar estado a mano», con «Alta voluntaria».
- `*-04-candado-sin-operarse`: egreso «Alta» con el protocolo abierto → «¿Por qué se va sin operarse?».
- `*-05-ficha-espera-cama-completar-protocolo`: «Espera cama · Urgencias · Camilla 4», «Asignar
  cama» y «Completar protocolo · faltan 6».
- `1280-06-modal-impreso-por-grupos`: vista previa, aviso «Papel: Carta horizontal…», Papel, Filas.
- `1280-07-modal-impreso-como-en-pantalla`.
- `pdf-como-en-pantalla-por-cama-{1,2}`: una lista «Por cama · 44», quienes esperan cama al final
  con «Completar protocolo», «Listo para alta, demorado». `pdf-por-grupos-{1,2,3}`: los grupos con
  «Esperando cama».
- `l1/`: las capturas de l1 que solo estaban en el scratchpad (censo con tres estados, filtro por
  estado, ficha, «Más», candado).

## Qué probar (en lenguaje llano)

**Censo (teléfono y escritorio)**
- Un paciente que ingresó hace menos de 12 h dice «Recién ingresado»; el mismo, pasadas 12 h y sin
  su protocolo completo, dice «Completar protocolo» (amarillo). Con todo completo y apto, «Listo
  para programar».
- Tocar el estado ya no abre nada: el estado cambia solo.
- En el teléfono, los grupos van en orden: recién, completar protocolo, listos, programados, en
  evolución, prealta, listo para alta, alta demorada; «Esperando cama» aparte, arriba.
- Ordenar por cama: quienes esperan cama (URG, REC) quedan al final en los dos sentidos.

**Ficha**
- La línea del estado solo se lee. En «Más»: «Alta voluntaria» (lleva al egreso con ese tipo) y ya
  no «Cambiar estado a mano». Con cualquier rol: residente, médico de base, jefe.
- Paciente en «Espera cama» con protocolo pendiente de más de 12 h: arriba «Espera cama ·
  Urgencias», «Asignar cama», y el botón azul «Completar protocolo · faltan N».
- El jefe: en un pendiente, lo principal es «Asignar»; «Completarlo yo» va aparte.

**Salidas**
- Egresar con «Alta» a quien no se ha operado y tiene protocolo pendiente: pregunta «¿Por qué se va
  sin operarse?». Con «Manejo conservador» cierra el protocolo como «ya no aplica».
- Con una solicitud ya impresa (p. ej. la radiografía en «Recabar»), cerrar así y luego «Deshacer»:
  la radiografía vuelve en «Recabar» con el mismo folio.
- Médico de base: «Ya puede irse» con el protocolo abierto también pregunta el motivo; no puede
  palomear pendientes (los asigna).
- Listo para alta por más de 24 h sin irse: «Alta demorada» sin que nadie la ponga.

**Censo impreso (modal «Imprimir censo»)**
- Papel: Carta (de fábrica), A4 u Oficio; el PDF sale del tamaño elegido.
- En escritorio con vista previa, el aviso amarillo dice qué dejar en el diálogo del navegador
  (Tamaño del papel = el elegido, Escala = Predeterminado). «Entendido, no volver a mostrar» lo
  quita en ese navegador; cambiar de papel lo vuelve a mostrar.
- Filas: «Por grupos» (graves, en piso, otro servicio, **esperando cama**, fuera) o «Como en
  pantalla» (una lista en el mismo orden de tu tabla, con «#»). «Mi vista» abre en «Como en
  pantalla»; la oficial en «Por grupos»; se recuerda por persona y pestaña.
- En el papel: «Completar protocolo», «Listo para alta, demorado» y la celda de cama «URG / REC»;
  imprimir en Carta con Escala Predeterminado: márgenes iguales en los cuatro lados.

## Problemas vistos

1. **Mensaje de l1 (0422):** pedir «prealta» a mano responde «El estado ya no se cambia a mano:
   «listo para alta» nace de…» (dice «listo para alta» también para prealta). Es solo texto y la
   función se niega bien; no se cambió para no tocar una migración de otra rama sin pedirlo (0422
   aún no está en staging, se puede ajustar en una migración siguiente si se quiere).
2. Pruebas de j1 escritas antes de k1 (esperas con `ubicacion`, «En espera de cama») pasaban o
   fallaban por motivos equivocados tras la fusión: corregidas (arriba).
3. El modal en el «headless shell» (sin visor) no muestra el aviso de papel: es lo esperado (solo
   aparece cuando hay diálogo de impresión); las capturas se tomaron con Chromium completo.

## Preguntas abiertas

De esta integración:
1. **Médico de base y «¿por qué se va sin operarse?»:** hoy puede elegir el motivo (cierra el
   protocolo a su nombre), aunque no puede completar pendientes uno por uno. ¿Correcto, o también
   esto lo deja al residente?

De l1 (sin cambio):
2. ¿12 h transcurridas, o «al empezar el día siguiente» (corte de las 07:00)?
3. Más de 12 h con el protocolo completo pero no operable (semáforo rojo) se ve «Completar
   protocolo» con «Resolver lo que impide operar». ¿Otro nombre?
4. ¿Ajustar las 12 h (y las 24 h de la alta demorada) desde Configuración › Servicio?
5. Pacientes en evolución puestos a mano antes de hoy con protocolo pendiente y sin operar: ¿se
   regresan a «Completar protocolo»?
6. «¿No puede irse aún?» antes de las 24 h guarda alta demorada en ese momento: ¿así, o la causa se
   anota y el estado espera a las 24 h?
