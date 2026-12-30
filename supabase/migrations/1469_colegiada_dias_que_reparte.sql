-- 1469 · Colegiada: qué días reparte cada junta, aunque crucen dos semanas.
--
--  · Los días se siguen contando desde el lunes de la semana siguiente a la junta, y ahora admiten negativos:
--    con la junta en jueves, «los siete que siguen» van de -3 a 3, de viernes a jueves. Nunca antes del día
--    siguiente a la junta. Lunes a domingo (0 a 6) sigue igual para quien no lo cambie.
--  · Si la junta ya repartía los siete que la siguen y cambia de día, sus días se recorren con ella.
--  · Al cambiar los días, lo ya abierto o cerrado no se mueve. La siguiente empieza después del último día
--    repartido, y si queda un hueco lo toma; si ninguna junta nueva lo alcanza, se abre antes la que seguía con
--    los días de antes. Así no se empalman ni quedan días sin repartir.
--  · Una junta se reconoce por su día (dia_junta), ya no por su semana: al pasarla de lunes a jueves puede haber
--    dos en la misma.
--  · Con días que cruzan dos semanas, una semana de la mesa toca dos colegiadas: se leen todas, y la de cabecera
--    es la que está en junta, luego la que está en carga y al final la última cerrada.

create or replace function app.rango_dias_valido(p smallint[]) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select p is not null and cardinality(p) between 1 and 7 and array_position(p, null) is null
     and p[1] between -6 and 6
     and p = array(select g::smallint from generate_series(p[1]::int, p[1]::int + cardinality(p) - 1) g)
     and p[cardinality(p)] <= 6
$$;

-- Los siete días que siguen a la junta de ese día (1 a 5).
create function app.colegiada_siete_que_siguen(p_dia smallint) returns smallint[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select array(select g::smallint from generate_series(p_dia - 7, p_dia - 1) g)
$$;

-- Los días de la semana de un rango: 0 = lunes … 6 = domingo.
create function app.colegiada_dias_semana(p smallint[]) returns smallint[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(distinct ((d + 7) % 7)::smallint), '{}') from unnest(p) d
$$;
revoke all on function app.colegiada_siete_que_siguen(smallint), app.colegiada_dias_semana(smallint[])
  from public, anon, authenticated, service_role;

alter table public.colegiada_juntas add constraint colegiada_juntas_rango_tras_junta
  check (rango_dias[1] >= dia_semana - 7);

alter table public.colegiada_ciclos add column dia_junta date;
comment on column public.colegiada_ciclos.dia_junta is
  'Día en que tocaba la junta según su configuración, aunque después se haya movido.';
alter table public.colegiada_ciclos disable trigger user;
update public.colegiada_ciclos c
   set dia_junta = case when c.junta_movida_en is null
                        then app.fecha_local(c.junta_en, app.zona_horaria_unidad(c.unidad_id))
                        else c.semana - 7 + (j.dia_semana - 1) end
  from public.colegiada_juntas j
 where j.id = c.junta_id and j.unidad_id = c.unidad_id;
alter table public.colegiada_ciclos enable trigger user;
alter table public.colegiada_ciclos alter column dia_junta set not null;

-- Si no viene, el día que marca la configuración de su junta.
create function app.colegiada_poner_dia_junta() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.dia_junta is null then
    select new.semana - 7 + (j.dia_semana - 1) into new.dia_junta
      from public.colegiada_juntas j where j.id = new.junta_id and j.unidad_id = new.unidad_id;
  end if;
  return new;
end $$;
revoke all on function app.colegiada_poner_dia_junta() from public, anon, authenticated, service_role;
create trigger dia_junta before insert on public.colegiada_ciclos
  for each row execute function app.colegiada_poner_dia_junta();
alter table public.colegiada_ciclos
  drop constraint colegiada_ciclos_check,
  drop constraint colegiada_ciclos_unidad_id_junta_id_semana_key,
  add constraint colegiada_ciclos_check check (not isempty(rango) and lower_inc(rango) and not upper_inc(rango)
    and lower(rango) >= semana - 6 and upper(rango) <= semana + 7),
  add constraint colegiada_ciclos_una_por_dia_de_junta unique (unidad_id, junta_id, dia_junta);

create or replace function app.colegiada_fila_fija()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
declare
  n jsonb := to_jsonb(new);
  o jsonb := to_jsonb(old);
begin
  if (n -> 'unidad_id', n -> 'servicio_id', n -> 'junta_id', n -> 'semana', n -> 'rango', n -> 'creado_en',
      n -> 'desde', n -> 'dia_junta')
     is distinct from (o -> 'unidad_id', o -> 'servicio_id', o -> 'junta_id', o -> 'semana', o -> 'rango',
                       o -> 'creado_en', o -> 'desde', o -> 'dia_junta') then
    raise exception 'La colegiada no cambia de hospital, de junta ni de semana' using errcode = 'P0001';
  end if;
  if (o ->> 'cerrada_en') is not null and (n -> 'cerrada_en', n -> 'cerrada_por') is distinct from (o -> 'cerrada_en', o -> 'cerrada_por') then
    raise exception 'Esa colegiada ya se cerró' using errcode = 'P0001';
  end if;
  if (o ->> 'hasta') is not null and n -> 'hasta' is distinct from o -> 'hasta' then
    raise exception 'Esa pausa ya terminó' using errcode = 'P0001';
  end if;
  if (o ->> 'quitada_en') is not null and n -> 'quitada_en' is distinct from o -> 'quitada_en' then
    raise exception 'Esa junta ya se quitó' using errcode = 'P0001';
  end if;
  return new;
end $function$;

-- Al cerrar la anterior: si en esa semana hubo dos, cuenta la última.
create or replace function app.colegiada_horario(p_unidad uuid, p_junta colegiada_juntas, p_lunes date)
 RETURNS TABLE(semana date, rango daterange, carga_desde timestamp with time zone, junta_en timestamp with time zone, limite_en timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_dia_junta date := p_lunes + (p_junta.dia_semana - 1);
  v_carga timestamptz;
  v_junta timestamptz := app.instante_en_unidad(p_unidad, v_dia_junta, app.minutos_de(p_junta.hora));
begin
  if p_junta.apertura = 'dia' then
    v_carga := app.instante_en_unidad(p_unidad, p_lunes + (p_junta.apertura_dia - 1),
                                      app.minutos_de(p_junta.apertura_hora));
  else
    select c.cerrada_en into v_carga
      from public.colegiada_ciclos c
     where c.unidad_id = p_unidad and c.junta_id = p_junta.id and c.semana = p_lunes
     order by c.junta_en desc limit 1;
    v_carga := least(coalesce(v_carga, app.instante_en_unidad(p_unidad, p_lunes, 0)), v_junta);
  end if;
  semana := p_lunes + 7;
  rango := daterange(semana + p_junta.rango_dias[1], semana + p_junta.rango_dias[cardinality(p_junta.rango_dias)] + 1, '[)');
  carga_desde := v_carga;
  junta_en := v_junta;
  limite_en := app.instante_en_unidad(p_unidad, v_dia_junta, app.minutos_de(p_junta.limite_hora));
  return next;
end $function$;

-- Lo que de verdad reparte una colegiada al abrirse: los días de su junta que nadie ha repartido, seguidos. Si
-- entre la última repartida y ésta quedó un hueco de menos de una semana en días que son suyos, también lo toma,
-- pero nunca antes del día siguiente a su junta. Nulo si ya no le queda ninguno.
create function app.colegiada_rango_libre(p_unidad uuid, p_dias smallint[], p_dia_junta date, p_rango daterange)
returns daterange
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_desde date;
  v_hasta date;
  v_ultimo date;
  v_hueco date;
begin
  select min(d::date) into v_desde
    from generate_series(lower(p_rango)::timestamp, (upper(p_rango) - 1)::timestamp, interval '1 day') d
   where not exists (select from public.colegiada_ciclos c where c.unidad_id = p_unidad and c.rango @> d::date);
  if v_desde is null then
    return null;
  end if;
  select coalesce(min(lower(c.rango)), upper(p_rango)) into v_hasta
    from public.colegiada_ciclos c
   where c.unidad_id = p_unidad and c.rango && daterange(v_desde, upper(p_rango));
  if v_desde = lower(p_rango) then
    select max(upper(c.rango)) into v_ultimo
      from public.colegiada_ciclos c
     where c.unidad_id = p_unidad and upper(c.rango) <= v_desde;
    if v_desde - v_ultimo between 1 and 6 then
      select min(g) into v_hueco
        from generate_series(0, v_desde - v_ultimo - 1) i
       cross join lateral (select v_ultimo + i as g) x
       where g > p_dia_junta
         and (extract(isodow from g)::integer - 1)::smallint = any (app.colegiada_dias_semana(p_dias));
      v_desde := coalesce(v_hueco, v_desde);
    end if;
  end if;
  return daterange(v_desde, v_hasta);
end $$;
revoke all on function app.colegiada_rango_libre(uuid, smallint[], date, daterange)
  from public, anon, authenticated, service_role;

create or replace function app.colegiada_abrir_interna(p_unidad uuid, p_junta colegiada_juntas, p_lunes date, p_carga timestamp with time zone, p_por uuid)
 RETURNS colegiada_ciclos
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  h record;
  c public.colegiada_ciclos;
  v_dia_junta date := p_lunes + (p_junta.dia_semana - 1);
  v_rango daterange;
begin
  -- Aparta la hora del hospital antes de calcular con ella (1392).
  perform from public.unidades u where u.id = p_unidad for key share;
  select * into h from app.colegiada_horario(p_unidad, p_junta, p_lunes);
  v_rango := app.colegiada_rango_libre(p_unidad, p_junta.rango_dias, v_dia_junta, h.rango);
  if v_rango is null then
    return null;
  end if;
  begin
    insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde,
                                         junta_en, limite_en, abierta_por, abierta_manual, dia_junta)
    values (p_unidad, p_junta.servicio_id, p_junta.id, h.semana, v_rango,
            least(coalesce(p_carga, h.carga_desde), h.junta_en), h.junta_en, h.limite_en, p_por, p_por is not null, v_dia_junta)
    on conflict (unidad_id, junta_id, dia_junta) do nothing
    returning * into c;
  exception when exclusion_violation then
    return null;
  end;
  return c;
end $function$;

-- La siguiente por abrir de una junta, con sus días como vengan (sirve también para los de antes de un cambio).
create function app.colegiada_proximo_de(p_unidad uuid, p_junta public.colegiada_juntas, p_ahora timestamptz)
returns table (junta_id uuid, lunes date, semana date, rango daterange, carga_desde timestamptz, junta_en timestamptz,
               limite_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_lunes date := app.lunes_de(app.fecha_local(p_ahora, app.zona_horaria_unidad(p_unidad)));
begin
  return query
    select p_junta.id, l.lunes, h.semana, r.libre, h.carga_desde, h.junta_en, h.limite_en
      from (select v_lunes + 7 * k as lunes from generate_series(-1, 3) k) l
     cross join lateral app.colegiada_horario(p_unidad, p_junta, l.lunes) h
     cross join lateral (select l.lunes + (p_junta.dia_semana - 1) as dia_junta) d
     cross join lateral (select app.colegiada_rango_libre(p_unidad, p_junta.rango_dias, d.dia_junta, h.rango) as libre) r
     where h.limite_en > p_ahora and r.libre is not null
       and not exists (select from public.colegiada_ciclos c
                        where c.unidad_id = p_unidad and c.junta_id = p_junta.id and c.dia_junta = d.dia_junta)
     order by h.carga_desde, h.junta_en
     limit 1;
end $$;

create or replace function app.colegiada_proximo(p_unidad uuid, p_junta uuid, p_ahora timestamptz)
returns table (junta_id uuid, lunes date, semana date, rango daterange, carga_desde timestamptz, junta_en timestamptz,
               limite_en timestamptz)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.*
    from public.colegiada_juntas j
   cross join lateral app.colegiada_proximo_de(p_unidad, j, p_ahora) x
   where j.unidad_id = p_unidad and j.quitada_en is null and (p_junta is null or j.id = p_junta)
   order by x.carga_desde, x.junta_en, j.orden, j.id
   limit 1
$$;

-- Al cambiar los días de una junta (p_antes, cómo estaba). Si la primera con los días nuevos ya no alcanza días que
-- le tocaban a la que seguía y que se siguen repartiendo, esa se abre como estaba: ningún día se queda sin colegiada.
create function app.colegiada_sin_huecos(p_unidad uuid, p_antes public.colegiada_juntas, p_ahora timestamptz)
returns public.colegiada_ciclos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_junta public.colegiada_juntas;
  v_seguia record;
  v_sigue date;
begin
  select * into v_junta from public.colegiada_juntas where id = p_antes.id and unidad_id = p_unidad;
  if (p_antes.dia_semana, p_antes.rango_dias) is not distinct from (v_junta.dia_semana, v_junta.rango_dias)
     or app.colegiada_pausada(p_unidad)
     or not exists (select from public.colegiada_ciclos c
                     where c.unidad_id = p_unidad
                       and upper(c.rango) > app.fecha_local(p_ahora, app.zona_horaria_unidad(p_unidad)) - 7) then
    return null;
  end if;
  select * into v_seguia from app.colegiada_proximo_de(p_unidad, p_antes, p_ahora);
  select lower(x.rango) into v_sigue from app.colegiada_proximo_de(p_unidad, v_junta, p_ahora) x;
  if v_seguia.junta_id is null
     or not exists (select from generate_series(0, coalesce(v_sigue, upper(v_seguia.rango)) - lower(v_seguia.rango) - 1) i
                     where (extract(isodow from lower(v_seguia.rango) + i)::integer - 1)::smallint
                           = any (app.colegiada_dias_semana(v_junta.rango_dias))) then
    return null;
  end if;
  return app.colegiada_abrir_interna(p_unidad, p_antes, v_seguia.lunes, null, null);
end $$;
revoke all on function app.colegiada_proximo_de(uuid, public.colegiada_juntas, timestamptz),
  app.colegiada_sin_huecos(uuid, public.colegiada_juntas, timestamptz) from public, anon, authenticated, service_role;

create or replace function app.colegiada_al_dia(p_unidad uuid, p_ahora timestamp with time zone)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_anfitrion uuid := app.anfitrion_de(p_unidad);
  v_zona text := app.zona_horaria_unidad(p_unidad);
  v_lunes date := app.lunes_de(app.fecha_local(p_ahora, app.zona_horaria_unidad(p_unidad)));
  v_dias text[] := array['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  j public.colegiada_juntas;
  h record;
  c public.colegiada_ciclos;
  k integer;
  n integer := 0;
  v_titulo text;
  v_cuerpo text;
begin
  if v_anfitrion is null or not exists (select from public.quirofano_unidad q where q.unidad_id = p_unidad) then
    return 0;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('colegiada_ciclos:' || p_unidad::text, 0));
  if not app.colegiada_pausada(p_unidad) then
    for j in select x.* from public.colegiada_juntas x
              where x.unidad_id = p_unidad and x.quitada_en is null
              order by x.orden, x.id loop
      for k in -1 .. 1 loop
        select * into h from app.colegiada_horario(p_unidad, j, v_lunes + 7 * k);
        if p_ahora >= h.carga_desde and p_ahora < h.limite_en
           and not exists (select from public.colegiada_ciclos x
                            where x.unidad_id = p_unidad and x.junta_id = j.id
                              and x.dia_junta = v_lunes + 7 * k + (j.dia_semana - 1)) then
          c := app.colegiada_abrir_interna(p_unidad, j, v_lunes + 7 * k, null, null);
          if c.id is not null then
            n := n + 1;
          end if;
        end if;
      end loop;
    end loop;

    -- Sin cerrar a la hora límite y con algo que autorizar: se avisa una vez.
    for c in select x.* from public.colegiada_ciclos x
              where x.unidad_id = p_unidad and x.cerrada_en is null and x.aviso_sin_cerrar_en is null
                and x.limite_en <= p_ahora
                and exists (select from public.programaciones_quirofano p
                             where p.unidad_id = p_unidad and p.estado = 'propuesta' and p.liberada_en is null
                               and p.fecha >= lower(x.rango) and p.fecha < upper(x.rango))
              order by x.junta_en
                for update loop
      v_titulo := 'La colegiada no se ha cerrado';
      v_cuerpo := format('La junta del %s %s pasó de las %s sin cerrarse. La carga está congelada y nada se autorizó solo: ciérrala para autorizar.',
                         v_dias[extract(isodow from app.fecha_local(c.junta_en, v_zona))::integer],
                         app.fecha_dia_mes(app.fecha_local(c.junta_en, v_zona)),
                         to_char(c.limite_en at time zone v_zona, 'HH24:MI'));
      -- El jefe del anfitrión (moderador de fábrica): su bandeja.
      insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo,
                                         cuerpo, recurso_tipo, recurso_id, clave_dedupe)
      values (p_unidad, v_anfitrion, null, 'colegiada_sin_cerrar', 'atencion', v_titulo, v_cuerpo,
              'colegiada_ciclo', c.id, 'colegiada_sin_cerrar:' || c.id)
      on conflict (servicio_id, clave_dedupe) do nothing;
      -- Cada moderador nombrado, en la bandeja de su servicio.
      insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo,
                                         cuerpo, recurso_tipo, recurso_id, clave_dedupe)
      select p_unidad, m.personal_servicio_id, m.personal_id, 'colegiada_sin_cerrar', 'atencion', v_titulo,
             v_cuerpo, 'colegiada_ciclo', c.id, 'colegiada_sin_cerrar:' || c.id || ':' || m.personal_id
        from public.moderadores_colegiada m
       where m.unidad_id = p_unidad and m.servicio_id = v_anfitrion and m.anulado_en is null
      on conflict (servicio_id, clave_dedupe) do nothing;
      update public.colegiada_ciclos set aviso_sin_cerrar_en = p_ahora
       where id = c.id and unidad_id = p_unidad;
    end loop;
  end if;
  return n;
end $function$;

create or replace function app.fn_abrir_ciclo(p_junta uuid DEFAULT NULL::uuid, p_semana date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  j public.colegiada_juntas;
  x record;
  c public.colegiada_ciclos;
begin
  perform app.colegiada_exigir(v_unidad);
  perform pg_advisory_xact_lock(hashtextextended('colegiada_ciclos:' || v_unidad::text, 0));
  if app.colegiada_pausada(v_unidad) then
    raise exception 'La colegiada está en pausa: reanúdala para abrir la carga' using errcode = 'P0001';
  end if;
  if p_junta is not null then
    j := app.colegiada_junta_tomar(v_unidad, p_junta, null);
  end if;
  select * into x from app.colegiada_proximo(v_unidad, p_junta, now());
  if p_semana is not null and x.semana is distinct from p_semana then
    select * into c from public.colegiada_ciclos y
     where y.unidad_id = v_unidad and y.semana = p_semana and (p_junta is null or y.junta_id = p_junta)
     order by y.creado_en, y.id limit 1;
    if c.id is not null then
      raise exception '%', app.ya_lo_hizo(v_unidad, c.abierta_por, c.creado_en, 'ya abrió esa semana', 'Esa semana ya se abrió', m.id)
        using errcode = 'P0001', hint = 'abierta';
    end if;
    raise exception 'La semana que sigue ya es otra: revísala antes de abrirla' using errcode = 'P0001', hint = 'otra_semana';
  end if;
  if x.junta_id is null then
    raise exception 'No hay otra semana por abrir' using errcode = 'P0001';
  end if;
  select * into j from public.colegiada_juntas where id = x.junta_id and unidad_id = v_unidad;
  c := app.colegiada_abrir_interna(v_unidad, j, x.lunes, now(), m.id);
  if c.id is null then
    raise exception 'Esos días ya los reparte otra colegiada' using errcode = 'P0001';
  end if;
  return app.colegiada_ciclo_json(c, false, now(), true, 'moderador', null);
end $function$;

create or replace function app.fn_guardar_junta(p_junta uuid, p_datos jsonb, p_version integer DEFAULT NULL::integer, p_visto jsonb DEFAULT NULL::jsonb, p_clave uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_anfitrion uuid := app.colegiada_exigir(m.unidad_id);
  j public.colegiada_juntas;
  v_ocupados smallint[];
  v_libres smallint[];
  v_rango smallint[];
  v_protegido boolean := p_junta is not null and p_visto is not null and app.guardados_protegidos('quirofano');
  v_ahora jsonb;
  v_toca text[];
  v_repetido jsonb;
  v_antes public.colegiada_juntas;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos de la junta no válidos' using errcode = '22023';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{dia,hora,rango,apertura,limite_hora}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'guardar_junta', jsonb_build_array(p_junta, p_datos));
  if v_repetido is not null and p_junta is null then
    return (v_repetido ->> 'junta')::uuid;
  end if;
  if p_junta is null then
    perform pg_advisory_xact_lock(hashtextextended('colegiada_juntas:' || v_unidad::text, 0));
    select coalesce(array_agg(distinct d order by d), '{}') into v_ocupados
      from public.colegiada_juntas x cross join unnest(app.colegiada_dias_semana(x.rango_dias)) d
     where x.unidad_id = v_unidad and x.quitada_en is null;
    v_libres := array(select g::smallint from generate_series(0, 6) g where g::smallint <> all (v_ocupados) order by g);
    if cardinality(v_libres) = 0 and not (p_datos ? 'rango') then
      raise exception 'Todos los días ya los reparte otra junta: ajusta su rango primero' using errcode = 'P0001';
    end if;
    -- Los primeros días libres seguidos.
    v_rango := array(select v from unnest(v_libres) with ordinality u (v, i) where v - i = v_libres[1] - 1 order by v);
    j.dia_semana := 1;
    j.hora := '12:00';
    j.rango_dias := v_rango;
    j.apertura := 'dia';
    j.apertura_dia := 1;
    j.apertura_hora := '08:00';
    j.limite_hora := '15:00';
    j.orden := coalesce((select max(x.orden) from public.colegiada_juntas x where x.unidad_id = v_unidad), 0) + 1;
  else
    -- Primero la fila de las colegiadas, como quien las abre; luego la junta.
    if p_datos ? 'dia' or p_datos ? 'rango' then
      perform pg_advisory_xact_lock(hashtextextended('colegiada_ciclos:' || v_unidad::text, 0));
    end if;
    j := app.colegiada_junta_tomar(v_unidad, p_junta, case when not v_protegido and v_repetido is null then p_version end);
    v_ahora := app.colegiada_junta_vista(j);
    v_antes := j;
  end if;

  begin
    if p_datos ? 'dia' then j.dia_semana := (p_datos ->> 'dia')::smallint; end if;
    if p_datos ? 'hora' then j.hora := (p_datos ->> 'hora')::time; end if;
    if p_datos ? 'rango' then
      j.rango_dias := array(select (e #>> '{}')::smallint from jsonb_array_elements(p_datos -> 'rango') e);
    elsif j.dia_semana between 1 and 5 and v_antes.rango_dias = app.colegiada_siete_que_siguen(v_antes.dia_semana) then
      -- Repartía los siete que siguen a la junta: se recorren con ella.
      j.rango_dias := app.colegiada_siete_que_siguen(j.dia_semana);
    end if;
    if p_datos ? 'apertura' then j.apertura := p_datos ->> 'apertura'; end if;
    if p_datos ? 'apertura_dia' then j.apertura_dia := (p_datos ->> 'apertura_dia')::smallint; end if;
    if p_datos ? 'apertura_hora' then j.apertura_hora := (p_datos ->> 'apertura_hora')::time; end if;
    if p_datos ? 'limite_hora' then j.limite_hora := (p_datos ->> 'limite_hora')::time; end if;
  exception when others then
    raise exception 'Revisa el día y las horas de la junta' using errcode = '22023';
  end;
  if j.apertura = 'al_cerrar' then
    j.apertura_dia := null;
    j.apertura_hora := null;
  elsif j.apertura = 'dia' then
    j.apertura_dia := coalesce(j.apertura_dia, 1);
    j.apertura_hora := coalesce(j.apertura_hora, '08:00');
  else
    raise exception 'Apertura de la carga no válida' using errcode = '22023';
  end if;

  -- Primero si ya lo cambió otra persona; después, si lo que queda es una junta posible.
  if v_protegido or v_repetido is not null then
    v_toca := array(select distinct case when k like 'apertura%' then 'apertura' else k end from jsonb_object_keys(p_datos) k);
    if app.quirofano_revisar(v_repetido, 'public.colegiada_juntas', j.id, p_visto, v_ahora,
         (select coalesce(jsonb_object_agg(x.key, x.value), '{}') from jsonb_each(app.colegiada_junta_vista(j)) x
           where x.key = any (v_toca)),
         '{"dia": ["dia_semana"], "rango": ["rango_dias"], "apertura": ["apertura", "apertura_dia", "apertura_hora"]}',
         p_version is not null) = 'igual' then
      if v_repetido is null then
        perform app.guardado_listo(p_clave, jsonb_build_object('junta', j.id));
      end if;
      return j.id;
    end if;
  end if;

  if j.dia_semana is null or j.dia_semana not between 1 and 5 then
    raise exception 'La junta es de lunes a viernes' using errcode = '22023';
  end if;
  if j.hora is null or j.limite_hora is null
     or extract(second from j.hora) <> 0 or extract(second from j.limite_hora) <> 0
     or extract(second from coalesce(j.apertura_hora, '00:00')) <> 0 then
    raise exception 'Revisa el día y las horas de la junta' using errcode = '22023';
  end if;
  if not coalesce(app.rango_dias_valido(j.rango_dias), false) then
    raise exception 'Los días que reparte deben ser seguidos' using errcode = '22023';
  end if;
  if j.rango_dias[1] < j.dia_semana - 7 then
    raise exception 'Los días que reparte van después de la junta' using errcode = 'P0001';
  end if;
  if j.apertura = 'dia' and (j.apertura_dia not between 1 and 5 or (j.apertura_dia, j.apertura_hora) >= (j.dia_semana, j.hora)) then
    raise exception 'La carga debe abrir antes de la junta' using errcode = 'P0001';
  end if;
  if j.limite_hora <= j.hora then
    raise exception 'La hora límite debe ser después de la hora de la junta' using errcode = 'P0001';
  end if;
  if exists (select from public.colegiada_juntas x
              where x.unidad_id = v_unidad and x.quitada_en is null and x.id is distinct from j.id
                and app.colegiada_dias_semana(x.rango_dias) && app.colegiada_dias_semana(j.rango_dias)) then
    raise exception 'Esos días ya los reparte otra junta: ajusta uno de los rangos' using errcode = 'P0001';
  end if;

  if p_junta is null then
    insert into public.colegiada_juntas (unidad_id, servicio_id, dia_semana, hora, rango_dias, apertura,
                                         apertura_dia, apertura_hora, limite_hora, orden)
    values (v_unidad, v_anfitrion, j.dia_semana, j.hora, j.rango_dias, j.apertura, j.apertura_dia,
            j.apertura_hora, j.limite_hora, j.orden)
    returning id into j.id;
  else
    update public.colegiada_juntas
       set dia_semana = j.dia_semana, hora = j.hora, rango_dias = j.rango_dias, apertura = j.apertura,
           apertura_dia = j.apertura_dia, apertura_hora = j.apertura_hora, limite_hora = j.limite_hora
     where id = j.id and unidad_id = v_unidad;
    perform app.colegiada_sin_huecos(v_unidad, v_antes, now());
  end if;
  perform app.guardado_listo(p_clave, jsonb_build_object('junta', j.id));
  return j.id;
end $function$;

-- Las colegiadas que tocan una semana, con su fase, y cuál va de cabecera.
create function app.colegiada_de_semana(p_unidad uuid, p_lunes date) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with x as (
    select c.junta_en, c.id, f.fase,
           app.mesa_ciclo_json(c) || jsonb_build_object('fase', f.fase) as j,
           case f.fase::text when 'en_sesion' then 0 when 'congelada' then 0 when 'carga' then 1 when 'cerrada' then 3 else 2 end as orden
      from public.colegiada_ciclos c
     cross join lateral (select app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en,
                                               app.colegiada_pausada(p_unidad), now()) as fase) f
     where c.unidad_id = p_unidad and c.rango && daterange(p_lunes, p_lunes + 7))
  select jsonb_build_object(
    'ciclos', coalesce((select jsonb_agg(x.j order by x.j ->> 'desde') from x), '[]'::jsonb),
    'principal', (select x.j from x
                   order by x.orden,
                            case when x.orden = 3 then -extract(epoch from x.junta_en) else extract(epoch from x.junta_en) end,
                            x.id
                   limit 1))
$$;
revoke all on function app.colegiada_de_semana(uuid, date) from public, anon, authenticated, service_role;

create or replace function app.mesa_semana(p_lunes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_ciclos jsonb;
  v_fase text;
  v_turnos jsonb[] := '{}';
  t record;
  v_reglas record;
begin
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  v_ciclos := app.colegiada_de_semana(v_unidad, p_lunes);
  v_fase := coalesce(v_ciclos #>> '{principal,fase}', 'sin_ciclo');
  select * into v_reglas from app.mesa_reglas(v_unidad);
  for t in select x.* from app.mesa_turnos_de(v_unidad, p_lunes, p_lunes + 6) x loop
    v_turnos := v_turnos || app.mesa_turno_json_con(s, t.sala_id, t.fecha, t.turno, t.abierto, t.horas, true);
  end loop;
  return jsonb_build_object(
    'lunes', p_lunes,
    'dias', (select jsonb_agg(p_lunes + i order by i) from generate_series(0, 6) i),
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
                                 and p.fecha between p_lunes and p_lunes + 6), '[]'::jsonb),
    'peticiones', coalesce((select jsonb_agg(app.mesa_peticion_json(s, k) order by k.pedida_en)
                              from public.mesa_peticiones k
                              join public.programaciones_quirofano p on p.id = k.programacion_id and p.unidad_id = k.unidad_id
                             where k.unidad_id = v_unidad and k.estado = 'pendiente'
                               and p.fecha between p_lunes and p_lunes + 6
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

create or replace function app.ms_semana(p_lunes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  s jsonb := app.ms_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_servicio uuid := (s ->> 'servicio')::uuid;
  v_sh uuid := (s ->> 'sh')::uuid;
  v_fin date := p_lunes + 6;
  v_ciclos jsonb;
  v_fase text;
  v_reglas record;
  v_salas uuid[];
  v_turnos jsonb[] := '{}';
  t record;
begin
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  v_ciclos := app.colegiada_de_semana(v_unidad, p_lunes);
  v_fase := coalesce(v_ciclos #>> '{principal,fase}', 'sin_ciclo');
  select * into v_reglas from app.mesa_reglas(v_unidad);
  if v_sh is not null then
    v_salas := array(select x.id from public.salas x
                      where x.unidad_id = v_unidad and x.quitada_en is null and app.sala_propia_de(v_unidad, x.id) = v_sh);
    for t in select x.* from app.mesa_turnos_de(v_unidad, p_lunes, v_fin, v_salas) x loop
      v_turnos := v_turnos || app.ms_turno_json_con(s, t.sala_id, t.fecha, t.turno, t.abierto, t.horas);
    end loop;
  end if;
  return jsonb_build_object(
    'lunes', p_lunes,
    'dias', (select jsonb_agg(p_lunes + i order by i) from generate_series(0, 6) i),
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
                                   and p.liberada_en is null and p.fecha between p_lunes and v_fin
                                   and app.sala_propia_de(v_unidad, p.sala_id) is distinct from v_sh), '[]'::jsonb),
    'fueraDeTurno', coalesce((select jsonb_agg(app.ms_cirugia_json(p, true) order by p.fecha, p.inicio)
                                from public.programaciones_quirofano p
                               where p.unidad_id = v_unidad and p.servicio_id = v_servicio and p.cirugia_id is not null
                                 and p.liberada_en is null and p.espacio is null and p.fecha between p_lunes and v_fin
                                 and app.sala_propia_de(v_unidad, p.sala_id) = v_sh), '[]'::jsonb),
    'festivos', (select coalesce(jsonb_object_agg(f.fecha, f.nombre), '{}'::jsonb)
                   from app.festivos_de_unidad(v_unidad, p_lunes, v_fin) f),
    'publicados', (select coalesce(jsonb_object_agg(z.fecha, z.en), '{}'::jsonb)
                     from (select d.fecha, max(d.publicada_en) as en from public.publicaciones_dia d
                            where d.servicio_id = v_servicio and d.unidad_id = v_unidad
                              and d.fecha between p_lunes and v_fin group by d.fecha) z),
    'faseJunta', v_fase, 'ciclos', v_ciclos -> 'ciclos',
    'puedeProgramar', coalesce((s ->> 'puede')::boolean, false),
    'generadoEn', now());
end
$function$;

-- Dónde empieza lo que cuenta como «la semana» de una colegiada: su lunes, o antes si reparte desde antes.
create function app.colegiada_arranque(c public.colegiada_ciclos) returns date
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select least(c.semana, lower(c.rango))
$$;
revoke all on function app.colegiada_arranque(public.colegiada_ciclos) from public, anon, authenticated, service_role;

create or replace function app.colegiada_acta_datos(p_ciclo uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  c public.colegiada_ciclos;
  a public.colegiada_ciclos;
  v_tablero jsonb;
begin
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo;
  if c.id is null then
    return null;
  end if;
  -- La junta anterior de la unidad (la «sesión pasada» que se revisa).
  select * into a from public.colegiada_ciclos x
   where x.unidad_id = c.unidad_id and x.dia_junta < c.dia_junta
   order by x.dia_junta desc, x.junta_en desc, x.id
   limit 1;

  v_tablero := app.colegiada_tablero_semana(c.unidad_id, lower(c.rango), upper(c.rango) - 1, null);
  v_tablero := jsonb_set(v_tablero, '{cirugias}', (
    select coalesce(jsonb_agg((app.colegiada_cirugia_vista(p, true, null, null, null)
                                 - array['version', 'movible', 'solicitud', 'mis_compromisos'])
                              || app.colegiada_cirugia_json(p)
                              order by p.fecha, s.orden, s.nombre, p.inicio, p.id), '[]')
      from public.programaciones_quirofano p
      join public.salas s on s.id = p.sala_id and s.unidad_id = p.unidad_id
     where p.unidad_id = c.unidad_id and p.liberada_en is null
       and p.fecha >= lower(c.rango) and p.fecha < upper(c.rango)));

  return jsonb_build_object(
    'tablero', v_tablero,
    'asistentes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'nombre', coalesce(d.nombre, x.nombre_completo), 'cargo', d.cargo, 'servicio', d.servicio_nombre)
               order by coalesce(d.moderador, false) desc, coalesce(d.nombre, x.nombre_completo), x.id)
        from public.colegiada_asistencias s
        join public.personal x on x.id = s.personal_id
        left join app.colegiada_directorio(c.unidad_id) d on d.personal_id = s.personal_id
       where s.unidad_id = c.unidad_id and s.ciclo_id = c.id and s.presente), '[]'::jsonb),
    'revision', coalesce((
      select jsonb_agg(jsonb_build_object(
               'texto', j ->> 'texto', 'responsable', j ->> 'responsable', 'para_fecha', j ->> 'para_fecha',
               'cirugia', nullif(concat_ws(' · ', j -> 'programacion' ->> 'paciente', j -> 'programacion' ->> 'sala'), ''),
               'resultado', j ->> 'estado')
               order by j ->> 'para_fecha', k.creado_en, k.id)
        from public.colegiada_compromisos k
        join public.colegiada_ciclos kc on kc.id = k.ciclo_id and kc.unidad_id = k.unidad_id
        cross join lateral app.colegiada_compromiso_json(k) j
       where k.unidad_id = c.unidad_id and k.anulado_en is null and kc.dia_junta < c.dia_junta
         and (k.ciclo_id = a.id or k.revisado_en_ciclo_id = c.id)), '[]'::jsonb),
    'compromisos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'responsable', j ->> 'responsable',
               'servicio', (select h.abreviatura from public.servicios_hospital h
                             where h.id = (j ->> 'servicio_hospital_id')::uuid and h.unidad_id = c.unidad_id),
               'texto', j ->> 'texto', 'para_fecha', j ->> 'para_fecha',
               'cirugia', nullif(concat_ws(' · ', j -> 'programacion' ->> 'paciente', j -> 'programacion' ->> 'sala'), ''))
               order by k.para_fecha, k.creado_en, k.id)
        from public.colegiada_compromisos k
        cross join lateral app.colegiada_compromiso_json(k) j
       where k.unidad_id = c.unidad_id and k.ciclo_id = c.id and k.anulado_en is null), '[]'::jsonb),
    'suspendidas', coalesce((
      select jsonb_agg(z.j order by z.mano, z.fecha, z.orden)
        from (
          -- Las que registraron en la app los servicios de Argus, de la semana que repartió la junta anterior.
          select false as mano, p.fecha, p.inicio as orden, jsonb_build_object(
                   'paciente', pa.nombre_completo,
                   -- 1134: código y complemento (o el nombre del catálogo).
                   'operacion', nullif(concat_ws(' · ', ci.procedimiento_planeado_cie9,
                                                  app.quirofano_nombre_cie9(ci.procedimiento_planeado_texto, ci.procedimiento_planeado_cie9)), ''),
                   'servicio', (select h.abreviatura from public.servicios_hospital h
                                 where h.id = p.servicio_hospital_id and h.unidad_id = c.unidad_id),
                   'fecha', p.fecha,
                   'causa', coalesce(app.causa_texto(x.causa), x.causa),
                   'que_paso', case when x.resuelta_en is not null then 'Reprogramada'
                                    when coalesce(x.egreso_estancia_id, x.salida_estancia_id) is not null then 'Ya no se reprograma' else 'Sin reprogramar' end,
                   'a_mano', false) as j
            from public.cirugia_suspensiones x
            join public.programaciones_quirofano p on p.id = x.programacion_id and p.unidad_id = x.unidad_id
            join public.cirugias ci on ci.id = x.cirugia_id and ci.servicio_id = x.servicio_id
            join public.pacientes pa on pa.id = ci.paciente_id
           where x.unidad_id = c.unidad_id and x.anulada_en is null and x.tipo = 'suspendida'
             and p.fecha >= app.colegiada_arranque(c) - 7 and p.fecha < app.colegiada_arranque(c)
          union all
          -- Las de servicios sin la app, anotadas a mano por el moderador en esta junta.
          select true, null::date, x.anotada_en, jsonb_build_object(
                   'paciente', x.paciente_texto, 'operacion', x.operacion_texto,
                   'servicio', (select h.abreviatura from public.servicios_hospital h
                                 where h.id = x.servicio_hospital_id and h.unidad_id = c.unidad_id),
                   'fecha', null, 'causa', x.causa, 'que_paso', null, 'a_mano', true)
            from public.colegiada_suspendidas_mano x
           where x.unidad_id = c.unidad_id and x.ciclo_id = c.id and x.anulada_en is null
        ) z), '[]'::jsonb));
end $function$;

create or replace function app.panel_colegiada(p_ciclo uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  ses record;
  c public.colegiada_ciclos;
  a public.colegiada_ciclos;
  v_pausada boolean;
begin
  select * into ses from app.colegiada_sesion();
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = ses.unidad;
  if c.id is null then
    raise exception 'Esa colegiada no existe' using errcode = 'P0002';
  end if;
  v_pausada := app.colegiada_pausada(ses.unidad);
  select * into a from public.colegiada_ciclos x
   where x.unidad_id = ses.unidad and x.dia_junta < c.dia_junta
   order by x.dia_junta desc, x.junta_en desc, x.id
   limit 1;
  return jsonb_build_object(
    'ciclo', app.colegiada_ciclo_json(c, v_pausada, now(), ses.moderador, ses.grupo, ses.servicio_hospital),
    'anterior', case when a.id is not null then jsonb_build_object(
                  'id', a.id, 'semana', a.semana, 'desde', lower(a.rango), 'hasta', upper(a.rango) - 1,
                  'junta_en', a.junta_en, 'cerrada', a.cerrada_en is not null) end,
    'directorio', coalesce((select jsonb_agg(jsonb_build_object(
                     'personal_id', d.personal_id, 'nombre', d.nombre, 'cargo', d.cargo,
                     'servicio_hospital_id', d.servicio_hospital_id, 'servicio_nombre', d.servicio_nombre,
                     'grupo', d.grupo, 'moderador', d.moderador,
                     'presente', coalesce((select s.presente from public.colegiada_asistencias s
                                            where s.unidad_id = ses.unidad and s.ciclo_id = c.id
                                              and s.personal_id = d.personal_id), false))
                     order by d.moderador desc, d.nombre)
                     from app.colegiada_directorio(ses.unidad) d), '[]'::jsonb),
    'compromisos', coalesce((select jsonb_agg(app.colegiada_compromiso_json(k) order by k.para_fecha, k.creado_en)
                               from public.colegiada_compromisos k
                              where k.unidad_id = ses.unidad and k.ciclo_id = c.id and k.anulado_en is null), '[]'::jsonb),
    'revision', coalesce((select jsonb_agg(app.colegiada_compromiso_json(k) order by k.para_fecha, k.creado_en)
                            from public.colegiada_compromisos k
                           where a.id is not null and k.unidad_id = ses.unidad and k.ciclo_id = a.id
                             and k.anulado_en is null), '[]'::jsonb),
    'suspendidas', jsonb_build_object(
      -- Las que registraron en la app los servicios de Argus, de la semana que repartió la junta anterior.
      'app', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', x.id, 'servicio_hospital_id', p.servicio_hospital_id, 'fecha', p.fecha,
                 'paciente', pa.nombre_completo,
                 'procedimiento', coalesce(app.quirofano_nombre_cie9(ci.procedimiento_planeado_texto, ci.procedimiento_planeado_cie9), ''),
                 'causa', x.causa, 'detalle', x.detalle, 'reprogramada', x.resuelta_en is not null)
                 order by p.fecha, p.inicio)
                 from public.cirugia_suspensiones x
                 join public.programaciones_quirofano p on p.id = x.programacion_id and p.unidad_id = x.unidad_id
                 join public.cirugias ci on ci.id = x.cirugia_id and ci.servicio_id = x.servicio_id
                 join public.pacientes pa on pa.id = ci.paciente_id
                where x.unidad_id = ses.unidad and x.anulada_en is null and x.tipo = 'suspendida'
                  and p.fecha >= app.colegiada_arranque(c) - 7 and p.fecha < app.colegiada_arranque(c)), '[]'::jsonb),
      'mano', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', x.id, 'servicio_hospital_id', x.servicio_hospital_id, 'paciente', x.paciente_texto,
                  'procedimiento', x.operacion_texto, 'causa', x.causa, 'anotada_en', x.anotada_en)
                  order by x.anotada_en)
                  from public.colegiada_suspendidas_mano x
                 where x.unidad_id = ses.unidad and x.ciclo_id = c.id and x.anulada_en is null), '[]'::jsonb)),
    'solicitudes', coalesce((select jsonb_agg(jsonb_build_object(
                       'id', s.id, 'version', s.version, 'tipo', s.tipo, 'estado', s.estado, 'motivo', s.motivo,
                       'rechazo', s.rechazo, 'rechazo_texto', s.rechazo_texto, 'solicitada_en', s.solicitada_en,
                       'resuelta_en', s.resuelta_en, 'servicio_hospital_id', s.servicio_hospital_id,
                       'solicitante', (select x.nombre_completo from public.personal x where x.id = s.solicitada_por),
                       'mia', s.solicitada_por = ses.personal_id,
                       'programacion_id', s.programacion_id,
                       'antes', (select app.colegiada_lugar_json(ses.unidad, p.sala_id, p.inicio)
                                         || jsonb_build_object('paciente',
                                              coalesce((select pa.nombre_completo from public.cirugias ci
                                                         join public.pacientes pa on pa.id = ci.paciente_id
                                                        where ci.id = p.cirugia_id),
                                                       (select o.paciente_nombre from public.cirugias_otros_servicios o
                                                         where o.id = p.cirugia_otro_id)),
                                              'duracion_min', p.duracion_min)
                                   from public.programaciones_quirofano p
                                  where p.id = s.programacion_id and p.unidad_id = s.unidad_id),
                       'propuesta', app.colegiada_lugar_json(ses.unidad, (s.propuesta ->> 'sala_id')::uuid,
                                                             (s.propuesta ->> 'inicio')::timestamptz)
                                    || jsonb_build_object(
                                         'paciente', coalesce(s.propuesta -> 'cirugia' ->> 'paciente',
                                                              (select pa.nombre_completo from public.cirugias ci
                                                                 join public.pacientes pa on pa.id = ci.paciente_id
                                                                where ci.id = (s.propuesta ->> 'cirugia_id')::uuid
                                                                  and ci.unidad_id = s.unidad_id)),
                                         'procedimiento', coalesce(nullif(btrim(s.propuesta -> 'cirugia' ->> 'procedimiento'), ''),
                                                          (select x.descripcion from public.cat_cie9 x where x.codigo = s.propuesta -> 'cirugia' ->> 'procedimiento_cie9')),
                                         'duracion_min', coalesce((s.propuesta -> 'cirugia' ->> 'duracion_min')::integer,
                                                                  (s.propuesta ->> 'duracion_min')::integer)))
                       order by (s.estado = 'pendiente') desc, s.solicitada_en)
                       from public.colegiada_solicitudes_cambio s
                      where s.unidad_id = ses.unidad and s.ciclo_id = c.id), '[]'::jsonb),
    'resumen', app.colegiada_resumen_cierre(c));
end $function$;

-- «La junta anterior» y «la siguiente» también se reconocen por su día: en la semana en que se cambia puede haber dos.
-- Cambia un solo lugar de cada función, desde su versión vigente.
do $$
declare
  x record;
  v text;
begin
  for x in select * from (values
      ('app.mesa_compromisos(uuid)', 'a.semana <= c.semana', 'a.dia_junta < c.dia_junta'),
      ('app.colegiada_resumen_cierre(public.colegiada_ciclos)', 'a.semana < c.semana', 'a.dia_junta < c.dia_junta'),
      ('app.mesa_acta_contenido_1175(uuid, uuid, text)', 'kc.semana < c.semana', 'kc.dia_junta < c.dia_junta'),
      ('app.mesa_junta_pasada(uuid)', 'x.semana < c.semana', 'x.dia_junta < c.dia_junta'),
      ('app.mesa_junta_pasada(uuid)', 'order by x.semana desc, x.cerrada_en desc', 'order by x.dia_junta desc, x.cerrada_en desc'),
      ('app.fn_revisar_compromiso(uuid, text, integer, jsonb, uuid)', 'x.semana > c.semana', 'x.dia_junta > c.dia_junta'),
      ('app.fn_revisar_compromiso(uuid, text, integer, jsonb, uuid)', 'order by x.semana, x.junta_en, x.id', 'order by x.dia_junta, x.junta_en, x.id')
    ) z (f, antes, ahora) loop
    v := pg_get_functiondef(x.f::regprocedure);
    if (length(v) - length(replace(v, x.antes, ''))) <> length(x.antes) then
      raise exception '1469: % cambió; revisa cómo reconoce la junta anterior: %', x.f, x.antes;
    end if;
    execute replace(v, x.antes, x.ahora);
  end loop;
end $$;
