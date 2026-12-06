# t1 · Resultados en los completados

**Rama:** `t1-resultados-en-completados`, sobre `foundation` (8bdd3fc).
**Origen:** `docs/especificacion/origen/resultados-en-completados.md` (Ángel, 6 dic).
**Regla:** todo pendiente completado muestra su resultado ahí mismo, sin salir de la pantalla.

## Lo que se ve

- **Renglón de cada completado** (ficha → «Otros pendientes completados», protocolo y resultado
  de la cirugía, pase de visita «Lo último», «Pendientes de hoy»):
  - Laboratorios: los valores pedidos, por ejemplo «Hb 9.1 g/dL». Lo fuera de rango va en rojo,
    con los umbrales de `configuracion_servicio`: Hb < Hb baja, TP > TP prolongado, plaquetas <
    plaquetas bajas, glucosa > glucosa no operable, TSH > TSH crítica.
  - Valoración: «VPA: Apto · ASA II».
  - Fotos: una miniatura de 40 px (la primera hoja si es PDF) y «N fotos».
  - Pendiente simple, transfusión, interconsulta y envío: el comentario de cierre o la hoja
    entregada con su folio.
  - Cerrado sin resultado, cuando el tipo lo espera: «Completado sin resultado capturado», en
    naranja.
  - «No aplica» y anulado no cambian: cada uno con su motivo.
  - En el teléfono el resultado va en su propia línea, debajo del título.
- **Detalle** (tocar el renglón):
  - «Nació», «Lo pidió» y «Lo hizo» (antes «Quién»), con fecha y hora.
  - Todos los valores, con «Fuera de rango».
  - Los valores anulados después, tachados.
  - La valoración, la solicitud y su folio.
  - La foto en grande: URL firmada de 60 s, `fetch` con `no-store` y un blob local que se libera
    al cerrar.
  - «Ver la tendencia en Estudios y labs», que lleva a la pestaña.
- **«Desde el último pase»:**
  - En la ficha es una fila con su conteo, encima de «Otros pendientes completados».
  - En la hoja de completados es un bloque arriba, con lo cerrado desde entonces y su resultado.
  - El pie dice desde cuándo y quién pasó visita, o «sin pase registrado».

### Definición de «último pase»

`app.ultimo_pase_de(estancia, ahora)`, que trae `app.historial_pendientes`:
- Toma el día de guardia anterior más reciente en que alguien marcó al paciente como «visto»
  (`pase_vistos`, sin anular).
- Cuenta desde el **primer** visto de ese día.
- El pase de hoy no cuenta.
- Si nunca se le pasó visita, cuenta desde `app.inicio_de_guardia(servicio, hoy - 1)` o desde el
  ingreso, lo que sea más tarde.
- El día sale de `app.dia_de_guardia_de` (07–07, zona de la unidad). No hay zona fija nueva.

## Auditoría tipo por tipo

| Tipo y forma de cierre | Qué se guarda | ¿Ligado al pendiente? |
|---|---|---|
| Laboratorios (prequirúrgicos, tomados, actualizar, Hb posquirúrgica, TSH) al capturar la batería (modo pendientes, ficha, ingreso) | batería y sus valores | **No**: se cerraba por tipo o por el id que mandaba la pantalla, y la batería no decía qué pendiente cerró. **Arreglado** con `pendiente_resultados`, por id |
| VPO / VPA al capturar la valoración | valoración | **No**. **Arreglado** igual |
| Fotos (ECG, Rx, estudio, VPO/VPA, «otro», vueltas de serie con foto) | adjunto | Sí, `adjuntos.pendiente_id` |
| Hoja impresa o «la entregué sin imprimir» | solicitud y formato emitido | Sí, `pendiente_solicitudes` y `formatos_emitidos` |
| Respuesta de interconsulta | vuelta de valoración y nota | Sí, `valoracion_vueltas.nodo_id`, más `cierre_nota` |
| Transfundir, pendiente simple, «Ya está», no aplica, anulado | nota y decisión | En la propia fila (`cierre_nota`, `cierre_decision`) |
| A cargo de otro servicio | actualización diaria | Sí, `pendiente_actualizaciones` |
| Laboratorio especial | solo «Ya está» y una nota opcional | No hay valor que ligar. Se muestra la nota o «sin resultado» |

**Cómo se liga:**
- Las funciones que cierran no se tocaron: las cambia r1, y desde 0606 la Hb posquirúrgica
  cierra solo la más antigua.
- Al insertar una batería o una valoración, un disparador la anota en la transacción
  (`set_config` local), con su estancia y el instante de la sentencia.
- Al pasar un pendiente de «abierto» a «resuelto», otro disparador lo liga con lo anotado de su
  estancia en esa misma sentencia, solo si es de su clase.
- Así se liga el pendiente que de verdad se cerró, nunca «el del tipo».
- La tabla `public.pendiente_resultados`:
  - lleva `unidad_id` y `servicio_id` con llaves compuestas;
  - tiene RLS activo y forzado, y lectura solo del propio servicio;
  - no se puede escribir ni borrar desde la app, y es inmutable;
  - sus únicos incluyen el servicio.

**Regla de lectura para lo cerrado antes de 0630** (determinista, sin tocar datos):
- Laboratorio: se toma la batería de la misma estancia creada en la misma transacción que el
  cierre (`creado_en = cerrado_en`) y con el valor que pide el tipo → `misma_captura`.
- Si no hay, la última batería con ese valor entre el nacimiento y el cierre del pendiente →
  `aproximado`. La pantalla lo dice.
- Valoración: la de la misma estancia y tipo creada en la misma transacción.
- Corte: `app.resultados_ligados_desde()`, el instante en que corrió la migración. Lo cerrado
  después sin enlace es «sin resultado».

## Archivos

- SQL:
  - `supabase/migrations/0630_resultados_en_completados.sql`
  - `supabase/tests/630_resultados_en_completados.sql`: dos unidades; la vecina no ve ni toca
    nada; no depende del reloj.
  - Ajustes en `supabase/tests/136_historial_de_pendientes.sql` (el historial trae
    `ultimo_pase`) y `999_guardas_globales.sql` (lista blanca de las funciones nuevas).
  - Clasificación en `supabase/demo/vaciar-pacientes.sql` (`pendiente_resultados`: vaciar).
- Dominio:
  - `src/lib/dominio/censo/resultado.ts` (con pruebas).
  - `resultadoDeHecho` en `src/lib/dominio/pase/pase.ts` (con pruebas).
  - `src/lib/dominio/pendientes-de-hoy.ts`.
- Pantalla:
  - `src/app/(personal)/_piso/ResultadoDePendiente.tsx`, nuevo.
  - `HistorialPendientes.tsx`.
  - `pendientes/PendientesDeHoy.tsx`.
  - `Ficha.tsx` (de r1): solo 8 líneas (import, fila «Desde el último pase», `historial` y
    `alVerEstudios`).
- Tipos: `src/tipos/bd.ts`, regenerado desde la base local (solo lo de 0630).
- e2e:
  - `e2e/resultados-en-completados.spec.ts`, nuevo.
  - `e2e/historial-pendientes.spec.ts`: «Quién» pasó a «Lo hizo», y la lista por día va tras el
    bloque «Desde el último pase».

## Verificación

Stack propio de Supabase (project_id `gd_t1`, puertos 56300–56302), base local `BD_LOCAL=gd_t1`
y app en el puerto 3630.

| Comprobación | Resultado |
|---|---|
| `npm run lint` | OK |
| `npm run tipos` | OK |
| `npm run formato:verificar` | OK |
| `npm run pruebas` | OK: 133 archivos, 1470 pruebas |
| `BASE_REF=origin/develop npm run verificar` | OK: migraciones en orden, frontera, secretos, aislamiento |
| `npm run build` | OK |
| `BD_LOCAL=gd_t1 npm run bd:todo` | OK: 124 de 124, incluida `630_resultados_en_completados.sql` |
| `scripts/bd-reloj.sh "07:02" "23:55"` | OK en las dos horas |
| `scripts/probar-vaciar.sh` | OK |
| e2e nueva `resultados-en-completados.spec.ts` | OK, 5 de 5 (prueba y capturas) |
| e2e afectadas: historial, modo pendientes, pase de visita, pase en vivo, pendientes de hoy, recurrentes, varios del mismo tipo, cerrar al recabar, con ciclo | 53 pasaron y 5 se omitieron (capturas sin su variable). Hubo 3 fallas: 2 eran de historial y salían del cambio de texto y del bloque nuevo; se ajustaron y ahora pasa 3 de 3. La tercera fue `pase-de-visita` 568×320 con 2 trabajadores, que corrida sola pasa 2 de 2 (carga) |

Capturas (deviceScaleFactor 2) en `docs/estado/reportes/t1-capturas/`, a 390 px y escritorio,
en claro y oscuro: `01-ficha-*`, `02-completados-*`, `03-detalle-hb-*`, `04-detalle-foto-*`.

## Riesgos de integración

- La migración parcha `app.pendiente_historial_json`, `app.historial_pendientes`,
  `app.pase_de_visita_en` y `app.pendientes_de_hoy_en` sobre su definición vigente
  (`pg_get_functiondef` + `replace`). Si las migraciones 0606–0619 de r1 cambian el texto donde se
  engancha, 0630 se detiene con un mensaje claro en vez de dejar algo a medias. Hay que revisarlo al
  integrar.
- Una migración posterior a 0630 que haga `create or replace` de esas cuatro funciones debe
  conservar los campos `resultado` y `ultimo_pase`. Las pruebas 630 y 136 lo detectan.

## Para que Ángel confirme

1. **«Último pase»** = el primer «visto» del pase del día de guardia anterior más reciente en que
   se vio al paciente. El de hoy no cuenta. Sin pase previo: desde ayer a las 07:00 o desde el
   ingreso, lo que sea más tarde. Es por paciente, no por residente.
2. **Miniaturas solo en la hoja de completados**, no en la ficha principal, porque cada foto
   abierta queda en la bitácora. En la ficha dice «1 foto».
3. **Curación simple sin foto:** hoy solo las curaciones de serie con «pide foto en cada vuelta»
   guardan foto. No se agregó foto a la curación suelta.
4. **Laboratorio especial:** no captura su valor. Se muestra su nota o «Completado sin resultado
   capturado».
5. **Lo cerrado antes del arreglo** muestra la batería de la misma captura. Si no la hay, muestra
   la más cercana con la leyenda «aproximado».
6. **Entrega de guardia** no lista completados, así que no se tocó. El **modo pendientes** solo
   da un conteo. Se pueden agregar si Ángel lo quiere.
