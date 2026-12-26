-- 1317 · Las lecturas de Piso toman el servicio de la sesión, con dos hospitales; y la regla para toda función nueva.
begin;
create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1317-' || n)::uuid $$;
grant execute on function pg_temp.k(text) to authenticated;

insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Servicio A', 's1317-a'), (pg_temp.k('sb'), pg_temp.k('ub'), 'Servicio B', 's1317-b');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.k('sa'), pg_temp.k('ua')), (pg_temp.k('sb'), pg_temp.k('ub'));
insert into auth.users (id, is_anonymous) values (pg_temp.k('ana'), true), (pg_temp.k('carla'), true), (pg_temp.k('kiosko'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, activo) values
  (pg_temp.k('p-ana'), pg_temp.k('ua'), pg_temp.k('sa'), 'residente', 'Ana Ficticia', true),
  (pg_temp.k('p-baja'), pg_temp.k('ua'), pg_temp.k('sa'), 'residente', 'Beto De Baja', true),
  (pg_temp.k('p-carla'), pg_temp.k('ub'), pg_temp.k('sb'), 'residente', 'Carla Vecina', true);
do $$
begin
  perform app.canjear_enlace(app.crear_enlace(pg_temp.k('sa'), 'personal'), pg_temp.k('ana'), 'prueba', null),
          app.canjear_enlace(app.crear_enlace(pg_temp.k('sb'), 'personal'), pg_temp.k('carla'), 'prueba', null),
          app.canjear_enlace(app.crear_enlace(pg_temp.k('sa'), 'kiosko'), pg_temp.k('kiosko'), 'prueba', null);
  update public.sesiones_dispositivo set personal_declarado_id =
    case id when pg_temp.k('ana') then pg_temp.k('p-ana') else pg_temp.k('p-carla') end
   where id in (pg_temp.k('ana'), pg_temp.k('carla'));
end $$;

set local session_replication_role = replica;
insert into public.estancias (id, unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, edad_al_ingreso,
                              requiere_material, requiere_material_por, requiere_material_en)
values (pg_temp.k('est'), pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('pac'), pg_temp.k('cl'), 'urgencias', 50, true, pg_temp.k('p-ana'), now());
insert into public.protocolo_excepciones (id, unidad_id, servicio_id, estancia_id, motivo, nota, puesta_por, faltaba, clave_idempotencia)
values (pg_temp.k('ex'), pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('est'), 'urgencia', 'Nota ficticia', pg_temp.k('p-ana'), '["vpo"]', pg_temp.k('c1'));
insert into public.labs_alterados_excepciones (id, unidad_id, servicio_id, estancia_id, motivo, nota, puesta_por, valores, clave_idempotencia)
values (pg_temp.k('lx'), pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('est'), 'urgencia', 'Nota ficticia', pg_temp.k('p-baja'),
        '[{"clave": "hb", "valor": 8, "texto": "Hb 8"}]', pg_temp.k('c2'));
-- Otra estancia, con la urgencia aceptada por quien ya está de baja.
insert into public.estancias (id, unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, edad_al_ingreso)
values (pg_temp.k('est2'), pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('pac2'), pg_temp.k('cl2'), 'urgencias', 50);
insert into public.valoracion_decisiones (unidad_id, servicio_id, estancia_id, tipo, madre_id, sobre, vuelta_id, decision, nota, decidida_en, decidida_por)
values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('est2'), (enum_range(null::public.tipo_valoracion))[1], pg_temp.k('madre'),
        'no_candidato', pg_temp.k('vuelta'), 'se_opera_con_riesgo', 'Nota ficticia', now(), pg_temp.k('p-baja'));
update public.personal set activo = false where id = pg_temp.k('p-baja');
set local session_replication_role = origin;
create temp table fila on commit drop as
  select e, e.id = pg_temp.k('est2') as urgencia from public.estancias e where e.id in (pg_temp.k('est'), pg_temp.k('est2'));
grant select on fila to authenticated;

set local role authenticated;
do $$
declare
  e public.estancias := (select f.e from fila f where not f.urgencia);
  u public.estancias := (select f.e from fila f where f.urgencia);
  r jsonb;
begin
  -- Quien es del servicio recibe lo de siempre, también el nombre de quien ya está de baja.
  perform set_config('request.jwt.claim.sub', pg_temp.k('ana')::text, true);
  r := app.protocolo_excepcion_vigente(e);
  assert r ->> 'nota' = 'Nota ficticia' and r ->> 'por' = 'Ana Ficticia' and (r ->> 'puede_deshacer')::boolean, r::text;
  r := app.labs_excepcion_vigente(e);
  assert r ->> 'por' = 'Beto De Baja' and not (r ->> 'puede_deshacer')::boolean and r -> 'claves' = '["hb"]', r::text;
  r := app.protocolo_excepcion_vigente(u);
  assert r ->> 'origen' = 'urgencia_aceptada' and r ->> 'por' = 'Beto De Baja', r::text;

  -- La del otro hospital, no.
  perform set_config('request.jwt.claim.sub', pg_temp.k('carla')::text, true);
  assert app.protocolo_excepcion_vigente(e) is null and app.labs_excepcion_vigente(e) is null
         and app.protocolo_excepcion_vigente(u) is null, 'servicio de la sesión';
  assert app.nombre_del_servicio(pg_temp.k('p-ana')) is null and app.nombre_del_servicio(pg_temp.k('p-carla')) = 'Carla Vecina';

  -- La tableta de turnos no pregunta nombres.
  perform set_config('request.jwt.claim.sub', pg_temp.k('kiosko')::text, true);
  assert app.ambito() = 'kiosko' and app.nombre_del_servicio(pg_temp.k('p-ana')) is null, 'kiosko';
end $$;
reset role;

-- Regla para toda función nueva: la que corre con permisos propios y la app puede llamar recibe el id, no la fila, y busca
-- con el servicio de la sesión. La lista solo baja.
do $$
declare v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ' order by 1) into v
    from pg_proc p
   where p.pronamespace in ('app'::regnamespace, 'public'::regnamespace) and p.prosecdef
     and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))
     and exists (select from unnest(p.proargtypes::oid[]) t join pg_type y on y.oid = t
                  where y.typtype = 'c' or (y.typelem <> 0 and (select z.typtype from pg_type z where z.oid = y.typelem) = 'c'))
     and p.oid::regprocedure::text not in (
       -- Solo calculan con la fila que reciben.
       'app.pendiente_nuevo(pendientes)', 'app.puede_anular_ingreso(estancias)',
       'app.puede_anular_pendiente(pendientes)', 'app.pendiente_anulable_hasta(pendientes)');
  assert v is null, 'Reciben una fila de tabla; que reciban el id: ' || v;
end $$;
rollback;
