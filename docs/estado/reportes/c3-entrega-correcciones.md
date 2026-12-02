# C3 · Entrega de guardia: correcciones del 2 dic (puntos 3, 4, 26–30)

Rama `c3-entrega-correcciones`, desde `origin/foundation` (2d68183). Fuente:
`docs/decisiones/2026-12-02-ronda-de-correcciones-piso.md`. Sin migraciones (no hicieron falta).
Datos ficticios en todo.

## Punto 3 · El acceso a la entrega solo de 05:00 a la hora de corte

- **Cambio.** `ENTREGA_HORA_INICIO = "05:00"` junto a la configuración del corte
  (`src/lib/dominio/censo/config.ts`). Reglas puras en `src/lib/dominio/entrega.ts`
  (`ventanaDeEntrega`, `entregaAbierta`, `hastaElCambio`). La ventana se arma con lo que ya calcula
  la base en la zona de la unidad, sin zona en la app: inicio = las 07:00 del relevo
  (`app.guardia_en → relevo.corte`) menos 2 h de pared; fin = `app.estado_entrega → limite` (la
  hora de corte vigente, 09:00 de fábrica). Ningún `'America/Merida'` nuevo.
- `leerGuardiaYVentana` (`src/lib/datos/guardias.ts`) devuelve guardia y ventana con las mismas
  dos lecturas; la ventana existe aunque no haya rotación (la entrega se recorre igual).
- Hook `useEntregaAbierta` (`src/componentes/navegacion/ventana-entrega.ts`): compara con el reloj
  del aparato y vuelve a pintar justo al abrir o cerrar (temporizador al borde). El primer pintado
  usa la hora de la lectura del servidor (sin desajuste de hidratación).
- Dónde se oculta fuera de la ventana: botón de **Hoy en el piso**, destino **Entrega de guardia**
  de la barra lateral y su atajo **⌘/Ctrl 4**, fila de **Más** (teléfono) y los dos enlaces del
  **tablero** del jefe. La barra lateral y «Más» piden la ventana con una acción del servidor
  (`ventana-entrega-accion.ts`, sesión de quien mira) una vez y la guardan en memoria 10 min.
- Dentro de la ventana siguen las reglas de antes: «Entregar guardia» para quien puede cerrarla
  (lo dice la base), «Entrega de guardia» en lectura para los demás (jefe, base, otras guardias).
- **Historial:** la tarjeta «Entrega de guardia» del tablero (última, anterior, «No se entregó»
  del mes) y la línea «Entrega de hoy: …» de Hoy se ven siempre; fuera de la ventana el renglón del
  tablero (teléfono) se queda sin enlace.
- **Pruebas.** `src/lib/dominio/entrega.test.ts` (antes de 05:00, 05:00 en punto, dentro, 08:59:59,
  09:00, corte 12:00 y 19:00, otra zona, sin límite). E2E `entrega-correcciones.spec.ts` con el
  reloj del navegador fijo (`page.clock.setFixedTime`): 04:59, 05:00, 07:30, 08:59, 09:00 y 13:00
  con corte 09:00 (botón, barra lateral y ⌘4); la pantalla abierta lo muestra al pasar las 05:00 y
  lo quita al llegar el corte; «Más» a las 06:00 sí, a las 10:00 no. Las e2e que abren la entrega
  desde un enlace fijan el reloj dentro de la ventana (`e2e/apoyo/entrega.ts`).

## Punto 4 · «Preparar para mañana»: la casilla se marcaba, se desmarcaba y volvía

- **Causa real.** En `ProveedorPiso.marcarTarea` lo optimista se borraba al responder la acción,
  en el código después del `await` dentro de `startTransition`. React solo agrupa en la transición
  lo que pasa antes del primer `await`: ese borrado se pintó como actualización urgente con los
  datos **viejos** del servidor (casilla vacía), y un instante después entraba el `refresh()` de la
  acción con los datos nuevos (casilla marcada otra vez).
- **Cambio.** `src/app/(personal)/_piso/tareas-optimistas.ts`: lo optimista se queda hasta que
  llega una lectura **nueva** del servidor después de confirmada la acción (`versionDatos =
  hoy.generado_en`); si la base rechaza, se revierte; cada toque lleva número y la respuesta de un
  toque viejo no pisa uno más reciente. Sin cambios de diseño en Hoy.
- **Reproducción y prueba.** E2E que anota lo pintado cuadro a cuadro (requestAnimationFrame)
  desde el toque: con el `contexto.tsx` anterior falla **3 de 3** (aparece `false` después de
  `true`); con el arreglo pasa. Unitarias del orden de sucesos en `tareas-optimistas.test.ts`.

## Punto 26 · Tarjetas de paciente

`TarjetaEntrega.tsx`: chip de **estado** con su mosaico y color como los `STATES` de
`docs/maquetas/censo.html` (cian, índigo, azul, naranja, turquesa, verde, café), **Grave** en rojo
sólido, **días** (naranja si pasa la estancia prolongada de fábrica), **pendientes** (o «Sin
pendientes» en verde). La caja de la cama toma el color del estado (rojo si está grave; neutra si
es cama de otro servicio). Debajo, alergias/anticoagulante/motivo de gravedad/espera/fuera en una
línea; luego el texto que se lee en voz alta. El estado es el efectivo (prealta vencida → listo
para alta) con la hora de la lectura.

## Punto 27 · Fotos, documentos y radiografías desde la tarjeta

Antes: un chip «Ver estudios y documentos (N)» que abría el primero (sí cubría todo lo de
`adjuntos_de_estancia`, pero no decía qué había). Ahora (`AdjuntosEntrega.tsx`,
`gruposDeAdjuntos`): «En la ficha · Radiografías N · Fotos N · Documentos N». Radiografías =
estudios (o «Estudios de imagen» si hay TAC/RM); Fotos = lo fotografiado en su lugar fijo (VPO,
VPA, ECG, hoja de laboratorio: `pendiente_id`/`bateria_id`); Documentos = el resto. Cada chip abre
el visor de la app (`VisorAdjuntos`) en ese grupo; ‹ › recorre todo; al cerrar se vuelve al mismo
paciente y progreso. Solo se lee la lista (sin imágenes) al mostrarse la tarjeta, una vez por
paciente; la imagen, al abrirla (URL firmada, apertura registrada).

## Puntos 28 y 29 · Concentrado y «Pendientes: N»

Pantalla nueva antes de la revisión final, «Pendientes · N» (`ConcentradoPendientes.tsx`,
`concentradoDePendientes`): por tipo (los grupos de Hoy en el piso), con conteo y, dentro, cama y
nombre en orden de cama; si en el tipo hay pendientes distintos, cada renglón dice cuál. Un
paciente en dos secciones cuenta una vez. Sin pendientes no hay pantalla (cero toques extra). En la
revisión final, «Lo que se entregó» suma el renglón **Pendientes: N** («Ninguno» si no hay).

## Punto 30 · Franja de guardias

`FranjaGuardias.tsx` sustituye las dos tablas: «Guardia B [iniciales] → Guardia C [iniciales]»
(índigo la que entrega, azul la que recibe, gris el ausente). Al tocarla se despliegan los nombres
completos con grado y «Falta · motivo» / «Ausente» (0270); otro toque la pliega. `aria-expanded`,
contenido plegado `inert` y sin pintarse, transición respetando movimiento reducido. En teléfono,
con 5 por guardia, la que recibe pasa al segundo renglón.

## Decisiones tomadas (sin preguntar)

1. La ventana oculta **accesos** (botón, barra lateral, ⌘4, Más, enlaces del tablero). La ruta
   `/hoy/entrega` escrita a mano sigue abriendo (lectura; cerrar lo sigue decidiendo la base hasta
   la hora de corte): bloquearla habría roto la consulta y una decena de e2e que no dependen de la
   hora, y la base no se tocó (sin migración).
2. «Quién lo ve» dentro de la ventana: las reglas existentes (todos los que entran al piso, en
   lectura salvo quien puede cerrar). No se ocultó a médicos de base ni a la guardia que recibe.
3. El concentrado cubre los **pacientes de la entrega** (los datos que ya trae
   `app.entrega_de_guardia`), no todo el servicio; «Pendientes: N» cuenta pendientes, no pacientes.
4. El concentrado es una pantalla propia antes de la revisión final (un «Siguiente» más, solo si
   hay pendientes); la revisión final solo dice el número.
5. La franja va arriba de la revisión final, donde estaban las tablas.
6. Los colores de estado se definieron localmente en la tarjeta (con el cian y café de la maqueta)
   para no chocar con el escritor del censo (punto 11); conviene unificarlos cuando exista el
   componente del censo.

## Verificación (resultados reales)

Supabase propio `gd-c3entrega` (API 55721, base 55722) en mi scratchpad; app de e2e en
`E2E_PUERTO=3733`. Sin SQL tocado: no aplica `bd:todo`.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 82 archivos, 855 pruebas, todas pasan |
| `BASE_REF=origin/foundation npm run verificar` | migraciones, frontera, secretos y aislamiento en verde |
| `npm run formato:verificar` | en verde |
| `npm run build` | compila |
| e2e de entrega y Hoy (salidas, residentes-guardias, navegacion-bloques, recorte-fotos, entrega-correcciones, jefatura, historial-pendientes, antiguedad-alerta) | 73 pasan, 5 omitidas (por diseño) |
| e2e completa (`--workers=3`, con la demo sembrada en la base) | **253 pasan, 0 fallan, 90 omitidas** (capturas y mediciones, por diseño) |
| Casilla con el código anterior | la e2e nueva falla 3 de 3 (defecto reproducido) |

## Capturas

`docs/capturas/c3-entrega-correcciones/` (demo de staging sembrada en el Supabase local, reloj del
navegador dentro de la ventana): 390 y 1280 px claro — Hoy con el acceso, tarjeta con chips,
tarjeta de un grave, visor desde la entrega, concentrado, revisión final con la franja plegada y
desplegada, y «Pendientes: N»; 390 oscuro, tarjeta. Revisadas una por una; se corrigió la franja
(en 390 px las iniciales se cortaban) y la caja de la cama de otro servicio.
