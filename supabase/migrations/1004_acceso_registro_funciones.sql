-- 1004 · Acceso: registro con un enlace o un QR (primera entrega), las funciones.
-- Plan: docs/propuestas/acceso-registro-plan.md (Parte técnica). Tablas en 1003.
--
-- Del formulario público (solo el servidor, con la clave de servicio; ninguna recibe ids del
-- cliente: el servicio y la unidad salen del código de la invitación en su primera línea):
--   app.invitacion_de_codigo(text)                              [service_role]
--   app.fn_registrar_solicitud(text, uuid, text, text, text, boolean, text, bytea) [service_role]
--     El uuid lo genera el servidor (el PIN se ata a él con la pimienta); no es de nadie todavía.
--   app.estado_de_mi_solicitud(text, bytea)                     [service_role]
--   app.fn_retirar_solicitud(text, bytea)                       [service_role]
-- De la jefatura (jefe o suplente; servicio y unidad de la sesión, en la primera línea):
--   app.invitacion_de_mi_servicio()                             [authenticated]
--   app.fn_invitacion_recibir(boolean)                          [authenticated]
--   app.fn_cambiar_invitacion()                                 [authenticated] (jefe titular)
--   app.solicitudes_de_mi_servicio()                            [authenticated]
--   app.fn_autorizar_solicitudes(uuid[])                        [authenticated]
--   app.fn_rechazar_solicitudes(uuid[])                         [authenticated]
-- Tarea diaria:
--   app.mantener_registro_servicio(uuid) (interna) y app.mantener_accesos() la llama servicio por
--   servicio: vence las pendientes de más de 14 días (su PIN a nulo) y limpia nombre y teléfono de
--   las resueltas de más de 30 (update, nunca delete).
--
-- Frenos: el servidor aplica app.freno_por_ip con claves propias (registro_*), nunca las del PIN;
-- aquí, una cuenta por teléfono (app.registrar_intento, clave 'registro_equipo:<unidad>:…') y el
-- tope de 30 pendientes por servicio. Nada se escribe antes de comprobar que el código existe y
-- está encendido. El freno del PIN (0824, 0825) no se toca.

-- ── Interna: la invitación vigente de un código (sin revocadas) ────────────────
create or replace function app.invitacion_vigente_de_codigo(p_codigo text)
returns privado.invitaciones_registro
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select i.* from privado.invitaciones_registro i
    join public.servicios s on s.id = i.servicio_id and s.unidad_id = i.unidad_id and s.activo
   where i.codigo = lower(btrim(coalesce(p_codigo, ''))) and i.revocado_en is null
$$;
revoke all on function app.invitacion_vigente_de_codigo(text) from public, anon, authenticated, service_role;

-- ── Del formulario público ─────────────────────────────────────────────────────
-- El código de la URL → lo que la pantalla necesita. Sin fila si no existe o ya se cambió.
-- `hospital_codigo`: la dirección del hospital de esa unidad, para que el servidor la recuerde en
-- este equipo (la persona autorizada entra por el flujo normal). Nunca devuelve ids.
create or replace function app.invitacion_de_codigo(p_codigo text)
returns table (hospital text, servicio text, recibe boolean, lleno boolean, hospital_codigo text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  i privado.invitaciones_registro := app.invitacion_vigente_de_codigo(p_codigo);
begin
  if i.id is null then
    return;
  end if;
  return query
    select u.nombre, s.nombre, i.recibe,
           (select count(*) from privado.solicitudes_acceso x
             where x.servicio_id = i.servicio_id and x.unidad_id = i.unidad_id
               and x.estado = 'pendiente') >= 30,
           (select c.codigo from privado.codigos_hospital c
             where c.unidad_id = i.unidad_id and c.revocado_en is null)
      from public.servicios s join public.unidades u on u.id = s.unidad_id
     where s.id = i.servicio_id and s.unidad_id = i.unidad_id;
end $$;

-- Guarda la solicitud. Responde: 'recibida' (también si el nombre ya existe: nunca lo dice),
-- 'ya_pendiente' (este teléfono ya tiene una esperando), 'apagado' (código que no existe, cambiado
-- o con «Recibir solicitudes» apagado), 'lleno' (30 esperando) o 'demasiadas' (este teléfono ya
-- mandó 3 hoy). Datos mal formados: 22023.
create or replace function app.fn_registrar_solicitud(
  p_codigo text, p_id uuid, p_nombre text, p_categoria text, p_grado text, p_rotante boolean,
  p_prehash text, p_equipo bytea)
returns text
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  i privado.invitaciones_registro := app.invitacion_vigente_de_codigo(p_codigo);
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_grado text := nullif(btrim(coalesce(p_grado, '')), '');
  v_rotante boolean := coalesce(p_rotante, false);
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
  if p_categoria is null or p_categoria not in ('residente', 'medico_base') then
    raise exception 'Categoría inválida' using errcode = '22023';
  end if;
  if (p_categoria = 'residente' and not ((v_grado is not null) <> v_rotante))
     or (p_categoria = 'medico_base' and (v_grado is not null or v_rotante))
     or (v_grado is not null and v_grado not in ('R1', 'R2', 'R3', 'R4')) then
    raise exception 'Año de residencia inválido' using errcode = '22023';
  end if;
  pp := app.prehash_partes(p_prehash);

  -- Dos solicitudes del mismo servicio a la vez se forman (el tope de 30 se respeta).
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
     pin_hash, pimienta_version, equipo)
  values (p_id, i.unidad_id, i.servicio_id, i.id, v_nombre, app.nombre_normalizado(v_nombre),
          p_categoria, v_grado, v_rotante, crypt(pp.vigente, gen_salt('bf', 10)), pp.version, p_equipo);
  perform app.registrar_evento_acceso(i.servicio_id, 'solicitud_recibida', null, null,
    case p_categoria when 'residente' then 'residente' else 'médico de base' end || ' · por el enlace');
  return 'recibida';
end $$;

-- La última solicitud de ESTE teléfono en el servicio del código (también si el enlace ya se
-- cambió o se apagó: quien ya pidió sigue viendo cómo va). Sin fila si no hay o ya se limpió.
-- `persona`: solo autorizada y activa (para entrar con su nombre y su PIN, por el flujo normal).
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
           case when p.id is not null then
             concat_ws(' · ', sv.nombre, app.detalle_persona(p.id)) end
      from privado.solicitudes_acceso s
      left join public.personal p
        on s.estado = 'autorizada' and p.id = s.personal_id and p.activo
       and p.servicio_id = s.servicio_id and p.unidad_id = s.unidad_id
      left join public.servicios sv on sv.id = p.servicio_id
     where s.servicio_id = i.servicio_id and s.unidad_id = i.unidad_id
       and s.equipo = p_equipo and s.nombre is not null
     order by s.creada_en desc, s.id
     limit 1;
end $$;

-- La persona retira su solicitud pendiente (su PIN se borra). true si había una.
create or replace function app.fn_retirar_solicitud(p_codigo text, p_equipo bytea)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  i privado.invitaciones_registro;
  s privado.solicitudes_acceso;
begin
  select x.* into i from privado.invitaciones_registro x
   where x.codigo = lower(btrim(coalesce(p_codigo, '')));
  if i.id is null or p_equipo is null or octet_length(p_equipo) <> 32 then
    return false;
  end if;
  update privado.solicitudes_acceso x
     set estado = 'retirada', resuelta_en = now(), pin_hash = null
   where x.servicio_id = i.servicio_id and x.unidad_id = i.unidad_id and x.equipo = p_equipo
     and x.estado = 'pendiente'
  returning x.* into s;
  if s.id is null then
    return false;
  end if;
  perform app.registrar_evento_acceso(s.servicio_id, 'solicitud_retirada', null, null, 'la retiró quien la mandó');
  return true;
end $$;

-- ── De la jefatura ─────────────────────────────────────────────────────────────
-- Interna: el jefe (o suplente) del servicio de la sesión, o 42501.
create or replace function app.jefatura_de_la_sesion()
returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  j public.personal := app.jefe();
begin
  if v_servicio is null or v_unidad is null or j.id is null
     or j.servicio_id <> v_servicio or j.unidad_id <> v_unidad then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return j;
end $$;
revoke all on function app.jefatura_de_la_sesion() from public, anon, authenticated, service_role;

create or replace function app.invitacion_de_mi_servicio()
returns table (codigo text, recibe boolean, esperan integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefatura_de_la_sesion();
begin
  return query
    select i.codigo, i.recibe,
           (select count(*)::integer from privado.solicitudes_acceso x
             where x.servicio_id = v_servicio and x.unidad_id = j.unidad_id and x.estado = 'pendiente')
      from privado.invitaciones_registro i
     where i.servicio_id = v_servicio and i.unidad_id = j.unidad_id and i.revocado_en is null;
end $$;

-- «Recibir solicitudes»: enciende o apaga el enlace vigente (el mismo enlace y el mismo cartel).
create or replace function app.fn_invitacion_recibir(p_recibe boolean)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefatura_de_la_sesion();
  n integer;
begin
  if p_recibe is null then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  update privado.invitaciones_registro i set recibe = p_recibe
   where i.servicio_id = v_servicio and i.unidad_id = j.unidad_id and i.revocado_en is null
     and i.recibe <> p_recibe;
  get diagnostics n = row_count;
  if n > 0 then
    perform app.registrar_evento_acceso(v_servicio,
      case when p_recibe then 'invitacion_encendida' else 'invitacion_apagada' end, j.id, null, null, auth.uid());
  end if;
  return p_recibe;
end $$;

-- «Cambiar enlace…»: solo el jefe titular. Revoca el vigente y crea otro al azar, que conserva el
-- interruptor. Las solicitudes que ya llegaron se quedan. Uno por servicio cada 24 h (55000).
create or replace function app.fn_cambiar_invitacion()
returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefatura_de_la_sesion();
  v_recibe boolean;
  v_codigo text;
begin
  if j.tipo <> 'jefe' then
    raise exception 'Solo el jefe titular del servicio' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('invitacion_registro:' || v_servicio::text, 0));
  if exists (select from public.eventos_acceso e
              where e.servicio_id = v_servicio and e.tipo = 'invitacion_cambiada'
                and e.ocurrido_en > now() - interval '24 hours') then
    raise exception 'El enlace ya se cambió en las últimas 24 horas' using errcode = '55000',
      hint = to_char(((select max(e.ocurrido_en) from public.eventos_acceso e
                        where e.servicio_id = v_servicio and e.tipo = 'invitacion_cambiada')
                      + interval '24 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  end if;
  set constraints privado.invitacion_registro_siempre deferred;
  update privado.invitaciones_registro i set revocado_en = now()
   where i.servicio_id = v_servicio and i.unidad_id = j.unidad_id and i.revocado_en is null
  returning i.recibe into v_recibe;
  v_codigo := app.crear_invitacion_registro(v_servicio, j.id);
  update privado.invitaciones_registro i set recibe = coalesce(v_recibe, true)
   where i.servicio_id = v_servicio and i.revocado_en is null;
  perform app.registrar_evento_acceso(v_servicio, 'invitacion_cambiada', j.id, null,
    'el enlace anterior dejó de servir', auth.uid());
  return v_codigo;
end $$;

-- La bandeja: pendientes (todas) y no autorizadas de los últimos 30 días, del servicio de la
-- sesión. Para cada pendiente, a quién se parece (sin acentos ni mayúsculas): la persona activa
-- del servicio más parecida o, si no hay, otra solicitud pendiente.
create or replace function app.solicitudes_de_mi_servicio()
returns table (id uuid, nombre text, categoria text, grado text, rotante boolean, estado text,
               creada_en timestamptz, resuelta_en timestamptz,
               parecido_nombre text, parecido_tipo text, parecido_desde timestamptz,
               parecido_es_solicitud boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, extensions, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefatura_de_la_sesion();
begin
  return query
    select s.id, s.nombre, s.categoria, s.grado, s.rotante, s.estado, s.creada_en, s.resuelta_en,
           coalesce(pa.nombre_completo, so.nombre),
           pa.tipo,
           pa.desde,
           pa.nombre_completo is null and so.nombre is not null
      from privado.solicitudes_acceso s
      left join lateral (
        select p.nombre_completo, p.tipo::text as tipo,
               coalesce((select min(d.creado_en) from public.sesiones_dispositivo d
                          where d.personal_declarado_id = p.id and d.servicio_id = v_servicio),
                        p.creado_en) as desde
          from public.personal p
         where s.estado = 'pendiente'
           and p.servicio_id = v_servicio and p.unidad_id = j.unidad_id and p.activo
           and p.tipo in ('jefe', 'medico_base', 'residente')
           and similarity(app.nombre_normalizado(p.nombre_completo), s.nombre_buscable) >= 0.45
         order by similarity(app.nombre_normalizado(p.nombre_completo), s.nombre_buscable) desc, p.id
         limit 1) pa on true
      left join lateral (
        select o.nombre
          from privado.solicitudes_acceso o
         where s.estado = 'pendiente' and pa.nombre_completo is null
           and o.servicio_id = v_servicio and o.unidad_id = j.unidad_id and o.estado = 'pendiente'
           and o.id <> s.id and similarity(o.nombre_buscable, s.nombre_buscable) >= 0.6
         order by similarity(o.nombre_buscable, s.nombre_buscable) desc, o.creada_en, o.id
         limit 1) so on true
     where s.servicio_id = v_servicio and s.unidad_id = j.unidad_id and s.nombre is not null
       and (s.estado = 'pendiente'
            or (s.estado = 'rechazada' and s.resuelta_en > now() - interval '30 days'))
     order by s.estado, s.creada_en desc, s.id;
end $$;

-- Autorizar: el mismo alta que «Agregar personas» (0816) con personal.id = solicitud.id y su PIN
-- ya creado (pasa a privado.pines tal cual: sirve con el flujo normal de nombre + PIN). Solo ids
-- de solicitudes pendientes (o no autorizadas aún con nombre: «Autorizar de todos modos», ya sin
-- PIN) del servicio de la sesión; lo ya resuelto o ajeno se salta. Devuelve cuántas autorizó.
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
  -- En fila con «Agregar personas» del mismo servicio.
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
    insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
    values (s.id, s.unidad_id, s.servicio_id, s.categoria::public.tipo_personal, s.nombre);
    if s.categoria = 'residente' then
      insert into public.residentes (personal_id, unidad_id, servicio_id, grado, rotante, fin_rotacion)
      values (s.id, s.unidad_id, s.servicio_id, s.grado, s.rotante, null);
    else
      insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
      values (s.id, s.unidad_id, s.servicio_id, null);
    end if;
    if s.estado = 'pendiente' and s.pin_hash is not null then
      insert into privado.pines (personal_id, hash, version, pimienta_version, apagado_en, actualizado_en)
      values (s.id, s.pin_hash, 2, s.pimienta_version, null, now());
    end if;
    update privado.solicitudes_acceso x
       set estado = 'autorizada', resuelta_en = now(), resuelta_por = j.id, personal_id = s.id,
           pin_hash = null
     where x.id = s.id;
    perform app.registrar_evento_acceso(v_servicio, 'solicitud_autorizada', s.id, null,
      'pidió acceso con el enlace', auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

-- No autorizar: su PIN se borra en ese momento; el nombre se limpia a los 30 días.
create or replace function app.fn_rechazar_solicitudes(p_ids uuid[])
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefatura_de_la_sesion();
  n integer;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 30 then
    raise exception 'De 1 a 30 solicitudes' using errcode = '22023';
  end if;
  update privado.solicitudes_acceso x
     set estado = 'rechazada', resuelta_en = now(), resuelta_por = j.id, pin_hash = null
   where x.id = any (p_ids) and x.servicio_id = v_servicio and x.unidad_id = j.unidad_id
     and x.estado = 'pendiente';
  get diagnostics n = row_count;
  if n > 0 then
    perform app.registrar_evento_acceso(v_servicio, 'solicitud_rechazada', null, null,
      format('%s no autorizada(s)', n), auth.uid());
  end if;
  return n;
end $$;

-- ── Tarea diaria ───────────────────────────────────────────────────────────────
create or replace function app.mantener_registro_servicio(p_servicio uuid)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_vencidas integer;
  v_limpias integer;
begin
  update privado.solicitudes_acceso x
     set estado = 'vencida', resuelta_en = now(), pin_hash = null
   where x.servicio_id = p_servicio and x.estado = 'pendiente'
     and x.creada_en < now() - interval '14 days';
  get diagnostics v_vencidas = row_count;
  if v_vencidas > 0 then
    perform app.registrar_evento_acceso(p_servicio, 'solicitud_vencida', null, null,
      format('%s sin respuesta en 14 días', v_vencidas));
  end if;
  update privado.solicitudes_acceso x
     set nombre = null, nombre_buscable = null, equipo = null, pin_hash = null, limpiada_en = now()
   where x.servicio_id = p_servicio and x.estado <> 'pendiente' and x.limpiada_en is null
     and x.resuelta_en < now() - interval '30 days';
  get diagnostics v_limpias = row_count;
  return v_vencidas + v_limpias;
end $$;
revoke all on function app.mantener_registro_servicio(uuid) from public, anon, authenticated, service_role;

-- Parte de 0801: además, el registro de cada servicio (aparte, sin sumar a las sesiones cerradas).
create or replace function app.mantener_accesos()
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
  n integer := 0;
begin
  for v in select x.id from public.servicios x order by x.id loop
    begin
      n := n + app.mantener_accesos_servicio(v.id);
    exception when others then
      raise warning 'Mantenimiento de accesos del servicio %: % (%)', v.id, sqlerrm, sqlstate;
    end;
    begin
      perform app.mantener_registro_servicio(v.id);
    exception when others then
      raise warning 'Mantenimiento del registro del servicio %: % (%)', v.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;

-- ── Ejecución ──────────────────────────────────────────────────────────────────
revoke all on function app.invitacion_de_codigo(text) from public, anon, authenticated, service_role;
revoke all on function app.fn_registrar_solicitud(text, uuid, text, text, text, boolean, text, bytea) from public, anon, authenticated, service_role;
revoke all on function app.estado_de_mi_solicitud(text, bytea) from public, anon, authenticated, service_role;
revoke all on function app.fn_retirar_solicitud(text, bytea) from public, anon, authenticated, service_role;
revoke all on function app.invitacion_de_mi_servicio() from public, anon, authenticated, service_role;
revoke all on function app.fn_invitacion_recibir(boolean) from public, anon, authenticated, service_role;
revoke all on function app.fn_cambiar_invitacion() from public, anon, authenticated, service_role;
revoke all on function app.solicitudes_de_mi_servicio() from public, anon, authenticated, service_role;
revoke all on function app.fn_autorizar_solicitudes(uuid[]) from public, anon, authenticated, service_role;
revoke all on function app.fn_rechazar_solicitudes(uuid[]) from public, anon, authenticated, service_role;
revoke all on function app.mantener_accesos() from public, anon, authenticated, service_role;
grant execute on function app.invitacion_de_codigo(text) to service_role;
grant execute on function app.fn_registrar_solicitud(text, uuid, text, text, text, boolean, text, bytea) to service_role;
grant execute on function app.estado_de_mi_solicitud(text, bytea) to service_role;
grant execute on function app.fn_retirar_solicitud(text, bytea) to service_role;
grant execute on function app.invitacion_de_mi_servicio() to authenticated;
grant execute on function app.fn_invitacion_recibir(boolean) to authenticated;
grant execute on function app.fn_cambiar_invitacion() to authenticated;
grant execute on function app.solicitudes_de_mi_servicio() to authenticated;
grant execute on function app.fn_autorizar_solicitudes(uuid[]) to authenticated;
grant execute on function app.fn_rechazar_solicitudes(uuid[]) to authenticated;
grant execute on function app.mantener_accesos() to service_role;
