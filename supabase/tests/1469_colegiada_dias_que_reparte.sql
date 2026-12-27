-- Pruebas de 1469 (Colegiada: qué días reparte cada junta). Dos unidades, A y B, con zonas distintas.
-- 1. Reglas: días seguidos, nunca antes del día siguiente a la junta, sin encimarse con otra junta aunque
--    crucen la semana.
-- 2. Al cambiar solo el día: los siete que siguen se recorren con la junta; lunes a domingo se queda igual.
-- 3. El cambio, en cualquier momento de la semana y entre cualquier par de configuraciones: lo abierto y lo
--    cerrado no se mueven, no se empalman y ningún día se queda sin repartir.
-- 4. Una semana de la mesa que toca dos colegiadas las trae todas; la de cabecera es la que está en curso.
-- 5. Solo el moderador; la vecina no ve ni cambia nada.
-- 6. Dos juntas en la misma semana: la segunda reconoce a la primera como la anterior y revisa lo suyo.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.mensaje_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ' ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001571' || n)::uuid $$;
create or replace function pg_temp.cuenta(quien text) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(quien)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Tres', pg_temp.u('f3'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b1'), '97001571');
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2')) on conflict do nothing;

create temp table lugar (k text primary key, unidad uuid, junta uuid, lunes date);
do $$
declare k text;
begin
  foreach k in array array['1', '2'] loop
    perform pg_temp.cuenta('f' || k);
    perform app.fn_estrenar_quirofano();
    insert into lugar select k, pg_temp.u('a' || k), j.id, app.lunes_de(app.hoy_de_la_unidad(pg_temp.u('a' || k)))
      from public.colegiada_juntas j where j.unidad_id = pg_temp.u('a' || k);
  end loop;
  assert (select count(*) from lugar) = 2;
end $$;
grant select on lugar to authenticated;
grant execute on all functions in schema pg_temp to public;

-- ── 1 y 2. Reglas y cambio de día ───────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  ja uuid := (select junta from lugar where k = '1');
  jb uuid := (select junta from lugar where k = '2');
  j2 uuid;
begin
  perform pg_temp.cuenta('f1');
  -- De fábrica, jueves y de lunes a domingo; cambiar el día no toca los días que reparte.
  assert (select dia_semana = 4 and rango_dias = '{0,1,2,3,4,5,6}' from public.colegiada_juntas where id = ja);
  perform app.fn_guardar_junta(ja, '{"dia": 3}', null);
  assert (select rango_dias = '{0,1,2,3,4,5,6}' from public.colegiada_juntas where id = ja);
  -- Los siete que siguen; y al mover la junta se recorren con ella.
  perform app.fn_guardar_junta(ja, '{"dia": 4, "rango": [-3, -2, -1, 0, 1, 2, 3]}', null);
  assert (select rango_dias = '{-3,-2,-1,0,1,2,3}' from public.colegiada_juntas where id = ja);
  perform app.fn_guardar_junta(ja, '{"dia": 2}', null);
  assert (select rango_dias = '{-5,-4,-3,-2,-1,0,1}' from public.colegiada_juntas where id = ja);
  perform app.fn_guardar_junta(ja, '{"dia": 4}', null);
  assert (select rango_dias = '{-3,-2,-1,0,1,2,3}' from public.colegiada_juntas where id = ja);
  assert (app.estado_colegiada() -> 'juntas' -> 0 -> 'rango') = '[-3, -2, -1, 0, 1, 2, 3]';
  -- Nunca el día de la junta ni antes; seguidos; de una semana.
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_junta(%L, '{"rango": [-4, -3]}', null)$q$, ja))
         = 'P0001 Los días que reparte van después de la junta';
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_junta(%L, '{"dia": 5, "rango": [-3, -2]}', null)$q$, ja))
         = 'P0001 Los días que reparte van después de la junta';
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_junta(%L, '{"rango": [-2, 0]}', null)$q$, ja)) like '22023 %';
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_junta(%L, '{"rango": [-3, -2, -1, 0, 1, 2, 3, 4]}', null)$q$, ja)) like '22023 %';
  -- Dos juntas: el viernes de una y el viernes de la otra son el mismo día aunque se escriban distinto.
  perform app.fn_guardar_junta(ja, '{"rango": [-3, -2, -1]}', null);
  assert pg_temp.mensaje_de($q$select app.fn_guardar_junta(null, '{"rango": [4]}', null)$q$)
         = 'P0001 Esos días ya los reparte otra junta: ajusta uno de los rangos';
  j2 := app.fn_guardar_junta(null, '{}', null);
  assert (select rango_dias = '{0,1,2,3}' from public.colegiada_juntas where id = j2);
  perform app.fn_quitar_junta(j2, null);

  -- 5. Solo el moderador, y cada quien en su hospital.
  perform pg_temp.cuenta('f3');
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_junta(%L, '{"rango": [0]}', null)$q$, ja)) like '42501 %';
  perform pg_temp.cuenta('f2');
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_junta(%L, '{"rango": [0]}', null)$q$, ja)) like 'P0002 %';
  assert (select count(*) from public.colegiada_juntas where id = ja) = 0;
  assert (select rango_dias = '{0,1,2,3,4,5,6}' from public.colegiada_juntas where id = jb), 'la vecina sigue igual';
  assert pg_temp.mensaje_de($q$select app.colegiada_rango_libre(null, null, null, null)$q$) like '42501 %';
  assert pg_temp.mensaje_de($q$select app.colegiada_de_semana(null, null)$q$) like '42501 %';
end $$;
reset role;

-- ── 3. El cambio, a cualquier hora ──────────────────────────────────────────────────────────────
-- Tres semanas con la configuración de antes, el cambio, y cuatro más con la nueva: la tarea corre a la 1 y a las 13.
create or replace function pg_temp.correr(p_unidad uuid, p_junta uuid, p_dia_a smallint, p_dias_a smallint[],
                                          p_dia_b smallint, p_dias_b smallint[], p_cuando timestamptz, p_lunes date)
returns text language plpgsql as $$
declare
  t timestamptz := app.instante_en_unidad(p_unidad, p_lunes, 60);
  v_antes public.colegiada_juntas;
  v_fotos jsonb;
  v_faltan date[];
  v_malo text;
begin
  update public.colegiada_juntas set dia_semana = p_dia_a, rango_dias = p_dias_a where id = p_junta;
  while t < app.instante_en_unidad(p_unidad, p_lunes + 49, 0) loop
    if v_antes.id is null and t >= p_cuando then
      select * into v_antes from public.colegiada_juntas where id = p_junta;
      v_fotos := (select coalesce(jsonb_object_agg(id, rango), '{}') from public.colegiada_ciclos where unidad_id = p_unidad);
      update public.colegiada_juntas set dia_semana = p_dia_b, rango_dias = p_dias_b where id = p_junta;
      perform app.colegiada_sin_huecos(p_unidad, v_antes, t);
    end if;
    perform app.colegiada_al_dia(p_unidad, t);
    t := t + interval '12 hours';
  end loop;
  -- Lo que ya estaba no cambió (los empalmes los impide la base).
  if exists (select from jsonb_each_text(v_fotos) f
              where not exists (select from public.colegiada_ciclos c where c.id = f.key::uuid and c.rango = f.value::daterange)) then
    v_malo := 'cambió una ya abierta';
  end if;
  -- Los días que se reparten antes y después del cambio, sin huecos.
  select array_agg(d order by d) into v_faltan
    from (select (min(lower(rango)) + g) as d from public.colegiada_ciclos c cross join generate_series(0, 60) g
           where c.unidad_id = p_unidad group by g) x
   where d < (select max(upper(rango)) from public.colegiada_ciclos where unidad_id = p_unidad)
     and (extract(isodow from d)::integer - 1)::smallint = any (app.colegiada_dias_semana(p_dias_a))
     and (extract(isodow from d)::integer - 1)::smallint = any (app.colegiada_dias_semana(p_dias_b))
     and not exists (select from public.colegiada_ciclos c where c.unidad_id = p_unidad and c.rango @> d);
  if v_faltan is not null then
    v_malo := format('días sin repartir: %s', v_faltan);
  end if;
  -- Nadie reparte el día de su junta ni antes, y al final ya va con los días nuevos.
  if exists (select from public.colegiada_ciclos where unidad_id = p_unidad and lower(rango) <= dia_junta) then
    v_malo := 'reparte días de antes de su junta';
  end if;
  if (select rango from public.colegiada_ciclos where unidad_id = p_unidad order by lower(rango) desc limit 1)
     is distinct from (select daterange(c.semana + p_dias_b[1], c.semana + p_dias_b[cardinality(p_dias_b)] + 1)
                         from public.colegiada_ciclos c where c.unidad_id = p_unidad order by lower(c.rango) desc limit 1) then
    v_malo := 'la última no va con los días nuevos';
  end if;
  if (select count(*) from public.colegiada_ciclos where unidad_id = p_unidad) < 5 then
    v_malo := 'abrió muy pocas';
  end if;
  return v_malo;
end $$;

do $$
declare
  a record;
  b record;
  l record;
  k integer;
  v_malo text;
  n integer := 0;
begin
  select * into l from lugar where lugar.k = '1';
  create temp table config on commit drop as
    select d::smallint as dia, app.colegiada_siete_que_siguen(d::smallint) as dias from unnest(array[1, 3, 4]) d
    union all select d::smallint, '{0,1,2,3,4,5,6}' from unnest(array[1, 4]) d
    union all select 4::smallint, '{0,1,2,3,4}';
  for a in select * from config loop
    for b in select * from config loop
      continue when a = b;
      -- El cambio, de madrugada y a media tarde de cada día de la cuarta semana.
      for k in 0 .. 13 loop
        begin
          v_malo := pg_temp.correr(l.unidad, l.junta, a.dia, a.dias, b.dia, b.dias,
                                   app.instante_en_unidad(l.unidad, l.lunes + 21 + k / 2, 60 + 720 * (k % 2)), l.lunes);
          raise exception using errcode = 'ZZ999', message = coalesce(v_malo, '');
        exception when sqlstate 'ZZ999' then
          assert sqlerrm = '', format('de %s %s a %s %s, momento %s: %s', a.dia, a.dias, b.dia, b.dias, k, sqlerrm);
        end;
        n := n + 1;
      end loop;
    end loop;
  end loop;
  assert n = 30 * 14, n;
  assert not exists (select from public.colegiada_ciclos where unidad_id = (select unidad from lugar where lugar.k = '2'));
end $$;

-- El caso de Ángel, con sus fechas: junta en jueves, de lunes a domingo, y el martes pasa a viernes–jueves con la de
-- la semana siguiente ya abierta.
do $$
declare
  l record;
  v public.colegiada_juntas;
  t timestamptz;
begin
  select * into l from lugar where k = '1';
  update public.colegiada_juntas set dia_semana = 4, rango_dias = '{0,1,2,3,4,5,6}' where id = l.junta returning * into v;
  perform app.colegiada_al_dia(l.unidad, app.instante_en_unidad(l.unidad, l.lunes, 480));
  t := app.instante_en_unidad(l.unidad, l.lunes + 1, 600);
  update public.colegiada_juntas set rango_dias = '{-3,-2,-1,0,1,2,3}' where id = l.junta;
  assert (app.colegiada_sin_huecos(l.unidad, v, t)).id is null, 'no hacía falta abrir otra';
  perform app.colegiada_al_dia(l.unidad, app.instante_en_unidad(l.unidad, l.lunes + 7, 480));
  perform app.colegiada_al_dia(l.unidad, app.instante_en_unidad(l.unidad, l.lunes + 14, 480));
  assert (select array_agg(rango order by rango) from public.colegiada_ciclos where unidad_id = l.unidad)
         = array[daterange(l.lunes + 7, l.lunes + 14), daterange(l.lunes + 14, l.lunes + 18), daterange(l.lunes + 18, l.lunes + 25)];
  -- Una puesta sin su día de junta toma el de la configuración.
  insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
    values (l.unidad, pg_temp.u('b1'), l.junta, l.lunes + 70, daterange(l.lunes + 70, l.lunes + 77), t, t, t + interval '1 hour');
  assert (select dia_junta = l.lunes + 66 from public.colegiada_ciclos where unidad_id = l.unidad and semana = l.lunes + 70);
  delete from public.colegiada_ciclos where unidad_id = l.unidad and semana = l.lunes + 70;
  -- La misma junta no abre dos veces.
  assert app.colegiada_al_dia(l.unidad, app.instante_en_unidad(l.unidad, l.lunes + 14, 481)) = 0;
  update public.colegiada_ciclos set carga_desde = now() - interval '9 days', junta_en = now() - interval '8 days',
         limite_en = now() - interval '8 days' + interval '3 hours', cerrada_en = now() - interval '8 days', cerrada_por = pg_temp.u('e1')
   where unidad_id = l.unidad and lower(rango) = l.lunes + 7;
  update public.colegiada_ciclos set carga_desde = now() - interval '1 day', junta_en = now() + interval '1 day',
         limite_en = now() + interval '1 day 3 hours' where unidad_id = l.unidad and lower(rango) = l.lunes + 14;
  update public.colegiada_ciclos set carga_desde = now() + interval '2 days', junta_en = now() + interval '8 days',
         limite_en = now() + interval '8 days 3 hours' where unidad_id = l.unidad and lower(rango) = l.lunes + 18;
end $$;

-- ── 4. La semana de la mesa que toca dos ────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  l record;
  m jsonb;
begin
  select * into l from lugar where k = '1';
  perform pg_temp.cuenta('f1');
  m := app.mesa_semana(l.lunes + 14);
  assert m ->> 'fase' = 'carga' and (m #>> '{ciclo,desde}')::date = l.lunes + 14 and not (m -> 'ciclo') ? 'fase', m -> 'ciclo';
  assert (select array_agg((x ->> 'fase') || ' ' || ((x ->> 'desde')::date - l.lunes) || '-' || ((x ->> 'hasta')::date - l.lunes))
            from jsonb_array_elements(m -> 'ciclos') x) = array['carga 14-17', 'por_abrir 18-24'], m -> 'ciclos';
  m := app.ms_semana(l.lunes + 14);
  assert m ->> 'faseJunta' = 'carga' and jsonb_array_length(m -> 'ciclos') = 2;
  m := app.mesa_semana(l.lunes + 7);
  assert m ->> 'fase' = 'cerrada' and jsonb_array_length(m -> 'ciclos') = 1;
  m := app.mesa_semana(l.lunes + 70);
  assert m ->> 'fase' = 'sin_ciclo' and m -> 'ciclo' = 'null' and m -> 'ciclos' = '[]', m -> 'ciclo';
  perform pg_temp.cuenta('f2');
  m := app.mesa_semana(l.lunes + 14);
  assert m ->> 'fase' = 'sin_ciclo' and m -> 'ciclos' = '[]', 'la vecina no ve las de A';
end $$;
reset role;

-- ── 6. Dos juntas en la misma semana: la del jueves revisa a la del lunes ───────────────────────
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, dia_junta, rango, carga_desde, junta_en, limite_en, cerrada_en, cerrada_por)
  select pg_temp.u(x.id || l.k), l.unidad, pg_temp.u('b' || l.k), l.junta, l.lunes + 77, l.lunes + 70 + x.dia, daterange(l.lunes + 77 + x.de, l.lunes + 77 + x.a),
         x.t, x.t, x.t + interval '3 hours', case when x.cerrada then x.t end, case when x.cerrada then pg_temp.u('e' || l.k) end
    from lugar l, (values ('c', 0, -6, 1, now() - interval '1 day', true), ('d', 3, 1, 5, now() + interval '1 hour', false)) x (id, dia, de, a, t, cerrada);
insert into public.colegiada_compromisos (id, unidad_id, servicio_id, ciclo_id, responsable_personal_id, texto, para_fecha, anotado_por)
  select pg_temp.u('9' || l.k), l.unidad, pg_temp.u('b' || l.k), pg_temp.u('c' || l.k), pg_temp.u('e' || l.k), 'Traer el equipo', l.lunes + 73, pg_temp.u('e' || l.k) from lugar l;
do $$
declare k text; otra text; c public.colegiada_ciclos; r jsonb;
begin
  foreach k in array array['1', '2'] loop
    otra := translate(k, '12', '21');
    perform pg_temp.cuenta('f' || k);
    select * into c from public.colegiada_ciclos where id = pg_temp.u('d' || k);
    assert app.mesa_compromisos(c.id) #>> '{pasados,0,id}' = pg_temp.u('9' || k)::text;
    assert app.mesa_compromisos(pg_temp.u('c' || k)) -> 'pasados' = '[]', 'la del lunes no revisa lo suyo';
    assert app.mesa_junta_pasada(c.id) #>> '{anterior,id}' = pg_temp.u('c' || k)::text, app.mesa_junta_pasada(c.id)::text;
    assert app.panel_colegiada(c.id) -> 'anterior' <> 'null', 'el panel';
    assert (app.colegiada_resumen_cierre(c) ->> 'por_revisar')::integer = 1;
    r := app.colegiada_acta_datos(c.id);
    assert r::text like '%Traer el equipo%', r::text;
    assert app.colegiada_acta_datos(pg_temp.u('c' || k)) -> 'sesion_pasada' is not distinct from null
        or app.colegiada_acta_datos(pg_temp.u('c' || k)) ->> 'sesion_pasada' not like '%Traer el equipo%';
    assert app.mesa_acta_contenido_1175(c.unidad_id, c.id, null)::jsonb #>> '{compromisosPasados,0,id}' = pg_temp.u('9' || k)::text;
    assert pg_temp.mensaje_de(format($q$select app.fn_revisar_compromiso(%L, 'cumplido')$q$, pg_temp.u('9' || otra))) not like 'P0001 Los compromisos%', 'la vecina';
    perform app.fn_revisar_compromiso(pg_temp.u('9' || k), 'cumplido');
    assert (select revisado_en_ciclo_id = c.id from public.colegiada_compromisos where id = pg_temp.u('9' || k));
  end loop;
end $$;
rollback;
