-- 1361 · Cirujano, sangre y notas de la ficha sin pisarse, con dos hospitales. En A, Ana (jefa) y Beto (suplente)
-- cambian la misma cirugía; en B, Carla (jefa), la vecina, no ve ni toca nada, tampoco por el aviso de choque.
-- 1. Interruptor apagado: como antes (los tres datos se reemplazan y la versión cuenta), con visto o sin él.
-- 2. Encendido: datos distintos se guardan los dos; el mismo choca y dice qué hay, quién y cuándo, sin guardar nada.
-- 3. La clave: repetir contesta lo mismo sin guardar otra vez, o choca si otro ya lo cambió. 4. La vecina. 5. Lo que no se acepta.
-- Ninguna prueba depende de la hora del día.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1361-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;
create function pg_temp.falla(q text) returns jsonb language plpgsql as $$
declare s text; h text; d text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, d = pg_exception_detail;
  return jsonb_build_object('codigo', s, 'pista', h, 'detalle', d);
end $$;
create temp table t (n text primary key, id uuid not null);
create function pg_temp.t(n text) returns uuid language sql as $$ select id from t where t.n = $1 $$;
create function pg_temp.version(n text) returns integer language sql security definer as
  $$ select version from public.programaciones_quirofano where id = pg_temp.t(n) $$;
-- «cirujano|paquetes tipo|notas» de la cirugía de una programación.
create function pg_temp.hay(n text) returns text language sql security definer as $$
  select concat_ws('|', coalesce(p.nombre_completo, '-'), coalesce(c.sangre_paquetes || c.sangre_tipo, '-'), coalesce(c.notas, '-'))
    from public.cirugias c left join public.personal p on p.id = c.cirujano_id
   where c.programacion_actual_id = pg_temp.t(n) $$;
create function pg_temp.cambios(n text) returns integer language sql security definer as $$
  select count(*)::integer from auditoria.cambios b join public.cirugias c on c.id = b.registro_id
   where b.tabla = 'public.cirugias' and c.programacion_actual_id = pg_temp.t(n) $$;

insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A 1361'), (pg_temp.k('ub'), 'Hospital B 1361');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Ortopedia', 'q1345-a'), (pg_temp.k('sb'), pg_temp.k('ub'), 'Ortopedia', 'q1345-b');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.k('sa'), pg_temp.k('ua')), (pg_temp.k('sb'), pg_temp.k('ub'));
insert into auth.users (id, is_anonymous) select pg_temp.k(x), false from unnest(array['ana', 'beto', 'carla']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.k('p-ana'), pg_temp.k('ua'), pg_temp.k('sa'), 'jefe', 'Ana', pg_temp.k('ana')),
  (pg_temp.k('p-beto'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Beto', pg_temp.k('beto')),
  (pg_temp.k('p-carla'), pg_temp.k('ub'), pg_temp.k('sb'), 'jefe', 'Carla', pg_temp.k('carla'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-beto'), pg_temp.k('ua'), pg_temp.k('sa'), '814600001');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('p-beto'), current_date - 2, current_date + 30);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.k('ua'), pg_temp.k('sa')), (pg_temp.k('ub'), pg_temp.k('sb'));

-- En cada hospital, una sala propia y una cirugía programada el martes que viene o el primero sin festivo.
create function pg_temp.sembrar(p_quien text, u text, s text, n text) returns void language plpgsql as $$
declare
  v_sala uuid; v_pa uuid; v_cx uuid; v_dia date;
begin
  perform pg_temp.soy(p_quien);
  perform app.fn_estrenar_quirofano();
  v_sala := app.fn_guardar_sala(null, '{"nombre": "Propia"}', null);
  perform app.fn_mesa_guardar_permitidos(v_sala, false, (select jsonb_build_array(h.id) from public.servicios_hospital h
                                          where h.unidad_id = pg_temp.k(u) and h.servicio_argus_id = pg_temp.k(s)));
  insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
    values (pg_temp.k(u), pg_temp.k(s), '9801460001', '1M1990OR', 'Externa Ficticia') returning id into v_pa;
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9,
                               procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto)
    values (pg_temp.k(u), pg_temp.k(s), v_pa, 'externa', '47.09', 'Operación ficticia', 'S72.0', 'Fractura ficticia')
    returning id into v_cx;
  insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha,
      declarado_por, declarado_en, enviada_el, clave_idempotencia)
    values (pg_temp.k(u), pg_temp.k(s), v_cx, 40, current_date - 3, current_date - 3, current_date - 3,
      pg_temp.k('p-' || p_quien), now(), current_date - 2, gen_random_uuid());
  select min(d) into v_dia from (select app.lunes_de(app.hoy_de_la_unidad(pg_temp.k(u))) + 8 + 7 * g as d
                                   from generate_series(0, 5) g) x
   where not exists (select from app.festivos_de_unidad(pg_temp.k(u), x.d, x.d));
  insert into t select n, (app.fn_ms_programar('cirugia', v_cx, v_sala, v_dia, 'matutino', 1::smallint, false, 60)
                             ->> 'programacion_id')::uuid;
end $$;
select pg_temp.sembrar('ana', 'ua', 'sa', 'pa'), pg_temp.sembrar('carla', 'ub', 'sb', 'pb');
update public.cirugias set cirujano_id = null where programacion_actual_id in (pg_temp.t('pa'), pg_temp.t('pb'));
grant select on t to authenticated;
grant execute on all functions in schema pg_temp to public;

-- 1. Apagado: como antes, también si la pantalla nueva ya manda lo visto.
set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  perform app.fn_ms_datos(pg_temp.t('pa'), pg_temp.version('pa'), pg_temp.k('p-ana'), null, ' Torre ');
  assert pg_temp.hay('pa') = 'Ana|-|Torre', pg_temp.hay('pa');
  perform pg_temp.soy('beto');
  perform app.fn_ms_datos(pg_temp.t('pa'), pg_temp.version('pa'), null, '{"paquetes": 2, "tipo": "O+"}', '',
                          p_visto => '{"sangre": null}');
  assert pg_temp.hay('pa') = '-|2O+|-', 'apagado: se reemplazan los tres. ' || pg_temp.hay('pa');
  assert pg_temp.falla(format($q$select app.fn_ms_datos(%L, 99, p_visto => '{"notas": null}')$q$, pg_temp.t('pa')))
         ->> 'pista' = 'conflicto_version', 'apagado: la versión cuenta';
  perform app.fn_ms_datos(pg_temp.t('pa'), null);
  assert pg_temp.hay('pa') = '-|-|-', 'vacío quita';
end $$;
reset role;

-- 2. Encendido en A. La versión de la programación ya no cuenta: que la muevan no choca con sus datos.
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', true);
set local role authenticated;
do $$
declare
  f jsonb;
  n integer;
begin
  perform pg_temp.soy('ana');
  perform app.fn_ms_datos(pg_temp.t('pa'), 99, pg_temp.k('p-ana'), null, 'Torre', '{"cirujano": null, "notas": null}');
  perform pg_temp.soy('beto');
  perform app.fn_ms_datos(pg_temp.t('pa'), 99, null, '{"paquetes": 2, "tipo": "O+"}', '', '{"sangre": null}');
  assert pg_temp.hay('pa') = 'Ana|2O+|Torre', 'datos distintos: los dos. ' || pg_temp.hay('pa');

  -- El mismo dato: no guarda nada de la operación (tampoco la sangre, que no chocaba) y dice qué hay.
  f := pg_temp.falla(format($q$select app.fn_ms_datos(%L, null, null, null, 'Arco en C', '{"notas": null, "sangre": {"paquetes": 2, "tipo": "O+"}}')$q$,
                            pg_temp.t('pa')));
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio', f::text;
  f := (f ->> 'detalle')::jsonb;
  assert jsonb_array_length(f -> 'datos') = 1 and f #>> '{datos,0,dato}' = 'notas' and f #>> '{datos,0,ahora}' = 'Torre'
     and f #>> '{datos,0,por,nombre}' = 'Ana' and f #> '{datos,0,por,tu}' = 'false' and f #>> '{datos,0,en}' is not null, f::text;
  assert pg_temp.hay('pa') = 'Ana|2O+|Torre', pg_temp.hay('pa');
  -- El cirujano y la sangre también, con quién los puso en su columna.
  f := (pg_temp.falla(format($q$select app.fn_ms_datos(%L, null, %L, '{"paquetes": 1, "tipo": "A+"}', null, '{"cirujano": null, "sangre": null}')$q$,
                             pg_temp.t('pa'), pg_temp.k('p-beto'))) ->> 'detalle')::jsonb;
  assert f #>> '{datos,0,ahora}' = pg_temp.k('p-ana')::text and f #>> '{datos,0,por,nombre}' = 'Ana'
     and f #> '{datos,1,ahora}' = '{"tipo": "O+", "paquetes": 2}' and f #>> '{datos,1,por,nombre}' = 'Beto', f::text;

  -- «Poner lo mío»: con lo que se le enseñó como visto. Lo que ya está igual, o nada tocado, no escribe otra vez.
  perform app.fn_ms_datos(pg_temp.t('pa'), null, null, null, 'Arco en C', '{"notas": "Torre"}');
  assert pg_temp.hay('pa') = 'Ana|2O+|Arco en C', pg_temp.hay('pa');
  n := pg_temp.cambios('pa');
  perform app.fn_ms_datos(pg_temp.t('pa'), null, null, null, 'Arco en C', '{"notas": null}');
  perform app.fn_ms_datos(pg_temp.t('pa'), null, null, null, null, '{}');
  assert pg_temp.cambios('pa') = n and pg_temp.hay('pa') = 'Ana|2O+|Arco en C', 'igual: no escribe';
  -- Quitar es un cambio como otro.
  perform app.fn_ms_datos(pg_temp.t('pa'), null, null, null, '', '{"sangre": {"tipo": "O+", "paquetes": 2}, "notas": "Arco en C"}');
  assert pg_temp.hay('pa') = 'Ana|-|-', pg_temp.hay('pa');
  -- Una pantalla de antes, sin lo visto, guarda como antes.
  perform app.fn_ms_datos(pg_temp.t('pa'), pg_temp.version('pa'), pg_temp.k('p-beto'), null, 'Vieja');
  assert pg_temp.hay('pa') = 'Beto|-|Vieja', pg_temp.hay('pa');
end $$;

-- 3. La clave: la respuesta se perdió y se repite. Si sigue lo que dejó, contesta lo mismo; si otra persona lo cambió,
-- choca y dice quién: nunca «listo» sin haber guardado.
do $$
declare
  q constant text := format($q$select app.fn_ms_datos(%L, null, null, null, %%L, '{"notas": "Vieja"}', %L)$q$, pg_temp.t('pa'), pg_temp.k('clave'));
  r jsonb;
  f jsonb;
begin
  perform pg_temp.soy('ana');
  execute format(q, 'De Ana') into r;
  assert r ->> 'repetido' = 'false' and r ->> 'programacion_id' = pg_temp.t('pa')::text, r::text;
  -- Otra persona cambia otro dato: repetir sigue bien.
  perform pg_temp.soy('beto');
  perform app.fn_ms_datos(pg_temp.t('pa'), null, null, '{"paquetes": 3, "tipo": "A+"}', null, '{"sangre": null}');
  perform pg_temp.soy('ana');
  execute format(q, 'De Ana') into r;
  assert r ->> 'repetido' = 'true' and r ->> 'programacion_id' = pg_temp.t('pa')::text, r::text;
  assert pg_temp.hay('pa') = 'Beto|3A+|De Ana', pg_temp.hay('pa');
  perform pg_temp.soy('beto');
  perform app.fn_ms_datos(pg_temp.t('pa'), null, null, null, 'De Beto', '{"notas": "De Ana", "sangre": {"paquetes": 3, "tipo": "A+"}}');
  perform pg_temp.soy('ana');
  f := pg_temp.falla(format(q, 'De Ana'));
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio'
     and (f ->> 'detalle')::jsonb #>> '{datos,0,ahora}' = 'De Beto'
     and (f ->> 'detalle')::jsonb #>> '{datos,0,por,nombre}' = 'Beto', 'repetida tras otro: ' || f::text;
  assert pg_temp.hay('pa') = 'Beto|-|De Beto', pg_temp.hay('pa');
  assert pg_temp.falla(format(q, 'Otra')) ->> 'pista' = 'clave_usada', 'la clave es de un solo guardado';
end $$;

-- 3b. Lo mismo apagado: sin cambios de nadie contesta que sí; si otra persona lo cambió, se rechaza como siempre.
reset role;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', false);
set local role authenticated;
do $$
declare
  v integer := pg_temp.version('pa');
  q constant text := format($q$select app.fn_ms_datos(%L, %s, null, null, 'De Ana', '{"notas": "De Beto"}', %L)$q$, pg_temp.t('pa'), v,
                            pg_temp.k('apagado'));
  r jsonb;
begin
  perform pg_temp.soy('ana');
  execute q;
  execute q into r;
  assert r ->> 'repetido' = 'true' and pg_temp.hay('pa') = '-|-|De Ana', r::text || pg_temp.hay('pa');
  perform pg_temp.soy('beto');
  perform app.fn_ms_datos(pg_temp.t('pa'), pg_temp.version('pa'), null, null, 'De Beto', p_clave => pg_temp.k('apagado-beto'));
  perform pg_temp.soy('ana');
  assert pg_temp.falla(q) ->> 'pista' = 'conflicto_version', 'apagado: no dice listo';
  assert pg_temp.hay('pa') = '-|-|De Beto', pg_temp.hay('pa');
  perform pg_temp.soy('beto');
  perform app.fn_ms_datos(pg_temp.t('pa'), null, pg_temp.k('p-beto'), null, 'De Beto');
end $$;
reset role;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', true);
set local role authenticated;

-- 4. La vecina: no la encuentra, el aviso no dice nada de A, y lo suyo sigue con su propio interruptor, apagado.
do $$
declare
  f jsonb;
begin
  perform pg_temp.soy('carla');
  f := pg_temp.falla(format($q$select app.fn_ms_datos(%L, null, null, null, 'De Carla', '{"notas": "otra"}', %L)$q$,
                            pg_temp.t('pa'), pg_temp.k('clave')));
  assert f ->> 'codigo' = 'P0002' and coalesce(f ->> 'detalle', '') = '', f::text;
  assert pg_temp.falla(format($q$select app.fn_ms_datos(%L, null, %L, null, null, '{"cirujano": null}')$q$, pg_temp.t('pb'),
                              pg_temp.k('p-ana'))) ->> 'codigo' = '22023', 'un cirujano de A no entra en B';
  perform app.fn_ms_datos(pg_temp.t('pb'), null, pg_temp.k('p-carla'), null, 'Una', '{"notas": null}', pg_temp.k('clave'));
  perform app.fn_ms_datos(pg_temp.t('pb'), null, null, null, 'Dos', '{"notas": null}');
  assert pg_temp.hay('pb') = '-|-|Dos', 'apagado en B: ' || pg_temp.hay('pb');
  assert pg_temp.hay('pa') = 'Beto|-|De Beto', pg_temp.hay('pa');
end $$;

-- 5. Lo que no se acepta.
do $$
declare
  x text;
begin
  perform pg_temp.soy('ana');
  foreach x in array array['[]', 'null', '"notas"', '{"cama": 1}'] loop
    assert pg_temp.falla(format('select app.fn_ms_datos(%L, null, p_visto => %L)', pg_temp.t('pa'), x)) ->> 'codigo' = '22023', x;
  end loop;
  assert pg_temp.falla(format($q$select app.fn_ms_datos(%L, null, null, '{"paquetes": 11}', null, '{"sangre": null}')$q$,
                              pg_temp.t('pa'))) ->> 'pista' = 'sangre';
  assert pg_temp.falla(format($q$select app.fn_ms_datos(%L, null, null, null, %L, '{"notas": null}')$q$,
                              pg_temp.t('pa'), repeat('a', 501))) ->> 'codigo' = '22023';
end $$;
reset role;

rollback;
