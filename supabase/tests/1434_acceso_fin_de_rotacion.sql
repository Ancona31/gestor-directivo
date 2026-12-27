-- 1434 · Fin de la rotación: el acceso termina al acabar el último día o, si ese día está de guardia, a la hora de corte
-- del siguiente; sale solo de su guardia y de la lista; se reactiva a la misma persona y se deshace; con el reloj de cada
-- hospital, sin ver ni tocar al vecino.
begin;
\ir lib/computadora_del_piso.sql
\ir lib/acceso_dos_hospitales.sql
alter table public.unidades disable trigger zona_de_mexico;
alter table public.unidades disable trigger zona_fija;
-- Pone el reloj de un hospital a esa hora (now() no se mueve: se mueve su huso).
create function pg_temp.son_las(h text, hora integer) returns void language sql as $$
  update public.unidades u set zona_horaria = case when o < 0 then 'Etc/GMT+' || -o else 'Etc/GMT-' || o end
    from (select (hora - extract(hour from now() at time zone 'UTC')::integer + 36) % 24 - 12 as o) x
   where u.id = pg_temp.k('u' || h) $$;
create function pg_temp.hoy(h text) returns date language sql stable security definer set search_path = pg_catalog as
  $$ select app.hoy_del_servicio(pg_temp.k('s' || h)) $$;
-- El residente Uno de cada hospital, rotante hasta p_fin, en la guardia que cubre ese día o en otra.
create function pg_temp.rota(h text, p_fin date, p_de_guardia boolean) returns void language plpgsql security definer
  set search_path = pg_catalog as $$
declare v_quien uuid := pg_temp.k('res-' || h || '1');
begin
  update public.guardia_asignaciones set anulado_en = now() where residente_id = v_quien and anulado_en is null;
  update public.guardia_rotaciones set anulado_en = now() where servicio_id = pg_temp.k('s' || h) and anulado_en is null;
  insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
  values (pg_temp.k('u' || h), pg_temp.k('s' || h), p_fin - 60, p_fin, array[pg_temp.k('g-' || h || 'A'), pg_temp.k('g-' || h || 'B')]);
  insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  values (pg_temp.k('u' || h), pg_temp.k('s' || h), v_quien, pg_temp.k('g-' || h || case when p_de_guardia then 'A' else 'B' end), p_fin - 40);
  update public.residentes set rotante = true, inicio_rotacion = p_fin - 40, fin_rotacion = p_fin where personal_id = v_quien;
end $$;
-- ¿Entra? Lo que dicen su sesión, la lista para elegir nombre y su último día.
create function pg_temp.entra(h text) returns boolean language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_quien uuid := pg_temp.k('res-' || h || '1');
  v boolean := app.fin_de_acceso(v_quien) >= app.hoy_del_servicio(pg_temp.k('s' || h));
  v_sesion text := (select app.estado_de_sesion(s) from public.sesiones_dispositivo s where s.personal_declarado_id = v_quien);
begin
  assert v_sesion is null or (v_sesion <> 'cerrada') = v, 'la sesión y la fecha dicen lo mismo';
  return v;
end $$;
create function pg_temp.guardia(h text, dia date) returns text language sql stable security definer set search_path = pg_catalog as
  $$ select app.guardia_de(pg_temp.k('res-' || h || '1'), dia) $$;
create function pg_temp.pista(q text) returns text language sql as $$ select pg_temp.falla(q) ->> 'pista' $$;
create function pg_temp.en_lista() returns boolean language sql as
  $$ select exists (select from public.personal_lista l where l.id = pg_temp.k('res-a1')) $$;
grant execute on all functions in schema pg_temp to public;
select pg_temp.telefono_de_residente();

-- ── Hasta cuándo entra ─────────────────────────────────────────────────────────
do $$
declare h date;
begin
  -- Las 08:00 del día siguiente: con guardia su último día, entrega; sin ella, ya no entra.
  perform pg_temp.son_las('a', 8), pg_temp.son_las('b', 8);
  h := pg_temp.hoy('a');
  perform pg_temp.rota('a', h - 1, true), pg_temp.rota('b', pg_temp.hoy('b') - 1, false);
  assert pg_temp.entra('a') and not pg_temp.entra('b'), 'solo quien estuvo de guardia';
  assert (app.cierre_de_rotacion(pg_temp.k('res-a1'))).cierra_en = app.limite_entrega(pg_temp.k('sa'), h);
  assert (app.cierre_de_rotacion(pg_temp.k('res-b1'))).cierra_en = pg_temp.hoy('b')::timestamp at time zone app.zona_horaria_servicio(pg_temp.k('sb'));
  -- Entrega su guardia, sigue siendo residente para lo suyo y se ve en la lista; ya no está en ninguna guardia.
  perform pg_temp.soy('res');
  assert app.es_de_la_guardia(pg_temp.k('sa'), pg_temp.k('res-a1'), pg_temp.k('g-aA'), h - 1);
  assert (app.residente_activo(pg_temp.k('sa'), pg_temp.k('res-a1'))).id is not null;
  assert pg_temp.guardia('a', h - 1) = 'A' and pg_temp.guardia('a', h) is null;
  perform pg_temp.soy('ana');
  assert (app.residente_activo(pg_temp.k('sa'), pg_temp.k('res-a1'))).id is null, 'ya no se le asigna nada';
  -- Ausente ese día: no estuvo de guardia.
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('res-a1'), 'vacaciones', h - 3, h - 1);
  assert not pg_temp.entra('a');
  update public.ausentismos set anulado_en = now() where personal_id = pg_temp.k('res-a1');
  -- Suplir cuenta como estar de guardia, si ese día falta alguien y él está.
  perform pg_temp.rota('a', h - 1, false);
  insert into public.suplencias_guardia (unidad_id, servicio_id, dia, residente_id)
  values (pg_temp.k('ua'), pg_temp.k('sa'), h - 1, pg_temp.k('res-a1'));
  insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('res-a2'), pg_temp.k('g-aA'), h - 9);
  assert not pg_temp.entra('a'), 'no falta nadie';
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('res-a2'), 'vacaciones', h - 3, h - 1);
  assert pg_temp.entra('a');
  update public.ausentismos set cubre_dias = array[h - 1] where personal_id = pg_temp.k('res-a2');
  assert not pg_temp.entra('a'), 'ese día sí vino';
  update public.ausentismos set cubre_dias = '{}' where personal_id = pg_temp.k('res-a2');
  update public.personal set activo = false where id = pg_temp.k('res-a2');
  assert pg_temp.entra('a'), 'la baja llegó con la guardia ya empezada: la termina y la entrega';
  insert into public.suplencias_guardia (unidad_id, servicio_id, dia, residente_id)
  values (pg_temp.k('ua'), pg_temp.k('sa'), h + 1, pg_temp.k('res-a1'));
  update public.ausentismos set hasta = h + 1 where personal_id = pg_temp.k('res-a2');
  assert not (app.cierre_de_periodo(pg_temp.k('res-a1'), h + 1)).de_guardia, 'la baja llegó antes de esa guardia';
  update public.personal set activo = true where id = pg_temp.k('res-a2');
  assert (app.cierre_de_periodo(pg_temp.k('res-a1'), h + 1)).de_guardia;
  update public.residentes set rotante = true, fin_rotacion = h - 2 where personal_id = pg_temp.k('res-a2');
  assert not pg_temp.entra('a'), 'ya había terminado su rotación';
  update public.residentes set rotante = false, fin_rotacion = null where personal_id = pg_temp.k('res-a2');
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('res-a1'), 'vacaciones', h - 1, h - 1);
  assert not pg_temp.entra('a'), 'él tampoco estaba';
  update public.ausentismos set anulado_en = now() where personal_id = pg_temp.k('res-a1') and anulado_en is null;
  assert pg_temp.entra('a');
  delete from public.suplencias_guardia where servicio_id = pg_temp.k('sa');
  delete from public.ausentismos where personal_id in (pg_temp.k('res-a1'), pg_temp.k('res-a2'));
  update public.guardia_asignaciones set anulado_en = now() where residente_id = pg_temp.k('res-a2') and anulado_en is null;
  perform pg_temp.rota('a', h - 1, true);
  -- La hora de corte es la del servicio.
  update public.configuracion_servicio set banderas = jsonb_set(banderas, '{censo}', '{"entrega_hora_corte": "07:30"}')
   where servicio_id = pg_temp.k('sa');
  assert not pg_temp.entra('a');
  update public.configuracion_servicio set banderas = banderas - 'censo' where servicio_id = pg_temp.k('sa');
  assert pg_temp.entra('a');

  -- De madrugada, de guardia: entra. A las 10:00, ya no, ni dos días después.
  perform pg_temp.son_las('a', 3);
  h := pg_temp.hoy('a');
  perform pg_temp.rota('a', h - 1, true);
  assert pg_temp.entra('a');
  perform pg_temp.son_las('a', 10);
  h := pg_temp.hoy('a');
  perform pg_temp.rota('a', h - 1, true);
  assert not pg_temp.entra('a');
  perform pg_temp.son_las('a', 8);
  h := pg_temp.hoy('a');
  perform pg_temp.rota('a', h - 2, true);
  assert not pg_temp.entra('a');
  -- Su último día entra todo el día, con guardia o sin ella.
  perform pg_temp.son_las('a', 23);
  perform pg_temp.rota('a', pg_temp.hoy('a'), false);
  assert pg_temp.entra('a');
end $$;

-- ── La lista de nombres y el aviso ─────────────────────────────────────────────
do $$
declare
  h date;
  v jsonb;
begin
  perform pg_temp.son_las('a', 8);
  h := pg_temp.hoy('a');
  perform pg_temp.rota('a', h - 1, true);
  perform app.mantener_accesos_servicio(pg_temp.k('sa'));
  assert not exists (select from public.notificaciones where servicio_id = pg_temp.k('sa') and tipo = 'rotante_por_vencer'), 'ya terminó: no se avisa';
  assert exists (select from public.sesiones_dispositivo where id = pg_temp.k('c-res') and revocada_en is null);
  set local role authenticated;
  perform pg_temp.soy('ana');
  assert pg_temp.en_lista(), 'mientras entrega';
  assert (select l.guardia from public.personal_lista l where l.id = pg_temp.k('res-a1')) is null;
  select to_jsonb(x) into v from app.rotaciones_del_servicio() x;
  assert v @> jsonb_build_object('residente_id', pg_temp.k('res-a1'), 'de_guardia', true, 'anteriores', '[]'::jsonb), v::text;
  perform pg_temp.soy('caro');
  assert pg_temp.falla('select * from app.rotaciones_del_servicio()') ->> 'codigo' = '42501';
  reset role;
  perform pg_temp.rota('a', h - 1, false);
  set local role authenticated;
  perform pg_temp.soy('ana');
  assert not pg_temp.en_lista(), 'terminó: sale de la lista';
  reset role;
  perform pg_temp.rota('a', h + 3, false);
  perform app.mantener_accesos_servicio(pg_temp.k('sa'));
  assert (select count(*) from public.notificaciones where servicio_id = pg_temp.k('sa') and tipo = 'rotante_por_vencer'
           and titulo like '%' || to_char(h + 3, 'DD/MM/YYYY')) = 1;
end $$;

-- ── Antes de su primer día ─────────────────────────────────────────────────────
do $$
declare
  h date;
  v_sesion constant uuid := pg_temp.k('c-res');
begin
  perform pg_temp.son_las('a', 23), pg_temp.son_las('b', 1);
  h := pg_temp.hoy('a');
  perform pg_temp.rota('a', h + 41, false), pg_temp.rota('b', pg_temp.hoy('b') + 40, false);
  -- Al «a» le falta un día; el «b» empieza hoy.
  assert app.sin_empezar(pg_temp.k('res-a1')) and not app.sin_empezar(pg_temp.k('res-b1')) and not app.sin_empezar(pg_temp.k('res-a2'));
  assert (select app.estado_de_sesion(s) from public.sesiones_dispositivo s where s.id = v_sesion) = 'cerrada';
  -- La sesión de un código no abre nada: solo crea su PIN y dice cuándo entra.
  set local session_replication_role = replica;
  update public.sesiones_dispositivo set origen = 'codigo' where id = v_sesion;
  set local session_replication_role = origin;
  delete from privado.pines where personal_id = pg_temp.k('res-a1');
  set local role authenticated;
  perform pg_temp.soy('res');
  assert (select estado from app.fn_estado_sesion()) = 'por_empezar' and app.mi_primer_dia() = h + 1;
  assert (app.sesion()).id is null and app.servicio_id() is null and not exists (select from app.contexto_acceso());
  assert not exists (select from public.pacientes) and not exists (select from public.personal_lista);
  perform app.fn_definir_pin(repeat('a', 64));
  assert (app.sesion()).id is null, 'con su PIN tampoco entra todavía';
  reset role;
  assert exists (select from privado.pines where personal_id = pg_temp.k('res-a1'));
  set local role authenticated;
  perform pg_temp.soy('ana');
  assert not pg_temp.en_lista(), 'no sale en la lista';
  reset role;
  assert (app.residente_activo(pg_temp.k('sa'), pg_temp.k('res-a1'))).id is null, 'ni se le asigna nada';
  -- Llega su primer día.
  update public.residentes set inicio_rotacion = h where personal_id = pg_temp.k('res-a1');
  assert (select app.estado_de_sesion(s) from public.sesiones_dispositivo s where s.id = v_sesion) = 'vigente';
  assert app.mi_primer_dia() is null;
  assert (app.residente_activo(pg_temp.k('sa'), pg_temp.k('res-a1'))).id is not null;
  set local role authenticated;
  perform pg_temp.soy('ana');
  assert pg_temp.en_lista();
  reset role;
end $$;

-- ── Fuera de su rotación no abre nada, entre como entre ────────────────────────
-- Todas las formas de sesión con su nombre: las abiertas dejan de servir en ese momento, y solo las suyas.
create temp table formas (n text primary key, id uuid, fijo boolean, compartida boolean, origen text, recordado boolean);
insert into formas select n, pg_temp.k('forma-' || n), fijo, compartida, origen, recordado
  from (values ('pin', true, false, 'pin', false), ('recordada', true, false, 'pin', true), ('huella', true, false, 'passkey', true),
               ('codigo', true, false, 'codigo', false), ('enlace', true, false, 'enlace', false),
               ('piso', false, true, 'piso', false)) x(n, fijo, compartida, origen, recordado);
insert into auth.users (id, is_anonymous) select id, true from formas union all select pg_temp.k('forma-vecina'), true;
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, para_piso, personal_id)
select pg_temp.k(n || h), pg_temp.k('s' || h), pg_temp.k('u' || h), 'personal'::public.ambito_acceso, sha256(convert_to('1434-' || n || h, 'UTF8')),
       n = 'piso-', case when n = 'enlace-' then pg_temp.k('res-' || h || '1') end
  from (values ('a'), ('b')) x(h), (values ('enlace-'), ('piso-')) y(n);
insert into public.sesiones_dispositivo
  (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado, enlace_id)
select id, pg_temp.k('sa'), pg_temp.k('ua'), 'personal'::public.ambito_acceso, pg_temp.k('res-a1'), fijo, compartida, origen, recordado,
       case when origen in ('enlace', 'piso') then pg_temp.k(origen || '-a') end from formas
union all select pg_temp.k('forma-vecina'), pg_temp.k('sb'), pg_temp.k('ub'), 'personal'::public.ambito_acceso, pg_temp.k('res-b1'),
       true, false, 'enlace', false, pg_temp.k('enlace-b');
insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en)
select id, now(), now() from formas union all select pg_temp.k('forma-vecina'), now(), now();
-- Cuántas formas leen algo del servicio; y si cada una coincide con lo que se espera.
create function pg_temp.abren() returns text language plpgsql as $$
declare f record; v text[] := '{}'; v_id uuid;
begin
  for f in select n from pg_temp.formas order by n loop
    v_id := pg_temp.k('forma-' || f.n);
    perform set_config('request.jwt.claim.sub', v_id::text, true);
    if app.servicio_id() is not null or (app.sesion()).id is not null or exists (select from public.personal)
       or exists (select from public.personal_lista) or exists (select from public.guardias) then
      v := v || f.n;
    end if;
  end loop;
  return array_to_string(v, ' ');
end $$;
grant select on formas to authenticated;
grant execute on function pg_temp.abren() to public;
do $$
declare
  h date;
  todas constant text := 'codigo enlace huella pin piso recordada';
  f record;
begin
  perform pg_temp.son_las('a', 8), pg_temp.son_las('b', 8);
  h := pg_temp.hoy('a');
  perform pg_temp.rota('b', pg_temp.hoy('b') + 9, false);
  -- A media rotación, y mientras entrega su última guardia, abren todas.
  perform pg_temp.rota('a', h + 5, false);
  set local role authenticated;
  assert pg_temp.abren() = todas, pg_temp.abren();
  reset role;
  perform pg_temp.rota('a', h - 1, true);
  set local role authenticated;
  assert pg_temp.abren() = todas, pg_temp.abren();
  reset role;
  -- Llega la hora de corte: ninguna. La vecina sigue.
  perform pg_temp.son_las('a', 10);
  h := pg_temp.hoy('a');
  perform pg_temp.rota('a', h - 1, true);
  set local role authenticated;
  assert pg_temp.abren() = '', pg_temp.abren();
  for f in select n from pg_temp.formas where n <> 'piso' loop
    perform pg_temp.soy('x');
    perform set_config('request.jwt.claim.sub', pg_temp.k('forma-' || f.n)::text, true);
    assert pg_temp.falla(format('select pg_temp.entrar_al_piso(%L)', pg_temp.k('res-a2'))) ->> 'codigo' = '42501', f.n;
    assert pg_temp.falla('select app.fn_quitar_mi_foto()') ->> 'codigo' = '42501', f.n;
  end loop;
  perform set_config('request.jwt.claim.sub', pg_temp.k('forma-vecina')::text, true);
  assert app.servicio_id() = pg_temp.k('sb') and exists (select from public.personal_lista);
  -- En la computadora del piso no entra quien terminó, ni el de una persona de otro hospital.
  reset role;
  update public.sesiones_dispositivo set personal_declarado_id = null where id = pg_temp.k('forma-piso');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', pg_temp.k('forma-piso')::text, true);
  assert pg_temp.falla(format('select pg_temp.entrar_al_piso(%L)', pg_temp.k('res-a1'))) ->> 'codigo' = '42501';
  assert pg_temp.falla(format('select pg_temp.entrar_al_piso(%L)', pg_temp.k('res-b1'))) ->> 'codigo' = '42501';
  -- Antes de su primer día, igual: ni sin dueño ni con su nombre.
  reset role;
  perform pg_temp.rota('a', h + 41, false);
  set local role authenticated;
  assert pg_temp.falla(format('select pg_temp.entrar_al_piso(%L)', pg_temp.k('res-a1'))) ->> 'codigo' = '42501';
  reset role;
  update public.sesiones_dispositivo set personal_declarado_id = pg_temp.k('res-a1') where id = pg_temp.k('forma-piso');
  set local role authenticated;
  assert pg_temp.abren() = '', pg_temp.abren();
  reset role;
end $$;

-- ── Lo que cuesta en cada lectura ──────────────────────────────────────────────
-- A media rotación, o sin fechas, solo se lee su renglón: ni guardias ni periodos anteriores.
do $$
declare
  h date;
  v int;
begin
  perform pg_temp.son_las('a', 8);
  h := pg_temp.hoy('a');
  set local track_functions = 'all';
  perform pg_temp.rota('a', h + 5, false);
  for i in 1..3 loop
    -- Con sus dos fechas; solo con la última; sin ninguna.
    update public.residentes set inicio_rotacion = case when i = 1 then inicio_rotacion end, fin_rotacion = case when i < 3 then fin_rotacion end,
           rotante = i < 3 where personal_id = pg_temp.k('res-a1');
    v := (select coalesce(sum(calls), 0) from pg_stat_xact_user_functions
           where schemaname = 'app' and funcname in ('dentro_de_su_rotacion', 'sin_empezar', 'fin_de_acceso', 'cierre_de_periodo'));
    set local role authenticated;
    perform set_config('request.jwt.claim.sub', pg_temp.k('forma-pin')::text, true);
    assert app.servicio_id() = pg_temp.k('sa');
    reset role;
    assert v = (select coalesce(sum(calls), 0) from pg_stat_xact_user_functions
                 where schemaname = 'app' and funcname in ('dentro_de_su_rotacion', 'sin_empezar', 'fin_de_acceso', 'cierre_de_periodo')), i::text;
  end loop;
  assert app.dentro_de_su_rotacion(pg_temp.k('res-a1'));
  assert (select calls from pg_stat_xact_user_functions where schemaname = 'app' and funcname = 'dentro_de_su_rotacion') > 0, 'sí se cuentan';
  set local track_functions = 'none';
end $$;

-- ── Reactivado mientras entrega su última guardia ──────────────────────────────
do $$
declare
  h date;
  v_visto jsonb;
  a1 constant uuid := pg_temp.k('res-a1');
begin
  perform pg_temp.son_las('a', 8);
  h := pg_temp.hoy('a');
  perform pg_temp.rota('a', h - 1, true);
  v_visto := jsonb_build_object('rotacion', jsonb_build_object('rotante', true, 'inicio', h - 41, 'fin', h - 1), 'guardia', null);
  set local role authenticated;
  perform pg_temp.soy('ana');
  perform app.fn_reactivar_rotacion(a1, h + 10, h + 40, null, v_visto);
  -- La termina de entregar con su nombre; a él ya no se le asigna nada.
  assert pg_temp.en_lista();
  reset role;
  assert (app.residente_activo(pg_temp.k('sa'), a1)).id is null;
  set local role authenticated;
  assert pg_temp.abren() = 'codigo enlace huella pin piso recordada', pg_temp.abren();
  perform set_config('request.jwt.claim.sub', pg_temp.k('forma-pin')::text, true);
  reset role;
  assert (app.residente_activo(pg_temp.k('sa'), a1)).id = a1
     and app.es_de_la_guardia(pg_temp.k('sa'), a1, pg_temp.k('g-aA'), h - 1);
  -- Pasada la hora de corte, hasta su primer día.
  update public.rotaciones_residente set anulado_en = now() where residente_id = a1 and anulado_en is null;
  perform pg_temp.son_las('a', 10);
  h := pg_temp.hoy('a');
  perform pg_temp.rota('a', h - 1, true);
  v_visto := jsonb_build_object('rotacion', jsonb_build_object('rotante', true, 'inicio', h - 41, 'fin', h - 1), 'guardia', null);
  set local role authenticated;
  perform pg_temp.soy('ana');
  perform app.fn_reactivar_rotacion(a1, h + 10, h + 40, null, v_visto);
  assert not pg_temp.en_lista() and pg_temp.abren() = '', pg_temp.abren();
  -- La guardia que se le dé empieza en su primer día.
  perform pg_temp.soy('ana');
  perform app.fn_asignar_guardia(a1, pg_temp.k('g-aB'), null, '{"guardia": null}');
  assert pg_temp.guardia('a', h) is null and pg_temp.guardia('a', h + 9) is null and pg_temp.guardia('a', h + 10) = 'B';
  perform app.fn_asignar_guardia(a1, pg_temp.k('g-aC'), null, jsonb_build_object('guardia', pg_temp.k('g-aB')));
  assert pg_temp.guardia('a', h) is null and pg_temp.guardia('a', h + 10) = 'C';
  reset role;
  update public.rotaciones_residente set anulado_en = now() where residente_id = a1 and anulado_en is null;
end $$;

delete from privado.actividad_sesiones where sesion_id in (select id from formas);
delete from public.sesiones_dispositivo where id in (select id from formas);

-- ── Reactivar a la misma persona ───────────────────────────────────────────────
do $$
declare
  h date;
  r jsonb;
  f jsonb;
  v_clave uuid := gen_random_uuid();
  v_visto jsonb;
  v_puso jsonb;
  q text := 'select app.fn_reactivar_rotacion(%L, %L, %L, %L, %L)';
begin
  perform pg_temp.son_las('a', 12);
  h := pg_temp.hoy('a');
  perform pg_temp.rota('a', h - 5, true);
  perform pg_temp.proteger(true);
  v_visto := jsonb_build_object('rotacion', jsonb_build_object('rotante', true, 'inicio', h - 45, 'fin', h - 5), 'guardia', null);
  set local role authenticated;
  perform pg_temp.soy('ana');
  -- Un periodo que no es: al revés, ya pasado, encima del anterior o a medias. Y una guardia ajena.
  assert pg_temp.pista(format(q, pg_temp.k('res-a1'), h + 5, h + 4, null, v_visto)) = 'periodo';
  assert pg_temp.pista(format(q, pg_temp.k('res-a1'), h - 4, h - 1, null, v_visto)) = 'periodo';
  assert pg_temp.pista(format(q, pg_temp.k('res-a1'), h - 5, h + 9, null, v_visto)) = 'periodo';
  assert pg_temp.pista(format(q, pg_temp.k('res-a1'), null, h + 9, null, v_visto)) = 'periodo';
  assert pg_temp.pista(format(q, pg_temp.k('res-a1'), h, h + 9, pg_temp.k('g-bA'), v_visto)) = 'guardia';
  assert pg_temp.pista(format(q, pg_temp.k('res-a2'), h, h + 9, null,
    '{"rotacion": {"rotante": false, "inicio": null, "fin": null}, "guardia": null}')) = 'sigue_rotando';
  assert pg_temp.pista(format(q, pg_temp.k('res-a1'), h, h + 9, null, '{}')) = 'falta_visto';

  r := app.fn_reactivar_rotacion(pg_temp.k('res-a1'), h + 10, h + 40, pg_temp.k('g-aC'), v_visto, v_clave);
  assert r ->> 'igual' = 'false' and r ->> 'anterior' is not null, r::text;
  assert pg_temp.guardia('a', h - 5) = 'A', 'lo pasado se conserva';
  assert pg_temp.guardia('a', h) is null and pg_temp.guardia('a', h + 9) is null and pg_temp.guardia('a', h + 10) = 'C';
  assert pg_temp.fila('public.residentes', format('personal_id = %L', pg_temp.k('res-a1'))) -> 0
         @> jsonb_build_object('rotante', true, 'inicio_rotacion', h + 10, 'fin_rotacion', h + 40, 'grado', 'R1');
  assert (select x.anteriores from app.rotaciones_del_servicio() x where x.residente_id = pg_temp.k('res-a1'))
         = jsonb_build_array(jsonb_build_object('inicio', h - 45, 'fin', h - 5));
  -- La misma clave contesta lo mismo; otro que pide lo mismo, «igual»; otro que pide otra cosa, se le enseña.
  assert app.fn_reactivar_rotacion(pg_temp.k('res-a1'), h + 10, h + 40, pg_temp.k('g-aC'), v_visto, v_clave) = r;
  perform pg_temp.soy('beto');
  assert app.fn_reactivar_rotacion(pg_temp.k('res-a1'), h + 10, h + 40, pg_temp.k('g-aC'), v_visto) ->> 'igual' = 'true';
  f := pg_temp.falla(format(q, pg_temp.k('res-a1'), h + 10, h + 40, pg_temp.k('g-aB'), v_visto));
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,dato}' = 'guardia'
     and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia', f::text;
  assert jsonb_array_length(pg_temp.fila('public.rotaciones_residente', 'anulado_en is null')) = 1;

  -- «Deshacer»: como estaba. Si otra persona ya le cambió la guardia, no.
  v_puso := jsonb_build_object('rotacion', jsonb_build_object('rotante', true, 'inicio', h + 10, 'fin', h + 40), 'guardia', pg_temp.k('g-aC'));
  perform app.fn_asignar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aB'), h + 10);
  perform pg_temp.soy('ana');
  f := pg_temp.falla(format('select app.fn_deshacer_reactivacion(%L, %L)', r ->> 'anterior', v_puso));
  assert f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,dato}' = 'guardia', f::text;
  perform app.fn_asignar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aC'), h + 10);
  v_clave := gen_random_uuid();
  assert app.fn_deshacer_reactivacion((r ->> 'anterior')::uuid, v_puso, v_clave) = '{"igual": false}';
  assert app.fn_deshacer_reactivacion((r ->> 'anterior')::uuid, v_puso, v_clave) = '{"igual": false}', 'la misma clave';
  assert app.fn_deshacer_reactivacion((r ->> 'anterior')::uuid, v_puso) = '{"igual": true}';
  assert pg_temp.fila('public.residentes', format('personal_id = %L', pg_temp.k('res-a1'))) -> 0
         @> jsonb_build_object('inicio_rotacion', h - 45, 'fin_rotacion', h - 5);
  assert pg_temp.guardia('a', h - 5) = 'A' and pg_temp.guardia('a', h + 10) is null;
  assert (select x.anteriores from app.rotaciones_del_servicio() x where x.residente_id = pg_temp.k('res-a1')) = '[]';
  -- Y otra vez, sin guardia: queda para después. Dado de baja, primero se le reactiva.
  r := app.fn_reactivar_rotacion(pg_temp.k('res-a1'), h, h, null, v_visto);
  assert r ->> 'igual' = 'false' and pg_temp.entra('a') and pg_temp.guardia('a', h + 1) is null;
  perform app.fn_baja_persona(pg_temp.k('res-a2'));
  assert pg_temp.falla(format(q, pg_temp.k('res-a2'), h, h + 9, null, v_visto)) ->> 'codigo' = 'P0002';

  -- La vecina y quien no tiene jefatura.
  perform pg_temp.soy('vera');
  assert pg_temp.falla(format(q, pg_temp.k('res-a1'), h, h + 9, null, v_visto)) ->> 'codigo' = 'P0002';
  assert pg_temp.falla(format('select app.fn_deshacer_reactivacion(%L)', r ->> 'anterior')) ->> 'codigo' = 'P0002';
  assert not exists (select from app.rotaciones_del_servicio() x where x.residente_id = pg_temp.k('res-a1'));
  assert not app.sigue_en_rotacion(pg_temp.k('res-a1'));
  perform pg_temp.soy('caro');
  assert pg_temp.falla(format(q, pg_temp.k('res-a1'), h, h + 9, null, v_visto)) ->> 'codigo' = '42501';
  assert pg_temp.falla('select * from public.rotaciones_residente') ->> 'codigo' = '42501';
end $$;
rollback;
