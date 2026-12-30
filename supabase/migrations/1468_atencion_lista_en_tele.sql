-- 1468 · La lista de turnos en la tele, y «Ya entró» y «Terminó» (docs/especificacion/atencion-a-pacientes.md §5 y §6).
--
--  · turnos.entro_en: cuándo pasó con el jefe. A quien se llamó y se cerró sin haber entrado se le ve «No llegó», y lo que escribió sigue
--    por atender.
--  · configuracion_servicio.lista_en_tele: si la lista sale en la tele. De fábrica, sí. Sustituye al anuncio que se escribía solo (1447), que la app ya no usa.
--
-- Firmas:
--   app.fn_paso_del_turno(p_turno, p_paso, p_clave) → jsonb [jefatura]. `p_paso`: «entro» o «termino», de quien está llamado. {choque: true},
--     ese ya no es el paso que le toca.
--   app.fn_lista_en_tele(p_sale, p_visto jsonb, p_clave) → jsonb [jefatura].
--   app.atencion_del_dia() (1432) agrega `lista_en_tele` y, en cada turno, `entro_en`.
--   app.tele_de_turnos(p_hash, p_ip) (1432) agrega `lista`, los turnos de hoy con su estado (null, no sale), `cerrada`, si la jefatura cerró
--     el día, y `dentro`, si quien pasa ya entró. Pasada la hora, el día no se cierra mientras alguien espere y el jefe acabe de terminar
--     con otro (el tiempo de «¿Sigues aquí?», 20 minutos de fábrica).

alter table public.turnos add column entro_en timestamptz;
-- Los de antes: a quien se llamó, pasó.
update public.turnos set entro_en = llamado_en where llamado_en is not null;
alter table public.turnos add constraint turnos_entro check (entro_en is null or llamado_en is not null);
comment on column public.turnos.entro_en is 'Cuándo pasó con el jefe. Llamado y cerrado sin esto: no llegó.';

alter table public.configuracion_servicio add column lista_en_tele boolean not null default true;
comment on column public.configuracion_servicio.lista_en_tele is 'Si sale en la tele la lista de los turnos del día.';

-- Lo que escribió queda atendido solo si pasó.
drop trigger caso_atendido on public.turnos;
create trigger caso_atendido after update of cerrado_en on public.turnos for each row
  when (old.cerrado_en is null and new.cerrado_en is not null and new.entro_en is not null)
  execute function app.atencion_caso_atendido();

-- ── El jefe ───────────────────────────────────────────────────────────────────
create function app.fn_paso_del_turno(p_turno uuid, p_paso text, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_previo jsonb := app.guardado_repetido(p_clave, 'paso_del_turno', jsonb_build_object('turno', p_turno, 'paso', p_paso));
begin
  if v_previo is not null then
    return v_previo;
  end if;
  if p_turno is null or coalesce(p_paso, '') not in ('entro', 'termino') then
    raise exception 'Falta el turno o el paso' using errcode = '22023';
  end if;
  -- La jornada pone en fila a quienes toman y a quienes llaman.
  perform from public.turnos_jornadas x
    where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
      and x.fecha = (now() at time zone app.zona_horaria_servicio(j.servicio_id))::date for update;
  update public.turnos t
     set entro_en = coalesce(t.entro_en, now()), cerrado_en = case when p_paso = 'termino' then now() end
   where t.id = p_turno and t.servicio_id = j.servicio_id and t.unidad_id = j.unidad_id and t.llamado_en is not null and t.cerrado_en is null
     and (t.entro_en is null) = (p_paso = 'entro')
     and exists (select from public.turnos_jornadas x where x.id = t.jornada_id and x.servicio_id = t.servicio_id
                    and x.fecha = (now() at time zone app.zona_horaria_servicio(j.servicio_id))::date);
  return app.guardado_listo(p_clave, case when found then '{"listo": true}' else '{"choque": true}' end::jsonb);
end $$;
comment on function app.fn_paso_del_turno(uuid, text, uuid) is
  'guardado: solo da el paso que sigue al que está llamado; si otro equipo ya lo dio, {choque: true}. p_clave evita repetirlo.';

create function app.fn_lista_en_tele(p_sale boolean, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_nuevo jsonb := jsonb_build_object('sale', p_sale);
  v_previo jsonb := app.guardado_repetido(p_clave, 'lista_en_tele', jsonb_build_object('nuevo', v_nuevo, 'visto', p_visto));
  v_ahora jsonb;
  v_columnas constant jsonb := '{"sale": ["lista_en_tele"]}';
begin
  if p_sale is null then
    raise exception 'Falta si sale' using errcode = '22023';
  end if;
  select jsonb_build_object('sale', c.lista_en_tele) into v_ahora
    from public.configuracion_servicio c where c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id for update;
  if not found then
    raise exception 'El servicio no tiene configuración' using errcode = 'P0002';
  end if;
  if v_previo is not null then
    perform app.revisar_repetido('public.configuracion_servicio', j.servicio_id, v_ahora, v_nuevo, v_columnas);
    return v_previo;
  end if;
  if app.revisar_guardado('acceso', 'public.configuracion_servicio', j.servicio_id, p_visto, v_ahora, v_nuevo, v_columnas) <> 'igual' then
    update public.configuracion_servicio c set lista_en_tele = p_sale where c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('antes', v_ahora));
end $$;
comment on function app.fn_lista_en_tele(boolean, jsonb, uuid) is 'guardado: compara si salía (p_visto) con lo vigente.';

-- ── Lo que se le agrega a lo que ya leen la tele y el jefe (1432) ─────────────
do $$
declare
  f record;
  v text;
begin
  for f in select * from (values
    ('app.tele_de_turnos(bytea, text)', $x$'estado', 'abierta',$x$, $x$'estado', 'abierta',
    'cerrada', v_jornada is null and (now() at time zone app.zona_horaria_servicio(e.servicio_id))::time >= (v -> 'config' ->> 'cierra')::time,
    'lista', case when (select c.lista_en_tele from public.configuracion_servicio c where c.servicio_id = e.servicio_id) then
      (select coalesce(jsonb_agg(jsonb_build_object('numero', t.numero, 'quien', app.nombre_para_la_tele(t.nombre), 'estado',
                case when t.llamado_en is null then case when t.cerrado_en is null then 'espera' else 'paso' end
                     when t.cerrado_en is null then case when t.entro_en is null then 'pasa' else 'dentro' end
                     when t.entro_en is null then 'no_llego' else 'paso' end) order by t.numero), '[]')
         from public.turnos t where t.servicio_id = e.servicio_id and t.jornada_id = v_jornada) end,$x$),
    ('app.tele_de_turnos(bytea, text)', $x$select jsonb_build_object('numero', t.numero, 'quien', app.nombre_para_la_tele(t.nombre)) into v_ahora$x$,
     $x$select jsonb_build_object('numero', t.numero, 'quien', app.nombre_para_la_tele(t.nombre), 'dentro', t.entro_en is not null) into v_ahora$x$),
    -- Entre que termina con uno y llama al siguiente, el día no se cierra: quien espera sigue saliendo.
    ('app.tele_de_turnos(bytea, text)', $x$(v -> 'config' ->> 'cierra')::time then$x$,
     $x$(v -> 'config' ->> 'cierra')::time
     and not exists (select from public.turnos t join public.turnos o on o.jornada_id = t.jornada_id and o.servicio_id = t.servicio_id
                       join public.configuracion_servicio c on c.servicio_id = t.servicio_id
                      where t.servicio_id = e.servicio_id and t.jornada_id = v_jornada and o.llamado_en is null and o.cerrado_en is null
                        and t.cerrado_en > now() - make_interval(mins => coalesce((c.umbrales ->> 'turnos_aviso_inactividad_min')::integer, 20))) then$x$),
    ('app.atencion_del_dia()', $x$'llamado_en', t.llamado_en,$x$, $x$'llamado_en', t.llamado_en, 'entro_en', t.entro_en,$x$),
    ('app.atencion_del_dia()', $x$    'casa', (select$x$, $x$    'lista_en_tele', (select c.lista_en_tele from public.configuracion_servicio c where c.servicio_id = j.servicio_id),
    'casa', (select$x$)) t(firma, antes, ahora)
  loop
    v := pg_get_functiondef(f.firma::regprocedure);
    if length(v) - length(replace(v, f.antes, '')) <> length(f.antes) then
      raise exception '% ya no es la que se esperaba', f.firma;
    end if;
    execute replace(v, f.antes, f.ahora);
  end loop;
end $$;

-- ── Permisos ──────────────────────────────────────────────────────────────────
revoke all on function app.fn_paso_del_turno(uuid, text, uuid), app.fn_lista_en_tele(boolean, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_paso_del_turno(uuid, text, uuid), app.fn_lista_en_tele(boolean, jsonb, uuid) to authenticated;
