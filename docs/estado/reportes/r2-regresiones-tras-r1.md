# r2 · Regresiones tras r1: la VPA cerrada renacía sola

Rama `r2-regresiones-tras-r1`, sobre `foundation` (1baa38d, con r1, t1, v1 y c1b). Migración
**0643** (0640–0642 no se tocan). Solo datos ficticios; no se arregló ningún paciente a mano.

## Las cinco fallas de CI y su causa: una sola

| Prueba | Qué se veía |
| --- | --- |
| `modo-pendientes:123`, `:151`, `:278` | Tras hacer las tareas, nunca «al corriente» |
| `modo-pendientes:214` | En lugar de «Curación · la 310», «Pedir 3 valoraciones o interconsultas · Camas 301, 302 y 310 · A 3 pacientes solo les falta esto…» |
| `recorte-fotos:518` | Dos renglones de VPA en «Fotos de valoraciones y estudios»: la resuelta y una VPA nueva «Pendiente» |

**Causa (demostrada en SQL).** 0640 metió en `app.recalcular_estado` la regla
`app.protocolo_vpa_abierta`: en protocolo y sin VPA con resultado, si el pendiente de VPA se había
cerrado («No aplica», anulado, cancelado o «Ya está») sin capturarla, **nacía otra VPA
encadenada**. `recalcular_estado` corre con casi cualquier evento (cerrar cualquier pendiente del
paciente, capturar, marcar grave…), así que la VPA renacía al hacer otra cosa:

- En el modo pendientes, el piso de prueba arranca con lo del ingreso cerrado «No aplica». Al hacer
  la primera ambulancia, a cada paciente le renacía la VPA: el modo proponía «Pedir N valoraciones»
  y nunca llegaba «al corriente».
- En la ficha, la VPA resuelta con «Ya está» y su VPA renacida salían como dos renglones.
- Además, «No aplica» en la VPA (que el jefe dejó a cualquiera, con motivo) no servía: volvía sola.

**Veredicto: regresión** (las cinco). Nada de lo decidido por el jefe pide que un pendiente cerrado
renazca. Lo que pidió para «Completar protocolo con algo que no se captura ahí» es: «dice el motivo
con su número y da acceso directo a lo que lo resuelve». Eso ya lo cumple el juez único **sin crear
pendientes**: el semáforo dice «Falta valoración preanestésica» aunque el pendiente esté cerrado
(0598), el juicio lo trae como `falta_vpa` (el paciente no queda «Listo para programar») y la página
«Completar protocolo» captura la VPA aunque no haya pendiente abierto (el motivo lleva a
«Completar»). La reaparición era un añadido de r1, no una decisión.

Reproducción: la prueba nueva `supabase/tests/643_vpa_cerrada_no_renace.sql` corrida sobre una base
con 0640–0642 y sin 0643 falla en «al corriente» (tres VPA abiertas tras cerrar tres ambulancias);
con 0643 pasa.

## Qué cambió

| | |
| --- | --- |
| `0643_vpa_cerrada_no_renace.sql` | `app.recalcular_estado` ya no llama a `app.protocolo_vpa_abierta` (parche en sitio que falla si la definición cambió). `app.protocolo_vpa_abierta` vuelve a la regla de 0598 para datos viejos: solo da la VPA a quien está en protocolo, no operado y **nunca** tuvo una (ni pedida ni capturada); la pedida y cerrada no se repone. Solo la usa `app.vpa_faltante_del_protocolo` (sin permiso para nadie). Comentario de `app.puede_no_aplica_de` corregido. |
| Pruebas SQL | Nueva 643 (dos unidades, sin hora fija). 598, 640 y 641: la invariante «Falta VPA ⇒ hay una VPA abierta» se cambia por «la VPA no se duplica ni renace»; el caso de staging (VPA «No aplica») sigue sin estar listo y se completa capturando la VPA. |
| App | Solo un comentario en la página «Completar protocolo». No hay segundo cálculo: la página sigue leyendo el juicio de la base. |
| e2e | Las cinco de CI no se cambiaron: vuelven a pasar con el comportamiento de antes. Se ajustó una de r1, `fondo-protocolo-anular.spec.ts:184`, que afirmaba la reaparición («la base la reabre»): ahora comprueba que «Completar protocolo» pide la VPA, nunca dice «completo», no nace pendiente nuevo y el paciente sigue «Recién ingresado». |

## Lo que no cambió (reglas del jefe)

- El camino normal sigue detenido por lo que falta o está vencido (incluida la VPA sin resultado),
  por VPO/VPA «no apto» y por paciente grave (643 §3, 640).
- Los laboratorios presentes fuera de rango solo avisan (643 §3, 640).
- Un solo juez (`app.protocolo_juicio`); la app no recalcula.
- Sin backfill: las VPA que ya hubieran renacido en staging se quedan como están, con su historia.

## Para que el jefe decida (no se hizo nada)

- **VPA cerrada con «Ya está» sin resultado.** Hoy el paciente sigue con «Falta VPA» (no se sabe si
  fue apto o no apto, y «no apto» bloquea): no se vuelve a pedir ni se duplica, pero tampoco cuenta
  como hecha hasta capturar el resultado en «Completar protocolo». Si el jefe prefiere que «Ya
  está» cuente como hecha, es cambiar el semáforo (0598) con su prueba.
- La VPA que el protocolo exige sigue sin ofrecerse como «No aplica» en la pantalla («sí o sí»,
  0598). Si se marca por otra vía, el paciente queda con «Falta VPA» y sin pendiente nuevo.

## Verificación

| Paso | Resultado |
| --- | --- |
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | todo con estilo Prettier |
| `npm run pruebas` | 138 archivos, 1511 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | migraciones, frontera, secretos y aislamiento en verde (solo el aviso de huecos de siempre) |
| `npm run build` | compila |
| `bd:todo` (`BD_LOCAL=gd_r2`) | 128 pruebas, todas pasan (incluida la nueva 643) |
| `scripts/bd-reloj.sh` 2026-12-07 07:57 y 2026-12-31 23:55 | las dos en verde |
| `scripts/probar-vaciar.sh` | todo en verde |
| 643 sin 0643 (base con 0640–0642) | falla en «al corriente»: reproduce la regresión |
| e2e completa (Chromium, stack propio `gd_r2`) | **501 pasan, 1 falla, 136 omitidas** (29 min). La que falló fue `fondo-protocolo-anular:184` (la de r1 que afirmaba la reaparición); ajustada y repetida junto con sus vecinas, `modo-pendientes` completo y `recorte-fotos:518`: 12/12 pasan. Las 5 fallas de CI pasan. Sin inestables. |
