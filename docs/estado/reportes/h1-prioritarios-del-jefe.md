# h1 · Prioritarios del jefe (etapa 1 de la pendientera, solo prioritarios)

Rama local `h1-prioritarios-del-jefe`, desde `origin/foundation` (98d824e). Sin push ni PR. Fuente:
decisiones de la pendientera del 2 dic (puntos 6–9), entrevista del 2 dic (puntos 4, 13, 14, 15 y
17), especificación `docs/especificacion/pendientera-inteligente.md` §2 (solo prioritarios; sus
números de migración estaban obsoletos) y mesa 03 / 00. Solo datos ficticios. No se tocó Quirófano,
ni `src/lib/pdf/plantillas/` salvo la marca del impreso del censo, ni Configuración. **No** se
construyó: momentos del día, tarjeta de sugerencias de la etapa 2, modos escritorio/recorrido.

## Qué quedó, por punto

| Punto | Estado | Dónde |
|---|---|---|
| 1. Marcar | Hecho. El jefe (o su suplente vigente: `app.es_jefe()`) «Agrega pendiente prioritario» (botón rojo en las acciones de la ficha) y «Marca como prioritario» cualquier pendiente abierto (bandera en el renglón de la ficha); hoja con «A quien lo tome» o un residente (la guardia de ahora primero), nota opcional (≤ 140). Al confirmar: «Tienes N prioritarios abiertos · se avisa a todos». «Quitar prioridad» (con confirmación: volver a marcar empieza otro reloj) en la ficha y en el tablero. Tabla aparte: la fila del pendiente no se toca (prueba 380 compara `to_jsonb` antes y después). Reloj propio «prioritario hace N min». «Del jefe» sigue igual: palabra gris; el prioritario es chip/franja roja con bandera y su palabra. | `0380`, `_piso/MarcarPrioritario.tsx`, `_piso/Ficha.tsx` |
| 2. Dirigir | Hecho. Reutiliza `pendiente_asignaciones` (0352) con `origen = 'jefe'` (se amplió el `check`). Sin dirigir lo toma el primero que toque «Voy yo»: índice único parcial `(servicio_id, pendiente_id) where soltada_en is null` y el candado de la estancia; el segundo recibe «Ya lo tomó …» (nunca error). Cola por hora de marcado; repartidos van en paralelo (cada quien ve primero el suyo). | `app.fn_prioridad_marcar`, `app.fn_prioridad_dirigir`, `app.fn_prioridad_tomar` |
| 3. Dónde se ve | Hecho. Franja fija arriba de Resumen de piso con UNO (el que tengo; si no, el que me asignaron; si no, el primero libre; si no, el más antiguo) y «y N más · R1 Pech» que despliega la cola con quién tiene cuál. **Decisión:** cuando a quien mira le toca actuar, la franja ES la tarjeta «Ahora» (escalón 1; `data-ahora="prioritario"`, un solo botón relleno) y la tarjeta normal no se pinta; si no le toca (lo lleva otro, dirigido a otro, espera al jefe, médico de base o jefe), es una línea roja que informa y la tarjeta «Ahora» sigue con su escalera. Marca en ficha (bloque arriba de los pendientes con sus botones + chip en el renglón), censo (primero en la celda de pendientes, rojo con bandera; en el teléfono, bandera junto a la burbuja), listas de pendientes de Resumen de piso (chip), impreso («PRIORITARIO: …» con el estilo de alarma de GRAVE, mismo flujo de texto: no cambia la rejilla) y entrega de guardia (primera pantalla «Prioritarios del jefe sin resolver», con quién lo tenía y el último «no se pudo»). Rojo solo para prioritario y lo grave que ya existía. | `_piso/Prioritarios.tsx`, `hoy/HoyEnElPiso.tsx`, `censo/Censo.tsx`, `datos/censo/impreso.ts`, `pdf/plantillas/censo.tsx`, `salidas/EntregaGuardia.tsx` |
| 4. Resolver | Hecho. Sin posponer ni descartar. «Hecho» va por el camino normal (`piso.resolver`: toque normal, hoja de pregunta del ingreso, foto; embudo propio para Programar/requiere cirugía/cama; CIE-10 y complemento abren la ficha). «No se pudo» con motivo de un toque (paciente no disponible · depende de otro servicio · falta material o insumo · ya no aplica · otro) y nota opcional: suelta la toma, le llega al jefe y queda en estado «no se pudo» (nadie toma) hasta que el jefe decide: Reintentar, Reasignar o Quitar prioridad. «Deshacer» un hecho lo reactiva con su reloj original y su asignación (disparador AFTER INSERT en `pendientes` que no toca la fila). | `app.fn_prioridad_no_se_pudo`, `app.fn_prioridad_reintentar`, `app.prioridad_sigue_al_reabierto` |
| 5. Avisos | Hecho, dentro de la app. Ronda 0 (marcado o asignado/reasignado) a TODOS los residentes del servicio; hoja con «Enterado» una vez por persona, registro por persona y ronda (`prioridad_avisos_vistos`). Realerta derivada al leer, `floor((ahora − marcada_en)/60 min)`, sin tarea de reloj; interrumpe solo a quien puede actuar: quien lo tiene; si nadie, el asignado; si tampoco, la guardia activa (sin rotación configurada: todos los residentes). Los demás lo ven fijo en la franja («hace 1 h …»). Una sola hoja por persona (si son varios, su lista). La hoja espera si hay otro diálogo abierto (no interrumpe una captura); los embudos son rutas aparte sin el marco de Piso. El médico de base no recibe la hoja (ve la marca). | `app.prioritarios_en`, `VigiaPrioritarios` en `_piso/MarcoPiso.tsx` |
| 6. El jefe | Hecho. Celda «Mis prioritarios» (primera de «Solo tú lo resuelves»): título «N prioritarios abiertos» en el color de atención si hay «no se pudo» o «sin tomar»; cada uno con estado (sin ver / visto por N de M y quién falta / sin tomar, destacado a los 15 min / lo tomó X hace N min / no se pudo y por qué), acciones (Dirigir o Reasignar, Reintentar, Quitar prioridad) y enlace a la ficha. Debajo, los del día de guardia con «Hecho por R1 X en 42 min» o «Egresó sin resolverse», y el acumulado de 30 días (n y mediana de minutos de marcado a hecho). | `jefatura/_componentes/MisPrioritarios.tsx`, `ZonaJefe.tsx`, `app.prioritarios_del_jefe` |
| 7. En vivo | Hecho. Sondeo cada 25 s con la pestaña visible (y al volver a ella) contra `app.prioritarios_version()`; si cambió, `router.refresh()`. Sin `"use cache"`. Costo abajo. | `VigiaPrioritarios`, `versionPrioritariosAccion` |

## Reglas de permisos (todas en la base; la pantalla solo las refleja)

| Operación | Quién | Si no |
|---|---|---|
| Marcar, agregar prioritario, dirigir/reasignar, reintentar, quitar | Jefe titular con cuenta o suplente vigente (`app.es_jefe()`), servicio de la sesión | 42501 (residente, médico de base, sin nombre) |
| «Voy yo» | Residente activo del servicio (en rotación) | 42501 (médico de base, jefe) |
| «Voy yo» con «no se pudo» abierto | Nadie: decide el jefe | P0001 «el jefe decide…» |
| «No se pudo» | Quien tiene la toma vigente; si nadie la tiene, el residente asignado | 42501 (otro residente: no cierra ni declara lo de otro) |
| «Hecho» | Como hoy (`fn_resolver_pendiente` y embudos) | — |
| «Enterado» | Cualquier persona con nombre, solo prioritarios de su servicio y rondas ya ocurridas | 0 filas |
| Lectura | `app.prioritarios()` personal y jefe; `app.prioritarios_del_jefe()` solo jefe; `app.prioritarios_en(instante)` sin grant (nadie de la app elige la hora) | 42501 |

**Decisión sobre lo dirigido a otro:** la base deja que cualquier residente diga «Voy yo» (regla 0.1
de la especificación: nunca impide), pero la pantalla no le ofrece el botón en lo que el jefe dirigió
a otra persona; lo ve con «Para R1 Pech». Las tomas no caducan por inactividad; una entrega de guardia
cerrada después de la toma la deja sin valor (se sella con motivo `entrega` al siguiente «Voy yo»):
el prioritario pasa a la guardia entrante, sigue fijo y sigue realertando.

Varias unidades: las cuatro tablas llevan `unidad_id`/`servicio_id` obligatorios con llaves
compuestas a `servicios`, `estancias` y `personal`; RLS activo y forzado; una política de lectura por
`app.servicio_id()`; únicos e idempotencia con `servicio_id`; sin delete ni escritura directa; toda
función `security definer` toma servicio y persona de la sesión en su primera línea; lista blanca de
999 actualizada; ningún `'America/Merida'` nuevo (día de guardia con `app.dia_de_guardia`).

## Recortes de la mesa (03 y 00)

Aplicados: **R1/R15** (uno a la vista y «y N más»; un solo reloj en la franja, la antigüedad sigue en
el renglón de la ficha) — es la decisión 14; **R2** (primer aviso a todos; realerta que interrumpe
solo a quien puede actuar; una hoja por persona) — es la decisión 13; **R16** en lo que toca a
prioritarios (no se estacionan: tras «no se pudo» siguen fijos); **A1** (un botón relleno, con
prueba), **A2/A3** (solo interrumpen el aviso y la realerta; una hoja), **A5** (rojo reservado),
**A8** (en pantalla del residente: Voy yo, Hecho, No se pudo, Enterado; nada de «ronda» o «toma»),
**A10** (cero texto obligatorio), **A14** (sin sonido).

Parcial: **R3/A4** — la hoja no interrumpe un diálogo abierto y los embudos no llevan el marco de
Piso; no hay punto rojo en el encabezado ni el aviso dentro de la pantalla «terminaste».

No aplicados (no son de este encargo): R4, R5 (momentos del día), R6 (ya resuelto en e1), R7–R14
(etapa 2).

Diferencia con la especificación §2.4: ahí la realerta iba a todos y al jefe; manda la entrevista 13
(solo a quien puede actuar). El jefe no recibe hoja: lo ve en «Mis prioritarios».

## Costo del sondeo

Cada pantalla de Piso abierta (Resumen, Censo, Pendientes antiguos, Entregas, Más) pregunta cada
25 s, solo con la pestaña a la vista, por una acción del servidor que hace UNA llamada a
`app.prioritarios_version()` (md5 de los prioritarios del servicio; 0.6–0.7 ms en la base con la
demo). No marca actividad: el bloqueo por inactividad sigue contando. Son ~144 llamadas por hora por
persona con Piso a la vista (20 personas ≈ 2 900/h ≈ 0.8/s, ~2 s de base por hora). Solo si la
versión cambia (marcar, dirigir, tomar, no se pudo, resolver, vistos propios, ronda nueva) se pide la
pantalla completa (`router.refresh()`: censo ~105 ms + Hoy ~52 ms en la base), lo mismo que hace hoy
volver a la pestaña. Peor caso de aviso: 25 s (criterio «menos de 30 s»; probado en e2e).

## Mediciones (demo, Postgres 16 local; ms de la segunda llamada, tres corridas)

«Antes»: base con 0001–0370 y la siembra de `origin/foundation` (`h1_antes`); «después»: esta rama
con su siembra (`h1_demo`). Medidas intercaladas, con la máquina sin las e2e corriendo.

| Lectura | Antes | Después |
|---|---|---|
| `censo_del_dia` | 105.6 · 109.6 · 115.7 | 104.0 · 105.0 · 112.5 |
| `hoy_en_el_piso` | 51.1 · 52.4 · 52.9 | 51.9 · 52.7 · 52.9 |
| `asignaciones_de_pendientes` | 0.7–0.8 | 0.6–0.9 |
| `prioritarios` (3 activos) | — | 2.7 · 2.7 · 3.0 |
| `prioritarios_del_jefe` | — | 3.6 · 3.6 · 3.7 |
| `prioritarios_version` | — | 0.6 · 0.6 · 0.7 |

El censo y Resumen de piso no cambian sus lecturas: los prioritarios llegan en una lectura pequeña
aparte, **en paralelo** (`Promise.all`) con `censo_del_dia` y `asignaciones_de_pendientes`, una vez
por petición (`cache` de React compartida entre la franja, las marcas del censo y el aviso del marco).
El tiempo de la petición lo sigue marcando `censo_del_dia` (~105 ms); lo agregado (~3 ms) corre a la
par. `supabase/demo/lecturas.sql` ahora mide también las cuatro lecturas nuevas.

## Demo

`supabase/demo/sembrar.sql` §7c siembra tres prioritarios con las funciones del jefe: uno dirigido a
un residente con nota, uno «a quien lo tome» de más de dos horas (realerta, «sin tomar» para el jefe)
y uno agregado como prioritario (queda también «del jefe»); reloj relativo a ahora, acotado a la
creación de su pendiente, idempotente por clave. `retirar.sql` les quita la prioridad (simétrico) y
`fn_prioridad_retirar` funciona aunque el paciente ya haya egresado. `probar-demo.sh` comprueba los
tres y que no quede ninguno al retirar. `corrida` sube a 4 en `supabase/demo/EJECUTAR` porque la
siembra cambió (`staging.sha256` no se toca: solo identifica el proyecto de staging).

## Verificación (resultados reales)

Entorno: Postgres 16 desechable en `/tmp/pg-h1prior` (puerto 58560; BD `h1_prior`, `h1_demo`),
Supabase propio `gd-h1prior` en `scratchpad/h1/sb` (API 58621, BD 58622), app de e2e en 3621.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 95 archivos, 989 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (0380 tras 0370), frontera, secretos y aislamiento en verde |
| `npm run formato:verificar` | en verde |
| `npm run build` | compila |
| `BD_LOCAL=h1_prior npm run bd:todo` | 84 ✓, 0 ✗ (incluye 380 nueva y 999) |
| `bd:demo:probar` | en verde (siembra, idempotencia, conteos con los 3 prioritarios, 999, 230, corrida nueva, retirar) |
| `scripts/bd-reloj.sh` demo a 07:02, 07:47 y 00:10 | ✓ ✓ ✓ |
| e2e nueva `prioritarios-jefe.spec.ts` | 4 ✓ |
| e2e completa, Chromium, `--trace off`, 3 trabajadores | **297 ✓, 0 ✗, 125 omitidas** (11.8 min; las omitidas son las de capturas `CAPTURAS_*` y ambientes que se piden aparte). Tras el último ajuste (el sondeo hace una sola lectura) se repitieron `prioritarios-jefe`, `hoy-en-el-piso` y `embudos-cortos`: 13 ✓ |

Pruebas nuevas: SQL `380_prioritarios_del_jefe.sql` (dos unidades; permisos por rol; idempotencia;
un activo por pendiente; fila del pendiente intacta; rondas con el instante inyectado a 0, 59, 60,
61 y 125 min; cola en orden de marcado; avisos por persona; realerta solo a la guardia activa o al
asignado; «Voy yo» que no choca; «no se pudo» solo de quien lo tiene; reasignar vuelve a avisar;
deshacer reactiva con su reloj y su asignación; la entrega suelta la toma; quitar prioridad; filas
fijas; la vecina no ve ni toca nada, también por id). Vitest: `dominio/prioritarios.test.ts` (cola,
cuál se muestra, botón, textos por ronda, estados del jefe), escalón 1 de `hoy.test.ts`, impreso con
prioritario aparte. E2E `prioritarios-jefe.spec.ts`: el jefe marca desde la ficha → los dos residentes
ven la hoja → «Enterado» una vez → franja = tarjeta «Ahora» con un solo relleno → «Voy yo» → el otro lo
ve en línea → «Hecho» → el jefe ve «Hecho por … en N min»; dos residentes tocan «Voy yo» a la vez (y
el aviso llega por el sondeo sin recargar); a la hora la realerta interrumpe solo a la guardia activa;
«No se pudo» llega al jefe y «Reintentar» lo devuelve.

## Capturas

`docs/capturas/h1-prioritarios-del-jefe/` (390 y 1280, claro; las revisé): `*-aviso` (hoja con tres
prioritarios y «Enterado»), `*-franja` (tarjeta «Ahora» con «Voy yo» y «y 2 más · R1 Dzib»), `*-cola`
(cola desplegada: libre, lo tiene R1, no se pudo), `*-ficha` (bloque rojo con «Voy yo» tintado: manda
el azul de la ficha), `*-ficha-jefe` (botón «Agregar pendiente prioritario», banderas por renglón,
«Quitar prioridad»), `*-censo` (chip rojo primero; bandera en el teléfono), `*-entrega` (primera
pantalla), `*-tablero-jefe` («Mis prioritarios» con sin tomar/visto por, lo tomó, no se pudo y sus
acciones). Se regeneran con `CAPTURAS_H1=1`.

## Decisiones tomadas (a confirmar por Ángel)

1. La franja es la tarjeta «Ahora» cuando a quien mira le toca actuar; si no, línea informativa.
2. Realerta: quien lo tiene → asignado → guardia activa (todos si no hay rotación). El jefe no recibe hoja.
3. Con «no se pudo» abierto nadie dice «Voy yo» ni recibe realerta hasta que el jefe decide.
4. «Quitar prioridad» conserva la asignación del jefe (sigue siendo de esa persona, sin urgencia).
5. La pantalla no ofrece «Voy yo» en lo dirigido a otra persona (la base sí lo permite).
6. Ajustes fijos de fábrica: realerta 60 min, «sin tomar» 15 min, nota ≤ 140 (sin Configuración).
7. La entrega muestra los prioritarios como primera pantalla pero no bloquea su cierre.

## Preguntas para Ángel

1. ¿La realerta de cada hora debe seguir de noche (pregunta 6 de §12)? Hoy: sí, a quien puede actuar.
2. Tras «No se pudo», ¿prefiere que cualquiera pueda seguir intentándolo, o que espere su decisión (hoy)?
3. ¿El jefe quiere también una hoja cuando un prioritario pasa 15 min sin tomar, o le basta la celda?
4. ¿Un residente que no es de la guardia activa debe poder tomar uno «a quien lo tome»? (Hoy sí.)

## Lo que no se hizo (anotado)

- La lista «Pendientes más antiguos» (`/hoy/pendientes`) no lleva el chip: su lectura es otra
  (0370); sí lo llevan las listas por tipo y de nuevos de Resumen de piso.
- La carrera de «Voy yo» está probada en e2e (dos navegadores a la vez) y por diseño (candado de la
  estancia + índice único parcial + `on conflict do nothing`); no agregué un caso a
  `supabase/tests/concurrencia_censo.sh`.
- Sin punto rojo en el encabezado mientras hay un embudo abierto (R3).
- La entrega muestra los prioritarios como primera pantalla, pero su cierre no exige haberlos visto.

## Commits

- `90e194b` Base: migración 0380, prueba 380, lista blanca de 999 y `bd.ts`.
- `31c7d5c` Pantallas: franja, marcas, ficha, entrega, aviso con «Enterado», «Mis prioritarios».
- `c8ca7b7` Demo, e2e, capturas y ajustes.
- Este reporte (último commit de la rama).
