# I3 · Integración de la tercera tanda de Quirófano (11 dic 2026)

Rama local `i3-integra-tanda3` (sin push), desde `origin/quirofano`. Fusiones `--no-ff`, en orden:
`q2a-programacion` (0900–0903), `q2b-solicitud-externa` (0890) y `q1p-pantallas-configuracion`.
Stack propio de Supabase `argus-i3` (API 55410, base 55411), base simple `gestor_i3`.

## Conflictos

| Archivo | Cómo |
|---|---|
| `src/tipos/bd.ts` | No se fusionó a mano: regenerado con `npm run tipos:bd` contra el stack con 0001–0904 (`tipos:bd:verificar` en verde). |
| `supabase/tests/999_guardas_globales.sql` | Se suman las dos listas blancas (Q2A y Q2B). |
| `supabase/demo/vaciar-pacientes.sql` | Se suman las cinco tablas (cuatro de Q2A, una de Q2B), todas `vaciar`. |
| `src/lib/navegacion/bloques.ts` y `.test.ts` | Reescritos (ver «Navegación»). |
| `scripts/probar-vaciar.sh`, `e2e/navegacion-bloques.spec.ts` | Sin conflicto real; quedan como en Q1P. |

## Costuras resueltas

1. **Capturas ajenas.** Las 54 que Q2A regeneró (m1, m2, f1, t1, u1) vuelven a ser las de
   `origin/quirofano`. `git diff --name-only origin/quirofano -- docs | grep -vE 'q1p-|q2a-|q2b-'`
   solo lista este reporte; ninguna captura. (Con `--stat` las rutas salen recortadas; se usó
   `--name-only`.)
2. **«Más» de Piso.** `mas/page.tsx` idéntico a `origin/quirofano`; `solicitudesEnMas` y sus pruebas
   borradas. A cambio, la consulta externa vive en el bloque Quirófano:
   - Barra lateral (`destinosDe`): Mi servicio · Solicitar cirugía · Mis solicitudes · Vigencias ·
     Configuración. Solicitar y Mis solicitudes: jefe y médico de base (`puedeSolicitarExterna`:
     tipo `jefe` o `medico_base`; residentes y computadoras sin persona, no). Vigencias suelta: solo
     quien no entra a Configuración (el médico de base); el jefe la tiene como pestaña. Configuración:
     `esJefe` (como Q1P).
   - «Mi servicio» (`/quirofano`) lleva en su barra «Mis solicitudes» y «Solicitar cirugía» para
     quien puede solicitar: es el camino del médico en el teléfono (Más → Quirófano → Solicitar), que
     no tiene barra lateral ni selector de bloques. Solicitar y Mis solicitudes vuelven a «Mi
     servicio» en el teléfono (`padreDeRuta`). Pestañas del teléfono del jefe: sin cambio (Quirófano ·
     Configuración · Más).
3. **Cola externa en el tablero (un solo camino).** Se borró la forma provisional de Q2A
   (`PacienteExternaBd`, `pacienteExternaDeLaBase`, su `leerColaExterna` con `rpc` sin tipos). El
   tablero lee `leerColaExterna` de Q2B y convierte con `pacienteDeColaExterna`; `adaptarTablero`
   recibe `FilaColaExterna[]`. Para el acomodo a mano, `app.cola_externa` ahora trae `posicion`
   (0904). `pacienteDeColaExterna`: `requiereMaterial` = requiere **y aún no se pide** (lo que dice
   `tipos.ts`; antes salía verdadero con el material ya solicitado).
4. **Vigencias configuradas.** TS: `/quirofano` lee `leerVigenciasExterna` y las pasa al tablero
   (`ReglasExterna`: vigencias, semáforo de espera, «prolongada»; de fábrica sin ellas). SQL (0904):
   `app.quirofano_aviso_vigencia` avisa en consulta externa con `app.config_externa(servicio)` (mismo
   texto y borde que `vencenAntesDeLaCirugia`); antes no avisaba nada en externa.
5. **`mis_solicitudes`.** Los nombres del plan coinciden con la tabla real. 0904 la rehace con lectura
   directa (sin `execute` ni `to_regclass`), filtrando también por unidad y tomando la programación
   viva.
6. **Pestaña «Vigencias».** Encendida (`lista: true`, `href = RUTA_VIGENCIAS_EXTERNA =
   /quirofano/configuracion/vigencias`) con `configuracion/vigencias/page.tsx`, que reutiliza
   `Vigencias.tsx`. **Camino elegido:** una sola pantalla; `/quirofano/vigencias` **se eliminó** (no
   hay enlaces vivos fuera de la app). Jefe/suplente: dentro de Configuración, con pestañas, sin la
   puerta del anfitrión (las vigencias son del servicio). Médico de base: la misma ruta en solo
   lectura (título «Vigencias», sin pestañas, «‹ Mi servicio» en el teléfono); quién edita lo decide la
   base (`puede_editar`). Capturas de Q2B regeneradas.
7. **Q1 sobre la tabla real.** `programaciones_vivas` ya era directa en 0900; `cirugias_futuras_en_sala`
   la usa (860 y 900 en verde). La e2e de Q1P «quitar sala con cirugías futuras» ya no crea una tabla
   de mentira: siembra paciente, cirugía externa y programación en la tabla real con sus columnas
   obligatorias, y al final la **libera** (no borra).
8. **En vivo.** Hoy el tablero no se enteraba: la cirugía externa avisaba por el en vivo de Piso, cuya
   huella solo cuenta cirugías con internamiento, y la huella de Quirófano no miraba la solicitud.
   0904: disparador `quirofano` en `solicitudes_externa` y la tabla en `app.quirofano_version`
   (servicio y unidad de la sesión; guarda 22 en verde). La señal solo lleva la unidad.
9. **`v_incapacidades_dias`.** Nada de Quirófano la usa (solo un comentario en 0890). **Encargo para
   Piso/Indicadores:** su `nivel` marca «prolongada» dos días antes que la regla de Quirófano (cuenta
   el inicio como día 1 y compara con `>=`; Quirófano: inicio = día 0 y `> 100`). No se tocó.

## Migración nueva

`0904_quirofano_costuras_tanda3.sql` (ninguna existente editada): `mis_solicitudes` directa;
`cola_externa` con `posicion` (se quita y se vuelve a crear, mismos permisos); `quirofano_aviso_vigencia`
con externa; disparador y huella. Prueba `904_quirofano_costuras_tanda3.sql`: dos unidades; huella de A
se mueve y la de B no; señal sin datos del paciente; acomodo; aviso con VPA a 1 mes en A y nada en B
(3 meses); `mis_solicitudes` con fecha y de vuelta a la cola al desprogramar; la vecina no ve, no
acomoda (P0002) ni programa (P0002) lo de A.

E2e nueva `e2e/quirofano-cola-externa.spec.ts`: el jefe tiene el tablero abierto en «Externa»; el
médico manda la solicitud con su sesión (`app.fn_solicitar_externa`); el renglón llega **sin recargar**;
el jefe lo arrastra a la Sala 1 del lunes, 2 h, «Programar»; sale de la cola, la base dice
`programada|<lunes>|matutino`, y «Mis solicitudes» del médico (desde la barra) dice «Programada para
el …, turno matutino, 08:00». `quirofano-solicitud-externa.spec.ts` ajustada al camino nuevo (Más →
Quirófano → Solicitar en el teléfono, sin encimados; vigencias en Configuración).

## Verificación (sobre el commit final)

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=2`) | 191 archivos, 2 028 pruebas en verde |
| `BASE_REF=origin/develop npm run verificar` | migraciones (solo el aviso de huecos de siempre), frontera, secretos y aislamiento en verde |
| `npm run build` | compila; `/quirofano/configuracion/vigencias` nueva, `/quirofano/vigencias` ya no existe |
| `BD_LOCAL=gestor_i3 npm run bd:todo` | 171 de 171 (incluye 890, 900, 904 nueva, 999, `externa_cruzada.sh`, `concurrencia_quirofano.sh`) |
| `supabase db reset` (stack `argus-i3`) + `npm run supabase:probar` | 171 de 171 con Realtime real. (Una corrida previa sobre la base ensuciada por la e2e dio 4 fallas de semilla —014, 020, 050, 244: «more than one row»—; tras reiniciar, en verde, como dicen Q2A/Q2B.) |
| `scripts/bd-reloj.sh` 07:05, 00:10, 2026-12-31 23:50 (paralelo) | 516 de 516 |
| `scripts/probar-vaciar.sh` · `scripts/probar-demo.sh` | en verde |
| `npm run tipos:bd:verificar` | `bd.ts` al día |
| e2e de Quirófano y navegación (5 archivos) | 22 pasan, 1 saltada (capturas) |
| e2e completa (`npx playwright test --trace off`) | **578 pasan**, 177 saltadas, 30 fallan: 23 piden WebKit (no instalado); `acceso-sin-telegram:39` (intermitente conocida: sola pasa); `columnas-tipo-hospital:622` (falla igual desde Q2T/Q1F/I2/Q2B); `quirofano-solicitud-externa:261` (mía: entraba por «Festivos», que estrena el quirófano y redirige; corregida, sola pasa); `residentes-guardias` 176, 305, 377, 414, 467 (Piso, dependen de la hora: la corrida fue de 05:15 a 05:50 de Mérida; **fallan igual en `origin/quirofano` limpio** compilado aparte, 5 de 5 a las 06:03). |
| Intermitentes conocidas | `censo-contraido:325`, `pase-de-visita:327`, `acceso-proveedores-jefatura:57`, `ficha-lecturas:53` pasaron en la corrida completa; `acceso-sin-telegram:39` falló en la completa y pasó sola. |

No corrido: la e2e con WebKit (no está en el contenedor). La e2e completa corrió una vez sobre el
build anterior al último commit, que solo cambia una e2e (repetida sola en verde) y este reporte.

## Decisiones

1. `puedeSolicitarExterna` = jefe o médico de base (Q2B usaba «no residente», que dejaba pasar `null`).
2. `/quirofano/vigencias` eliminada, no redirigida (rama sin publicar).
3. `quirofano_aviso_vigencia` filtra ahora por el servicio de la sesión: en la colegiada (etapa 4),
   sin servicio de sesión, no avisa (hoy nadie la llama así).
4. Programar una externa no propone solo al médico que la mandó como cirujano en SQL: la hoja ya lo
   precarga (`mandada_por`); cambiar `fn_programar` no hacía falta.

## Dudas

1. Señal `quirofano:<unidad>` por cada solicitud nueva: los tableros de otros servicios de la unidad
   también releen su huella (no cambia, no refrescan). Si molesta, la solicitud podría avisar solo por
   el canal del servicio.
2. ¿El médico retira su solicitud? (duda de Q2B, sigue abierta).
