# u1 · Foto en la curación suelta y resultado del laboratorio especial

**Rama:** `u1-foto-curacion-y-lab-especial`, sobre `foundation` (8bbf915), con
`r1-fondo-protocolo-anular-posquirurgico` (2be36d9) ya fusionada porque entra antes a staging.
**Origen:** `docs/especificacion/origen/resultados-en-completados.md`, «Decisiones del 6 dic (u1)».
**Migración:** `0650` (renumerada de 0631: r1 ocupa 0640–0642 y entra antes).

## Lo que pidió el jefe

1. Curación suelta: «sí [puede llevar foto] pero no debe de ser obligatorio».
2. «Sí, laboratorio especial debe pedir resultado.»

## Lo que se ve

### Curación suelta

- Se cierra con **un toque**, como antes, sin hoja de por medio.
- El aviso «Resuelto» trae «Foto». En la ficha va en la barra «Sigue», junto a «Deshacer».
- Si no se tomó ahí, el detalle del completado ofrece «Agregar foto».
- La foto se ve en «Otros pendientes completados» como miniatura y en grande en el detalle (lo
  de t1).
- Las series con «pide foto en cada vuelta» no cambian: siguen con «¿Quedó hecho?» y la foto
  obligatoria.

### Laboratorio especial

- Al recabarlo se abre una hoja en forma de lista de ajustes:
  - «Resultado», texto libre: «Ej. Ferritina 480 ng/mL»;
  - «Foto del reporte», con su estado («Tomarla», «Guardando…», «Guardada»);
  - el pie: «Escribe lo que dice el reporte o tómale foto: con uno basta.»
- «Guardar resultado» se activa con cualquiera de los dos. Enter en el campo también guarda.
- «Reimprimir solicitud» o «Cerrar», y «No aplica…»/«Anular…» de r1 (0640), cada uno por su camino
  y con su motivo.
- En el modo pendientes el botón dice «Capturar resultado» (antes «Ya está»).
- El texto sale en el renglón del completado, en el detalle, en «Desde el último pase», en «Lo
  último» del pase de visita y en «Pendientes de hoy». La foto, como miniatura y «1 foto».
- Lo cerrado antes sin resultado sigue diciendo «Completado sin resultado capturado».

## Cómo se guarda (y por qué)

- **Texto:** nota de cierre de su propio pendiente (`pendientes.cierre_nota`, la misma fila, por
  id). Es lo más coherente con t1: ahí ya viven las notas del pendiente simple y de la transfusión,
  y `app.resultado_de_pendiente` ya la entrega (`nota`) a todas las lecturas. No se usó
  `pendiente_resultados`: esa tabla liga lo que vive en otra tabla (batería, valoración), y un
  texto del mismo cierre no lo necesita.
- **Foto:** `adjuntos.pendiente_id`, con el mismo camino y los mismos permisos que la vuelta de
  una serie y el pendiente simple:
  - foto recortada en PDF de una hoja (`useFotoComoPdf`);
  - `app.fn_reservar_adjunto`, subida a Storage con URL firmada y confirmación;
  - la lectura con URL firmada de 60 s y `no-store` (t1).
- **0650:**
  - `app.pendientes_con_foto('documento')` admite `curacion` y `lab_especial`. El «lugar fijo» de
    la foto (`app.fotos_de_pendientes`) no cambia.
  - El disparador `lab_especial_pide_resultado` (antes de actualizar `pendientes.estado`):
    - actúa solo al pasar de abierto a resuelto con decisión «hecho» o sin decisión;
    - exige nota no vacía o una foto ya subida y viva, del mismo servicio y la misma estancia;
    - si no, `P0001` «Escribe el resultado o toma foto del reporte para cerrarlo»
      (hint `falta_resultado`).
  - Es un disparador, como `serie_exige_foto` (0599), para no tocar `fn_decidir_pendiente` (que
    r1 parcha en 0640).
  - «No aplica» (cancelado), anular y «consulta externa» no pasan por él. El egreso que cierra todo
    deja su nota («Al egreso: …») y no se bloquea.
- Sin tablas nuevas: no hay nada que clasificar en `vaciar-pacientes.sql`.

## Archivos

- SQL:
  - `supabase/migrations/0650_foto_de_curacion_y_resultado_de_lab_especial.sql`, nuevo.
  - `supabase/tests/650_foto_de_curacion_y_resultado_de_lab_especial.sql`, nuevo.
  - `supabase/tests/135_foto_de_pendiente_lugar_fijo.sql`: la lista de `pendientes_con_foto`.
- Pantalla:
  - `src/app/(personal)/_piso/HojaLabEspecial.tsx`, nuevo.
  - `contexto.tsx`: el lab especial en recabar abre la hoja nueva; la curación ofrece «Foto»;
    «Reimprimir» en una función compartida.
  - `FotoDePendiente.tsx`: `fotoAlCompletar` y el objetivo «curacion», como documento.
  - `HistorialPendientes.tsx`: «Agregar foto» también en la curación.
  - `pendientes/ModoPendientes.tsx`: «Capturar resultado».
- **No se tocaron** `CicloPendiente.tsx`, `Ficha.tsx`, `AnularPendiente.tsx`, `MarcarPrioritario.tsx`,
  `ciclo.ts` ni `pedido.ts` (de r1). Solo se importa de `CicloPendiente.tsx`.
- Dominio: pruebas nuevas en `src/lib/dominio/censo/resultado.test.ts`.
- e2e:
  - `e2e/foto-curacion-y-lab-especial.spec.ts`, nuevo, con las capturas.
  - `e2e/cerrar-al-recabar.spec.ts`: el lab especial sale de «Ya está» y tiene su prueba.
  - `e2e/resultados-en-completados.spec.ts`: el ejemplo «sin resultado» pasa a ser una Rx de
    control (el lab especial ya no se cierra así). No se regeneraron las capturas de t1.
- Tras fusionar r1: `scripts/pruebas/verificar-aislamiento.test.mjs` esperaba 17 apariciones
  permitidas del literal de zona. r1 quitó una (`protocolo/page.tsx`) y no ajustó la prueba. Ahora
  espera 16.

## Pruebas SQL (650)

Dos unidades. Nada depende de la hora.

**Laboratorio especial:**
- Sin nota, con espacios o con el «Hecho» de un toque: no se cierra (`P0001`).
- Con una foto reservada pero sin subir tampoco.
- Con dos abiertos, el texto queda en **su** pendiente. El otro sigue abierto, sin nota.
- El texto llega a `resultado_de_pendiente`, al historial y a `pendientes_de_hoy`.
- Con solo la foto del reporte se cierra y cuenta «1 foto». La foto no se va al otro.
- «No aplica» sigue con motivo.
- «Deshacer» abre uno nuevo que también pide resultado; el cerrado no se toca.

**Curación suelta:**
- Se cierra sin foto con un toque.
- Otra se cierra y se le liga la foto después: «1 foto» y su historial la trae. La sin foto no.
- `transfundir` (no de serie) sigue sin poder ligar foto.

**Unidad vecina:**
- No ve los pendientes ni las fotos de A.
- No cierra lo de A (`P0002`) ni le liga foto (`P0002`).
- En su piso, la misma regla. En A nada cambió.

## Verificación (sobre el resultado fusionado con r1)

Stack propio de Supabase: project_id `gd_u1`, puertos 56310–56312, app en 3631. Base local
`BD_LOCAL=gd_u1`.

| Comprobación | Resultado |
|---|---|
| `npm run lint` | OK |
| `npm run tipos` | OK |
| `npm run formato:verificar` | OK |
| `npm run pruebas` | 137 de 138 archivos y 1514 de 1515 pruebas. La única falla era `verificar-aislamiento.test.mjs`, que viene de r1 (17 contra 16). Se ajustó y ese archivo pasa 18 de 18 |
| `BASE_REF=origin/develop npm run verificar` | OK: migraciones en orden, frontera, secretos, aislamiento |
| `npm run build` | OK |
| `BD_LOCAL=gd_u1 npm run bd:todo` | OK, 128 de 128 (con 640–642 de r1 y 650) |
| `scripts/bd-reloj.sh "07:02" "23:55"` | OK en las dos horas |
| `scripts/probar-vaciar.sh` | OK |
| e2e `foto-curacion-y-lab-especial`, `resultados-en-completados`, `cerrar-al-recabar` e `historial-pendientes` | 35 pasaron y 4 se omitieron (capturas sin su variable) |

Capturas (deviceScaleFactor 2) en `docs/estado/reportes/u1-capturas/`, a 390 px y escritorio, en
claro y oscuro:
- `01-especial-vacia-*`;
- `02-especial-con-resultado-*`;
- `03-curacion-foto-opcional-*`, con la barra «Sigue» y «Foto»;
- `04-completados-*`, con la miniatura y «Ferritina 480 ng/mL».

## Para que el jefe confirme

1. **La curación cerrada sin foto sigue diciendo «Completado sin resultado capturado»** en naranja
   (regla de t1). Como la foto no es obligatoria, quizá no debería decirlo. No se cambió sin
   preguntar.
2. **La foto de la curación se ofrece después del toque** (botón «Foto» del aviso, unos segundos, y
   «Agregar foto» en el detalle), no en una hoja antes de cerrar. Así cerrar sin foto sigue siendo
   un toque.
3. **También se ofrece en la vuelta de una serie sin «pide foto»**. Es opcional y no estorba.
4. **El resultado del laboratorio especial se guarda como la nota de cierre.** No queda como un
   valor numérico para la tendencia de laboratorios.
5. **Al cerrar todo al egreso** el laboratorio especial no pide resultado: el egreso deja su
   propia nota.
6. **A un laboratorio especial ya cerrado** no se le ofrece «Agregar foto» en el detalle.
