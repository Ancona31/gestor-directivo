# v3 · Cierre del flujo de valoraciones (entregas 5, 6 y 7)

Rama local `v3-valoraciones-cierre`, con `origin/foundation` integrada dos veces: `434da98` (las
secciones plegadas de s1, en `849cef1`) y `e817676` (el pase de visita de p2, 0480, en `404397f`).
Sin push ni PR. Solo datos ficticios. Quirófano sin tocar;
nada se integra con PHEDS ni con otro sistema del IMSS.

Referencias: §10 de `docs/propuestas/flujo-valoraciones-preoperatorias.md` (entregas 5–7),
`docs/decisiones/2026-12-03-flujo-valoraciones-y-reingreso.md` (manda sobre la propuesta),
`docs/especificacion/origen/valoraciones-preoperatorias.md` y la maqueta
`docs/maquetas/flujo-valoraciones.html`.

## Qué cambió, en palabras simples

### Entrega 5 · «No es candidato a cirugía»

- El residente lo captura en el mismo embudo del «No apto» (motivo y, por la decisión (a), un dato
  opcional que lo complete: «Cardiopatía por estudiar, FEVI 25 %»). Queda «No es candidato · a la
  jefatura» y la pelota pasa a «Decide la jefatura».
- Solo la jefatura decide, desde «Solo tú lo resuelves → Decisiones de cirugía · N» o el enlace del
  renglón: «¿Qué se decide con este paciente?»
  - **Se va sin operarse** (nota opcional): cierra el protocolo con el candado que ya existía
    (manejo conservador).
  - **Pedir otra opinión**: la valoración sigue viva y pasa a otro servicio que la da (VPO: Medicina
    interna o Cardiología; VPA: Anestesiología). Vuelve a «Pedir valoración a …».
  - **Se opera aceptando el riesgo** (nota obligatoria): la valoración se cierra «No apta; se opera
    por decisión de jefatura» y la cirugía entra **como urgencia**: el semáforo no pide valoración
    ni laboratorios (solo en este caso), la ficha dice «Urgencia · se opera aceptando el riesgo: …»
    y «Programar» nace listo con su leyenda. El grave sigue rojo.
- Cada decisión se deshace en 10 minutos (quien decidió o el jefe) y la pregunta vuelve a estar viva.

### Entrega 6 · La pelota a la vista

- **Ficha:** «Lo tiene Medicina interna · 3 días», «Esperando: ecocardiograma», «Nos toca»,
  «El paciente · debe mejorar», «Decide la jefatura», con lo que es y cuánto lleva en total.
- **«Les falta algo»** (ya plegable, de s1) agrupa por pelota: «Decisión de jefatura», «Falta que
  pidamos», «Esperando interconsultante», «Esperando estudio», «Esperando al paciente». La línea
  plegada empieza por «N esperan decisión de jefatura».
- **Jefe, «Ahora» / «Lo atorado»:** «N decisión de cirugía · N valoración detenida»; primero las
  decisiones, luego las segundas no aptas y las que llevan más de 12 h sin mandarse.
- **Tablero:** cifra «Valoraciones detenidas» con «la más antigua X», y la celda «Decisiones de
  cirugía · N» en la zona del jefe.
- **Actualizar hoy:** «Ya está en condiciones de revalorar» como primera opción cuando hay un
  «Revisar si ya está en condiciones»; anota la actualización del día y la valoración vuelve sola a
  «Solicitar revaloración». Con «Deshacer».

### Entrega 7 · Los bordes

- **Urgencia sin valoración:** al registrar la cirugía realizada, las VPO/VPA abiertas se cierran
  «Se operó de urgencia sin valoración» (queda para indicadores). Lo que pidieron sigue como pendiente
  normal; «Revisar si ya está en condiciones» ya no aplica.
- **Un hijo «no se pudo»** (se cerró «Ya no aplica»: no hay ecocardiograma en la unidad): la madre no
  avanza como si nada; pregunta «No se pudo: ecocardiograma. ¿Qué hacemos?» — pedirlo de otra forma
  (nace «Otra unidad» con su 4-30-8), pedir la revaloración así (la 4-30-200 dice qué no se pudo) o
  que decida el jefe.
- **Pedido compartido:** lo que ya pidió la otra valoración (VPO/VPA) aparece «Ya se pidió» en
  «¿Qué pidió?» y cuenta para las dos; no se duplica.
- **Reingreso:** en «Valoraciones» de la ficha, la valoración vigente del internamiento anterior del
  mismo paciente en este servicio, solo como referencia; la nueva estancia se valora aparte.
- **Aviso de 30 días:** «VPO de hace 34 días» en la ficha, sin bloquear, con «Pedir revaloración» a un
  toque (aviso «Revaloración preoperatoria pedida» y «Deshacer»). La hoja dice «Revaloración
  preoperatoria/preanestésica» (decisión (d)).
- **El ingreso pregunta lo mismo — parcial, no cerrado aquí.** El ingreso y «Completar protocolo»
  ya preguntan «¿Por qué no fue apto?» y, para «Apto con recomendaciones», el texto; la madre queda
  viva en «revalorar». «¿Qué sigue?» y «¿Qué pidió?» no se preguntan en el ingreso: se completan
  después desde la ficha («Agregar algo que pidieron», o la revaloración). Ver pregunta abierta 5.
- Decisiones del coordinador: (b) «Pidió algo más y ya no vuelve» pide recomendaciones opcionales y
  no se pierden (también llegan a «Se operan hoy»); (c) «Todavía no está en condiciones» regresa a
  «en espera» y pregunta qué falta.

## Modelo de datos (0467–0470)

| Migración | Qué hace |
|---|---|
| 0467 | Tabla `valoracion_decisiones` (una fila por pregunta abierta: `no_candidato` o `no_se_pudo`; nace sola por disparador, se pasa a la jefatura una vez, se decide una vez o se anula; `tras_orden` la ata a su vuelta). `unidad_id`/`servicio_id` con llaves compuestas, RLS activo y forzado por `app.servicio_id()`, sin escritura directa ni `delete`. Reglas del hilo: `hilo_linaje`, `hilo_dueno` (otra opinión), `hilo_fase` (fase `no_se_pudo`; jefatura solo mientras no decide), `hilo_pelota`. `app.urgencia_de(estancia)` y el semáforo. |
| 0468 | Operaciones: `fn_decidir_no_candidato`, `fn_decidir_no_se_pudo`, `fn_deshacer_decision`, `fn_pedir_revaloracion` / `fn_deshacer_pedir_revaloracion`, `fn_ya_en_condiciones` / `fn_deshacer_en_condiciones`, `fn_todavia_no_en_condiciones`, pedidos compartidos (`{que: "existente"}`) y el cierre «Se operó de urgencia sin valoración». |
| 0469 | Lectura: `hilos_de_valoracion()` suma `decision`, `revaloracion`, `compartibles`, `decisiones_recientes`, `anteriores` (reingreso) y las recomendaciones de quien ya no vuelve. |
| 0470 | Datos: a cada vuelta «No es candidato» anterior le nace su pregunta (de la jefatura, sin decidir) y se anota otra vez la pelota de cada madre abierta. |

Toda función `security definer` toma el servicio de la sesión en su primera línea
(`app.exigir_captura`) y busca los ids solo dentro de él. La prueba `467_valoracion_cierre.sql`
siembra dos unidades y comprueba que la vecina no ve ni toca nada. `valoracion_decisiones` se audita
(999 al día).

### Para p2/q1: la pelota en TypeScript

`src/lib/dominio/censo/pelota.ts` (pura, sin E/S):

```ts
pelotaDelPaciente(f: PacienteConPelota, ahora: string | Date): PelotaDelPaciente | null
compararPelotas(a, b): number  // ORDEN_PELOTA y, entre iguales, la más vieja primero
ORDEN_PELOTA = ["jefatura", "residente", "interconsultante", "estudio", "paciente"]
GRUPO_PELOTA, quienTieneLaPelota, lineaDePelota, totalDePelota
```

`PacienteConPelota` es lo mínimo de una `FilaCenso` (pendientes con `hilo`, `programar.detenciones`,
`cirugia.estado`). Las listas del jefe están en `src/lib/dominio/censo/valoraciones-jefe.ts`
(`decisionesDeCirugia`, `valoracionesAtoradas`, `valoracionesDetenidas`, `rutaDecision`,
`HORAS_VALORACION_ATORADA = 12`).

## Demo (corrida 10)

`supabase/demo/EJECUTAR` → `corrida=10`. Cinco pacientes prestados nuevos: no candidato esperando al
jefe; uno que se opera aceptando el riesgo (urgencia); una VPO apta de hace 34 días (aviso); una VPO
que espera a Medicina interna (sin imprimir hace 30 h, con un TAC anulado «repetido»); y un
ecocardiograma que «no se pudo». Con los de v2 la pelota queda en las cinco manos.
`scripts/probar-demo.sh` lo comprueba (y concilia el arreglo de foundation con `contestada_en`).

## Migración de datos y ensayo de staging

Base `v3_ensayo` (Postgres local): 0001–0466 + `simular-staging.sql` + demo corrida 8 (las versiones
de `434da98`), un «No es candidato» capturado con `fn_valoracion_no_apta` de 0463 (sin pregunta),
luego 0467–0470 y la demo corrida 10:

```
tras 0467–0470:  no candidato sin su pregunta 0 · preguntas de jefatura sin decidir 1
                 madres abiertas 25, todas con tramo de pelota abierto
                 pelota: residente 22, jefatura 1, estudio 1, paciente 1
→ Demo: sembrar, corrida 10 (local) · transacción confirmada en 26 s
✓ auditoría íntegra · 49 internados (48 de la demo)
tras corrida 10: no candidato sin su pregunta 0 · preguntas de jefatura sin decidir 2
                 madres abiertas 51, todas con tramo de pelota abierto, sin duplicadas
                 pelota: residente 44, jefatura 2, interconsultante 2, paciente 2, estudio 1
```

## Toques (contados en `e2e/valoracion-cierre.spec.ts`)

| Recorrido | Toques | Escribe |
|---|---|---|
| Residente: «No es candidato» desde la ficha | 6: renglón VPO, «No apto», motivo, Continuar (o «Sin dato»), «No es candidato a cirugía», Guardar | el dato, si quiere |
| Jefe: «Se va sin operarse» | 5: celda «Decisiones de cirugía», «Decidir», opción, Continuar, Guardar | nada |
| Jefe: «Pedir otra opinión» | 5: celda, «Decidir», opción, servicio, Guardar | nada |
| Jefe: «Se opera aceptando el riesgo» | 5: celda, «Decidir», opción, Continuar, Guardar | por qué (obligatorio) |
| Aviso de 30 días → «Pedir revaloración» | 1 (y 1 para «Deshacer») | nada |
| «Ya está en condiciones de revalorar» | 1 opción dentro de «Actualizar hoy» | nada |

## Conciliación con el pase de visita (p2, foundation `e817676`)

- `HoyEnElPiso.tsx` y `hoy/page.tsx` se fusionaron solos: conviven el botón «Pase», «Continuar en
  la X» y la línea del jefe con «Les falta algo» por pelota y las valoraciones atoradas del jefe.
- **El gancho `pelotaDe()` del pase ya no devuelve null:** usa `pelotaDelPaciente`. Si el siguiente
  movimiento no es nuestro, la franja de la tarjeta dice quién lo tiene («Esperando
  interconsultante · Lo tiene Cardiología · 3 días»; la jefatura en naranja, los demás en gris); si
  nos toca, cae a «Le falta» como antes. El grave manda sobre la pelota. `PacientePase` acepta
  `programar` y `cirugia` opcionales; `franjaDe(p, ahora)` recibe la hora de la lectura. Prueba en
  `pase.test.ts`.
- `resumenGuardia` recibe `pase` opcional: el árbol fusionado ya lo pasa; nada que cambiar aquí.
- Demo: `corrida=10`. Las migraciones 0467–0470 no se renumeran (van a staging con 0480).

## Resultados de la verificación (árbol final, con foundation `e817676` integrada)

| Comando | Resultado |
|---|---|
| `npm run lint` | ✓ |
| `npm run tipos` | ✓ |
| `npm run pruebas` | ✓ 108 archivos, 1180 pruebas |
| `npm run build` | ✓ |
| `npm run formato:verificar` | ✓ |
| `BD_LOCAL=v3_valoraciones npm run bd:todo` | ✓ 98 de 98 (incluye `467_valoracion_cierre.sql` y `480_pase_de_visita.sql`) |
| `npm run supabase:probar` (stack propio, base 57322, `reiniciar` antes) | ✓ 98 de 98 |
| `scripts/probar-demo.sh` (corrida 10) | ✓ siembra, resiembra y retira |
| `scripts/bd-reloj.sh "07:05" "23:55"` | ✓ las dos horas |
| e2e completo, Chromium, `--trace off` | ✓ 357, 126 omitidas, 0 fallas |

Antes de esta fusión (árbol `849cef1`) la e2e completa dio 351 ✓ y 2 ✗: `lector-configurando`
(intermitente; pasa al repetirlo) y `valoracion-cierre` (error de la prueba, corregido en `8c2e94d`).
| `e2e/valoracion-cierre.spec.ts` con `CAPTURAS_V3=1` | ✓ 4 de 4 (390 y 1280) |
| Ensayo de staging (arriba) | ✓ |

Capturas (390 y 1280) en `docs/capturas/v3-valoraciones-cierre/`: «No es candidato», «Les falta
algo» por pelota, «Solo tú lo resuelves», «¿Qué se decide?», «Se opera aceptando el riesgo», la
ficha con urgencia, la pelota en la ficha y el aviso de 30 días.

## Decisiones tomadas

- **La pregunta vive en su propia tabla** (`valoracion_decisiones`), no en la vuelta: así «no se
  pudo», «pasar a la jefatura», decidir y deshacer tienen su registro y su auditoría.
- **La urgencia por decisión de la jefatura se lee** (`app.urgencia_de`) y no toca Quirófano.
- **Prueba 230 (censo en un paso):** las estancias con urgencia por jefatura se omiten al comparar,
  porque Quirófano no lee `valoracion_decisiones` (RLS); se leen sin RLS en una tabla temporal.
- **Los tramos de pelota siguen sin auditarse** (consecuencia de cambios ya auditados).
- **`probar-demo.sh` ya fallaba en foundation** («un anulado», cuentas, retirar); se concilió con el
  arreglo de foundation (`contestada_en`) y se ajustaron las cuentas a la corrida 10.

## Preguntas abiertas

1. «Que decida el jefe» (en un «no se pudo») deja la pregunta en la celda del jefe pero **no crea un
   prioritario**. ¿Debe aparecer también en «Prioritarios»?
2. «Se va sin operarse» y el retiro del paciente **dejan abiertos** los pendientes que no eran del
   protocolo (p. ej. una interconsulta que pidió la VPO). ¿Se cierran solos o los cierra el residente?
3. El **reingreso no está en la demo** (la referencia a la valoración anterior se prueba en SQL y en
   la app, no en los datos de staging). ¿Se agrega un paciente reingresado a la corrida 11?
4. «Se opera aceptando el riesgo» entra como urgencia **sin pedir laboratorios**. ¿Debe seguir
   pidiendo al menos los laboratorios prequirúrgicos?
5. **Ingreso con las mismas preguntas (pendiente).** Para cerrarlo hace falta completar la vuelta
   que deja el ingreso (una función nueva, p. ej. `fn_completar_vuelta`, y un modo «completar» del
   embudo que el aterrizaje abra con «¿Qué sigue?» → «¿Qué pidió?»). ¿Se hace así, o basta con
   «Agregar algo que pidieron» desde la ficha?
