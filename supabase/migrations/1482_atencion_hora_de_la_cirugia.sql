-- 1482 · Atención a pacientes: la fecha probable dice también la hora programada, en la del hospital.
-- También se apaga el ojito de Quirófano (1456) cuando solo cambia la hora: lo que cuenta es lo último que vio el paciente.
--   app.atencion_inicio agrega `hora` («08:00») a `cirugia`, solo con fecha; app.atencion_en_piso, a lo suyo.
do $$
declare
  v text;
  r record;
  v_hora constant text := $x$case when x ->> 'estado' = 'con_fecha' then to_char((x ->> 'inicio')::timestamptz at time zone app.zona_horaria_servicio(p.servicio_id), 'HH24:MI') end$x$;
begin
  for r in select * from (values
    ('app.atencion_inicio(bytea, uuid)', $x$'fecha', x -> 'fecha', 'faltan'$x$, $x$'fecha', x -> 'fecha', 'hora', $x$ || v_hora || $x$, 'faltan'$x$),
    ('app.atencion_en_piso(public.atencion_personas)', $x$'fecha', case when x ->> 'estado' = 'con_fecha' then x -> 'fecha' end)$x$,
     $x$'fecha', case when x ->> 'estado' = 'con_fecha' then x -> 'fecha' end, 'hora', $x$ || v_hora || ')')) t(firma, antes, ahora)
  loop
    v := pg_get_functiondef(r.firma::regprocedure);
    if length(v) - length(replace(v, r.antes, '')) <> length(r.antes) then
      raise exception '% ya no es la que se esperaba', r.firma;
    end if;
    execute replace(v, r.antes, r.ahora);
  end loop;
end $$;
-- A quien no tiene fecha se le sigue diciendo lo mismo: sin esto, «Actualizado…» se movería una vez al publicar.
update privado.atencion_piso_dicho set dicho = dicho || '{"hora": null}' where dicho -> 'fecha' = 'null';

-- ── El ojito, con la hora ─────────────────────────────────────────────────────
-- `inicio`: la fecha y la hora que se le enseñaron. Las de antes de hoy toman la que tiene ahora si el día es el mismo; las demás
-- quedan en nulo y ya no cuentan, como hasta ahora.
alter table public.atencion_fechas_vistas add column inicio timestamptz;
update public.atencion_fechas_vistas f set inicio = g.inicio
  from public.programaciones_quirofano g
 where g.id = f.programacion_id and g.servicio_id = f.servicio_id
   and f.fecha = (g.inicio at time zone app.zona_horaria_servicio(f.servicio_id))::date;
alter table public.atencion_fechas_vistas drop constraint atencion_fechas_vistas_servicio_id_programacion_id_fecha_key;
alter table public.atencion_fechas_vistas add constraint atencion_fechas_vistas_una_vez unique (servicio_id, programacion_id, inicio);
comment on table public.atencion_fechas_vistas is 'Qué fecha y hora de su cirugía ya vio el paciente, y cuándo. Vale la última que vio.';

create or replace function app.atencion_vio_fecha(p_canal bytea, p_persona uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  v jsonb;
begin
  if p.id is null then
    return null;
  end if;
  v := case when p.telefono is not null then app.atencion_cirugia_de(p) end;
  -- Volver a verla no mueve cuándo la vio; si entre tanto vio otra, sí.
  if v ->> 'programacion_id' is not null
     and (v ->> 'inicio')::timestamptz is distinct from (select f.inicio from public.atencion_fechas_vistas f
           where f.servicio_id = p.servicio_id and f.programacion_id = (v ->> 'programacion_id')::uuid order by f.vista_en desc limit 1) then
    insert into public.atencion_fechas_vistas (unidad_id, servicio_id, programacion_id, fecha, inicio, vista_en)
    values (p.unidad_id, p.servicio_id, (v ->> 'programacion_id')::uuid, (v ->> 'fecha')::date, (v ->> 'inicio')::timestamptz, clock_timestamp())
    on conflict (servicio_id, programacion_id, inicio) do update set vista_en = excluded.vista_en;
  end if;
  return '{"estado": "listo"}';
end $$;

create or replace function app.fechas_vistas(p_programaciones uuid[]) returns table (programacion_id uuid, vista_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return query
  select f.programacion_id, f.vista_en from public.atencion_fechas_vistas f
    join public.programaciones_quirofano g on g.id = f.programacion_id and g.servicio_id = f.servicio_id
   where f.servicio_id = v_servicio and f.programacion_id = any (p_programaciones) and g.liberada_en is null and f.inicio = g.inicio
     and not exists (select from public.atencion_fechas_vistas y
                      where y.servicio_id = f.servicio_id and y.programacion_id = f.programacion_id and y.vista_en > f.vista_en);
end $$;

drop trigger en_vivo on public.atencion_fechas_vistas;
create trigger en_vivo after insert or update on public.atencion_fechas_vistas for each row execute function app.en_vivo_avisar('-');
