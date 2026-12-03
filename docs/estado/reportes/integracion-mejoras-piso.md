# Integración de la segunda tanda de mejoras de Piso (e1 + e2 + e3 + e4)

Rama local `integracion-mejoras-piso`, desde `origin/foundation` (93480fc). Fusiones `--no-ff`, en
este orden: `e2-entrega-clinica` (a493c41), `e3-embudos-cortos` (e77b2a5),
`e4-censo-mis-pacientes` (df9d68e), `e1-hoy-en-el-piso-b` (5db4e95); después, un commit con las
costuras y dos pruebas intermitentes, y otro con capturas y este reporte. Sin push ni PR. Solo
datos ficticios.

## Cruces al fusionar

| Archivo | Qué pasó | Cómo quedó |
|---|---|---|
| `e2e/salidas-bloqueo.spec.ts` | conflicto de importaciones (e2 `enLaEntrega`, e3 `estancia`) | las dos |
| `src/app/(personal)/hoy/HoyEnElPiso.tsx` | conflicto de importaciones (e3 `BotonSigueIgual`; e1 quitó `LineaEntrega`/`LineaGuardia`) | el cuerpo de e3 («Sigue igual» en el renglón de «Sin actualizar hoy») entró solo en la lista nueva de e1; se conserva `BotonSigueIgual` y se van las dos líneas que e1 ya no usa |
| `src/tipos/bd.ts` | e2, e3 y e4 lo regeneraron; git lo fusionó sin conflicto | regenerado con `supabase gen types` 3.4.0 contra un Supabase propio con 0001–0352: **idéntico** al fusionado |
| `supabase/tests/999_guardas_globales.sql` | listas blancas de e2, e3 y e4 | fusión limpia; 999 en verde en `bd:todo`, sobre la demo y bajo reloj |
| prueba 230 | e2 la cambió (ya no compara la entrega); e4 no la tocó al final | la de e2; en verde, también sobre la demo y encima de una base hasta 0310 |
| `Ficha.tsx` | e3 (fila de acciones secundarias) + e4 (diálogo del médico de base) | fusión limpia: «Agregar pendiente» de la fila abre el diálogo de e4 |
| `etiquetas.ts` (`textoPendiente`) | solo e4 | ahora lo usan también las listas de Hoy y la entrega con asignación (ver costuras) |
| e2e ajustadas por varias ramas (`fuera-de-la-unidad`, `salidas`, `defectos-piso`, `espera-cama`, `residentes-guardias`, `egresos-de-hoy`) | fusión limpia | toda la e2e en verde |
| `estado_entrega` | e2 agregó `inicio`, `puedo_recibir`, `antes_de_hora`, `recibida` | e1 los consume (costuras) |

Migraciones: 0330, 0331 (e2), 0340 (e3), 0350–0352 (e4). 0340 cambia `app.hoy_en_el_piso` y
`app.censo_filas` por texto; ninguna otra migración del conjunto las redefine. Las funciones que
leen `pendiente_actualizaciones` sin filtrar `anulada_en` (`fn_deshacer_cambio_servicio`,
`fn_regresa_ortopedia`) solo insertan o buscan por idempotencia: no cuentan actualizaciones.

## Costuras hechas

1. **«Recibido» en la tarjeta «Ahora» (e1 + e2).** Nuevo escalón dentro de «Entrega de guardia»:
   si la entrega ya está cerrada y `estado_entrega.puedo_recibir` (y sin acuse), la tarjeta dice
   «La Guardia A entregó el piso a las 07:42 · confirma que tu guardia lo recibió» con **un** botón
   «Recibido» que llama a `acusarEntregaAccion` sin salir de Hoy; al guardarse, la tarjeta pasa al
   siguiente escalón. Va después de «lo dejaste a medias» y no depende de la ventana del navegador
   (la base dice hasta cuándo, 19:00 del día del corte). `ahora.ts`, `piezas-hoy.tsx`.
2. **Ventana con `estado_entrega.inicio`.** `ventanaDeEntrega(corte, limite, inicio)`: si la base da
   el inicio (las 05:00 que ya exige al cerrar), manda; si no, el cálculo de pared de antes. Lo usan
   Hoy, la barra lateral y el tablero.
3. **«Ver mis pacientes» → censo con «Mis pacientes» puesto (e1 + e4).** El botón abre
   `/censo?mios=1` (solo un indicador; ningún id en la URL; quién es «mío» lo decide la sesión). Se
   quitó la lista interna «Tus pacientes» de Hoy.
4. **«Para ti · lo pidió Dr. X» en Hoy y en la entrega (e4 → e1, e2).** Las listas de Hoy juntan
   `datos` y la asignación de cada pendiente desde el censo que Hoy ya lee y llaman a
   `textoPendiente`; la entrega lee `app.asignaciones_de_pendientes()` en paralelo (como el censo)
   y la pega a cada pendiente. Sin SQL nuevo.
5. **Barra «Sigue» (e3) y tarjeta «Ahora» (e1).** El botón de la barra pasa de relleno a tintado:
   la tarjeta «Ahora» (o el botón azul de la ficha, que suele ser la misma acción) es el único
   relleno de la pantalla. La barra ya se acomodaba sobre la barra de pestañas del teléfono
   (verificado en capturas). La e2e de e1 sigue pasando y la de «Sigue igual» comprueba ahora que,
   con la barra abierta sobre la lista de Hoy, no hay más de un botón relleno.
6. **«Prioritarios del jefe · Próximamente» no aparece**: ningún texto «Próximamente» ni
   «Prioritarios del jefe» en `src/` fuera de un comentario de 2026-12-01; la e2e de e1 lo afirma.

Pruebas nuevas de las costuras: `hoy.test.ts` (escalón «Recibido»), `entrega.test.ts` (inicio de
la base), `censo.test.ts` («Para ti» en la entrega), `residentes-guardias.spec.ts` («Recibido»
desde Hoy: un relleno, acuse en la base, la guardia que entrega no lo ve),
`integracion-mejoras-piso.spec.ts` («Ver mis pacientes» abre el censo filtrado; «Para ti» y
«Solicitado por… · para R1 Dos» en la lista de curaciones de Hoy).

## Las dos pruebas intermitentes

- **`configuracion-correcciones.spec.ts:101`** (teléfono, «‹ Configuración»). Causa: la pantalla de
  carga (`<Suspense fallback={<CargandoPantalla/>}>`) ya pinta el mismo «‹ Configuración»; React 19
  revela el contenido un momento después de `load`. `toBeVisible()` pasaba con el enlace de la
  carga y `boundingBox()` lo medía justo cuando se reemplazaba (desconectado → `null`). Medido: en
  los fallos la página tenía el enlace bueno de 36 px y otros dos ocultos (barra lateral). Arreglo
  en la prueba: medir con `expect.poll` hasta tener la caja. Antes: 2 de 20 y 5 de 16 fallos;
  después: **10 de 10** con la máquina cargada (6 bucles ocupados, 4 trabajadores) y en la e2e
  completa.
- **`defectos-piso.spec.ts` D5** (opacidad del título de la ficha). No lo pude reproducir con el
  código anterior (10 + 12 corridas con 6 y 24 bucles ocupados, y 10 con el CPU del navegador
  frenado 8×). Lo que la prueba dejaba al azar: la rueda se daba en (0, 0) sin esperar a que la
  ficha terminara de entrar empujada desde la derecha (resorte de 0.4 s); mientras entra, ese punto
  es la lista de atrás (inerte) y la ficha no se desplaza, así que el título nunca llega a
  opacidad 1. Antes la tapaba `scrollIntoViewIfNeeded` sobre «Agregar pendiente» (que esperaba a
  que la ficha estuviera quieta y la desplazaba); con e3 ese botón quedó arriba y ya no desplaza.
  Arreglo en la prueba: esperar a que la ficha esté en x = 0, poner el puntero sobre ella y luego
  la rueda. **10 de 10** con carga y en la e2e completa. Queda como causa probable, no demostrada.

## Verificación (árbol final, resultados reales)

Entorno propio: Supabase `gd-integmej` (API 58921, base 58922; carpeta `scratchpad/imp/sb`),
Postgres 16 desechable en `/tmp/pg-integmej` (puerto 58901), app de e2e en 3871. Hora de las
corridas: 2 dic, 17:20–17:55 de Mérida (dentro de la ventana; las e2e que cierran sí corrieron).

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores ni avisos |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 91 archivos, **952 pruebas, todas pasan** |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (aviso de huecos), frontera, secretos, aislamiento ✓ |
| `npm run formato:verificar` | ✓ |
| `npm run build` | compila |
| `BD_LOCAL=integ_mejoras npm run bd:todo` (PG 16 propio) | **81 ✓, 0 ✗** |
| migraciones desde cero, en orden | aplican limpio (`bd:todo`, `supabase start`/`db reset`) |
| encima de una base con 0001–0310 **y la demo sembrada** (como staging), luego 0330–0352 | aplican limpio; 999 y 230 ✓; lecturas de la demo sin error (entrega: graves 4, ingresos 7, posoperados 1, altas 1, prealtas 1, detenidos 2, fuera 2) |
| `src/tipos/bd.ts` vs `supabase gen types` (0001–0352) | idéntico |
| `scripts/bd-reloj.sh` 04:30, 06:30, 07:30, 08:45, 21:30 | ✓ las cinco (405 ✓, 0 ✗) |
| `npm run bd:demo:probar` | ✓ |
| `BD_RELOJ_ACCION=demo scripts/bd-reloj.sh` 07:02, 07:47, 00:10 | ✓ las tres |
| e2e **completa**, Chromium, `--trace off --workers=3` | **294 pasan, 0 fallan, 111 omitidas** (capturas, mediciones y ambientes que piden su variable: por diseño) en 12.3 min |
| `configuracion-correcciones:101` y `defectos-piso` D5, `--repeat-each 10` con carga | 20 de 20 |

## Capturas

`docs/capturas/integracion-mejoras-piso/` (demo sembrada en el Supabase propio, claro, 390 y
1280; `CAPTURAS_INTEG=1 npx playwright test e2e/capturas-integracion-mejoras-piso.spec.ts`). Para
cerrar la entrega a media tarde, el corte de la demo se puso en 19:00 **solo en esa base local**;
para el tablero, a la cuenta del jefe de la demo (creada a mano por `simular`) se le dio contraseña
y se le quitó el segundo factor, también solo ahí.

Primera vista de Hoy a 1280 × 800 (`primera-vista.json`): **caben** El piso ahora, Requiere
atención, Preparar para mañana, Cómo va la guardia, Listos para programar y Programados; **no
caben** Pendientes del piso ni Salidas. Igual en día normal y en ventana. Coincide con lo que midió
e1 y con la maqueta (acomodo 1: franja y tres columnas).

Lo que se ve mal o raro:

1. **«Día normal» y «ventana» salen iguales**: el reloj que se fija es el del navegador, pero la
   hora del servidor (17:50) y la base estaban dentro de la ventana, así que en las dos la tarjeta
   dice «Toca entregar la guardia» y el encabezado «17:50». Para ver el día normal hay que
   capturar fuera de 05:00–19:00 (de Mérida) o con el corte de fábrica (09:00).
2. **Ficha en el teléfono**: «‹ Censo» sale con un anillo de foco azul grueso al abrir (la hoja
   empujada le da el foco). Es de antes (accesibilidad), pero se ve pesado en la primera pantalla.
3. **Encabezado de Hoy a 1280**: «42 pacientes en el servicio» parte a un segundo renglón y el
   buscador corta su texto («…NSS o cam»).
4. **Tarjeta del médico de base**: el detalle dice «220: programar: condicionado» (dos dos
   puntos, minúscula); conviene una frase («220 · programación condicionada»).
5. **Tablero del jefe**: el acuse («Recibida por…») queda abajo, dentro de la tarjeta de la entrega;
   la línea de arriba solo dice «Entrega de hoy: Guardia A → Guardia B · 17:51».
6. Contra la maqueta v2: mismo orden y acomodo; diferencias ya anotadas por e1 (encabezado en una
   línea, nombres completos en Programados, aviso de anticoagulante más alto). La franja
   «Prioritarios del jefe · Próximamente» de la maqueta no se pinta, como se pidió.

## Qué cambia a la vista (lista para probar)

**Hoy en el piso (todos)**
- Arriba, una sola tarjeta «Ahora» con un solo botón azul: lo que dejaste a medias, la entrega, una
  sugerencia («A la 312 solo le falta ECG…») o «Piso al corriente».
- Si eres de la guardia que entra y ya te entregaron: la tarjeta dice «La Guardia A entregó el piso
  a las 07:42» con **«Recibido»**; tócalo y la tarjeta cambia. La guardia que entrega no lo ve.
- Médico de base: «Tus pacientes · N necesitan algo» y **«Ver mis pacientes»** abre el censo ya
  filtrado («Viendo 12 de 42 · Quitar filtros»).
- «Requiere atención» con graves, caderas esperando cirugía (horas), espera de cama, fuera de la
  unidad, falta de guardia; «y N más» abre la lista completa.
- «Listos para programar» (días que llevan listos), «Programados» por día, pendientes por tipo sin
  los que están en cero, buscador por nombre, NSS o cama.
- «Sin actualizar hoy»: cada renglón trae **«Sigue igual»** (un toque) y abajo aparece la barra
  con «Deshacer».
- Los pendientes que pidió un médico de base dicen «Para ti · lo pidió Dr. X» (al residente
  asignado) o «Solicitado por Dr. X · para R1 Y».

**Ficha**
- Debajo del botón azul: Agregar pendiente · Sale de la unidad · Egresar, a la vista.
- Al terminar un embudo corto (salir de la unidad, egresar a un listo para alta, actualizar hoy) no
  hay «Revisa y confirma» ni «Listo»: guarda con el último toque y aparece la barra con
  «Deshacer» y lo que sigue (ahora en botón tintado, no relleno).

**Entrega de guardia**
- Sin portadas: una tarjeta por paciente, los graves primero (todos, sin repetirse).
- «Qué vigilar · opcional» en la tarjeta (sugerencias de un toque y texto).
- Fuera de 05:00 al corte se lee, con la última entrega; la base también impide cerrarla.
- La revisión final dice el periodo («Guardia del 1 dic 07:00 al 2 dic 07:00»).
- La guardia que entra da «Recibido» (en la entrega o desde Hoy).

**Censo**
- Orden de fábrica Cama · Nombre · Diagnóstico · Estado · Pendientes · Médico.
- Médico de base: «Mis pacientes» puesto al abrir; en el teléfono, chips a la vista.
- La columna colapsada no sale en el impreso; «Mi vista» se guarda por persona también en la
  computadora del piso.
- Médico de base en «Agregar pendiente»: «Solicitado por…» y «¿Para un residente?».

**Tablero del jefe**: bajo la última entrega, «✓ Recibida por … a las …» o «Sin acuse».

## Decisiones abiertas (reunidas de los cuatro reportes y de esta integración)

De e1 (Hoy):
1. «Listo desde» se calcula en la app con la regla de la ficha: un «Programar» guardado como
   condicionado que ya cumple no sale listo hasta la sincronización de la hora.
2. Renglón de «Listos» abre la ficha en ese pendiente (`/censo?paciente=…&pendiente=…`).
3. El jefe ve la tarjeta «Ahora» tintada (lectura); su acción vive en el tablero.
4. Se conserva el acceso de vidrio «Entregar guardia» del encabezado en la ventana.
5. «El piso ahora» mide carga real (incluye prestadas y espera de cama), no solo camas propias.
6. Pendiente: prioritario del jefe (escalón 1 y la franja), etapa de la pendientera.

De e2 (entrega):
7. «Qué vigilar» se guarda al tocar y en todas las tarjetas; solo lo escribe quien puede cerrar.
8. «Recibido» solo con la entrega cerrada y hasta las 19:00 del día del corte; el primero de la
   guardia vale por la guardia; si la cerró la que recibe, su cierre es el acuse.
9. Un grave no se repite en otra sección; los no graves que caen en dos sí se repiten.
10. Graves ordenados por cama.
11. Las e2e que cierran se omiten si la base está fuera del horario (de noche).

De e3 (embudos):
12. Egreso sin confirmación para listo para alta y alta demorada (no prealta).
13. La barra sustituye la pantalla final de todos los embudos de salida.
14. «Sigue igual» reemplaza «Actualizar» en el renglón de la lista.
15. Deshacer la actualización: 10 minutos.
16. Medición de uso de «Sigue igual» como función, sin pantalla todavía (paquete 8).

De e4 (censo):
17. El médico de base abre el censo con «Mis pacientes» puesto (no se recuerda si lo quita).
18. El residente no tiene «Mis pacientes» (no hay asignación de pacientes a residentes).
19. Impreso con columnas colapsadas: la cama y el nombre salen siempre.
20. Si el pendiente ya estaba abierto no se duplica: solo se asigna. «Deshacer» conserva la leyenda
    pero no la asignación.
21. Staging: si el jefe ya movió columnas, su orden se conserva (para ver el nuevo, «Restablecer»).

De esta integración:
22. El botón de la barra «Sigue» es tintado en todas las pantallas (un solo relleno por pantalla).
23. «Recibido» desde Hoy aparece aunque la ventana del aparato esté cerrada (lo decide la base).
24. «Ver mis pacientes» lleva al censo y no a una lista dentro de Hoy.
25. Siguen pendientes de la entrevista (fuera de esta tanda): renombrar «Hoy en el piso» a
    «Resumen de piso» y mudar «Les falta algo» y «Pendientes más antiguos» del tablero a esa
    pantalla (puntos 30–31).
