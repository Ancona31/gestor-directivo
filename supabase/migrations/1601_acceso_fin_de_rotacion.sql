-- 1601 · Acceso: al terminar su rotación, el residente sale solo de su guardia y de la lista de nombres, y Jefatura puede
-- reactivar a la misma persona con otro periodo.
-- Origen: PEDIDO 2026-12-27-120, cuarta vuelta aprobada por Ángel el 27-dic; docs/estado/modulos/acceso.md.
--
-- · Su acceso termina al acabar su último día. Si ese día está de guardia, termina a la hora de corte de la entrega del día
--   siguiente (09:00 de fábrica), para que alcance a entregarla.
-- · Antes de su primer día no entra ni sale en la lista de nombres, y no se le asigna nada: solo puede crear su PIN.
-- · Vale para toda sesión con su nombre, sin importar cómo se abrió, y para la que ya estaba abierta.
-- · Nada se escribe al terminar: la fecha manda en cada lectura, así que no depende de una tarea. Quien ya tenía la fecha
--   vencida queda igual que quien termina hoy.
-- · fn_reactivar_rotacion guarda el periodo anterior en rotaciones_residente, cierra su guardia de entonces y abre el nuevo;
--   fn_deshacer_reactivacion lo regresa. Las dos comparan lo que vio la persona.
--
-- Varias unidades: el servicio sale de la sesión o del renglón de la persona; el día y la hora, del reloj de su hospital.

-- ── 1. Los periodos anteriores ────────────────────────────────────────────────
create table public.rotaciones_residente (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null,
  servicio_id uuid not null,
  residente_id uuid not null,
  -- Nulo: rotó cuando solo se guardaba el último día.
  inicio date,
  fin date not null,
  anulado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (inicio is null or fin >= inicio),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (residente_id, servicio_id) references public.residentes (personal_id, servicio_id)
);
create index rotaciones_residente_vigentes on public.rotaciones_residente (servicio_id, residente_id, fin) where anulado_en is null;
comment on table public.rotaciones_residente is
  'Periodos ya terminados de quien volvió a rotar. El de ahora está en residentes. Nunca se borran: se anulan.';
alter table public.rotaciones_residente enable row level security;
alter table public.rotaciones_residente force row level security;
revoke all on public.rotaciones_residente from public, anon, authenticated, service_role;
-- Se lee con app.rotaciones_del_servicio y se escribe con las funciones de abajo.
create policy rotaciones_residente_leer on public.rotaciones_residente for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
create trigger tocar before update on public.rotaciones_residente for each row execute function app.tocar_fila();
call auditoria.activar('public.rotaciones_residente', '{version}');

-- ── 2. Hasta cuándo entra ─────────────────────────────────────────────────────
create function app.cierre_de_periodo(p_persona uuid, p_fin date, out cierra_en timestamptz, out de_guardia boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when g.si then app.limite_entrega(r.servicio_id, p_fin + 1)
              else (p_fin + 1)::timestamp at time zone coalesce(app.zona_horaria_servicio(r.servicio_id), 'UTC') end,
         g.si
    from public.residentes r
   cross join lateral (
     -- De guardia: la suya cubre ese día y no está ausente, o ese día suple a alguien.
     select exists (select from app.guardia_del_dia(r.servicio_id, p_fin) d
                     join public.guardia_asignaciones a on a.guardia_id = d.guardia_id and a.servicio_id = r.servicio_id
                      and a.residente_id = r.personal_id and a.anulado_en is null
                      and a.desde <= p_fin and (a.hasta is null or a.hasta >= p_fin)
                    where not exists (select from public.ausentismos x
                                       where x.personal_id = r.personal_id and x.servicio_id = r.servicio_id and x.anulado_en is null
                                         and p_fin between x.desde and x.hasta and p_fin <> all (x.cubre_dias)))
         or exists (select from public.suplencias_guardia s
                     where s.servicio_id = r.servicio_id and s.dia = p_fin and s.residente_id = r.personal_id) as si) g
   where r.personal_id = p_persona and p_fin is not null
$$;
revoke all on function app.cierre_de_periodo(uuid, date) from public, anon, authenticated, service_role;

create function app.cierre_de_rotacion(p_persona uuid, out cierra_en timestamptz, out de_guardia boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select c.cierra_en, c.de_guardia
    from public.residentes r cross join lateral app.cierre_de_periodo(r.personal_id, r.fin_rotacion) c
   where r.personal_id = p_persona
$$;
revoke all on function app.cierre_de_rotacion(uuid) from public, anon, authenticated, service_role;

-- El último día en que entra, para compararlo con el de hoy: el de su rotación o, mientras entrega su última guardia, hoy.
create or replace function app.fin_de_acceso(persona uuid) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when r.fin_rotacion = app.hoy_del_servicio(r.servicio_id) - 1
                   and now() < (app.cierre_de_rotacion(r.personal_id)).cierra_en
              then r.fin_rotacion + 1 else r.fin_rotacion end
    from public.residentes r where r.personal_id = persona
$$;

-- Antes de su primer día. No si aún entrega la última guardia de su periodo anterior (ya reactivado).
create function app.sin_empezar(persona uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select r.inicio_rotacion > h.hoy
                          and not exists (select from public.rotaciones_residente x
                                           where x.residente_id = r.personal_id and x.servicio_id = r.servicio_id
                                             and x.anulado_en is null and x.fin = h.hoy - 1
                                             and now() < (app.cierre_de_periodo(r.personal_id, x.fin)).cierra_en)
                     from public.residentes r cross join lateral (select app.hoy_del_servicio(r.servicio_id) as hoy) h
                    where r.personal_id = persona), false)
$$;
revoke all on function app.sin_empezar(uuid) from public, anon, authenticated, service_role;

-- ¿Hoy entra? Ya empezó y no ha terminado. Quien no rota, siempre. Las guardias solo se miran fuera de sus fechas.
create function app.dentro_de_su_rotacion(persona uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((
    select case when r.inicio_rotacion is null and r.fin_rotacion is null then true
                when h.hoy between coalesce(r.inicio_rotacion, h.hoy) and coalesce(r.fin_rotacion, h.hoy) then true
                else not app.sin_empezar(r.personal_id) and coalesce(app.fin_de_acceso(r.personal_id) >= h.hoy, true) end
      from public.residentes r
      left join lateral (select app.hoy_del_servicio(r.servicio_id) as hoy
                          where r.inicio_rotacion is not null or r.fin_rotacion is not null) h on true
     where r.personal_id = persona), true)
$$;
revoke all on function app.dentro_de_su_rotacion(uuid) from public, anon, authenticated, service_role;

-- La misma regla para toda sesión con nombre, sin importar cómo se abrió: fuera de su rotación no abre nada, y la que ya
-- estaba abierta deja de servir en ese momento. Corre en cada lectura: a media rotación, o sin fechas, solo lee ese renglón.
do $$
declare
  v text := pg_get_functiondef('app.estado_de_sesion(public.sesiones_dispositivo)'::regprocedure);
  c record;
begin
  for c in select * from (values
    ('  if s.nombre_fijo then
    select r.fin_rotacion into hasta from public.residentes r where r.personal_id = s.personal_declarado_id;
    if hasta is not null then
      if hasta < app.hoy_del_servicio(s.servicio_id) then
        return ''cerrada'';
      end if;
    end if;
',
     '  if s.personal_declarado_id is not null then
    select r.inicio_rotacion, r.fin_rotacion into v_inicio, v_fin from public.residentes r
     where r.personal_id = s.personal_declarado_id and r.servicio_id = s.servicio_id;
    if v_inicio is not null or v_fin is not null then
      v_hoy := app.hoy_del_servicio(s.servicio_id);
      if (coalesce(v_inicio > v_hoy, false) or coalesce(v_fin < v_hoy, false)) and not app.dentro_de_su_rotacion(s.personal_declarado_id) then
        v_por_empezar := s.nombre_fijo and s.origen = ''codigo'' and app.sin_empezar(s.personal_declarado_id);
        if not v_por_empezar then
          return case when s.compartida and not s.nombre_fijo then ''bloqueada'' else ''cerrada'' end;
        end if;
      end if;
    end if;
  end if;
  if s.nombre_fijo then
'),
    ('    select r.fin_rotacion into hasta from public.residentes r where r.personal_id = s.personal_declarado_id;
    if hasta is not null then
      if hasta < app.hoy_del_servicio(s.servicio_id) then
        return ''bloqueada'';
      end if;
    end if;
', ''),
    ('  hasta date;
', '  v_inicio date;
  v_fin date;
  v_hoy date;
  v_por_empezar boolean := false;
')) z (antes, despues)
  loop
    if (length(v) - length(replace(v, c.antes, ''))) / length(c.antes) <> 1 then
      raise exception 'app.estado_de_sesion ya no es la que se esperaba';
    end if;
    v := replace(v, c.antes, c.despues);
  end loop;
  execute v;
end $$;

-- Las mismas entradas que ya comparan el último día comparan también el primero. En entrar_con_pin es lo que sigue a un
-- PIN correcto: los intentos y sus esperas no cambian. La sesión de un código queda «por_empezar»: no abre nada
-- (app.sesion() solo da las vigentes) y fn_definir_pin es lo único que la admite.
do $$
declare
  c record;
  v text;
begin
  for c in select * from (values
    ('app.entrar_con_pin(text, uuid, text, bytea, text, inet)',
     'if not p.activo or (app.fin_de_acceso(p.id) is not null', 'if not p.activo or app.sin_empezar(p.id) or (app.fin_de_acceso(p.id) is not null'),
    ('app.entrar_con_passkey(text, text, bigint, bytea, text, inet)',
     'if not p.activo or (app.fin_de_acceso(p.id) is not null', 'if not p.activo or app.sin_empezar(p.id) or (app.fin_de_acceso(p.id) is not null'),
    ('app.canjear_boleto(text, uuid, boolean, bytea)',
     'if p.id is null or not p.activo', 'if p.id is null or not p.activo or (b.codigo_id is null and app.sin_empezar(p.id))'),
    ('app.canjear_enlace(text, uuid, text, inet, uuid)',
     'or (app.fin_de_acceso(persona.id) is not null', 'or app.sin_empezar(persona.id) or (app.fin_de_acceso(persona.id) is not null'),
    ('app.fn_desbloquear_piso(uuid, text, text)',
     'v_vigente := p.activo and (', 'v_vigente := p.activo and not app.sin_empezar(p.id) and ('),
    ('app.buscar_en_piso(text)',
     'and p.tipo in (''medico_base'', ''residente'')', 'and p.tipo in (''medico_base'', ''residente'') and not app.sin_empezar(p.id)'),
    ('app.personal_para_piso()',
     'and p.tipo in (''medico_base'', ''residente'')', 'and p.tipo in (''medico_base'', ''residente'') and not app.sin_empezar(p.id)'),
    ('app.estado_de_sesion(public.sesiones_dispositivo)',
     'if v_por_persona and s.recordado
       and ultima < now() - make_interval(days => app.parametro_de(b, ''requiere_pin_dias'', 30))',
     'if v_por_empezar then
      return ''por_empezar'';
    end if;
    if v_por_persona and s.recordado
       and ultima < now() - make_interval(days => app.parametro_de(b, ''requiere_pin_dias'', 30))'),
    ('app.declarar_personal(uuid)',
     'and p.tipo in (''jefe'', ''medico_base'', ''residente'')', 'and p.tipo in (''jefe'', ''medico_base'', ''residente'') and app.dentro_de_su_rotacion(p.id)'),
    ('app.fn_definir_pin(text)',
     'if yo.id is null or not yo.nombre_fijo then',
     'if yo.id is null then
    select x.* into yo from public.sesiones_dispositivo x
      join public.servicios sv on sv.id = x.servicio_id and sv.activo
     where x.id = auth.uid() and app.estado_de_sesion(x) = ''por_empezar'';
  end if;
  if yo.id is null or not yo.nombre_fijo then')) z (funcion, antes, despues)
  loop
    v := pg_get_functiondef(c.funcion::regprocedure);
    if (length(v) - length(replace(v, c.antes, ''))) / length(c.antes) <> 1 then
      raise exception '% ya no es la que se esperaba', c.funcion;
    end if;
    execute replace(v, c.antes, c.despues);
  end loop;
end $$;

-- El primer día de quien usa este equipo, para decirle cuándo entra (null si ya empezó).
create function app.mi_primer_dia() returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select r.inicio_rotacion
    from public.sesiones_dispositivo x
    join public.residentes r on r.personal_id = x.personal_declarado_id and r.servicio_id = x.servicio_id
   where x.id = auth.uid() and app.estado_de_sesion(x) = 'por_empezar'
$$;
revoke all on function app.mi_primer_dia() from public, anon, authenticated, service_role;
grant execute on function app.mi_primer_dia() to authenticated;

-- El aviso de «termina el» dice siempre el último día de la rotación.
do $$
declare
  v text := pg_get_functiondef('app.mantener_accesos_servicio(uuid)'::regprocedure);
  v_lista constant text := 'select p.* from public.personal p
     where p.servicio_id = p_servicio and p.activo and app.fin_de_acceso(p.id) between hoy and hoy + 7';
begin
  if position(v_lista in v) = 0 or position('to_char(app.fin_de_acceso(r.id), ' in v) = 0
     or position('app.fin_de_acceso(r.id)::text' in v) = 0 then
    raise exception 'app.mantener_accesos_servicio ya no es la que se esperaba';
  end if;
  v := replace(v, v_lista, 'select p.id, p.servicio_id, p.nombre_completo, x.fin_rotacion from public.personal p
      join public.residentes x on x.personal_id = p.id and x.servicio_id = p_servicio
     where p.servicio_id = p_servicio and p.activo and x.fin_rotacion between hoy and hoy + 7');
  v := replace(v, 'app.fin_de_acceso(r.id)', 'r.fin_rotacion');
  execute v;
end $$;

-- ── 3. Sale de su guardia y de la lista ───────────────────────────────────────
create or replace function app.guardia_de(persona uuid, dia date) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select g.nombre
    from public.guardia_asignaciones a
    join public.guardias g on g.id = a.guardia_id and g.activa
    join public.residentes r on r.personal_id = a.residente_id and r.servicio_id = a.servicio_id
   where a.residente_id = persona and a.anulado_en is null
     and a.desde <= dia and (a.hasta is null or a.hasta >= dia)
     and (r.fin_rotacion is null or r.fin_rotacion >= dia)
   limit 1
$$;

-- Quien entrega su última guardia sigue siendo residente para lo que hace él mismo; desde las 07:00, en que acaba, ya no se le
-- asigna nada.
create or replace function app.residente_activo(p_servicio uuid, p_persona uuid) returns public.personal
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.* from public.personal p
    left join public.residentes r on r.personal_id = p.id and r.servicio_id = p_servicio
   where p.id = p_persona and p.servicio_id = p_servicio and p.activo and p.tipo = 'residente'
     and app.dentro_de_su_rotacion(p.id)
     and (p.id = app.personal_actual()
          or ((r.inicio_rotacion is null or r.inicio_rotacion <= app.hoy_del_servicio(p_servicio))
              and (r.fin_rotacion is null or r.fin_rotacion >= app.dia_de_guardia_de(p_servicio, now()))))
$$;

-- Para la vista: ¿sigue entrando esta persona del servicio de la sesión?
create function app.sigue_en_rotacion(p_persona uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.residentes r
                  where r.personal_id = p_persona and r.servicio_id = app.servicio_id()
                    and app.dentro_de_su_rotacion(r.personal_id))
$$;
revoke all on function app.sigue_en_rotacion(uuid) from public, anon, authenticated, service_role;
grant execute on function app.sigue_en_rotacion(uuid) to authenticated, service_role;

create or replace view public.personal_lista with (security_invoker = true) as
select p.id, p.nombre_completo, p.tipo, r.grado, g.nombre as guardia
  from public.personal p
  left join public.residentes r on r.personal_id = p.id
  left join lateral (
    select gg.nombre
      from public.guardia_asignaciones a
      join public.guardias gg on gg.id = a.guardia_id and gg.activa
     where a.residente_id = p.id and a.anulado_en is null
       and a.desde <= app.dia_de_guardia(now()) and (a.hasta is null or a.hasta >= app.dia_de_guardia(now()))
       and (r.fin_rotacion is null or r.fin_rotacion >= app.dia_de_guardia(now()))
     limit 1) g on true
 where p.activo
   and ((coalesce(r.inicio_rotacion <= (now() at time zone app.zona_horaria_sesion())::date, true)
         and coalesce(r.fin_rotacion >= (now() at time zone app.zona_horaria_sesion())::date, true))
        or app.sigue_en_rotacion(p.id));

-- Asignar su guardia antes de su primer día vale desde ese día.
do $$
declare
  v text := pg_get_functiondef('app.fn_asignar_guardia(uuid, uuid, date, jsonb, uuid)'::regprocedure);
  v_antes constant text := 'perform from public.residentes r where r.personal_id = p_residente for no key update;';
begin
  if (length(v) - length(replace(v, v_antes, ''))) / length(v_antes) <> 1 then
    raise exception 'app.fn_asignar_guardia ya no es la que se esperaba';
  end if;
  execute replace(v, v_antes, 'select greatest(v_desde, r.inicio_rotacion) into v_desde
    from public.residentes r where r.personal_id = p_residente for no key update;');
end $$;

-- Lo que la ficha dice de cada residente con fecha: hasta cuándo entra, si es por su guardia, y cuándo rotó antes.
create function app.rotaciones_del_servicio()
returns table (residente_id uuid, cierra_en timestamptz, de_guardia boolean, anteriores jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return query
    select r.personal_id, c.cierra_en, c.de_guardia,
           coalesce((select jsonb_agg(jsonb_build_object('inicio', x.inicio, 'fin', x.fin) order by x.fin)
                       from public.rotaciones_residente x
                      where x.residente_id = r.personal_id and x.servicio_id = v_servicio and x.anulado_en is null), '[]')
      from public.residentes r
      left join lateral app.cierre_de_rotacion(r.personal_id) c on true
     where r.servicio_id = v_servicio
       and (r.fin_rotacion is not null
            or exists (select from public.rotaciones_residente x
                        where x.residente_id = r.personal_id and x.servicio_id = v_servicio and x.anulado_en is null));
end $$;
revoke all on function app.rotaciones_del_servicio() from public, anon, authenticated, service_role;
grant execute on function app.rotaciones_del_servicio() to authenticated;

-- ── 4. Reactivar a la misma persona ───────────────────────────────────────────
-- Lo que se compara: su periodo y su guardia. Quien ya terminó no tiene guardia.
create function app.rotacion_como_esta(r public.residentes) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'rotacion', jsonb_build_object('rotante', r.rotante, 'inicio', r.inicio_rotacion, 'fin', r.fin_rotacion),
    'guardia', case when r.fin_rotacion < app.hoy_del_servicio(r.servicio_id) then null else (
      select a.guardia_id from public.guardia_asignaciones a
       where a.residente_id = r.personal_id and a.servicio_id = r.servicio_id and a.anulado_en is null
         and (a.hasta is null or a.hasta >= app.dia_de_guardia_de(r.servicio_id, now()))
       order by a.desde desc limit 1) end)
$$;
revoke all on function app.rotacion_como_esta(public.residentes) from public, anon, authenticated, service_role;

create function app.fn_reactivar_rotacion(
  p_residente uuid, p_inicio date, p_fin date, p_guardia uuid default null, p_visto jsonb default null,
  p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_columnas constant jsonb := '{"rotacion": ["rotante", "inicio_rotacion", "fin_rotacion"], "guardia": ["fin_rotacion"]}';
  v_nuevo jsonb := jsonb_build_object(
    'rotacion', jsonb_build_object('rotante', true, 'inicio', p_inicio, 'fin', p_fin), 'guardia', p_guardia);
  v_ahora jsonb;
  v_previo jsonb;
  v_hoy date := app.hoy_del_servicio(j.servicio_id);
  v_anterior uuid;
  r public.residentes;
begin
  v_previo := app.guardado_repetido(p_clave, 'reactivar_rotacion', jsonb_build_object(
    'residente', p_residente, 'nuevo', v_nuevo, 'visto', p_visto));
  select * into r from public.residentes x
   where x.personal_id = p_residente and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     for no key update;
  if not found or not exists (select from public.personal p
                               where p.id = p_residente and p.servicio_id = j.servicio_id and p.activo) then
    raise exception 'Ese residente no está activo en el servicio' using errcode = 'P0002';
  end if;
  v_ahora := app.rotacion_como_esta(r);
  if v_previo is not null then
    perform app.revisar_repetido('public.residentes', p_residente, v_ahora, v_nuevo, v_columnas);
    return v_previo;
  end if;
  if app.revisar_guardado('acceso', 'public.residentes', p_residente, p_visto, v_ahora, v_nuevo, v_columnas) = 'igual' then
    return app.guardado_listo(p_clave, '{"igual": true, "anterior": null}');
  end if;
  if r.fin_rotacion is null or r.fin_rotacion >= v_hoy then
    raise exception 'Su rotación todavía no termina' using errcode = '22023', hint = 'sigue_rotando';
  end if;
  if p_inicio is null or p_fin is null or p_fin < p_inicio or p_fin < v_hoy or p_inicio <= r.fin_rotacion then
    raise exception 'El periodo de la rotación no es válido' using errcode = '22023', hint = 'periodo';
  end if;
  if p_guardia is not null and not exists (select from public.guardias g
                                            where g.id = p_guardia and g.servicio_id = j.servicio_id and g.activa) then
    raise exception 'Elige una guardia activa del servicio' using errcode = '22023', hint = 'guardia';
  end if;

  insert into public.rotaciones_residente (unidad_id, servicio_id, residente_id, inicio, fin)
  values (j.unidad_id, j.servicio_id, p_residente, r.inicio_rotacion, r.fin_rotacion) returning id into v_anterior;
  -- Su guardia de entonces acaba con aquella rotación: los días pasados siguen diciendo quién la cubrió.
  update public.guardia_asignaciones a set anulado_en = now()
   where a.residente_id = p_residente and a.servicio_id = j.servicio_id and a.anulado_en is null and a.desde > r.fin_rotacion;
  update public.guardia_asignaciones a set hasta = r.fin_rotacion
   where a.residente_id = p_residente and a.servicio_id = j.servicio_id and a.anulado_en is null
     and (a.hasta is null or a.hasta > r.fin_rotacion);
  update public.residentes x set rotante = true, inicio_rotacion = p_inicio, fin_rotacion = p_fin
   where x.personal_id = p_residente and x.servicio_id = j.servicio_id;
  if p_guardia is not null then
    insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
    values (j.unidad_id, j.servicio_id, p_residente, p_guardia,
            greatest(app.dia_de_guardia_de(j.servicio_id, now()) + 1, p_inicio));
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('igual', false, 'anterior', v_anterior));
end $$;
comment on function app.fn_reactivar_rotacion(uuid, date, date, uuid, jsonb, uuid) is
  'guardado: compara el periodo y la guardia con lo que vio la persona (p_visto) y avisa con PT409';
revoke all on function app.fn_reactivar_rotacion(uuid, date, date, uuid, jsonb, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_reactivar_rotacion(uuid, date, date, uuid, jsonb, uuid) to authenticated;

-- «Deshacer»: vuelve a como estaba, si nadie cambió después su periodo o su guardia.
create function app.fn_deshacer_reactivacion(p_anterior uuid, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_columnas constant jsonb := '{"rotacion": ["rotante", "inicio_rotacion", "fin_rotacion"], "guardia": ["fin_rotacion"]}';
  v_ahora jsonb;
  v_nuevo jsonb;
  v_previo jsonb;
  t public.rotaciones_residente;
  r public.residentes;
begin
  v_previo := app.guardado_repetido(p_clave, 'deshacer_reactivacion', jsonb_build_object(
    'anterior', p_anterior, 'visto', p_visto));
  select * into t from public.rotaciones_residente x
   where x.id = p_anterior and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id;
  if not found then
    raise exception 'Esa rotación no es del servicio' using errcode = 'P0002';
  end if;
  select * into r from public.residentes x
   where x.personal_id = t.residente_id and x.servicio_id = j.servicio_id for no key update;
  select * into t from public.rotaciones_residente x where x.id = p_anterior and x.servicio_id = j.servicio_id;
  v_ahora := app.rotacion_como_esta(r);
  v_nuevo := jsonb_build_object('rotacion', jsonb_build_object('rotante', true, 'inicio', t.inicio, 'fin', t.fin), 'guardia', null);
  if v_previo is not null then
    perform app.revisar_repetido('public.residentes', r.personal_id, v_ahora, v_nuevo, v_columnas);
    return v_previo;
  end if;
  if app.revisar_guardado('acceso', 'public.residentes', r.personal_id, p_visto, v_ahora, v_nuevo, v_columnas) = 'igual'
     or t.anulado_en is not null then
    return app.guardado_listo(p_clave, '{"igual": true}');
  end if;
  update public.guardia_asignaciones a set anulado_en = now()
   where a.residente_id = r.personal_id and a.servicio_id = j.servicio_id and a.anulado_en is null and a.desde > t.fin;
  update public.residentes x set inicio_rotacion = t.inicio, fin_rotacion = t.fin
   where x.personal_id = r.personal_id and x.servicio_id = j.servicio_id;
  update public.rotaciones_residente x set anulado_en = now() where x.id = t.id and x.servicio_id = j.servicio_id;
  return app.guardado_listo(p_clave, '{"igual": false}');
end $$;
comment on function app.fn_deshacer_reactivacion(uuid, jsonb, uuid) is
  'guardado: compara el periodo y la guardia con lo que dejó la persona (p_visto) y avisa con PT409';
revoke all on function app.fn_deshacer_reactivacion(uuid, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_deshacer_reactivacion(uuid, jsonb, uuid) to authenticated;
