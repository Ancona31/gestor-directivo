-- 1445 · Mensaje claro al cancelar una de otro servicio, con dos hospitales (lib/quirofano_dos_personas.sql). La de un
-- internado con su protocolo completo se sigue rechazando a quien es de otro servicio, y ahora dice quién puede; su jefe y
-- su suplente la quitan; las que hoy se pueden quitar se siguen pudiendo; quien modera sin ser jefe, igual; la vecina no la ve.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql

-- Cirugía General ya usa Argus: su jefe, Dani, y su suplente, Eli.
insert into public.servicios (id, unidad_id, nombre, clave) values (pg_temp.k('sc'), pg_temp.k('ua'), 'Cirugía', 'qx-dos-c');
insert into public.configuracion_servicio (servicio_id, unidad_id) values (pg_temp.k('sc'), pg_temp.k('ua'));
update public.servicios_hospital set servicio_argus_id = pg_temp.k('sc')
 where unidad_id = pg_temp.k('ua') and upper(abreviatura) = 'CG' and quitado_en is null;
insert into auth.users (id, is_anonymous) select pg_temp.k(x), false from unnest(array['dani', 'eli']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.k('p-dani'), pg_temp.k('ua'), pg_temp.k('sc'), 'jefe', 'Dani', pg_temp.k('dani')),
  (pg_temp.k('p-eli'), pg_temp.k('ua'), pg_temp.k('sc'), 'medico_base', 'Eli', pg_temp.k('eli'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-eli'), pg_temp.k('ua'), pg_temp.k('sc'), '814710003');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.k('ua'), pg_temp.k('sc'), pg_temp.k('p-eli'), current_date - 2, current_date + 30);
insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ua'), pg_temp.k('sa'), (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('ua') and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from (select app.lunes_de(pg_temp.dia('ua'))) y (l);

-- Dos internados de Cirugía General: el 1, con su protocolo completo; el 2, no. Y una de consulta externa (3).
do $$
declare
  e uuid;
  p record;
begin
  perform pg_temp.soy('dani');
  for i in 1..2 loop
    e := (app.fn_ingresar_paciente(gen_random_uuid(), 'Internado Ficticio ' || i, 'urgencias', p_nss => '980147100' || i,
           p_agregado => '1M1990OR', p_diagnostico_cie10 => 'S52.5', p_diagnostico_texto => 'Fractura de prueba',
           p_lado => 'izquierdo', p_sin_alergias_conocidas => true, p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
    if i = 1 then
      perform app.fn_capturar_laboratorios(p_estancia => e, p_hb => 13.1, p_tp_seg => 12, p_plaquetas => 240000, p_tomado_en => now());
      perform app.fn_capturar_valoracion(p_estancia => e, p_tipo => 'vpa', p_resultado => 'apto');
      for p in select id from public.pendientes where estancia_id = e and estado = 'abierto' and tipo in ('ecg', 'rx_lesion', 'rx_torax') loop
        perform app.fn_decidir_pendiente(p.id, 'hecho');
      end loop;
      assert exists (select from public.pendientes where estancia_id = e and tipo = 'programar_cirugia' and estado = 'abierto'), 'listo para programar';
    end if;
    insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto)
      select pg_temp.k('cx' || i), x.unidad_id, x.servicio_id, x.paciente_id, x.id, 'piso', '47.09', 'De prueba' from public.estancias x where x.id = e;
  end loop;
  insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
    values (pg_temp.k('pa3'), pg_temp.k('ua'), pg_temp.k('sc'), '9801471003', '1M1990OR', 'Externo Ficticio');
  insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto)
    values (pg_temp.k('cx3'), pg_temp.k('ua'), pg_temp.k('sc'), pg_temp.k('pa3'), 'externa', '47.09', 'De prueba');
end $$;
insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin, cirugia_id, estado, espacio, origen)
  select pg_temp.k('pr' || i), h.unidad_id, h.servicio_argus_id, h.id, pg_temp.t('sala-a'), pg_temp.dia('ua'), 'matutino',
         (pg_temp.dia('ua') + time '08:00' + (i - 1) * interval '1 hour') at time zone z, (pg_temp.dia('ua') + time '08:00' + i * interval '1 hour') at time zone z,
         pg_temp.k('cx' || i), 'propuesta', i, 'apartado'
    from public.servicios_hospital h, app.zona_horaria_unidad(pg_temp.k('ua')) z, generate_series(1, 3) i
   where h.unidad_id = pg_temp.k('ua') and h.servicio_argus_id = pg_temp.k('sc');
update public.cirugias set estado = 'programada', programacion_actual_id = pg_temp.k('pr' || right(x.n, 1))
  from unnest(array['cx1', 'cx2', 'cx3']) x (n) where id = pg_temp.k(x.n);
create function pg_temp.sigue(i integer) returns boolean language sql security definer as $$
  select p.liberada_en is null and c.estado = 'programada' from public.programaciones_quirofano p join public.cirugias c on c.id = p.cirugia_id
   where p.id = pg_temp.k('pr' || i) $$;
-- Corre como esa persona, dice cómo le fue y lo deshace.
create function pg_temp.intenta(quien text, q text, i integer) returns text language plpgsql as $$
declare s text; m text; h text;
begin
  perform pg_temp.soy(quien);
  begin
    execute format(q, pg_temp.k('pr' || i));
    assert not pg_temp.sigue(i), 'quedó quitada';
    raise exception 'se pudo' using errcode = 'ZZ001';
  exception when others then
    get stacked diagnostics s = returned_sqlstate, m = message_text, h = pg_exception_hint;
    if s = 'P0004' then raise; end if;
  end;
  assert pg_temp.sigue(i), 'nada a medias';
  return case s when 'ZZ001' then m else concat_ws('|', s, h, m) end;
end $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  q text;
  claro constant text := '42501|otro_servicio|Esta cirugía es de Cirugía general: solo su jefe o su suplente puede quitarla';
begin
  foreach q in array array['select app.fn_cancelar_colegiada(%L, ''Motivo de prueba'')', 'select app.fn_mesa_liberar(%L)'] loop
    assert pg_temp.intenta('ana', q, 1) = claro, pg_temp.intenta('ana', q, 1);
    assert pg_temp.intenta('beto', q, 1) = claro, pg_temp.intenta('beto', q, 1);
    -- Quien sí puede; y las que hoy se pueden quitar.
    assert pg_temp.intenta('dani', q, 1) = 'se pudo' and pg_temp.intenta('eli', q, 1) = 'se pudo', pg_temp.intenta('eli', q, 1);
    assert pg_temp.intenta('ana', q, 2) = 'se pudo' and pg_temp.intenta('ana', q, 3) = 'se pudo', pg_temp.intenta('ana', q, 2);
    -- La vecina: no existe, sin decir de quién es.
    assert pg_temp.intenta('carla', q, 1) like 'P0002|%' and pg_temp.intenta('carla', q, 1) not like '%Cirugía general%', pg_temp.intenta('carla', q, 1);
  end loop;
end $$;
reset role;

-- Dora modera con su cuenta, sin ser jefa de nadie: hoy puede, y sigue pudiendo.
\ir lib/quirofano_dora.sql
set local role authenticated;
select pg_temp.intenta('dora', 'select app.fn_mesa_liberar(%L)', 1) = 'se pudo' as dora \gset
\if :dora
\else
  select 1 / 0 as "Dora ya no puede";
\endif
reset role;

rollback;
