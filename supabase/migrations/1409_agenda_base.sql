-- 1409 (número provisional) · Agenda del servicio, base (fase 11, pedido 117).
-- Contexto: docs/especificacion/administrativo.md §1 (lo que confirmó Ángel) y §2.
--
-- Qué agrega:
--   1. Ausencias: tipo «curso o congreso», suplente (uno solo, puede faltar) y los días en que un residente ausente sí
--      cubre su guardia («la cubre»). Se pueden cambiar; antes solo se quitaban y se volvían a crear.
--   2. suplencias_guardia: quién suple en la guardia de un día. Solo registra.
--   3. eventos_servicio: sesión, junta, COCOIT, clase u otro, un día o cada semana.
--   4. fechas_sin_vacaciones: en las que ningún residente sale de vacaciones. Avisa, no impide.
--   5. reglas_residentes: periodos y días hábiles al año, y el mínimo por guardia.
--   6. decisiones_r1: cada año, rearmar las guardias o solo cambiar a quien entra y sale.
--   7. app.agenda_del_servicio: la lectura de la agenda. A quien no es jefe no se le envía el tipo de una ausencia ajena.
--
-- Nada de esto impide, decide ni envía nada solo. Lo captura el jefe o su suplente (app.jefatura_de_la_sesion).
-- Festivos (0870), cirugías (app.tablero_servicio) y guardia del día (0186) ya existían y se usan como están.

-- ── 1. Ausencias ──────────────────────────────────────────────────────────────
alter type public.tipo_ausentismo add value if not exists 'curso';

alter table public.ausentismos
  add column suplente_id uuid,
  add column cubre_dias date[] not null default '{}',
  add constraint ausentismos_suplente_del_servicio foreign key (suplente_id, servicio_id) references public.personal (id, servicio_id),
  add constraint ausentismos_suplente_es_otro check (suplente_id <> personal_id);
create index ausentismos_suplente on public.ausentismos (suplente_id) where suplente_id is not null and anulado_en is null;
comment on column public.ausentismos.suplente_id is
  'Médico de base que lo suple en consulta y quirófano: siempre uno solo. Nulo: todavía sin suplente (se nota en la agenda).';
comment on column public.ausentismos.cubre_dias is
  'Días de su guardia que el residente ausente sí cubre («la cubre»). Siempre dentro de la ausencia.';

-- ── 2 a 6. Tablas nuevas ──────────────────────────────────────────────────────
create table public.suplencias_guardia (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null,
  servicio_id uuid not null,
  dia date not null,
  -- Nulo: se quitó.
  residente_id uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (servicio_id, dia),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (residente_id, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.suplencias_guardia is
  'Residente que suple en la guardia de un día en que falta alguien: remedio que autoriza el jefe. Solo cuenta mientras falte alguien.';

create table public.eventos_servicio (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null,
  servicio_id uuid not null,
  tipo text not null check (tipo in ('sesion', 'junta', 'cocoit', 'clase', 'otro')),
  nombre text check (nombre = btrim(nombre) and length(nombre) between 1 and 80),
  dia date not null check (dia between date '2000-01-01' and date '2199-12-31'),
  -- Hora del hospital.
  hora time not null,
  -- Cada semana desde `dia`, menos `sin_dias` («Solo este día» y «Quitar este día»).
  semanal boolean not null default false,
  sin_dias date[] not null default '{}',
  anulado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check ((tipo = 'otro') = (nombre is not null)),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
create index eventos_servicio_vigentes on public.eventos_servicio (servicio_id, dia) where anulado_en is null;
comment on table public.eventos_servicio is 'Eventos de la agenda del servicio, de un día o de cada semana. Nunca se borran: se anulan.';

create table public.fechas_sin_vacaciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null,
  servicio_id uuid not null,
  desde date not null,
  hasta date not null,
  motivo text check (motivo = btrim(motivo) and length(motivo) between 1 and 80),
  anulado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (hasta >= desde),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  constraint fechas_sin_vacaciones_no_se_enciman
    exclude using gist (servicio_id with =, daterange(desde, hasta, '[]') with &&) where (anulado_en is null)
);
comment on table public.fechas_sin_vacaciones is
  'Fechas en que ningún residente sale de vacaciones. Las marca el jefe cada año; ninguna viene de fábrica. Solo avisa.';

create table public.reglas_residentes (
  servicio_id uuid primary key,
  unidad_id uuid not null,
  periodos integer not null check (periodos between 1 and 6),
  dias_periodo integer not null check (dias_periodo between 1 and 30),
  minimo_guardia integer not null check (minimo_guardia between 0 and 10),
  grado_alto text check (grado_alto in ('R1', 'R2', 'R3', 'R4')),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
comment on table public.reglas_residentes is
  'Vacaciones de residentes al año y mínimo por guardia. Sin renglón valen las de fábrica (app.reglas_residentes_de). grado_alto: al menos uno de ese grado o más; nulo, no se pide.';

create table public.decisiones_r1 (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null,
  servicio_id uuid not null,
  anio integer not null check (anio between 2000 and 2199),
  -- Nula: el jefe todavía no decide.
  decision text check (decision in ('rearmar', 'cambiar')),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (servicio_id, anio),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
comment on table public.decisiones_r1 is
  'Al entrar los R1 (1 de marzo): rearmar todas las guardias o solo cambiar a quien entra y sale. Solo registra lo que decidió el jefe.';

-- Se leen con app.agenda_del_servicio y se escriben con las funciones de abajo: nadie las toca directo. La política queda
-- por si algún día se da el permiso.
do $$
declare
  t text;
begin
  foreach t in array array['suplencias_guardia', 'eventos_servicio', 'fechas_sin_vacaciones', 'reglas_residentes', 'decisiones_r1'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('create policy %I on public.%I for select to authenticated using (servicio_id = (select app.servicio_id()))', t || '_leer', t);
    execute format('create trigger tocar before update on public.%I for each row execute function app.tocar_fila()', t);
    execute format('create trigger en_vivo after insert or update on public.%I for each row execute function app.en_vivo_avisar(%L)', t, '-');
  end loop;
end $$;
create trigger en_vivo after insert or update on public.ausentismos
  for each row execute function app.en_vivo_avisar('-');
call auditoria.activar('public.suplencias_guardia', '{version}');
call auditoria.activar('public.eventos_servicio', '{version}');
call auditoria.activar('public.fechas_sin_vacaciones', '{version}');
call auditoria.activar('public.reglas_residentes', '{version}', '{servicio_id}');
call auditoria.activar('public.decisiones_r1', '{version}');

-- La huella del sondeo de respaldo suma lo de la agenda a lo que ya miraba.
do $$
declare
  v text := pg_get_functiondef('app.en_vivo_version()'::regprocedure);
  v_fin constant text := 'from public.prioridad_no_se_pudo x
      where x.servicio_id = v_servicio)';
  v_mas text;
begin
  if position(v_fin in v) = 0 then
    raise exception 'app.en_vivo_version ya no es la que se esperaba';
  end if;
  select string_agg(format(',
    (select count(*) || ''.'' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.%I x
      where x.servicio_id = v_servicio)', t), '' order by t) into v_mas
    from unnest(array['ausentismos', 'suplencias_guardia', 'eventos_servicio', 'fechas_sin_vacaciones', 'reglas_residentes', 'decisiones_r1']) t;
  execute replace(v, v_fin, v_fin || v_mas);
end $$;

-- ── «La cubre» en la guardia de un día ────────────────────────────────────────
-- Igual que en 0270, salvo que un ausente que cubre ese día no falta. La usan también Hoy, la entrega y el calendario
-- de guardias, así que dicen lo mismo que la agenda. El suplente de guardia no entra aquí: solo se registra.
create or replace function app.cobertura_personas(servicio uuid, dia date, guardia uuid)
returns table (id uuid, nombre text, grado text, ausente boolean, motivo text, ausente_hasta date)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.id, p.nombre_completo, r.grado, au.desde is not null,
         case when au.desde is not null and app.motivo_ausencia_visible(p.id) then au.tipo::text end,
         au.hasta
    from public.guardia_asignaciones a
    join public.personal p on p.id = a.residente_id and p.activo
    join public.residentes r on r.personal_id = p.id
    left join lateral (
      select x.desde, x.hasta, x.tipo from public.ausentismos x
       where x.personal_id = p.id and x.anulado_en is null and dia between x.desde and x.hasta
         and dia <> all (x.cubre_dias)
       limit 1) au on true
   where guardia is not null and a.guardia_id = guardia and a.servicio_id = servicio
     and a.anulado_en is null and a.desde <= dia and (a.hasta is null or a.hasta >= dia)
     and (r.fin_rotacion is null or r.fin_rotacion >= dia)
$$;

-- ── Piezas internas ───────────────────────────────────────────────────────────
-- Lo que se vio de un renglón que se quita: si algo cambió mientras tanto, choca (nadie quita lo que no vio).
create function app.agenda_revisar_quitar(p_tabla text, p_registro uuid, p_visto jsonb, p_ahora jsonb, p_columnas jsonb default '{}')
returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.revisar_guardado('acceso', p_tabla, p_registro, p_visto, p_ahora,
    (select jsonb_object_agg(k, 'se quita') from jsonb_object_keys(p_ahora) k), p_columnas);
end $$;

create function app.agenda_ausencia_datos(a public.ausentismos) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('tipo', a.tipo, 'desde', a.desde, 'hasta', a.hasta, 'suplente', a.suplente_id, 'cubre', a.cubre_dias)
$$;

create function app.agenda_evento_datos(e public.eventos_servicio) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('tipo', e.tipo, 'nombre', e.nombre, 'dia', e.dia, 'hora', to_char(e.hora, 'HH24:MI'), 'semanal', e.semanal)
$$;

create function app.reglas_residentes_de(p_servicio uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select jsonb_build_object('periodos', r.periodos, 'dias_periodo', r.dias_periodo,
                                             'minimo_guardia', r.minimo_guardia, 'grado_alto', r.grado_alto)
                     from public.reglas_residentes r where r.servicio_id = p_servicio),
                  '{"periodos": 2, "dias_periodo": 10, "minimo_guardia": 2, "grado_alto": "R3"}')
$$;

-- Los datos que manda la pantalla: ninguno de más.
create function app.agenda_exigir_datos(p_datos jsonb, p_validos text[], p_todos boolean) returns void
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if jsonb_typeof(p_datos) is distinct from 'object' or p_datos = '{}'
     or exists (select from jsonb_object_keys(p_datos) k where k <> all (p_validos))
     or (p_todos and not p_datos ?& p_validos) then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
end $$;

-- Pone, cambia o quita (nulo) al suplente de la guardia de un día. p_visto: {"residente": …}, o nulo sin protección.
create function app.agenda_poner_suplente_guardia(
  j public.personal, p_dia date, p_residente uuid, p_visto jsonb, p_repetido boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x public.suplencias_guardia;
  v_ahora jsonb;
  v_nuevo jsonb := jsonb_build_object('residente', p_residente);
  v_guardia jsonb;
  v_columnas constant jsonb := '{"residente": ["residente_id"]}';
begin
  if p_dia is null then
    raise exception 'Falta el día' using errcode = '22023';
  end if;
  insert into public.suplencias_guardia (unidad_id, servicio_id, dia) values (j.unidad_id, j.servicio_id, p_dia)
  on conflict (servicio_id, dia) do nothing;
  select * into x from public.suplencias_guardia s where s.servicio_id = j.servicio_id and s.dia = p_dia for update;
  v_ahora := jsonb_build_object('residente', x.residente_id);
  if p_repetido then
    perform app.revisar_repetido('public.suplencias_guardia', x.id, v_ahora, v_nuevo, v_columnas);
    return;
  end if;
  if app.revisar_guardado('acceso', 'public.suplencias_guardia', x.id, p_visto, v_ahora, v_nuevo, v_columnas) = 'igual' then
    return;
  end if;
  if p_residente is not null and not exists (
      select from public.personal p join public.residentes r on r.personal_id = p.id and r.servicio_id = p.servicio_id
       where p.id = p_residente and p.servicio_id = j.servicio_id and p.unidad_id = j.unidad_id and p.activo) then
    raise exception 'Ese residente no es del servicio' using errcode = 'P0002';
  end if;
  if p_residente is not null then
    v_guardia := app.cobertura_guardia(j.servicio_id, p_dia);
    if jsonb_array_length(v_guardia -> 'faltan') = 0 then
      raise exception 'Ese día no falta nadie en la guardia' using errcode = 'P0001', hint = 'nadie_falta';
    end if;
    if v_guardia -> 'cubren' @> jsonb_build_array(jsonb_build_object('id', p_residente))
       or exists (select from public.ausentismos a where a.servicio_id = j.servicio_id and a.personal_id = p_residente
                    and a.anulado_en is null and p_dia between a.desde and a.hasta) then
      raise exception 'Ese residente está ausente o ya está en la guardia' using errcode = 'P0001', hint = 'suplente_no_disponible';
    end if;
  end if;
  update public.suplencias_guardia s set residente_id = p_residente where s.id = x.id and s.servicio_id = j.servicio_id;
end $$;

-- Al quitar o acortar una ausencia, la guardia en que ya no falta nadie se queda sin suplente.
create function app.agenda_soltar_suplentes(j public.personal, p_desde date, p_hasta date) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  -- Siempre por día: dos guardados a la vez se esperan, no se traban.
  perform 1 from public.suplencias_guardia s
    where s.servicio_id = j.servicio_id and s.dia between p_desde and p_hasta order by s.dia for update;
  update public.suplencias_guardia s set residente_id = null
   where s.servicio_id = j.servicio_id and s.dia between p_desde and p_hasta and s.residente_id is not null
     and not exists (select from app.guardia_del_dia(j.servicio_id, s.dia) g
                      cross join lateral app.cobertura_personas(j.servicio_id, s.dia, g.guardia_id) c where c.ausente);
end $$;

-- ── Guardar ───────────────────────────────────────────────────────────────────
-- Una ausencia nueva (p_id nulo) o los datos que cambian de una que ya existe.
--   p_datos: {"tipo", "desde", "hasta", "suplente", "cubre"}; al cambiar, solo los que se tocan.
--   p_guardias: {"2026-12-30": residente o null}, los suplentes de guardia puestos en la misma hoja.
--   p_visto: lo visto de esos datos y, en «guardias», de esos días.
create function app.fn_guardar_ausencia(
  p_id uuid, p_persona uuid, p_datos jsonb, p_guardias jsonb default '{}', p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  a public.ausentismos;
  p public.personal;
  v_previo jsonb;
  v_ahora jsonb;
  v_todo jsonb;
  v_nuevo jsonb;
  v_desde date;
  v_hasta date;
  v_suplente uuid;
  v_cubre date[];
  g record;
  v_columnas constant jsonb := '{"suplente": ["suplente_id"], "cubre": ["cubre_dias"]}';
begin
  if p_id is null then
    p_datos := '{"cubre": []}' || p_datos;
  end if;
  perform app.agenda_exigir_datos(p_datos, '{tipo,desde,hasta,suplente,cubre}', p_id is null);
  if jsonb_typeof(p_guardias) is distinct from 'object' then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  v_previo := app.guardado_repetido(p_clave, 'ausencia', jsonb_build_object(
    'id', p_id, 'persona', p_persona, 'datos', p_datos, 'guardias', p_guardias, 'visto', p_visto));
  -- El renglón de la persona pone en fila a quienes le guardan ausencias a la vez.
  select * into p from public.personal x
   where x.id = p_persona and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     and x.tipo in ('jefe', 'medico_base', 'residente') for no key update;
  if not found then
    raise exception 'Esa persona no es del servicio' using errcode = 'P0002';
  end if;
  if coalesce(v_previo ->> 'id', p_id::text) is not null then
    select * into a from public.ausentismos x
     where x.id = coalesce((v_previo ->> 'id')::uuid, p_id) and x.personal_id = p.id
       and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id for update;
    if not found then
      raise exception 'Esa ausencia no existe' using errcode = 'P0002';
    end if;
    if a.anulado_en is not null then
      perform app.repetido_se_retiro(true, 'public.ausentismos', a.id, '{anulado_en}');
    end if;
    v_ahora := app.agenda_ausencia_datos(a);
  end if;

  v_todo := coalesce(v_ahora, '{}') || p_datos;
  v_desde := (v_todo ->> 'desde')::date;
  v_hasta := (v_todo ->> 'hasta')::date;
  v_suplente := (v_todo ->> 'suplente')::uuid;
  if v_desde is null or v_hasta is null or v_hasta < v_desde or v_todo ->> 'tipo' is null
     or jsonb_typeof(v_todo -> 'cubre') is distinct from 'array' then
    raise exception 'Revisa las fechas y el tipo' using errcode = '22023';
  end if;
  -- «La cubre» es de residentes y solo dentro de la ausencia: al acortarla, se cae lo que quedó fuera.
  v_cubre := array(select distinct d::date from jsonb_array_elements_text(v_todo -> 'cubre') d
                    where p.tipo = 'residente' and d::date between v_desde and v_hasta order by 1);
  v_todo := v_todo || jsonb_build_object('cubre', v_cubre);
  v_nuevo := (select jsonb_object_agg(k, v_todo -> k) from jsonb_object_keys(p_datos) k);

  if v_previo is not null then
    perform app.revisar_repetido('public.ausentismos', a.id, v_ahora, v_nuevo, v_columnas);
    for g in select key::date dia, value::uuid residente from jsonb_each_text(p_guardias) order by 1 loop
      perform app.agenda_poner_suplente_guardia(j, g.dia, g.residente, null, true);
    end loop;
    return v_previo;
  end if;

  if v_suplente is not null and v_suplente is distinct from a.suplente_id
     and (p.tipo = 'residente' or v_suplente = p.id or not exists (
       select from public.personal x where x.id = v_suplente and x.servicio_id = j.servicio_id
          and x.unidad_id = j.unidad_id and x.activo and x.tipo in ('jefe', 'medico_base'))) then
    raise exception 'Ese suplente no es médico de base del servicio' using errcode = 'P0002', hint = 'suplente_no_valido';
  end if;
  if a.id is null then
    if not p.activo then
      raise exception 'Esa persona está de baja' using errcode = 'P0001', hint = 'persona_de_baja';
    end if;
    insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, suplente_id, cubre_dias)
    values (j.unidad_id, j.servicio_id, p.id, (v_todo ->> 'tipo')::public.tipo_ausentismo, v_desde, v_hasta, v_suplente, v_cubre)
    returning * into a;
  elsif app.revisar_guardado('acceso', 'public.ausentismos', a.id, p_visto - 'guardias', v_ahora, v_nuevo, v_columnas) <> 'igual' then
    update public.ausentismos x
       set tipo = (v_todo ->> 'tipo')::public.tipo_ausentismo, desde = v_desde, hasta = v_hasta,
           suplente_id = v_suplente, cubre_dias = v_cubre
     where x.id = a.id and x.servicio_id = j.servicio_id;
  end if;
  perform 1 from public.suplencias_guardia s
    where s.servicio_id = j.servicio_id
      and (s.dia between least(v_desde, a.desde) and greatest(v_hasta, a.hasta) or p_guardias ? to_char(s.dia, 'YYYY-MM-DD'))
    order by s.dia for update;
  for g in select key::date dia, value::uuid residente from jsonb_each_text(p_guardias) order by 1 loop
    if p_visto is not null and not coalesce(p_visto -> 'guardias' ? to_char(g.dia, 'YYYY-MM-DD'), false) then
      raise exception 'Falta lo que se vio de: guardias' using errcode = '22023', hint = 'falta_visto';
    end if;
    perform app.agenda_poner_suplente_guardia(j, g.dia, g.residente,
      case when p_visto is not null then jsonb_build_object('residente', p_visto -> 'guardias' -> to_char(g.dia, 'YYYY-MM-DD')) end, false);
  end loop;
  perform app.agenda_soltar_suplentes(j, least(v_desde, a.desde), greatest(v_hasta, a.hasta));
  return app.guardado_listo(p_clave, jsonb_build_object('id', a.id));
end $$;

create function app.fn_quitar_ausencia(p_id uuid, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  a public.ausentismos;
begin
  if app.guardado_repetido(p_clave, 'quitar_ausencia', jsonb_build_object('id', p_id, 'visto', p_visto)) is not null then
    return jsonb_build_object('id', p_id);
  end if;
  select * into a from public.ausentismos x
   where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id for update;
  if not found then
    raise exception 'Esa ausencia no existe' using errcode = 'P0002';
  end if;
  if a.anulado_en is null then
    perform app.agenda_revisar_quitar('public.ausentismos', a.id, p_visto, app.agenda_ausencia_datos(a),
                                      '{"suplente": ["suplente_id"], "cubre": ["cubre_dias"]}');
    update public.ausentismos x set anulado_en = now() where x.id = a.id and x.servicio_id = j.servicio_id;
    perform app.agenda_soltar_suplentes(j, a.desde, a.hasta);
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('id', a.id));
end $$;
comment on function app.fn_quitar_ausencia(uuid, jsonb, uuid) is
  'guardado: quitar lo compara app.agenda_revisar_quitar con lo que se vio; quitar dos veces es lo mismo';

create function app.fn_suplente_de_guardia(p_dia date, p_residente uuid, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_previo jsonb := app.guardado_repetido(p_clave, 'suplente_guardia', jsonb_build_object(
    'dia', p_dia, 'residente', p_residente, 'visto', p_visto));
begin
  perform app.agenda_poner_suplente_guardia(j, p_dia, p_residente, p_visto, v_previo is not null);
  return coalesce(v_previo, app.guardado_listo(p_clave, jsonb_build_object('dia', p_dia)));
end $$;
comment on function app.fn_suplente_de_guardia(date, uuid, jsonb, uuid) is
  'guardado: lo compara app.agenda_poner_suplente_guardia con lo que se vio';

-- Un evento nuevo (p_id nulo), los datos que cambian de uno que ya existe o, con p_solo_dia, un solo día de uno semanal:
-- ese día sale de la serie y queda como evento aparte con los datos completos.
create function app.fn_guardar_evento(
  p_id uuid, p_datos jsonb, p_solo_dia date default null, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  e public.eventos_servicio;
  v_previo jsonb;
  v_ahora jsonb;
  v_todo jsonb;
  v_nuevo jsonb;
  v_id uuid;
begin
  perform app.agenda_exigir_datos(p_datos, '{tipo,nombre,dia,hora,semanal}', p_id is null or p_solo_dia is not null);
  v_previo := app.guardado_repetido(p_clave, 'evento', jsonb_build_object(
    'id', p_id, 'datos', p_datos, 'solo', p_solo_dia, 'visto', p_visto));
  if coalesce(v_previo ->> 'id', p_id::text) is not null then
    select * into e from public.eventos_servicio x
     where x.id = coalesce((v_previo ->> 'id')::uuid, p_id) and x.servicio_id = j.servicio_id
       and x.unidad_id = j.unidad_id for update;
    if not found then
      raise exception 'Ese evento no existe' using errcode = 'P0002';
    end if;
    if e.anulado_en is not null then
      perform app.repetido_se_retiro(true, 'public.eventos_servicio', e.id, '{anulado_en}');
    end if;
    v_ahora := app.agenda_evento_datos(e);
  end if;

  v_todo := coalesce(v_ahora, '{}') || p_datos;
  if p_solo_dia is not null then
    v_todo := v_todo || '{"semanal": false}';
  end if;
  if v_todo ->> 'tipo' <> 'otro' then
    v_todo := v_todo || '{"nombre": null}';
  end if;
  if v_todo ->> 'dia' is null or v_todo ->> 'hora' is null or v_todo ->> 'tipo' is null or v_todo ->> 'semanal' is null then
    raise exception 'Faltan el día, la hora o el tipo' using errcode = '22023';
  end if;
  v_todo := v_todo || jsonb_build_object('hora', to_char((v_todo ->> 'hora')::time, 'HH24:MI'),
    'nombre', nullif(regexp_replace(btrim(v_todo ->> 'nombre'), '\s+', ' ', 'g'), ''));
  if v_todo ->> 'tipo' = 'otro' and coalesce(length(v_todo ->> 'nombre'), 0) not between 1 and 80 then
    raise exception 'El nombre lleva de 1 a 80 letras' using errcode = '22023';
  end if;
  -- Si cambió el tipo, el nombre va con él.
  v_nuevo := (select jsonb_object_agg(k, v_todo -> k) from jsonb_object_keys(p_datos) k);

  if v_previo is not null then
    perform app.revisar_repetido('public.eventos_servicio', e.id, v_ahora, v_nuevo);
    return v_previo;
  end if;

  if e.id is null or p_solo_dia is not null then
    if p_solo_dia is not null then
      perform app.agenda_evento_sin_dia(e, p_solo_dia, p_visto);
    end if;
    insert into public.eventos_servicio (unidad_id, servicio_id, tipo, nombre, dia, hora, semanal)
    values (j.unidad_id, j.servicio_id, v_todo ->> 'tipo', v_todo ->> 'nombre', (v_todo ->> 'dia')::date,
            (v_todo ->> 'hora')::time, (v_todo ->> 'semanal')::boolean)
    returning id into v_id;
    return app.guardado_listo(p_clave, jsonb_build_object('id', v_id));
  end if;
  if app.revisar_guardado('acceso', 'public.eventos_servicio', e.id, p_visto, v_ahora, v_nuevo) <> 'igual' then
    update public.eventos_servicio x
       set tipo = v_todo ->> 'tipo', nombre = v_todo ->> 'nombre', dia = (v_todo ->> 'dia')::date,
           hora = (v_todo ->> 'hora')::time, semanal = (v_todo ->> 'semanal')::boolean,
           -- Si la serie cambia de día, lo quitado se mueve con ella.
           sin_dias = case when (v_todo ->> 'semanal')::boolean
                           then array(select d + ((v_todo ->> 'dia')::date - e.dia) from unnest(e.sin_dias) d) else '{}' end
     where x.id = e.id and x.servicio_id = j.servicio_id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('id', e.id));
end $$;

-- Quita de la serie un día que todavía está en ella.
create function app.agenda_evento_sin_dia(e public.eventos_servicio, p_dia date, p_visto jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not e.semanal or p_dia < e.dia or (p_dia - e.dia) % 7 <> 0 then
    perform app.agenda_revisar_quitar('public.eventos_servicio', e.id, p_visto, app.agenda_evento_datos(e));
    raise exception 'Ese día no es del evento' using errcode = 'P0002';
  end if;
  perform app.repetido_se_retiro(p_dia = any (e.sin_dias), 'public.eventos_servicio', e.id, '{sin_dias}');
  perform app.agenda_revisar_quitar('public.eventos_servicio', e.id, p_visto, app.agenda_evento_datos(e));
  update public.eventos_servicio x set sin_dias = x.sin_dias || p_dia where x.id = e.id and x.servicio_id = e.servicio_id;
end $$;

create function app.fn_quitar_evento(p_id uuid, p_solo_dia date default null, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  e public.eventos_servicio;
begin
  if app.guardado_repetido(p_clave, 'quitar_evento', jsonb_build_object('id', p_id, 'solo', p_solo_dia, 'visto', p_visto)) is not null then
    return jsonb_build_object('id', p_id);
  end if;
  select * into e from public.eventos_servicio x
   where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id for update;
  if not found then
    raise exception 'Ese evento no existe' using errcode = 'P0002';
  end if;
  if e.anulado_en is null and p_solo_dia is null then
    perform app.agenda_revisar_quitar('public.eventos_servicio', e.id, p_visto, app.agenda_evento_datos(e));
    update public.eventos_servicio x set anulado_en = now() where x.id = e.id and x.servicio_id = j.servicio_id;
  elsif e.anulado_en is null and p_solo_dia <> all (e.sin_dias) then
    perform app.agenda_evento_sin_dia(e, p_solo_dia, p_visto);
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('id', e.id));
end $$;
comment on function app.fn_quitar_evento(uuid, date, jsonb, uuid) is
  'guardado: quitar lo compara app.agenda_revisar_quitar con lo que se vio; quitar dos veces es lo mismo';

create function app.fn_marcar_sin_vacaciones(p_desde date, p_hasta date, p_motivo text default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_motivo text := nullif(regexp_replace(btrim(p_motivo), '\s+', ' ', 'g'), '');
  v_previo jsonb := app.guardado_repetido(p_clave, 'sin_vacaciones', jsonb_build_object(
    'desde', p_desde, 'hasta', p_hasta, 'motivo', v_motivo));
  v_id uuid;
begin
  if v_previo is not null then
    perform app.repetido_se_retiro(true, 'public.fechas_sin_vacaciones', f.id, '{anulado_en}')
       from public.fechas_sin_vacaciones f
      where f.id = (v_previo ->> 'id')::uuid and f.servicio_id = j.servicio_id and f.anulado_en is not null;
    return v_previo;
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 366 or length(v_motivo) > 80 then
    raise exception 'Revisa las fechas y el motivo' using errcode = '22023';
  end if;
  insert into public.fechas_sin_vacaciones (unidad_id, servicio_id, desde, hasta, motivo)
  values (j.unidad_id, j.servicio_id, p_desde, p_hasta, v_motivo) returning id into v_id;
  return app.guardado_listo(p_clave, jsonb_build_object('id', v_id));
end $$;
comment on function app.fn_marcar_sin_vacaciones(date, date, text, uuid) is 'guardado: solo agrega un renglón nuevo';

create function app.fn_quitar_sin_vacaciones(p_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
begin
  update public.fechas_sin_vacaciones f set anulado_en = coalesce(f.anulado_en, now())
   where f.id = p_id and f.servicio_id = j.servicio_id and f.unidad_id = j.unidad_id;
  if not found then
    raise exception 'Esas fechas no existen' using errcode = 'P0002';
  end if;
end $$;
comment on function app.fn_quitar_sin_vacaciones(uuid) is
  'guardado: el renglón no se edita, solo se quita, y quitar dos veces es lo mismo';

-- p_datos: solo las reglas que cambian.
create function app.fn_guardar_reglas_residentes(p_datos jsonb, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_previo jsonb := app.guardado_repetido(p_clave, 'reglas_residentes', jsonb_build_object('datos', p_datos, 'visto', p_visto));
  v_ahora jsonb;
  v_todo jsonb;
begin
  perform app.agenda_exigir_datos(p_datos, '{periodos,dias_periodo,minimo_guardia,grado_alto}', false);
  v_todo := app.reglas_residentes_de(j.servicio_id);
  insert into public.reglas_residentes (servicio_id, unidad_id, periodos, dias_periodo, minimo_guardia, grado_alto)
  values (j.servicio_id, j.unidad_id, (v_todo ->> 'periodos')::integer, (v_todo ->> 'dias_periodo')::integer,
          (v_todo ->> 'minimo_guardia')::integer, v_todo ->> 'grado_alto')
  on conflict (servicio_id) do nothing;
  perform from public.reglas_residentes r where r.servicio_id = j.servicio_id for update;
  v_ahora := app.reglas_residentes_de(j.servicio_id);
  if v_previo is not null then
    perform app.revisar_repetido('public.reglas_residentes', j.servicio_id, v_ahora, p_datos);
    return v_previo;
  end if;
  v_todo := v_ahora || p_datos;
  if not coalesce((v_todo ->> 'periodos')::integer between 1 and 6 and (v_todo ->> 'dias_periodo')::integer between 1 and 30
          and (v_todo ->> 'minimo_guardia')::integer between 0 and 10, false)
     or v_todo ->> 'grado_alto' not in ('R1', 'R2', 'R3', 'R4') then
    raise exception 'Reglas no válidas' using errcode = '22023';
  end if;
  if app.revisar_guardado('acceso', 'public.reglas_residentes', j.servicio_id, p_visto, v_ahora, p_datos) <> 'igual' then
    update public.reglas_residentes r
       set periodos = (v_todo ->> 'periodos')::integer, dias_periodo = (v_todo ->> 'dias_periodo')::integer,
           minimo_guardia = (v_todo ->> 'minimo_guardia')::integer, grado_alto = v_todo ->> 'grado_alto'
     where r.servicio_id = j.servicio_id;
  end if;
  return app.guardado_listo(p_clave, v_todo);
end $$;

-- p_decision nula: vuelve a quedar sin decidir (deshacer).
create function app.fn_decidir_r1(p_anio integer, p_decision text, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_previo jsonb := app.guardado_repetido(p_clave, 'decision_r1', jsonb_build_object(
    'anio', p_anio, 'decision', p_decision, 'visto', p_visto));
  x public.decisiones_r1;
  v_ahora jsonb;
  v_nuevo jsonb := jsonb_build_object('decision', p_decision);
begin
  if p_anio is null or p_anio not between 2000 and 2199 or p_decision not in ('rearmar', 'cambiar') then
    raise exception 'Decisión no válida' using errcode = '22023';
  end if;
  insert into public.decisiones_r1 (unidad_id, servicio_id, anio) values (j.unidad_id, j.servicio_id, p_anio)
  on conflict (servicio_id, anio) do nothing;
  select * into x from public.decisiones_r1 d where d.servicio_id = j.servicio_id and d.anio = p_anio for update;
  v_ahora := jsonb_build_object('decision', x.decision);
  if v_previo is not null then
    perform app.revisar_repetido('public.decisiones_r1', x.id, v_ahora, v_nuevo);
    return v_previo;
  end if;
  if app.revisar_guardado('acceso', 'public.decisiones_r1', x.id, p_visto, v_ahora, v_nuevo) <> 'igual' then
    update public.decisiones_r1 d set decision = p_decision where d.id = x.id and d.servicio_id = j.servicio_id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('anio', p_anio));
end $$;

-- ── Leer ──────────────────────────────────────────────────────────────────────
-- La agenda de un periodo (hasta 62 días), para todo el servicio. Cirugías y festivos van aparte (app.tablero_servicio).
-- Lo que no es de todos no se envía: el tipo de una ausencia ajena, los días que cubre, qué guardia queda corta, las
-- reglas y la decisión de los R1 son del jefe. Todos ven quién suple.
create function app.agenda_del_servicio(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_jefe boolean := app.es_jefe();
  v_reglas jsonb := app.reglas_residentes_de(v_servicio);
begin
  if v_servicio is null or v_unidad is null or not (v_jefe or coalesce(app.ambito(), '') in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Periodo no válido (hasta 62 días)' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'desde', p_desde, 'hasta', p_hasta, 'hoy', app.hoy_de_la_unidad(v_unidad),
    'ausencias', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', a.id, 'persona', jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'tipo', p.tipo),
          'desde', a.desde, 'hasta', a.hasta,
          'tipo', case when app.motivo_ausencia_visible(p.id) then a.tipo end,
          'suplente', (select jsonb_build_object('id', s.id, 'nombre', s.nombre_completo) from public.personal s
                        where s.id = a.suplente_id and s.servicio_id = v_servicio))
          || case when v_jefe then jsonb_build_object('cubre', a.cubre_dias) else '{}' end
          order by a.desde, p.nombre_completo), '[]')
        from public.ausentismos a join public.personal p on p.id = a.personal_id and p.servicio_id = v_servicio
       where a.servicio_id = v_servicio and a.anulado_en is null and a.desde <= p_hasta and a.hasta >= p_desde),
    -- Un renglón por día en que cae; `serie` es el primer día, lo que se vio al cambiarla toda.
    'eventos', (select coalesce(jsonb_agg(app.agenda_evento_datos(e) || jsonb_build_object('id', e.id, 'dia', d.dia, 'serie', e.dia)
                                          order by d.dia, e.hora, e.id), '[]')
        from public.eventos_servicio e
        cross join lateral (
          select x::date as dia
            from generate_series(case when e.semanal and e.dia < p_desde then p_desde + (7 - (p_desde - e.dia) % 7) % 7 else e.dia end,
                                 case when e.semanal then p_hasta else e.dia end, interval '7 days') x) d
       where e.servicio_id = v_servicio and e.anulado_en is null and e.dia <= p_hasta
         and d.dia between p_desde and p_hasta and d.dia <> all (e.sin_dias)),
    'guardias', (select coalesce(jsonb_agg(app.agenda_guardia(v_servicio, d::date, v_reglas, v_jefe) order by d), '[]')
        from generate_series(p_desde, p_hasta, interval '1 day') d),
    'sin_vacaciones', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'desde', f.desde, 'hasta', f.hasta, 'motivo', f.motivo)
                                                 order by f.desde), '[]')
        from public.fechas_sin_vacaciones f
       where f.servicio_id = v_servicio and f.anulado_en is null and f.desde <= p_hasta and f.hasta >= p_desde))
    || case when v_jefe then jsonb_build_object(
         'reglas', v_reglas,
         'r1', (select coalesce(jsonb_object_agg(r.anio, r.decision), '{}') from public.decisiones_r1 r
                 where r.servicio_id = v_servicio and r.decision is not null)) else '{}' end;
end $$;

-- La guardia de un día con su suplente, que solo cuenta si falta alguien y él está. `corta` es del jefe.
create function app.agenda_guardia(p_servicio uuid, p_dia date, p_reglas jsonb, p_jefe boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v jsonb := app.cobertura_guardia(p_servicio, p_dia);
  v_suplente jsonb;
  v_estan jsonb;
begin
  if jsonb_array_length(v -> 'faltan') > 0 then
    select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'grado', r.grado) into v_suplente
      from public.suplencias_guardia s
      join public.personal p on p.id = s.residente_id and p.servicio_id = s.servicio_id and p.activo
      join public.residentes r on r.personal_id = p.id and r.servicio_id = s.servicio_id
     where s.servicio_id = p_servicio and s.dia = p_dia
       and not exists (select from public.ausentismos a where a.servicio_id = s.servicio_id and a.personal_id = p.id
                          and a.anulado_en is null and p_dia between a.desde and a.hasta)
       and not v -> 'cubren' @> jsonb_build_array(jsonb_build_object('id', p.id));
  end if;
  v := v || jsonb_build_object('suplente', v_suplente);
  if p_jefe then
    v_estan := (v -> 'cubren') || case when v_suplente is null then '[]' else jsonb_build_array(v_suplente) end;
    v := v || jsonb_build_object('corta', jsonb_typeof(v -> 'guardia') = 'object'
      and (jsonb_array_length(v_estan) < (p_reglas ->> 'minimo_guardia')::integer
           or (p_reglas ->> 'grado_alto' is not null
               and not exists (select from jsonb_array_elements(v_estan) x where x ->> 'grado' >= p_reglas ->> 'grado_alto'))));
  end if;
  return v;
end $$;

-- ── Permisos ──────────────────────────────────────────────────────────────────
revoke all on function app.agenda_revisar_quitar(text, uuid, jsonb, jsonb, jsonb), app.agenda_ausencia_datos(public.ausentismos),
  app.agenda_evento_datos(public.eventos_servicio), app.reglas_residentes_de(uuid), app.agenda_exigir_datos(jsonb, text[], boolean),
  app.agenda_poner_suplente_guardia(public.personal, date, uuid, jsonb, boolean),
  app.agenda_soltar_suplentes(public.personal, date, date), app.agenda_evento_sin_dia(public.eventos_servicio, date, jsonb),
  app.agenda_guardia(uuid, date, jsonb, boolean),
  app.fn_guardar_ausencia(uuid, uuid, jsonb, jsonb, jsonb, uuid), app.fn_quitar_ausencia(uuid, jsonb, uuid),
  app.fn_suplente_de_guardia(date, uuid, jsonb, uuid), app.fn_guardar_evento(uuid, jsonb, date, jsonb, uuid),
  app.fn_quitar_evento(uuid, date, jsonb, uuid), app.fn_marcar_sin_vacaciones(date, date, text, uuid),
  app.fn_quitar_sin_vacaciones(uuid), app.fn_guardar_reglas_residentes(jsonb, jsonb, uuid),
  app.fn_decidir_r1(integer, text, jsonb, uuid), app.agenda_del_servicio(date, date)
  from public, anon, authenticated, service_role;
grant execute on function
  app.fn_guardar_ausencia(uuid, uuid, jsonb, jsonb, jsonb, uuid), app.fn_quitar_ausencia(uuid, jsonb, uuid),
  app.fn_suplente_de_guardia(date, uuid, jsonb, uuid), app.fn_guardar_evento(uuid, jsonb, date, jsonb, uuid),
  app.fn_quitar_evento(uuid, date, jsonb, uuid), app.fn_marcar_sin_vacaciones(date, date, text, uuid),
  app.fn_quitar_sin_vacaciones(uuid), app.fn_guardar_reglas_residentes(jsonb, jsonb, uuid),
  app.fn_decidir_r1(integer, text, jsonb, uuid), app.agenda_del_servicio(date, date)
  to authenticated;
