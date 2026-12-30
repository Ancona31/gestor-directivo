-- 1470 · Copia guardada de la programación (pedido 121; docs/especificacion/quirofano-colegiada.md).
--
-- · public.programaciones_guardadas: Mi servicio, UNA copia por servicio y día, tomada sola a las
--   23:59 del día anterior en la zona del hospital.
-- · public.colegiadas_guardadas: UNA copia por colegiada, tomada sola a las 23:59 del último día que
--   cubre, con cómo quedó al final.
-- · Se guardan aunque nadie haya liberado ni impreso, y ya no cambian (como los censos de 0680). Si la
--   tarea no corrió a su hora, la siguiente la toma tarde y `tomado_en` lo dice.
-- · Guardan lo mismo que lee la pantalla (app.ms_dias y app.mesa_dias), no una copia de su lógica.
-- · Quién las ve: la de Mi servicio, quien entra a Mi servicio de ese servicio; la de la colegiada,
--   quien ve la colegiada de ese hospital, con la regla de nombres de la mesa (app.mesa_ve, 1463)
--   aplicada al abrirla.
-- Lo que se guarda al liberar o al imprimir se queda igual.

-- ── 1. Las lecturas de la semana, por días y con la sesión que se les dé ──────
CREATE OR REPLACE FUNCTION app.ms_dias(s jsonb, p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_servicio uuid := (s ->> 'servicio')::uuid;
  v_sh uuid := (s ->> 'sh')::uuid;
  v_lunes date := date_trunc('week', p_desde)::date;
  v_ciclos jsonb;
  v_fase text;
  v_reglas record;
  v_salas uuid[];
  v_turnos jsonb[] := '{}';
  t record;
begin
  v_ciclos := app.colegiada_de_semana(v_unidad, v_lunes);
  v_fase := coalesce(v_ciclos #>> '{principal,fase}', 'sin_ciclo');
  select * into v_reglas from app.mesa_reglas(v_unidad);
  if v_sh is not null then
    v_salas := array(select x.id from public.salas x
                      where x.unidad_id = v_unidad and x.quitada_en is null and app.sala_propia_de(v_unidad, x.id) = v_sh);
    for t in select x.* from app.mesa_turnos_de(v_unidad, p_desde, p_hasta, v_salas) x loop
      v_turnos := v_turnos || app.ms_turno_json_con(s, t.sala_id, t.fecha, t.turno, t.abierto, t.horas);
    end loop;
  end if;
  return jsonb_build_object(
    'lunes', v_lunes,
    'dias', (select jsonb_agg(p_desde + i order by i) from generate_series(0, p_hasta - p_desde) i),
    'hoy', app.hoy_de_la_unidad(v_unidad),
    'zona', app.zona_horaria_unidad(v_unidad),
    'servicio', (select x from jsonb_array_elements(app.mesa_servicios_json(v_unidad)) x where x ->> 'id' = v_sh::text),
    'reglas', jsonb_build_object('espaciosPorTurno', v_reglas.n, 'extraSiSobranMin', v_reglas.umbral,
                                 'tiempoSalaMin', app.ms_tiempo_sala(v_unidad)),
    'salas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'orden', x.orden,
                                                           'ofreceLibres', x.ofrece_libres)
                                        order by x.orden, x.nombre, x.id)
                         from public.salas x
                        where x.unidad_id = v_unidad and x.quitada_en is null and v_sh is not null
                          and app.sala_propia_de(v_unidad, x.id) = v_sh), '[]'::jsonb),
    'turnos', to_jsonb(v_turnos),
    -- Lo del servicio en salas de la colegiada: solo lectura.
    'franjaColegiada', coalesce((select jsonb_agg(jsonb_build_object(
                                   'programacionId', p.id, 'salaNombre', sa.nombre, 'fecha', p.fecha, 'turno', p.turno,
                                   'inicio', p.inicio, 'fin', p.fin, 'paciente', j -> 'paciente',
                                   'complemento', j -> 'complemento', 'estado', j -> 'estado',
                                   'apartadaEn', p.colocada_en, 'apartadaPor', j -> 'colocadaPor')
                                   order by p.fecha, p.inicio, p.id)
                                  from public.programaciones_quirofano p
                                  join public.salas sa on sa.id = p.sala_id and sa.unidad_id = p.unidad_id
                                  cross join lateral app.mesa_cirugia_json(p, true) j
                                 where p.unidad_id = v_unidad and p.servicio_id = v_servicio and p.cirugia_id is not null
                                   and p.liberada_en is null and p.fecha between p_desde and p_hasta
                                   and app.sala_propia_de(v_unidad, p.sala_id) is distinct from v_sh), '[]'::jsonb),
    'fueraDeTurno', coalesce((select jsonb_agg(app.ms_cirugia_json(p, true) order by p.fecha, p.inicio)
                                from public.programaciones_quirofano p
                               where p.unidad_id = v_unidad and p.servicio_id = v_servicio and p.cirugia_id is not null
                                 and p.liberada_en is null and p.espacio is null and p.fecha between p_desde and p_hasta
                                 and app.sala_propia_de(v_unidad, p.sala_id) = v_sh), '[]'::jsonb),
    'festivos', (select coalesce(jsonb_object_agg(f.fecha, f.nombre), '{}'::jsonb)
                   from app.festivos_de_unidad(v_unidad, p_desde, p_hasta) f),
    'publicados', (select coalesce(jsonb_object_agg(z.fecha, z.en), '{}'::jsonb)
                     from (select d.fecha, max(d.publicada_en) as en from public.publicaciones_dia d
                            where d.servicio_id = v_servicio and d.unidad_id = v_unidad
                              and d.fecha between p_desde and p_hasta group by d.fecha) z),
    'faseJunta', v_fase, 'ciclos', v_ciclos -> 'ciclos',
    'puedeProgramar', coalesce((s ->> 'puede')::boolean, false),
    'generadoEn', now());
end
$function$;

revoke all on function app.ms_dias(jsonb, date, date) from public, anon, authenticated, service_role;

create or replace function app.ms_semana(p_lunes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.ms_sesion_json();
begin
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  return app.ms_dias(s, p_lunes, p_lunes + 6);
end $$;

CREATE OR REPLACE FUNCTION app.mesa_dias(s jsonb, p_desde date, p_hasta date, v_ciclos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_fase text;
  v_turnos jsonb[] := '{}';
  t record;
  v_reglas record;
begin
  v_fase := coalesce(v_ciclos #>> '{principal,fase}', 'sin_ciclo');
  select * into v_reglas from app.mesa_reglas(v_unidad);
  for t in select x.* from app.mesa_turnos_de(v_unidad, p_desde, p_hasta) x loop
    v_turnos := v_turnos || app.mesa_turno_json_con(s, t.sala_id, t.fecha, t.turno, t.abierto, t.horas, true);
  end loop;
  return jsonb_build_object(
    'lunes', date_trunc('week', p_desde)::date,
    'dias', (select jsonb_agg(p_desde + i order by i) from generate_series(0, p_hasta - p_desde) i),
    'fase', v_fase, 'ciclo', nullif(v_ciclos -> 'principal', 'null'::jsonb) - 'fase',
    'ciclos', v_ciclos -> 'ciclos', 'rol', s ->> 'rol',
    'miServicioHospitalId', s -> 'sh',
    'reglas', jsonb_build_object('espaciosPorTurno', v_reglas.n, 'extraSiSobranMin', v_reglas.umbral),
    'salas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'orden', x.orden)
                                        order by x.orden, x.nombre, x.id)
                         from public.salas x where x.unidad_id = v_unidad and x.quitada_en is null), '[]'::jsonb),
    'turnos', to_jsonb(v_turnos),
    'servicios', app.mesa_servicios_json(v_unidad),
    'fueraDeTurno', coalesce((select jsonb_agg(app.mesa_cirugia_json(p, app.mesa_ve(s, p.servicio_hospital_id, 'cirugia', p.cirugia_id))
                                               order by p.fecha, p.inicio)
                                from public.programaciones_quirofano p
                               where p.unidad_id = v_unidad and p.liberada_en is null and p.espacio is null
                                 and p.fecha between p_desde and p_hasta), '[]'::jsonb),
    'peticiones', coalesce((select jsonb_agg(app.mesa_peticion_json(s, k) order by k.pedida_en)
                              from public.mesa_peticiones k
                              join public.programaciones_quirofano p on p.id = k.programacion_id and p.unidad_id = k.unidad_id
                             where k.unidad_id = v_unidad and k.estado = 'pendiente'
                               and p.fecha between p_desde and p_hasta
                               and ((s ->> 'moderador')::boolean
                                    or k.pide_servicio_hospital_id::text = s ->> 'sh'
                                    or p.servicio_hospital_id::text = s ->> 'sh')), '[]'::jsonb),
    'porAutorizar', (select count(*) from public.colegiada_solicitudes_cambio x
                      where x.unidad_id = v_unidad and x.mesa and x.estado = 'pendiente'
                        and ((s ->> 'moderador')::boolean or x.servicio_hospital_id::text = s ->> 'sh')),
    'presentes', (select count(*) from public.colegiada_asistencias a
                   where a.unidad_id = v_unidad and a.ciclo_id = (v_ciclos #>> '{principal,id}')::uuid and a.presente),
    'generadoEn', now());
end
$function$;

revoke all on function app.mesa_dias(jsonb, date, date, jsonb) from public, anon, authenticated, service_role;

create or replace function app.mesa_semana(p_lunes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
begin
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  return app.mesa_dias(s, p_lunes, p_lunes + 6, app.colegiada_de_semana((s ->> 'unidad')::uuid, p_lunes));
end $$;

-- ── 2. Las tablas ─────────────────────────────────────────────────────────────
create table public.programaciones_guardadas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null,
  servicio_id uuid not null,
  fecha date not null,
  zona_horaria text not null,
  -- Las 23:59 del día anterior en la zona del hospital: cuándo tocaba.
  programado_para timestamptz not null,
  tomado_en timestamptz not null,
  forma smallint not null default 1 check (forma = 1),
  cirugias integer not null check (cirugias >= 0),
  contenido jsonb not null check (jsonb_typeof(contenido) = 'object' and contenido ? 'lectura'),
  unique (servicio_id, fecha),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  check (tomado_en >= programado_para)
);
comment on table public.programaciones_guardadas is
  'Copia de la programación de Mi servicio, una por servicio y día, tomada a las 23:59 del día anterior (1470). La escribe solo app.guardar_programaciones; no cambia ni se borra.';

create table public.colegiadas_guardadas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null,
  -- El servicio que lleva la colegiada (el de colegiada_ciclos).
  servicio_id uuid not null,
  ciclo_id uuid not null,
  desde date not null,
  hasta date not null,
  zona_horaria text not null,
  -- Las 23:59 del último día que cubre, en la zona del hospital: cuándo tocaba.
  programado_para timestamptz not null,
  tomado_en timestamptz not null,
  forma smallint not null default 1 check (forma = 1),
  cirugias integer not null check (cirugias >= 0),
  -- La mesa como la ve quien no ve nombres, y aparte cada cirugía completa por su programación.
  contenido jsonb not null check (jsonb_typeof(contenido) = 'object' and contenido ? 'lectura'),
  completas jsonb not null check (jsonb_typeof(completas) = 'object'),
  unique (unidad_id, ciclo_id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (ciclo_id, unidad_id) references public.colegiada_ciclos (id, unidad_id),
  check (hasta >= desde),
  check (tomado_en >= programado_para)
);
comment on table public.colegiadas_guardadas is
  'Copia de la mesa de cada colegiada como quedó a las 23:59 de su último día (1470). La escribe solo app.guardar_programaciones; se lee con app.colegiada_guardada. No cambia ni se borra.';
create index colegiadas_guardadas_unidad_desde on public.colegiadas_guardadas (unidad_id, desde desc);

create or replace function app.copia_programacion_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'Una programación guardada no se %', case tg_op when 'DELETE' then 'borra' else 'modifica' end
    using errcode = 'P0001';
end $$;
revoke all on function app.copia_programacion_fija() from public, anon, authenticated, service_role;
create trigger fijo before update or delete on public.programaciones_guardadas
  for each row execute function app.copia_programacion_fija();
create trigger fijo before update or delete on public.colegiadas_guardadas
  for each row execute function app.copia_programacion_fija();

alter table public.programaciones_guardadas enable row level security;
alter table public.programaciones_guardadas force row level security;
alter table public.colegiadas_guardadas enable row level security;
alter table public.colegiadas_guardadas force row level security;
revoke all on public.programaciones_guardadas, public.colegiadas_guardadas from anon, authenticated, service_role;
grant select on public.programaciones_guardadas to authenticated;
-- El contenido de la colegiada solo sale por app.colegiada_guardada, que decide los nombres.
grant select (id, unidad_id, ciclo_id, desde, hasta, zona_horaria, programado_para, tomado_en, cirugias)
  on public.colegiadas_guardadas to authenticated;
create policy programaciones_guardadas_leer on public.programaciones_guardadas for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal'));
create policy colegiadas_guardadas_leer on public.colegiadas_guardadas for select to authenticated
  using (unidad_id = (select app.unidad_quirofano()) and (select app.ve_colegiada()));

-- ── 3. Lo que la pantalla lee aparte: las alergias, como estaban ──────────────
-- Por programación, con la forma de `alergiasDe` (src/lib/dominio/quirofano/alergias.ts). `servicio`
-- es de quién son: al abrir la copia de la colegiada solo salen las del servicio de quien mira.
create or replace function app.copia_alergias(p_unidad uuid, p_programaciones uuid[]) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_object_agg(p.id, jsonb_build_object(
           'servicio', c.servicio_id,
           'operadaEn', case when c.estado = 'realizada' then c.estancia_id end,
           'paciente', jsonb_build_object(
             'alergias', to_jsonb(pa.alergias), 'sin_alergias_conocidas', pa.sin_alergias_conocidas,
             'unidades', jsonb_build_object('zona_horaria', app.zona_horaria_unidad(p.unidad_id)),
             'estancias', coalesce((select jsonb_agg(jsonb_build_object(
                                             'id', e.id, 'creado_en', e.creado_en, 'egreso_en', e.egreso_en,
                                             'invalidada_en', e.invalidada_en,
                                             'pendientes', coalesce((select jsonb_agg(jsonb_build_object('estado', x.estado, 'cerrado_en', x.cerrado_en))
                                                                       from public.pendientes x
                                                                      where x.estancia_id = e.id and x.servicio_id = e.servicio_id
                                                                        and x.tipo = 'preguntar_alergias'), '[]'::jsonb)))
                                      from public.estancias e
                                     where e.paciente_id = pa.id and e.unidad_id = pa.unidad_id
                                       and e.servicio_id = c.servicio_id), '[]'::jsonb)))), '{}'::jsonb)
    from public.programaciones_quirofano p
    join public.cirugias c on c.id = p.cirugia_id and c.servicio_id = p.servicio_id
    join public.pacientes pa on pa.id = c.paciente_id
   where p.unidad_id = p_unidad and p.id = any (p_programaciones)
$$;
revoke all on function app.copia_alergias(uuid, uuid[]) from public, anon, authenticated, service_role;

-- Las cirugías que trae una lectura, en sus lugares y fuera de turno.
create or replace function app.copia_cirugias(p_lectura jsonb) returns setof jsonb
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select e -> 'cirugia'
    from jsonb_array_elements(p_lectura -> 'turnos') t
   cross join lateral jsonb_array_elements(t -> 'espacios') e
   where e -> 'cirugia' ->> 'programacionId' is not null
  union all
  select x from jsonb_array_elements(p_lectura -> 'fueraDeTurno') x
$$;
revoke all on function app.copia_cirugias(jsonb) from public, anon, authenticated, service_role;

-- La tarea lee «como el servicio» (0680): fija el contexto de su transacción; quien la llama lo quita.
create or replace function app.copia_contexto(p_servicio uuid, p_unidad uuid) returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  insert into privado.servicio_de_tarea (txid, servicio_id, unidad_id)
  values (txid_current(), p_servicio, p_unidad)
  on conflict (txid) do update set servicio_id = excluded.servicio_id, unidad_id = excluded.unidad_id;
  if app.servicio_id() is distinct from p_servicio then
    raise exception 'La tarea no puede leer como el servicio %', p_servicio using errcode = '42501';
  end if;
end $$;
revoke all on function app.copia_contexto(uuid, uuid) from public, anon, authenticated, service_role;

-- ── 4. Guardar ────────────────────────────────────────────────────────────────
-- Mi servicio: desde las 23:59, la del día que sigue; durante ese día, si faltó, la toma tarde. Los
-- días pasados no se reconstruyen. Devuelve si la guardó.
create or replace function app.guardar_programacion_del_servicio(p_servicio uuid, p_ahora timestamptz default now())
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid;
  v_zona text;
  v_dia date;
  v_ids uuid[];
  l jsonb;
  v_n integer;
begin
  -- Sin lugar en el quirófano del hospital no hay programación que guardar.
  select sv.unidad_id into v_unidad
    from public.servicios sv
   where sv.id = p_servicio and sv.activo
     and exists (select from public.servicios_hospital h
                  where h.servicio_argus_id = sv.id and h.unidad_id = sv.unidad_id and h.quitado_en is null);
  if v_unidad is null then
    return false;
  end if;
  v_zona := app.zona_horaria_unidad(v_unidad);
  v_dia := ((p_ahora at time zone v_zona) + interval '1 minute')::date;
  if exists (select from public.programaciones_guardadas g where g.servicio_id = p_servicio and g.fecha = v_dia) then
    return false;
  end if;
  perform app.copia_contexto(p_servicio, v_unidad);
  l := app.ms_dias(app.ms_sesion_json(), v_dia, v_dia);
  -- Todas las del servicio que se ven: en sus salas (también las no realizadas), fuera de turno y en la colegiada.
  v_ids := array(select distinct (x ->> 'programacionId')::uuid
                   from (select x from app.copia_cirugias(l) x
                         union all select x from jsonb_array_elements(l -> 'franjaColegiada') x
                         union all select n from jsonb_array_elements(l -> 'turnos') t
                                    cross join lateral jsonb_array_elements(t -> 'noRealizadas') n) y
                  where not y.x ? 'servicioHospitalId' or y.x ->> 'servicioHospitalId' = l -> 'servicio' ->> 'id');
  insert into public.programaciones_guardadas (unidad_id, servicio_id, fecha, zona_horaria, programado_para, tomado_en,
                                               cirugias, contenido)
  values (v_unidad, p_servicio, v_dia, v_zona, (v_dia::timestamp - interval '1 minute') at time zone v_zona, p_ahora,
          (select count(*) from public.programaciones_quirofano p where p.id = any (v_ids) and p.liberada_en is null),
          jsonb_build_object(
            'lectura', l,
            'alergias', app.copia_alergias(v_unidad, v_ids),
            'cirugiaDe', (select coalesce(jsonb_object_agg(p.id, p.cirugia_id), '{}'::jsonb)
                            from public.programaciones_quirofano p where p.id = any (v_ids) and p.unidad_id = v_unidad),
            'material', (select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb)
                           from app.estados_material(array(select p.cirugia_id from public.programaciones_quirofano p
                                                            where p.id = any (v_ids) and p.unidad_id = v_unidad
                                                              and p.cirugia_id is not null limit 500)) m)))
  on conflict (servicio_id, fecha) do nothing;
  get diagnostics v_n = row_count;
  delete from privado.servicio_de_tarea where txid = txid_current();
  return v_n > 0;
end $$;
revoke all on function app.guardar_programacion_del_servicio(uuid, timestamptz) from public, anon, authenticated, service_role;

-- La colegiada: desde las 23:59 de su último día; si la tarea no corrió, hasta una semana después.
create or replace function app.guardar_colegiada(p_ciclo uuid, p_ahora timestamptz default now()) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.colegiada_ciclos;
  v_zona text;
  v_para timestamptz;
  v_j jsonb;
  l jsonb;
  v_ids uuid[];
  v_n integer;
begin
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo;
  if c.id is null then
    return false;
  end if;
  v_zona := app.zona_horaria_unidad(c.unidad_id);
  v_para := (upper(c.rango)::timestamp - interval '1 minute') at time zone v_zona;
  if p_ahora < v_para or p_ahora > v_para + interval '7 days'
     or exists (select from public.colegiadas_guardadas g where g.unidad_id = c.unidad_id and g.ciclo_id = c.id) then
    return false;
  end if;
  perform app.copia_contexto(c.servicio_id, c.unidad_id);
  v_j := app.mesa_ciclo_json(c) || jsonb_build_object(
           'fase', app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en, app.colegiada_pausada(c.unidad_id), now()));
  -- Como quien no ve el nombre de nadie; las completas van aparte.
  l := app.mesa_dias(jsonb_build_object('unidad', c.unidad_id, 'anfitrion', c.servicio_id, 'personal_id', null,
                                        'rol', 'lector', 'moderador', false, 'sh', null, 'argus', null),
                     lower(c.rango), upper(c.rango) - 1,
                     jsonb_build_object('ciclos', jsonb_build_array(v_j), 'principal', v_j));
  v_ids := array(select distinct (x ->> 'programacionId')::uuid from app.copia_cirugias(l) x);
  insert into public.colegiadas_guardadas (unidad_id, servicio_id, ciclo_id, desde, hasta, zona_horaria, programado_para,
                                           tomado_en, cirugias, contenido, completas)
  values (c.unidad_id, c.servicio_id, c.id, lower(c.rango), upper(c.rango) - 1, v_zona, v_para, p_ahora, cardinality(v_ids),
          jsonb_build_object('lectura', l, 'alergias', app.copia_alergias(c.unidad_id, v_ids)),
          coalesce((select jsonb_object_agg(p.id, app.mesa_cirugia_json(p, true))
                      from public.programaciones_quirofano p where p.id = any (v_ids) and p.unidad_id = c.unidad_id), '{}'::jsonb))
  on conflict (unidad_id, ciclo_id) do nothing;
  get diagnostics v_n = row_count;
  delete from privado.servicio_de_tarea where txid = txid_current();
  return v_n > 0;
end $$;
revoke all on function app.guardar_colegiada(uuid, timestamptz) from public, anon, authenticated, service_role;

-- Las de un hospital que ya terminaron y no tienen copia. El error de una no detiene a las demás.
create or replace function app.guardar_colegiadas_de_la_unidad(p_unidad uuid, p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r record;
  n integer := 0;
begin
  -- Días de margen: la hora exacta, en la zona del hospital, la decide guardar_colegiada.
  for r in select c.id from public.colegiada_ciclos c
            where c.unidad_id = p_unidad
              and upper(c.rango) between (p_ahora at time zone 'UTC')::date - 9 and (p_ahora at time zone 'UTC')::date + 2
              and not exists (select from public.colegiadas_guardadas g where g.unidad_id = c.unidad_id and g.ciclo_id = c.id)
            order by lower(c.rango) loop
    begin
      if app.guardar_colegiada(r.id, p_ahora) then
        n := n + 1;
      end if;
    exception when others then
      raise warning 'Copia de la colegiada %: % (%)', r.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;
revoke all on function app.guardar_colegiadas_de_la_unidad(uuid, timestamptz) from public, anon, authenticated, service_role;

-- La tarea: servicio por servicio y hospital por hospital, cada uno en su bloque. Devuelve cuántas guardó.
create or replace function app.guardar_programaciones(p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  u record;
  n integer := 0;
begin
  for s in select x.id from public.servicios x where x.activo order by x.id loop
    begin
      n := n + app.guardar_programacion_del_servicio(s.id, p_ahora)::integer;
    exception when others then
      raise warning 'Copia de la programación del servicio %: % (%)', s.id, sqlerrm, sqlstate;
    end;
  end loop;
  for u in select x.unidad_id from public.quirofano_unidad x order by x.unidad_id loop
    begin
      n := n + app.guardar_colegiadas_de_la_unidad(u.unidad_id, p_ahora);
    exception when others then
      raise warning 'Copias de la colegiada del hospital %: % (%)', u.unidad_id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;
revoke all on function app.guardar_programaciones(timestamptz) from public, anon, authenticated, service_role;

-- ── 5. Abrir la copia de una colegiada ────────────────────────────────────────
-- Los nombres, con la regla de la mesa para quien mira; las alergias, solo las de su servicio.
create or replace function app.copia_ve(s jsonb, p_cirugia jsonb) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select app.mesa_ve(s, (p_cirugia ->> 'servicioHospitalId')::uuid, 'cirugia', p.cirugia_id)
                     from public.programaciones_quirofano p
                    where p.id = (p_cirugia ->> 'programacionId')::uuid and p.unidad_id = (s ->> 'unidad')::uuid), false)
$$;
revoke all on function app.copia_ve(jsonb, jsonb) from public, anon, authenticated, service_role;

create or replace function app.colegiada_guardada(p_ciclo uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_servicio uuid := case when coalesce(app.ambito(), '') in ('jefe', 'personal') then app.servicio_id() end;
  g public.colegiadas_guardadas;
  l jsonb;
begin
  if not app.ve_colegiada() then
    raise exception 'Sin acceso a la colegiada' using errcode = '42501';
  end if;
  select * into g from public.colegiadas_guardadas x where x.unidad_id = v_unidad and x.ciclo_id = p_ciclo;
  if g.id is null then
    return null;
  end if;
  l := g.contenido -> 'lectura';
  l := l || jsonb_build_object(
    'rol', s ->> 'rol', 'miServicioHospitalId', s -> 'sh',
    'turnos', coalesce((select jsonb_agg(t || jsonb_build_object('espacios',
                          coalesce((select jsonb_agg(case when app.copia_ve(s, e -> 'cirugia')
                                                          then e || jsonb_build_object('cirugia', coalesce(g.completas -> (e -> 'cirugia' ->> 'programacionId'), e -> 'cirugia'))
                                                          else e end order by eo)
                                      from jsonb_array_elements(t -> 'espacios') with ordinality z (e, eo)), '[]'::jsonb)) order by o)
                          from jsonb_array_elements(l -> 'turnos') with ordinality y (t, o)), '[]'::jsonb),
    'fueraDeTurno', coalesce((select jsonb_agg(case when app.copia_ve(s, x)
                                                    then coalesce(g.completas -> (x ->> 'programacionId'), x) else x end order by o)
                                from jsonb_array_elements(l -> 'fueraDeTurno') with ordinality y (x, o)), '[]'::jsonb));
  return jsonb_build_object(
    'copia', jsonb_build_object('id', g.id, 'ciclo_id', g.ciclo_id, 'desde', g.desde, 'hasta', g.hasta,
                                'zona_horaria', g.zona_horaria, 'programado_para', g.programado_para,
                                'tomado_en', g.tomado_en, 'cirugias', g.cirugias),
    'lectura', l,
    'alergias', (select coalesce(jsonb_object_agg(a.key, a.value), '{}'::jsonb)
                   from jsonb_each(g.contenido -> 'alergias') a where a.value ->> 'servicio' = v_servicio::text));
end $$;
revoke all on function app.colegiada_guardada(uuid) from public, anon, service_role;
grant execute on function app.colegiada_guardada(uuid) to authenticated;

-- ── 6. Programación: cada minuto ──────────────────────────────────────────────
-- Cada hospital tiene su zona: la tarea corre seguido y cada servicio decide si ya son sus 23:59.
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa guardar_programaciones (normal en el Postgres local de pruebas)';
    return;
  end if;
  create extension if not exists pg_cron;
  if not has_function_privilege('cron.schedule(text, text, text)', 'EXECUTE') then
    raise exception 'El rol % no puede ejecutar cron.schedule; concédelo antes de esta migración',
      current_user using errcode = '42501';
  end if;
  perform cron.schedule('guardar_programaciones', '* * * * *', 'select app.guardar_programaciones()');
end $$;
