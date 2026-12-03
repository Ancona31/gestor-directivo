# v2 · El «No apto» ya no se pierde y la valoración cambia de dueño (entregas 3 y 4)

Rama local `v2-no-apto-vivo`, desde `origin/foundation` (`36397bc`), con `origin/foundation`
integrada al final (`3e177d6`). Sin push ni PR. Solo datos ficticios.

Referencias: §10 de `docs/propuestas/flujo-valoraciones-preoperatorias.md` (entregas 3 y 4),
`docs/decisiones/2026-12-03-flujo-valoraciones-y-reingreso.md` (mandan sobre la propuesta),
`docs/especificacion/origen/valoraciones-preoperatorias.md` y la maqueta
`docs/maquetas/flujo-valoraciones.html` (B1–B8, C1–C4).

## Qué cambió, en palabras simples

- **«No apto» ya no cierra la VPO/VPA.** La valoración sigue abierta y dice dónde está:
  «VPO en espera de: Glucosa central, Actualizar indicaciones…», con «No apto: Glucosa
  descontrolada · Medicina interna» y quién tiene la pelota («Nos toca», «En espera de: Ecocardiograma»,
  «Lo tiene Neumología», «Esperando que mejore el paciente») y desde cuándo.
- **El embudo, una pregunta por pantalla** (`/censo/[estancia]/valoracion`): ¿Cómo salió? (la hoja
  de siempre) → ¿Por qué no es apto? → ¿Qué sigue? → ¿Qué pidió? (casillas) → el detalle de cada cosa
  → «Esto va a pasar» → Guardar, con «Deshacer» de 10 minutos en la barra «Sigue».
- **Lo pedido nace con su formato**, colgado de la valoración («Para la VPO»): laboratorio (su
  solicitud de laboratorio), ecocardiograma (4-30-200 a Electrodiagnóstico), radiografía (solicitud
  de rayos X), otro estudio (el usuario elige 4-30-200 o 4-30-8), interconsulta (4-30-200), otra
  unidad (4-30-8), ajustar indicaciones, «que mejore el paciente» y otra cosa.
- **Cuando todo lo pedido está, la VPO vuelve SOLA** como «Solicitar revaloración a Medicina interna
  (VPO)» con el subtítulo «Con todo lo pedido · a la espera de revaloración», y su 4-30-200 ya
  redactada («En VPO previa se consideró no apto por: … Se cumplió con lo solicitado. Se solicita
  revaloración preoperatoria.»). Discreto, al pie: «Todavía no está en condiciones».
- **La valoración cambia de dueño** (entrega 4). Solo Medicina interna o Cardiología dan la VPO:
  - Interna pide Cardiología → la VPO pasa a Cardiología y **no regresa** a interna. Sigue
    «Pedir valoración preoperatoria a Cardiología», con la hoja redactada.
  - Interna pide cualquier otro servicio → nace la interconsulta; ese servicio contesta con
    «¿Qué contestó Neumología?»: «Por su parte se puede operar» (sus recomendaciones se guardan y se
    ven junto a las de la valoración), «Pidió algo y vuelve a valorar» o «Pidió algo más y ya no
    vuelve» (sus pedidos son nietos). Al final la VPO regresa a interna.
  - La VPA siempre la revalora Anestesiología (no ofrece «otro servicio»).
- **El paciente con «No apto» vigente se lee «En evolución · no apto (VPO)»** (derivado al leer;
  no se guarda) y vuelve solo a su estado cuando lo revaloran apto.
- **No caduca:** nada vence la valoración.
- **«No es candidato a cirugía»**: mínimo y funcional: la VPO queda «No es candidato a cirugía ·
  decisión de jefatura» (lo de la jefatura es la entrega 5).
- El médico de base asigna pero no completa (la base responde 42501).

### Añadido del coordinador (aparte)

1. **Fuera «Sin tiempo quirúrgico»** de «Algo lo detiene», en la app (motivos, leyendas, íconos,
   «Ya hay tiempo») y en la base: 0466 termina las detenciones vivas con ese motivo (sin borrar:
   `terminada_en` y nota «Ya no es un motivo de «Algo lo detiene»») y una restricción impide abrir
   nuevas; `fn_detener_programar` lo rechaza (22023). Pruebas: `150_*.sql`, `460_valoracion_viva.sql`,
   `recomendaciones.test.ts` (motivos = material, piel/infección, otro).
2. **«Se operan hoy» trae a TODOS los programados para hoy** (graves incluidos), sección siempre
   visible cuando hay alguno; la tarjeta dice «Se opera con recomendaciones» y suma las de los otros
   servicios del hilo. Pruebas: `450_*.sql` (2 pacientes), `460_valoracion_viva.sql` (3 pacientes,
   uno sin recomendaciones), `flujo-salidas`.
3. **Anexo de recomendaciones del censo impreso:** confirmado encendido de fábrica (normalizador
   `e.anexoRecomendaciones !== false`, casilla marcada al abrir «Imprimir», la plantilla lo omite
   solo si es `false`). Ya estaba probado (`opciones-impreso.test.ts`, «de fábrica …
   anexoRecomendaciones: true»; `impreso.test.ts`). El aviso de laboratorios a 3 días se queda.

## Modelo de datos (0460–0466)

| Migración | Qué hace |
|---|---|
| 0460 | Valores de enum `estudio_gabinete` y `en_condiciones` (solos en su migración). |
| 0461 | Tablas `valoracion_vueltas` (cada respuesta: quién, no apto/sin pendientes/pidió…, motivo, qué sigue, a quién pasa, valoración, solicitud contestada, `orden` identidad), `valoracion_pedidos` (madre → padre → hijo, quién lo pidió; nietos) y `valoracion_pelotas` (tramos de quién tiene la pelota, `desde`/`hasta`). Las tres con `unidad_id`/`servicio_id` y llaves compuestas, RLS activo y forzado por `app.servicio_id()`, sin `delete`. `valoro` en `valoraciones`. Formatos y grupo del estudio de gabinete. |
| 0462 | Reglas derivadas al leer: `hilo_fase` (pedir, revisar, espera, revalorar, jefatura), `hilo_dueno`, `hilo_pelota`; el disparador anota los tramos de pelota. |
| 0463 | Operaciones: `fn_valoracion_no_apta`, `fn_contestar_interconsulta`, `fn_agregar_pedido`, `fn_deshacer_vuelta` (10 min, quien la capturó o el jefe; cancela lo que nadie ha pedido, dice qué queda, reabre y restaura la solicitud), `fn_capturar_valoracion` reescrita (mismo contrato; no apto mantiene la madre; apto la cierra con sus «en condiciones»), disparador `anulada_no_apto`. |
| 0464 | Lectura: `hilos_de_valoracion()` (nodos con fase, dueño, pelota, espera, vueltas; recomendaciones de otros servicios), `valoro` en la fila; el semáforo no pide VPO/VPA cuando la vigente es «No apto» (la madre ya está viva). |
| 0465 | Datos: a cada estancia activa con «No apto» vigente sin VPO/VPA abierta le nace su madre (cadena desde la última cerrada; `datos.reabre = 'no_apto_vigente'`) y se anota la pelota de las madres abiertas. |
| 0466 | Fuera «Sin tiempo quirúrgico» y «Se operan hoy» con todos los programados. |

Cada función `security definer` toma el servicio de la sesión en su primera línea; nada recibe
unidad ni servicio del cliente. Las pruebas SQL siembran dos unidades y comprueban que la vecina no
ve ni toca nada.

## Migración de datos y ensayo de staging

Ensayo local (base `v2_ensayo`): 0001–0452 + `simular-staging.sql` + demo corrida 7 (las versiones
de `36397bc`), un «No apto» capturado como lo hacía la app de antes (cerraba la VPO: 13 → 12
abiertas), luego 0460–0466 y la demo corrida 8:

```
NOTICE:  0465: 1 valoraciones «No apto» recuperan su pendiente
no apto vigente sin su VPO/VPA abierta: 0
madres recuperadas por 0465: 1
madres abiertas con tramo de pelota abierto: 26
detenciones vivas «sin tiempo quirúrgico»: 0
detenciones «sin tiempo» terminadas por 0466: 1
→ Demo: sembrar, corrida 8 (local) · transacción confirmada en 10 s
✓ auditoría íntegra · 44 internados (43 de la demo)
vueltas tras corrida 8: 4 · no apto vigente sin su VPO/VPA abierta: 0
```

La madre queda viva. La demo (corrida 8, `supabase/demo/EJECUTAR`) deja los tres recorridos a
medio camino: Francisca Chuc Pool (interna pidió glucosa central e insulina; la glucosa ya se
pidió), Anselmo Couoh Pech (interna pasó la VPO a Cardiología; Cardiología pidió ecocardiograma a
Electrodiagnóstico y enzimas cardiacas) y Felipe Neri Balam Tun (VPA no apta por infección de vías
aéreas; antibiótico y que mejore). «Listo viejo» ya no se detiene por «Sin tiempo quirúrgico».

## Toques por recorrido (residente, desde la ficha)

| Recorrido | Toques | Escribe |
|---|---|---|
| A. Interna, no apto por glucosa (laboratorio + indicaciones) | 10: renglón VPO, «No apto», motivo, «Pidió algo y vuelve», Laboratorios, Indicaciones, Continuar, «Glucosa central», Continuar, Guardar | las indicaciones |
| A'. Revaloración (vuelve sola) | 2: renglón, Imprimir (la 4-30-200 ya viene redactada) | nada |
| B1. Interna pasa la VPO a Cardiología | 6: renglón, «No apto», motivo, «Pidió valoración por otro servicio», Cardiología, Guardar | nada |
| B2. Cardiología pide eco y enzimas | 10: renglón, «No apto», motivo, «Pidió algo y vuelve», Laboratorios, Un estudio, Continuar, «Enzimas cardiacas», Ecocardiograma, Guardar | nada |
| C. VPA no apta por infección | 9: renglón, «No apto», motivo, «Pidió algo y vuelve», Que mejore, Indicaciones, Continuar, Continuar, Guardar | el antibiótico |
| Deshacer | 1 (en la barra «Sigue») | — |
| «Todavía no está en condiciones» | 2 (renglón, enlace) | — |

## Resultados de la verificación (árbol final, con foundation integrada)

| Comando | Resultado |
|---|---|
| `npm run lint` | ✓ sin errores ni avisos |
| `npm run tipos` | ✓ |
| `npm run pruebas` | ✓ 104 archivos, 1102 pruebas |
| `npm run build` | ✓ |
| `BASE_REF=origin/develop npm run verificar` | ✓ migraciones en orden, frontera, secretos, aislamiento |
| `npm run formato:verificar` | ✓ |
| `BD_LOCAL=v2_valoraciones npm run bd:todo` | ✓ 96 de 96 (incluye `460_valoracion_viva.sql`) |
| `npm run supabase:probar` (stack propio, base 57322, recién reiniciado) | ✓ 96 de 96 |
| e2e completo, Chromium, `--trace off` (1.ª corrida) | 339 ✓, 3 ✗ (`recorte-fotos.spec.ts`: buscaba el texto viejo «Revisar si ya está la valoración (VPO/VPA)»; ahora dice quién valora) |
| e2e completo, Chromium, `--trace off` (tras corregir, de nuevo completo) | ✓ 342, 126 omitidas (capturas y las que piden otras banderas) |
| e2e nuevo `valoracion-viva.spec.ts` (los tres recorridos + «Deshacer») | ✓ a 390; con `CAPTURAS_V2=1` también a 1280 |
| Ensayo de staging (abajo) | ✓ la madre queda viva |

Antes de `supabase:probar` el stack se reinició: con los datos de las e2e, 5 pruebas que suponen una
base limpia (002, 013, 020, 050, 244) fallaban por «más de una fila»; en base limpia pasan.

Capturas (390 y 1280) en `docs/capturas/v2-no-apto/`, revisadas contra la maqueta (B2–B7, C1, C3–C4):
coinciden en flujo y textos; diferencias en «Decisiones» y «Preguntas abiertas».

## Decisiones tomadas

- **«En evolución · no apto» se deriva solo en la app** (`estadoDelPaciente`/`motivoDelEstado`); el
  `estado` guardado no cambia, así que vuelve solo al revalorar apto y no hay nada que deshacer.
- **Graves incluidos en «Se operan hoy»**: «todos los programados» no distingue.
- **Las valoraciones de antes quedan con `valoro` nulo**; el título dice «VPO» sin servicio.
- **Los tramos de pelota no se auditan** (`valoracion_pelotas` exenta en 999 con motivo): son una
  consecuencia de cambios ya auditados en pendientes y solicitudes.
- **Un «No apto» capturado sin el embudo** (p. ej. desde el protocolo del ingreso) también mantiene
  la madre viva; sin pedidos, queda en «revalorar».
- **Orden de las vueltas por `orden` (identidad)**, porque `now()` empata dentro de una transacción.
- **«¿Por qué no es apto?»**: las frases eligen el motivo de un toque y «Otro motivo» lo escribe. En
  la maqueta (B2) la frase precarga un campo que se puede completar («…, 286 mg/dL»); aquí el detalle
  va con «Otro motivo». Ver pregunta abierta 1.
- **La 4-30-200 de la madre** usa el catálogo «Para ser atendido por» («Medicina Interna ·
  valoración preoperatoria», «Cardiología», «Anestesiología · valoración preanestésica») y redacta el
  motivo; al pasar a Cardiología dice por qué la pidió interna.
- **La hoja del hilo** (VPO en espera) muestra lo que falta, las vueltas y «Agregar algo que
  pidieron»; no se palomea: la madre se cierra sola.

## Lo que queda para las entregas 5–7

- Jefatura de «No es candidato»: «Se va sin operarse», «Pedir otra opinión», «Se opera aceptando el
  riesgo» (como urgencia). Hoy la madre queda en «decisión de jefatura» sin acciones propias.
- El aviso a los 30 días con «Pedir revaloración» de un toque (decisión 4 del 3 dic), y reutilizar
  la valoración en una reintervención próxima.
- Tablero de pelotas y tiempos por servicio (los tramos ya se guardan); «tardó N d en contestar»
  en la hoja del hilo (maqueta B6/C4).
- Quirófano: sin tocar.

## Preguntas abiertas

1. ¿El motivo del «No apto» debe ser una frase editable (maqueta B2: la frase precarga el texto y se
   completa con el valor) en lugar de «frase u Otro motivo»? Es un cambio pequeño de la pantalla.
2. Una interconsulta que «Pidió algo más y ya no vuelve»: hoy, cumplidos sus pedidos, la VPO regresa
   a su dueño sin recomendaciones de ese servicio. ¿Debe pedirse texto («por mi parte…») al cerrar?
3. «Todavía no está en condiciones» en la revaloración agrega «Revisar si ya está en condiciones» y
   regresa la VPO a «en espera». ¿Es lo esperado, o solo debe posponer el aviso un día?
