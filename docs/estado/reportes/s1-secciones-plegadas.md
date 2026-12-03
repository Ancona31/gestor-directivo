# S1 · Secciones plegadas en el Resumen de piso

Rama `s1-secciones-plegadas`, creada desde `origin/foundation` 3e177d6 y con `origin/foundation`
f34e893 (v2, valoraciones; migraciones 0460–0466) ya fusionado. Cubre la Pieza 3 de
`docs/propuestas/pase-de-visita-modo-pendientes-y-secciones.md` (§5.2 a §5.5) y la maqueta
`docs/maquetas/pase-de-visita-y-modo-pendientes.html` (Pieza 3).

- Sin migraciones. Sin SQL. Sin base de datos para recordar lo abierto (es del aparato).
- No toca CicloPendiente, embudos, entrega, impreso ni el pase de visita.

## 1. Qué cambia en pantalla

- **De fábrica** solo viene abierta «El piso ahora». La franja de **Prioritarios del jefe** sigue
  fija arriba (no se pliega) y la tarjeta **«Ahora»** sigue a la vista, fuera de las secciones.
- Las otras ocho secciones (Requiere atención, Listos para programar, Les falta algo, Preparar para
  mañana, Programados, Salidas, Pendientes del piso, Cómo va la guardia) nacen plegadas: título
  grande, cuenta y **una línea** con lo más importante. Vacías se apagan (gris), no desaparecen ni
  cambian de lugar.
- **En rojo** (punto, cuenta en pastilla roja y línea en rojo que empieza por lo urgente) solo con
  la regla corta de §5.3. «Pendientes del piso» nunca se pone en rojo por antigüedad: los «pasan
  de 72 h» van en gris.
- **Tocar el título** abre o cierra. Es un `<button aria-expanded aria-controls>` dentro de un
  `<h2>`; Enter y espacio funcionan. El contenido crece en su lugar con el resorte de la app
  (`--duracion-lenta`, `--ease-resorte`); con movimiento reducido no se anima. Plegado, el
  contenido sale del orden de tabulación y del árbol de accesibilidad. Al cargar, lo recordado
  aparece ya abierto, sin animación.
- **Se recuerda** por persona en ese aparato (`localStorage`, llave `gd:hoy-secciones:<jefe|personal>:<id>`,
  con try/catch: en navegación privada se pliega igual y solo no se recuerda). Abajo,
  **«Volver a como viene de fábrica»** (desactivado mientras ya está de fábrica).
- **Por rol** (§5.2): las mismas secciones para todos. Al médico de base, «Requiere atención»,
  «Listos» y «Les falta algo» le agregan al final «· N son tus pacientes» (los de su
  `medico_tratante`). El jefe ve «No se entregó» en «Cómo va la guardia» como hoy.
- En computadora se conserva el acomodo (franja y tres columnas); cada bloque plegado ocupa un
  renglón. En el teléfono el orden es el de §5.2.
- El renglón «sin ayuno» de «Requiere atención» y el «Ver en Preparar» de Programados abren
  «Preparar para mañana» antes de llevar ahí.
- Se quitó el plegado propio que tenía «Les falta algo» en escritorio (`data-les-falta-plegar`):
  ahora es la misma pieza que las demás.

### Texto de cada línea (lo que construí)

| Sección | Cuenta | Línea | Rojo cuando… |
|---|---|---|---|
| El piso ahora | pacientes | «34 de 36 camas · 3 esperan cama · …» | alguien espera cama más del umbral: «1 espera cama hace 14 h» |
| Requiere atención | renglones | lo de cada renglón, en el orden de la lista | graves, caderas de más de 48 h, espera o salida de la unidad pasadas del umbral, entrega vencida |
| Listos para programar | pacientes | «6 sin fecha · 2 con recomendaciones» | «1 con laboratorios por vencer» (el mismo aviso que pinta el renglón) |
| Les falta algo | pacientes | «3 a un solo paso · 2 pasan del límite» | «N sin recabar hace más de 12 h» (ver dudas) |
| Preparar para mañana | pacientes | «5 se operan mañana · …» | pasó la hora de corte (18:00 de fábrica) y falta algo: «1 sin ayuno indicado» |
| Programados | pacientes | «3 hoy · 5 mañana · 2 con recomendaciones» | un programado de hoy o mañana con laboratorios vencidos |
| Salidas | pacientes | «2 por egresar hoy · 1 alta detenida · 3 prealtas» | alta detenida de más de un día: «1 alta detenida hace 2 días» |
| Pendientes del piso | abiertos | «12 por pedir · 18 por recabar · 6 pasan de 72 h» | «1 transfusión sin pedir» (ver dudas) |
| Cómo va la guardia | letra | «3 ingresos · 2 de 4 cirugías realizadas» | «No se entregó la guardia X» (solo lo ven el jefe y esa guardia) |

Hasta 3 partes; si no caben a lo ancho se corta entre partes (nunca a media palabra).

## 2. Cómo está hecho

- `src/lib/dominio/hoy/secciones.ts` — reglas puras: qué abre de fábrica, la preferencia guardada
  (versionada, se descarta si está mal), y una función de resumen por sección. Cada función recibe
  **lo mismo que pinta el contenido** (las mismas listas ya armadas), así la cuenta y la línea no
  pueden decir otra cosa. Sin reloj propio: usa la hora de la lectura (`generado_en`).
- `src/lib/dominio/hoy/linea.ts` — la forma común de la línea (`ResumenSeccion`, `armar`).
- `src/lib/dominio/hoy/resumen-les-falta.ts` — **la línea de «Les falta algo», aislada** para que
  v3 (agrupado por «quién tiene la pelota») la ajuste ahí sin tocar lo demás. `secciones.ts` la
  reexporta.
- `src/app/(personal)/hoy/plegado.tsx` — `usePlegado` (useSyncExternalStore sobre localStorage),
  `SeccionPlegable` y `VolverDeFabrica`.
- `HoyEnElPiso.tsx` — cada sección envuelta en `SeccionPlegable` sin reescribir su contenido;
  «Requiere atención» pinta sus renglones desde `renglonesDeAtencion` (la misma lista que cuenta);
  marcas pequeñas adentro para que lo rojo de la línea también se vea adentro
  (`data-urgente`, `data-atorada`, `data-labs-vencidos`, `data-incompleta`,
  `data-guardia-no-entregada`, `data-rojo`).
- `programacion.ts` — cada programado lleva `labsVencidos` y `conRecomendaciones`
  (con `recomendacionesDeFila`, incluye las de otros servicios del hilo, v2); cada día, `enDias`.

### Al fusionar v2 (valoraciones)

- «Con recomendaciones» en Programados usa `recomendacionesDeFila` (igual que Listos).
- «Por pedir» en «Pendientes del piso» ya no cuenta lo que espera en el hilo de una valoración
  (`enEsperaDelHilo`), igual que el resto de la pantalla.

## 3. Pruebas

- Unitarias (`secciones.test.ts`, 69 con `hoy.test.ts`): cada sección compara su línea y su cuenta
  contra el contenido construido con las funciones de la pantalla (`listosParaProgramar`,
  `programadosPorDia`, `renglonesLesFalta`, `tiempoDe`…), invariantes con datos al azar (atención
  400 vueltas, mañana 300), la preferencia guardada y que nada depende del reloj del aparato.
- e2e nueva `e2e/secciones-plegadas.spec.ts` (a 390 y 1280 px): de fábrica por rol (residente,
  médico de base con «1 es tu paciente», jefe), rojo cuando hay un grave con la línea empezando
  por «1 grave» y la cuenta igual a los renglones, **§5.4: todo lo rojo de adentro tiene su
  título en rojo y al revés** (`nadaUrgenteEscondido`), recordar lo abierto (teclado, recargar,
  otra persona en el mismo aparato lo ve de fábrica, «Volver a como viene de fábrica» borra la
  llave) e ir a Censo y volver sin recargar conservando lo abierto.
- e2e existentes que buscaban algo dentro de una sección ahora plegada: se actualizaron
  **abriendo la sección** (`abrirSeccion`, como la persona), sin quitar ninguna comprobación:
  antiguedad-alerta, censo-contraido, censo-pantallas, censo-pantallas-2, defectos-piso,
  embudos-cortos, entrega-correcciones, espera-cama, espera-cama-lugar, fuera-de-la-unidad,
  historial-pendientes, hoy-en-el-piso, integracion-mejoras-piso, recorte-fotos, vigencia-listos
  (aquí el viejo `data-les-falta-plegar` se cambió por la cuenta y la línea de la sección).
- Capturas en `docs/capturas/s1-secciones-plegadas/` (390 y 1280; `CAPTURAS_S1=1`), revisadas
  contra la maqueta.

### Resultados (árbol fusionado con foundation f34e893)

| Verificación | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 105 archivos, 1136 pruebas en verde |
| `npm run build` | compila |
| `BASE_REF=origin/develop npm run verificar` | migraciones, frontera, secretos y aislamiento en verde |
| `npm run formato:verificar` | en verde |
| e2e completa (Chromium, `--trace off`, 3 trabajadores) | Antes de la última marca (`data-urgente` en los renglones de atención): 351 en verde, 126 omitidas (capturas con bandera), 0 fallas. Ya con ella (corrida final): 349 en verde y 2 fallas por carga que no tocan el Resumen (`censo-adjuntos:314`, `censo-contraido:379`); repetidas solas dos veces cada una, 4 de 4 en verde. La nueva `secciones-plegadas` en verde (9 de 9) |

## 4. Dudas y decisiones para Ángel

1. **Rojo de «Pendientes del piso».** La propuesta dice «un pendiente de tipo urgente que nadie ha
   tomado: 1 transfusión sin tomar». Los pendientes comunes no tienen «tomado»; usé «sin pedir»
   (el primer tiempo de 0401) y por ahora el único tipo urgente es la transfusión
   (`TIPOS_URGENTES`). ¿Hay otros tipos urgentes?
2. **Rojo de «Les falta algo».** La propuesta habla de «la pelota es nuestra hace más de 12 h».
   Mientras v3 no construya la pelota, usé «solicitud sin recabar hace más de 12 h»
   (`solicitudAtorada`) y lo marqué en el renglón. v3 lo ajusta en `resumen-les-falta.ts`.
3. **Hora de corte de «Preparar para mañana»**: 18:00 de fábrica, comparada con la hora de la
   lectura (no la del aparato) en la zona del servicio.
4. **Alta detenida «de más de un día»** = `dias_cama_perdidos > 1`.
5. **«Cómo va la guardia»**: la línea no dice «entrega a las 08:00» porque esa hora no está
   adentro de la sección (está en «El piso ahora»); la línea solo dice lo que hay adentro.
6. **«Les falta algo» con más de 4 renglones**: los que pasan de 4 quedan tras «y N más»; si el
   atorado está ahí, el título va en rojo pero la marca roja no se ve hasta «y N más».

## 5. Nota del entorno

- Con la base local propia (`s1-secciones`, puertos 58420–58422; `supabase/config.toml` sin tocar).
- `entrega-correcciones` («al marcar una casilla…»): si se abre la sección antes de que la página
  llegue a reposo de red, Playwright nunca vuelve a dar `networkidle` (no queda ninguna petición
  viva; el sondeo de Prioritarios cada 25 s sí corre). Se espera el reposo antes de abrir.
- La e2e completa reescribe capturas ajenas sin bandera (`docs/capturas/m1-reingreso/`,
  `m2-reingreso-familia/`); se restauraron con `git checkout`.
