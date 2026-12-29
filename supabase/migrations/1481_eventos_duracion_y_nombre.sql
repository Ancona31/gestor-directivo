-- 1481 · Eventos de la agenda (1409): cuánto duran y un nombre propio, sea del tipo que sea.
-- Los de antes duran 60 minutos, como ya se dibujaban. Una pantalla abierta desde antes no manda `duracion`: al crear cuenta 60
-- y al cambiar se queda la que tenía; al quitar no se le pide haberla visto.

alter table public.eventos_servicio add column duracion smallint not null default 60;
alter table public.eventos_servicio add constraint eventos_servicio_duracion
  check (duracion between 5 and 1440 and extract(epoch from hora) / 60 + duracion <= 1440);
comment on column public.eventos_servicio.duracion is 'Minutos. Termina el mismo día.';

-- Solo «Otro» exige nombre; los demás lo pueden llevar.
do $$
declare
  v text;
begin
  select conname into strict v from pg_constraint
   where conrelid = 'public.eventos_servicio'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%(nombre IS NOT NULL)%';
  execute format('alter table public.eventos_servicio drop constraint %I', v);
end $$;
alter table public.eventos_servicio add constraint eventos_servicio_con_nombre check (tipo <> 'otro' or nombre is not null);

create or replace function app.agenda_evento_datos(e public.eventos_servicio) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('tipo', e.tipo, 'nombre', e.nombre, 'dia', e.dia, 'hora', to_char(e.hora, 'HH24:MI'), 'duracion', e.duracion, 'semanal', e.semanal)
$$;

do $$
declare
  v text := pg_get_functiondef('app.fn_guardar_evento(uuid, jsonb, date, jsonb, uuid)'::regprocedure);
  r record;
begin
  for r in select * from (values
    ($x$app.agenda_exigir_datos(p_datos, '{tipo,nombre,dia,hora,semanal}',$x$,
     $x$app.agenda_exigir_datos(case when p_datos <> '{}' then '{"duracion": 60}' || p_datos else p_datos end, '{tipo,nombre,dia,hora,duracion,semanal}',$x$),
    ($x$v_todo := coalesce(v_ahora, '{}') || p_datos;$x$, $x$v_todo := coalesce(v_ahora, '{"duracion": 60}') || p_datos;$x$),
    ($x$  if v_todo ->> 'tipo' <> 'otro' then
    v_todo := v_todo || '{"nombre": null}';
  end if;
$x$, ''),
    ($x$or v_todo ->> 'semanal' is null then
    raise exception 'Faltan el día, la hora o el tipo' using errcode = '22023';
  end if;$x$,
     $x$or v_todo ->> 'semanal' is null then
    raise exception 'Faltan el día, la hora o el tipo' using errcode = '22023';
  end if;
  if coalesce(v_todo ->> 'duracion', '') !~ '^[0-9]{1,4}$' or (v_todo ->> 'duracion')::int not between 5 and 1440
     or extract(epoch from (v_todo ->> 'hora')::time) / 60 + (v_todo ->> 'duracion')::int > 1440 then
    raise exception 'Termina el mismo día' using errcode = '22023';
  end if;$x$),
    ($x$if v_todo ->> 'tipo' = 'otro' and coalesce(length(v_todo ->> 'nombre'), 0) not between 1 and 80 then$x$,
     $x$if (v_todo ->> 'tipo' = 'otro' and v_todo ->> 'nombre' is null) or length(v_todo ->> 'nombre') > 80 then$x$),
    ('tipo, nombre, dia, hora, semanal)', 'tipo, nombre, dia, hora, duracion, semanal)'),
    ($x$(v_todo ->> 'hora')::time, (v_todo ->> 'semanal')::boolean)$x$, $x$(v_todo ->> 'hora')::time, (v_todo ->> 'duracion')::smallint, (v_todo ->> 'semanal')::boolean)$x$),
    ($x$hora = (v_todo ->> 'hora')::time, semanal$x$, $x$hora = (v_todo ->> 'hora')::time, duracion = (v_todo ->> 'duracion')::smallint, semanal$x$)) t(antes, ahora)
  loop
    if length(v) - length(replace(v, r.antes, '')) <> length(r.antes) then
      raise exception 'app.fn_guardar_evento ya no es la que se esperaba: %', r.antes;
    end if;
    v := replace(v, r.antes, r.ahora);
  end loop;
  execute v;
end $$;

do $$
declare
  v text := pg_get_functiondef('app.agenda_revisar_quitar(text, uuid, jsonb, jsonb, jsonb)'::regprocedure);
  v_antes constant text := 'jsonb_object_keys(p_ahora) k)';
begin
  if length(v) - length(replace(v, v_antes, '')) <> length(v_antes) then
    raise exception 'app.agenda_revisar_quitar ya no es la que se esperaba';
  end if;
  execute replace(v, v_antes, left(v_antes, -1) || $x$ where k <> 'duracion' or p_visto ? k)$x$);
end $$;
