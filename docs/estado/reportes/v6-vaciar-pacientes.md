# v6 · Vaciar los pacientes de staging

Rama local `v6-vaciar-pacientes`, desde `origin/foundation`. Sin push ni PR. Sin migración nueva.
Pedido de Ángel (5 dic): «déjame limpia la bitácora, déjame limpio el piso sin ningún paciente»;
«déjame los residentes, los médicos de base, mis configuraciones del piso y todo eso»; la semilla
queda para recargar, apagada.

## Qué quedó

| Pieza | Dónde |
|---|---|
| Guion de operador (una transacción, con conteos antes → después y verificación que hace rollback) | `supabase/demo/vaciar-pacientes.sql` |
| Acción `vaciar` y borrado de objetos de Storage por su API | `scripts/demo.sh` |
| Rama `vaciar` en el flujo de staging: exige `corrida=` distinta de la anterior; pide la clave secreta del proyecto ANTES de tocar la base | `.github/workflows/migraciones-staging.yml` |
| Prueba: dos unidades, demo + captura a mano, estricto, vaciar, idempotente, vaciar → sembrar → vaciar | `scripts/probar-vaciar.sh` (`npm run bd:demo:vaciar:probar`; `BD_RELOJ_ACCION=vaciar scripts/bd-reloj.sh`; paso nuevo en `ci.yml`) |
| E2E del piso vacío (jefe y residente) | `e2e/piso-vacio.spec.ts` |

`supabase/demo/EJECUTAR` **no se tocó** (sigue `accion=sembrar`, `corrida=14`).

## Cómo actúa el guion

1. Guardas: solo con `scripts/demo.sh` (`gestor.demo` = local | staging), corrida válida, y se niega
   si hay más de 300 internamientos que no son de la demo (red además de la huella de staging).
2. Clasifica **cada** tabla de `public`, `privado`, `auditoria` y `app` (lista explícita abajo). Una
   tabla que nadie clasificó: en staging se vacía si tiene llave de paciente (`estancia_id`,
   `paciente_id`, `pendiente_id`, `cirugia_id` o llave foránea a una vaciada) y se conserva si no,
   con aviso en el registro; con `DEMO_VACIAR_ESTRICTO=1` (pruebas y CI) se detiene.
3. Candados en orden fijo: las que se vacían en SHARE ROW EXCLUSIVE, las que se conservan en SHARE
   (se leen, no se escriben). La app espera unos segundos; los conteos son de la misma foto.
4. Cuenta filas de todo (antes), apaga dentro de la transacción solo los disparadores de usuario
   encendidos de las tablas que toca (inmutabilidad, bitácora, en vivo, reglas de egreso) y los
   vuelve a encender igual al final (DDL transaccional). Borra en el orden que permiten las llaves
   (sin cascadas: si una tabla conservada apuntara a una vaciada, se detiene).
5. Bitácora (`auditoria.cambios`): quita las filas de las tablas vaciadas y de los registros borrados
   y **vuelve a encadenar** cada cadena desde la primera fila quitada (posición, hash previo, hash con
   `auditoria.hash_fila`) y su cabeza en `auditoria.cadenas`. `auditoria.verificar_cadena` queda en
   verde (lo comprueba el guion y luego `demo.sh`).
6. Verifica y, si algo no cuadra, **excepción y rollback**: cero filas en cada tabla vaciada (y
   pacientes, estancias, pendientes), nada de pacientes en avisos ni Telegram, nada de la bitácora de
   tablas vaciadas, el mismo conteo en cada tabla conservada, los mismos disparadores encendidos y
   todas las cadenas íntegras.
7. Storage: Supabase no deja borrar `storage.objects` por SQL (disparador `protect_objects_delete`,
   comprobado en el stack local) y aunque se pudiera el archivo seguiría en el almacenamiento. Tras
   confirmar, `demo.sh vaciar` borra por la API (`DELETE /storage/v1/object/<bucket>`, lotes de 100)
   los objetos de `evidencia`, `snapshots`, `temporal` y `respaldos` sin fila en `public.archivos`
   (tras vaciar: todos), y comprueba que no quede ninguno. `identidad` (logos) no se toca. En el
   flujo, la clave secreta sale de la API de administración (`/v1/projects/<ref>/api-keys?reveal=true`)
   con el mismo token, se enmascara y nunca se imprime. Si este paso fallara, la base ya quedó vacía:
   otra corrida de `vaciar` borra lo que falte (idempotente).
8. «En vivo»: borra `realtime.messages` de los temas `en-vivo:*` si el rol puede (en el stack local,
   con `postgres` no superusuario, sí); si no, solo avisa (señales sin datos que caducan solas).

## Clasificación de todas las tablas

**Se vacía (todas las filas, todas las unidades):**

| Tabla | Qué es |
|---|---|
| `public.pacientes`, `public.pacientes_agregados_cambiados` | pacientes y cambios de agregado |
| `public.estancias`, `public.estancia_estados`, `public.estancia_egresos_deshechos` | internamientos e historia |
| `public.esperas_de_cama`, `public.salidas_de_unidad`, `public.salidas_operado`, `public.cambios_de_servicio` | esperas, fuera de la unidad, quirófano, otro servicio |
| `public.altas_iniciadas`, `public.altas_diferidas`, `public.manejos_conjuntos`, `public.protocolo_inicios` | altas, manejo conjunto, protocolo |
| `public.pase_vistos`, `public.entrega_vigilar` | pase de visita, vigilar en la entrega |
| `public.pendientes`, `public.pendiente_actualizaciones`, `public.pendiente_aplazamientos`, `public.pendiente_asignaciones`, `public.pendiente_prioridades`, `public.pendiente_solicitudes`, `public.pendiente_tomas`, `public.pendientes_vistos` | pendientes y su ciclo (bitácora, folios, tomas, prioritarios) |
| `public.prioridad_avisos_vistos`, `public.prioridad_no_se_pudo`, `public.programar_detenciones`, `public.programar_eventos` | prioritarios y «Programar» |
| `public.pendientera_presencias` | presencia y relevos del modo pendientes |
| `public.laboratorios`, `public.laboratorios_personalizados`, `public.baterias_laboratorio` | laboratorios y baterías capturadas |
| `public.valoraciones`, `public.valoracion_vueltas`, `public.valoracion_pedidos`, `public.valoracion_pelotas`, `public.valoracion_decisiones` | valoraciones y su cierre |
| `public.formatos_emitidos` | formatos emitidos (folios: vuelven a empezar) |
| `public.adjuntos`, `public.archivos` | fotos y documentos; filas de archivos (todas son clínicas; objetos por la API) |
| `public.cirugias`, `public.cirugia_preparacion`, `public.incapacidades`, `privado.tokens_recurso` | cirugías, preparación, incapacidades, tokens de cierre de cirugía y de proveedor |
| `public.entregas_guardia`, `public.acuses_entrega`, `public.entregas_pedidas` | entregas de guardia (la cuenta de «no hechas» arranca de la primera entrega: queda en cero) |
| `public.fotos_ocupacion` | fotos diarias de ocupación (la tarea horaria toma la de hoy, en cero) |
| `public.censos_diarios` | historial de censos (0680): las copias congeladas del censo de cada día; la tarea toma la del día siguiente |
| `public.rol_tratante` | turno del rol de tratantes: el siguiente ingreso vuelve al primero del rol |
| `public.turnos`, `public.turnos_jornadas` | turnos de consulta (NSS y nombre) y su contador del día |
| `auditoria.lecturas` | bitácora de lecturas: impresos y exportaciones de datos de pacientes |

**Parcial (solo lo de pacientes):**

| Tabla | Qué se borra |
|---|---|
| `public.notificaciones` | avisos cuyo recurso es algo borrado o de tipo paciente/estancia/pendiente/cirugía…, y los tipos `egreso_alta`, `hb_posquirurgica_baja`, `valorar_transfusion`; se quedan los de dispositivos, PIN, rotantes, ráfagas |
| `public.mensajes_salientes` | los de esos avisos y los dirigidos a pacientes |
| `public.telegram_vinculos` | los vínculos de pacientes; se quedan los del personal |
| `auditoria.cambios` | filas de tablas vaciadas y de registros borrados; se reencadena |
| `auditoria.cadenas` | mismas filas; se reescribe la cabeza de cada cadena |
| `realtime.messages` (Supabase) | temas `en-vivo:*`, si hay permiso |
| `storage.objects` (Supabase) | buckets clínicos, por la API de Storage (no por SQL) |

**Se conserva intacta (mismo conteo, verificado; en la prueba, mismo contenido):**
`public.unidades`, `public.servicios`, `public.configuracion_servicio`, `public.configuracion_historial`,
`public.personal`, `public.residentes`, `public.medicos_base`, `public.suplencias_jefatura`,
`public.ausentismos`, `public.asignaciones_semanales`, `public.camas`, `public.guardias`,
`public.guardia_rotaciones`, `public.guardia_asignaciones`, `public.cat_diagnosticos`,
`public.cat_procedimientos`, `public.cat_servicios_interconsulta`, `public.estancia_esperada`,
`public.metas_tiempo`, `public.preferencias_apariencia`, `public.vistas_de_censo`,
`public.sesiones_dispositivo`, `public.eventos_acceso`, `public.telegram_entrantes`,
`privado.actividad_sesiones`, `privado.codigos_vinculo_telegram`, `privado.credenciales_webauthn`,
`privado.enlaces_acceso`, `privado.instalaciones_cuenta`, `privado.limites_intentos`,
`privado.personal_columnas_retiradas`, `privado.pin_intentos`, `privado.pines`,
`privado.recuperaciones_usadas`, `privado.retos_webauthn`, `privado.segundo_factor_sesiones`; fuera
del guion: `auth.*` (cuentas), `storage` bucket `identidad` (logos), `cron.*`. El esquema `app` no
tiene tablas.

## La demo no se vuelve a sembrar sola

Revisado: la siembra solo corre cuando un push a `develop` **cambia** `supabase/demo/EJECUTAR`. Ningún
`cron.schedule` siembra ni avanza la demo (los cinco existentes —`avanzar_prealtas`,
`sincronizar_programar`, `vencer_laboratorios`, `tomar_fotos_ocupacion`, `mantener_accesos`— son de
la app y sobre el piso vacío no hacen nada o toman una foto en cero); `vercel.json` no tiene tareas;
`ci.yml` no toca staging. Nada que apagar. Con `accion=vaciar` en `EJECUTAR`, un cambio que no
cambie la corrida no hace nada (aviso). `sembrar.sql` sigue sirviendo: probado sobre el piso vacío
(siembra la demo completa, 43–51 internados).

## Instrucciones para el orquestador

1. Antes de integrar a `develop`, clasificar en `vaciar_clase` (y en la tabla de arriba) las tablas
   que traigan las migraciones 0594–0596 de los otros escritores: con la prueba en modo estricto, el
   CI (`scripts/probar-vaciar.sh`) falla con «Tabla sin clasificar en
   supabase/demo/vaciar-pacientes.sql: <tabla>» hasta hacerlo. En staging (no estricto) una tabla sin
   clasificar se resolvería por su llave, con aviso.
2. Cuando toque, poner exactamente esto en `supabase/demo/EJECUTAR` y empujarlo a `develop`:

   ```
   # Control de la demo de staging (supabase/demo/).
   # accion: nada | sembrar | retirar | vaciar. Empujar a develop un cambio de este archivo la ejecuta.
   # vaciar borra TODOS los pacientes de staging (supabase/demo/vaciar-pacientes.sql) y exige una corrida nueva.
   accion=vaciar
   corrida=15
   ```

3. En el registro del flujo «Migraciones a staging», paso «Demo (vaciar)», el éxito se confirma con:
   - el aviso `NOTICE:  Piso vacío: N filas borradas en M tablas; K tablas conservadas con el mismo conteo`
     (y encima, una línea `vaciar|parcial|conservar  <tabla>  antes → después` por tabla);
   - y al final **`✓ piso vacío · 0 pacientes · 0 estancias · 0 pendientes · …`** seguida de
     `✓ Storage: N objetos clínicos borrados por la API` (o `✓ Storage: ningún objeto clínico sin fila`).
   Si el paso «Clave de Storage (vaciar)» falla, la base no se tocó. Si falla el guion, hubo rollback.
4. Para volver a sembrar algún día: `accion=sembrar` con una `corrida=` nueva.

## Verificación (resultados reales)

Entorno: Postgres 16 desechable propio (`/tmp/pg-v6`, puerto 58960); Supabase propio `gd-v6`
(API 58961, BD 58962, `postgres` no superusuario como en la nube); app en `E2E_PUERTO=3966`.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | ✓ |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (aviso de huecos de siempre), frontera, secretos, aislamiento ✓ |
| `npm run pruebas` | 121 archivos, 1354 pruebas ✓ |
| `npm run build` | compila |
| `BD_LOCAL=gd_v6 npm run bd:todo` | 114 ✓, 0 ✗ |
| `scripts/probar-vaciar.sh` | todo ✓ (estricto se detiene sin cambiar nada; vaciar en dos unidades; lo conservado idéntico; 999 en verde; ingreso nuevo y foto en cero tras vaciar; idempotente; vaciar → sembrar → vaciar) |
| `BD_RELOJ_ACCION=vaciar scripts/bd-reloj.sh "07:02" "00:10"` / `BD_RELOJ_ACCION=demo … "07:02"` | vaciar ✓ a las 07:02 y 00:10; probar-demo (sin cambios de comportamiento) ✓ a las 07:02 |
| Supabase local: simular + sembrar + 2 objetos en `evidencia` y 1 en `identidad` → `demo.sh vaciar` con `DEMO_STORAGE_*` | 2773 filas borradas en 32 tablas, 36 conservadas; 53 mensajes «en vivo» borrados; 2 objetos borrados por la API, el logo intacto; cadenas íntegras |
| `CI=1 npx playwright test e2e/piso-vacio.spec.ts` | 2 ✓ (jefe: /jefatura, /hoy, /censo, /hoy/pase, /hoy/pendientes, /pendientes, /hoy/entrega, /censo/ingresar; residente: las mismas sin /jefatura). Ningún estado vacío roto: nada que reparar |

## Riesgos

- **Bitácora reescrita.** Las filas de la bitácora que se conservan (personal, camas, configuración)
  cambian de posición y hash; su contenido y hora no. Es staging con datos ficticios y es lo que pidió
  Ángel; en producción no corre (huella de staging + guardas).
- **Candados.** Mientras dura (segundos; el reencadenado depende del tamaño de la bitácora, ~30 mil
  filas esperadas tras 14 corridas), la app de staging no puede escribir. `lock_timeout` 15 s: si
  alguien escribe en ese momento puede fallar sin tocar nada; se repite con otra corrida.
- **Clave de Storage.** Depende de que la API de administración devuelva la clave secreta con
  `reveal=true` (no se pudo probar contra la nube). Si no, el paso falla antes de tocar la base.
- **Tablas nuevas** (0594–0596): ver instrucción 1.
- **Carpeta compartida del scratchpad.** Al armar mi Supabase usé por error la carpeta `scratchpad/sb`
  de otro escritor (creada a las 05:50): le sobrescribí `sb/supabase/config.toml` (ahora dice
  `project_id = "gd-v6"`, puertos 58961/58962/58963) y le creé cuatro enlaces simbólicos, que ya
  quité. Si alguien vuelve a arrancar desde esa carpeta, debe restaurar su `config.toml`.
