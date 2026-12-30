# Rendimiento · actualizado 26-dic-2026

Rendimiento mide y dice qué está lento; lo corrige la sesión dueña. Metas (`docs/mando/PLAN.md`, rama `mando`): respuesta al toque en 0.1 s; lo ya visto en 0.3 s; lo nuevo en 1 s; 95 % de los cambios en el otro equipo en 2 s o menos; sin peticiones fallidas. Todo se midió en una copia local, con datos ficticios y equipos simulados en Chromium. **Los conteos son firmes; los segundos son orden de magnitud.** Nada en teléfonos reales, en Safari ni en la nube.

## Qué funciona hoy
- Auditoría del 23-dic: siete auditores y un verificador sobre `751a3a3f`; segunda ronda sobre `0776fe83`. Prueba con 10 a 100 personas el 24-dic sobre `12dd06df`. Ya eran rápidas el 23-dic: palomear un pendiente (0.04 s), abrir la ficha de una cirugía (0.1 s) y elegir material (0.1 s).
- Correcciones unidas entre el 23 y el 24-dic: bloqueo por inactividad (188), lista de pendientes caída (191), guardado sin respuesta (189, 192, 193), base (201), aviso propio que releía dos veces (200), pantallas armadas dos veces (203), ficha en una lectura y miniaturas (204), fotos sin bloquear (202), Quirófano (197, 207, 212), Material (198), volver a lo ya visto (213).

## Punto de partida: 23-dic y después, medido el 24-dic-2026
**Antes:** `0776fe83`. **Después:** `98b1aeaa`, con las correcciones; la app es la misma en `4d66d0a`. Una persona, base local sin límite de núcleos, 15 ms por viaje a la base («lejos», 80 ms). Computadora simulada sin freno, salvo el PIN (iPhone) y las fotos. Mediana de 5 tomas sin contar la primera; al entrar por primera vez, 5 sesiones nuevas; «Pasar por 5», 3 tomas; «Completar», 12 respuestas. Los renglones con ¹ se repitieron el mismo día con los guiones ya corregidos. **Los guiones se reescribieron: contra el 23-dic solo cuentan las diferencias grandes.**

| Acción | 23-dic | Después | Meta |
|---|---|---|---|
| Entrar a Censo (jefe / residente) | 0.84 / 1.18 s | 0.77 / 0.63 s; lejos, 1.24 / 1.12 | Sí; lejos, no |
| Entrar a Hoy | 1.37 / 1.25 s | 0.65 / 0.61 s; lejos, 1.19 / 1.10 | Sí; lejos, no |
| Entrar a Pase | 1.52 / 1.72 s | 0.70 / 0.64 s; lejos, 1.14 / 1.08 | Sí; lejos, no |
| Volver a Censo, Hoy, Pase o Pendientes | 0.8 a 1.7 s | 0.05 a 0.17 s, también lejos | Sí |
| Volver a Mi servicio / colegiada | en el renglón de arriba | 0.41 / 0.41 s; lejos, 0.96 / 0.90 | **No** (0.3 s) |
| Ficha completa | 0.84 s, 30 viajes; lejos, 2.4 s | 0.17 s, 2 a 21 viajes (parte llega adelantada); lejos, 0.42 s | Sí |
| Pasar rápido por 5 pacientes | 2.6 a 4.2 s; lejos, 15.5 s | 0.14 s; lejos, 0.66 s | Sí |
| Agregar un pendiente | la hoja se cierra en 2.1 s | «Guardando» en 0.03 s, la pantalla se puede usar en 0.11 y la hoja ya no se ve en 0.5 ¹ | Sí |
| Contestar en «Completar ingreso» | 0.8 a 0.9 s | la siguiente entra en 0.15 s; lejos, 0.39 s ¹ | Sí |
| Guardar: viajes de quien guarda | 102 a 107 | 45 (45 a 88) ¹ | sin meta |
| Entrar a Hoy tras el PIN | 2.9 s, 89 viajes | 0.65 s, 59 viajes | Sí |
| Mover una cirugía | 1.4 s, 78 viajes; lejos, 2.1 s | se ve en 0.03 s y queda en 0.10 s, 23 viajes; lejos, 0.04 y 0.24 s | Sí |
| Entrar a Mi servicio | 0.62 s; lejos, 1.35 s | 0.51 s; lejos, 1.09 s | Sí; lejos, no |
| Cambiar de semana | 0.7 s | 0.09 s; lejos, 0.2 a 0.3 s | Sí |
| Buscar un diagnóstico, lejos | 2.6 a 3.1 s | 0.07 a 0.15 s tras la última tecla ² | Sí |
| Ver las 4 fotos del Pase | 1.35 a 3.7 s | 0.03 a 0.18 s, según el equipo ² | Sí |
| Abrir una radiografía, completa | 0.5 a 1.7 s | computadora 0.27, iPhone 0.56, Android medio 0.69 s; **Android básico, 2.9 s** | Sí; Android básico, **no** |
| Ver la foto recién tomada | 1.2 a 4.6 s | 0.03 a 0.09 s, según el equipo ¹ | Sí |

Medidos sin renglón en el 23-dic: palomear, 0.04 s; que otra persona vea lo guardado, 1.0 s (lejos, 2.0, justo en la meta; la toma más lenta, 3.0); Pendientes por primera vez, 0.40 / 0.67 s (lejos, 0.60 / 1.11); colegiada por primera vez, 0.56 s (lejos, 1.01).
¹ La primera medición usó una sonda aparte. Con los guiones corregidos cambió poco: «Completar», de 0.13 a 0.15 s; viajes, de 47 a 45; foto, de 0.06–0.14 a 0.03–0.09 s. «Agregar» quedó igual. ² El diagnóstico se mide hasta la respuesta de la base, sin contar que se pinte; el Pase, desde los cuadros vacíos. No consta que el 23-dic se midiera igual.

**Por qué no cumplen.** *Volver a Quirófano* espera otra vez unos 20 viajes a la base antes de mostrarse, 10 de ellos en fila; los módulos de Piso enseñan lo que ya tenían (fases 7 y 8). *La primera vez, con la base lejos,* son de 8 a 10 viajes en fila de 80 ms: depende de dónde quede la base. *La radiografía en Android básico* baja por una red simulada de 1.6 Mbps; la segunda vez abre en 0.4 s.

## Guardados de la fase 1, punto de partida, 24-dic-2026 (`98b1aeaa`)
`guardados.mjs`, mediana de 5 tomas, computadora. Todos responden al toque en menos de 0.01 s (botón ocupado u opción marcada) y ninguno falló. Viajes: los de quien guarda en los 5 s que siguen, y salvo en el proveedor la mayoría ocurre después de verse guardado; entre paréntesis, el máximo. El estado ya no se cambia a mano: se midieron los dos caminos que quedan. Los demás guardados de `docs/propuestas/fase-1-guardados.md` no se han medido.

| Guardado | Se ve que quedó | Lejos | Viajes |
|---|---|---|---|
| Alergias («sin alergias» o una marcada) | 0.20 s | 0.34 s | 41 (85) |
| Cama | 0.14 s | 0.33 s | 90 (92) |
| Estado: «Alta demorada» / «Empeoró» | 0.28 / 0.27 s | 0.47 / 0.47 s | 92 (136) |
| Egreso por sus medios (repetido el 25-dic, 3 corridas) | 0.27 s | 0.47 s | 75 (115) |
| Cirujano, sangre y notas (se guardan juntos) | 0.28 s | 0.66 s | 34 (92) |
| Respuesta del proveedor | 0.15 s | 0.55 s | 10 (14) |

## Varias personas a la vez, 24-dic-2026 (`12dd06df`, ya con las correcciones)
Supabase local con 2 núcleos y 1 GB para la base, parecido a Micro. Cada persona abre una pantalla por minuto y guarda cada 5 minutos. Mediana, una corrida de 45 s por fila (dos con 50). Sin que nadie guarde, abrir tarda 1.0 s con 50 personas y 5.9 s con 100 (0.2 % con error).

| Personas | Abrir | Ver lo que otro guardó | Peticiones con error |
|---|---|---|---|
| 10 | 2.3 s | 5.1 s | 0 |
| 20 | 5.2 s | 12.4 s | 0 |
| 30 | 14.7 s | 19.4 s | 1 % |
| 50 | 17.3 y 24.5 s | 21.5 y 33.2 s | 10 y 15 % |
| 100 | 27.2 s | ninguna terminó | 33 % |

## Qué falta o falla
- **No aguanta 50 personas.** Cada guardado hace que todas las pantallas del servicio relean casi todo (unas 40 consultas), incluido el censo completo. Es la fase 3 (Base) y la 4 (Piso).
- Volver a Quirófano, y una radiografía en Android básico, no cumplen la meta (arriba). Guardar un estudio ocupa la pantalla 0.4 s en computadora, 1.5 en iPhone, 1.6 en Android medio y 5.6 en Android básico, si la persona no cierra la hoja. El aviso de prioritarios que tapaba «Deshacer» al egresar lo corrige el PR 240 (Piso).
- No se midió cuánto tarda la miniatura suelta de una radiografía. Falta probar con proveedores, colegiada y dos equipos por persona, con dos o más hospitales, en la nube y en teléfonos reales.

## Archivos y tablas que son suyos
Ninguna tabla. `scripts/rendimiento/`: los guiones para repetir todo esto; cómo correrlos, en su `LEEME.md`. Aparte existen `e2e/medicion-*.spec.ts` y `e2e/rendimiento-pantallas.spec.ts`.

## Reglas que no se ven en el código y por qué
- La prueba de carga es con 50 y 100 personas, y la final con 300 en tres hospitales (Ángel, 24-dic).
- Grave, alergias, altas, cierres, apartar lugar y folios esperan la confirmación de la base: mostrar algo no guardado sería un riesgo clínico.
- La miniatura nunca sustituye a la radiografía, y ver una se registra aparte (Ángel, 23-dic).

## Trampas conocidas
- Cómo montar, qué equipos se simulan y cómo se hace la carga: en el `LEEME.md` y en `comun.mjs`. Medir hasta que la persona ve el resultado, no hasta que acaba una animación.
- Dos guiones a la vez se quitan la sesión y mezclan sus viajes: siempre de uno en uno. La carga no incluye el servidor de Next, y todos eran médicos y residentes de un mismo servicio. Repartir las relecturas en 10 s no sirvió con 50 personas: 19.7 s para abrir y 33.6 para ponerse al día.
- No usar «13.7 a 2.1 s con 30 personas», de la primera ronda: el verificador la descartó.

## Qué usa de otros módulos y qué usan de él
Usa la app completa y los datos de demostración. Todos los módulos usan sus metas y mediciones para cerrar una fase.

## Relevo
- **30-dic, 16:00 UTC · en qué voy (manda sobre lo de abajo):**
  - **435 y 432, dictaminados: pasan.** El 435 ya está unido. El 432 también.
  - **Completas (16:10 UTC):** el 432 ya está unido. La que pidió el Project Manager es la **52787266260** (4d063bc82), en fila tras la programada 52780628406 (674b3917f). De cada falla: prueba o app, y de quién. En verde, Ángel enciende la protección de Acceso. Ya explicada: «fin de mes» simula las 23:50, tardó 10 min 41 s y cruzó la medianoche (prueba; avisado a Base, sugerí 23:30).
  - **146 de Administrativo, «Su turno» solo al recargar (dda39fbb8): PASA, dictamen entregado.** El Project Manager pregunta una cosa a Ángel. **Queda un punto reservado para la sesión de Seguridad:** se lo paso por mensaje cuando exista; el detalle no va aquí (lo tiene el Project Manager).
  - **442 de Piso, listas sin freno** (96b5d8f16, borrador, rama `piso/listas-con-freno`): leído, sin falla grave a la vista, MCP sí. Viene un sha nuevo, más ligero (`getComputedStyle` una vez por contenedor): toque real y costo con ese, cuando Piso avise que `listas-con-freno` pasó completa. Por comprobar: cambio ajeno que se tome por gesto propio (`esDelGesto`), costo de vigilar más listas con unos 60 pacientes, cada lista nueva al final y en medio, y «N hechos» en iPad (0.3 s). Fuera a propósito: flechas del pase y de la ficha, e Intro en el buscador.
  - **Ritmo de entrega con la lista al final (435, b56f9e145), entregado al Project Manager:** a ritmo real no cuentan 6 de 337 toques (1.8 %) y 0 en otro paciente; cada 0.7 s, 34 de 324 y 0 (antes 8). Ninguna lista se queda sin responder: peor espera, 1.4 y 2.5 s. Falta el modo pendientes (fase B).
  - **442, versión final 21af711e0:** en prueba con `a668e3a1589c2f86e`. Piso mandará antes un arreglo corto y urgente (tras imprimir o compartir una solicitud, la pantalla deja de ponerse al día): ese va primero.
  - **Consulta 153 de Administrativo (apagar la página de pacientes): contestada por mensaje, 16:30 UTC.** Falta ver su versión cuando la construyan.
  - **Después:** toques perdidos a ritmo de entrega con la lista al final (prometido al Project Manager), la fase B (modo pendientes; Piso espera el número para `useRecorrida`; la primera medición de «Empezar» no sirve), y las del 140: 300 teléfonos recargando y un día normal, sin prisa (`a36b63b61042e191d`).
  - **Trampas:** aprobar solo lo probado en la versión que se une; comprobar con `git diff --name-only` antes de decir que dos PR no comparten archivos (me equivoqué con el 432 y el 441, ya corregido); un toque pedido a 540 ms puede caer pasados los 600: medir con el reloj de la página; WebKit de Linux (`webkit2gtk-driver`, sin instalar nada de Playwright) solo da clic de ratón; dos corridas a la vez chocan de puerto.
- **30-dic, 14:05 UTC · 435 (b56f9e145): PASA, dictamen entregado** al Project Manager y a Piso. Lo menor («N hechos» en iPad, 0.6 s de freno propio) y las otras listas sin freno van en otro PR de Piso, que reviso con toque real. La 228 y la 252 de `modo-no-cambia-de-paciente` fallan a ratos por la prueba (toca a los 0.8 s justos). **Sigue: 432 (4afa9f942, ya leído sin fallas), con toque real, con `a668e3a1589c2f86e`;** luego el ritmo de entrega con la lista al final, la fase B y, cuando avise el Project Manager, la completa.
- **30-dic, 12:47 UTC, del Project Manager:** el 430 ya está unido; siguen 434, 435 y 432, y luego la completa (él avisa). **El 435 (c7b55f3c8, corrección de Piso) es lo primero;** Ángel ya dijo que se publique en cuanto lo pase. **Pedido 140, decidido por Ángel: «Su turno» solo se actualiza al recargar, nunca sola.** Lo construye Administrativo y lo reviso yo; ya no se mide la propuesta de 30 segundos. Solo falta repetir 300 teléfonos recargando y un día normal, sin prisa (`a36b63b61042e191d`).
- **435, parcial:** lista al final, sin el arreglo 162 de 162 tocan a otro; con él, 0 antes de 0.59 s. Otros bordes, 0 en otro. Falta: lista de camas, hojas, «uno por uno», cambio propio al final, freno de más, e2e vecinas y WebKit de Linux (`$S/webkit/wd.mjs`; no comprueba dedo, rebote, barra ni teclado del iPhone). Las otras listas sin freno van en otro PR de Piso, que también reviso.
- **30-dic, 11:30 UTC · en qué voy.** El Project Manager decidió que el 339 se queda. Piso corrige aparte, en `piso/recorte-al-final`, la falla de la lista bajada hasta el final (con prioridad), y la siguiente completa espera a ese PR. Lo reviso **con toque real, no solo por lectura**: lista arriba, en medio, al final, teclado abierto, aviso que aparece o se va; además computadora e iPad, el pase y «uno por uno», que no se han probado. Guiones en la rama `rendimiento-guiones-339` (d8bfdc416, no se une); ya avisado a Piso.
- **Toques en entrega de guardia, Censo del jefe (fase C, falta mandarlo con la fase B):** a ritmo real no cuentan 4 de 272 en computadora y 1 de 271 en teléfono; con un cambio cada 0.7 s, 29 de 257 y 6 de 275. Racha más larga sin responder, 1.2 s. En otro paciente, 0 (antes del 339: 2, 0, 23 y 6). La fase B (modo pendientes) sigue corriendo con `a668e3a1589c2f86e`.
RELEVO 30-dic-2026 (11:10 UTC; manda sobre todo lo de abajo)
- **GRAVE en `develop` 3533f121, avisado a Piso y PM (11:10):** en Pendientes, teléfono, con la lista bajada hasta el final, si otra persona completa el último, el toque completa el pendiente de otro paciente (3 de 3 hasta 0.42 s; regresión del 339). En Censo abre la ficha de otro (ya pasaba). Causa por lectura: `quieto` en `recien-movido.tsx` acepta lugar igual en la página aunque el navegador recorte lo deslizado. Guiones en `racha/` (pruebas `fondo`). Al llegar la corrección tiene prioridad: probarla con toque real, en toda caja que deslice.
- **Toques en entrega de guardia, listas con el inicio a la vista:** no cuenta el 1.5 % a ritmo de entrega (uno cada 3.5 s) y el 6.3 % a uno cada 0.7 s; racha más larga, 1.2 s. Entregado. Falta el modo pendientes (fase B); Piso espera ese número para cambiar `useRecorrida` a espera por renglón.
- **434 de Piso (f0fa6d51f) y 433 de Material (c856b4097): pasan por lectura**, entregados. Orden del PM: 430, 434 y 432; con los tres dentro avisa para otra completa. Acceso no se enciende hasta una completa en verde.
- **Completa a mano (52719133931, develop 3533f121): en rojo, reporte entregado al PM y a Piso.** 10 fallas, 4 causas, todas de Piso. App: el freno del 339 toma el encabezado del Censo como renglón y se pierde el primer clic tras pasar a «Mi vista» (6 pruebas). Pruebas: `estado-en-la-tarjeta:341` (la corrige el 431), `completar-con-circulo:242`, y 1503 y 977 de SQL (cambian `session_replication_role` dentro de una función; Supabase no lo permite). El PM no une nada hasta después de las 12:00 UTC. La programada de la noche, solo si cambió algo.
- **339 (efbb6e3f3), 428 y 429: ya en `develop`. 431 de Piso (672ef84b1, solo pruebas): pasa**, entregado.
- **EN CURSO, pedido del PM (09:36): toques perdidos en Censo y Pendientes durante una entrega de guardia**, y si alguna lista se queda sin responder. Ayudante a668e3a1589c2f86e, guiones en `racha/` (fases A, C y B), 3533f121 contra 33bf3bb6, stack `entrada-medicion`. Por lectura: en las listas un renglón que no se mueve no se frena; con un cambio ajeno cada 0.4 a 0.6 s, uno que se mueve siempre podría no contestar; en el modo, `useRecorrida` frena 0.6 s todos los «Empezar» aunque no se muevan. Supuesto del ritmo real: 5 personas, un cambio cada 3.5 s entre todas. Va antes que el resto del 140.
- **432 de Piso (b309615f8), pedido por el PM, no urge:** leído, sin fallas graves, MCP sí; dictamen pendiente. Espera la medición anterior y la versión con el 430. Falta: correr las pruebas del 339 con él, medir si las listas largas se repintan al deshacer, y un segundo «Deshacer» antes de la lectura (`useRegreso` no conoce el id nuevo).
- **140, páginas del paciente: reporte parcial entregado.** Con 5 personas de personal: 100 teléfonos no se notan; 300 en «Su turno», tampoco; 300 recargando, dudoso (abrir p95 1.32 s, 2 lentas de 40). Falta: 50 teléfonos, dos pares más de 0 contra 300 recargando, la propuesta de 30 s y el día normal (a36b63b61042e191d, `paciente/avance.txt`). La propuesta de «Su turno» espera el sí de Ángel.
- **Después:** Material (a5d2ac96bdb82fc87, `r-material/PAUSA.md`). El 126 no empieza hasta que el PM avise. Limpiar al final los árboles y contenedores propios; el `.next` de `dev259` quedó compilado contra el stack aislado.
- **Base compartida: en la 1468;** la 1469 choca ahí. Usar los stacks aislados.
- La aplicación no me deja cancelar ni repetir corridas en GitHub; lanzar una nueva, solo si lo pide el PM.

RELEVO 30-dic-2026 (09:00 UTC; manda sobre todo lo de abajo)
- **Orden del PM, por bloques, antes de las 12:00 UTC:** (1) bloque A, hecho; (2) el 339 de Piso, quizá con el doble toque en «Hecho»: medir solo lo que cambió y lo que marqué, con «Compatible con MCP: sí / no»; (3) leer la completa de las 07:30 UTC al terminar y decir, de cada falla, si es la prueba o la app. No contestar los avisos del PM.
- **Completa a mano, decidido por el PM (06:55 UTC): una sola, sobre `develop`,** cuando avise que entraron el 427 (Piso) y el 339. Si a las 09:30 UTC el 339 no entró, lanzarla con lo que haya, siempre que el 427 esté unido y sus migraciones instaladas. Un solo reporte antes de las 12:00 UTC: de cada falla, si es la prueba o la app y a quién le toca. No encender nada. La programada, solo si cambió algo.
- **Para la completa:** el 427 ya entró (33bf3bb6) con sus migraciones; solo falta el 339. `donadores-cuantos.spec.ts` (:113, prueba; :143, Piso averigua) ya se sabe que cae: no investigarla.
- **1511 de Quirófano: pasa**, entregado. Reabrir una copia sigue sin cumplir 0.3 s (0.35 a 0.48).
- **136 de Piso (f4a4600a9 contra f55faa0e): pasa**, entregado a Piso (07:48). Menor: en teléfono, una precarga de más (`/pendientes?filtro=prioritarios`, 2 consultas). Para el 339: agrega a `/hoy` 14 a 28 KB comprimidos de JavaScript; ver si algo se carga dos veces.
- **Carga de las páginas del paciente: reanudada a las 08:57** (a36b63b61042e191d). Con 5 personas y sin pacientes se cumplen las metas (abrir 0.45 s y ver el cambio 1.57 s, p95); con 10, no. Falta 8 y luego 0, 100 y 300 teléfonos.
- **339 en efbb6e3f3: pasa**, compatible con MCP; entregado a Piso y PM (08:57). Menores para después: el freno de «Sigue igual» dura 0.53 a 0.57 s; toques propios seguidos, 35 de 96 perdidos. Falta que se una.
- **PR 428 de Base (4ccd52de2): pasa por lectura**, entregado a Base y PM.
- **Bloque A (PR 423): pasa y ya está en `develop`** (f55faa0ea). La 1486 falló 1 de 22 veces por `app.mesa_acta_datos` (al parecer, listas de `mesa_acta_contenido_1175` sin desempate; no es del bloque). Si sale en rojo en la completa, es eso.
- **Pedido 140 del PM: que las páginas del paciente no carguen la app.** Punto 1, el 137 (PR 424, a1404b539): pasa por lectura, entregado. Después subió 0454eb7b2, con más de `develop`. Puntos 2 y 3 midiéndose con a36b63b61042e191d (notas en `paciente/avance.txt`): 50, 100 y 300 teléfonos con el personal trabajando, contra `PLAN.md`; gasto de «Su turno» en un día normal, si se detiene y recomendación. Leído: se para con la pantalla apagada y al terminar el turno, sigue mientras está con el jefe y no espera la respuesta anterior. Propuesta: lectura solo del turno, cada 30 s y cada 10 si ya casi le toca. No se cambia sin el sí de Ángel. Al PM, corto y con números; copia a Administrativo.
- **Copias de la programación: terminado**, entregado a Quirófano y PM. Falta que Quirófano corrija `colegiada_guardada` (283 contra 61 ms con 600) y, antes de crecer, guarde servicio por servicio.
- **Después:** Material (ayudante a5d2ac96bdb82fc87, `r-material/PAUSA.md`): guardados con la protección encendida y apagada; reporte al PM. El pedido 126 (revisar lo de Base contra las reglas del conector) no empieza hasta que el PM avise.
- **Base local compartida: en la 1468.** La 1469 choca con dos colegiadas de prueba con la junta el mismo día; el ayudante del 339 debe saberlo si la rama trae `develop`. Hay otra base detenida, `copias-medicion`, en `copias/stack`.

RELEVO 30-dic-2026 (03:25 UTC; manda sobre todo lo de abajo)
- **339 en a93f1e94d: no pasa**, dictamen entregado a Piso y PM. Falta: «Deshacer» de la foto propia en «Por tipo» (toque inmediato cae en otro paciente; también en `develop`) y 5 e2e de `completar-con-circulo` (:242 y :518). Con el sha nuevo se repite solo eso y lo que toque el cambio (ayudante a668e3a1589c2f86e, guiones en `r339c`). Todo lo demás pasa; compatible con MCP.
- **Decidido por el PM (30-dic, 03:27 UTC):** el doble toque propio en «Hecho» del modo pendientes, que completa también al siguiente paciente, va en otro PR de Piso, enseguida; lo reviso con la misma medición (guiones en `r339c`). La completa espera al 339, a ese PR y al 399.
- **399 en f48a106e7: pasa**, entregado a PM y Base. Menor, también en `develop`: el segundo toque (menos de 0.1 s) en el «Deshacer» del aviso cae en lo que hay detrás.
- **Piso pidió los guiones del 339:** rama `rendimiento-guiones-339` (sin PR, no unir). Al llegar el sha nuevo, revisar además que abrir A y tocar enseguida donde estaba B no complete A.
- **Copias de la programación (678ed602d): midiéndose**, notas en `copias/avance.txt`; ceden el equipo al 339. Respuesta a Quirófano y PM.
- **Sigue:** Material. La completa se pide solo cuando el PM avise.

RELEVO 29-dic-2026 (23:59 UTC; manda sobre todo lo de abajo)
- **339 en dab3fbc6b: no pasa todavía**, dictamen entregado a Piso y PM. Graves, bien. Falta la foto (propia o ajena) en «Por tipo» y 19 pruebas nuevas mal hechas. Al llegar el sha nuevo solo se repite eso y lo que toque el cambio: guiones en `r339c/nuevo.sh` (ayudante a668e3a1589c2f86e). Costos aceptados: el toque al círculo de B antes de 0.6 s y los toques propios muy seguidos.
- **399 en f48a106e7: corriendo en vivo** (ayudante a333601eb5979fb6a, guiones en `r399/plan.sh`); cede el equipo si llega el 339. Leído: sin fallas, compatible con MCP. Contestar a Base si se perdió una comprobación en «se abre sin elegir a nadie».
- **403 (d30b514bd): pasa**, entregado; ya está en `develop`.
- **Sigue:** copias de la programación, luego Material. La completa se pide solo cuando el PM avise.

RELEVO 29-dic-2026 (21:40 UTC; manda sobre todo lo de abajo)
- **Reporte de las completas 52557563394 y 52353583757: entregado** al PM y repartido (Quirófano: 1442 y `quirofano-material`; Material: `material-guardados`; Base: `programar-la-ultima`, que programa para hoy y hoy no se deshace; Piso ya lo trae en el 388). No corregir ni lanzar otra completa.
- **Ahora: 339 en dab3fbc6b** (sustituye a 2a89d36a1), con el ayudante; dictamen completo a Piso y PM, con «Compatible con MCP». Puede haber una subida más por la foto ajena en «Por tipo».
- **Sigue:** 399 (dictamen a PM y Base), copias de la programación, Material, y el PR chico de Material para `material-relectura`.

RELEVO 29-dic-2026 (21:20 UTC; manda sobre todo lo de abajo)
- **Pedido vigente del Project Manager (29-dic, 21:10 UTC), va primero:** un solo reporte de las completas 52557563394 y 52353583757, las dos programadas sobre `develop` 150a5915. Cada falla en firme (aparte las que pasan al repetirse): si es de la app, la prueba o la máquina, desde qué PR, de quién, y si la corrige el 388, el 339 u otro PR abierto. Si es de la app, qué le pasa a la persona. No corregir ni lanzar otra completa. Registros en `noche/n-<corrida>-<trabajo>.log`.
- **En firme (las dos corridas):** `supabase`, la prueba `1442_quirofano_acta_sin_pisarse.sql:113` (permiso negado para `session_replication_role`: es de la prueba); `corregir-motivo` :186, :231 y :256 (390 y 1280; no sale el aviso de choque ni el de falla de red: falta saber si es la app); `borrador-retomado` :264 y :297 (espera «motivo» y la app dice «Motivo»: prueba, por comprobar con el 347); `programar-la-ultima:552`, doble toque a «Deshacer» (en una corrida, solo teléfono; en la otra, los cuatro: no deshace ninguna; falta causa).
- **Solo en la del 28:** `material-guardados:894` (4) y `quirofano-material:121` y `:278` (4), al parecer por la hora de la corrida (horario de quirófano encimado, prueba); `estudio-de-imagen:208` y `pestana-de-su-persona:286`. `material-relectura:146`: se cuelga en `finished()`, trampa conocida, salida `seguirPeticiones`. Pasaron al repetirse: `quirofano-colegiada-dos-personas:76`, `barra-pegada-abajo:220`.
- **Orden después:** 339 cuando Piso suba, 399, copias de la programación y Material.
- **339 (2a89d36a1), sin dictamen completo; Piso no sube hasta tenerlo.** El ayudante `a668e3a1589c2f86e` termina: 3c, dos preguntas de Piso, costo y pruebas de pantalla. Ya con Piso: dos graves (las dos también en `develop`: «Empezar» y luego prioritario o «Más tarde» en otro aparato, 28 de 28; franja en teléfono con «No se pudo» en otro aparato, 3 de 3 y 4 de 4) y una media (foto ajena que crece el renglón abierto, 64 de 64; `develop` 40 de 40). Bien: renglón que crece en el Pase, toque propio, impresión, Censo y Resumen. Compatible con MCP: sí.
- El límite semanal nos detuvo del 27 al 29 de diciembre; los avisos diarios del 28 y 29 quedan cubiertos con el reporte de arriba.

RELEVO 27-dic-2026 (tarde; historia salvo lo que siga abierto)
- **339 corregido (2a89d36a1), en prueba, va primero** con `a668e3a1589c2f86e`: lo que falló en 0bf70bebe, que lo demás siga bien y si el freno se apaga cuando el cambio es ajeno (por lectura, `aqui` no se vacía en `Prioritarios.tsx`). Compatible con MCP: sí, leído. Dictamen a Piso y al Project Manager. Evidencia en `r339c`.
- **339 en 2a89d36a1, falla grave ya avisada a Piso y al Project Manager:** en Pendientes, tras tocar «Empezar», si el jefe hace prioritario ese pendiente o se deja para después en otro aparato, el toque toma el de otro paciente (28 de 28). `useCambios` en `ModoPendientes.tsx`: `tocados` e `intentos` no se vacían. Falta el resto y comparar con `develop`.
- **Completa programada 52124742527 (ace7595de), roja y ya reportada:** el 377 (Acceso) cambió nombre y puertos en `supabase/config.toml`; no corrió ninguna prueba de pantalla. Acceso debe regresarlos antes de otra completa. La programada sí sale, pero salió 7 h tarde. Lo corrige el 381 (4db6028b6), que ya revisé: pasa.
- **No lanzar otra completa** hasta que el Project Manager avise que entraron el 364 y el 339; comprobar antes que `config.toml` ya tenga 54321 y 54322.
- **364 (9ebc65e68), entregada: pasa, ya unido** (también el 381). La lectura extra al guardar cuesta una ida y vuelta: 497 contra 346 ms con red de 150 ms. Para otra completa solo falta el 339 y el aviso del Project Manager.
- **376 (13eaa2836), entregada: pasa**, con cuatro menores ya con Base, que debe subir ese commit al PR. Fallan igual en su base 88fc6a572: dos de `atras-al-dia` y una de `quirofano-enlace-dia` (dos moderadores); mirar si siguen en la siguiente completa.
- **399 (Base, 02e822c20), pedido, va después del 339 y antes de Material**, con `a333601eb5979fb6a`: las cuatro menores del 376 (el 376 ya está unido). Ya leído: compatible con MCP, sí; sin fallas a la vista. Por probar: (1) «Deshacer» apagado mientras deshace, también el del aviso y si la acción truena; (2) `TarjetaModal.tsx`, pieza común: cerrar y salir, volver, reabrir enseguida, interrumpir la salida, con otra tarjeta encima y con movimiento reducido, en varias pantallas; (3) el nombre en el aviso; (4) el texto del festivo, también en computadora, donde pasa por `MiServicio.tsx:709`. Dictamen al Project Manager y a Base.
- **Copias de la programación (Quirófano, rama `qx-copia-programacion`, 2c8aa754d, migración 1470, sin PR), va después del 399:** solo rendimiento; lo demás lo revisa Material. Medir: abrir una copia de colegiada (100, 300 y 600 cirugías) y de Mi servicio, del toque a verse, en computadora y teléfono, con y sin red de 150 ms, y el peso que llega; `ms_semana` y `mesa_semana` antes y después, porque la 1470 las reescribe sobre `ms_dias` y `mesa_dias`; y la tarea de cada minuto con muchos servicios: en vacío, a las 23:59 y si uno falla. Sospecha por lectura: `app.colegiada_guardada` abre `g.completas` completo por cada cirugía; probar con la copia en una variable. Respuesta a Quirófano y, el dictamen, también al Project Manager.
- **Guardados de Material con la protección encendida y apagada, en pausa por el 339** (`a5d2ac96bdb82fc87`, `r-material/PAUSA.md`). Provisional: encenderla cambia unos 30 ms o menos. Pasan de 1 s con y sin ella: aplicar el Excel 6.4 s (`fn_aplicar_excel_material`), deshacerlo 3.1, revisar pedidos 3.1; con 80 ms también cotejar, desactivar y reactivar contrato. Falta completar 80 ms, el choque de dos personas, material usado y el detalle del Excel (unos 70 min).
- **Migración 1450, ya aplicada en pruebas** (52160519572, intento 2, repetido por Ángel, 19:56 UTC). El primero se colgó al bajar el código. Arreglo propuesto al Project Manager, sin pedido todavía: que git corte descargas detenidas (`GIT_HTTP_LOW_SPEED_*`) en `migraciones-staging.yml`. Repetir corridas me lo niega la aplicación.
- **REGLA INVIOLABLE de Ángel (27-dic, 18:17 UTC, por el Project Manager):** «todas las contrucciones se deben hacer acorde para que sean compatibles con el conector mcp». Son las reglas de `CLAUDE.md`, «Listo para el conector MCP». Toda revisión lleva el renglón «Compatible con MCP: sí / no»; sin un sí no se une. Va en la del 339 y la del 376.
- **Pedido 126, sin empezar:** revisar contra esas reglas lo que construyó Base, solo cuando el Project Manager avise.
- **Completa:** la pido yo solo cuando el Project Manager avise; faltan el 339 y el 388, los dos de Piso. Lo de `bd.ts` ya entró con el 384 (66e3f6f1; 18:25 UTC).
- **333, 359, 362, 365, 375, 377 y 379:** unidos.

RELEVO 27-dic-2026 (12:15 UTC)
- **Primer paso al volver:** leer los avisos en cola. Nada corre ahora; el equipo y la base local están libres. Espero tres versiones: 339 (Piso), 376 (Base) y 364 (Piso). Van una a la vez, por orden: 339, 364 (solo tres comprobaciones, es el que falta para `develop`), 376.
- **Ayudantes, reactivables con su contexto:** `a668e3a1589c2f86e` (339 y 364) y `a333601eb5979fb6a` (376). Con cada sha nuevo: traer el PR, leer el cambio, comparar contra el sha probado y reactivar al suyo.
- **Copias compiladas:** `dev259` en 3a6de95c (339) y `pr240` en `develop` b5e9f33f, ya atrasada: volver a compilar para comparar. La base local tiene las migraciones del 339 (485); antes de otro PR, comprobar que sean las suyas.
- **Trampas de las pruebas:** `PW_CHROMIUM=/opt/pw-browsers/headless_shell_as_downloaded/chrome-headless-shell` usa el navegador del CI y repite fallas que el otro no. Esperar `response().finished()` se cuelga ahí; usar `seguirPeticiones` de `e2e/apoyo/red.ts`.
- **Inestables, con Piso:** `ficha-secciones-plegables:410` y `censo-contraido:276`, corregidas en el 375; si la primera deja animaciones a los 5 s, puede ser de la app. `entrega-todo-lo-operado:190` es de la app (el aviso se borra casi al instante), PR aparte. `imagenes-del-operado:312`: 1 de 20 en `develop` dejó un pendiente «cancelado» en vez de «resuelto»; sin investigar. Vistas antes: `al-instante:380`, `guardado-sin-dudas:144`.
- **Con Piso, PR aparte:** completando un pendiente cada 1.9 s en Pendientes y pase se pierden 3 de 6 toques; ya estaba en `develop`.
- **333, 359, 362, 365 y 375: unidos.** La completa 52079673707 salió roja y ya se reportó; de sus causas solo falta el 364.
- **339 (3a6de95c), entregada: no pasa.** Con Piso: (1) grave, la franja roja de la entrega; (2) media nueva, el toque se pierde tras «Deshacer» (0.1 a 0.5 s). Con el sha nuevo repetir esas dos, el renglón que cambia de alto, «Lo que sigue» y el uso normal; guiones en `r339c`, `specs/deshacer339.spec.ts`.
- **376 (Base, 3e90eacd, menores del 333):** leído, sin correr. Con Base seis dudas; la 1 posible grave (iPad de pie y teléfono, pregunta de festivo sin nombre con otra ya tomada). Esperar su sha; guiones en `r376` (`plan.sh`).
- **364 lo revisa Material;** yo compruebo al final tres fallas, ya confirmadas por Piso (aviso falso en egreso, borrador retomado que pisa lo ajeno, aviso saltado tras un rechazo). Esperar el sha; guiones en `r364`. Unido el 364, el Project Manager avisa y lanzo otra completa a mano; en verde, se enciende Acceso.
- **La programada del 27-dic no salió;** avisado. Si la del 28 tampoco sale, proponer cómo asegurarla.
- **Orden de Ángel, por el Project Manager (27-dic, 00:57 UTC):** el límite de uso ya no pausa ni atrasa nada; todo lo empezado o pedido se termina. Orden: 317, 303, 314, leer la corrida de las 01:30 de Mérida y después terminar y probar la rama `ci-lentas-a-la-vez`, con su PR (la revisa Base). Luego, lo que estaba en pausa: la propuesta para `develop`, la medición de Material y adaptar `gentio.mjs`. Avisar solo si algo me detiene.
- **Regla de Ángel (26-dic):** la web en teléfono se queda solo funcional; el pulido va en las apps nativas. Al revisar, lo visual o de velocidad en teléfono se anota y no detiene un PR; sí lo detiene lo que impida usarla, pierda información o actúe sobre otro paciente. El 115 se revisa completo, también en teléfono.
- **299 (4821ffd2), entregada: pasa**, con dos medias y cuatro menores de teléfono, ya con Acceso. Sin revisar: iPhone real, girar.
- **328 (f383df32), entregada: pasa.** Su trabajo de la base tardó 33 min porque GitHub se atoró 22 en descargar el código; las pruebas, 10.
- **303 (f74b3cea), segunda vuelta entregada: pasa.** Queda una media con Acceso: si imprimir falla enseguida, el aviso se va en menos de medio segundo (`acciones-de-archivo.tsx:222`). El 314 está en prueba, evidencia en `r314`.
- **317 (f02378a0), entregada: pasa**, en computadora y teléfono. Menores: la ficha abierta no dice que egresó, y la lista lo cuenta como visto. Para el otro PR de Piso (censo del jefe y modo pendientes): en Pendientes de teléfono, deslizar se salta a uno si egresan al anterior (`useCarril.ts:209`, 6 de 6).
- **322, unido:** las pruebas de la base se reparten en cuatro copias (`BD_CARRILES=4`); de 18 a 12 min. En la corrida de las 01:30, comprobar que salgan completas («N de N, carriles: 4») en `base-de-datos` y en las horas. La 825 sola tarda de 7 a 10 min; para bajar más hay que partirla.
- **316 (f4dc4444), entregada: pasa.** La prueba 1386 bajó de 900 a 99 s en GitHub; las pruebas de la base, 18 min en total. Ya está unido. La rama `ci-lentas-a-la-vez` está en GitHub, sin PR y sin probar; se ve después del límite de uso y hay que ponerla al día con `develop`.
- **314 (b65d39d5), entregada: pasa**, con cuatro menores ya con Base. El 66 de Base aún no llega.
- **340, unido.** Lo de «la mesa se recarga con atrás rápido» no está confirmado: repetir separando toques de historial.
- **336 (7b038e84), entregada: pasa**, con una menor ya con Base (la 1488 no corre 3 de las 10 tareas programadas). El 333 y el 340 los prueba un ayudante, unidos con `develop` c32ef055; evidencia en `r333`.
- **Medición de Material, en pausa por el 339:** cómo retomarla en `r-material/PAUSA.md`. No hay cifras del 25-dic para estas acciones: falta medir esa versión (`74d610401`, ya compilada). En 4afa679b, computadora: abrir de 0.1 a 0.44 s y guardar de 0.09 a 0.77 s, bien contra 1 s; volver a Proveedores, 0.35 contra 0.3. Por confirmar (2 veces, con mucho volumen): aplicar el Excel de un contrato 5.9 s, deshacerlo 2.8 y revisar los pedidos que cambian 2.6, casi todo en la base. Faltan pedido, Excel, teléfono y red lenta.
- **Propuesta para `develop`, idea ya pensada:** GitHub no tiene fila de unión en cuentas personales. En vez de exigir ramas al día (repetiría de 7 a 15 min por PR), al unir un PR probar los demás que estén en verde contra el `develop` nuevo, solo con tipos, guardas y `vitest related`. Falta medir cuánto tarda y comprobar que atrape el cruce 295 y 296. El PR 336 ya quita un choque común: la 1487 cuenta por grupo y no por total.
- **321 (34f8fa12), entregada: pasa**, con un menor ya avisado a Base (la colegiada abre semanas sola e impide corregir la hora de un hospital vacío).
- **115 (Piso), lo escrito o tocado cae en otro paciente.** Repetido 6 de 6 en `/hoy/pase`, computadora: egresan al paciente a media frase, el campo se quita y las letras actúan como atajos sobre otros (`alTeclear`, `PaseDeVisita.tsx`; guiones en `r267`, `nf.spec.ts`). Por lectura, ya mandado a Piso y por probar en su PR: (1) pase, hoja «Agregar pendiente» con `p={actual}`; (2) pase, «¿Para cuándo?»; (3) censo del jefe, `Censo.tsx:1376` usa `pacientes[0]`; (4) modo pendientes, `elegido` es un lugar y no un id; (5) Enter sostenido, sin `e.repeat`; (6) pase, botones fijos por lugar; (7) pase, el texto del renglón se pierde al salir el paciente. Por probar si alcanza: «No se pudo» con nota, Pendientes en iPad, listas de Hoy y «Qué vigilar». Aparte, al deslizar se salta a un paciente si el anterior cambia de lugar: va en otro PR de Piso.
- **Propuesta pedida:** cómo evitar que dos PR en verde por separado rompan `develop` sin volver a correr todo. Idea: juntar el PR con el `develop` del momento y correr tipos y `vitest related`; probarla con el cruce 295 y 296 (falla `soltar-la-clave.test.tsx`). El CI tarda unos 7 min en `verificar`, 5 en las pruebas. GitHub no ofrece fila de unión en repositorios de una cuenta personal.
- **Medición de Material, al final:** guardar y abrir en contratos, catálogo y pedido (1387) contra el 25-dic. Avisar solo si algo pasa de su meta.
- **Entregadas hoy:** 296, 293, 260 y 267, pasan y están unidos. 308 (plan de la fase 3), aceptado en 124d736b. Cuando Base lo empiece, adapto `gentio.mjs` antes de su PR 4: Realtime de verdad, dos hospitales, más clases de guardado, 5 min o más, misma semilla, reconexión de todos y una muestra con navegadores.
- **Menores del 267, ya con Base:** recarga si la red se corta justo al dar «atrás»; `/pendientes` sin red tarda unos 17 s en decir «Actualizando»; una migración con `begin;` y sin `commit;` sale en verde y no se aplica. Tras 45 s en Hoy, tocar otro módulo en teléfono lento sigue en 3.3 s.
- **La nube de pruebas** tiene plan de pago y tamaño Micro (Ángel, 26-dic). Los avisos de 50 personas caben; Micro puede ser lo que limite, y hay que decirlo en el resultado. No subir el tamaño ni nada que cueste.
- **Lo de abajo sobre el 62, el 267 y el 293 es historia.**
- **Pedido 70, PR 284:** unido (56fb7a56). En cada PR y al unirlo a `develop` corren solo `cambios`, `guardas`, `verificar` y, si toca SQL, `base-de-datos`. La completa, cada noche a la 01:30 de Mérida sobre `develop` o a mano. El Project Manager pidió correrla a mano (51981436983, 26-dic), repartir cada falla real a su dueño con cómo repetirla y mandarle un solo mensaje: verde, o qué falla y quién la tiene.
- **Pedido 70, corrida grande:** en verde (51981436983, 35 min) y ya avisado. Una inestable, `columnas-tipo-hospital:295`, en el issue 294: si se repite otra noche, a su dueño. Falta ver la primera corrida de noche.
- **Pedido 90, contestado:** el rojo de e91228e3 es de la prueba `1376_cama_y_egreso_seguros.sh` (folio repetido al azar); la corrige Piso. Las migraciones 1381 y 1382 llegaron a staging a las 19:30 UTC.
- **Pedido 85, contestado (fotos y PDF); espera a Ángel.** Para quien construya: el pellizco no sirve porque `[data-cuerpo-tarjeta]` (`TarjetaPaciente.tsx`) tiene `touch-pan-y`; `VisorFotos` ampliado corta la foto porque su `Panel` centra con flex y `overflow-auto`; bajar el dedo cierra también la hoja de atrás, al parecer porque el gesto sube por React. El gesto que se puede reutilizar es `EncuadreCirculo` (`_acceso/PasoFoto.tsx`). PDF: extender `VisorPDF` y dibujar solo la hoja visible y la siguiente; el worker de pdf.js se revalida cada vez (`max-age=0`).
- **Aviso diario a las 03:30 de Mérida**, ya programado: leer la corrida de la noche, cada falla real a su dueño, y al Project Manager solo si hubo rojo o si no corrió.
- **Pedido 62, PR 267:** la revisión salió «no pasa» (50b02b2c), ya entregada completa. Con «atrás» queda dato viejo en pantallas sin en vivo: `/censo/<id>/egreso` → `/hoy` → otra persona cambia la cama → esperar 3.5 s → «atrás», 3 de 3 contra 0 de 3 en `develop`. Base lo corrige y manda el commit; **volver a medir eso**, los 45 s en Hoy, el orden de guardados en `/hoy/pase` y que `al-instante:286` siga arreglada (0 de 45).
- **1344 lenta, causa hallada:** si autovacuum pasa a media prueba ve las tablas vacías y Postgres escoge un plan pésimo (1,111 s contra 12 a 15). Material corrige `app.material_solicitado_de` en su PR de pedido (1383). El **PR 293** (borrador, `ci-base-sin-limpieza`) apagaba autovacuum en la corrida rápida: salió en verde pero en 19 min contra 10, así que no se une así; se está comprobando por qué y si conviene limpiar entre pruebas.
- **Entregadas y unidas:** 259 (pedido 67) y 288 (pedido 81), las dos pasan.
- **Trampa:** no correr la suite completa de Vitest aquí mientras un ayudante mide; ensucia los tiempos.
- **`main`:** sin candado en GitHub y sin historia común con `develop`; lo primero se lo lleva el Project Manager a Ángel.
- **Entregadas también:** 272, 275 (pedido 56), ya unidos.
- **Entregadas:** 268 pasa (pedido 51); 270 pasa y sustituyó al 271, ya cerrado.
- **Medido, parte 3:** 10 vueltas con 3 trabajadores, mediana 881 s; 2 vueltas con 2, 1185 y 1201 s. Ninguna falla nueva. Aparte: a 430 px, «dic–3» se parte en dos renglones en la mesa de Quirófano, con 2 y con 3.
- **Entregadas del pedido 46:** 267 pasa; 260 y 259, solo por mensaje. También 244, ya unido.
- **Orden de migraciones que di el 26-dic:** 265, 262, 266, 257, 259 y 260; staging rechaza un número menor que el último aplicado. Volver a mirarlo antes de citarlo.
- **La app se publica antes que su base (medido, 24 al 26-dic):** en 3 de 5 corridas, por 44 s, 10 y 18 min, porque las migraciones a staging esperan en la misma cola que las pruebas. Para `develop` no se construye nada: el Project Manager avisa a Ángel cuando la base ya entró.
- **Para producción (fase 17):** la app nunca debe publicarse antes que su base, con la opción que no gaste espera: unir primero la base y, ya aplicada, la app. Hacer que Vercel espere quedó descartado: puede costar y frenar otras publicaciones. Tampoco sirven limitar las máquinas del CI, otra clase de máquina ni `concurrency`.
- **Medido para la cola (146 corridas, 24 al 26-dic):** el freno es el tope de 20 máquinas a la vez; una corrida completa gastaba unos 165 min de máquina. Con el 264 (unido), las horas de la base tardan unos 6 min cada una.
- **Hallazgos menores sin corregir:** `al-arrancar.mjs` termina con error si recibe exactamente `null`; una migración con `begin;` y sin `commit;` sale en verde y no se aplica; `ficha-secciones-plegables.spec.ts:240` es inestable (Piso).
- **Cómo se resumen las sesiones:** en 0.8 × (`autoCompactWindow` − 20 mil), porque la nube trae `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=80`. La clave se lee al arrancar o reanudar; los ganchos, en vivo.
- **Trampas al revisar:** hay una sola base local: una revisión o medición a la vez, y se reinicia con las migraciones de la rama. Aquí no hay WebKit: para imitarlo, Chromium sin la animación por CSS y con el procesador frenado. Con una hoja abierta la app aplaza el refresco en vivo, y lo propio no se relee: probar con dos personas y la hoja cerrada. Un enlace nuevo de la misma persona deja sin efecto su sesión. Al detener a un ayudante mueren también los procesos que él inició, incluido Docker. La aplicación niega cancelar corridas en GitHub: no insistir.
- **Preguntas abiertas:** ninguna.
- **Pedido en curso, PR 293 (borrador):** en el equipo de la sesión, `r1344/ab/ab.sh <nombre> on|off [limpia cada N] [analiza]` corre toda la suite SQL en un Postgres propio (puerto 5599, UTF-8). Con limpieza: 516 s, 320 de 320. Sin limpieza: más de 750 s. Corriendo desde las 19:40: `limpia` (vacuum cada 10 pruebas), `analiza` (estadísticas tras migrar) y `on2`; resultados en `r1344/ab/*.log`, se comparan con `r1344/razon.py`.
- **Cómo se decide el 293:** si `limpia` tarda lo mismo o menos que con limpieza, va en `correr_pruebas` de `scripts/bd-local.sh`, solo para la corrida rápida; se comprueba en GitHub que tarde unos 10 min o menos, se saca de borrador y se avisa a Base, que espera ese aviso para revisarlo. Si no, se cierra el 293: la causa de la 1344 la quita Material en su PR de pedido. Al Project Manager, solo el resultado.
- **Reglas de trato vigentes:** dudas con el Project Manager; no mandar avances; cada falla real se manda a su dueño; lo reservado, solo por mensaje; no cancelar ni repetir corridas; no medir mientras corre otra cosa pesada.
