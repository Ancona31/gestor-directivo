# t3 · Iniciar protocolo quirúrgico y pedir material de osteosíntesis

Rama local `t3-iniciar-protocolo-y-material`, creada desde `origin/foundation` (`fec6e0b`). No hubo
push ni PR y solo se usaron datos ficticios. Quirófano, `HojaSolicitud.tsx` y `censo/imprimir.ts`
quedaron sin tocar, y nada se integra con PHEDS ni con otro sistema del IMSS.

**Referencias:**
- origen: `docs/especificacion/origen/iniciar-protocolo-y-material.md` (palabras de Ángel, 3-dic);
- migración: `supabase/migrations/0510_iniciar_protocolo_quirurgico.sql`;
- prueba SQL: `supabase/tests/510_iniciar_protocolo.sql`;
- e2e: `e2e/iniciar-protocolo.spec.ts`;
- capturas: `docs/capturas/t3-iniciar-protocolo-y-material/`.

## Qué cambió, en palabras simples

### A. «Iniciar protocolo quirúrgico» / «Volver a pedir el protocolo»

**Dónde aparece**
- **A la vista:** paciente en evolución, sin operarse y sin nada del protocolo abierto (el
  infectado con antibiótico que no mejora). La ficha muestra el botón de ancho completo «Iniciar
  protocolo quirúrgico» antes de «Agregar pendiente».
- **Siempre:** en «Más → Acciones», como primera fila. Se llama:
  - «Iniciar protocolo quirúrgico» si el paciente no tiene protocolo o va de salida (en evolución,
    prealta, listo para alta, alta demorada);
  - «Volver a pedir el protocolo» si ya es quirúrgico.
- Lo puede usar cualquier persona del servicio con acceso al paciente: residente, médico de base
  o jefe. La base lo comprueba con la misma regla que «Agregar pendiente».

**La pantalla** es un solo paso: la lista de lo que lleva el protocolo. La arma la base
(`app.fn_protocolo_propuesto`) con el mismo catálogo y la misma regla del ingreso (0138). La
función `app.protocolo_tipos_regla` sale de `asegurar_pendientes_regla`, que ahora la usa, así que
no hay una lista paralela.

| Renglón | Cómo aparece |
|---|---|
| Laboratorios prequirúrgicos | «Ya tiene · ayer 21:52» si tiene laboratorios vigentes (desmarcado); «Vencidos: Hb, TP · …» marcado si vencieron; «Falta» marcado |
| Electrocardiograma, tele de tórax, radiografía de la lesión | «Ya tiene · …» si ya se hizo o recabó en esta estancia; «Falta» marcado |
| VPO y VPA | «Ya tiene: apto · antier» si hay una valoración vigente; marcadas si la regla las pide (edad o crónicas); si no, «La regla no la pide (45 años o menos, sin crónicas)», desmarcadas |
| TSH | Solo si la regla la pide (tiroides sin TSH) |
| Pedir material de osteosíntesis | «Opcional · imprime el vale de material», desmarcado. Al marcarlo sale el campo de texto libre del material |
| Cualquiera ya pedido | «Ya pedido · hoy 08:10 · no se duplica», sin casilla y atenuado |

**Al confirmar** (botón «Iniciar protocolo · N» o «Volver a pedir · N»):
- Nace cada pendiente marcado en su primer tiempo: «Pedir…», que lleva a su formato.
- La VPO y la VPA nacen con el hilo vivo (pelota «Falta que pidamos»).
- Una VPO o VPA vigente que se vuelve a marcar pide una **revaloración** (con el motivo «Se inició
  el protocolo quirúrgico»), en vez de crear una valoración sin hilo.
- El paciente queda `requiere_protocolo = true` y pasa a `recien_ingresado`, es decir, a
  **«Completar protocolo»**. La pregunta «¿Se opera?» se cierra si estaba abierta.
- Cuando el protocolo queda completo, el estado automático lo lleva a «Listo para programar», como
  en el ingreso.
- Queda en `protocolo_inicios`: quién, cuándo, qué pidió, qué cerró y qué omitió. La tabla se
  audita y nadie la modifica (`fijo`).
- La clave de idempotencia (servicio + clave) evita el doble toque.

**Deshacer** (barra «Sigue», 10 minutos, quien lo inició o el jefe):
- Anula como `anulado` los pendientes que nadie ha tocado.
- Deja los que ya tienen una solicitud vigente (impresa o sin imprimir).
- Reabre lo que cerró.
- Si no quedó nada, regresa el estado y `requiere_protocolo` a como estaban.

**Lo que no se rompe:**
- «En evolución · no apto»: la valoración sigue viva y no se duplica.
- El candado de alta (0421): con protocolo abierto no pasa a alta demorada.
- «Se va sin operarse»: el protocolo se puede volver a iniciar después.
- La urgencia que acepta el riesgo no se toca.
- Las pruebas SQL cubren cada caso.

**Dónde se refleja:**
- **«Les falta algo»** y **pelota:** leen los pendientes abiertos y aparecen solos.
- **Modo pendientes:** `noListo` también cuenta al operado que vuelve al tramo prequirúrgico.
- **Pase:** llega por la ficha (ver preguntas).

### B. «Pedir material de osteosíntesis»

**Dónde se agrega:**
- A mano, en «Agregar pendiente» de la ficha, la burbuja, el «＋ Pendiente» del pase y el flujo del
  jefe (agregar + asignar o prioritario).
- Ahora va **a la vista**: los rápidos visibles pasan de 6 a 7.
- También es el renglón opcional de «Iniciar protocolo quirúrgico».

**Primer tiempo:** «Pedir material de osteosíntesis».
- Abre el **vale de material**, uno de los siete formatos.
- El vale ya viene prellenado con los datos del paciente, y el material escrito queda en el primer
  renglón.
- Al imprimirlo queda la solicitud con folio (`fn_emitir_formato` → `impresa`).

**Segundo tiempo:** «Confirmar que llegó el material» → «Ya llegó el material» (con nota opcional).
Cierra el pendiente.

**Detenciones por material (0451/0452):** no se cambiaron.
- `fn_detener_programar` ya crea o enlaza un pendiente `material_osteosintesis` (`datos.detencion_id`).
- La detención termina sola cuando ese pendiente se cierra.
- Por eso este pendiente es el mismo camino, ahora con su vale y su segundo tiempo.

## Flujos y toques

| Flujo | Toques |
|---|---|
| Ficha del infectado → «Iniciar protocolo quirúrgico» → (desmarcar radiografía) → «Iniciar protocolo · 4» | 1 + 1 + 1 = **3** (2 sin ajustar) |
| Ficha → Más → «Volver a pedir el protocolo» → confirmar (lo vencido ya va marcado) | **3** |
| Deshacer desde la barra «Sigue» | **1** |
| Ficha → Agregar pendiente → «Material de osteosíntesis» → (texto) → Agregar | 3 + texto |
| Pendiente de material → «Imprimir vale» → Imprimir | 2 (el vale ya viene lleno) |
| Segundo tiempo → «Ya llegó el material» | **1** |

## Auditoría: pendientes de «pedir algo» → formato

| Tipo de pendiente | Formato | ¿Desemboca? | Nota |
|---|---|---|---|
| Laboratorios prequirúrgicos / actualizar laboratorios | Solicitud de estudios | Sí | Dos tiempos (0401) |
| Rx tórax, Rx lesión, Rx control | Solicitud de estudios | Sí | |
| Electrocardiograma | Solicitud de servicios | Sí | |
| VPO, VPA, interconsulta | Solicitud de servicios (4-30-200) | Sí | Hilo vivo en VPO/VPA |
| Estudio de gabinete | Solicitud de servicios | Sí | |
| Envío/interconsulta a otra unidad | Referencia (4-30-8) | Sí | |
| Transfundir | Solicitud de transfusión | Sí | |
| Imprimir hoja quirúrgica | Hoja quirúrgica | Sí | |
| Consentimiento informado | Consentimiento | Sí | |
| **Pedir material de osteosíntesis** | **Vale de material** | **Sí** | Ahora a la vista, con el material escrito en el vale y el segundo tiempo «Confirmar que llegó» (t3) |
| Envío a tercer nivel | Referencia | Sí, al completar | Su propio embudo con fecha y folio |
| Programar cirugía, otro, a cargo de otro servicio | Varios | Se ofrecen al completar o en «Formatos» | No son de «pedir» un estudio |
| Donadores | — | **No** | Sin formato propio en el Excel; la decisión del 3-dic dice «preguntar». Se cierra con nota |
| Curación, solicitar ambulancia, preguntas, «en condiciones» | — | No | Ambiguos o de acción directa: no hay formato que pedir |

No hubo que corregir ningún tipo que tuviera formato y no desembocara en él: el material ya estaba
enlazado al vale. Lo que faltaba era encontrarlo, escribir qué se pide y el segundo tiempo propio.
No se inventó ningún formato.

## Demo

Paciente 53, Wilberth Antonio Pech Cauich (ficticio), es el caso del infectado:
- 49 años, diabetes, cama 226;
- artritis séptica de rodilla derecha;
- ingresó **sin protocolo** (manejo médico);
- laboratorios tomados al ingreso;
- actualización «Antibiótico IV (ceftriaxona + vancomicina); persiste fiebre»;
- hace 50 minutos, «Sin mejoría con antibiótico: más derrame y dolor; valorar lavado».

`supabase/demo/EJECUTAR` → `corrida=12`.

## Decisiones que tomé

**La pantalla**
- **Marcado por defecto lo que falta**, no todo. Lo que ya tiene va desmarcado con leyenda, como
  pide el encargo, y lo ya pedido va sin casilla.
- La VPO y la VPA se marcan según la regla del ingreso (edad o crónicas). Si la regla no las pide,
  van desmarcadas y se pueden marcar.
- Los laboratorios cuentan como «ya tiene» con `labs_tomados`/`actualizar_labs` hechos y vigentes.
  Si están vencidos, van marcados y la leyenda dice qué venció.

**Lo que crea y lo que deshace**
- Con la VPO o la VPA vigente apta, volver a marcarla pide **revaloración** (respeta el hilo vivo
  de 0460–0470).
- **Deshacer conserva lo ya solicitado**: si alguien ya imprimió la solicitud, anularla dejaría un
  papel huérfano.

**Dónde aparece**
- **A la vista solo en evolución y sin operar**. Para el operado (reintervención) y quien va de
  salida, está en «Más». Así no se estorba a la ficha de todos.
- **Rápidos a la vista: 7.** El material sube al lugar 7, tras Curación. Donadores sigue tras «Más».
- **Pase:** no se agregó a la tarjeta, porque su regla es «no se desplaza» y no cabía sin estorbar.
  El pase llega por la ficha a un toque.

## Verificación

Con un stack propio de Supabase (project_id `gd-t3-protocolo`, puertos 58320–58322,
`BD_LOCAL=t3_protocolo`):

| Comprobación | Resultado |
|---|---|
| `npm run lint` | OK |
| `npm run tipos` | OK |
| `npm run pruebas` | OK: 110 archivos, 1235 pruebas. La primera corrida, en paralelo con la e2e, tuvo 1 falla, que no se repitió al volver a correr sola |
| `npm run build` | OK |
| `npm run formato:verificar` | OK |
| `BASE_REF=origin/develop npm run verificar` | OK (frontera, secretos, aislamiento) |
| `npm run tipos:bd:verificar` | OK |
| `npm run bd:todo` (con `510_iniciar_protocolo.sql`) | OK, incluida la matriz de horas |
| `scripts/probar-demo.sh` (corrida 12) | OK |
| `scripts/bd-reloj.sh "07:02" "23:55"` | OK |
| e2e completa, Chromium, `--trace off` | 359 pasaron y 134 se omitieron (capturas sin su variable). 1 falló bajo carga, porque corría junto con vitest: `modo-pendientes.spec.ts:212`, que consulta la base justo después de un toque optimista. Ese archivo, corrido solo, pasó 6/6. No toca nada de t3 (donadores y curación) |
| e2e nueva `iniciar-protocolo.spec.ts` (4) | OK |

La e2e nueva cubre:
- en evolución → «Iniciar protocolo quirúrgico» → lista marcada → desmarcar la radiografía →
  confirmar → pendientes + VPO/VPA + «Completar protocolo»;
- deshacer;
- volver a pedir sin duplicar;
- «Pedir material de osteosíntesis» → vale impreso con folio → «Ya llegó el material»;
- capturas a 390 y 1280.

Nada depende de la hora del día: las leyendas se prueban con un `ahora` fijo y la e2e no compara
horas.

## Preguntas abiertas

1. **Donadores:** ¿qué formato lleva? Por ahora se cierra con nota (decisión del 3-dic: «preguntar»).
2. **Tarjeta del pase:** ¿quiere el botón «Iniciar protocolo» también ahí? Hoy se llega por la ficha.
3. **Reintervención:** al operado que vuelve a protocolo no lo detiene el candado de alta (0421),
   porque ese candado solo aplica a quien no se ha operado. ¿Debe detenerlo también?
4. **Material al detener programar:** la detención ya crea el pendiente. ¿Quiere además abrir el
   vale en el mismo momento, en lugar de desde el pendiente?
