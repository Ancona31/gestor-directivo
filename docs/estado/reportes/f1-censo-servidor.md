# f1-censo-servidor: capa de servidor del censo (sin pantallas)

Rama `f1-censo-servidor` (desde `foundation` 9d00ea4). Fuente: `docs/especificacion/censo.md` y `docs/decisiones/2026-11-28-censo.md`. Solo datos ficticios.

## Qué se entregó

| Capa | Archivos |
|---|---|
| Base (0040–0043) | `supabase/migrations/0040_censo_tablas.sql` (tablas, RLS, auditoría, configuración), `0041_censo_reglas.sql` (semáforo, estado deducido, pendientes de regla, cama única), `0042_censo_operaciones.sql` (operaciones), `0043_censo_lectura.sql` (`app.censo_del_dia`) |
| Pruebas SQL | `supabase/tests/040_censo.sql` (operaciones y políticas), `supabase/tests/concurrencia_censo.sh`; `999_guardas_globales.sql` con la lista blanca nueva |
| Reglas puras | `src/lib/dominio/censo/` (`semaforo`, `reglas`, `contadores`, `siguiente-paso`, `config`, `etiquetas`, `fila`, `tipos`) + pruebas Vitest |
| Envoltorios | `src/lib/datos/censo/` (`operaciones`, `lectura`, `errores`) + pruebas |
| Tipos | `src/tipos/bd.ts` regenerado |

### Tablas nuevas (todas con RLS activo y forzado, auditadas en la cadena del servicio, sin DELETE, sin INSERT/UPDATE directo desde la app)

- `laboratorios`: Hb, TP, plaquetas, glucosa y TSH con fecha y contexto (pre/posquirúrgico/control). No hay INR ni TTPa. Se anulan, no se editan.
- `valoraciones`: VPO y VPA por separado, con fecha, resultado (apto, no apto, condicionada) y riesgo opcional.
- `pendientes`: de regla, manuales y encadenados. Hay un solo pendiente abierto por tipo, o por texto si es "otro"; el doble toque devuelve el mismo. Las reglas son idempotentes y lo resuelto no vuelve a abrirse.
- `pendiente_actualizaciones`: la "actualización diaria" del paciente a cargo de otro servicio. Es inmutable.
- `salidas_operado`: alta, prealta o en evolución por cirugía. Es inmutable y vale la más reciente.
- `estancias.impedimentos`: `tce_sin_resolver`, `derrame_pleural`.

Lectura: jefe y personal leen todo. Quirófano lee laboratorios, valoraciones y salidas, pero no pendientes. Otro servicio y anónimo no ven nada.

### Operaciones (`app.*`, security definer, `search_path` fijo, todas exigen sesión de captura del mismo servicio)

| Función SQL | Envoltorio TS | Qué hace |
|---|---|---|
| `fn_ingresar_paciente(...)` (0016, sin cambios) + `fn_completar_ingreso(p_estancia, p_hb, p_tp_seg, p_plaquetas, p_glucosa, p_tsh, p_labs_tomados_en, p_protocolo text[], p_impedimentos text[]) → jsonb` | `ingresarPaciente(cliente, DatosIngreso)` | Ingreso por cualquiera de las 4 vías. Obligatorios: nombre, diagnóstico, NSS de 10 dígitos (o 11 con verificador) y agregado. La cama es opcional (sin cama queda "en espera"). El médico se asigna por rol. Un disparador crea los pendientes automáticos. Después se captura lo que el paciente ya traía, de forma idempotente. |
| `fn_asignar_tratante_rol(p_estancia) → estancias` | `asignarTratantePorRol` | Toma el siguiente médico del rol para quien quedó sin médico. Es idempotente. |
| `fn_reasignar_medico_tratante` (0016) | `reasignarTratante` | Solo el jefe; no mueve el rol. |
| `fn_cambiar_estado(p_estancia, p_estado, p_motivo, p_version) → estancias` | `cambiarEstado`, `marcarAltaDemorada` | Permite cualquier regreso, que queda en el historial y la auditoría. "Recién ingresado" y "listo para programar" los decide el semáforo. "Programado" solo procede si hay una cirugía programada. "Alta demorada" exige la causa. Usa concurrencia optimista (40001). |
| `fn_marcar_grave(p_estancia, p_grave, p_motivo)` | `marcarGrave` | Exige motivo. Un paciente grave nunca queda en verde. |
| `fn_marcar_impedimentos(p_estancia, text[])` | `marcarImpedimentos` | TCE sin resolver o derrame pleural ponen el semáforo en rojo. |
| `fn_capturar_laboratorios(p_estancia, p_hb, p_tp_seg, p_plaquetas, p_glucosa, p_tsh, p_tomado_en, p_contexto, p_cirugia, p_clave_idempotencia) → jsonb` | `capturarLaboratorios` | Actualiza `hb_ultima` y cierra los pendientes de laboratorio. El contexto posquirúrgico se deduce. Con Hb posquirúrgica < 10 manda **una sola** notificación por estancia y cirugía; con < 8 manda "valorar transfusión" (urgente). Las notificaciones van al médico tratante. |
| `fn_anular_laboratorio(p_laboratorio, p_motivo)` | `anularLaboratorio` | Recalcula `hb_ultima` y el estado. |
| `fn_capturar_valoracion(p_estancia, p_tipo, p_resultado, p_fecha, p_riesgo, p_nota, p_clave)` / `fn_anular_valoracion` | `capturarValoracion` / `anularValoracion` | Cierra el pendiente VPO o VPA. Si se anula la única vigente, el pendiente se reabre. |
| `fn_crear_pendiente(p_estancia, p_tipo, p_descripcion, p_datos)` | `crearPendiente` | Pendientes rápidos; idempotente. |
| `fn_resolver_pendiente(p_pendiente, p_nota) → {pendiente, siguiente}` | `resolverPendiente` | Encadena: pedir labs, actualizar labs, Hb posquirúrgica o TSH abren "¿ya se tomaron?". Capturar los resultados cierra el ciclo. |
| `fn_cancelar_pendiente(p_pendiente, p_motivo)` | `cancelarPendiente` | Cancelar el de tercer nivel quita también el indicador. |
| `fn_envio_tercer_nivel(p_estancia, p_enviar, p_fecha, p_folio)` | `registrarEnvioTercerNivel` | Pone el indicador de la estancia y crea un pendiente de seguimiento con fecha, hora y folio. |
| `fn_a_cargo_otro_servicio(p_estancia, p_motivo, p_servicio)` / `fn_actualizacion_diaria(p_pendiente, p_texto, p_clave)` | `marcarACargoDeOtroServicio` / `registrarActualizacionDiaria` | El motivo es obligatorio y el paciente queda en evolución. La lectura del censo indica si ya se actualizó hoy. |
| `fn_salida_operado(p_estancia, p_salida, p_motivo, p_cirugia) → jsonb` | `marcarSalidaOperado` | Alta pasa a listo para alta; prealta arranca el reloj de 24 h (la tarea de 0017 lo pasa a alta); en evolución lleva motivo. Devuelve `sugerir_hb` (sangrado > 100 ml sin Hb posterior). |
| `fn_cambiar_cama(p_estancia, p_cama, p_intercambiar, p_version) → jsonb` | `cambiarCama` | Cama vacía significa en espera. Una cama ocupada da error `23505`/`cama_ocupada`, salvo que se pida intercambio. |
| `fn_egresar` / `fn_deshacer_egreso` (0013/0014) | `egresar` / `deshacerEgreso` | Alta, defunción, traslado, alta voluntaria. Cualquiera puede deshacer hasta el siguiente corte; después solo el jefe. Si al deshacer la cama ya es de otro, el paciente vuelve en espera. |
| `censo_del_dia() → jsonb` (invoker, respeta RLS) | `leerCensoDelDia(cliente)` → `CensoDelDia` | Bitácora desde las 07:00 (Mérida), con todas las columnas, semáforo, pendientes, valoraciones, laboratorios vigentes, a cargo de otro servicio, cirugía y salida, meta de tiempo, egresos del día, cirugías de la bitácora previa, ocupación y contadores base. `armarCenso` agrega número, estado efectivo, siguiente paso, alertas, reloj de cadera, contadores del encabezado y graves. |

Los errores llegan como `ErrorCenso` con un `codigo` estable (`dato_invalido`, `sin_permiso`, `no_encontrado`, `regla`, `cama_ocupada`, `conflicto_version`) y el mensaje de la base en español.

### Reglas puras (Vitest)

Semáforo prequirúrgico (espejo exacto de `app.semaforo_prequirurgico`), alertas de laboratorio, aviso de Hb < 10 al programar (no bloqueante), Hb posquirúrgica sugerida, reloj de cadera desde el ingreso a piso (se detiene al entrar a quirófano), quién requiere valoraciones y TSH, tiempo en estado (listo para alta > 1 d, en evolución > 3 d), estado efectivo de una prealta vencida, días-cama perdidos, contadores del encabezado y siguiente paso con una sola acción principal.

### Candados (orden fijo)

persona → [rol_tratante] → estancia → candado consultivo de cama → filas hijas → notificaciones. La cadena de auditoría se toma al confirmar (0015). Ninguna operación del censo toma la fila de la persona, así que no se cruzan con el ingreso ni con deshacer egreso. Todo escribe en la cadena del propio servicio.

## Verificación

`npm run lint` (0 errores; 2 avisos previos en `pdf/plantillas/censo.tsx`), `npm run tipos`, `npm run pruebas` (284), `npm run build`, `npm run verificar`, y `BD_LOCAL=f1_censo npm run bd:todo` dos veces seguidas: las 18 baterías en verde, incluida `concurrencia_censo.sh`, que comprueba:

- dos ingresos a la misma cama producen una estancia y un "cama ocupada", y el rol avanza solo una vez;
- ocho ingresos simultáneos se reparten 4 y 4;
- una ráfaga de laboratorios, pendientes, estados y cambios de cama con intercambio no produce bloqueos mutuos, ni camas repetidas, ni pendientes duplicados, y la cadena queda íntegra.

`src/tipos/bd.ts` se generó con la CLI (`supabase gen types --db-url`) contra el Postgres local con 0001–0043. Se quitaron las cuatro funciones de pgcrypto que en local quedan en `public` y en Supabase no. Comprobé que el mismo procedimiento sobre 0001–0017 reproduce byte a byte el `bd.ts` de `foundation`.

## Supuestos tomados (conservadores)

1. **Cama de otro servicio no cuenta para la ocupación ni para la cama única** (como 0016).
2. **Cama única**: dos estancias activas del servicio no comparten cama. MODELO §4 decía "advertencia". Es configurable con `banderas.censo.cama_unica`, y el intercambio resuelve los cruces.
3. **Estado deducido solo por operaciones**: "recién ingresado" y "listo para programar" se recalculan en cada operación del censo y al cambiar comorbilidades o edad. No hay disparador BEFORE sobre todo update directo: las pruebas de 0013 y 0014 usan updates directos y se respetan, y el siguiente hecho capturado corrige el estado. No se puede forzar "listo para programar" a mano si el semáforo no está en verde.
4. **Semáforo**: Hb, TP o plaquetas faltantes o fuera de rango dan amarillo; glucosa > 200 da rojo; la glucosa solo se exige al diabético; la valoración "condicionada" cuenta como valorada.
5. **Pendientes automáticos en todas las vías**, también en la posquirúrgica, como dice la especificación al pie de la letra. Es configurable con `banderas.censo.vias_sin_protocolo`.
6. **Aviso de Hb posquirúrgica < 10**: uno por estancia y cirugía. **"Valorar transfusión" (< 8)**: uno por cada toma así. Los dos van al médico tratante; si no hay, van al jefe.
7. **Salida del operado** exige una cirugía realizada del internamiento (la cierra el equipo B).
8. **Reloj de cadera**: de `metas_tiempo` (S72.0–S72.2), desde el ingreso a piso hasta la entrada a quirófano.
9. **Egreso** no cierra los pendientes abiertos; simplemente dejan de verse en el censo.
10. Configuración nueva en `configuracion_servicio.banderas.censo`. No se tocó `app.umbrales_de_fabrica()`: reescribirla rompería las filas existentes y chocaría con otros escritores.

## Requiere decisión

- **Presión de la "actualización diaria"**: hoy solo es una bandera (`actualizado_hoy`, `faltaActualizacionHoy`, primer "siguiente paso"), con `actualizacion_diaria = 'aviso'`. ¿Hace falta una notificación a una hora fija o bloquear algo?
- **Una sola incapacidad abierta por paciente y tipo**: ya está en 0014 (por servicio); no se tocó.
- **Cama única frente a "advertencia"** (supuesto 2).
- **Protocolo automático en posquirúrgicos** (supuesto 5).
- **"Listo para alta"**: la especificación dice "residente o jefe". No restringí por tipo de personal: cualquier sesión de captura puede marcarlo.
- **Umbrales viejos de F0** (`tp_maximo_seg` 12, `plaquetas_minimas` 100000, `inr`, `ttpa`, `regiones_control_hb`): el censo ya no los lee. Conviene limpiarlos en F0.
- **Envío a tercer nivel resuelto**: el indicador se mantiene hasta el egreso; solo al cancelar se quita.
- **Cirujano, complicaciones y material** en "Cirugías realizadas", y **cirugías de hoy, listas y en riesgo** en el encabezado: dependen de tablas del equipo B que aún no existen. Hoy salen vacíos o se cuentan por estado.

## Sin probar contra Supabase real

- Las llamadas RPC reales desde Next (los envoltorios se probaron con un cliente falso) y la serialización de PostgREST de los `jsonb` y de los tipos compuestos devueltos.
- `bypassrls` del rol dueño de las funciones en Supabase (supuesto de 0005).
- `npm run tipos:bd:verificar` contra el stack de Supabase: lo hará CI, porque el stack local es compartido con otros escritores y no lo reinicié.
- La tarea `avanzar_prealtas` con pg_cron (en local no hay pg_cron; se probó llamándola).

## Integración con `foundation` (F0-14/F0-16)

- `git merge foundation` (merge, sin rebase). En `999_guardas_globales.sql` conservé las dos listas blancas: la del censo (0040–0043) y la de archivos (0018).
- `src/tipos/bd.ts` lo regeneré con el mismo procedimiento sobre 0001–0018 más 0040–0043. Antes comprobé que sobre 0001–0018 solas reproduce byte a byte el archivo de `foundation`.
- La semilla funcionó sin cambios con mis migraciones: los pendientes automáticos y la cama única no la rompen. Además la **amplié** para poblar lo nuevo pasando por las funciones del censo, como el jefe de prueba y antes de fijar los estados del escenario:
  - laboratorios con clave fija (incluido un aviso de Hb posquirúrgica baja);
  - protocolo completo y VPO/VPA en los que no son "recién ingresado";
  - pendientes manuales;
  - TCE sin resolver;
  - un paciente a cargo de Medicina Interna con su actualización de hoy;
  - salidas de los nueve operados.

  Sigue siendo idempotente: la segunda corrida no deja filas nuevas ni sube versiones, y las cadenas quedan íntegras. `020_semilla.sql` ahora también lo comprueba.
- Corriendo `probar` sobre una base ya sembrada fallaban dos conteos globales: `010_mensajeria` (la semilla ahora deja una notificación) y unas consultas de `040_censo` hechas como superusuario. Los dos ahora cuentan solo su servicio, igual que `foundation` hizo con 001 y 013.

## Segunda integración con `foundation` (f1-jefatura: 0030–0031)

- `999_guardas_globales.sql` conserva las tres listas blancas: censo, jefatura y archivos. `bd.ts` regenerado con 0001–0031 + 0040–0043; sobre 0001–0031 solas el procedimiento reproduce exacto el de `foundation`.
- El rol de médico tratante del censo usa `app.asignar_medico_rol` (0016) sin cambios; 0030 no lo toca. La prueba `030_jefatura_plantilla` compara "quién sigue" contra 5 ingresos reales y pasa con las migraciones del censo, también sobre la base sembrada.
- La semilla ampliada sigue idempotente con 0030/0031: corrida dos veces, la auditoría queda íntegra y `020_semilla` pasa.
- Sesión del jefe: los envoltorios ya aceptaban el cliente de `exigirJefe()`, porque la base admite el ámbito `jefe` en `app.exigir_captura` y 040 lo prueba. Agregué `sesionDeCaptura(cliente)` en `src/lib/datos/censo/sesion.ts`, con sus pruebas: dispositivo "personal" o jefe con su cuenta, y null para quirófano, kiosko o sin sesión.
