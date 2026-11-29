# f1-censo-ronda2: censo, segunda ronda (servidor, sin pantallas)

Rama `f1-censo-ronda2`, que sale de `foundation` (96fb0b3). Fuentes:

- `docs/decisiones/2026-11-29-ronda-nocturna.md`, que es la que manda, más sus agregados: el modo A por omisión, la reasignación solo del jefe y el retiro de los impedimentos;
- "Requiere decisión" de `f1-censo-pantallas.md` y de `f1-ingreso-pantallas.md`.

Hay cuatro migraciones nuevas, **0072–0075**, y todas corren limpias encima de 0001–0071 con datos (ver la simulación al final). Solo datos ficticios.

## Firmas nuevas o cambiadas (para las pantallas)

### Base (`app.*`)

Todas las de escritura son security definer, con `search_path` fijo y `exigir_captura`.

**Ingreso y tratante**

| Función | Quién | Qué hace |
|---|---|---|
| `fn_ingresar_paciente(...)` | captura | Misma firma que 0046. Ahora guarda `ingresado_por` y `ingresado_sesion`, y asigna el tratante según `tratante_modo` (abajo). Devuelve además `tratante_temporal`. Un ingreso anulado o retirado por error ya no cuenta como estancia previa para el reingreso. |
| `fn_configurar_tratante_modo(p_modo text) → text` | jefe | `quien_ingresa`, `rol_al_ingresar` o `rol_al_asignar_cama`. Lo guarda en `banderas.censo.tratante_modo`, que es versionado y auditado. |
| `fn_reasignar_medico_tratante(p_estancia, p_medico)` (0016) | **solo el jefe** | Se comprueba en la función: el personal recibe 42501, un jefe de otro servicio no puede, y el jefe propio la hace con auditoría (076). **No mueve el rol** y quita la marca de temporal. |
| `carga_por_medico() → jsonb` | jefe | Devuelve `{modo, sin_tratante, temporales_sin_base, medicos: [{id, nombre, orden_rol, ausente, pacientes, graves, en_evolucion, temporales}]}`. |

**Anular, retirar y restituir**

| Función | Quién | Qué hace |
|---|---|---|
| `fn_anular_ingreso(p_estancia, p_motivo?) → {anulada, repetida, rol_devuelto, pendientes_cancelados}` | quien ingresó o el jefe, dentro de `anular_ingreso_min` (15) | El paciente sale del censo como `registro_invalido` y la cama queda libre. Además: <ul><li>cancela los pendientes abiertos;</li><li>devuelve el turno del rol si nadie lo usó después;</li><li>suelta la cirugía de urgencia ligada;</li><li>queda auditado y no cuenta en ninguna estadística.</li></ul> |
| `fn_retirar_por_error(p_estancia, p_motivo) → estancias` | jefe, en cualquier momento, con motivo | Saca al paciente del censo sin egreso y fuera de toda estadística. Es reversible. |
| `fn_restituir_estancia(p_estancia, p_motivo?) → estancias` | jefe | Devuelve al censo una estancia anulada o retirada. Si su cama ya está ocupada, vuelve "en espera de cama". |
| `fn_deshacer_egreso` (0014) | — | Ya no toca registros inválidos; para eso está restituir. |

**Pendientes**

| Función | Quién | Qué hace |
|---|---|---|
| `fn_crear_pendiente` (misma firma) | captura | Pendiente de texto libre = tipo `otro` con descripción. Marca `del_jefe` si lo crea el jefe, que puede hacerlo en cualquier paciente de su servicio. Todo pendiente manual nace "nuevo". |
| `fn_marcar_pendientes_vistos(p_estancia) → integer` | captura | Se llama al abrir la ficha. Apaga "nuevo" en los pendientes que creó **otra** persona. Resolverlo también lo apaga, porque deja de estar abierto. |

**Catálogo de camas**

| Función | Quién | Qué hace |
|---|---|---|
| `fn_alta_cama(p_identificador, p_orden?)` · `fn_alta_camas(text[])` · `fn_editar_cama(p_cama, p_identificador, p_orden?)` · `fn_activar_cama(p_cama, p_activa)` | jefe | Tabla `public.camas`: identificador tecleado libre, activa o inactiva, sin delete, con versión y auditoría. El alta es idempotente y reactiva una cama desactivada. No se renombra una cama ocupada. |
| `camas_libres(servicio) → jsonb` · `cama_censable(servicio, cama) → bool` · `camas_censables_servicio(servicio)` | lectura | Con catálogo, del catálogo. Sin catálogo, del parámetro `camas_censables` y de las camas usadas en 120 días. Una cama escrita a mano se sigue aceptando. |

**Ocupación, avisos, sugerencias y obsoletas**

| Función | Quién | Qué hace |
|---|---|---|
| `ocupacion_servicio(servicio)` | lectura | Columnas de antes, más `en_espera_cama`, `camas_fuente` (`catalogo` o `parametro`) y `sobreocupacion` (puntos sobre 100). El que espera cama ocupa cama. |
| `avisos_programacion(estancia) → jsonb` | lectura | Hb < 10 y, por valoración, uno de estos textos:<ul><li>"VPO: \<recomendación\>" (apto con comentario);</li><li>"VPO apto con recomendación: …" (`condicionada`);</li><li>"VPO no apto: \<motivo\>".</li></ul> |
| `motivos_grave() → text[]` | lectura | Sugerencias del motivo de grave: Posinfartado, Traumatismo craneoencefálico, Derrame pleural. El motivo sigue siendo texto libre. |
| `fn_marcar_impedimentos` | — | **Obsoleta**: responde 22023 "Ya no se usa". |
| `fn_completar_ingreso` | — | Ignora `p_impedimentos`. |

### Lecturas

- **`censo_del_dia()`**:
  - los contadores (ingresos, egresos) y `egresos_del_dia` excluyen registros inválidos;
  - lleva `camas_libres` y la `ocupacion` nueva;
  - cada fila (`censo_fila`) agrega:
    - `medico_tratante.temporal`;
    - `ingreso: {por, anulable_hasta}`;
    - `cama_censable`;
    - `avisos_programacion`;
    - por pendiente, `creado_por`, `del_jefe` y `nuevo`.
  - `impedimentos` queda siempre `[]`.
- **`hoy_en_el_piso()`**:
  - "Sin actualizar hoy" incluye a quien está **en evolución desde antes de la guardia** y no tiene la actualización del día. Para mantener la forma, su `pendiente_id` es el id de la estancia, el tipo es `otro` y el texto es "En evolución: \<motivo\>".
  - por grupo agrega `nuevos` y `del_jefe`; los pendientes libres van en "otros";
  - lleva `pendientes_resumen {abiertos, nuevos, del_jefe, sin_actualizar_hoy}`;
  - los ingresos de la guardia excluyen registros inválidos.
- **`entrega_de_guardia()`**: ya traía el comentario de VPO/VPA en `valoraciones.*.nota`. Ahora también los avisos.
- **`datos_para_ingreso()`**: camas libres del catálogo, `camas_catalogo`, `tratante_modo`, y sin registros inválidos en los frecuentes.
- **`paciente_por_nss()`**: un registro inválido no cuenta como "previo".

### TypeScript

- **`src/lib/datos/censo/operaciones.ts`**: `anularIngreso`, `retirarPorError`, `restituirEstancia`, `marcarPendientesVistos`, `crearPendienteLibre`, `configurarTratanteModo`, `leerCargaPorMedico`. `marcarImpedimentos` queda como `@deprecated`.
- **`src/lib/datos/censo/camas.ts`** (nuevo): `leerCamas`, `leerCamasLibres`, `altaCama`, `altaCamas`, `editarCama`, `activarCama`. Las de escritura son para la sesión del jefe (`exigirJefe()`).
- **`src/lib/dominio/censo`**:
  - `tratanteAlIngresar`, `faltaActualizacionHoy` (espejo de "sin actualizar hoy"), `anulableAun`;
  - `avisosProgramacion` y el semáforo con el motivo del "no apto" (mismos textos que SQL);
  - la ocupación con `sobreocupacion`;
  - `MOTIVOS_GRAVE` y `ETIQUETA_TRATANTE_MODO`;
  - `ETIQUETA_RESULTADO_VALORACION.condicionada = "Apto con recomendación"`. El enum no se renombra.
- **`armarCenso`** agrega `tratanteTemporal` y `anulableHasta`, y usa los avisos del servidor.
- **`src/tipos/bd.ts`** regenerado con el mismo procedimiento; sobre 0001–0071 reproduce exacto el de `foundation`.

## Modos del médico tratante (`banderas.censo.tratante_modo`)

Aplican a urgencias y a "de otro servicio". La consulta externa, el reingreso y el posquirúrgico no cambian.

| Modo | Qué pasa |
|---|---|
| **`quien_ingresa`** (por omisión, decisión del dueño) | El médico de base que ingresa se queda al paciente y el rol no avanza. Si ingresa un residente (o el jefe, que no es tratante), va por rol al ingresar. |
| `rol_al_ingresar` | El de 0016: el siguiente del rol al ingresar. |
| `rol_al_asignar_cama` | Sin cama, el tratante es **temporal** (quien hizo el ingreso) y el rol avanza al asignarle cama (`fn_cambiar_cama` o update de cama). Con cama desde el ingreso, o si es de otro servicio, el rol avanza al ingresar. |

Las pruebas que asumían rol al ingresar (`016`) fijan su modo; `030` de jefatura pasa sin cambios porque sus ingresos los hace el jefe o un residente.

## Pruebas

- **`supabase/tests/076_censo_ronda2.sql`**: cada punto, más los perfiles (propio, otro servicio, sin sesión y anónimo). Incluye la reasignación: el personal se rechaza, el jefe ajeno se rechaza sin cambiar nada, y la del jefe propio queda auditada.
- **`concurrencia_censo.sh`**, escenario d): ocho pacientes en espera reciben cama a la vez en modo B. El rol se reparte 4 y 4, nadie queda temporal y la cadena queda íntegra.
- **Ajustes:**
  - `016`: fija el modo `rol_al_ingresar`;
  - `040` y `044`: sin impedimentos, y con conteos de cirugías de la bitácora previa que ya no dependen de la hora;
  - `020`: semilla nueva;
  - `999`: lista blanca al día.
- **Vitest**: espejos de avisos, semáforo, modos del tratante, "sin actualizar hoy", ocupación y envoltorios.

## Semilla

Sigue idempotente. Cambios:

- catálogo de 24 camas (301-A a 312-B); la 313-A queda como cama escrita a mano, no censable;
- comentarios en VPO/VPA;
- una tarea libre del jefe ("Solicitar interconsulta a Hematología", nueva para el equipo);
- el paciente 26, retirado por error, que no cuenta en nada;
- el politraumatizado pasa a "grave · Traumatismo craneoencefálico", sin impedimentos.

## Verificación

- `npm run lint` (0 errores), `npm run tipos`, `npm run pruebas` (35 archivos, 404 pruebas) y `BASE_REF=foundation npm run verificar`: ok.
- `BD_LOCAL=f1_censo npm run bd:todo` dos veces: 29/29 cada vez.
- Semilla dos veces (idempotente, auditoría íntegra) y `probar` sobre la base sembrada: 29/29.

**Simulación de staging.**

1. Base con 0001–0071 y la semilla **de `foundation`**.
2. 0072–0075, cada una en su propia transacción (`psql -1`, como `db push`): todas ok.
3. La semilla nueva dos veces: ok.
4. Cadenas de auditoría rotas: 0.
5. `probar` sobre esa base: 29/29.

Los pendientes que ya existían quedan como vistos, y `impedimentos` sigue en la tabla sin leerse.

## Supuestos (conservadores) y "Requiere decisión"

1. **Registro inválido = egreso técnico.** La estancia anulada o retirada queda con `egreso_en` y `egreso_tipo = 'registro_invalido'` (valor nuevo del enum), más `invalidada_*`. Así sale sola de todo lo que lee "activos", y cada conteo de ingresos y egresos la filtra. Los indicadores futuros (equipo D) deben filtrar `invalidada_en is null`.
2. **Anular solo dentro del plazo, también para el jefe.** Pasado el plazo, el jefe usa retirar por error.
3. **El turno del rol solo se devuelve si nadie lo usó después.** Si otro ingreso ya avanzó el puntero, no se reacomoda nada.
4. **Anular suelta la cirugía ligada** (posquirúrgico, salvo origen "piso"). **Retirar no la suelta**, porque es reversible.
5. **Retiro por error solo de estancias activas.** Un egreso ya hecho que fue un error no se cubre en esta ronda.
6. **Restituir no reabre los pendientes que cerró la anulación** ni vuelve a consumir el rol.
7. **"Nuevo"**: todo pendiente manual nace nuevo hasta que alguien distinto de quien lo creó abre la ficha. Es un estado compartido: uno que lo vea lo apaga para todos. Los pendientes que ya existían nacen vistos.
8. **"Sin actualizar hoy" para los en evolución** exige estar en evolución desde antes de que empezara la guardia; quien entró hoy en evolución no la necesita todavía.
9. **Modo B con "de otro servicio"**: el rol avanza al ingresar, porque su cama es ajena y no hay "subir a piso".
10. **Renombrar una cama ocupada se rechaza; desactivarla se permite**: el paciente la conserva escrita y deja de contar como censable.
11. **Impedimentos**: la columna `estancias.impedimentos` queda en la base, marcada como obsoleta, porque staging ya la tiene. Nadie la escribe ni la lee, y la lectura la devuelve vacía. Se puede eliminar en una migración posterior cuando las pantallas dejen de mandarla.
12. **Aviso al jefe cuando se egresa por alta** (`docs/decisiones/2026-11-30-acceso.md`): no está en este lote. El egreso (`fn_egresar_censo`) es el punto donde colgarlo.

## Sin probar contra Supabase real

- Las RPC desde Next: los envoltorios se probaron con un cliente falso.
- `ALTER TYPE … ADD VALUE` (0072) ya probó en staging con el mismo patrón que 0044.
- `tipos:bd:verificar` contra el stack lo hará CI.
