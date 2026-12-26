-- Para las pruebas de guardados de Quirófano (1348 y siguientes); se carga con «\ir» dentro de la transacción de cada
-- una. Dos hospitales: en A, Ana (jefa) y Beto (suplente), con el interruptor encendido; en B, Carla (jefa), la vecina,
-- con el suyo apagado. Los dos moderan su colegiada. En cada uno, una sala propia, otra de la colegiada y un día sin
-- festivo (pg_temp.dia). Todo ficticio.
create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('qx-dos-' || n)::uuid $$;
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
  return jsonb_build_object('codigo', s, 'pista', h, 'detalle', case when d like '{%' then d::jsonb end);
end $$;
-- El choque de un dato: «dato|lo de ahora|quién», o el código si no fue un choque.
create function pg_temp.choque(q text) returns text language plpgsql as $$
declare f jsonb := pg_temp.falla(q); d jsonb := f #> '{detalle,datos,0}';
begin
  if f ->> 'pista' is distinct from 'dato_cambio' then
    return coalesce(f ->> 'codigo', 'guardó');
  end if;
  assert f ->> 'codigo' = 'PT409' and (d ->> 'por' is null) = (d ->> 'en' is null), f::text;
  return concat_ws('|', d ->> 'dato', coalesce(d ->> 'ahora', '-'), coalesce(d #>> '{por,nombre}', '-'));
end $$;
-- La vecina no la encuentra y el rechazo no le dice nada más.
create function pg_temp.no_la_ve(q text) returns boolean language sql as
  $$ select f ->> 'codigo' = 'P0002' and f ->> 'detalle' is null from pg_temp.falla(q) f $$;
create temp table t (n text primary key, id uuid not null);
create function pg_temp.t(n text) returns uuid language sql as $$ select id from t where t.n = $1 $$;
create function pg_temp.guardar(n text, id uuid) returns uuid language sql as
  $$ insert into t values (n, id) returning id $$;

insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Ortopedia', 'qx-dos-a'), (pg_temp.k('sb'), pg_temp.k('ub'), 'Ortopedia', 'qx-dos-b');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.k('sa'), pg_temp.k('ua')), (pg_temp.k('sb'), pg_temp.k('ub'));
insert into auth.users (id, is_anonymous) select pg_temp.k(x), false from unnest(array['ana', 'beto', 'carla']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.k('p-ana'), pg_temp.k('ua'), pg_temp.k('sa'), 'jefe', 'Ana', pg_temp.k('ana')),
  (pg_temp.k('p-beto'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Beto', pg_temp.k('beto')),
  (pg_temp.k('p-carla'), pg_temp.k('ub'), pg_temp.k('sb'), 'jefe', 'Carla', pg_temp.k('carla'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-beto'), pg_temp.k('ua'), pg_temp.k('sa'), '814600002');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('p-beto'), current_date - 2, current_date + 30);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.k('ua'), pg_temp.k('sa')), (pg_temp.k('ub'), pg_temp.k('sb'));
create function pg_temp.dia(u text) returns date language sql stable security definer as $$
  select min(x.d) from (select app.lunes_de(app.hoy_de_la_unidad(pg_temp.k(u))) + 8 + 7 * g as d from generate_series(0, 5) g) x
   where not exists (select from app.festivos_de_unidad(pg_temp.k(u), x.d, x.d)) $$;

-- Una cirugía de consulta externa en la cola (a/b: el hospital).
create function pg_temp.externa(h text, n integer, p_cie9 text, p_texto text) returns uuid language plpgsql security definer as $$
declare v_pa uuid; v_cx uuid; u uuid := pg_temp.k('u' || h); s uuid := pg_temp.k('s' || h);
begin
  insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
    values (u, s, '980146000' || n, '1M1990OR', 'Externa Ficticia ' || n) returning id into v_pa;
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9,
                               procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto)
    values (u, s, v_pa, 'externa', p_cie9, p_texto, 'S72.0', 'Fractura ficticia Garden IV') returning id into v_cx;
  insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha,
      declarado_por, declarado_en, enviada_el, clave_idempotencia)
    values (u, s, v_cx, 40, current_date - 3, current_date - 3, current_date - 3,
      pg_temp.k(case h when 'a' then 'p-ana' else 'p-carla' end), now(), current_date - 2, gen_random_uuid());
  return v_cx;
end $$;
do $$
declare
  h text;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
    perform app.fn_estrenar_quirofano();
    perform pg_temp.guardar('propia-' || h, app.fn_guardar_sala(null, '{"nombre": "Propia"}', null));
    perform pg_temp.guardar('sala-' || h, app.fn_guardar_sala(null, '{"nombre": "Colegiada"}', null));
    perform app.fn_mesa_guardar_permitidos(pg_temp.t('propia-' || h), false,
      (select jsonb_build_array(x.id) from public.servicios_hospital x
        where x.unidad_id = pg_temp.k('u' || h) and x.servicio_argus_id = pg_temp.k('s' || h)));
  end loop;
  perform pg_temp.soy('ana');
  perform app.fn_nombrar_moderador(pg_temp.k('p-beto'), pg_temp.k('sa'));
  perform app.proteger_guardados(pg_temp.k('sa'), 'quirofano', true);
end $$;
grant select, insert on t to authenticated;
grant execute on all functions in schema pg_temp to public;
