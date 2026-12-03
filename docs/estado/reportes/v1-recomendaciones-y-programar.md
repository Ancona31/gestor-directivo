# v1 · Recomendaciones que se ven y Programar sin pregunta

Rama `v1-recomendaciones-y-programar`, creada desde `origin/foundation` f509d53. Ya trae fusionado
`origin/foundation` 5350b90 (m2, con 0445), sin cruces. Cubre las entregas 1 y 2 de
`docs/propuestas/flujo-valoraciones-preoperatorias.md` §10. Respeta las respuestas de Ángel en
`docs/decisiones/2026-12-03-flujo-valoraciones-y-reingreso.md`.

- Migraciones: 0450, 0451 y 0452.
- Prueba SQL: `supabase/tests/450_recomendaciones_y_programar.sql`, con dos unidades.
- No toca Quirófano.
- No construye las entregas 3 a 7.

## 1. Qué cambia en pantalla

### Entrega 1 · Recomendaciones que se ven

Valoración «Apto con recomendaciones», tanto al cerrar el pendiente como en el ingreso y el
protocolo:

- La pantalla pregunta «¿Qué recomendaciones dejó?». El campo es de texto libre y obligatorio, con
  hasta 500 letras. Ya no se recorta en silencio a 300.
- Ya no hay catálogo ni opción «Ninguna».
- Mientras el campo esté vacío, el botón dice «Escribe las recomendaciones» y está desactivado.

Valoración «Apto»:

- Se guarda en un toque y no pide comentario.
- El aviso trae «Deshacer» (10 minutos, con `fn_deshacer_valoracion`).

Dónde se ven las recomendaciones:

| Lugar | Cómo se ven |
|---|---|
| Ficha | Tarjeta **arriba**, bajo el encabezado: «VPA · Anestesiología · 3 dic» y el texto con sus saltos de línea. El botón «Editar recomendaciones» abre un modal. La versión anterior no se borra: se anula como «Recomendaciones corregidas» |
| Resumen de piso › Listos para programar | Renglón verde «Con recomendaciones · VPA: …». El encabezado dice «N sin fecha · M con rec.» |
| Preparar para mañana | Las recomendaciones en versión compacta |
| Entrega de guardia | Sección nueva **«Se operan hoy · con recomendaciones»**, después de Posoperados: cirugía programada para el día del corte y valoración vigente con recomendaciones |
| Censo impreso | Anexo final «Recomendaciones de listos y programados · N». En «Imprimir» hay un interruptor para quitarlo; viene encendido de fábrica |

- El valor de la base se renombró de `condicionada` a `apto_con_recomendaciones`.
- La palabra «condicionado» ya no aparece en ninguna pantalla ni en el impreso.

### Entrega 2 · Programar sin pregunta

- **Sin pregunta.** «Programar cirugía» ya no pregunta «¿completo y apto?». La pantalla muestra el
  estado:
  - **«Listo para programar»**, o «Listo · con recomendaciones», con su evidencia: «VPO apto 3 dic ·
    VPA apto c/rec. 3 dic · labs vigentes hasta el 2 ene».
  - **«Completar protocolo»**, con la lista «Lo que falta».
- **«Algo lo detiene».** Es opcional y solo aparece cuando el paciente está listo. Pide un toque,
  más el texto en «Piel» y en «Otro».
- **Aviso de laboratorios.** «Labs vencen en N días» sale en amarillo, en el renglón y en la
  pantalla. Lo calcula la app con la vigencia que ya trae el censo.
- **Ficha.** La línea del pendiente dice «Completar protocolo · Falta: …» o «Listo para programar ·
  Espera material · 3 d».
- **Les falta algo.** Desaparece «Lo pidió».
- **Ahora.** Solo «Completar protocolo» pesa. El listo dice «… está lista para programar: espera la
  fecha».

Qué hace cada opción de «Algo lo detiene»:

| Opción | Efecto | Pendiente |
|---|---|---|
| Material no disponible | Sigue en Listos con «Espera material · N d» | Nace «Material de osteosíntesis», o se liga si ya existía |
| Sin tiempo quirúrgico | Sigue en Listos con la leyenda. Se quita con «Ya hay tiempo» | Ninguno |
| Piel o infección en el sitio | Sale de Listos | «Piel o infección en el sitio: …» |
| Otro | Sale de Listos | El texto escrito |

Cómo termina una detención:

- Termina sola cuando se cierra su pendiente o cuando se programa la cirugía.
- «Deshacer» funciona durante 10 minutos, para quien la puso o para el jefe.

## 2. Base de datos

| Migración | Qué hace |
|---|---|
| 0450 `recomendaciones_escritas` | Renombra el valor del enum. Las restricciones nuevas son NOT VALID por los datos viejos: «con recomendaciones» exige texto, «apto» va sin texto, y el texto cabe en 500. La idempotencia pasa a ser por servicio. `fn_capturar_valoracion` toma el servicio de la sesión y usa `app.fecha_local`. Nuevas: `fn_deshacer_valoracion` y `fn_corregir_recomendaciones`. |
| 0451 `programar_sin_pregunta` | `datos.condicion` vale `listo` o `le_falta`. Tabla nueva `programar_detenciones` con `unidad_id`/`servicio_id`, llaves compuestas y RLS forzado por `app.servicio_id()`, sin delete. Nuevas: `fn_detener_programar` y `fn_quitar_detencion`. `app.programar_json_de` incluye las detenciones. Se retiran `fn_confirmar_programar`, `fn_condicionar_programar`, `fn_deshacer_condicion`, `programar_condicion_viva` y `programacion_servicio`. Los eventos viejos quedan como historia. |
| 0452 `entrega_con_recomendaciones` | Agrega la sección `programados` a `app.entrega_de_guardia()`. |

- `src/tipos/bd.ts` se regeneró con el generador después de la fusión. Es idéntico al que se
  obtiene con 0001–0452.
- La lista blanca de `999_guardas_globales.sql` une la de m2 (`fn_actualizar_agregado`) con las
  funciones nuevas.

## 3. Migración de datos

Ensayo de staging: base `v1_staging` con el árbol de `origin/foundation` 0001–0445, la simulación y
la demo de la corrida 6. Encima se aplicaron 0450–0452.

| | Antes | Después |
|---|---|---|
| Programar abiertos | 5 condicionado · 6 listo | 4 le_falta · 7 listo |
| Faltantes abiertos | material 1 · control metabólico 1 · suspender anticoagulante 1 · valoración otro servicio 2 | Detenciones activas: material 1 + otro 4, cada una con su mismo pendiente |
| Valoraciones vigentes «apto» con nota | 4 | 0: las 4 se reclasificaron como «Reclasificada (0450)» y se capturaron de nuevo como «con recomendaciones», con el mismo día, autor y texto |
| «Condicionada» con nota | 2 | 2 «apto con recomendaciones» |

- El paciente que esperaba material vuelve a «listo», con su leyenda.
- «Espera material · N d» no se reinicia, porque la detención conserva la fecha del pendiente.
- Después se sembró la demo de la corrida 7: un paciente «listo con recomendaciones» y uno con
  «Algo lo detiene».
- Las lecturas funcionan: la entrega trae «programados 1».
- 999 sale en verde.

## 4. Resultados (árbol fusionado)

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | OK |
| `npm run pruebas` | 102 archivos · 1080 pruebas ✓ |
| `npm run build` | EXIT 0 |
| `npm run formato:verificar` | «All matched files use Prettier code style!» (115 archivos) |
| `BASE_REF=origin/develop npm run verificar` | EXIT 0: migraciones en orden (solo el aviso de huecos de siempre), frontera, secretos y aislamiento ✓ |
| `BD_LOCAL=v1_valoraciones npm run bd:todo` | EXIT 0 · 95 ✓ |
| `npm run supabase:probar` (stack propio, puerto 57322) | EXIT 0 · 95 ✓ |
| `scripts/probar-demo.sh` (`BD_LOCAL=v1_demo`) | EXIT 0, todo ✓ |
| e2e completo, Chromium, `--trace off` | 460 en la lista: 330 ✓, 126 omitidas (capturas y WebKit opcional), 4 ✘ en la primera vuelta. Las 4 eran pruebas viejas que no conocían el cambio: «Apto» ahora guarda en un toque, el aviso dice «VPA: apto» y el impreso manda `anexoRecomendaciones`. Ya corregidas, `censo-impreso` y `recorte-fotos` completas: 16 ✓ |
| Simulación de staging | ver §3 |

Capturas a 390 y 1280 en `docs/capturas/v1-recomendaciones/`:

- 01: valoración con recomendaciones
- 02: ficha con las recomendaciones arriba
- 03: Listos para programar
- 04: programar sin pregunta, con «Espera material · 3 d»
- 05: «Algo lo detiene»
- 06: entrega «Se operan hoy»
- `07-impreso-anexo.png`: el anexo del impreso

Las capturas se generan con `CAPTURAS_V1=1` (`e2e/capturas-v1-recomendaciones.spec.ts`).

La zona `EmbudoProgramar` se quitó de `scripts/verificar-aislamiento.mjs`, porque ya no queda
`America/Merida` ahí. La prueba quedó en 17.

## 5. Decisiones tomadas

1. **Material no bloquea.** «Material no disponible» y «Sin tiempo quirúrgico» dejan al paciente en
   Listos con su leyenda. Solo piel y otro lo sacan.
2. **Sin tiempo quirúrgico no crea pendiente.** Es una leyenda, y se quita con «Ya hay tiempo».
3. **Las valoraciones capturadas no se editan.** Corregir anula y captura de nuevo. Así lo pide el
   candado de censo y queda la historia.
4. **Los «apto» viejos con comentario se reclasificaron como «con recomendaciones».** Ese
   comentario se pedía con la pregunta «¿Alguna recomendación?».
5. **«VPO» conserva su título.** El cambio de dueño de la valoración es de la entrega 4.
6. **El anexo del impreso viene encendido de fábrica.** Se apaga desde «Imprimir».
7. **No se construyeron «Ya están en las indicaciones», «Convertir en pendiente» ni «Agregar foto de
   la valoración».** Aparecen en §11 de la propuesta, pero no en el alcance de las entregas 1 y 2.
8. **El aviso al guardar dice «VPA: apto» o «VPO: apto con recomendaciones».** Antes decía
   «Valoración VPA: …». El formato nuevo es el de §11 de la propuesta: «VPO: no apto por ahora».
9. **El médico de base asigna, pero no completa la valoración.** No se cambió nada de esa regla.

## 6. Lo que queda listo para las entregas 3 a 7

- **Detenciones.** `programar_detenciones`, con su motivo y su pendiente ligado, es el lugar
  natural para «En evolución · no apto» y para la pelota de la entrega 6. Ya guarda fecha y autor,
  que sirven para medir los tiempos por pelota.
- **Deshacer.** `fn_deshacer_valoracion` anula la valoración y reabre su pendiente. La entrega 3
  solo tiene que agregarle los hijos que nazcan del no apto.
- **Texto de la valoración.** `valoraciones.nota` ya acepta hasta 500 letras con salto de línea,
  así que sirve también para el motivo del no apto.
- **Programar.** `programar_json_de` ya trae las detenciones. «Les falta algo» puede agruparse por
  pelota sin cambiar la base.
- **Multiunidad.** Todas las funciones nuevas toman el servicio de la sesión en su primera línea, y
  la prueba 450 siembra dos unidades.

## 7. Preguntas abiertas

1. ¿El anexo del impreso debe venir encendido de fábrica o lo decide la jefatura en su plantilla?
2. «Sin tiempo quirúrgico»: ¿debería caducar sola, por ejemplo al día siguiente, o se queda hasta
   que alguien toque «Ya hay tiempo»?
3. «Labs vencen en N días»: hoy avisa desde 3 días antes. ¿Le sirve ese umbral?
4. La sección «Se operan hoy» de la entrega solo trae a los que tienen recomendaciones. ¿Debe traer
   a todos los que se operan al día siguiente?
