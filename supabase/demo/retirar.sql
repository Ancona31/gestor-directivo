-- Retira la demo de staging: deja FUERA DE LA VISTA lo sembrado por supabase/demo/sembrar.sql,
-- sin borrar nada (la app no borra; la bitácora conserva todo). Lo corre scripts/demo.sh retirar
-- (en staging: accion=retirar en supabase/demo/EJECUTAR). Mismas guardas y misma forma de actuar
-- que la siembra (como el jefe, con las funciones de la app, una transacción).
--
-- Qué hace:
--   * Internados de la demo (NSS 99CC7NNNNN, de cualquier corrida): «Retirar por error» (el jefe):
--     egreso «registro inválido», no cuentan en censo, ocupación, indicadores ni reingresos. Su
--     salida de la unidad abierta, si la hay, se cierra sola con ese egreso; igual su espera de
--     cama abierta, en urgencias o en recuperación (0410).
--   * Médicos de base y residentes de la demo (matrículas 998000xx y 998100xx): baja lógica
--     (activo = false, como «Dar de baja» en Jefatura): salen del rol, de las guardias del día y de
--     las listas; se conservan las filas.
--   * Camas y guardias que CREÓ la demo (según la bitácora: alta con navegador «Siembra demo…»):
--     cama inactiva (si está libre) y guardia desactivada. Las que ya existían no se tocan.
-- Qué NO hace: no restaura la rotación de guardias anterior a la demo (al desactivar sus guardias la
-- rotación sigue desde mañana con las que queden), no quita las ausencias de la demo (quedan
-- anuladas: ver abajo) y deja como estaban los egresos ya ocurridos de la demo (aparecen solo en el
-- historial). Para quitarlo todo de verdad, la vía es restaurar un respaldo de staging previo a la
-- demo desde el panel de Supabase (decisión del dueño).

-- Parámetros de la corrida (variables de psql que pasa scripts/demo.sh; sin ellas, error de sintaxis
-- y no corre nada) y límites de tiempo para no quedarse esperando un candado en staging.
select set_config('gestor.demo', :'demo_entorno', true) as demo_entorno_fijado,
       set_config('gestor.demo_corrida', :'demo_corrida', true) as demo_corrida_fijada,
       set_config('statement_timeout', '180s', true) as demo_tiempo,
       set_config('lock_timeout', '15s', true) as demo_candado,
       set_config('client_min_messages', 'warning', true) as demo_mensajes \gset

do $$
begin
  if coalesce(current_setting('gestor.demo', true), '') not in ('local', 'staging') then
    raise exception 'Solo con scripts/demo.sh (falta gestor.demo)' using errcode = '42501';
  end if;
  if (select count(*) from public.unidades) <> 1 or (select count(*) from public.servicios) <> 1 then
    raise exception 'La demo exige exactamente una unidad y un servicio' using errcode = '42501';
  end if;
  if (select count(*) from public.personal p where p.tipo = 'jefe' and p.activo and p.auth_user_id is not null) <> 1 then
    raise exception 'La demo exige exactamente un jefe activo con cuenta' using errcode = '42501';
  end if;
end $$;

drop table if exists pg_temp.demo_ctx;
create temp table demo_ctx as
select s.id as servicio, j.id as jefe, j.auth_user_id as usuario,
       md5('demo:sesion:' || now()::text || random()::text)::uuid as sesion
  from public.servicios s
  join public.personal j on j.servicio_id = s.id and j.tipo = 'jefe' and j.activo and j.auth_user_id is not null;
insert into privado.segundo_factor_sesiones (sesion_auth, user_id) select sesion, usuario from demo_ctx;
select set_config('request.jwt.claim.sub', usuario::text, true) as demo_sub,
       set_config('request.jwt.claims', jsonb_build_object('sub', usuario, 'session_id', sesion)::text, true) as demo_claims,
       set_config('app.navegador', 'Retiro de la demo (supabase/demo/retirar.sql)', true) as demo_nav
  from demo_ctx \gset

do $$
declare
  v_id uuid;
  n_pac int := 0; n_per int := 0; n_cam int := 0; n_gua int := 0;
begin
  -- Prioritarios del jefe de la demo (0380): «Quitar prioridad» (el jefe), antes de retirar a sus
  -- pacientes. Los pendientes no se tocan aquí: se cancelan con el retiro del paciente.
  for v_id in
    select pr.id from public.pendiente_prioridades pr
      join public.estancias e on e.id = pr.estancia_id
      join public.pacientes p on p.id = e.paciente_id
     where pr.servicio_id = (select servicio from demo_ctx) and pr.retirada_en is null
       and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
  loop
    perform app.fn_prioridad_retirar(v_id);
  end loop;

  -- Pendientes de la demo en su segundo tiempo (0401): «Deshacer» (el jefe) regresa cada uno a
  -- «pedir», simétrico a 7d. Las hojas impresas quedan registradas (el papel ya salió).
  for v_id in
    select s.pendiente_id from public.pendiente_solicitudes s
      join public.pendientes x on x.id = s.pendiente_id and x.estado = 'abierto'
      join public.estancias e on e.id = s.estancia_id and e.egreso_en is null
      join public.pacientes p on p.id = e.paciente_id
     where s.servicio_id = (select servicio from demo_ctx) and s.deshecha_en is null
       and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
  loop
    perform app.fn_deshacer_pendiente(v_id);
  end loop;

  -- Pacientes internados de la demo.
  for v_id in
    select e.id from public.estancias e join public.pacientes p on p.id = e.paciente_id
     where e.servicio_id = (select servicio from demo_ctx) and e.egreso_en is null
       and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
  loop
    perform app.fn_retirar_por_error(v_id, 'Retiro de la demo de staging');
    n_pac := n_pac + 1;
  end loop;

  -- Ausencias de la demo: anuladas (como «Anular ausencia» en Jefatura).
  update public.ausentismos set anulado_en = now()
   where id in (md5('demo:fijo:ausencia:medico9')::uuid, md5('demo:fijo:ausencia:residente12')::uuid)
     and anulado_en is null;

  -- Personas de la demo: baja lógica (la base las saca del rol y les cierra accesos).
  update public.personal p set activo = false
   where p.servicio_id = (select servicio from demo_ctx) and p.activo
     and (exists (select from public.medicos_base b where b.personal_id = p.id and b.matricula ~ '^998000[0-9]{2}$')
          or exists (select from public.residentes r where r.personal_id = p.id and r.matricula ~ '^998100[0-9]{2}$'));
  get diagnostics n_per = row_count;

  -- Camas que dio de alta la demo, si quedaron libres.
  for v_id in
    select c.id from public.camas c
     where c.servicio_id = (select servicio from demo_ctx) and c.activa
       and exists (select from auditoria.cambios a
                    where a.tabla = 'public.camas' and a.registro_id = c.id and a.operacion = 'I'
                      and a.navegador like 'Siembra demo%')
       and not exists (select from public.estancias e where e.servicio_id = c.servicio_id and e.egreso_en is null
                          and not e.cama_ajena and upper(e.cama) = upper(c.identificador))
  loop
    perform app.fn_activar_cama(v_id, false);
    n_cam := n_cam + 1;
  end loop;

  -- Guardias que creó la demo.
  for v_id in
    select g.id from public.guardias g
     where g.servicio_id = (select servicio from demo_ctx) and g.activa
       and exists (select from auditoria.cambios a
                    where a.tabla = 'public.guardias' and a.registro_id = g.id and a.operacion = 'I'
                      and a.navegador like 'Siembra demo%')
  loop
    perform app.fn_guardia_activa(v_id, false);
    n_gua := n_gua + 1;
  end loop;

  -- Ninguna espera de cama de la demo queda abierta (urgencias ni recuperación, 0410).
  if exists (select from public.esperas_de_cama w
               join public.estancias e on e.id = w.estancia_id
               join public.pacientes p on p.id = e.paciente_id
              where w.servicio_id = (select servicio from demo_ctx) and w.hasta is null
                and p.nss ~ '^99[0-9]{2}7[0-9]{5}$') then
    raise exception 'Quedó abierta una espera de cama de la demo';
  end if;

  raise notice 'Demo retirada: % pacientes, % personas, % camas, % guardias', n_pac, n_per, n_cam, n_gua;
end $$;

delete from privado.segundo_factor_sesiones where sesion_auth = (select sesion from demo_ctx);
select set_config('request.jwt.claim.sub', '', true) as demo_sub,
       set_config('request.jwt.claims', '', true) as demo_claims,
       set_config('app.navegador', '', true) as demo_nav \gset
