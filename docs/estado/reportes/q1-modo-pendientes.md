# q1 · Modo pendientes (Pieza 2)

Rama local `q1-modo-pendientes`, desde `origin/foundation` (f34e893) e integrada después con
`origin/foundation` tres veces: cd46e2e (arreglo de la demo; sin conflictos), 434da98 (secciones
plegadas de s1; las props `modo` y `usuario` conviven) y b0ca23a (pase de visita de p2 y cierre de
valoraciones de v3; conflictos en `hoy/page.tsx`, `HoyEnElPiso.tsx`, `ahora.ts` y `bloques.ts`,
conciliados: «Pase», «Continuar en la X», «Les falta algo» por pelota y la puerta al modo
conviven; menú Resumen · Censo · Pase de visita · Ingresar · Modo pendientes · Entrega; demo
`corrida=11`). Fuente: Pieza 2 de
`docs/propuestas/pase-de-visita-modo-pendientes-y-secciones.md` y la maqueta
`docs/maquetas/pase-de-visita-y-modo-pendientes.html` (§«modo»). Sin push ni PR. Solo datos
ficticios. No se tocó `CicloPendiente.tsx`, el embudo de la valoración ni `EmbudoProgramar`; de
`HoyEnElPiso.tsx` solo cambió la entrada de la tarjeta «Ahora» (ver abajo).

## Qué quedó

| Pieza | Estado |
|---|---|
| Base (0490–0491) | `pendiente_tomas` admite `origen = 'modo'` con `tanda_clave` y `ultimo_avance_en`, y motivos de soltada nuevos (hecho, otro_lo_hizo, paso, mas_tarde, inactividad, otra_tanda). Tablas nuevas `pendiente_aplazamientos` («Más tarde» / «No se pudo» con motivo y nota ≤140) y `pendientera_presencias` (quién tiene el modo abierto y en qué aparato). Las tres con `unidad_id` + `servicio_id`, llaves compuestas a `servicios`, RLS activo y forzado, políticas por `app.servicio_id()`, sin `delete`. Funciones `security definer` que toman el servicio y la persona de la sesión en su primera línea: `fn_modo_tomar` (idempotente por tanda; si otro ganó un pendiente, dice quién), `fn_modo_soltar`, `fn_modo_aplazar` (idempotente por clave + servicio), `fn_modo_latido`, `modo_version` (barata, para el sondeo) y `modo_estado`. **Solo residentes**: cualquier otro tipo recibe `42501 · solo_residentes`. Ajustes en `app.modo_ajustes()` (45 min sin avance libera la toma, «¿Sigues?» a los 35, «Más tarde» vuelve en 60 min, 3 «no se pudo» = atorado, tandas de 6). Pruebas en `supabase/tests/490_modo_pendientes.sql` con dos unidades (la vecina no ve ni toca nada). |
| Dominio puro `src/lib/dominio/pendientera/` | Qué entra al modo (`entraAlModo`: ni prioritarios, que van aparte, ni «Programar», ni «A cargo de otro servicio»), puntos por tarea (`tareas.ts`, nunca se muestran), clase y lugar de cada pendiente (`clasificacion.ts`: escritorio / recorrido / ambos), tandas por clase y zona con la ruta por cama y los graves primero (`tandas.ts`), el porqué en ≤3 frases con palabras del servicio, las exclusiones (oculto, tomado por mí u otro, aplazado por mí, de otro lugar) y equipo/relevos (`modo.ts`). Un solo cálculo para el modo y para la tarjeta «Ahora» (`sugerenciaDelModo`). 48 pruebas en `pendientera.test.ts` (orden, exclusiones, lugar, tandas, propiedades de cobertura/determinismo, lectura robusta del estado, mapper del censo). |
| `/pendientes` en el teléfono | Pantalla completa sin pestañas ni menú (`MarcoPiso pantallaCompleta`). Propone la tanda («Sigue», dónde, porqué numerado, «Después:», lo que lleva el compañero), luego un pendiente a la vez con su acción ahí mismo (reutiliza `usePiso().resolver`: imprimir solicitud, «Ya la entregué», capturar labs, «Hecho: transfundido», embudos, preguntas; el resto «Hecho» con «Deshacer»). «No ahora» abre la hoja: «Más tarde» (sin motivo) o «No se pudo, porque…» con los 7 motivos (Otro pide nota ≤140) y «Seguir con la 307». «Ver todos los pendientes del piso» a un toque. «Por ahora, nada más para ti» con lo que espera respuesta, lo que lleva el compañero, lo que no se pudo y lo dejado para más tarde. Salir no castiga: al volver retoma donde iba. |
| Prioritario del jefe | Interrumpe en el acto (mismo `elQueSeMuestra` de Resumen de piso), con «En pausa: … · Vuelve sola al terminar». Botones de `BotonesPrioritario` (exportado de `_piso/Prioritarios.tsx`): «Voy yo» y, para quien lo tiene o a quien se lo asignaron, «No se pudo». No admite «Más tarde». |
| Compañero | Sondeo cada 8 s de `modo_version` (y latido cada 30 s con la pestaña a la vista); si cambió, `router.refresh()`. Sin websockets. Lo que toma otro sale de mi propuesta y aparece en «El equipo». |
| Escritorio (≥1024 px) | La mesa: barra lateral, franja del prioritario, tres columnas (Lo mío en curso / Lo que sigue con «De recorrido · los lleva quien camina» / El equipo y Relevos de hoy). Atajos ↑ ↓ Enter N. Segmento Recorrido / Escritorio (se recuerda en el aparato). «Piso: N abiertos · M tomados · hh:mm». |
| Lugar | Con alguien del equipo en computadora, a quien camina con el teléfono ya no se le proponen las impresiones (las lleva quien está en computadora); a quien está en computadora y alguien camina, lo de pie de cama se le muestra como «De recorrido». |
| Tarjeta «Ahora» de Resumen de piso | Es la puerta: el mismo cálculo (`usePantallaModo` + `sugerenciaDelModo`). Residente: «Entrar a modo pendientes» o, con tanda a medias, «Modo pendientes · Título · 2 de 4 · Volver al modo». Base y jefe siguen con su tarjeta de siempre. Se eliminó de `ahora.ts` el cálculo viejo de la sugerencia (peso/lugar) para que no haya dos. |
| Menú | Destino «Modo pendientes» en la barra lateral y renglón en «Más» del teléfono, **solo residentes** (`destinosDe(…, tipo)`). Base o jefe que abren `/pendientes` ven «El modo pendientes es para los residentes…» con regreso a Resumen. |

## Lo que propone el modo con la demo (corrida 8, 3 dic 16:14, Valeria Chi Puc R4, teléfono, sola)

Con los prioritarios del jefe activos (la demo trae 3), el modo **no propone nada**: abre con el
prioritario (`390-0-prioritario-interrumpe.jpg`). Para ver el resto, en la base local de capturas se
retiraron. Orden que propone entonces (`390-3-ver-todos.jpg`):

| # | Tanda | Dónde | Por qué la pone ahí |
|---|---|---|---|
| 1 | Solicitar ambulancia | Cama 326 | Lo urgente del servicio (transfundir, Hb posquirúrgica, ambulancia) va antes que todo. Además acerca el egreso de la 326. |
| 2 | Imprimir solicitud de transfusión | Cama 322 | Urgente (la 322 es la anemia posquirúrgica grave de la demo). |
| 3 | Transfundir · la 325 | Cama 325 | Urgente; la pidió Sofía Dzul Canul (guardia A), que ya no está: el relevo es de quien siga. |
| 4 | Imprimir 6 solicitudes de rayos X | 3 en urgencias | Acerca a 3 pacientes de urgencias a estar listos para programar; 2 llevan más de lo esperado sin cama; uno está grave. |
| 5 | Pedir 6 valoraciones o interconsultas | 3 en urgencias | Lo mismo: protocolo de quien espera cama en urgencias. |
| 6 | Imprimir 4 solicitudes de laboratorio | 4 en urgencias | Ídem. |
| 7–9 | Rayos X / valoraciones / laboratorio | 2 en recuperación | Pacientes en espera de cama en recuperación con protocolo incompleto. |
| 10 | Imprimir 6 solicitudes de rayos X | Camas 306 a 329 | A la 328 y la 329 solo les falta esto para estar listas para programar. |
| 11 | Pedir 6 valoraciones o interconsultas | Camas 302 a 327 | A la 306 le faltan dos cosas para programar (y es grave). |
| 12 | Imprimir 6 solicitudes de laboratorio | Camas 301 a 319 | A la 319 solo le falta esto. |
| … | Recabar tele de tórax (310), Egresar la 324 y la 326, revisar VPO de la 310 | | Destraba la valoración preoperatoria; libera cama. |
| … | TAC de control y donadores de la 306 | | Grave. |
| … | Traslados y valoraciones viejas (312, 316, 310, 317) | | Pasan del tiempo de alerta del servicio. |
| … | Actualización de hoy (325, 230, 312, sin cama) | | Pacientes a cargo de otro servicio sin nota de hoy. |
| al final | Esperar respuesta de la UMAE, recabar glucosa central | | Son «recabar»: se espera a otro; van al final salvo que nadie más pueda. |

Cuando Ricardo May Couoh (R3) entra en la computadora y toma «Solicitar ambulancia», a Valeria en
el teléfono le quedan 23 (de 112): las impresiones se las deja a quien está en computadora y le
propone «Transfundir · la 325» (`390-4-propuesta-con-companero.jpg`), con «Ricardo May Couoh, en
computadora: solicitar ambulancia, 0 de 1».

Pesos (en `tareas.ts`, nunca se muestran): urgente 100 (y por encima de todo como escalón), grave
40, «para estar listo» 50, «solo le falta esto» 30, «le faltan dos» 15, destraba la valoración 20,
revaloración 40, egreso 45 + egresar 25, espera cama 35 (+15 si pasa el umbral del servicio),
relevo 15, del jefe 10, antigüedad +1 cada 4 h (tope 18), alerta del servicio 10, «recabar» −40,
«otro no pudo» −30. Una tanda vale lo de su mejor tarea + 5 por cada tarea más (tope 20).

## Decisiones y lo que no se hizo

- **Sin horarios inventados.** No hay cuenta regresiva ni «Laboratorio recibe hasta las 9:00»: el
  servicio no tiene esos horarios en la base. Punto preparado: `HorariosDelServicio` en
  `pendientera/tipos.ts` y `EntradaModo.horarios` (hoy siempre vacío), anotado para cuando exista la
  configuración.
- **«Quién tiene la pelota» (v3)**: `pendientera/pelota.ts` usa `pelotaDelPaciente` de
  `censo/pelota.ts` (`pelotaDe = pelotaDeV3`). La VPO/VPA viva cuya pelota no es nuestra
  (interconsultante, estudio, paciente, jefatura) no se propone y se cuenta en «esperan
  respuesta». Lo demás del protocolo ya pedido, que v3 llama «Esperando estudio», sigue en el modo
  como «recabar» (ir por el resultado es tarea del piso; va al final por su peso): así lo muestra
  la maqueta («Recabar electrocardiogramas (3)»). Si se quiere que salga del modo, es un cambio
  en esa función.
- **«A la tercera lo ve el jefe como atorado»**: el ajuste (`atoradoVeces = 3`) y los «no se pudo»
  quedan en la base, pero la vista del jefe no se tocó (es de M4). La hoja no promete lo que aún no
  pasa: dice «Se anota con tu nombre. Ninguna de las dos cambia la antigüedad del pendiente.»
- **«Se opera mañana»** (de la maqueta) no entra a las razones: no hay dato confiable en el renglón
  del censo; queda para cuando la programación lo mande.
- **Relevo**: «la pidió X, que ya no está en el modo» se dice cuando quien la pidió no tiene el modo
  abierto y hay alguien activo; no tiene ventana de tiempo.
- **Prioritario sin asignar**: la maqueta muestra «Voy yo · No se pudo»; la base solo deja «No se
  pudo» a quien lo tiene o a quien se lo asignaron (0380), así que antes de «Voy yo» solo se ve
  «Voy yo».
- Frases por paciente, no por tarea («3 en urgencias», no «6»); de una persona sin cama no se
  supone el género («Acerca a quien espera en urgencias a poder programarse»).
- `e2e/hoy-en-el-piso.spec.ts` (tarjeta «Ahora»): para el residente la tarjeta ya no es
  «Empezar» a la ficha sino «Entrar a modo pendientes»; la prueba comprueba que el modo propone lo
  mismo que dice la tarjeta.
- Prueba e2e «volver a entrar»: dentro de la ventana de entrega la tarjeta «Ahora» es la entrega
  (gana por escalón), así que la prueba entra por «Más → Modo pendientes»; fuera de la ventana
  comprueba la tarjeta. No depende de la hora.

## Capturas (`docs/capturas/q1-modo-pendientes/`)

Demo sembrada en el Supabase local propio (`scripts/demo.sh simular` + `sembrar`), con
`CAPTURAS_Q1=1 npx playwright test e2e/capturas-q1-modo-pendientes.spec.ts`. 390 px (teléfono) y
1280 px (escritorio), claro y una en oscuro: prioritario que interrumpe, Resumen con la puerta,
propuesta, «Ver todos», propuesta con compañero, tarea, «No ahora», mesa con propuesta, mesa en
curso, mesa con el equipo. Revisadas contra la maqueta: misma jerarquía (Sigue / título / dónde /
porqué numerado / Después / compañero / Empezar · No ahora / Ver todos; mesa de tres columnas con
atajos al pie). Diferencias: sin horarios (arriba) y sin «Por ahora, nada más para ti» con la demo
(el piso nunca queda vacío; lo cubre la e2e).

## Verificación

Sobre el árbol final (tras la tercera integración, b0ca23a):

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` | 109 archivos, 1227 pruebas en verde |
| `npm run build` | correcto |
| `BASE_REF=origin/develop npm run verificar` | migraciones, frontera, secretos y aislamiento en verde |
| `BD_LOCAL=q1_pendientes npm run bd:todo` | en verde (incluye 490_modo_pendientes y 999) |
| `scripts/probar-demo.sh` | en verde |
| `scripts/bd-reloj.sh "07:02" "23:55"` | las dos horas en verde |
| `npm run supabase:probar` (stack propio recién reiniciado) | en verde |
| `npm run tipos:bd` sobre el stack propio | `src/tipos/bd.ts` sin cambios |
| e2e completa, Chromium `--trace off` | 363 en verde, 127 omitidas (capturas y WebKit, por variable), 0 fallas (19.9 min) |

Antes de la tercera integración, la primera corrida completa tuvo 2 fallas: `hoy-en-el-piso.spec.ts` (esperaba «Empezar» a la
ficha en la tarjeta del residente; se ajustó, ver arriba) y `labs-bateria.spec.ts` (1440 px: un
diálogo tapó el botón bajo carga; sola pasó, y en la segunda corrida completa también). Las seis
e2e nuevas de `modo-pendientes.spec.ts` (tanda de punta a punta, «No se pudo», interrupción por
prioritario, dos residentes, volver a entrar sin recargar, solo residentes) pasan en las dos.
