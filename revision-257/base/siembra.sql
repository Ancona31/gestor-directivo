begin; create schema zz; grant usage on schema zz to public;
-- Para las pruebas de guardados de Quirófano (1461 y siguientes); se carga con «\ir» dentro de la transacción de cada
-- una. Dos hospitales: en A, Ana (jefa) y Beto (suplente), con el interruptor encendido; en B, Carla (jefa), la vecina,
-- con el suyo apagado. Los dos moderan su colegiada. En cada uno, una sala propia, otra de la colegiada y un día sin
-- festivo (zz.dia). Todo ficticio.
create function zz.k(n text) returns uuid language sql immutable as $$ select md5('qx-dos-' || n)::uuid $$;
create function zz.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', zz.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;
create function zz.falla(q text) returns jsonb language plpgsql as $$
declare s text; h text; d text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, d = pg_exception_detail;
  return jsonb_build_object('codigo', s, 'pista', h, 'detalle', case when d like '{%' then d::jsonb end);
end $$;
-- El choque de un dato: «dato|lo de ahora|quién», o el código si no fue un choque.
create function zz.choque(q text) returns text language plpgsql as $$
declare f jsonb := zz.falla(q); d jsonb := f #> '{detalle,datos,0}';
begin
  if f ->> 'pista' is distinct from 'dato_cambio' then
    return coalesce(f ->> 'codigo', 'guardó');
  end if;
  assert f ->> 'codigo' = 'PT409' and (d ->> 'por' is null) = (d ->> 'en' is null), f::text;
  return concat_ws('|', d ->> 'dato', coalesce(d ->> 'ahora', '-'), coalesce(d #>> '{por,nombre}', '-'));
end $$;
-- La vecina no la encuentra y el rechazo no le dice nada más.
create function zz.no_la_ve(q text) returns boolean language sql as
  $$ select f ->> 'codigo' = 'P0002' and f ->> 'detalle' is null from zz.falla(q) f $$;
create table zz.t (n text primary key, id uuid not null);
create function zz.t(n text) returns uuid language sql as $$ select id from zz.t where t.n = $1 $$;
create function zz.guardar(n text, id uuid) returns uuid language sql as
  $$ insert into zz.t values (n, id) returning id $$;

insert into public.unidades (id, nombre) values (zz.k('ua'), 'Hospital A'), (zz.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (zz.k('sa'), zz.k('ua'), 'Ortopedia', 'qx-dos-a'), (zz.k('sb'), zz.k('ub'), 'Ortopedia', 'qx-dos-b');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (zz.k('sa'), zz.k('ua')), (zz.k('sb'), zz.k('ub'));
insert into auth.users (id, is_anonymous) select zz.k(x), false from unnest(array['ana', 'beto', 'carla']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (zz.k('p-ana'), zz.k('ua'), zz.k('sa'), 'jefe', 'Ana', zz.k('ana')),
  (zz.k('p-beto'), zz.k('ua'), zz.k('sa'), 'medico_base', 'Beto', zz.k('beto')),
  (zz.k('p-carla'), zz.k('ub'), zz.k('sb'), 'jefe', 'Carla', zz.k('carla'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (zz.k('p-beto'), zz.k('ua'), zz.k('sa'), '814600002');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (zz.k('ua'), zz.k('sa'), zz.k('p-beto'), current_date - 2, current_date + 30);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (zz.k('ua'), zz.k('sa')), (zz.k('ub'), zz.k('sb'));
create function zz.dia(u text) returns date language sql stable security definer as $$
  select min(x.d) from (select app.lunes_de(app.hoy_de_la_unidad(zz.k(u))) + 8 + 7 * g as d from generate_series(0, 5) g) x
   where not exists (select from app.festivos_de_unidad(zz.k(u), x.d, x.d)) $$;

-- Una cirugía de consulta externa en la cola (a/b: el hospital).
create function zz.externa(h text, n integer, p_cie9 text, p_texto text) returns uuid language plpgsql security definer as $$
declare v_pa uuid; v_cx uuid; u uuid := zz.k('u' || h); s uuid := zz.k('s' || h);
begin
  insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
    values (u, s, '980146000' || n, '1M1990OR', 'Externa Ficticia ' || n) returning id into v_pa;
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9,
                               procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto)
    values (u, s, v_pa, 'externa', p_cie9, p_texto, 'S72.0', 'Fractura ficticia Garden IV') returning id into v_cx;
  insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha,
      declarado_por, declarado_en, enviada_el, clave_idempotencia)
    values (u, s, v_cx, 40, current_date - 3, current_date - 3, current_date - 3,
      zz.k(case h when 'a' then 'p-ana' else 'p-carla' end), now(), current_date - 2, gen_random_uuid());
  return v_cx;
end $$;
do $$
declare
  h text;
begin
  foreach h in array array['a', 'b'] loop
    perform zz.soy(case h when 'a' then 'ana' else 'carla' end);
    perform app.fn_estrenar_quirofano();
    perform zz.guardar('propia-' || h, app.fn_guardar_sala(null, '{"nombre": "Propia"}', null));
    perform zz.guardar('sala-' || h, app.fn_guardar_sala(null, '{"nombre": "Colegiada"}', null));
    perform app.fn_mesa_guardar_permitidos(zz.t('propia-' || h), false,
      (select jsonb_build_array(x.id) from public.servicios_hospital x
        where x.unidad_id = zz.k('u' || h) and x.servicio_argus_id = zz.k('s' || h)));
  end loop;
  perform zz.soy('ana');
  perform app.fn_nombrar_moderador(zz.k('p-beto'), zz.k('sa'));
end $$;
grant select, insert on zz.t to authenticated;
grant execute on all functions in schema zz to public;
-- cuentas de más
insert into auth.users (id, is_anonymous) select zz.k(x), false from unnest(array['mod','nadia','dora']) x;
insert into auth.users (id, is_anonymous) select zz.k(x), true from unnest(array['uro','asis','per','piso','piso0','kiosko','qx','uro2','prov','pantalla']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values (zz.k('sc'), zz.k('ua'), 'Cirugía', 'qx-dos-c');
insert into public.configuracion_servicio (servicio_id, unidad_id) values (zz.k('sc'), zz.k('ua'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
 (zz.k('p-mod'), zz.k('ua'), zz.k('sa'), 'medico_base', 'Mod', zz.k('mod')),
 (zz.k('p-nadia'), zz.k('ua'), zz.k('sa'), 'medico_base', 'Nadia', zz.k('nadia')),
 (zz.k('p-dora'), zz.k('ua'), zz.k('sc'), 'jefe', 'Dora', zz.k('dora')),
 (zz.k('p-per'), zz.k('ua'), zz.k('sa'), 'medico_base', 'Pedro', null),
 (zz.k('p-prov'), zz.k('ua'), zz.k('sa'), 'proveedor', 'Prove', null),
 (zz.k('p-uro'), zz.k('ua'), zz.k('sa'), 'colegiada_medico', 'Uro', null),
 (zz.k('p-uro2'), zz.k('ua'), zz.k('sa'), 'colegiada_medico', 'UroDos', null),
 (zz.k('p-asis'), zz.k('ua'), zz.k('sa'), 'colegiada_asistente', 'Asis', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
 (zz.k('p-mod'), zz.k('ua'), zz.k('sa'), '814600003'), (zz.k('p-nadia'), zz.k('ua'), zz.k('sa'), '814600004'), (zz.k('p-per'), zz.k('ua'), zz.k('sa'), '814600005');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
 (zz.k('p-uro'), zz.k('ua'), zz.k('sa'), 'colegiada_medico', 'Urología'), (zz.k('p-uro2'), zz.k('ua'), zz.k('sa'), 'colegiada_medico', 'Urología'),
 (zz.k('p-asis'), zz.k('ua'), zz.k('sa'), 'colegiada_asistente', 'Urología');
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, para_piso) values
 (zz.k('e-piso'), zz.k('sa'), zz.k('ua'), 'personal', sha256('a'), true), (zz.k('e-kiosko'), zz.k('sa'), zz.k('ua'), 'kiosko', sha256('b'), false),
 (zz.k('e-per'), zz.k('sa'), zz.k('ua'), 'personal', sha256('e'), false),
 (zz.k('e-qx'), zz.k('sa'), zz.k('ua'), 'quirofano', sha256('c'), false), (zz.k('e-pan'), zz.k('sa'), zz.k('ua'), 'pantalla', sha256('d'), false);
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado, enlace_id) values
 (zz.k('per'), zz.k('sa'), zz.k('ua'), 'personal', zz.k('p-per'), true, false, 'pin', true, null),
 (zz.k('uro'), zz.k('sa'), zz.k('ua'), 'colegiada', zz.k('p-uro'), true, false, 'pin', true, null),
 (zz.k('uro2'), zz.k('sa'), zz.k('ua'), 'colegiada', zz.k('p-uro2'), true, false, 'pin', true, null),
 (zz.k('asis'), zz.k('sa'), zz.k('ua'), 'colegiada', zz.k('p-asis'), true, false, 'pin', true, null),
 (zz.k('piso'), zz.k('sa'), zz.k('ua'), 'personal', zz.k('p-per'), false, false, 'piso', false, zz.k('e-piso')),
 (zz.k('piso0'), zz.k('sa'), zz.k('ua'), 'personal', null, false, false, 'enlace', false, zz.k('e-per')),
 (zz.k('kiosko'), zz.k('sa'), zz.k('ua'), 'kiosko', null, false, false, 'enlace', false, zz.k('e-kiosko')),
 (zz.k('qx'), zz.k('sa'), zz.k('ua'), 'quirofano', null, false, false, 'enlace', false, zz.k('e-qx')),
 (zz.k('pantalla'), zz.k('sa'), zz.k('ua'), 'pantalla', null, false, false, 'enlace', false, zz.k('e-pan'));
do $$ begin perform zz.soy('ana'); perform app.fn_nombrar_moderador(zz.k('p-mod'), zz.k('sa')); end $$;
update public.servicios_hospital set servicio_argus_id = zz.k('sc') where unidad_id = zz.k('ua') and upper(abreviatura) = 'CG' and quitado_en is null;
do $$ begin
 perform zz.guardar('cod', zz.externa('a', 1, null, null)); perform zz.guardar('con', zz.externa('a', 2, '47.09', 'Con código'));
 perform zz.guardar('fic', zz.externa('a', 3, '47.09', 'Ficha')); perform zz.guardar('fic2', zz.externa('a', 4, '47.09', 'Ficha dos'));
 perform zz.guardar('q1', zz.externa('a', 5, '47.09', 'Cola uno')); perform zz.guardar('q2', zz.externa('a', 6, '47.09', 'Cola dos')); perform zz.guardar('q3', zz.externa('a', 7, '47.09', 'Cola tres'));
 perform zz.guardar('ajena', zz.externa('a', 8, null, null)); perform zz.guardar('cxb', zz.externa('b', 9, null, null));
end $$;
set session_replication_role = replica;
update public.pacientes set servicio_id = zz.k('sc') where id = (select paciente_id from public.cirugias where id = zz.t('ajena'));
update public.solicitudes_externa set servicio_id = zz.k('sc') where cirugia_id = zz.t('ajena');
update public.cirugias set servicio_id = zz.k('sc') where id = zz.t('ajena');
set session_replication_role = origin;
insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, subida_en, subida_por)
 select h.unidad_id, h.servicio_argus_id, 'cirugia', zz.t('ajena'), h.id, now(), zz.k('p-ana') from public.servicios_hospital h where h.unidad_id = zz.k('ua') and h.servicio_argus_id = zz.k('sc');
-- piso: e1 sin diagnóstico codificado, e2 con diagnóstico
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
 select zz.k('pa' || n), zz.k('ua'), zz.k('sa'), '99014700' || n || '1', '1M1970OR', 'Piso Ficticio ' || n from generate_series(1, 4) n;
insert into public.estancias (id, unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, edad_al_ingreso, diagnostico_cie10, diagnostico_texto)
 select zz.k('e' || n), zz.k('ua'), zz.k('sa'), zz.k('pa' || n), gen_random_uuid(), 'urgencias', 50, case when n > 1 then 'S72.0' end, case when n > 1 then 'De piso' end from generate_series(1, 4) n;
do $$ declare n text; begin
 perform zz.soy('ana');
 foreach n in array array['', '2'] loop
  perform zz.guardar('p' || n, (app.fn_ms_programar('cirugia', zz.t('fic' || n), zz.t('propia-a'), zz.dia('ua'), 'matutino', (case n when '' then 1 else 2 end)::smallint, false, 60) ->> 'programacion_id')::uuid);
 end loop; end $$;
insert into public.cirugias_otros_servicios (id, unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
 select zz.k('otro'), zz.k('ua'), zz.k('sa'), h.id, 'Paciente Ficticio' from public.servicios_hospital h where h.unidad_id = zz.k('ua') and h.nombre ilike 'urolog%' and h.quitado_en is null;
insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin, cirugia_otro_id, estado, espacio, origen)
 select zz.k('prog-otro'), o.unidad_id, o.servicio_id, o.servicio_hospital_id, zz.t('sala-a'), zz.dia('ua'), 'matutino',
  (zz.dia('ua') + time '08:00') at time zone z, (zz.dia('ua') + time '09:00') at time zone z, o.id, 'programada', 1, 'apartado'
  from public.cirugias_otros_servicios o, app.zona_horaria_unidad(zz.k('ua')) z where o.id = zz.k('otro');
insert into public.colegiada_pendientes (id, unidad_id, servicio_id, servicio_hospital_id, anotada_por, paciente_nombre, nss, agregado, edad, diagnostico_cie10, procedimiento_cie9, cirujano_nombre, duracion_min)
 select zz.k('pend'), zz.k('ua'), zz.k('sa'), h.id, zz.k('p-uro'), 'Pendiente Ficticio', '9801470011', '1F1980OR', 45, 'S72.0', '47.09', 'Dr. Prueba', 60 from public.servicios_hospital h where h.unidad_id = zz.k('ua') and h.nombre ilike 'urolog%' and h.quitado_en is null;
grant execute on all functions in schema zz to public;
commit;
