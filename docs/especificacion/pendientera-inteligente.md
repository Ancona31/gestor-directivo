# Especificación — Pendientera inteligente («¿Ahora qué hago?»)

**Versión 1 · 2-dic-2026 · lista para repartir a escritores en cuanto el orquestador la dé por buena.** Decisiones: `docs/decisiones/2026-12-02-pendientera-inteligente.md`. Análisis y alternativas: `docs/propuestas/pendientera-inteligente.md`. Maqueta: `docs/maquetas/pendientera-inteligente.html`.

Marcas de origen: **[Ángel]** · **[Aceptada]** (recomendación que aceptó) · **[Criterio]** (por omisión, a confirmar) · **[Diseño]** (decisión técnica de esta especificación).

## 0. Reglas que mandan sobre todo lo demás

1. **Sugiere, no manda.** Ninguna pantalla oculta un pendiente ni impide hacer otro. «Ver todo» está siempre a un toque. Leyenda fija: «Sugerencia de organización. La decisión clínica es del médico.» [Aceptada]
2. **La fila del pendiente no se toca.** No se agregan columnas a `pendientes`, no se cambia `app.censo_fila_fija`, no se toca `nacio_en`. Prioridad, tomas, aplazamientos y avisos viven en tablas propias. «Hecho» es **la misma operación de hoy** (`app.fn_resolver_pendiente` y los embudos existentes). [Ángel 30-nov; Diseño]
3. **Frontera legal.** Nada se lee, envía ni copia a PHEDS ni a otro sistema del Instituto. «Pedir laboratorios» es que la persona lo pidió por su vía; Argus solo anota. [CLAUDE.md]
4. **Varias unidades.** Toda tabla nueva: `unidad_id` y `servicio_id` obligatorios, llave compuesta a `servicios (id, unidad_id)` y a sus padres (`estancias (id, servicio_id)`, `personal (id, servicio_id)`), RLS activo y forzado, políticas por `app.servicio_id()`. Todo `unique` incluye `servicio_id`. Toda función `security definer` obtiene el servicio de la sesión en su primera línea (`app.exigir_captura()` para escribir, `app.servicio_id()` para leer) y filtra por él en cada búsqueda; ningún id de servicio o unidad llega del cliente. Sin `limit 1` sobre servicios. Tareas programadas servicio por servicio. Horas locales con la zona de la unidad (`app.zona_horaria_sesion()` en SQL, `fechas.ts` en la app); ni un `'America/Merida'`. Sin `"use cache"`, `cacheTag` ni `unstable_cache`. [CLAUDE.md]
5. **Sin `delete`.** Todo se cierra con fecha (soltada, retirada), nunca se borra. Sin escritura directa: solo por funciones (regla de 0250). `grant` explícito de cada función (guarda 16). [CLAUDE.md]
6. **Solo datos ficticios** en siembra, pruebas y capturas. [CLAUDE.md]
7. **Fricción mínima.** El residente no configura nada. De abrir la pantalla a la primera tarea: dos toques. [Ángel]
8. **Diseño** con los tokens de la app y la skill `apple-design`. Verificación: `npm run lint`, `tipos`, `pruebas`, `build` y `bd:todo`.

Numeración de migraciones: después de la última en staging (0280). Reservo **0290–0296 para la etapa 1** y **0300–0308 para la etapa 2**; el orquestador confirma con `git fetch origin develop` antes de repartir. Pruebas SQL con el mismo número que su migración principal.

---

## 1. Vocabulario

| Término | Significado |
|---|---|
| **Prioritario** | Pendiente que el jefe marcó «de ya». Va antes que todo, se avisa a todos, se realerta cada hora y queda fijo hasta resolverse. |
| **Momento** | Tramo del día que define la jefatura («Tomas y solicitudes, 7:00–9:00»). Da la hora límite de cada tipo. |
| **Lugar** de un tipo | `escritorio` (se hace en la computadora o en ventanilla), `recorrido` (a pie de cama o caminando el hospital) o `ambos`. |
| **Modo** de una persona | Cómo está trabajando ahora: `recorrido` (celular) o `escritorio` (computadora). Lo cambia con un toque. |
| **Tanda** | Grupo de pendientes que conviene hacer juntos: mismo grupo de tarea, o todo lo de un paciente. |
| **Toma** | «Lo tomo» / «Voy yo»: esta persona se encarga de estos pendientes. No bloquea a nadie. |
| **Aplazamiento** | «Después», «Saltar» o «No se pudo» (con motivo). No cierra nada ni toca la antigüedad. |
| **Relevo** | Un paso cerrado por una persona hace nacer el paso siguiente, que le aparece a quien está en el otro modo. |
| **Atorado** | Pendiente con tres aplazamientos, o un «No se pudo» sin reintento en 2 h. Lo ve el jefe. |

---

## 2. Etapa 1 — Prioritario del jefe y momentos del día

Objetivo: que sirva desde el primer día, **sin pendientera todavía**, sobre «Hoy en el piso», la ficha, el censo y la entrega tal como existen.

### 2.1 Modelo de datos

**`pendiente_prioridades`** — una fila por vez que el jefe marca un pendiente.

| Columna | Notas |
|---|---|
| `id`, `unidad_id`, `servicio_id` | Llaves compuestas de regla. |
| `pendiente_id`, `estancia_id` | `(estancia_id, servicio_id)` → `estancias`. El pendiente debe ser del mismo servicio (se comprueba en la función). |
| `marcada_por`, `marcada_en` | Jefe o suplente. `marcada_en` es el origen del reloj de la prioridad. |
| `nota` | Opcional, ≤ 140 caracteres («antes del pase»). |
| `dirigida_a` | Opcional: residente al que se asigna. `(dirigida_a, servicio_id)` → `personal`. |
| `retirada_en`, `retirada_por` | «Quitar prioridad» (solo jefe o suplente). |
| `clave_idempotencia` | Única junto con `servicio_id`. |
| `version`, `creado_en`, `actualizado_en` | Como el resto. |

- Único: `(servicio_id, pendiente_id) where retirada_en is null`.
- **Activa** = `retirada_en is null` y el pendiente está `abierto`. No se guarda «resuelta»: se deduce del pendiente (así deshacer un «hecho» la reactiva sola, con su reloj original). [Diseño]
- Fila fija: solo cambian `retirada_en`, `retirada_por`, `dirigida_a`, `version`, `actualizado_en`. Auditoría como las demás tablas clínicas.

**`pendiente_tomas`** — quién se encarga de qué. En la etapa 1 solo la usan los prioritarios («Voy yo»); la etapa 2 la reutiliza para todo.

| Columna | Notas |
|---|---|
| `id`, `unidad_id`, `servicio_id`, `pendiente_id`, `estancia_id` | |
| `persona_id` | Quien tomó (sale de `app.personal_actual()`, nunca del cliente). |
| `tanda_clave` | uuid que agrupa lo tomado junto en un mismo toque. |
| `origen` | `prioritario` · `sugerencia` · `lista`. |
| `tomada_en`, `ultimo_avance_en` | El avance de cualquier pendiente de la tanda refresca a toda la tanda. |
| `soltada_en`, `soltada_motivo` | `hecho` · `otro_lo_hizo` · `manual` · `inactividad` · `bloqueo` · `entrega` · `no_se_pudo`. |

- Único: `(servicio_id, pendiente_id) where soltada_en is null` (una toma vigente por pendiente; el segundo que toca recibe «Ya lo tomó …»).
- **Vigente** = `soltada_en is null` y `ultimo_avance_en > now() − liberar_min`. Se evalúa **al leer**; la tarea programada solo deja constancia (sella `soltada_en`). Las tomas de un **prioritario no caducan por inactividad** (sigue fijo y a nombre de quien dijo «Voy yo» hasta que lo suelte, lo resuelva o cierre la entrega). [Diseño]

**`prioridad_avisos_vistos`** — quién vio qué aviso.

| Columna | Notas |
|---|---|
| `id`, `unidad_id`, `servicio_id`, `prioridad_id`, `persona_id` | |
| `ronda` | 0 = aviso inicial; 1 = realerta de la primera hora; 2 = de la segunda… |
| `visto_en` | |

- Único: `(servicio_id, prioridad_id, persona_id, ronda)`. Solo se insertan filas.

**`rutina_momentos`** y **`rutina_tipos`** — configuración de la jefatura.

- `rutina_momentos`: `id`, `unidad_id`, `servicio_id`, `nombre` (≤ 40), `hora_inicio`, `hora_fin` (`time`, hora local de la unidad; `hora_fin > hora_inicio`), `orden`, `activo`, `version`. Único `(servicio_id, lower(nombre)) where activo`.
- `rutina_tipos`: una fila por tipo de pendiente y servicio: `tipo` (`tipo_pendiente`), `momento_id` (nulo = todo el día), `lugar` (`escritorio`/`recorrido`/`ambos`), `agrupacion` (`por_tipo`/`por_paciente`), `urgente` (boolean). Único `(servicio_id, tipo)`. Si un servicio no tiene fila para un tipo, vale la de fábrica (`app.rutina_de_fabrica()`, función inmutable); así un tipo nuevo del enumerado nunca queda sin clasificar.
- Ajustes sueltos del servicio en la configuración versionada ya existente (`banderas.pendientera`, escritos por función como en 0254): `liberar_min` (45), `prioritario_sin_tomar_min` (15), `realerta_min` (60), `perfil` (`equilibrado`), `activa` (false de fábrica hasta la etapa 2).

**Valores de fábrica de los momentos** [Aceptada; **las horas reales las dicta Ángel**]:

| Momento | Horas | Tipos |
|---|---|---|
| Antes del pase | 06:00–08:00 | Preparación de quien se opera, Hb posquirúrgica, lo de pacientes graves |
| Tomas y solicitudes | 07:00–09:00 | Pedir y tomar laboratorios, TSH, laboratorio especial, electrocardiograma |
| Trámites de ventanilla | 09:00–13:00 | Traslados, ambulancia, valoraciones, radiografías, donadores |
| A pie de cama | 10:00–14:00 | Curaciones, preguntas del ingreso, a cargo de otro servicio |
| Antes de entregar | desde 2 h antes del corte | Todo lo abierto |

**Valores de fábrica por tipo (los 27 existentes)** [Diseño; ajustable por la jefatura]:

| Tipo | Lugar | Agrupa | Urgente | Por qué |
|---|---|---|---|---|
| `labs_prequirurgicos` Pedir laboratorios | escritorio | tipo | no | Se piden en la computadora o en hoja; al cerrarse nace la toma. |
| `actualizar_labs` | escritorio | tipo | no | Igual. |
| `tomar_tsh` | escritorio | tipo | no | Es pedirla; la toma va en el encadenado. |
| `hb_posquirurgica` | escritorio | tipo | **sí** | Es pedirla; urgente por decisión 6. |
| `lab_especial` | escritorio | tipo | no | |
| `labs_tomados` (en pantalla: «Tomar muestra») | recorrido | tipo | no | A pie de cama; hereda la urgencia de su origen. |
| `ecg` | recorrido | tipo | no | Se toma en la cama. |
| `rx_lesion`, `rx_torax`, `rx_control` | ambos | tipo | no | Solicitud en escritorio; llevar o verificar caminando. |
| `vpo`, `vpa` | escritorio | tipo | no | Solicitar la valoración y capturar el resultado. |
| `curacion` | recorrido | paciente | no | |
| `transfundir` | ambos | paciente | **sí** | Solicitud al banco (escritorio) y transfusión (cama). |
| `donadores` | ambos | tipo | no | Trámite y hablar con la familia. |
| `envio_tercer_nivel` Traslado a otra unidad | escritorio | tipo | no | Trámite con fecha, hora y folio. |
| `solicitar_ambulancia` | escritorio | tipo | **sí** | |
| `a_cargo_otro_servicio` | ambos | paciente | no | Ir a verlo y anotar la actualización diaria. |
| `anotar_cama` | ambos | paciente | no | |
| `preguntar_cronicas`, `preguntar_alergias`, `preguntar_anticoagulante` | recorrido | paciente | no | Se le pregunta al paciente. |
| `preguntar_cirugia` | ambos | paciente | no | Se le pregunta al tratante. |
| `codigo_cie10`, `complemento_diagnostico` | escritorio | tipo | no | Captura. |
| `programar_cirugia` | escritorio | tipo | no | Embudo propio. |
| `otro` | ambos | paciente | no | Hasta que alguien diga qué es (segundo toque, etapa 2). |

Las cuatro tareas de «Preparar para mañana» no son pendientes; en la etapa 2 entran como una tanda «Preparar para mañana» (lugar `ambos`) que abre la pantalla existente.

### 2.2 Funciones

Todas `security definer`, primera línea con el servicio de la sesión.

| Función | Quién | Qué hace |
|---|---|---|
| `app.fn_prioridad_marcar(p_pendiente, p_nota, p_dirigida_a, p_clave)` | Jefe o suplente | Comprueba pendiente abierto y del servicio, y que `p_dirigida_a` sea residente activo del servicio. Idempotente por clave; si ya está activa, devuelve la misma. |
| `app.fn_pendiente_prioritario_crear(p_estancia, p_tipo, p_descripcion, p_nota, p_dirigida_a, p_clave)` | Jefe o suplente | En una transacción: `app.fn_crear_pendiente` (queda `del_jefe`) y marca prioridad. |
| `app.fn_prioridad_dirigir(p_prioridad, p_persona)` | Jefe o suplente | Cambia a quién se dirige (reasignar); vuelve a avisar como ronda nueva (§2.4). |
| `app.fn_prioridad_retirar(p_prioridad)` | Jefe o suplente | Sella `retirada_en`. |
| `app.fn_toma_tomar(p_pendientes uuid[], p_origen)` | Personal con nombre | Crea las tomas con una `tanda_clave`. Devuelve cuáles quedaron y cuáles ya tenía otro (con nombre). Nunca falla por carrera: el índice único decide. |
| `app.fn_toma_soltar(p_pendientes uuid[])` | Quien la tiene; el jefe cualquiera | `soltada_motivo = 'manual'`. |
| `app.fn_prioridad_aviso_visto(p_prioridad, p_ronda)` | Personal con nombre | Inserta el visto (idempotente). |
| `app.fn_prioridad_no_se_pudo(p_prioridad, p_motivo, p_nota)` | Personal con nombre | Registra el motivo (tabla de aplazamientos de §3.1, que se crea en esta etapa solo con la clase `no_se_pudo`), suelta la toma. **El prioritario sigue fijo.** |
| `app.prioritarios()` | Lectura, personal y jefe | Lista de prioridades activas del servicio con: pendiente, paciente, cama, quién marcó, a quién se dirige, quién lo tiene, `marcada_en`, `ronda_actual`, `mi_ronda_vista`, último «no se pudo». |
| `app.prioritarios_del_jefe()` | Jefe | Lo anterior más: vistos por ronda (quién y cuándo), minutos de marcado a tomado y a hecho, y las resueltas de los últimos 30 días para el acumulado. |
| `app.rutina()` / `app.fn_rutina_momento_guardar(…)` / `app.fn_rutina_tipo_guardar(…)` | Lectura todos; escritura jefe | Configuración de momentos y de cada tipo. |
| `app.momento_actual()` | Lectura | Momento que corre ahora en la zona de la unidad, y cuánto falta para que cierre. |

Disparador en `pendientes` (después de actualizar `estado`, **sin modificar la fila**): al cerrarse un pendiente, sella sus tomas vigentes (`hecho` si lo cerró quien la tenía, `otro_lo_hizo` si fue otra persona). Al cerrarse la entrega de guardia: sella con `entrega` las tomas de la guardia saliente, **salvo las de prioritarios**, que se sueltan para que la entrante diga «Voy yo».

Lecturas existentes que se amplían, **sobre la definición vigente** (el patrón de reemplazo con comprobación de 0153): `app.censo_fila` y `app.hoy_en_el_piso` agregan a cada pendiente abierto `prioritario` (nulo o `{desde, nota, dirigida_a, lo_tiene}`); la lectura de la entrega agrega la sección de prioritarios.

### 2.3 Reglas del prioritario

**Dos cosas distintas: «Del jefe» y «Prioritario del jefe».** [Ángel, tercer añadido: «Los pendientes del jefe son diferentes, solamente marcan pendiente del jefe, pero no es urgente. Los pendientes prioritarios son los que se tienen que hacer a la brevedad posible.»]

| | «Del jefe» | «Prioritario del jefe» |
|---|---|---|
| Qué es | Una etiqueta: lo agregó el jefe. **No es urgente.** | Hay que hacerlo a la brevedad. |
| Dato | `pendientes.del_jefe` (ya existe, 0073). No cambia. | Fila activa en `pendiente_prioridades`. |
| Cómo se ve | Chip gris «Del jefe», como hoy. | Franja roja con la leyenda completa, fija. |
| En la ruta | Puntaje normal, con un peso pequeño (+10). | Fuera del puntaje, al frente. |
| Avisos y realerta | No. | Sí. |
| Posponer | Sí, como cualquiera. | No. |

Un pendiente puede ser las dos cosas (lo creó el jefe y además lo marcó prioritario) o solo prioritario (lo creó un residente y el jefe lo marcó). En pantalla nunca se usa la palabra «prioritario» para lo que solo es «del jefe», y el botón normal «Agregar pendiente» del jefe sigue creando un «del jefe» sin urgencia.

**Varios prioritarios a la vez: la cola.** [Ángel: «puede haber varios… Se agrupan como van llegando, como van naciendo… a menos que el jefe los distribuya a diferentes residentes para que vayan haciéndose a la vez.»]

- Los prioritarios activos forman un grupo **«Prioritarios del jefe (N)»**, arriba de la pendientera y de las pantallas de Piso, **en orden de `marcada_en`: el más antiguo primero**. El orden no lo cambia nada (ni grave, ni horario); solo el jefe, quitando o dirigiendo.
- **Sin repartir**: se atienden en ese orden. El botón grande «Voy yo» está en el primero de la cola que nadie tiene; cuando alguien lo toma, a la siguiente persona el botón grande le aparece en el que sigue. Los demás renglones de la cola tienen un «Voy yo» pequeño: se puede tomar otro fuera de orden (la app no impide), pero el orden sugerido es el de llegada.
- **Repartidos por el jefe** (cada uno dirigido a un residente distinto): se hacen **en paralelo**. Cada quien ve **primero el suyo** («Te lo asignó el jefe»), y debajo la cola completa con quién tiene cuál. Si a una persona le dirigen dos, los ve en orden de llegada.
- Mezcla: los dirigidos a mí van antes que los de «a quien lo tome»; entre iguales, orden de llegada.
- Todos ven siempre **la cola completa**, con el estado de cada uno (para quién, quién lo tiene, hace cuánto, último «no se pudo»).
- Plegado: con más de tres, la franja muestra los tres primeros y «+2 más»; nunca se pliega a cero ni se puede cerrar.
- **La realerta corre por cada prioritario según su propia `marcada_en`.** Si a una persona le tocan varias a la vez, van en una sola hoja con la lista («2 prioritarios siguen sin resolver»).

1. **Marcar.** Solo jefe o suplente [Aceptada 11a]. Pendientes nuevos (botón «Agregar pendiente prioritario» en la ficha) o ya existentes («Marcar como prioritario» en el renglón de cualquier pendiente abierto, del tipo y origen que sea). Antes de confirmar, la pantalla dice cuántos tiene activos: «Tienes 3 prioritarios abiertos». No hay tope duro. [Aceptada]
2. **Dirigir.** Opcional. Lista de residentes del servicio con la guardia de hoy primero y los ausentes atenuados. Sin dirigir = «a quien lo tome». [Aceptada 9a]
3. **Tomar.** «Voy yo» lo puede tocar cualquiera, también si está dirigido a otra persona (la app avisa «El jefe lo asignó a Dr. Ku» y deja continuar: nunca impide). Al dirigido le aparece con «Te lo asignó el jefe». [Aceptada; regla 0.1]
4. **No se pospone ni se descarta.** No hay «Después» ni «Saltar». Solo «Hecho» (la operación de siempre, o su embudo) o «No se pudo» con motivo. Tras «No se pudo» **sigue fijo**, con el motivo a la vista, y el jefe lo ve en el acto. [Ángel]
5. **Fijo hasta resolverse.** Aparece destacado, para todos, hasta que el pendiente se cierre o el jefe quite la prioridad. Tras «Voy yo» no desaparece: cambia a «Lo tiene Dra. Cámara · hace 12 min». Ningún filtro, pliegue ni «Mi vista» del censo lo esconde. [Ángel]
6. **Dos relojes.** «Prioritario desde hace 1 h 12 min» (de `marcada_en`) junto a la antigüedad de siempre. [Diseño]
7. **Sin tomar.** Si pasa `prioritario_sin_tomar_min` (15) sin toma vigente, la tarjeta del jefe lo pinta «Sin tomar». [Aceptada 9a]
8. **Cambio de guardia.** El prioritario abierto pasa a la guardia entrante: encabeza la entrega («Prioritarios del jefe sin resolver», con quién lo tenía y el último «no se pudo»), la entrega no se puede cerrar sin haberlos visto (se recorren como el resto), la toma de la guardia saliente se suelta y las realertas siguen. Quien entra no ha visto ninguna ronda, así que le aparece el aviso al abrir Piso. [Ángel 1-dic; Aceptada]
9. **Paciente egresado.** Si el pendiente se cancela por egreso, la prioridad deja de estar activa (el pendiente ya no está abierto) y la tarjeta del jefe lo muestra como «Egresó sin resolverse». [Diseño]

### 2.4 El aviso a todos y la realerta de cada hora [Ángel]

**Qué dice.**
- Ronda 0, dirigido: «**El jefe asignó un pendiente prioritario a Dr. Ku** · 308 Ku Canché, Pedro · Interconsulta a Hematología · "antes del pase" · Dr. Ancona, 7:18».
- Ronda 0, sin dirigir: «**El jefe marcó un pendiente como prioritario** · … · A quien lo tome».
- Ronda ≥ 1: «**Este pendiente prioritario sigue sin resolver** · lleva 1 h · 308 … · Lo tiene Dr. Ku» (o «Nadie lo ha tomado»; o «No se pudo: paciente en estudio»).

**A quién.** A **todo residente del servicio** con sesión, sea o no de la guardia de hoy y sea o no el asignado, y al jefe y su suplente (a ellos desde la ronda 1). Los médicos de base ven la marca fija en las listas pero no el aviso emergente. [Ángel; Criterio para médicos de base]

**Cómo se ve hoy, sin notificaciones al teléfono.** [Aceptada]
- Un **aviso dentro de la app**: hoja que sube desde abajo en teléfono, diálogo centrado en computadora, sobre cualquier pantalla del bloque Piso (Hoy, censo, ficha, entrega, pendientera). Un solo botón grande: **«Enterado»** (y «Voy yo» si nadie lo tiene). No se cierra tocando fuera. Varios avisos pendientes se muestran uno tras otro en una misma hoja con contador («1 de 2»).
- «Enterado» registra el visto (`prioridad_avisos_vistos`). El aviso se va; **la franja fija se queda**.
- **Espera a «Deshacer»** (26-dic): con la barra o el aviso que lo ofrece a la vista, la hoja no se abre encima; sale en cuanto se use o se vaya solo. No se pierde ni se pospone más.
- Aparece en cuanto la persona abre o vuelve a una pantalla de Piso, y con la app ya abierta en el siguiente sondeo (§4.4; en la etapa 1, sondeo de 30 s solo de esta lectura).
- No interrumpe un formulario a medias: si hay un embudo abierto (ingreso, egreso, programar), espera a que termine o se cierre; mientras, un punto rojo en el encabezado. [Diseño, por la evidencia de interrupciones]
- Sonido o vibración: no en esta etapa.
- **Telegram después**: cuando exista, el mismo aviso y la misma realerta se mandan a la guardia de hoy **sin datos clínicos** («Hay un pendiente prioritario del jefe en piso. Ábrelo en Argus.»). Se diseña para que baste con encolar un mensaje por ronda. [Criterio]

**Cómo se calcula la hora, sin tareas de reloj.** [Diseño]
- `ronda_actual = floor((now() − marcada_en) / realerta_min)`. Es una resta de instantes: no interviene la zona horaria. La hora que se muestra («7:18») sí se formatea con la zona de la unidad.
- A cada persona se le debe un aviso si no tiene visto de la **ronda actual** de una prioridad activa. Se le muestra solo la ronda más reciente (si no abrió la app en tres horas, ve una realerta que dice «lleva 3 h», no tres avisos).
- No hay `pg_cron` para esto: si nadie abre la app, no hay nada que mostrar; en cuanto alguien la abre, la lectura calcula lo que toca. Las rondas no se «pierden» ni se duplican porque no se generan: se derivan.
- Al **reasignar** (`fn_prioridad_dirigir`) se guarda `dirigida_en`; los vistos de ronda 0 anteriores a esa hora no cuentan y todos vuelven a ver «El jefe asignó … a …». La cuenta de horas sigue desde `marcada_en`.
- **[Criterio]** Se repite **cada hora mientras siga abierto**, de día y de noche (pregunta 6 de §12).

**Registro para el jefe.** Por ronda: quién lo vio y a qué hora, quién no. En «Mis prioritarios»: «Visto por 6 de 9 · sin ver: Pech, May, Tun».

### 2.5 Pantallas de la etapa 1

1. **Ficha del paciente.** Botón «Agregar pendiente prioritario» junto a «Agregar pendiente» (solo jefe y suplente). En cada pendiente abierto, acción «Marcar como prioritario» / «Quitar prioridad». El prioritario es el primer renglón de los pendientes, con franja.
2. **Franja de prioritario** (componente único, mismo en todas partes): leyenda «El jefe marcó esto como prioritario», cama y paciente, texto del pendiente, nota, «desde hace …», y estado («A quien lo tome» / «Para Dr. Ku» / «Lo tiene Dra. Cámara»). Botones según el caso: «Voy yo» · «Hecho» · «No se pudo». Color rojo de sistema sobre fondo suave; nunca solo color: lleva la leyenda.
3. **Hoy en el piso.** Sección fija «Prioritarios del jefe» arriba de todo, por encima del resumen (que no se toca, punto 1 de la ronda del 2-dic).
4. **Censo.** Marca en la celda de pendientes (el prioritario va primero, con chip rojo «Prioritario»); visible en «Oficial» y en «Mi vista», también impreso.
5. **Entrega de guardia.** Sección inicial «Prioritarios del jefe sin resolver».
6. **Tablero del jefe.** Tarjeta «Mis prioritarios»: cada uno con su estado (sin ver · visto por n · sin tomar · lo tomó X hace n min · no se pudo: motivo · hecho por X en n min · egresó sin resolverse), toque para ir a la ficha, y acumulado del mes (cuántos, mediana de minutos a tomado y a hecho).
7. **Configuración › Servicio › Rutina del piso.** Momentos (nombre, horas, orden; plantilla de fábrica) y tabla de tipos con tres controles por renglón: momento, lugar, urgente (la agrupación va en «más»). Orden de recorrido de las camas: ya existe (`camas.orden`); se enlaza desde aquí.
8. **Lista por momento** (la «Rutina del piso» de la opción A, como base): en «Hoy en el piso», los grupos de pendientes se ordenan por el momento actual, con «Cierra a las 9:00» y «Atrasado de antes». No es pantalla nueva.

### 2.6 Criterios de aceptación de la etapa 1

- El jefe marca prioritario un pendiente existente dirigido a un residente: en menos de 30 s, a **cada** residente con Piso abierto le aparece el aviso con quién, qué, paciente, cama y a quién; al tocar «Enterado» no vuelve a salir en esa ronda.
- Un residente que abre la app 20 minutos después ve el aviso al entrar.
- A los 60 minutos sin resolverse, todos (y el jefe) ven «sigue sin resolver · lleva 1 h»; a los 120, otra vez. Si se resuelve al minuto 59, no hay realerta.
- La franja está en ficha, Hoy, censo (ambas pestañas e impreso) y entrega; no hay forma de ocultarla con filtros.
- Dos residentes tocan «Voy yo» a la vez: uno se lo queda y el otro lee «Ya lo tomó …»; no hay error.
- Con tres prioritarios sin repartir, el grupo dice «Prioritarios del jefe (3)» en orden de marcado; el primer residente recibe el botón grande en el más antiguo y el segundo en el siguiente. Con los tres dirigidos a residentes distintos, cada uno ve primero el suyo y todos ven los tres con su responsable. Cada uno realerta a su propia hora.
- Un pendiente «del jefe» sin prioridad se ve con chip gris, no genera aviso, se puede posponer y entra a la ruta con su puntaje normal.
- «No se pudo» exige motivo, le aparece al jefe, y el prioritario sigue fijo y sigue realertando.
- Marcar, dirigir, tomar, soltar, quitar y resolver **no cambian** `nacio_en`, `creado_en` ni ninguna columna de `pendientes` fuera de las que ya cambia `fn_resolver_pendiente`.
- Deshacer el «hecho» de un prioritario lo deja prioritario otra vez, con su `marcada_en` original.
- Un residente, un médico de base o una sesión sin nombre no pueden marcar ni quitar prioridad (42501).
- Al cerrar la entrega con un prioritario abierto: aparece arriba, queda suelto, y la guardia entrante lo ve con aviso.
- Cambiar las horas de un momento cambia el «Cierra a las …» sin desplegar nada; con la zona de otra unidad, las horas son las de esa unidad.

### 2.7 Pruebas esperadas de la etapa 1

- **SQL `290_prioritario_del_jefe.sql`** (siembra **dos unidades**): permisos por rol; idempotencia; único activo por pendiente; activa deducida del estado; deshacer reactiva; fila de `pendientes` intacta (comparar `to_jsonb` antes y después, menos las columnas libres); `ronda_actual` con reloj falso a 0, 59, 60, 61, 125 min; cola de tres en orden de marcado, repartida y sin repartir, con rondas independientes; `del_jefe` sin prioridad no aparece en `app.prioritarios()`; vistos por persona y ronda; reasignar reinicia la ronda 0; la unidad vecina no ve prioridades, tomas ni vistos, ni puede tomar, ver ni marcar los de la otra (por id directo incluido).
- **SQL `291_tomas.sql`**: carrera de dos tomas (`concurrencia_censo.sh`, caso nuevo); disparador de cierre (`hecho` / `otro_lo_hizo`); entrega suelta las tomas; las de prioritario no caducan.
- **SQL `292_rutina.sql`**: fábrica para los 27 tipos (falla si el enumerado gana un tipo sin valor de fábrica); momento actual en dos zonas horarias; solo el jefe escribe.
- **Guardas globales**: las tablas nuevas pasan RLS forzado, `grant` explícito, sin `using (true)`, sin escritura directa.
- **Vitest**: texto del aviso por ronda; formateo de «desde hace»; orden de grupos por momento.
- **E2E `prioritario-jefe.spec.ts`** (dos contextos de navegador: jefe y residente; reloj falso): marcar → aviso → «Enterado» → «Voy yo» → franja en las cuatro pantallas → adelantar 61 min → realerta → «Hecho» → desaparece y la tarjeta del jefe dice en cuánto. Capturas en teléfono y computadora, claro y oscuro.

---

## 3. Etapa 2 — «¿Ahora qué hago?» en teléfono y computadora

### 3.1 Modelo de datos (además del de la etapa 1)

**`pendiente_aplazamientos`** (se crea en la etapa 1 con solo `no_se_pudo`): `id`, `unidad_id`, `servicio_id`, `pendiente_id`, `estancia_id`, `persona_id`, `clase` (`despues` · `saltar` · `no_se_pudo`), `motivo` (solo `no_se_pudo`: `paciente_en_estudio` · `sin_material` · `sin_acceso_venoso` · `espera_resultado` · `paciente_no_acepta` · `falta_otro_servicio` · `otro`), `nota` (≤ 140, obligatoria si `otro`), `creado_en`. Solo inserciones.

**`pendientera_presencias`**: una fila por persona y servicio (`unique (servicio_id, persona_id)`): `modo` (`recorrido`/`escritorio`), `dispositivo` (`telefono`/`computadora`), `activa_desde`, `visto_en` (latido). **Activa** = `visto_en > now() − 3 min`. Se actualiza con cada sondeo; no se borra.

**`pendientera_sugerencias`** (medición): `id`, `unidad_id`, `servicio_id`, `persona_id`, `mostrada_en`, `modo`, `tanda_clave`, `grupo`, `elementos` (número), `puntaje`, `razones text[]`, `desenlace` (`tomada` · `despues` · `ignorada` · `relevada`), `desenlace_en`. Una fila por tanda distinta que llega a ser la tarjeta «Ahora» de alguien (la misma tanda no se vuelve a registrar en 10 min).

**«¿Qué es?» de los «Otro»** [Aceptada 12a]: tabla chica `pendiente_clases` (`pendiente_id`, `lugar`, `puesta_por`, `puesta_en`; único `(servicio_id, pendiente_id)`), que se llena con el segundo toque opcional al crear un «Otro» o después desde la pendientera («Trámite / computadora», «A pie de cama», «Los dos»).

### 3.2 Funciones

| Función | Qué hace |
|---|---|
| `app.pendientera_estado()` | **Una sola lectura** (como el censo en un paso, 0230) con todo lo que necesita la pantalla: prioritarios (§2.2), cada pendiente abierto del servicio con sus **factores crudos** (tipo, grupo, lugar, agrupación, urgente, momento y minutos para que cierre, grave, se opera mañana, es faltante de «Programar», inicia cadena, del jefe, `nacio_en`, pasa del umbral, cama y su `orden`, cama ajena, fuera de la unidad, en urgencias y minutos de espera, relevo: quién cerró el paso anterior y cuándo), tomas vigentes, mis aplazamientos, presencias activas, lo hecho en las últimas 2 h (para «terminó») y `version`. No calcula puntaje. |
| `app.pendientera_version()` | Devuelve un solo valor barato que cambia cuando cambia algo relevante del servicio: máximo de `actualizado_en`/`creado_en` de pendientes abiertos, tomas, aplazamientos, prioridades y presencias (modo), más la `ronda_actual` máxima. Solo índices. |
| `app.fn_presencia_latido(p_modo, p_dispositivo)` | Alta o refresco de mi presencia. |
| `app.fn_aplazar(p_pendientes uuid[], p_clase, p_motivo, p_nota)` | Inserta aplazamientos; `no_se_pudo` suelta la toma con ese motivo. Rechaza `despues` y `saltar` sobre un prioritario. |
| `app.fn_pendiente_clasificar(p_pendiente, p_lugar)` | El segundo toque de los «Otro». |
| `app.fn_sugerencia_registrar(…)` / `app.fn_sugerencia_desenlace(…)` | Medición. Fallar aquí nunca rompe la pantalla. |
| `app.liberar_tomas_todos()` | `pg_cron` cada 5 min: recorre **servicio por servicio** y sella `soltada_en`/`inactividad` en las tomas caducas. Solo deja constancia; la vigencia ya se evalúa al leer. |
| `app.pendientera_tablero()` | Jefe: avance del día por grupo, atorados con motivo, sin tomar cerca de su hora límite, quién tiene qué, relevos del día. |

«Hecho» sigue siendo `app.fn_resolver_pendiente` o el embudo del tipo (`EMBUDO_DE_PENDIENTE`): la pendientera abre el mismo componente que la ficha. El bloqueo de sesión por inactividad (ya existe) llama a soltar mis tomas no prioritarias (`bloqueo`).

### 3.3 El puntaje [Aceptada; pesos iniciales de Diseño]

Vive como **lógica pura** en `src/lib/dominio/pendientera/` (`puntaje.ts`, `tandas.ts`, `razones.ts`), junto a `siguiente-paso.ts`, con pruebas de vitest. Recibe el estado y `{persona, modo, ahora}`; devuelve tandas ordenadas con sus razones. Determinista: misma entrada, misma salida.

**Principio que ordena los pesos** [Ángel, 2-dic, `docs/especificacion/origen/principio-del-servicio-quirurgico.md`]: lo que mueve al servicio son las cirugías. Vale más lo que **deja a un paciente listo para operarse**, lo que **libera una cama** y lo que alivia al que está **en urgencias sin cama**; la antigüedad sola pesa menos que eso. Lo clínico urgente (grave, transfundir) sigue arriba porque es seguridad, no flujo. [Diseño]

**Definiciones que se reutilizan, sin inventar otras** [Diseño]:
- *Paciente quirúrgico no listo*: requiere protocolo (`requiereProtocolo`, o respondió «sí» a «¿Va a requerir cirugía?»), está en estado prequirúrgico (`recien_ingresado`, `listo_para_programar`, o `programado` con condición) y le falta algo.
- *Lo que le falta* = sus pendientes de protocolo abiertos (`PENDIENTES_PROTOCOLO` de `siguiente-paso.ts`) + los faltantes de «Programar» (`FaltanteProgramacion`, `app.programar_json`) + los motivos del semáforo (`semaforoPrequirurgico`) + laboratorios vencidos o por vencer (`vigenciaDeLabs`, `DIAS_POR_VENCER`), sin contar dos veces lo mismo. Es la **misma cuenta** que usa la tarjeta «Programación» y la prueba `vigencia-listos`: una sola definición de «listo».
- *Acerca un egreso*: pendiente abierto de un paciente en `prealta`, `listo_para_alta` o `alta_demorada`; o, en un posoperado, lo que hace falta para decidir su salida (`hb_posquirurgica`, `rx_control`, y su encadenado); o el traslado (`envio_tercer_nivel`, `solicitar_ambulancia`).
- *Destraba otro paso*: su cierre hace nacer o habilita otro del mismo paciente (pedir → tomar; laboratorios → valoración preoperatoria; valoración → programar).

**Paso 0. Prioritarios del jefe.** Fuera del puntaje: la cola de §2.3, siempre primero, fija.

**Paso 1. Puntos por pendiente** (perfil «Equilibrado»):

| Factor | Puntos | Familia |
|---|---|---|
| Tipo marcado urgente por la jefatura | +60 | clínica |
| Paciente grave | +40 | clínica |
| **Le falta a un paciente quirúrgico para estar listo** | **+50** | cirugía |
| …y es **lo único** que le falta (dos cosas: +15) | **+30 más** | cirugía |
| …y **destraba otro paso** del protocolo | **+20 más** | cirugía |
| Se opera mañana (protocolo o preparación) | +40 más | cirugía |
| Ya programado y sus laboratorios vencen en 3 días o menos | +30 | cirugía |
| **Acerca un egreso** (libera cama) | **+45** | camas |
| …y es lo único que falta para que salga | +25 más | camas |
| **Paciente en urgencias sin cama** (cualquier pendiente suyo) | **+35** | urgencias |
| …y pasó del umbral de espera | +15 más | urgencias |
| Su momento es el actual | +20 | horario |
| Su momento cierra en 60 min o menos | +30 más | horario |
| Su momento ya pasó hoy («atrasado») | +25 | horario |
| Relevo: el paso anterior lo cerró un compañero hace menos de 30 min | +25 | equipo |
| «Del jefe» (etiqueta, **no** urgente; distinto de prioritario) | +10 | jefe |
| Antigüedad: 1 punto por cada 4 h, tope 18 | 0 a +18 | antigüedad |
| Pasó del umbral de alerta (72 h de fábrica) | +10 | antigüedad |

Consecuencias buscadas, que son pruebas: el laboratorio que es lo único que le falta a la 312 (+80, o +100 si además destraba) va antes que una curación de 5 días de antigüedad (+18 +10); lo de un paciente en urgencias sin cama al que le falta protocolo (+50 +35) va antes que lo mismo de uno en cama; un paciente de **estancia muy larga** no sube por sus días de estancia (no hay puntos por estancia; la antigüedad tiene tope), de modo que se atiende sin dominar la fila. [Ángel]
| Lo aplacé yo («Después») hace menos de 60 min | −50 | — |
| «No se pudo» de cualquiera hace menos de 30 min | −30 | — |
| **Lugar distinto a mi modo y hay alguien activo en el otro modo** | −60 | equipo |
| Fuera de la unidad y el tipo es de `recorrido` | no se sugiere (va a «No se puede ahora») | — |
| Tomado por otra persona (toma vigente) | no se sugiere (se ve con su nombre) | — |

El lugar `ambos` no suma ni resta. Si **nadie** está activo en el otro modo, la resta por lugar no aplica: quien trabaja solo recibe todo. [Ángel: coordinación; Diseño]

**Paso 2. Tandas** [Aceptada 4a].
- Tipos `por_tipo`: se juntan por grupo (`app.grupo_pendiente`) y lugar. Tipos `por_paciente`: se junta todo lo `por_paciente` del mismo paciente.
- Máximo 6 por tanda; si hay más, se parte por orden de camas (`camas.orden`). Camas ajenas y urgencias sin cama van en tandas aparte («otro piso», «urgencias»).
- Dentro de la tanda: por orden de camas, con los graves primero.
- **Puntaje de la tanda** = el mayor de sus pendientes + 5 por cada pendiente adicional (tope +20).
- Empates: el nacimiento más antiguo; después, el id.

**Paso 3. Razones.** Las dos o tres familias que más aportaron se vuelven texto de plantilla, **en los términos del principio** [Ángel]: «es lo único que le falta a la 312 para estar lista para cirugía», «a la 305 le faltan 2 cosas para estar lista», «destraba la valoración preoperatoria de la 301», «acerca el alta de la 307 y libera cama», «la de urgencias lleva 9 h sin cama», «se opera mañana», «una paciente grave», «el laboratorio cierra a las 9:00», «Dra. Pech los acaba de pedir». La antigüedad solo se menciona si es la razón principal. En una tanda de varios pacientes se resume: «deja listos a 2 pacientes y acerca a otros 2». Sin modelo de lenguaje. [Aceptada 12a]

**Cómo lo ajusta la jefatura** [Aceptada]. Nunca mueve números. En Configuración › Rutina del piso:
1. **Perfil**: «Equilibrado» (fábrica) · «Primero cirugías y camas» (familias cirugía, camas y urgencias ×1.3; horario ×0.8) · «Primero lo que cierra» (horario ×1.5; antigüedad ×0.7). En ningún perfil la antigüedad pesa más que la familia cirugía.
2. **Tipos urgentes** (casilla por tipo).
3. **Momentos y horas**, **lugar** y **agrupación** de cada tipo, **orden de camas**.
4. Minutos de liberación (45), de «sin tomar» (15) y de realerta (60).
Con «Probar con el piso de ahora» ve cómo quedaría el orden antes de guardar.
Los pesos base son constantes del código con sus pruebas; si la medición (§3.8) muestra que se saltan mucho ciertas sugerencias, se corrigen por cambio de código, no por configuración.

### 3.4 Estados de una tanda

```
sugerida ──«Lo tomo»──▶ mía, en curso ──«Hecho» en todos──▶ terminada
   │                        │  │
   │                        │  ├─«Saltar» (este paciente)──▶ sigue el siguiente; ese vuelve al fondo
   │                        │  ├─«No se pudo» + motivo────▶ ese pendiente se suelta y queda anotado
   │                        │  ├─«Soltar»─────────────────▶ vuelve a sugerirse a todos
   │                        │  └─45 min sin avance / bloqueo / entrega──▶ se suelta sola
   └─«Después»──▶ baja 50 puntos para mí durante 60 min (los demás la siguen viendo igual)
```

- **«Lo tomo»** toma toda la tanda. Si entre tanto alguien tomó parte, se queda con lo que quedaba y lo dice.
- **«Hecho»** por paciente: la operación de siempre. Si el tipo pide datos o tiene embudo, abre ese mismo paso.
- **«Después»** [Aceptada 7a]: libre, un toque, sin motivo.
- **«No se pudo»** [Aceptada 7a]: motivo de un toque (lista de §3.1).
- **Atorado** [Aceptada 7a]: tres aplazamientos (`despues` o `no_se_pudo`, de quien sea) desde su último avance, o un `no_se_pudo` sin nuevo intento en 2 h. Lo ve el jefe con el último motivo.
- **Liberación** [Criterio]: 45 min desde el último avance de la tanda; al bloquearse la sesión; al cerrar la entrega. A los 35 min, a quien la tiene: «¿Sigues con esto?» → «Sí» refresca.
- **Hacer lo de otro**: siempre se puede. Si marco «Hecho» algo que tiene otra persona, se cierra, su toma queda `otro_lo_hizo` y a ella le desaparece de su tanda con una nota.

### 3.5 Pantalla de teléfono

Ruta nueva en el bloque Piso: «¿Ahora qué hago?» [Criterio de nombre], con acceso desde «Hoy en el piso».

1. Encabezado: nombre, **conmutador de modo** («Recorrido | Escritorio»), «Piso: 23 pendientes · 9 tomados».
2. Franjas de **prioritarios del jefe** (todas, fijas).
3. Franja de aviso de urgente nuevo si lo hay [Aceptada 5a]: no interrumpe; es lo siguiente.
4. Tarjeta **«Ahora»**: título de la tanda, «4 pacientes · camas 301 a 305», el porqué, **«Lo tomo»**, y debajo «Después» · «Ver todo».
5. «Luego»: las dos siguientes para mi modo; y una línea «Del otro modo: 6 de escritorio · las lleva Dra. Pech».
6. Tras «Lo tomo»: un paciente a la vez, botón **«Hecho»**, debajo «No se pudo» · «Saltar», y «Sigue: 305 · Canul».
7. Línea del equipo, plegada: «Dra. Pech (escritorio): Pedir laboratorios 3 de 6 · Dr. Ku (recorrido): Curaciones 1 de 2». Toque para ver el detalle.
8. «Ver todo»: la lista completa por grupo, con quién tiene cada cosa. Desde ahí también se puede tomar (`origen = lista`).

### 3.6 Pantalla de computadora [Ángel]

Misma ruta; a partir de 1024 px de ancho cambia a **mesa de trabajo**. Pensada para quien está sentado pidiendo laboratorios y haciendo trámites mientras otro recorre el piso. Entra en modo `escritorio` (se puede cambiar).

```
┌────────────────────────────────────────────────────────────────────────────────────────────┐
│ ¿Ahora qué hago?   [ Recorrido | ESCRITORIO ]      Piso: 23 abiertos · 9 tomados   8:12    │
├────────────────────────────────────────────────────────────────────────────────────────────┤
│ ▌PRIORITARIO DEL JEFE · hace 54 min · 308 Ku Canché · Interconsulta a Hematología          │
│ ▌Asignado a Dr. Ku · Lo tiene Dr. Ku                              [Hecho] [No se pudo]     │
├───────────────────────────┬────────────────────────┬───────────────────────────────────────┤
│ LO MÍO, EN CURSO          │ LO QUE SIGUE           │ EL EQUIPO, EN VIVO                    │
│ Pedir laboratorios  2/6   │ 1 Traslados (2)        │ Dr. Ku · recorrido                    │
│ ☑ 301 García   prequir.   │   ventanilla 11:00     │  Tomar muestras  3 de 4               │
│ ☑ 302 Pech  GRAVE  BH     │   [Lo tomo]            │  ✓ 301  ✓ 302  ✓ 305  · URG           │
│ ☐ 305 Canul  mañana       │ 2 Valoraciones (3)     │  hace 2 min                           │
│ ☐ 307 May     TSH         │   [Lo tomo]            │ Dra. Cámara · recorrido               │
│ ☐ 310 Tun     prequir.    │ 3 Códigos CIE-10 (4)   │  Curaciones 307 y 310 · 1 de 2        │
│ ☐ URG Chan    prequir.    │   [Lo tomo]            │ ─────────────────────────────         │
│ [Marcar pedidos (2)]      │                        │ RELEVOS DE HOY                        │
│ Después · No se pudo      │ DE RECORRIDO (las ve   │ 8:05 Tú pediste 2 → Dr. Ku las tomó   │
│                           │ quien camina)          │ 7:50 Dr. Ku: «No se pudo» 304 ECG     │
│ Enter = hecho · ↑↓ mover  │ Tomar muestras (2) Ku  │      (paciente en estudio)            │
└───────────────────────────┴────────────────────────┴───────────────────────────────────────┘
```

- **Franja superior de prioritarios**, a todo lo ancho, fija.
- **Lo mío, en curso.** La tanda como tabla: cama, paciente, qué es, marcas (grave, se opera mañana). Casilla por renglón; **teclado** (↑↓ para moverse, Enter = hecho, N = no se pudo, D = después). «Marcar pedidos (n)» cierra en lote los renglones palomeados **solo en tipos que hoy ya se cierran con un toque**; los que piden datos (por ejemplo, qué batería se pidió) abren su paso renglón por renglón. Puedo tener una sola tanda en curso; tomar otra me pregunta si suelto la actual.
- **Lo que sigue.** Las cinco mejores tandas para mi modo, con su porqué y «Lo tomo». Debajo, atenuado, lo del otro modo y quién lo lleva.
- **El equipo, en vivo.** Cada persona activa: modo, qué tiene, avance (3 de 4), hace cuánto fue su último «Hecho». Y el **registro de relevos** del día.
- «Ver todo» abre la lista completa en un panel lateral sin salir de la mesa.
- Entre 768 y 1023 px (tableta): dos columnas (lo mío + lo que sigue) y el equipo plegado arriba.
- El jefe y los médicos de base pueden abrir la mesa **en lectura** (ven las tres columnas del equipo; sin «Lo tomo»). [Criterio, coherente con 8a]

### 3.7 Coordinación en equipo [Ángel]

**1. Lugar de cada tipo.** La clasificación de §2.1 (`escritorio`/`recorrido`/`ambos`), configurable por la jefatura. Un «Otro» es `ambos` hasta que alguien dice qué es.

**2. Modo de cada quien.** Al abrir en teléfono: `recorrido`. En computadora (≥ 1024 px y puntero fino): `escritorio`. Se recuerda el último que eligió en ese dispositivo. Un toque lo cambia (conmutador del encabezado) y la sugerencia se recalcula al momento. El modo se guarda con la presencia para que los demás lo vean.

**3. La sugerencia mira al equipo.** Quien está en `escritorio` recibe primero lo de escritorio; quien está en `recorrido`, lo de recorrido. Lo `ambos` se ofrece a los dos (el primero que lo toma se lo queda). Lo del otro modo **no se oculta**: aparece atenuado con quién lo lleva. Si en el otro modo no hay nadie activo, se me sugiere también.

**4. Ver al otro en vivo.** Cada quien ve qué tomó y qué terminó el otro (línea del equipo en teléfono; columna en computadora). Mecanismo: **sondeo corto con versión** (§4.4).

**5. Pasos encadenados (relevos).** Se apoya en el encadenado que **ya existe**: cerrar «Pedir laboratorios», «Actualizar laboratorios», «Tomar TSH» o «Hb posquirúrgica» hace nacer «¿Ya se tomaron?» (`origen = cadena`, `anterior_id`).
- Quien está en la computadora palomea «pedidos» de 4 pacientes → nacen 4 «Tomar muestra» → al de recorrido le aparece, en el siguiente sondeo, la tanda **«Tomar muestras (4) · Dra. Pech las acaba de pedir»** con +25 por relevo, y un aviso suave no intrusivo arriba («Dra. Pech te pasó 4 tomas»).
- En la pendientera, `labs_tomados` se rotula **«Tomar muestra»** (en la ficha conserva su texto actual). «Entregar la solicitud» no es hoy un paso aparte: mientras no existan las hojas imprimibles, va dentro de «Tomar muestra» como recordatorio en el texto de la tanda («y entregar solicitudes antes de las 9:00»). Cuando existan las hojas (etapa 3) será un paso propio con su hora límite. [Diseño; pregunta 1 de §12]
- En sentido inverso: el de recorrido marca «No se pudo: sin acceso venoso» → al de escritorio le aparece en relevos; el de recorrido toma el ECG → queda disponible «capturar resultado» si el tipo lo pide.
- El registro de relevos muestra el ciclo completo: «Tú pediste → Dr. Ku tomó 3 de 4».
- No hay equipos declarados ni parejas: la coordinación sale de los modos, las tomas y los relevos. [Criterio; pregunta 2 de §12]

**6. Prioritario en ambas.** La misma franja fija en teléfono y computadora, con el mismo aviso y la misma realerta (§2.4).

**7. Computadora compartida.** Las tomas son de la **persona**, no del aparato. Cada residente entra con su acceso; el bloqueo por inactividad (15 min) suelta sus tomas no prioritarias. La pantalla muestra siempre el nombre de quien está trabajando, en grande. [Criterio; pregunta 3 de §12]

### 3.8 Qué ve el jefe y la entrega

- **Tablero, los números del principio** [Ángel]: tarjeta **«Listos para cirugía»**: quirúrgicos **listos / no listos** («14 listos · 9 no listos») y **qué les falta**, por faltante («Laboratorios 5 · Valoración preoperatoria 4 · Electrocardiograma 2 · Laboratorios vencidos 1») y, al tocar, por paciente con lo que le falta a cada uno y cuántos están a un solo paso. Junto: **en urgencias sin cama** (cuántos y el que más lleva, ya existe) y **egresos a un paso** (listos para alta o prealta con algo pendiente). Los pacientes de estancia muy larga se muestran aparte («Larga estancia: 2») y no entran en las medianas. [Criterio: umbral de «muy larga», 30 días, ajustable]. Misma cuenta de «listo» que el puntaje (§3.3). Lectura `app.listos_para_cirugia()`; se puede construir ya en la etapa 1 porque no depende de la pendientera.
- **Tablero** [Aceptada 8a]: tarjeta «Pendientera hoy»: cerrados contra abiertos por grupo; **atorados** con su último motivo; sin tomar con su momento por cerrar; quién tiene qué, con nombres; relevos. Más «Mis prioritarios» (§2.5).
- **Entrega de guardia**: primero los prioritarios sin resolver; después un renglón «Hoy: 31 cerrados, 6 quedan; 2 atorados (motivo)»; lo que queda pasa a la guardia que recibe con su antigüedad y la marca «viene de la guardia anterior». Las tomas se sueltan al cerrar.

### 3.9 Medición [Aceptada]

Línea base desde la etapa 1 (ya se guardan nacimiento y cierre). Vista del jefe «¿Sirve?», por semana, con el antes y el después:
0. Prioritarios: minutos de marcado a tomado y a hecho; cuántos llegaron a la realerta.
1. Horas de nacimiento a cierre por tipo (mediana).
2. Pendientes que pasan del umbral (72 h).
3. Abiertos a la hora de corte; heredados dos guardias seguidas.
4. Preparaciones de «se opera mañana» completas antes de medianoche.
5. Sugerencias seguidas contra aplazadas; motivos de «No se pudo»; minutos de «Lo tomo» al último «Hecho» por tipo (dato que necesitaría la etapa 4).
6. Relevos: minutos entre «pedido» y «tomado».
Se enciende por servicio (`banderas.pendientera.activa`).

### 3.10 Criterios de aceptación de la etapa 2

- De abrir «¿Ahora qué hago?» a estar en el primer paciente: dos toques.
- Con el mismo piso, dos residentes en `recorrido` reciben tarjetas «Ahora» distintas en cuanto uno toca «Lo tomo».
- Uno en computadora y otro en teléfono: al primero se le sugiere «Pedir laboratorios» y al segundo «Electrocardiogramas»; al cambiar el modo de cualquiera, su tarjeta cambia en el momento.
- El de computadora marca 4 «pedidos»: en 10 s o menos el de teléfono ve «Tomar muestras (4) · … las acaba de pedir», y el de computadora ve cómo se van tomando.
- Solo una persona activa: recibe de los dos lugares.
- Un paciente fuera de la unidad no aparece en tandas de recorrido; está en «No se puede ahora» y vuelve solo al regresar.
- «Después» no cambia lo que ven los demás ni la antigüedad; tres aplazamientos lo ponen en «Atorados» del jefe.
- Una tanda sin avance 45 min vuelve a sugerirse; a los 35 pregunta «¿Sigues con esto?».
- Todo pendiente abierto del servicio está en «Ver todo», lo tenga quien lo tenga.
- Un prioritario nuevo cambia la pantalla de todos en el siguiente sondeo y no admite «Después».
- Con el sondeo caído (sin red), la pantalla lo dice («Sin conexión · datos de hace 2 min») y «Hecho» no se pierde: se reintenta con su clave de idempotencia.
- La mesa de computadora se opera completa con teclado; foco visible.
- El orden es idéntico entre dos cargas con el mismo estado (determinista) y la prueba de vitest de cada factor pasa.

### 3.11 Pruebas esperadas de la etapa 2

- **Vitest** (`src/lib/dominio/pendientera/*.test.ts`), con un piso de fixtura: una prueba por factor; **las tres consecuencias del principio** (lo único que falta gana a la antigüedad; urgencias sin cama gana a cama; la larga estancia no domina); «listo» coincide con la tarjeta «Programación» en toda la fixtura; por perfil; tandas (tope 6, orden de camas, camas ajenas aparte, por paciente); penalización por lugar con y sin compañero activo; relevo; exclusiones (fuera de la unidad, tomado); desempate estable; razones; **propiedad**: ningún pendiente abierto falta en la unión de «sugerido + del otro modo + tomado + no se puede ahora».
- **SQL `300_pendientera.sql`** (dos unidades): `pendientera_estado` solo trae lo del servicio; `pendientera_version` cambia con cada hecho relevante y no cambia sin él; latido; aplazamientos (rechazo sobre prioritario); atorado; liberación por reloj falso (44, 45, 46 min); `liberar_tomas_todos` recorre dos servicios y no cruza; la vecina no ve presencias, tomas ni sugerencias.
- **Concurrencia**: dos «Lo tomo» sobre tandas que se traslapan.
- **E2E `pendientera-equipo.spec.ts`**: dos contextos (teléfono 390 px en recorrido; computadora 1280 px en escritorio): pedir → relevo → tomar → ambos ven el avance; cambio de modo; «No se pudo»; liberación con reloj falso; prioritario que entra a media tanda. **`pendientera-accesible.spec.ts`**: teclado en la mesa. Capturas claro y oscuro.
- **Rendimiento**: `pendientera_estado` con la siembra de demostración (39 pacientes) en menos de 150 ms; `pendientera_version` en menos de 10 ms.

---

## 4. Cuestiones técnicas transversales

### 4.1 Dónde vive el código
- Dominio puro: `src/lib/dominio/pendientera/`. Lecturas: `src/lib/datos/pendientera/`. Pantallas: `src/app/(personal)/hoy/ahora/` (teléfono y mesa, mismo componente de servidor, presentación por ancho). Componentes compartidos (franja de prioritario, aviso) en `src/app/(personal)/_piso/`.
- Nada nuevo en `privilegiado/`: todo corre con la sesión del usuario y funciones `security definer`.

### 4.2 Idioma
Tablas, columnas, funciones y commits en español, como arriba.

### 4.3 Zona horaria
Solo importa en dos sitios: las horas de los momentos (`time` local → instante con `app.zona_horaria_sesion()`; en tareas programadas, con la zona de **cada** servicio que se recorre) y el formateo de horas en pantalla (`fechas.ts`). Rondas, liberaciones y antigüedades son diferencias de instantes.

### 4.4 «En vivo» sin caché: sondeo corto con versión [Diseño]

**Elegido: sondeo.** Un componente de cliente llama cada **8 s** a un Route Handler (`GET /api/pendientera/version`, `cache: 'no-store'`, sesión del usuario) que ejecuta `app.pendientera_version()` y `app.fn_presencia_latido`. Si la versión cambió, `router.refresh()` vuelve a leer `pendientera_estado` en el servidor. Reglas:
- Solo con la pestaña visible y la sesión desbloqueada (`visibilitychange`); en segundo plano, nada.
- Tras 2 min sin cambios baja a 20 s; cualquier cambio o acción propia lo regresa a 8 s.
- Tras una acción propia, refresco inmediato sin esperar el sondeo.
- Peor retraso para ver al compañero: unos 8 s (20 s en reposo). Las carreras («los dos tocamos Lo tomo») las resuelve el índice único, no el sondeo.
- En la etapa 1 el mismo mecanismo, a 30 s, solo para avisos de prioritarios en las pantallas de Piso.

**Costo.** Con 8 personas activas: unas 60 lecturas ligeras por minuto en el peor caso (unas 25 en reposo), cada una sobre índices y de menos de 10 ms en la base. Son unas 30 000 invocaciones de función al día por servicio en un día muy activo; cabe en los planes actuales, pero se revisa al sumar unidades (cada unidad multiplica). No consume despliegues. Ningún dato se guarda en caché: cada lectura es fresca.

**Alternativa: tiempo real de Supabase.** Suscripción por WebSocket a cambios de `pendiente_tomas` y compañía (o un canal «hubo cambios» que solo dispara el refresco). Ventaja: llega en menos de un segundo. Costos: hay que publicar las tablas para réplica y dejar que cada suscriptor pase por RLS en cada cambio; cuenta contra los topes de conexiones simultáneas y mensajes del plan de Supabase (verificar el plan vigente antes de decidir); añade un cliente con sesión en el navegador y otro modo de falla (redes de hospital que cortan WebSockets), así que el sondeo tendría que quedarse de respaldo de todos modos. **Recomendación:** construir con sondeo; si en uso real los 8 s estorban, agregar un canal de solo aviso («cambió algo») que acelere el refresco, sin mandar datos por él.

### 4.5 Siembra de demostración
Ampliar `supabase/demo/` (ficticio, sin depender de la hora): momentos de fábrica, dos prioritarios (uno dirigido, uno con más de una hora), tres tomas de dos residentes en modos distintos, un relevo reciente, un atorado.

---

## 5. Tamaño estimado

| Etapa | Tamaño | Desglose |
|---|---|---|
| **1** | **Chica a mediana** (creció con el aviso a todos y la realerta) | 5 tablas, unas 14 funciones, 2 lecturas ampliadas, 1 disparador; franja y aviso compartidos en 5 superficies; 1 pantalla de configuración; 3 baterías SQL, 1 E2E. Un escritor de base de datos y uno de pantallas, o uno solo en dos entregas. |
| **2** | **Mediana a grande** (la mesa de computadora y la coordinación la subieron un escalón sobre la «mediana» de la propuesta) | 4 tablas, unas 9 funciones, 1 tarea programada; dominio puro (puntaje, tandas, razones) con su batería; pantalla de teléfono; mesa de computadora con teclado; sondeo; tablero y entrega; medición. Tres piezas paralelas: (a) base de datos y lecturas, (b) dominio puro, (c) pantallas; después un integrador. |

Orden recomendado dentro de la etapa 2: dominio puro con fixtura (se puede revisar con Ángel como lista ordenada antes de que exista la pantalla) → lecturas → teléfono → mesa → tablero, entrega y medición.

---

## 6. Etapa 3 — esbozo (no se construye aún)

- **Rutinas diarias** [Aceptada 2a]: el jefe define una vez («Revisar paciente», «Nota de evolución», «Curación diaria» para quien la lleve) con a quién aplica (todos, posoperados, en evolución…). Cada mañana la app genera las del día, **servicio por servicio**, como elementos de ruta que **no son pendientes** (no heredan, no cuentan antigüedad, caducan con el día). Se palomean igual. Tabla propia.
- **Entregar solicitudes**: al existir las hojas imprimibles (en espera de plantillas), «pedir» registra qué se imprimió y nace el paso «Entregar solicitud» con hora límite de su momento; el relevo pasa a ser de tres pasos (pedir → entregar → tomar).
- **Horas de cirugía**: con Quirófano, «se opera mañana» pasa a «se opera a las 7:30» y quien está en quirófano deja de contarse como activo. Se decide en la planeación de Quirófano; aquí no se adelanta nada.
- **Telegram**: aviso y realerta del prioritario sin datos clínicos.

## 7. Etapa 4 — esbozo (solo si los datos lo piden)

Con las duraciones medidas en la etapa 2: aviso de capacidad («con tres residentes hoy no se alcanza a todo antes de las 9»), reparto sugerido (propuesta que cada quien acepta, sin asignación forzosa) y, si el equipo lo pide, una vista del día con horas estimadas. Condición para arrancar: ocho semanas de datos y que la medición muestre un problema que el reparto resolvería.

---

## 8. Contexto y evidencia

- **Principio del servicio** [Ángel, 2-dic]: `docs/especificacion/origen/principio-del-servicio-quirurgico.md` (rama `foundation`). Ordena los pesos de §3.3 y los números del tablero de §3.8.
- **Idea rectora** [Ángel, 2-dic]: «el cuello de botella es la mente del médico que lucha con hambre y cansancio; no vamos a resolver eso, pero sí darle una herramienta sistematizada para que cumpla sus objetivos». La pendientera debe exigir **la menor carga mental posible**. Reglas de diseño que salen de ahí y que el escritor respeta:
  1. **Una cosa a la vez.** En teléfono, una sola tarjeta «Ahora» y, ya tomada, un paciente por pantalla. Nada de listas largas como vista de entrada.
  2. **El porqué en una línea**, con palabras del servicio (§3.3, paso 3). Sin puntajes ni números de prioridad a la vista.
  3. **Pocas alertas.** Solo interrumpen el aviso de prioritario y su realerta de cada hora. Lo demás urgente es una franja que no tapa nada; los relevos son una línea suave. Varias alertas a la vez se juntan en una sola hoja. Ningún sonido.
  4. **Decisiones de un toque** con opciones cerradas (motivos de «No se pudo»); nada que teclear salvo «otro».
  5. **La app recuerda por él**: lo aplazado vuelve solo, lo tomado y olvidado se suelta solo, lo no hecho pasa a la entrega solo.
- **Investigación de contexto** (en curso, otro agente): `docs/referencias/servicios-quirurgicos-mexico.md`, rama `i1-servicios-quirurgicos-mexico` (objetivos y metas de los servicios quirúrgicos en México, adulto mayor con fractura, omisiones y cuasi fallas, fatiga del residente, herramientas con evidencia). **No cambia funcionalidades.** Cuando esté lista, **el puntaje (§3.3) y los textos de avisos y razones se revisan contra sus principios de diseño** antes de construir la etapa 2; si algo choca, se anota aquí y se pregunta a Ángel.
- Literatura usada en el análisis (priorización de tareas en guardia, listas de pase computarizadas, costo de las interrupciones): `docs/propuestas/pendientera-inteligente.md`, §2.2 y Fuentes.

---

## 12. Preguntas nuevas para Ángel (salieron al diseñar; se sigue con la opción a)

1. **«Entregar la solicitud» y «tomar la muestra», ¿son un paso o dos?**
   a) Uno por ahora («Tomar muestra», con el recordatorio de entregar); será paso propio cuando existan las hojas imprimibles. b) Dos desde ya: un pendiente nuevo «Entregar solicitud». c) Uno siempre.
2. **Residentes que trabajan en equipo: ¿se declaran como pareja?**
   a) No: la coordinación sale sola de quién está en computadora, quién camina y lo que cada uno toma. b) Sí: «Trabajo con Dr. Ku» y la app les reparte entre los dos. c) Lo decide la guardia cada día.
3. **La computadora del piso se comparte. ¿Cómo se sabe quién está trabajando?**
   a) Cada quien entra con su acceso; el nombre se ve en grande y al bloquearse suelta lo suyo. b) Una sesión «de la guardia» y cada «Hecho» pregunta quién fue. c) Solo se usa en computadoras personales.
4. **¿Basta con ver lo que hizo el compañero con unos 10 segundos de retraso?**
   a) Sí. b) No, debe ser al instante (se agrega tiempo real, con su costo). c) Me basta con un botón «Actualizar».
5. **¿Un residente puede pasarle una tarea a otro con nombre («para Dr. Ku»)?**
   a) No por ahora: solo usted dirige; entre ellos, tomar y soltar. b) Sí, cualquiera puede. c) Solo el residente de mayor grado de la guardia.
6. **La realerta del prioritario («sigue sin resolver»), ¿se repite?**
   a) Sí, cada hora mientras siga abierto, de día y de noche. b) Una sola vez, a la hora. c) Cada hora de día; de noche solo a la guardia.

*(Son seis porque la sexta salió de su segundo añadido. Las cinco primeras son del diseño de computadora.)*
