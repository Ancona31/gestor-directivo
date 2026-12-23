# Contrato con Piso: ingreso automático tras la cirugía

Rama `qx-ingreso-tras-cirugia`, migraciones provisionales 1260 a 1263. Orden de fusión: 1) el cambio de
Piso en `app.fn_ingresar_paciente` (§3); 2) la base y el cierre de Quirófano; 3) la parte visible de Piso.

Al cerrar una cirugía de consulta externa «con ingreso», el paciente entra solo a la bitácora: vía
`consulta_externa`, sin protocolo, sin cama, en espera de cama en Recuperación desde que salió de quirófano,
`en_evolucion` por «Vigilancia posquirúrgica» (o `prealta`), con su radiografía de control y, si sangró más
de 100 ml, su Hb de control. No cambia el significado de ninguna columna ni estado de Piso.

## 1. Cómo se sabe que está por completar y qué falta

**Lectura:** `app.ingresos_por_completar()`, sin parámetros, para jefe y personal del servicio. El servicio sale
de la sesión. Si el servicio no ha estrenado Quirófano, devuelve las dos listas vacías (no un error). Devuelve
`jsonb`:

```json
{
  "por_completar": [{
    "estancia_id": "uuid", "version": 3, "cirugia_id": "uuid",
    "paciente": "Nombre", "cama": null, "ingreso_en": "2026-12-23T00:10:16+00:00",
    "faltan": ["lado", "cronicas", "alergias", "anticoagulante", "imagen", "tratante"],
    "diagnostico": { "cie10": "S52.3", "texto": "Fractura en tres partes" },
    "procedimiento": "RAFI de radio", "sangrado_ml": 200
  }],
  "sin_ingresar": [{
    "cirugia_id": "uuid", "paciente": "Nombre",
    "motivo": "otro_servicio", "defuncion": false, "salida_quirofano": "2026-12-23T00:10:16+00:00"
  }]
}
```

- `por_completar`: solo internamientos vivos a los que les falta algo. `faltan` trae solo lo que falta,
  siempre en ese orden. Al contestar lo último, el renglón desaparece solo: no hay marca que apagar.
- `sin_ingresar`: operados de los últimos 30 días que debían quedarse y no tienen ingreso aquí. `motivo`:
  `otro_servicio` (está internado en otro servicio; decidir quién lo lleva), `falta_complemento` (el de la
  solicitud pasa de 300 letras o era solo el nombre oficial: se escribe a mano, no se recorta), `falta_dato`
  (solicitud vieja sin código CIE-10), `error` o, solo mientras no entre §3, `falta_tratante`. El reintento y el
  complemento viven en el cierre de Quirófano.

**Columna nueva en Piso:** `estancias.ingreso_de_cirugia_id uuid` (nula). Dice de qué cierre nació el ingreso;
nadie la escribe fuera del cierre. No quiere decir por sí sola «por completar».

**De dónde sale cada falta** (`app.faltan_del_ingreso`):

| Clave | Falta mientras |
|---|---|
| `lado` | `estancias.lado` es nulo y `cat_diagnosticos.admite_lado` es verdadero |
| `cronicas`, `alergias`, `anticoagulante` | está abierto su pendiente `preguntar_…` |
| `imagen` | está abierto su pendiente `rx_lesion` y no se dijo «No tiene estudio» |
| `tratante` | `estancias.medico_tratante_id` es nulo |

`preguntar_…` y `rx_lesion` son los pendientes de siempre: hoy ya se ven en la pendientera.

**Alergias ya conocidas no se preguntan.** `fn_contestar_antecedente` reemplaza `pacientes.alergias`, así que si la
ficha ya tiene alergias, o ya consta que no tiene, el ingreso no trae `alergias` en `faltan` ni nace su pendiente:
muéstrenlas desde la ficha. Crónicas y anticoagulante sí se preguntan siempre: son de cada internamiento, el nuevo
nace en blanco y contestarlas no pisa lo de internamientos anteriores.

## 2. Con qué se guarda cada dato (todo existe ya)

| Dato | Función | Nota |
|---|---|---|
| Lado | `app.fn_corregir_diagnostico(p_estancia, p_diagnostico_cie10, p_complemento, p_lado, p_version)` | Mandar el mismo código y texto que trae `diagnostico`, y **siempre** `p_lado`: sin él, esa función lo lee del texto. Mostrar «Quirófano escribió «…». Confírmalo» |
| Crónicas, alergias, anticoagulante | `app.fn_contestar_antecedente(p_estancia, 'cronicas' \| 'alergias' \| 'anticoagulante', p_respuesta text[])` | `{}` = ninguna. Cierra su pendiente. **No devuelve la versión** de la estancia, y crónicas y anticoagulante la mueven: relean `ingresos_por_completar` antes de guardar el lado con `p_version`, o da conflicto (40001) |
| Imagen de la lesión | `app.fn_preparar_estudio_de_imagen('rx_lesion', p_estancia)` da el pendiente; `app.fn_cerrar_estudio_de_imagen(p_pendiente, 'fotos' \| 'sin_estudio' \| 'no_aplica', p_motivo, p_texto)` | `fotos` y `no_aplica` lo cierran. `sin_estudio` (motivo `urgencia`, `tomando` u `otro`) deja el pendiente abierto, como hoy, pero ya no cuenta como falta |
| Cama | `app.fn_cambiar_cama` | No está en `faltan`: es la espera de cama de siempre |
| Tratante por elegir | `app.fn_reasignar_medico_tratante(p_estancia, p_medico)` | Jefe siempre; los demás, solo si está vacío (cambio de Piso, abajo). `app.fn_asignar_tratante_rol(p_estancia)` la usa cualquiera, pero lo pone el rol, no se elige |

**Decidido por Ángel (23-dic):** un residente puede elegir al tratante solo cuando está vacío («Sí, si está
vacío»); cambiar uno ya puesto sigue siendo solo del jefe. Lo construye Piso en
`fn_reasignar_medico_tratante` (hoy, 42501 para quien no es jefe). La condición va en la base y con la fila
bloqueada, para que dos residentes a la vez no se pisen: el segundo ya no la encuentra vacía.

**Consecuencia:** en cuanto Piso guarda cualquiera de estos datos o pone cama, el jefe ya no puede anular el
cierre desde Quirófano: primero retira ese ingreso con `app.fn_retirar_por_error`. Haber visto un pendiente no
cuenta como tocarlo.

## 3. Cambio en `app.fn_ingresar_paciente`: tratante vacío

Regla de Ángel (22-dic): 1) quien pidió la cirugía; 2) si no puede ser tratante, quien operó, si puede; 3) si
tampoco, entra igual con el tratante por elegir. Nunca quien cerró. Los casos 1 y 2 los resuelve Quirófano
antes de llamar (`app.tratante_tras_cirugia`); un tratante elegido a mano en el reintento solo vale si la regla
no tiene a nadie. El 3 solo falla hoy cuando quien cierra es médico de base,
porque con tratante nulo la función pone a `app.personal_declarado()`.

**El cambio, una condición** en la rama `consulta_externa` (probado sobre la versión con la 1240):

```sql
  elsif p_via_ingreso = 'consulta_externa' then
    v_medico := coalesce(p_medico_tratante_id,
      case when nullif(current_setting('app.ingreso_sin_tratante', true), '') is distinct from p_clave_idempotencia::text
            and app.medico_tratante_valido(app.personal_declarado(), v_servicio) then app.personal_declarado() end);
```

- **Qué marca:** `app.ingreso_sin_tratante`, local de la transacción. Su valor es la clave de idempotencia de
  ese ingreso, no un «sí»: solo vale para esa llamada.
- **Quién la pone:** únicamente `app.ingreso_tras_cirugia` (1261), justo antes de llamar y solo en el caso 3.
  No tiene permiso para nadie (`revoke … from public, anon, authenticated, service_role`): la usan por dentro
  `app.fn_cerrar_cirugia` y `app.fn_destino_tras_cirugia`.
- **Cómo se impide que la ponga un usuario:** `set_config` es de `pg_catalog` y la API solo expone los esquemas
  `public`, `graphql_public` y `app`; ninguna función expuesta deja fijar un ajuste con nombre libre. La API
  tampoco traduce cabeceras a ajustes `app.*` (solo `request.*`). Además la clave la calcula la base con el id
  de la cirugía. Y aun puesta, lo único que logra es dejar vacío un tratante, que hoy ya queda vacío cuando
  ingresa un residente.
- **Cómo se limpia:** `set_config('app.ingreso_sin_tratante', '', true)` al volver de la llamada y también en el
  manejador de errores. Si algo se escapara, muere con la transacción.
- **Mientras no exista el cambio:** los casos 1 y 2 funcionan. En el 3, si cierra un residente o el jefe, entra
  con el tratante vacío; si cierra un médico de base, el ingreso se deshace por dentro, la cirugía queda cerrada
  y dice «Falta ingresarlo» para elegir al tratante. Al fusionar el cambio pasa a entrar solo, sin tocar nada.

**Prueba con dos unidades** (corrida: pasa con el cambio y falla sin él). No depende de las migraciones de
Quirófano, así que puede ir con el cambio de Piso:

```sql
-- Tratante vacío al ingresar tras una cirugía. Dos unidades: A (médico de base c5, equipo d5) y B
-- (médico de base c8, equipo d8).
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000009999' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true), set_config('request.jwt.claims', '', true) $$;
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) values (pg_temp.u('d5'), true), (pg_temp.u('d8'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '99990005'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '99990008');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo,
                                         compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
create or replace function pg_temp.ingresar(clave uuid, nss text, via public.via_ingreso default 'consulta_externa',
                                            medico uuid default null) returns jsonb
language sql as $$
  select app.fn_ingresar_paciente(clave, 'Paciente de Prueba', via, nss, '1M1985OR', 'S52.3', 'Fractura en tres partes',
    p_medico_tratante_id => medico, p_lado => 'derecho', p_requiere_protocolo => false) $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
do $$
declare
  k uuid := gen_random_uuid();
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  -- Sin marca, como hoy: quien ingresa.
  assert (pg_temp.ingresar(gen_random_uuid(), '9000099991') ->> 'medico_tratante_id')::uuid = pg_temp.u('c5');
  -- Con la marca de ESTE ingreso: vacío.
  perform set_config('app.ingreso_sin_tratante', k::text, true);
  r := pg_temp.ingresar(k, '9000099992');
  assert r ->> 'resultado' = 'creada' and r -> 'medico_tratante_id' = 'null', r::text;
  -- La misma marca no alcanza a otro ingreso, ni a otra vía, ni quita al tratante que sí se mandó.
  assert (pg_temp.ingresar(gen_random_uuid(), '9000099993') ->> 'medico_tratante_id')::uuid = pg_temp.u('c5');
  k := gen_random_uuid();
  perform set_config('app.ingreso_sin_tratante', k::text, true);
  assert (pg_temp.ingresar(k, '9000099994', 'consulta_externa', pg_temp.u('c5')) ->> 'medico_tratante_id')::uuid = pg_temp.u('c5');
  k := gen_random_uuid();
  perform set_config('app.ingreso_sin_tratante', k::text, true);
  assert (pg_temp.ingresar(k, '9000099995', 'urgencias') ->> 'medico_tratante_id')::uuid = pg_temp.u('c5');
  -- La vecina, con la marca de A puesta: como siempre; y no ve los de A.
  perform pg_temp.como(pg_temp.u('d8'));
  assert (pg_temp.ingresar(gen_random_uuid(), '9000099996') ->> 'medico_tratante_id')::uuid = pg_temp.u('c8');
  assert (select count(*) from public.estancias) = 1;
  -- Marca borrada: nada queda para lo siguiente.
  perform set_config('app.ingreso_sin_tratante', '', true);
  assert (pg_temp.ingresar(gen_random_uuid(), '9000099997') ->> 'medico_tratante_id')::uuid = pg_temp.u('c8');
end $$;
reset role;
rollback;
```
