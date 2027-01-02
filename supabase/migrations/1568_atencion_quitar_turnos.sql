-- 1568 · Atención a pacientes: el jefe ve qué turnos de hoy son de personas sin expediente en su servicio, y puede quitarlos
-- (docs/especificacion/atencion-a-pacientes.md §5). Nada se quita solo. El turno quitado libera su lugar, sale de la lista y de la tele, y se
-- puede deshacer; no se borra. El número no se vuelve a dar.

alter table public.turnos add column quitado_en timestamptz;
alter table public.turnos add constraint turnos_quitado check (quitado_en is null or (cerrado_en is not null and llamado_en is null));
comment on column public.turnos.quitado_en is 'Cuándo lo quitó el jefe; null, no se quitó.';

-- Espera, lo sacó la persona y no tiene expediente en ese servicio. Los que agregó el jefe no cuentan.
create function app.turno_sin_expediente(t public.turnos) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select t.canal <> 'jefe' and t.llamado_en is null and t.cerrado_en is null
         and not app.atencion_conocido(t.unidad_id, t.servicio_id, t.nss, t.nombre)
$$;
revoke all on function app.turno_sin_expediente(public.turnos) from public, anon, authenticated, service_role;

-- `p_quitar` falso, lo regresa como estaba, con su número.
create function app.fn_quitar_turno(p_turno uuid, p_quitar boolean, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_previo jsonb := app.guardado_repetido(p_clave, 'quitar_turno', jsonb_build_object('turno', p_turno, 'quitar', p_quitar));
  v_jornada uuid;
begin
  if v_previo is not null then
    return v_previo;
  end if;
  if p_turno is null or p_quitar is null then
    raise exception 'Falta el turno' using errcode = '22023';
  end if;
  -- La jornada pone en fila a quienes toman, a quienes llaman y a quienes quitan.
  select x.id into v_jornada from public.turnos_jornadas x
   where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     and x.fecha = (now() at time zone app.zona_horaria_servicio(j.servicio_id))::date for update;
  if p_quitar then
    update public.turnos t set cerrado_en = now(), quitado_en = now()
     where t.id = p_turno and t.servicio_id = j.servicio_id and t.unidad_id = j.unidad_id and t.jornada_id = v_jornada and app.turno_sin_expediente(t);
  else
    -- Si la persona ya sacó otro, se queda con ese.
    update public.turnos t set cerrado_en = null, quitado_en = null
     where t.id = p_turno and t.servicio_id = j.servicio_id and t.unidad_id = j.unidad_id and t.jornada_id = v_jornada and t.quitado_en is not null
       and not exists (select from public.turnos o where o.jornada_id = t.jornada_id and o.servicio_id = t.servicio_id and o.nss = t.nss
                          and app.nombre_clave(o.nombre) = app.nombre_clave(t.nombre) and o.cerrado_en is null);
  end if;
  return app.guardado_listo(p_clave, case when found then '{"listo": true}' else '{"choque": true}' end::jsonb);
end $$;
revoke all on function app.fn_quitar_turno(uuid, boolean, uuid) from public, anon, service_role;
grant execute on function app.fn_quitar_turno(uuid, boolean, uuid) to authenticated;
comment on function app.fn_quitar_turno(uuid, boolean, uuid) is
  'El jefe quita un turno de hoy de una persona sin expediente, o lo regresa (1568). guardado: con la jornada en fila, solo quita el que sigue esperando y solo regresa el que sigue quitado; si alguien lo llamó, lo cerró o la persona ya sacó otro, no escribe y lo dice';

-- La misma función con unos cambios; cada texto debe estar una sola vez.
create function pg_temp.cambiar_1568(f regprocedure, variadic pares text[]) returns text language plpgsql as $$
declare v text := pg_get_functiondef(f);
begin
  for i in 1 .. array_length(pares, 1) by 2 loop
    if length(v) - length(replace(v, pares[i], '')) <> length(pares[i]) then
      raise exception '1568: % ya no es la que se esperaba: %', f, pares[i];
    end if;
    v := replace(v, pares[i], pares[i + 1]);
  end loop;
  return v;
end $$;

do $$
begin
  -- Su lugar queda libre. `siguiente`: el número que le toca a quien lo tome.
  execute pg_temp.cambiar_1568('app.tomar_turno(uuid, text, text, text, public.motivo_turno, public.canal_turno, boolean)',
    $a$where t.jornada_id = v_jornada.id and not t.fuera_de_cupo;$a$,
    $b$where t.jornada_id = v_jornada.id and not t.fuera_de_cupo and t.quitado_en is null;$b$);
  execute pg_temp.cambiar_1568('app.turnos_del_servicio(uuid)',
    $a$t.jornada_id = j.id and not t.fuera_de_cupo;$a$,
    $b$t.jornada_id = j.id and not t.fuera_de_cupo and t.quitado_en is null;$b$,
    $a$'dados', v_dados,$a$,
    $b$'dados', v_dados, 'siguiente', coalesce(j.siguiente_numero, 1),$b$);

  -- La tele: ni su nombre ni su número; y quitar no cuenta como que el jefe siga atendiendo.
  execute pg_temp.cambiar_1568('app.tele_de_turnos(bytea, text)',
    $a$and t.cerrado_en > now() - make_interval$a$,
    $b$and t.quitado_en is null and t.cerrado_en > now() - make_interval$b$,
    $a$where t.servicio_id = e.servicio_id and t.jornada_id = v_jornada) end,$a$,
    $b$where t.servicio_id = e.servicio_id and t.jornada_id = v_jornada and t.quitado_en is null) end,$b$);

  -- El jefe: cuáles no tienen expediente. Lo que escribió al sacarlo se va con su turno; si después escribe otra vez, sale.
  execute pg_temp.cambiar_1568('app.atencion_del_dia()',
    $a$    'pasaron', ($a$,
    $b$    'sin_expediente', (select coalesce(jsonb_agg(t.id order by t.numero), '[]')
                 from public.turnos t join public.turnos_jornadas x on x.id = t.jornada_id and x.servicio_id = t.servicio_id
                where t.servicio_id = j.servicio_id and x.fecha = (v ->> 'hoy')::date and app.turno_sin_expediente(t)),
    'pasaron', ($b$,
    $a$(v ->> 'hoy')::date and t.cerrado_en is not null),$a$,
    $b$(v ->> 'hoy')::date and t.cerrado_en is not null and t.quitado_en is null),$b$,
    $a$and c.queja_id is null and not (d.caso -> 'cerrado')::boolean$a$,
    $b$and c.queja_id is null and not (d.caso -> 'cerrado')::boolean
                and not exists (select from public.turnos t where t.id = c.turno_id and t.servicio_id = c.servicio_id and c.escrito_en <= t.quitado_en)$b$);

  -- La persona: que su turno de hoy se canceló.
  execute pg_temp.cambiar_1568('app.atencion_inicio(bytea, uuid)',
    $a$return v || jsonb_build_object($a$, $b$return v - 'siguiente' || jsonb_build_object($b$,
    $a$    'conocido', p.telefono$a$,
    $b$    'quitado', exists (select from public.turnos t join public.turnos_jornadas j on j.id = t.jornada_id and j.servicio_id = t.servicio_id
                        where t.id = p.turno_id and t.servicio_id = p.servicio_id and j.fecha = (v ->> 'hoy')::date and t.quitado_en is not null),
    'conocido', p.telefono$b$);
end $$;
drop function pg_temp.cambiar_1568(regprocedure, text[]);
