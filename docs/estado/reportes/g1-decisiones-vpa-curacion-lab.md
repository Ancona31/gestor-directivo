# g1 · Decisiones del jefe: la VPA con su resultado, la curación «Hecho» y el resultado tardío del laboratorio especial

**Rama:** `g1-decisiones-vpa-curacion-lab`, sobre `foundation`, con `integra-3` (4032a28: u1, f1 y
b1) fusionada antes de empezar.
**Origen:** entrevista con el jefe del 6 dic en la noche, anotada textual en
`docs/especificacion/origen/fallas-de-fondo-6-dic.md` («Decisiones de la noche del 6 dic»),
`resultados-en-completados.md` («Decisiones del 6 dic, noche (g1)») y `evolucion-de-fotos.md`.
**Migraciones:** `0670` (la VPA se cierra con su resultado) y `0671` (resultado agregado al
laboratorio especial).

## Lo que pidió el jefe

1. «La VPA ya no se puede cerrar con "Ya está"; solo capturando su resultado.»
2. La curación cerrada sin foto dice solo «Hecho»: nada de «Completado sin resultado capturado».
3. Al laboratorio especial ya cerrado se le puede agregar el resultado (texto y/o foto del reporte)
   desde su detalle, quedando quién y cuándo.

Confirmado y sin cambios (solo se anotó): la VPA sigue obligatoria y sin «No aplica» (el caso raro
va por «Programar sin protocolo / de urgencia»); el espacio de fotos crece por servicio, no por
paciente; el resultado del laboratorio especial es texto del pendiente, no de la pestaña de
laboratorios; al egreso el laboratorio especial se cierra sin pedir resultado; «Desde el último
pase» se queda como está.

## Lo que se ve

### VPA

- La hoja de la VPA ya no tiene «Ya está»: solo «Apto», «Apto con recomendaciones» y «No apto»
  (la hoja de valoración que ya existía).
- En el modo pendientes el botón dice «Capturar valoración» (antes «Ya está») y abre esa misma
  hoja.
- «No apto» no la cierra (sigue abierta para revalorar), como antes.
- Si alguien intenta cerrarla por otro camino (un toque, cierre en lote, nota en la hoja, solo
  la foto), la base responde: «La VPA se cierra con su resultado: apto, apto con recomendaciones o
  no apto».
- Siguen cerrándola sin resultado, como pidió el jefe: el egreso; «No aplica» / anular, cada uno
  con su motivo; «consulta externa»; y anular un «No apto» cuando la valoración anterior era apta.

### Curación

- La curación suelta y las vueltas de una serie que no piden foto, cerradas sin foto, dicen
  «Hecho» en el renglón y en el detalle. Sin aviso naranja.
- La regla vive en un solo lugar (`TIPOS_QUE_ESPERAN_RESULTADO` en
  `src/lib/dominio/censo/resultado.ts`, el mismo de t1): se quitó «curación» de la lista.

### Laboratorio especial cerrado

- En el detalle de un laboratorio especial cerrado aparece «Agregar resultado» (relleno si no
  tiene resultado; gris si ya tiene y se quiere añadir otro).
- Abre la misma hoja de u1, titulada «Agregar resultado», con «Resultado» (texto) y «Foto del
  reporte». El pie: «… Queda con tu nombre y la hora; el cierre no se cambia.»
- Al guardar: aviso «Resultado agregado». El texto sale en el renglón (ya sin naranja) y en el
  detalle, bajo «Agregado después», con la hora y el nombre de quien lo agregó.
- Lo puede hacer quien puede completar pendientes (el mismo permiso). Un médico de base sin ese
  permiso recibe «no autorizado».

## Cómo se guarda (y por qué)

- **0670.** Un disparador sobre el cambio de estado de `pendientes`
  (`app.vpa_pide_resultado`, como `lab_especial_pide_resultado` de 0650 y `serie_exige_foto`
  de 0599) rechaza pasar una VPA de abierta a resuelta como hecha, salvo que en la misma operación
  se haya capturado su valoración con resultado apto (lo que 0630 anota al insertar la valoración),
  que se haya anulado un «No apto» y la vigente vuelva a ser apta (0463), o que sea el egreso
  (`fn_egresar_censo` deja una marca solo para esa estancia y esa sentencia; no se fía de la nota
  «Al egreso:», que cualquiera podría escribir). Así se tapan todos los caminos a la vez, incluidos
  los que aún no existen.
- **Lo ya cerrado no se toca.** El disparador solo mira el cierre que ocurre. Las VPA cerradas
  antes con «Ya está» siguen igual (siguen diciendo «Falta VPA» y se capturan desde «Completar
  protocolo»). `app.recalcular_estado` no cambia: nada renace (lección de r2).
- **0671.** Tabla nueva `public.pendiente_resultados_agregados` (unidad y servicio obligatorios
  con llave compuesta, RLS activo y forzado, solo lectura para la app, inmutable, auditada, clave
  de idempotencia por servicio). Función `app.fn_agregar_resultado_pendiente` (security definer):
  toma el servicio de la sesión en su primera línea, exige el permiso de completar pendientes,
  solo acepta laboratorio especial resuelto, texto de 1 a 300. No reescribe el cierre: se añade.
  `app.resultado_de_pendiente` devuelve la lista `agregados` (texto, hora, quién).
- Clasificada en `supabase/demo/vaciar-pacientes.sql` como «vaciar».

## VPA sí, VPO no (decisión conservadora)

El jefe habló de la VPA. Revisé la VPO: el semáforo solo dice «Falta VPO» mientras su pendiente
está abierto (no la exige por estar en protocolo, como a la VPA), y la pantalla ya la cierra solo
con su resultado. Cerrarla sin resultado no deja nada contradiciéndose, así que **la regla se aplicó
solo a la VPA**. Si quiere lo mismo para la VPO, es el mismo disparador con otro tipo.

## Límites que quedan

- **Egresados:** no hay ficha de egresados, así que en pantalla solo se agrega el resultado
  mientras el paciente sigue en el censo. La base ya acepta el texto aunque haya egresado; la foto
  no (subir adjuntos pide que el paciente esté en el censo).
- Los otros tipos que siguen esperando resultado (Rx de control, estudios, laboratorio especial,
  interconsultas…) siguen diciendo «Completado sin resultado capturado»; también las vueltas de
  series «otro» o «transfundir» sin foto. Solo se quitó la curación.

## Pruebas nuevas o cambiadas

- `supabase/tests/670_vpa_y_resultado_agregado.sql`: dos unidades. «Ya está» rechazado (también
  con una nota falsa «Al egreso:» y con solo la foto); «No apto» la deja abierta y «Apto con
  recomendaciones» la cierra; «No aplica» y consulta externa; anular un «No apto»; el egreso cierra
  VPA y laboratorio especial; la VPO sin cambio; agregar resultado con idempotencia, sin reescribir
  el cierre, en el historial y después del egreso; permiso (médico de base, 42501); sin escritura
  directa; la vecina no ve ni toca.
- `120_adjunto_de_pendiente.sql`, `643_vpa_cerrada_no_renace.sql`: cerraban la VPA con «Ya está»;
  ahora con su valoración. 643 simula el cierre viejo (con el disparador apagado solo en la prueba)
  para seguir comprobando que no renace.
- `999_guardas_globales.sql`: la función nueva en la lista de permisos.
- `src/lib/dominio/censo/resultado.test.ts`: curación sin foto «Hecho»; agregados en el resumen.
- `e2e/decisiones-vpa-curacion-lab.spec.ts` (nueva): la base rechaza «Ya está» en la VPA y la hoja
  no lo ofrece; curación sin naranja, Rx y especial con él; «Agregar resultado» de punta a punta.
- `e2e/recorte-fotos.spec.ts`: cerraba la VPA con «Ya está»; ahora con su valoración.

## Verificación

Sobre la rama ya fusionada con `integra-3`, con stack propio (`BD_LOCAL=gd_g1`, proyecto
`gd_g1`, puertos 56710–56712 y 3671).

| Paso | Resultado |
| --- | --- |
| `npm run lint` | sin avisos |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | todo con el estilo de Prettier |
| `npm run pruebas` | 140 archivos, 1539 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden, frontera, secretos y aislamiento en verde |
| `npm run build` | compila |
| `BD_LOCAL=gd_g1 npm run bd:todo` | en verde (incluye 670 y las de concurrencia) |
| `scripts/bd-reloj.sh "07:02" "23:55"` | las dos horas en verde |
| `scripts/probar-vaciar.sh` | en verde (la tabla nueva se vacía y la demo vuelve a sembrar) |
| e2e completa (`--trace off`) | 651: **513 pasan, 137 omitidas, 1 falla** (32.0 min) |

La única falla: `e2e/pase-de-visita.spec.ts:493` («568×320: la tarjeta del pase no encima ni corta
nada»), la medida del diagnóstico salió `NaN` bajo la carga de la suite completa. Sola pasó 3 de 3
(6 pruebas cada vez): **intermitente**, no toca nada de g1 (mide el tamaño del diagnóstico en la
tarjeta del pase). No se cambió.

Las capturas que regeneran algunas pruebas e2e (`docs/capturas/m1-*`, `m2-*` y `docs/estado/reportes/{f1,t1,u1}-capturas`)
se devolvieron a su versión: no son de este trabajo.

## Para que el jefe confirme

1. La regla «solo con su resultado» quedó para la VPA, no para la VPO. ¿La VPO también?
2. En el modo pendientes el botón de la VPA dice «Capturar valoración». ¿Le parece bien el texto?
3. Solo la curación dejó el aviso naranja. Las vueltas sin foto de series «otro» o «transfundir»
   siguen diciendo «Completado sin resultado capturado». ¿Quitarlo también ahí?
4. A un paciente ya egresado no se le puede agregar el resultado desde la pantalla (no hay ficha
   de egresados). ¿Hace falta?
