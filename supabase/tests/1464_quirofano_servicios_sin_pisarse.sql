-- 1464 · Servicios del hospital y vigencias sin pisarse, con dos hospitales (lib/quirofano_dos_personas.sql). La vecina
-- no encuentra los servicios de A y, en lo suyo, con el interruptor apagado, queda el último, como antes.
begin;
\ir lib/quirofano_dos_personas.sql

select pg_temp.guardar(x.n || '-' || h, (select s.id from public.servicios_hospital s
         where s.unidad_id = pg_temp.k('u' || h) and upper(s.abreviatura) = x.a and s.quitado_en is null))
  from (values ('cg', 'CG'), ('uro', 'URO')) x(n, a) cross join unnest(array['a', 'b']) h;
create function pg_temp.marcados(u text) returns text[] language sql security definer as $$
  select array_agg(id::text order by id) from public.servicios_hospital where unidad_id = pg_temp.k(u) and quitado_en is null $$;
create function pg_temp.elige(visto text[], nuevos text[], clave uuid default null) returns text language sql as $$
  select format('select app.fn_elegir_servicios_hospital(%L, %L, %L)', nuevos, jsonb_build_object('marcados', visto), clave) $$;
create function pg_temp.sv(n text) returns text language sql security definer as $$
  select concat_ws('|', nombre, abreviatura, color, opera, icono, responde_compromisos) from public.servicios_hospital where id = pg_temp.t(n) $$;
create function pg_temp.vigencias(s text) returns text language sql security definer as
  $$ select concat_ws('|', vpo, vpa, laboratorios, espera) from app.config_externa(pg_temp.k(s)) $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
-- 1. Elegir: se aplica lo agregado y lo quitado; no choca.
do $$
declare
  abrio text[];
  cg constant text := pg_temp.t('cg-a');
  uro constant text := pg_temp.t('uro-a');
begin
  perform pg_temp.soy('ana');
  assert app.configuracion_quirofano() ->> 'zona' is not null;
  abrio := pg_temp.marcados('ua');
  perform pg_temp.guardar('nuevo', app.fn_guardar_servicio_hospital(null, '{"nombre": "Clínica Nueva", "abreviatura": "Cnv"}', null, null, pg_temp.k('n')));
  assert app.fn_guardar_servicio_hospital(null, '{"nombre": "Clínica Nueva", "abreviatura": "Cnv"}', null, null, pg_temp.k('n')) = pg_temp.t('nuevo');
  -- Beto no vio la nueva y desmarca Cirugía general.
  perform pg_temp.soy('beto');
  execute pg_temp.elige(abrio, array_remove(abrio, cg), pg_temp.k('e1'));
  assert pg_temp.t('nuevo')::text = any (pg_temp.marcados('ua')) and not cg = any (pg_temp.marcados('ua'));
  -- Ana desmarca otro; y «Deshacer» de Beto regresa solo el suyo.
  perform pg_temp.soy('ana');
  execute pg_temp.elige(abrio, array_remove(abrio, uro));
  perform pg_temp.soy('beto');
  execute pg_temp.elige(array_remove(abrio, cg), abrio);
  assert cg = any (pg_temp.marcados('ua')) and not uro = any (pg_temp.marcados('ua')) and pg_temp.t('nuevo')::text = any (pg_temp.marcados('ua'));
  -- Repetida, su clave no vuelve a quitarlo: le dice que ya está marcado (1478).
  assert pg_temp.choque(pg_temp.elige(abrio, array_remove(abrio, cg), pg_temp.k('e1'))) like 'marcados|%|Beto';
  assert cg = any (pg_temp.marcados('ua'));
  execute pg_temp.elige(array_remove(abrio, uro), abrio);
  assert pg_temp.falla(format('select app.fn_elegir_servicios_hospital(%L, ''{"marcados": 1}'')', abrio)) ->> 'pista' = 'visto';
end $$;

-- 2. Nombre, abreviatura, color, opera (Servicios) e icono, siglas y compromisos (Colegiada).
do $$
declare
  a constant text := format('select app.fn_guardar_servicio_hospital(%L, %%L, null, %%L)', pg_temp.t('cg-a'));
begin
  perform pg_temp.soy('ana');
  execute format(a, '{"nombre": "Cirugía de Ana"}', '{"nombre": "Cirugía general"}');
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(a, '{"nombre": "Cirugía de Beto"}', '{"nombre": "Cirugía general"}')) = 'nombre|Cirugía de Ana|Ana';
  execute format(a, '{"color": 9}', '{"color": 1}');
  execute format(a, '{"abreviatura": "cx"}', '{"abreviatura": "CG"}');
  assert pg_temp.sv('cg-a') like 'Cirugía de Ana|Cx|%', pg_temp.sv('cg-a');
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(a, '{"abreviatura": "CIR"}', '{"abreviatura": "CG"}')) = 'abreviatura|Cx|Beto';
end $$;
-- Icono y siglas son datos distintos: ya no se rechaza uno por la versión del otro.
do $$
declare
  b constant text := format('select app.fn_mesa_guardar_servicio(%L, %%L, 1, %%L, %%L)', pg_temp.t('uro-a'));
  visto jsonb;
  r jsonb;
begin
  perform pg_temp.soy('ana');
  visto := (select jsonb_build_object('icono', x -> 'icono') from jsonb_array_elements(app.mesa_configuracion() -> 'servicios') x
             where x ->> 'id' = pg_temp.t('uro-a')::text);
  execute format(b, '{"icono": "hueso"}', visto, null);
  perform pg_temp.soy('beto');
  execute format(b, '{"abreviatura": "Urg"}', '{"abreviatura": "URO"}', null);
  assert pg_temp.sv('uro-a') like '%|Urg|%|hueso|%', pg_temp.sv('uro-a');
  assert pg_temp.choque(format(b, '{"icono": "rodilla"}', visto, null)) = 'icono|hueso|Ana';
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(b, '{"abreviatura": "Cx"}', '{"abreviatura": "URO"}', null)) = 'abreviatura|Urg|Beto',
    'primero, que otra persona ya las cambió';
  -- Responde compromisos: los dos lo quitan; al segundo se le dice que no cambió nada.
  execute format(b, '{"responde_compromisos": true}', '{"responde_compromisos": false}', null);
  execute format(b, '{"responde_compromisos": false}', '{"responde_compromisos": true}', pg_temp.k('r1')) into r;
  assert (r ->> 'cambio')::boolean;
  perform pg_temp.soy('beto');
  execute format(b, '{"responde_compromisos": false}', '{"responde_compromisos": true}', null) into r;
  assert not (r ->> 'cambio')::boolean, r::text;
  -- Sin lo visto, la versión se revisa como antes.
  assert pg_temp.falla(format(b, '{"icono": null}', null, null)) ->> 'pista' = 'conflicto_version';
end $$;

-- 3. Vigencias: configuracion_servicio es de todos; cambiarle otra cosa no estorba.
do $$
declare
  q constant text := 'select app.fn_configurar_vigencias_externa(%s, %s, %s, %s, null, %L, %L)';
begin
  perform pg_temp.soy('ana');
  execute format(q, 9, 3, 3, 20, '{"vpo": 6}', pg_temp.k('v1'));
  perform pg_temp.soy('beto');
  execute format(q, 6, 3, 4, 20, '{"laboratorios": 3}', null);
  assert pg_temp.vigencias('sa') = '9|3|4|20', pg_temp.vigencias('sa');
  assert pg_temp.choque(format(q, 7, 3, 4, 20, '{"vpo": 6}', null)) = 'vpo|9|Ana';
  execute format(q, 7, 3, 4, 20, '{"vpo": 9}', null);
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, 9, 3, 3, 20, '{"vpo": 6}', pg_temp.k('v1'))) = 'vpo|7|Beto';
  assert pg_temp.vigencias('sa') = '7|3|4|20', pg_temp.vigencias('sa');
  perform app.fn_configurar_vigencias_externa(6, 3, 3, 20);
  assert pg_temp.vigencias('sa') = '6|3|3|20', 'sin lo visto, como antes';
end $$;

-- 4. La vecina.
do $$
declare
  antes text := pg_temp.sv('cg-a') || pg_temp.sv('uro-a') || pg_temp.vigencias('sa') || pg_temp.marcados('ua')::text;
  abrio text[];
begin
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format('select app.fn_guardar_servicio_hospital(%L, ''{"nombre": "X"}'', null, ''{"nombre": "y"}'')', pg_temp.t('cg-a')));
  assert pg_temp.no_la_ve(format('select app.fn_mesa_guardar_servicio(%L, ''{"icono": null}'', null, ''{"icono": "y"}'')', pg_temp.t('uro-a')));
  assert pg_temp.falla(pg_temp.elige('{}', array[pg_temp.t('cg-a')::text])) ->> 'codigo' = '22023', 'un servicio de A no está en su hospital';
  abrio := pg_temp.marcados('ub');
  -- Apagado: quedan exactamente los marcados y manda el último.
  execute pg_temp.elige(abrio, array_remove(abrio, pg_temp.t('cg-b')::text));
  execute pg_temp.elige(abrio, array_remove(abrio, pg_temp.t('uro-b')::text));
  assert pg_temp.t('cg-b')::text = any (pg_temp.marcados('ub'));
  perform app.fn_configurar_vigencias_externa(9, 3, 3, 20, null, '{"vpo": 1}');
  perform app.fn_configurar_vigencias_externa(6, 3, 4, 20, null, '{"laboratorios": 1}');
  assert pg_temp.vigencias('sb') = '6|3|4|20', pg_temp.vigencias('sb');
  assert antes = pg_temp.sv('cg-a') || pg_temp.sv('uro-a') || pg_temp.vigencias('sa') || pg_temp.marcados('ua')::text;
end $$;
-- Dora modera A con su cuenta, sin ser jefa ni suplente. Apagado, lo suyo se guarda como antes; encendido, se le compara
-- igual que a la jefatura y se sabe que fue ella (1339). Lo de la jefatura se le niega con su motivo de siempre.
reset role;
insert into auth.users (id, is_anonymous) values (pg_temp.k('dora'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Dora', pg_temp.k('dora'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), '814600009');
select pg_temp.soy('ana');
select app.fn_nombrar_moderador(pg_temp.k('p-dora'), pg_temp.k('sa'));
create function pg_temp.solo_jefatura(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when insufficient_privilege then
  return sqlerrm like 'Solo %';
end $$;
create function pg_temp.guarda_dora() returns void language plpgsql as $$
begin
  perform pg_temp.soy('dora');
  perform app.fn_mesa_guardar_servicio(pg_temp.t('uro-a'), '{"icono": "icono-1", "abreviatura": "Doa", "responde_compromisos": true}',
    null, '{"icono": "x", "abreviatura": "x", "responde_compromisos": false}', pg_temp.k('dora-s'));
  assert pg_temp.sv('uro-a') like '%|Doa|%|icono-1|t', pg_temp.sv('uro-a');
end $$;
create function pg_temp.no_puede_dora() returns void language plpgsql as $$
begin
  perform pg_temp.soy('dora');
  assert pg_temp.solo_jefatura(pg_temp.elige('{}', '{}', pg_temp.k('dora-e')));
  assert pg_temp.solo_jefatura(format('select app.fn_quitar_servicio_hospital(%L, %L)', pg_temp.t('cg-a'), pg_temp.k('dora-q')));
  assert pg_temp.solo_jefatura(format('select app.fn_guardar_servicio_hospital(%L, ''{"nombre": "X"}'', null, ''{"nombre": "y"}'', %L)',
    pg_temp.t('cg-a'), pg_temp.k('dora-g')));
  -- Las vigencias son de su servicio: modera la colegiada, pero no tiene sesión de captura.
  assert pg_temp.falla(format('select app.fn_configurar_vigencias_externa(9, 3, 3, 20, null, ''{"vpo": 1}'', %L)', pg_temp.k('dora-v'))) ->> 'codigo' = '42501';
end $$;
grant execute on function pg_temp.guarda_dora(), pg_temp.no_puede_dora(), pg_temp.solo_jefatura(text) to public;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', false);
set local role authenticated;
select pg_temp.guarda_dora(), pg_temp.no_puede_dora();
reset role;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', true);
set local role authenticated;
do $$
declare
  q constant text := format('select app.fn_mesa_guardar_servicio(%L, %%L, null, %%L, %%L)', pg_temp.t('uro-a'));
begin
  perform pg_temp.no_puede_dora();
  perform pg_temp.soy('ana');
  execute format(q, '{"icono": "hueso"}', '{"icono": "icono-1"}', null);
  -- El icono choca; al dejar el de Ana, las siglas que también cambió se guardan.
  perform pg_temp.soy('dora');
  assert pg_temp.choque(format(q, '{"icono": "rodilla", "abreviatura": "Dob"}', '{"icono": "icono-1", "abreviatura": "Doa"}', null)) = 'icono|hueso|Ana';
  execute format(q, '{"abreviatura": "Dob"}', '{"abreviatura": "Doa"}', pg_temp.k('dora-s2'));
  assert pg_temp.sv('uro-a') like '%|Dob|%|hueso|t', pg_temp.sv('uro-a');
  -- A Ana se le dice que fue ella, y su clave repetida choca con lo de Ana.
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, '{"abreviatura": "Uro"}', '{"abreviatura": "Doa"}', null)) = 'abreviatura|Dob|Dora';
  execute format(q, '{"abreviatura": "Uro"}', '{"abreviatura": "Dob"}', null);
  perform pg_temp.soy('dora');
  assert pg_temp.choque(format(q, '{"abreviatura": "Dob"}', '{"abreviatura": "Doa"}', pg_temp.k('dora-s2'))) = 'abreviatura|Uro|Ana';
  assert pg_temp.sv('uro-a') like '%|Uro|%', pg_temp.sv('uro-a');
  assert pg_temp.no_la_ve(format('select app.fn_mesa_guardar_servicio(%L, ''{"icono": null}'', null, ''{"icono": "y"}'')', pg_temp.t('uro-b')));
end $$;
reset role;

rollback;
