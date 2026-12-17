-- 1007 · Quirófano, colegiada (E4H): dos decisiones del jefe (16-dic-2026).
--
-- 1. Sin solicitudes duplicadas. Tras el cierre, el jefe o su suplente de un servicio de Argus piden
--    «agregar» a un paciente de su cola de consulta externa (app.fn_solicitar_cambio, 0988, con
--    `propuesta.cirugia_id`). Esa cirugía no se puede pedir otra vez mientras su solicitud siga
--    pendiente: lo impide un índice único parcial por unidad y cirugía. fn_solicitar_cambio no
--    cambia: su `unique_violation` ya responde «Esa cirugía ya tiene una solicitud por resolver»
--    (P0001, hint 'repetida'). Aprobada o rechazada, la regla se suelta (rechazada → se vuelve a pedir).
--    Si ya hubiera duplicadas pendientes (antes nada lo impedía), queda la primera y las demás se
--    rechazan («otro», «Solicitud repetida») a nombre de quien cerró la colegiada.
-- 2. Respetar el enlace apagado. Cerrar la colegiada creaba el enlace público aunque el moderador
--    lo hubiera apagado para ese ciclo. El modelo ya lo distingue (0993: apagar no borra, deja
--    `apagado_en`): «apagado por el moderador» = el ciclo tuvo enlace y ninguno sigue vigente; «aún
--    no creado» = el ciclo nunca tuvo enlace.
--     · app.colegiada_enlace_json suma `apagado` (boolean); el resto de su cuerpo, igual.
--     · app.fn_enlace_publico suma la acción 'al_cerrar': crea el enlace solo si el ciclo nunca
--       tuvo uno (si ya hay uno vigente, ese; si se apagó, nada). El resto de su cuerpo, igual.
--    El moderador lo vuelve a encender con 'crear', como siempre.
-- 3. Dos piezas para el autorregistro de la colegiada de Acceso (Quirófano solo las crea y prueba):
--     · app.colegiada_ficha_de_registro(p_unidad uuid, p_personal uuid, p_servicio_hospital_id uuid,
--         p_cargo text) → uuid (id de la ficha). Crea o actualiza la ficha de la persona en
--         public.colegiada_personas con los auxiliares de 0991. Sin grant a nadie.
--     · app.colegiada_servicios_del_hospital(p_unidad uuid) → table (id uuid, nombre text,
--         abreviatura text). Solo service_role.

-- ── 1. Una solicitud de «agregar» pendiente por cirugía de la cola ─────────────────────────────
with dup as (
  select s.id, s.unidad_id, s.ciclo_id, s.solicitada_por,
         row_number() over (partition by s.unidad_id, s.propuesta ->> 'cirugia_id'
                            order by s.solicitada_en, s.id) as n
    from public.colegiada_solicitudes_cambio s
   where s.estado = 'pendiente' and s.tipo = 'agregar' and s.propuesta ? 'cirugia_id'
)
update public.colegiada_solicitudes_cambio x
   set estado = 'rechazada', rechazo = 'otro', rechazo_texto = 'Solicitud repetida',
       resuelta_en = now(),
       resuelta_por = coalesce((select c.cerrada_por from public.colegiada_ciclos c
                                 where c.id = dup.ciclo_id and c.unidad_id = dup.unidad_id), dup.solicitada_por)
  from dup
 where x.id = dup.id and x.unidad_id = dup.unidad_id and dup.n > 1;

create unique index colegiada_solicitudes_agregar_pendiente
  on public.colegiada_solicitudes_cambio (unidad_id, (propuesta ->> 'cirugia_id'))
  where estado = 'pendiente' and tipo = 'agregar' and propuesta ? 'cirugia_id';

-- ── 2. El enlace: «apagado» y la acción del cierre ─────────────────────────────────────────────
create or replace function app.colegiada_enlace_json(p_unidad uuid, c public.colegiada_ciclos) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'ciclo_id', c.id, 'cerrada', c.cerrada_en is not null,
    'caducado', app.colegiada_enlace_caduca(c) <= now(),
    'caduca_en', app.colegiada_enlace_caduca(c),
    'envio_automatico', coalesce((select q.enlace_envio_automatico from public.quirofano_unidad q
                                   where q.unidad_id = p_unidad), true),
    'destinatarios', jsonb_array_length(app.colegiada_destinatarios_enlace(p_unidad)),
    -- 1007: el moderador lo apagó (hubo enlace y ninguno sigue vigente).
    'apagado', exists (select from privado.colegiada_enlaces e
                        where e.unidad_id = p_unidad and e.ciclo_id = c.id)
               and not exists (select from privado.colegiada_enlaces e
                                where e.unidad_id = p_unidad and e.ciclo_id = c.id and e.apagado_en is null),
    'enlace', (select jsonb_build_object('id', e.id, 'version_clave', e.version_clave, 'creado_en', e.creado_en,
                                         'caduca_en', e.caduca_en)
                 from privado.colegiada_enlaces e
                where e.unidad_id = p_unidad and e.ciclo_id = c.id and e.apagado_en is null
                  and e.caduca_en > now()))
$$;
revoke all on function app.colegiada_enlace_json(uuid, public.colegiada_ciclos) from public, anon, authenticated, service_role;

create or replace function app.fn_enlace_publico(p_accion text, p_ciclo uuid, p_id uuid default null,
                                                 p_hash bytea default null, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  c public.colegiada_ciclos;
  v_vigente uuid;
  v_apagado boolean;
begin
  if p_accion is null or p_accion not in ('crear', 'cambiar', 'apagar', 'al_cerrar') then
    raise exception 'Acción inválida' using errcode = '22023';
  end if;
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = m.unidad_id for update;
  if c.id is null then
    raise exception 'Esa colegiada no existe' using errcode = 'P0002';
  end if;
  select e.id into v_vigente from privado.colegiada_enlaces e
   where e.unidad_id = m.unidad_id and e.ciclo_id = c.id and e.apagado_en is null
     for update;
  -- 1007: al cerrar la colegiada, el enlace que el moderador apagó sigue apagado.
  if p_accion = 'al_cerrar' then
    v_apagado := v_vigente is null and exists (select from privado.colegiada_enlaces e
                                                where e.unidad_id = m.unidad_id and e.ciclo_id = c.id);
    if v_apagado then
      return app.colegiada_enlace_json(m.unidad_id, c);
    end if;
    p_accion := 'crear';
  end if;
  if p_accion in ('apagar', 'cambiar') and v_vigente is not null then
    update privado.colegiada_enlaces set apagado_en = now(), apagado_por = m.id
     where id = v_vigente and unidad_id = m.unidad_id;
  end if;
  if p_accion = 'cambiar' or (p_accion = 'crear' and v_vigente is null) then
    if app.colegiada_enlace_caduca(c) <= now() then
      raise exception 'La semana de esa colegiada ya terminó' using errcode = 'P0001';
    end if;
    if p_id is null or p_hash is null or length(p_hash) <> 32 or p_version is null
       or p_version not between 1 and 32767 then
      raise exception 'Enlace inválido' using errcode = '22023';
    end if;
    insert into privado.colegiada_enlaces (id, unidad_id, servicio_id, ciclo_id, token_hash, version_clave,
                                           creado_por, caduca_en)
    values (p_id, m.unidad_id, c.servicio_id, c.id, p_hash, p_version, m.id, app.colegiada_enlace_caduca(c));
  end if;
  return app.colegiada_enlace_json(m.unidad_id, c);
end $$;
revoke all on function app.fn_enlace_publico(text, uuid, uuid, bytea, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_enlace_publico(text, uuid, uuid, bytea, integer) to authenticated;

-- ── 3. Autorregistro de la colegiada (piezas para Acceso) ──────────────────────────────────────
-- EXCEPCIÓN a «la unidad nunca viene del cliente»: aquí la unidad (y la persona) llegan como
-- parámetros porque esta función NO se concede a nadie (ni authenticated, ni anon, ni service_role):
-- solo la llama una función security definer de Acceso que ya comprobó la sesión de quien se
-- registra y SU unidad. El cliente nunca la alcanza. Las reglas son las de
-- app.fn_guardar_persona_colegiada (0991), con sus mismos auxiliares:
--   · la persona es de la colegiada de ESA unidad (activa; médico o asistente; los moderadores
--     no se registran solos): app.colegiada_persona_del_panel;
--   · el servicio es uno vivo del hospital de ESA unidad: app.colegiada_servicio_hospital;
--   · un servicio que solo asiste no tiene médicos que programen;
--   · el cargo se limpia con app.cargo_colegiada.
-- Lo que también sabe Acceso (nombre, grupo, servicio de origen) lo pone Acceso en su registro:
-- app.fn_cambiar_datos_colegiada pide moderador y aquí no se llama. Correo, Telegram y envío no se
-- tocan (los pone el moderador). Devuelve el id de la ficha.
create or replace function app.colegiada_ficha_de_registro(p_unidad uuid, p_personal uuid,
                                                          p_servicio_hospital_id uuid, p_cargo text)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_anfitrion uuid := app.anfitrion_de(p_unidad);
  q record;
  f public.colegiada_personas;
  h public.servicios_hospital;
  v_cargo text;
begin
  if p_unidad is null or v_anfitrion is null then
    raise exception 'Esa unidad no tiene colegiada' using errcode = 'P0002';
  end if;
  select * into q from app.colegiada_persona_del_panel(p_unidad, p_personal);
  if (q.persona).id is null or q.papel not in ('medico', 'asistente') then
    raise exception 'Esa persona no es de la colegiada de esa unidad' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('colegiada_persona:' || p_unidad::text || ':' || p_personal::text, 0));
  h := app.colegiada_servicio_hospital(p_unidad, p_servicio_hospital_id, 'Registro: ');
  if q.papel = 'medico' and not h.opera then
    raise exception '% solo asiste: no tiene médicos que programen', h.nombre using errcode = '22023';
  end if;
  v_cargo := app.cargo_colegiada(p_cargo, '');
  select * into f from public.colegiada_personas x
   where x.unidad_id = p_unidad and x.personal_id = p_personal for update;
  if f.id is null then
    insert into public.colegiada_personas
      (id, unidad_id, servicio_id, personal_id, personal_servicio_id, cargo, servicio_hospital_id, creado_por)
    values (coalesce((select case when c.referencia_externa ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                  then c.referencia_externa::uuid end
                        from public.colegiada_miembros c
                       where c.personal_id = p_personal and c.unidad_id = p_unidad
                         and c.servicio_id = v_anfitrion
                         and not exists (select from public.colegiada_personas y
                                          where y.id::text = c.referencia_externa)), gen_random_uuid()),
            p_unidad, v_anfitrion, p_personal, (q.persona).servicio_id, v_cargo, h.id, null)
    returning * into f;
  else
    update public.colegiada_personas x
       set cargo = v_cargo, servicio_hospital_id = h.id, personal_servicio_id = (q.persona).servicio_id,
           baja_en = null, baja_por = null
     where x.id = f.id and x.unidad_id = p_unidad
       and (x.cargo, x.servicio_hospital_id, x.baja_en) is distinct from (v_cargo, h.id, null::timestamptz);
  end if;
  return f.id;
end $$;
revoke all on function app.colegiada_ficha_de_registro(uuid, uuid, uuid, text) from public, anon, authenticated, service_role;

-- La lista cerrada de servicios del hospital de una unidad (la misma que ofrece el editor de
-- Personas: vivos, de la unidad), por nombre. La llama el servidor de Acceso con la clave de
-- servicio después de validar el código de un enlace público de registro (de ahí sale la unidad).
create or replace function app.colegiada_servicios_del_hospital(p_unidad uuid)
returns table (id uuid, nombre text, abreviatura text)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select h.id, h.nombre, h.abreviatura
    from public.servicios_hospital h
   where h.unidad_id = p_unidad and h.quitado_en is null
   order by h.nombre, h.id
$$;
revoke all on function app.colegiada_servicios_del_hospital(uuid) from public, anon, authenticated, service_role;
grant execute on function app.colegiada_servicios_del_hospital(uuid) to service_role;
