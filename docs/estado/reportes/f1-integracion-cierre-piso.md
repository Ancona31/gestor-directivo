# f1-integracion-cierre-piso — columnas, tipo de hospital y cierre de Piso, juntos

Rama local `f1-integracion-cierre-piso`, desde `foundation` (bb154fd, avance rápido; después se
fusionaron 95d31c8, la renumeración 0180–0184 → 0191–0195, y 02210e0, la siembra que no depende
de la hora). Sin push. Migraciones nuevas
**0217–0220**. Supabase propio para todo (proyecto `gd-integracion`, API 57421, base 57422,
carpeta `scratchpad/integ/supabase`, `SUPABASE_WORKDIR` y `SUPABASE_BD_PUERTO` propios; app de las
e2e en `E2E_PUERTO=3471`).

## Commits

| Commit | Qué |
|---|---|
| `c2933c8` | Fusión de `f1-columnas-tipo-hospital` (0205–0207) |
| `5ae06b2` | Fusión de `f1-cierre-piso` (0215–0216) |
| `ece21a9` | Fusión de `foundation` 95d31c8 (renumeración 0191–0195) |
| `9bf2c13` | Umbral de espera en Urgencias derivado del tipo de hospital (0217) |
| `0f59018` | Columnas del censo del servicio: orden y prendidas del jefe, impreso igual (0218) |
| `e962047` | Entrega: una por relevo, corte 09:00, la cierra quien recibe si faltó toda la guardia (0219) |
| `4be0a87` | Piso cierra con tabla y lista; «Traslado» en los textos que quedaban; aviso con ícono |
| `1a76191` | Demo de staging, corrida 3 (HGR, traslado) |
| `cbe9d5d`, `79ce3bb`, `2cd917f` | e2e: la ficha se abre desde «Edad» («#» apagada); el panel de columnas se cierra con Escape desde dentro |
| `3070682` | Segunda tanda: egreso hasta 72 h y entrega por el día de guardia que se entrega (0220) |
| `e594184` | Segunda tanda: carga real, reloj de cadera, enlace al más antiguo, liberar cama desde Hoy |
| `246c710` | Segunda tanda: lector de cartilla con tope de 60 s |
| `5446110` | Fusión de `foundation` 02210e0 (siembra sin depender de la hora) |

## 1. Conflictos y cómo se resolvieron

| Archivo | Conflicto | Resolución |
|---|---|---|
| `src/app/(personal)/censo/Censo.tsx` | importaciones: foundation traía `fueraSinCama`, `umbralEsperaCama`, `porTiempoDeEspera`, `MarcaEspera`/`TiempoEspera`; columnas traía `esOrdenable`, `ordenarSegun`, `ColumnaOrdenable`, `PanelColumnas` | las dos listas completas. El resto se fusionó solo: la espera de Urgencias vive en la celda de la **cama** (fija al inicio), así que el orden del jefe no la mueve. |
| `src/lib/datos/censo/index.ts` | `export * from "./espera"` contra `"./columnas"` | los dos |
| `src/tipos/bd.ts` | tipos generados | **regenerado con la CLI** (supabase@3.4.0) contra mi base en cada paso: 0001–0207, 0001–0216 (idéntico a la fusión textual) y 0001–0220 |
| `src/app/(personal)/_piso/Proximamente.tsx` | foundation: mapa de embudos «Llega con…»; cierre: mapa vacío | el del cierre; después, por decisión del dueño, el componente se quitó (ver §3) |
| `supabase/demo/sembrar.sql` (02210e0) | foundation reescribió el cálculo de momentos (`demo_acotar`, `demo_momento`, `demo_ingreso_guardia`); yo había acotado a mano lo mismo | la mecánica de foundation; quité mis acotamientos. Se conservan HGR, la espera de 13 h y el motivo de traslado. |
| renumeración de foundation | — | sin conflicto; la única referencia vieja (0182 en un comentario mío) pasó a 0193. `BASE_REF=origin/develop node scripts/verificar-migraciones.mjs`: en orden. |

Nada de un lado se descartó.

## 2. Enganches hechos

- **(a) Umbral de espera del tipo de hospital (0217).** `app.umbral_espera_cama(servicio)` sigue
  siendo el único punto de lectura: ajuste a mano del jefe (1–72 h) → el del tipo
  (`app.umbral_urgencias_por_tipo`: 12 h segundo nivel, 8 h tercero) → 8 h. Ya no lee
  `config_censo` (que mezclaba el 8 de fábrica y el tipo nunca habría entrado).
  `app.config_censo` devuelve en `espera_cama_alerta_horas` el vigente, así `umbralEsperaCama(cfg)`
  en la app, la entrega (`umbral_horas`), el tablero y Servicio leen lo mismo. El jefe lo sigue
  ajustando a mano en «Esperando cama» (la fila del tipo dice «Del tipo de hospital»; la de Hospital
  avisa si está ajustado a mano). Elegir otro tipo retira el ajuste (0205). **Confirmado: el umbral
  de urgencias sale del tipo de hospital** (prueba `217_umbral_espera_del_tipo.sql`, y la demo con
  HGR da 12 h en `probar-demo.sh`).
- **(b) Columnas de urgencias sin cama.** La ubicación sin cama («URG · Pasillo 1», reloj) va en la
  celda de la cama, en pantalla y en el impreso; la cama es fija al inicio, fuera del orden. El
  grupo «En espera de cama» agrupa filas, no es columna. Probado: e2e de columnas reordena y el
  impreso pone la cama primero; `censo-anchos.test.ts` reparte el ancho.
- **(c) Grado y guardia en la columna del médico.** El tratante temporal (residente) muestra «R2 ·
  Guardia A · temporal» bajo su nombre en la tabla (la misma lectura `useDetallesPersonal` de la
  ficha; si falla, solo el nombre). Sin tocar `censo_fila`.
- **(d) Celda de estado → «Cambiar estado» con columnas reordenadas.** La celda es por clave, no por
  posición. La e2e del panel del jefe mueve «Estado» con el teclado y abre «Cambiar estado» desde
  la celda.
- **(e) Hora real del egreso.** 0220 agrega `registrado_despues` a los egresos del día de
  `app.censo_del_dia` (y el tipo `EgresoDelDia`). **No hay hoy ninguna pantalla que liste los egresos
  del día, ni sección de egresos en la entrega** (la entrega solo trae activos): la marca queda en
  el dato y en «Hecho» del embudo; mostrarla pide crear esa lista (ver «Requiere decisión»).
- **(f) «Traslados a otra unidad» en lo que entró después.** Embudo: «Registrar traslado»,
  «Cancelar el traslado», «Traslado cancelado», «¿Folio del traslado?» (ejemplo `TR-…`); acción
  («Falta la fecha del traslado.»); demo del PDF (folios `TR-…`); comentario del impreso; siembra
  de demostración («Espera de traslado a otra unidad»). El impreso y la entrega ya lo decían.

## 3. Decisiones del dueño aplicadas (primera tanda)

1. **Vistas Tarjetas y Tablero del censo: se quitan.** No había control visible; se quitó el
   comentario que las prometía, el componente «Próximamente» (las direcciones de embudo que no
   existen dan «no se encontró») y la opción «Tarjetas» de la muestra de Ajustes y de la demo de
   componentes. Piso cierra con tabla y lista. Queda un «(próximamente)» en Programar cirugía: es
   del bloque de Quirófano, no de Piso.
2. **Entrega (0219).**
   - (a) Si nadie de la guardia que entrega estuvo **su día de guardia** (el anterior al corte de
     las 07:00; todos con ausencia ese día, o la guardia sin residentes), el botón aparece a los de
     la guardia que **recibe** y queda `cerro_quien_recibe = true`. Se ve sobrio: «… · la cerró
     quien recibía» en Hoy y el tablero, «· cerrada por quien recibía» en la tarjeta del tablero.
     Los de la guardia que entrega pueden igual (una ausencia no quita la pertenencia, 0187).
   - (b) **Una por relevo:** índice único (servicio, relevo). La base rechaza la segunda con «Ya se
     entregó a las HH:MM» (hint `ya_entregada`); el reintento con la misma clave devuelve la misma.
     La pantalla dice «Ya se entregó a las HH:MM · Guardia A → Guardia B …» y no hay botón; «Volver
     a la entrega» desde «Hecho» relee el estado (en lectura).
   - (c) **Corte:** se puede cerrar desde las 19:00 de la víspera (lo de antes, sin cambio) hasta la
     hora de corte del día del relevo, **09:00 de fábrica**, configurable por el jefe en Servicio
     (08:00, 09:00, 10:00, 12:00 o «todo el relevo», 19:00; la base acepta 07:15–19:00). Único punto
     de lectura: `app.hora_corte_entrega(servicio)`. La misma ventana vale para el caso (a). Pasado
     el corte: hint `fuera_de_hora` y «No se entregó» en Hoy, el tablero y la entrega.
   - Pruebas: `219_entrega_unica_corte.sql` (dos unidades) y e2e (una por relevo; la cierra quien
     recibe). Para no depender de la hora del día, las pruebas que cierran entregas ponen el corte
     en 19:00 (en SQL 093/185/186 y en los ayudantes de e2e); «pasó el corte» se prueba en 219
     reemplazando `app.limite_entrega` dentro de la transacción (su cálculo se prueba aparte con
     fechas fijas).
3. **Columnas (0218).** «#» apagada de fábrica. El jefe decide para el servicio el orden **y** qué
   columnas van prendidas (`app.fn_apagar_columnas_censo`; cama siempre prendida y fija; nombre y
   NSS siempre). El impreso usa exactamente eso (`columnasDelImpreso(orden, apagadas)`) y reparte
   el ancho de las apagadas solo entre las columnas de texto largo (`repartirAnchos`). Cada quien
   oculta columnas solo en su pantalla; el panel lo dice en una línea. En el panel del jefe las
   casillas son las del servicio; «Restablecer de fábrica» vuelve orden y columnas.
4. **«Datos de prueba» en el teléfono:** solo el triángulo; al tocarlo dice «Datos de prueba».
   Escritorio sin cambio.
5. **Celda de estado → «Cambiar estado»:** se queda (y se probó con columnas movidas).
6. **Bloqueo a los 15 min (0216):** se queda.

## 4. Siembra de demostración

`corrida=3` en `supabase/demo/EJECUTAR` (`accion=sembrar`), porque cambió lo sembrado:

- si la unidad no tiene tipo, la demo elige **HGR** con la función del jefe (se ve el umbral
  derivado: 12 h); si el jefe ya lo eligió, no se toca;
- la espera de «Pasillo 1» pasa de 11 h a 13 h (sigue arriba del umbral con 12 h);
- motivo «Espera de traslado a otra unidad».

Falla real encontrada al correr `bd:demo:probar` a las 07:13 de Mérida: los ingresos «de esta
guardia» llevaban minutos y la siembra pedía laboratorios a «ingreso + 45 min» o pasos a «hace
20 min» (futuro, o antes del ingreso) → «La fecha del laboratorio no puede ser futura». Venía de
foundation; la arreglé acotando a ahora y al ingreso, y después foundation (02210e0) trajo el
arreglo general: al fusionar me quedé con el suyo.

## 5. Segunda tanda de decisiones (commits aparte)

1. **Ocupación.** En la carga real del tablero, quien está fuera de la unidad sin cama (la liberó)
   no cuenta mientras está fuera (sigue en el censo; el desglose dice «N fuera sin cama (no
   cuenta)»). Una cama escrita fuera del catálogo de camas censables (`cama_censable = false`)
   cuenta como **prestada**. Prueba en `tablero.test.ts`.
2. **Reloj de cadera.** Marca discreta con las horas («⏱ 31 h») junto al nombre, en la tabla y en
   la lista del teléfono, mientras no entra a quirófano: gris, naranja desde el amarillo (24 h de
   fábrica) y roja al pasar la meta (48 h). Tablero: «N caderas con reloj · M pasadas de 48 h».
   Mismo cálculo que la ficha (`relojMeta` desde la llegada a urgencias).
3. **Tablero / Hoy.** «El más antiguo» esperando cama enlaza a su ficha. «Liberar cama» también en
   la fila de Hoy en el piso (un toque, con aviso y Deshacer, mientras su cama siga apartada).
4. **Hora real del egreso.** La base rechaza más de 72 h hacia atrás (además de futura o antes del
   ingreso). El embudo ya solo ofrece hasta 24 h («Otra hora» toma hoy o ayer), así que no cambió.
   La marca `registrado_despues` viaja en los egresos del día (0220), **pero no hay pantalla que
   liste los egresos del día ni sección de egresos en la entrega**: mostrarla pide construir esa
   lista (lo dejo en «Requiere decisión»; no lo inventé).
5. **Entrega: cambio de guardia «desde hoy».** La pertenencia a la guardia que entrega se mide en
   el día de guardia que se entrega (el anterior al corte), en el cierre y en `estado_entrega`. Quien
   pasó de la A a la B hoy cierra la de la A. (El rotante cuya rotación terminó antes de ese día no.)
6. **Lector de cartilla.** 60 s sin ningún avance (bytes de la descarga o el motor listo) → «No se
   pudo descargar el lector» con «Reintentar»; «Escribir a mano» siempre visible. Pruebas con reloj
   falso en `preparacion.test.ts`.
7. Confirmados sin cambios: el tipo de hospital reasigna el umbral al cambiarlo; variantes de UMAE;
   guardia reactivada al final; ocultar columnas por usuario solo en su pantalla.

## 6. Verificación

Una sola corrida, en serie, sobre el árbol final (`2cd917f`; este reporte es lo único que va
después), 13:48–14:12 UTC (07:48–08:12 de Mérida), con un guion que corre todo y anota cada paso:

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npx vitest run --maxWorkers=3` | 73 archivos, 799 pruebas en verde |
| `npm run build` (desde `.next` borrado) | compila |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden, frontera, secretos y aislamiento ✓ |
| `BD_LOCAL=integracion npm run bd:todo` | 58 ✓, 0 ✗ (incluye 217, 219 y 999) |
| `scripts/bd-reloj.sh` 07:05 · 00:10 · 2026-12-31 23:50 | las tres ✓ |
| `BD_RELOJ_ACCION=demo scripts/bd-reloj.sh "07:02"` | ✓ |
| `npm run bd:demo:probar` | doble siembra idéntica, ninguna fecha futura, conteos (con HGR y umbral 12 h), 999, lecturas, corrida nueva y retiro ✓ |
| `src/tipos/bd.ts` | regenerado con la CLI contra mi Supabase con 0001–0220: idéntico al del árbol |
| e2e completa (`npx playwright test --workers=3`; Chromium y WebKit dentro de sus pruebas; headless shell) | **234 pasan, 0 fallan**, 83 omitidas (capturas y las que piden su variable) |
| `npm run e2e:primer-arranque` (`SUPABASE_WORKDIR` propio) | 6 pasan, 2 omitidas (las de «sin código», por diseño) |

Antes de esa corrida, una e2e completa previa (sobre los primeros commits) tuvo 14 fallas, todas
por la misma causa: varias pruebas abrían la ficha tocando la celda «#», que ahora va apagada de
fábrica (se cambió a «Edad», sin relajar nada), y la prueba del panel de columnas se quedaba
esperando a que el panel cerrara con Escape con el foco en un botón ya deshabilitado (ahora cierra
con Escape desde dentro del panel y mueve la columna desde el botón del encabezado, como la otra
prueba del teclado). Sin intermitentes en la corrida final.

Supabase propio detenido por nombre al acabar (`supabase stop --workdir …`), y borrados `.next`,
`test-results`, `tsconfig.tsbuildinfo` y la carpeta del scratchpad.

## Requiere decisión

Una sola lista con lo que sigue abierto de los tres reportes (fuera-cama, columnas, cierre), de la
entrega por guardia y lo mío. Lo que el dueño ya contestó el 1 dic no se repite.

**Urgencias sin cama**

1. Al ingresar sin cama, «llegó ahora» toma la hora en que se abrió el embudo, no la del toque.
   ¿Basta?
2. La llegada desconocida se marca con «~» y «aprox.». ¿Basta esa marca? Y en la ficha se puede
   anotar la hora después, pero no volver a «no se sabe». ¿Se quiere poder volver?

**Tipo de hospital**

3. El tipo vive en la unidad: si un día hay dos servicios en el mismo hospital, el jefe de
   cualquiera lo cambia para los dos. ¿Así, o lo cambia un rol de la unidad cuando exista?
4. Deshacer el tipo no devuelve el ajuste a mano del umbral que el tipo borró. ¿Correcto?
5. Metas por indicador según el tipo: quedan para el bloque de Indicadores.

**Columnas del censo**

6. En el panel del jefe, las casillas son las del servicio (lo que imprime y ven todos). El jefe
   no tiene casillas «solo para mi pantalla». ¿Las quiere también, aparte?
7. Los pendientes escritos antes del cambio de nombre conservan su texto («Capturar folio de tercer
   nivel»). ¿Se reescriben o se quedan?
8. En el iPhone, en la tarjeta de pregunta de un toque, tocar el texto de una opción (no el
   círculo) no guarda solo; queda el botón «Guardar». Es de todo el sistema; conviene probarlo en
   el teléfono real.

**Entrega de guardia**

9. ¿Las horas de corte que ofrece Servicio (08:00, 09:00, 10:00, 12:00 o todo el relevo) están
   bien? La base acepta de 07:15 a 19:00.
10. «Faltó su día de guardia» se mide con las ausencias del día de guardia que se entrega (el
    anterior al corte). Una ausencia que empieza el día del corte no cuenta. ¿Correcto?
11. Un servicio con una sola guardia se lee «Guardia A entrega a Guardia A». ¿Se deja así?
12. Sin guardias configuradas la entrega se recorre pero no se cierra, y el día que arranca la
    rotación el primer relevo que se registra es el de la mañana siguiente. ¿Basta?
13. ¿«No se entregó» debe contar en algún indicador o aviso al jefe? Hoy solo se ve en Hoy, el
    tablero y la entrega.

**Egreso**

14. La marca «registrado después» se pone a partir de 1 min de diferencia. ¿Ese umbral?
15. No hay pantalla que liste los egresos del día ni sección de egresos en la entrega: la marca está
    en los datos pero no se ve en ningún lado más que en «Hecho». ¿Se agrega una lista «Egresos de
    hoy» (censo o entrega) para mostrarla? Es trabajo nuevo, no un ajuste.
16. El embudo deja declarar hasta 24 h atrás («Otra hora» = hoy o ayer); la base acepta 72 h. ¿Se
    quiere poder elegir antier desde la pantalla?
17. Los egresos anteriores a 0215 no tienen hora de captura ni marca (no se inventa). ¿Correcto?

**Demo de staging**

18. La demo elige HGR para la unidad de staging solo si no tenía tipo. Si staging ya tiene la
    corrida 2, esta corrida 3 la retira y siembra otra.
