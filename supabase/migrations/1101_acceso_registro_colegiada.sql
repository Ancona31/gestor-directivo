-- 1101 · Acceso: registro con un enlace o un QR, segunda entrega (la colegiada).
-- Plan: docs/propuestas/acceso-registro-plan.md; maqueta docs/especificacion/origen/maquetas/
-- acceso-registro.html (pantallas 2 y 4); decisiones de Ángel del 17 dic en
-- docs/especificacion/origen/acceso.md («Registro con un enlace o QR y bandeja de autorización»).
--
-- Dos categorías nuevas en el formulario: «Médico de otra especialidad u otro servicio»
-- (colegiada_medico) y «Asistente de la colegiada» (colegiada_asistente). La persona elige su
-- servicio del hospital de una lista cerrada (Quirófano, app.colegiada_servicios_del_hospital,
-- 1007); un servicio que solo asiste no tiene médicos. Solo si la unidad del enlace tiene colegiada.
--
-- A qué servicio pertenece la solicitud: al del enlace que se usó (como las de la primera entrega;
-- nunca viene del cliente y la llave compuesta con la invitación se conserva), así la ve la
-- jefatura que compartió el enlace (jefe o suplente). Además la ve el moderador de la colegiada de
-- esa unidad (de cualquier servicio de la unidad); vale lo que haga el primero. Al autorizar, la
-- persona se crea en el servicio anfitrión de la colegiada (como fn_alta_colegiada_en_bloque, sin
-- tocar esa función), entra con nombre + PIN y solo ve la colegiada; se le crea su ficha de
-- Quirófano (app.colegiada_ficha_de_registro, 1007) en la misma transacción.
--
-- 1. privado.solicitudes_acceso: categorías nuevas y `servicio_hospital_id` (llave compuesta con la
--    unidad a public.servicios_hospital).
-- 2. app.servicios_de_registro(p_codigo text) → (id, nombre, opera)              [service_role]
--    La lista cerrada del enlace: vacía si el código no está vigente o la unidad no tiene colegiada.
-- 3. app.fn_registrar_solicitud: un parámetro más, p_servicio_hospital (por omisión nulo).
-- 4. app.estado_de_mi_solicitud: la persona autorizada de la colegiada vive en el anfitrión.
-- 5. app.solicitudes_de_mi_servicio: con el servicio del hospital y el parecido en la colegiada.
-- 6. app.dar_alta_solicitud (interna) y app.fn_autorizar_solicitudes con la colegiada.
-- 7. Del moderador: app.solicitudes_de_mi_colegiada(), app.fn_autorizar_solicitudes_colegiada(uuid[])
--    y app.fn_rechazar_solicitudes_colegiada(uuid[])                         [authenticated]
--    Unidad de la sesión (app.exigir_moderador); solo las de la colegiada de su unidad.

-- ── 1. Tabla ───────────────────────────────────────────────────────────────────
alter table privado.solicitudes_acceso drop constraint solicitudes_acceso_categoria_check;
alter table privado.solicitudes_acceso add constraint solicitudes_acceso_categoria_check
  check (categoria in ('residente', 'medico_base', 'colegiada_medico', 'colegiada_asistente'));
alter table privado.solicitudes_acceso add column servicio_hospital_id uuid;
alter table privado.solicitudes_acceso add constraint solicitudes_acceso_servicio_hospital
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id);
alter table privado.solicitudes_acceso drop constraint solicitudes_acceso_dato_extra;
alter table privado.solicitudes_acceso add constraint solicitudes_acceso_dato_extra check (
  (categoria = 'residente' and ((grado is not null) <> rotante) and servicio_hospital_id is null)
  or (categoria = 'medico_base' and grado is null and not rotante and servicio_hospital_id is null)
  or (categoria in ('colegiada_medico', 'colegiada_asistente') and grado is null and not rotante
      and servicio_hospital_id is not null));
create index solicitudes_acceso_colegiada
  on privado.solicitudes_acceso (unidad_id, estado, creada_en)
  where categoria in ('colegiada_medico', 'colegiada_asistente');

-- ── 2. La lista cerrada de servicios del hospital del enlace ──────────────────
create or replace function app.servicios_de_registro(p_codigo text)
returns table (id uuid, nombre text, opera boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  i privado.invitaciones_registro := app.invitacion_vigente_de_codigo(p_codigo);
begin
  if i.id is null or not i.recibe or app.anfitrion_de(i.unidad_id) is null then
    return;
  end if;
  return query
    select l.id, l.nombre, h.opera
      from app.colegiada_servicios_del_hospital(i.unidad_id) l
      join public.servicios_hospital h on h.id = l.id and h.unidad_id = i.unidad_id
     order by l.nombre, l.id;
end $$;

-- ── 3. Guardar la solicitud (con la colegiada) ────────────────────────────────
drop function app.fn_registrar_solicitud(text, uuid, text, text, text, boolean, text, bytea);
create function app.fn_registrar_solicitud(
  p_codigo text, p_id uuid, p_nombre text, p_categoria text, p_grado text, p_rotante boolean,
  p_prehash text, p_equipo bytea, p_servicio_hospital uuid default null)
returns text
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  i privado.invitaciones_registro := app.invitacion_vigente_de_codigo(p_codigo);
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_grado text := nullif(btrim(coalesce(p_grado, '')), '');
  v_rotante boolean := coalesce(p_rotante, false);
  v_colegiada boolean := p_categoria in ('colegiada_medico', 'colegiada_asistente');
  h public.servicios_hospital;
  pp record;
begin
  if i.id is null or not i.recibe then
    return 'apagado';
  end if;
  if p_equipo is null or octet_length(p_equipo) <> 32 or p_id is null then
    raise exception 'Solicitud inválida' using errcode = '22023';
  end if;
  if length(v_nombre) not between 3 and 200 or v_nombre !~ '[[:alpha:]]' then
    raise exception 'El nombre lleva de 3 a 200 letras' using errcode = '22023';
  end if;
  if p_categoria is null
     or p_categoria not in ('residente', 'medico_base', 'colegiada_medico', 'colegiada_asistente') then
    raise exception 'Categoría inválida' using errcode = '22023';
  end if;
  if (p_categoria = 'residente' and not ((v_grado is not null) <> v_rotante))
     or (p_categoria <> 'residente' and (v_grado is not null or v_rotante))
     or (v_grado is not null and v_grado not in ('R1', 'R2', 'R3', 'R4')) then
    raise exception 'Año de residencia inválido' using errcode = '22023';
  end if;
  if v_colegiada then
    -- Solo si la unidad del enlace tiene colegiada, y un servicio vivo de su hospital.
    if app.anfitrion_de(i.unidad_id) is null then
      raise exception 'Esa unidad no tiene colegiada' using errcode = '22023';
    end if;
    select x.* into h from public.servicios_hospital x
     where x.id = p_servicio_hospital and x.unidad_id = i.unidad_id and x.quitado_en is null;
    if h.id is null then
      raise exception 'Elige tu servicio del hospital' using errcode = '22023';
    end if;
    if p_categoria = 'colegiada_medico' and not h.opera then
      raise exception '% solo asiste: no tiene médicos que programen', h.nombre using errcode = '22023';
    end if;
  elsif p_servicio_hospital is not null then
    raise exception 'El servicio del hospital es solo de la colegiada' using errcode = '22023';
  end if;
  pp := app.prehash_partes(p_prehash);

  perform pg_advisory_xact_lock(hashtextextended('solicitudes_acceso:' || i.servicio_id::text, 0));
  if exists (select from privado.solicitudes_acceso x
              where x.servicio_id = i.servicio_id and x.equipo = p_equipo and x.estado = 'pendiente') then
    return 'ya_pendiente';
  end if;
  if not app.registrar_intento('registro_equipo:' || i.unidad_id::text || ':' || i.servicio_id::text || ':'
                               || encode(p_equipo, 'hex'), 3, interval '1 day') then
    return 'demasiadas';
  end if;
  if (select count(*) from privado.solicitudes_acceso x
       where x.servicio_id = i.servicio_id and x.unidad_id = i.unidad_id and x.estado = 'pendiente') >= 30 then
    return 'lleno';
  end if;
  if exists (select from public.personal x where x.id = p_id)
     or exists (select from privado.solicitudes_acceso x where x.id = p_id) then
    raise exception 'Solicitud inválida' using errcode = '22023';
  end if;
  insert into privado.solicitudes_acceso
    (id, unidad_id, servicio_id, invitacion_id, nombre, nombre_buscable, categoria, grado, rotante,
     servicio_hospital_id, pin_hash, pimienta_version, equipo)
  values (p_id, i.unidad_id, i.servicio_id, i.id, v_nombre, app.nombre_normalizado(v_nombre),
          p_categoria, v_grado, v_rotante, h.id, crypt(pp.vigente, gen_salt('bf', 10)), pp.version,
          p_equipo);
  perform app.registrar_evento_acceso(i.servicio_id, 'solicitud_recibida', null, null,
    case p_categoria when 'residente' then 'residente' when 'medico_base' then 'médico de base'
                     when 'colegiada_medico' then 'médico de la colegiada'
                     else 'asistente de la colegiada' end || ' · por el enlace');
  return 'recibida';
end $$;

-- ── 4. El estado en el teléfono de quien pidió ─────────────────────────────────
create or replace function app.estado_de_mi_solicitud(p_codigo text, p_equipo bytea)
returns table (estado text, nombre text, categoria text, grado text, rotante boolean,
               creada_en timestamptz, resuelta_en timestamptz, persona uuid, persona_tipo text,
               persona_detalle text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  i privado.invitaciones_registro;
begin
  select x.* into i from privado.invitaciones_registro x
   where x.codigo = lower(btrim(coalesce(p_codigo, '')));
  if i.id is null or p_equipo is null or octet_length(p_equipo) <> 32 then
    return;
  end if;
  return query
    select s.estado, s.nombre, s.categoria, s.grado, s.rotante, s.creada_en, s.resuelta_en,
           p.id, p.tipo::text,
           case when p.id is null then null
                when p.tipo in ('colegiada_medico', 'colegiada_asistente')
                then concat_ws(' · ', 'Colegiada', c.servicio_origen_nombre)
                else concat_ws(' · ', sv.nombre, app.detalle_persona(p.id)) end
      from privado.solicitudes_acceso s
      -- La de la colegiada vive en el anfitrión: misma unidad, otro servicio.
      left join public.personal p
        on s.estado = 'autorizada' and p.id = s.personal_id and p.activo and p.unidad_id = s.unidad_id
       and (p.servicio_id = s.servicio_id or p.servicio_id = app.anfitrion_de(s.unidad_id))
      left join public.servicios sv on sv.id = p.servicio_id
      left join public.colegiada_miembros c on c.personal_id = p.id and c.servicio_id = p.servicio_id
     where s.servicio_id = i.servicio_id and s.unidad_id = i.unidad_id
       and s.equipo = p_equipo and s.nombre is not null
     order by s.creada_en desc, s.id
     limit 1;
end $$;

-- ── 5. La bandeja de la jefatura (con la colegiada) ───────────────────────────
-- Interna: el renglón de la bandeja (la jefatura y el moderador leen lo mismo).
create or replace function app.renglones_de_solicitudes(p_unidad uuid, p_servicio uuid, p_solo_colegiada boolean)
returns table (id uuid, nombre text, categoria text, grado text, rotante boolean, estado text,
               creada_en timestamptz, resuelta_en timestamptz,
               parecido_nombre text, parecido_tipo text, parecido_desde timestamptz,
               parecido_es_solicitud boolean, servicio_hospital text)
language sql stable security definer set search_path = pg_catalog, public, extensions, pg_temp as $$
  select s.id, s.nombre, s.categoria, s.grado, s.rotante, s.estado, s.creada_en, s.resuelta_en,
         coalesce(pa.nombre_completo, so.nombre), pa.tipo, pa.desde,
         pa.nombre_completo is null and so.nombre is not null,
         h.nombre
    from privado.solicitudes_acceso s
    left join public.servicios_hospital h on h.id = s.servicio_hospital_id and h.unidad_id = s.unidad_id
    left join lateral (
      select p.nombre_completo, p.tipo::text as tipo,
             coalesce((select min(d.creado_en) from public.sesiones_dispositivo d
                        where d.personal_declarado_id = p.id and d.servicio_id = p.servicio_id),
                      p.creado_en) as desde
        from public.personal p
       where s.estado = 'pendiente' and p.unidad_id = p_unidad and p.activo
         and ((p.servicio_id = s.servicio_id and p.tipo in ('jefe', 'medico_base', 'residente'))
              or (p.servicio_id = app.anfitrion_de(p_unidad)
                  and p.tipo in ('colegiada_medico', 'colegiada_asistente')))
         and similarity(app.nombre_normalizado(p.nombre_completo), s.nombre_buscable) >= 0.45
       order by similarity(app.nombre_normalizado(p.nombre_completo), s.nombre_buscable) desc, p.id
       limit 1) pa on true
    left join lateral (
      select o.nombre
        from privado.solicitudes_acceso o
       where s.estado = 'pendiente' and pa.nombre_completo is null
         and o.unidad_id = p_unidad and o.estado = 'pendiente' and o.id <> s.id
         and (o.servicio_id = s.servicio_id
              or (o.categoria in ('colegiada_medico', 'colegiada_asistente')
                  and s.categoria in ('colegiada_medico', 'colegiada_asistente')))
         and similarity(o.nombre_buscable, s.nombre_buscable) >= 0.6
       order by similarity(o.nombre_buscable, s.nombre_buscable) desc, o.creada_en, o.id
       limit 1) so on true
   where s.unidad_id = p_unidad and s.nombre is not null
     and (p_servicio is null or s.servicio_id = p_servicio)
     and (not p_solo_colegiada or s.categoria in ('colegiada_medico', 'colegiada_asistente'))
     and (s.estado = 'pendiente'
          or (s.estado = 'rechazada' and s.resuelta_en > now() - interval '30 days'))
   order by s.estado, s.creada_en desc, s.id
$$;
revoke all on function app.renglones_de_solicitudes(uuid, uuid, boolean) from public, anon, authenticated, service_role;

drop function app.solicitudes_de_mi_servicio();
create function app.solicitudes_de_mi_servicio()
returns table (id uuid, nombre text, categoria text, grado text, rotante boolean, estado text,
               creada_en timestamptz, resuelta_en timestamptz,
               parecido_nombre text, parecido_tipo text, parecido_desde timestamptz,
               parecido_es_solicitud boolean, servicio_hospital text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefatura_de_la_sesion();
begin
  return query select * from app.renglones_de_solicitudes(j.unidad_id, v_servicio, false);
end $$;

-- ── 6. Autorizar ───────────────────────────────────────────────────────────────
-- Interna: el alta de UNA solicitud ya bloqueada (pendiente, o no autorizada aún con nombre). La
-- llaman la jefatura y el moderador, que antes comprobaron que la solicitud es suya.
create or replace function app.dar_alta_solicitud(s privado.solicitudes_acceso, p_por uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_anfitrion uuid;
  h public.servicios_hospital;
begin
  if s.categoria in ('colegiada_medico', 'colegiada_asistente') then
    v_anfitrion := app.anfitrion_de(s.unidad_id);
    if v_anfitrion is null then
      raise exception 'Esa unidad no tiene colegiada' using errcode = 'P0002';
    end if;
    select x.* into h from public.servicios_hospital x
     where x.id = s.servicio_hospital_id and x.unidad_id = s.unidad_id;
    -- Como fn_alta_colegiada_en_bloque (0816): en el anfitrión, con su membresía.
    perform pg_advisory_xact_lock(hashtextextended('alta_colegiada:' || v_anfitrion::text, 0));
    insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
    values (s.id, s.unidad_id, v_anfitrion, s.categoria::public.tipo_personal, s.nombre);
    insert into public.colegiada_miembros
      (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre, referencia_externa, creado_por)
    values (s.id, s.unidad_id, v_anfitrion, s.categoria::public.tipo_personal, h.nombre, s.id::text, p_por);
    -- La ficha de Quirófano (1007), en la misma transacción.
    perform app.colegiada_ficha_de_registro(s.unidad_id, s.id, s.servicio_hospital_id, null);
    perform app.registrar_evento_acceso(v_anfitrion, 'colegiada_alta', s.id, null, s.categoria, auth.uid());
  else
    insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
    values (s.id, s.unidad_id, s.servicio_id, s.categoria::public.tipo_personal, s.nombre);
    if s.categoria = 'residente' then
      insert into public.residentes (personal_id, unidad_id, servicio_id, grado, rotante, fin_rotacion)
      values (s.id, s.unidad_id, s.servicio_id, s.grado, s.rotante, null);
    else
      insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
      values (s.id, s.unidad_id, s.servicio_id, null);
    end if;
  end if;
  if s.estado = 'pendiente' and s.pin_hash is not null then
    insert into privado.pines (personal_id, hash, version, pimienta_version, apagado_en, actualizado_en)
    values (s.id, s.pin_hash, 2, s.pimienta_version, null, now());
  end if;
  update privado.solicitudes_acceso x
     set estado = 'autorizada', resuelta_en = now(), resuelta_por = p_por, personal_id = s.id, pin_hash = null
   where x.id = s.id and x.unidad_id = s.unidad_id;
  perform app.registrar_evento_acceso(s.servicio_id, 'solicitud_autorizada', s.id, null,
    'pidió acceso con el enlace', auth.uid());
end $$;
revoke all on function app.dar_alta_solicitud(privado.solicitudes_acceso, uuid) from public, anon, authenticated, service_role;

create or replace function app.fn_autorizar_solicitudes(p_ids uuid[])
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefatura_de_la_sesion();
  s privado.solicitudes_acceso;
  n integer := 0;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 30 then
    raise exception 'De 1 a 30 solicitudes' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('agregar_personas:' || v_servicio::text, 0));
  for s in
    select x.* from privado.solicitudes_acceso x
     where x.id = any (p_ids) and x.servicio_id = v_servicio and x.unidad_id = j.unidad_id
       and x.nombre is not null
       and (x.estado = 'pendiente'
            or (x.estado = 'rechazada' and x.resuelta_en > now() - interval '30 days'))
     order by x.creada_en, x.id
       for update
  loop
    perform app.dar_alta_solicitud(s, j.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ── 7. El moderador de la colegiada ────────────────────────────────────────────
create or replace function app.solicitudes_de_mi_colegiada()
returns table (id uuid, nombre text, categoria text, grado text, rotante boolean, estado text,
               creada_en timestamptz, resuelta_en timestamptz,
               parecido_nombre text, parecido_tipo text, parecido_desde timestamptz,
               parecido_es_solicitud boolean, servicio_hospital text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
begin
  return query select * from app.renglones_de_solicitudes(m.unidad_id, null, true);
end $$;

create or replace function app.fn_autorizar_solicitudes_colegiada(p_ids uuid[])
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  s privado.solicitudes_acceso;
  n integer := 0;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 30 then
    raise exception 'De 1 a 30 solicitudes' using errcode = '22023';
  end if;
  for s in
    select x.* from privado.solicitudes_acceso x
     where x.id = any (p_ids) and x.unidad_id = m.unidad_id
       and x.categoria in ('colegiada_medico', 'colegiada_asistente') and x.nombre is not null
       and (x.estado = 'pendiente'
            or (x.estado = 'rechazada' and x.resuelta_en > now() - interval '30 days'))
     order by x.creada_en, x.id
       for update
  loop
    perform app.dar_alta_solicitud(s, m.id);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function app.fn_rechazar_solicitudes_colegiada(p_ids uuid[])
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  s record;
  n integer := 0;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 30 then
    raise exception 'De 1 a 30 solicitudes' using errcode = '22023';
  end if;
  for s in
    update privado.solicitudes_acceso x
       set estado = 'rechazada', resuelta_en = now(), resuelta_por = m.id, pin_hash = null
     where x.id = any (p_ids) and x.unidad_id = m.unidad_id and x.estado = 'pendiente'
       and x.categoria in ('colegiada_medico', 'colegiada_asistente')
    returning x.servicio_id
  loop
    perform app.registrar_evento_acceso(s.servicio_id, 'solicitud_rechazada', null, null,
      'no autorizada por el moderador de la colegiada', auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

-- ── Ejecución ──────────────────────────────────────────────────────────────────
revoke all on function app.servicios_de_registro(text) from public, anon, authenticated, service_role;
revoke all on function app.fn_registrar_solicitud(text, uuid, text, text, text, boolean, text, bytea, uuid) from public, anon, authenticated, service_role;
revoke all on function app.solicitudes_de_mi_servicio() from public, anon, authenticated, service_role;
revoke all on function app.solicitudes_de_mi_colegiada() from public, anon, authenticated, service_role;
revoke all on function app.fn_autorizar_solicitudes_colegiada(uuid[]) from public, anon, authenticated, service_role;
revoke all on function app.fn_rechazar_solicitudes_colegiada(uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.servicios_de_registro(text) to service_role;
grant execute on function app.fn_registrar_solicitud(text, uuid, text, text, text, boolean, text, bytea, uuid) to service_role;
grant execute on function app.solicitudes_de_mi_servicio() to authenticated;
grant execute on function app.solicitudes_de_mi_colegiada() to authenticated;
grant execute on function app.fn_autorizar_solicitudes_colegiada(uuid[]) to authenticated;
grant execute on function app.fn_rechazar_solicitudes_colegiada(uuid[]) to authenticated;
