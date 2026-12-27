-- 1600 · Acceso: al registrarse, el residente dice su grado (R1 a R8) aparte de si es rotante; al autorizarlo, Jefatura le
-- da su guardia (o la deja para después) y, si es rotante, el periodo de su rotación.
-- Origen: PEDIDO 2026-12-27-120, cuarta vuelta aprobada por Ángel el 27-dic; docs/estado/modulos/acceso.md.
--
-- · residentes.inicio_rotacion: el primer día del periodo. Lo que ya existe queda como está, sin primer día.
-- · solicitudes_acceso: grado R1 a R8, también para el rotante. Las que ya esperan sin grado siguen valiendo.
-- · fn_autorizar_residente: un residente a la vez, con su grado, su guardia y su periodo. La guardia vale desde las 07:00
--   siguientes o, si su rotación empieza después, desde su primer día. fn_autorizar_solicitudes ya no autoriza residentes.
--
-- Varias unidades: la unidad y el servicio salen de la sesión; una solicitud o una guardia ajena no existe.

-- ── 1. El primer día de la rotación ────────────────────────────────────────────
alter table public.residentes add column inicio_rotacion date;
comment on column public.residentes.inicio_rotacion is
  'Primer día de la rotación (1600). Null: de planta, o rotante de antes, cuando solo se guardaba el último día.';
alter table public.residentes add constraint residentes_inicio_antes_del_fin
  check (inicio_rotacion is null or coalesce(fin_rotacion >= inicio_rotacion, false));

-- Quien cambia solo el último día (app.fn_cambiar_rotacion) no se topa con un primer día que ya no le corresponde.
create function app.rotacion_sin_inicio_suelto() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if new.inicio_rotacion is not distinct from old.inicio_rotacion
     and (new.fin_rotacion is null or new.fin_rotacion < new.inicio_rotacion) then
    new.inicio_rotacion := null;
  end if;
  return new;
end $$;
revoke all on function app.rotacion_sin_inicio_suelto() from public, anon, authenticated, service_role;
create trigger residentes_inicio_suelto before update of rotante, fin_rotacion on public.residentes
  for each row when (old.inicio_rotacion is not null) execute function app.rotacion_sin_inicio_suelto();

-- ── 2. El grado en la solicitud ────────────────────────────────────────────────
alter table privado.solicitudes_acceso drop constraint solicitudes_acceso_grado_check;
alter table privado.solicitudes_acceso add constraint solicitudes_acceso_grado_check check (grado ~ '^R[1-8]$');
alter table privado.solicitudes_acceso drop constraint solicitudes_acceso_dato_extra;
alter table privado.solicitudes_acceso add constraint solicitudes_acceso_dato_extra check (
  (categoria = 'residente' and (grado is not null or rotante) and servicio_hospital_id is null)
  or (categoria = 'medico_base' and grado is null and not rotante and servicio_hospital_id is null)
  or (categoria in ('colegiada_medico', 'colegiada_asistente') and grado is null and not rotante
      and servicio_hospital_id is not null));

create or replace function app.fn_registrar_solicitud(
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
  -- Un rotante sin grado solo llega de una página abierta antes de esta versión: Jefatura lo elige al autorizar.
  if (p_categoria = 'residente' and v_grado is null and not v_rotante)
     or (p_categoria <> 'residente' and (v_grado is not null or v_rotante))
     or v_grado !~ '^R[1-8]$' then
    raise exception 'Grado de residencia inválido' using errcode = '22023';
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

-- ── 3. Autorizar a un residente ────────────────────────────────────────────────
create function app.fn_autorizar_residente(
  p_id uuid, p_grado text, p_guardia uuid default null, p_inicio date default null, p_fin date default null,
  p_visto jsonb default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefatura_de_la_sesion();
  v_comparar boolean;
  s privado.solicitudes_acceso;
begin
  v_comparar := app.solicitudes_por_comparar(v_servicio, array[p_id], p_visto);
  perform pg_advisory_xact_lock(hashtextextended('agregar_personas:' || v_servicio::text, 0));
  select x.* into s from privado.solicitudes_acceso x
   where x.id = p_id and x.servicio_id = v_servicio and x.unidad_id = j.unidad_id and x.categoria = 'residente'
     for update;
  if s.id is null then
    return 0;
  end if;
  if v_comparar and s.estado <> p_visto ->> p_id::text then
    -- Ya autorizada igual (mismo grado, periodo y guardia): cuenta como hecha. Si no, se dice quién la resolvió.
    if s.estado = 'autorizada' and exists (
      select from public.residentes r
        join public.personal p on p.id = r.personal_id and p.servicio_id = v_servicio and p.activo
        left join lateral (select g.guardia_id from public.guardia_asignaciones g
                            where g.residente_id = r.personal_id and g.servicio_id = v_servicio and g.anulado_en is null
                            order by g.desde desc limit 1) a on true
       where r.personal_id = s.personal_id and r.servicio_id = v_servicio
         and (r.grado, r.inicio_rotacion, r.fin_rotacion, a.guardia_id)
             is not distinct from (p_grado, p_inicio, p_fin, p_guardia)) then
      return 1;
    end if;
    perform app.avisar_solicitudes(jsonb_build_array(app.solicitud_como_esta(s, j.id)));
  end if;
  if s.nombre is null
     or not (s.estado = 'pendiente' or (s.estado = 'rechazada' and s.resuelta_en > now() - interval '30 days')) then
    return 0;
  end if;

  if p_grado is null or p_grado !~ '^R[1-8]$' then
    raise exception 'Elige el grado del residente' using errcode = '22023', hint = 'falta_grado';
  end if;
  if s.rotante and (p_inicio is null or p_fin is null or p_fin < p_inicio
                    or p_fin < app.hoy_del_servicio(v_servicio)) then
    raise exception 'El periodo de la rotación no es válido' using errcode = '22023', hint = 'periodo';
  end if;
  if not s.rotante and (p_inicio is not null or p_fin is not null) then
    raise exception 'Solo un rotante lleva periodo' using errcode = '22023', hint = 'periodo';
  end if;
  if p_guardia is not null and not exists (select from public.guardias g
                                            where g.id = p_guardia and g.servicio_id = v_servicio and g.activa) then
    raise exception 'Elige una guardia activa del servicio' using errcode = '22023', hint = 'guardia';
  end if;

  s.grado := p_grado;
  perform app.dar_alta_solicitud(s, j.id);
  if s.rotante then
    update public.residentes r set inicio_rotacion = p_inicio, fin_rotacion = p_fin
     where r.personal_id = s.id and r.servicio_id = v_servicio;
  end if;
  if p_guardia is not null then
    insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
    values (s.unidad_id, v_servicio, s.id, p_guardia,
            greatest(app.dia_de_guardia_de(v_servicio, now()) + 1, p_inicio));
  end if;
  return 1;
end $$;
comment on function app.fn_autorizar_residente(uuid, text, uuid, date, date, jsonb) is
  'guardado: compara el estado de la solicitud con el que vio la persona (p_visto) y avisa con PT409';
revoke all on function app.fn_autorizar_residente(uuid, text, uuid, date, date, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_autorizar_residente(uuid, text, uuid, date, date, jsonb) to authenticated;

-- «Autorizar a los de base» y la colegiada siguen aquí; un residente ya no (como en 1321, salvo esa comprobación).
create or replace function app.fn_autorizar_solicitudes(p_ids uuid[], p_visto jsonb default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefatura_de_la_sesion();
  v_comparar boolean;
  v_cambiadas jsonb := '[]';
  s privado.solicitudes_acceso;
  n integer := 0;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 30 then
    raise exception 'De 1 a 30 solicitudes' using errcode = '22023';
  end if;
  v_comparar := app.solicitudes_por_comparar(v_servicio, p_ids, p_visto);
  perform pg_advisory_xact_lock(hashtextextended('agregar_personas:' || v_servicio::text, 0));
  for s in
    select x.* from privado.solicitudes_acceso x
     where x.id = any (p_ids) and x.servicio_id = v_servicio and x.unidad_id = j.unidad_id
     order by x.creada_en, x.id
       for update
  loop
    if v_comparar and s.estado = 'autorizada' then
      n := n + 1;
    elsif v_comparar and s.estado <> p_visto ->> s.id::text then
      v_cambiadas := v_cambiadas || app.solicitud_como_esta(s, j.id);
    elsif s.nombre is not null
          and (s.estado = 'pendiente' or (s.estado = 'rechazada' and s.resuelta_en > now() - interval '30 days')) then
      if s.categoria = 'residente' then
        raise exception 'A los residentes se les autoriza uno por uno, con su guardia'
          using errcode = '22023', hint = 'residente_con_guardia';
      end if;
      perform app.dar_alta_solicitud(s, j.id);
      n := n + 1;
    end if;
  end loop;
  if n = 0 and v_cambiadas <> '[]' then
    perform app.avisar_solicitudes(v_cambiadas);
  end if;
  return n;
end $$;
