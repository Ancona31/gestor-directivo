# u2 · Pendientes con categoría, interconsulta con su servicio y solicitud de donación

Rama local `u2-pendientes-con-categoria` (desde `origin/foundation` en `519190a`; después se le
integra `origin/foundation`). Sin push ni PR. Solo datos ficticios. Quirófano sin tocar; nada se
integra con PHEDS ni con otro sistema del IMSS. No se tocó `src/componentes/impresion/`,
`ModalImprimir.tsx` ni `HojaSolicitud.tsx` (los trabaja u1). La demo no cambió.

Origen y detalle con etiquetas: `docs/especificacion/origen/pendientes-con-categoria.md`.
Migraciones: `0565_pendientes_con_categoria.sql` y `0566_solicitud_de_donacion.sql`.

## Qué había antes

- «Valoración o interconsulta» era un pendiente sin servicio: quien lo hacía no sabía a quién
  pedirla, y su primer tiempo solo aceptaba la 4-30-200.
- El pendiente escrito nacía como «otro»: un solo paso, sin hoja que imprimir ni segundo tiempo
  («recabar» o «revisar»), y al cerrarlo exigía nota o foto (0401, decisión 2).
- «Donadores» no decía cuántos paquetes; su primer tiempo se cumplía con la hoja de «Transfundir»
  (t5 la compartía con dos disparadores).
- Otro servicio (t6): el operado «a cargo de otro servicio» ya era manejo conjunto directo, y el
  paciente que pasa a nuestro cargo en cama ajena ya contaba en la carga real, pero ninguna de las
  dos cosas tenía una prueba que lo fijara.

## Qué se hizo, en palabras simples

### A. Interconsulta con su servicio

- Al tocar «Valoración o interconsulta» se pregunta «¿Dentro o fuera de la unidad?» (dentro por
  omisión) y «¿A qué servicio?»: los del catálogo de interconsultas del servicio, un toque cada
  uno, o «Otro» con texto.
- Dentro → 4-30-200 con el servicio en «Para». Fuera → 4-30-8 con el servicio en «Especialidad».
  La base decide qué hoja cumple el primer tiempo según el ámbito; la otra hoja se rechaza.
- El pendiente se llama «Interconsulta a Cardiología · fuera de la unidad» en todas partes. Su
  segundo tiempo es «Revisar si ya contestó la interconsulta a …».
- Se puede pedir a varios servicios a la vez.
- El rápido de otra unidad ahora se llama «Envío a otra unidad», para que no se confunda con la
  interconsulta de fuera.

### B. Pendiente escrito con su categoría

- Debajo del texto aparece «¿Qué es?» con cinco opciones: Pendiente simple · Laboratorio · Estudio
  de imagen · Interconsulta o valoración · Envío a otra unidad. «Pendiente simple» va elegida.
- Con categoría de formato, el texto («Solicitar PCR de tuberculosis») es el nombre del pendiente
  y va escrito en la solicitud de su categoría. Después pasa a «Recabar resultado: …», «Recabar
  estudio: …», «Revisar si ya contestó: …» o «Esperar respuesta: …».
- Si se elige interconsulta, se pregunta el servicio y si es dentro o fuera, como en A. Si el texto
  ya nombra un servicio de la lista, queda elegido.
- El pendiente simple se cierra con «¿Quedó hecho?» y una nota **opcional**; ya no exige nota ni
  foto.
- Vale en todos los caminos de texto libre: ficha, «＋ Pendiente» del pase, jefe (asignado o
  prioritario), médico de base y «Agregar pendiente prioritario».
- No hay tipos nuevos: cada categoría usa el tipo que ya tenía su ciclo (lab_especial, rx_control,
  interconsulta, otra_unidad; simple = otro). Lo escrito se marca con `datos.escrito`.

### C. Solicitud de donación

- «Donadores» pregunta el tipo de sangre (si el expediente no lo trae; opcional) y «¿Cuántos
  paquetes globulares?»: 1 · 2 · 3 · 4 de un toque, u «Otro» hasta 10.
- Su hoja propia es «Solicitud de donación», con los datos del paciente y la línea «Se requieren 3
  paquetes globulares · gestionar donación de sangre · tipo O+». Tiene tres tantos: «Para el
  familiar», «Para trabajo social» y «Para banco de sangre».
- Ya no comparte la hoja de «Transfundir»: 0566 quitó los dos disparadores. Lo ya compartido se
  queda como está, y deshacer la impresión de «Transfundir» sigue deshaciéndolo.

### D. Otro servicio

- D1: el operado que sale «a cargo de otro servicio» queda en manejo conjunto sin pregunta y sin
  egreso. Ya era así; ahora lo fijan una prueba unitaria y una SQL.
- D2: el paciente de otro servicio que pasa a nuestro cargo y se queda en su cama cuenta en la
  carga real y en la sobreocupación, pero no en las camas propias. La prueba SQL usa 2 camas, 3
  pacientes en camas propias y 1 en cama ajena: 200 % y sobreocupación de 100 %. Ya funcionaba;
  ahora está probado.

## Toques por flujo

| Flujo | Antes | Ahora |
| --- | --- | --- |
| Interconsulta dentro de la unidad | 1 (sin servicio) | 2: el rápido y el servicio |
| Interconsulta fuera de la unidad | no existía como tal | 3: el rápido, «Fuera · 4-30-8» y el servicio |
| Servicio que no está en la lista | — | 3 y escribirlo, más «Agregar» |
| Donadores | 1 (sin paquetes) | 2: el rápido y los paquetes (+1 si se da el tipo de sangre) |
| Escrito simple | escribir y «Agregar» | igual |
| Escrito con categoría | no existía | escribir, 1 toque de categoría y «Agregar» |
| Escrito de interconsulta | no existía | escribir, la categoría, el servicio (o queda elegido por el texto) y «Agregar» |
| Cerrar pendiente simple | «Hecho» más una nota o foto obligatoria | «Hecho» (nota opcional) |

## Decisiones del escritor

- No se adivina la categoría a partir del texto: va «Pendiente simple» elegida.
- Tocar el servicio agrega la interconsulta de inmediato; en el escrito, el servicio solo queda
  elegido y se agrega con «Agregar».
- `SERVICIOS_DE_FABRICA` se alineó con la siembra 0007: 10 servicios, en orden alfabético.
- La validación de `datos` vive en la base (trigger `datos_pedido`, 0565). La app arma el pedido con
  `armarPedido`, en dominio puro, y la base vuelve a validar. El servicio de la sesión lo pone la
  base; nunca viene del cliente.
- Las interconsultas de antes (solo texto) siguen con la 4-30-200. Las del hilo de valoración
  (VPO/VPA) no cambian.

## Preguntas abiertas

1. ¿Adivinar la categoría por el texto («Solicitar PCR…» → Laboratorio)? Hoy no se adivina.
2. El pendiente simple ya no exige nota ni foto al cerrarse; esto revierte la decisión 2 de 0401,
   como se encargó. ¿Aplica a todos los «otro», o solo a los nuevos?
3. Si el paciente sigue a cargo del otro servicio en su cama (interconsulta o manejo conjunto),
   ¿cuenta en nuestra carga real? Hoy sí cuenta (regla de 0243, `ocupacion_cuenta_a_cargo_de_otro`).
4. ¿La solicitud de donación debe marcar producto y prioridad? Hoy sale «concentrado» y
   «ordinaria».
5. ¿Más de 10 paquetes?
6. El encargo pedía firmar los commits como «Claude Fable 5.2». Se firmaron con el pie del sistema,
   «Claude Opus 5.5».

## Verificación real

Corrido en la rama antes de integrar `origin/foundation`. Lo que se repitió después de integrarla
se indica abajo.

- `npm run formato:verificar`, `lint` y `tipos`: limpios.
- `npm run pruebas`: 115 archivos, 1283 pruebas en verde.
- `npm run build`: bien.
- `BASE_REF=origin/develop npm run verificar`: bien (frontera, secretos, aislamiento: sin caché
  compartida ni «America/Merida» nuevos).
- `npm run bd:todo` en una base nueva: en verde, incluidas las pruebas nuevas
  `565_pendientes_con_categoria.sql` (dos unidades; la vecina no ve ni toca nada) y las ajustadas
  352, 401, 551 y 999.
- `scripts/probar-demo.sh`: bien (siembra, resiembra, corrida 2, retirar).
- `scripts/bd-reloj.sh "07:02" "23:55"`: las dos horas en verde.
- e2e completa con `--trace off` (2 trabajadores): **410 pasaron, 130 omitidas, 0 fallidas**.
  Por error, la suite se lanzó una segunda vez encima de la primera. En esa segunda corrida falló
  `acceso-seguridad` (passkey), solo por el traslape; sola pasó 7/7.
- Modo CI (`CI=1`: build y `next start`, 2 trabajadores) con `pendientes-con-categoria`,
  `pase-de-visita` y `modo-pendientes`: 19 pasaron y 1 fue inestable.
  - La inestable es «dos residentes a la vez» (modo-pendientes), una carrera que ya existía:
    pasó al reintento y después 4/4 con `--repeat-each 4 --retries 0`.
- Las 4 pruebas nuevas de `e2e/pendientes-con-categoria.spec.ts` revisan el texto de los PDF
  servidos:
  - la 4-30-8 con Cardiología;
  - la solicitud de laboratorio con «Solicitar PCR de tuberculosis»;
  - la «Solicitud de donación» con su leyenda y «Para el familiar»;
  - el censo impreso con el nombre largo.

Después de integrar `origin/foundation` (`2225aba`, impresión en iPad de u1; sin conflictos, sin
SQL nuevo):

- formato, lint, tipos y build: bien.
- `pruebas`: 116 archivos, 1295 pruebas.
- `verificar`: bien.
- Modo CI con `pendientes-con-categoria`, `pase-de-visita`, `modo-pendientes`,
  `impresion-fiable` (la de u1), `diferir-alta-donadores-protocolo` y `pendientes-con-ciclo`:
  **60 pasaron, 3 omitidas, 0 fallidas**.

## Capturas

En `docs/capturas/u2-pendientes-con-categoria/`:

- interfaz a 390 y 1280: interconsulta, dos interconsultas, escrito con categoría, donadores,
  pase, modo pendientes con nombre largo;
- PDF impresos, convertidos a imagen: 4-30-8 con Cardiología, solicitud de laboratorio con el
  texto, solicitud de donación con sus tres tantos y censo impreso con nombre largo.
