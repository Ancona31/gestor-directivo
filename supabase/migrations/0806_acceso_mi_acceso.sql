-- 0806 · Acceso, «Mi acceso» de cada usuario (plan técnico docs/propuestas/acceso-plan-tecnico.md
-- §2 «Mi acceso» y tanda 3 J; especificación docs/especificacion/acceso.md §4.3 y §6 bis; maqueta
-- docs/especificacion/origen/maquetas/acceso.html, secciones A1 «Ya tienes 2 equipos», F2 y H).
--
-- Todo desde la sesión propia, personal y desbloqueada (app.sesion(): vigente, con nombre fijo y no
-- compartida). La persona, su servicio y su unidad salen de esa sesión en la primera línea; ningún
-- id de servicio, unidad ni persona llega del cliente (el único id que reciben es el de UNA de sus
-- propias sesiones, que se busca junto con su persona, servicio y unidad).
--
-- Funciones (todas security definer, solo authenticated):
--
--   app.mis_equipos()
--     → table (sesion_id uuid, navegador text, creado_en timestamptz, ultimo_uso timestamptz,
--              es_este boolean, recordado boolean, huella boolean, creado_dia date, uso_dia date,
--              hoy date)
--     Los equipos abiertos de la persona de la sesión (los suyos con nombre, no la computadora del
--     piso), de su servicio y unidad; sin los que ya están cerrados aunque la tarea diaria no los
--     haya revocado. recordado: equipo recordado (cuenta para el máximo de 2); false = «Entrar solo
--     esta vez» (se cierra a las 12 h). Un teléfono de enlace sin migrar cuenta como recordado (así
--     se comporta: no se cierra a las 12 h). huella: tiene una huella o cara registrada desde ese
--     equipo. creado_dia, uso_dia y hoy: fechas en la zona de la unidad (para «usado ayer» sin
--     depender de la zona del navegador). Primero este equipo, luego los recordados, luego por
--     antigüedad. Sin sesión personal: ninguna fila. Sustituye a app.mis_dispositivos (que sigue
--     para quien ya la llama).
--
--   app.fn_cerrar_mi_equipo(p_sesion uuid) → boolean
--     Cierra UNO de sus otros equipos (no este: para este está «Bloquear ahora»). false si no es
--     suyo, ya estaba cerrado o es este. Registra dispositivo_cerrado_por_persona. No revoca la
--     passkey (es de la persona, plan §1).
--
--   app.fn_cerrar_todos_mis_accesos() → integer
--     «Cerrar todos mis accesos» (maqueta F2 y H): cierra todos sus equipos (este incluido), revoca
--     sus huellas o caras, apaga su PIN, revoca su enlace personal de antes, anula sus códigos sin
--     usar y los boletos en vuelo, saca su nombre de la computadora del piso (y la bloquea).
--     Registra accesos_cerrados_por_persona y avisa a la jefatura. Para volver a entrar necesita el
--     código de 10 minutos del jefe o del suplente. Devuelve cuántos equipos cerró.
--
--   app.fn_cambiar_pin(p_actual text, p_nuevo text) → (resultado text, pausado_hasta timestamptz)
--     «Cambiar mi PIN» con el PIN actual (sin huella en este equipo). Los dos son prehash (64 hex,
--     src/lib/servidor/privilegiado/pimienta.ts); otro formato: 22023. El actual se comprueba con
--     app.comprobar_pin(persona, 'propio', …): mismos fallos, pausas y respuestas que desbloquear
--     el propio teléfono. Con 'ok' deja el PIN nuevo (versión 2), limpia los fallos, registra
--     pin_definido y avisa a la persona («¿No fuiste tú? Cierra todos tus accesos»). Con la huella
--     se cambia por el camino del olvido (app.passkey_para_olvido + app.fn_olvide_con_passkey,
--     0804), que ya pide la firma.
--
--   app.fn_quitar_huella_aqui() → integer
--     Quita la huella o cara registrada desde ESTE equipo (switch «Huella o cara en este equipo»).
--     Las de sus otros equipos siguen. Registra passkey_quitada. Devuelve cuántas quitó.
--
-- Tipo de evento nuevo: passkey_quitada (se agrega a los vigentes, como en 0810).

-- ── Tipo de evento ─────────────────────────────────────────────────────────────
do $$
declare
  v_tipos text[];
begin
  select array_agg(distinct m[1] order by m[1]) into v_tipos
    from pg_constraint k
   cross join lateral regexp_matches(pg_get_constraintdef(k.oid), '''([a-z0-9_]+)''', 'g') m
   where k.conrelid = 'public.eventos_acceso'::regclass and k.conname = 'eventos_acceso_tipo_check';
  if v_tipos is null then
    raise exception 'eventos_acceso_tipo_check no existe' using errcode = 'P0001';
  end if;
  v_tipos := array(select distinct t from unnest(v_tipos || array['passkey_quitada']) t order by 1);
  alter table public.eventos_acceso drop constraint eventos_acceso_tipo_check;
  -- Con cada valor entre comillas (tipo in (…)), como 0800: 0810 lee la lista con esa forma.
  execute format('alter table public.eventos_acceso add constraint eventos_acceso_tipo_check check (tipo in (%s))',
                 (select string_agg(quote_literal(t), ', ' order by t) from unnest(v_tipos) t));
end $$;

-- ── Mis equipos ────────────────────────────────────────────────────────────────
create or replace function app.mis_equipos()
returns table (sesion_id uuid, navegador text, creado_en timestamptz, ultimo_uso timestamptz,
               es_este boolean, recordado boolean, huella boolean, creado_dia date, uso_dia date,
               hoy date)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
  v_zona text;
begin
  if yo.id is null or not yo.nombre_fijo or yo.compartida then
    return;
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(yo.servicio_id), 'UTC');
  return query
    with equipos as (
      select s.id, s.navegador, s.creado_en,
             greatest(s.ultimo_uso_en, s.creado_en, a.actividad_en, a.desbloqueada_en) as uso,
             s.id = yo.id as este,
             -- Un teléfono de enlace sin migrar no es «solo esta vez»: se comporta como recordado.
             s.recordado or not (s.origen in ('pin', 'passkey', 'codigo') or s.migrada_en is not null) as rec,
             exists (select from privado.credenciales_webauthn c
                      where c.sesion_id = s.id and c.personal_id = yo.personal_declarado_id
                        and c.auth_user_id is null and c.revocada_en is null) as con_huella
        from public.sesiones_dispositivo s
        left join privado.actividad_sesiones a on a.sesion_id = s.id
       where s.personal_declarado_id = yo.personal_declarado_id
         and s.servicio_id = yo.servicio_id and s.unidad_id = yo.unidad_id
         and s.nombre_fijo and not s.compartida and s.revocada_en is null
         and app.estado_de_sesion(s) <> 'cerrada'
    )
    select e.id, e.navegador, e.creado_en, e.uso, e.este, e.rec, e.con_huella,
           (e.creado_en at time zone v_zona)::date, (e.uso at time zone v_zona)::date,
           app.hoy_del_servicio(yo.servicio_id)
      from equipos e
     order by e.este desc, e.rec desc, e.creado_en, e.id;
end $$;

-- ── Cerrar uno de mis equipos ──────────────────────────────────────────────────
create or replace function app.fn_cerrar_mi_equipo(p_sesion uuid)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
  n integer;
begin
  if yo.id is null or not yo.nombre_fijo or yo.compartida then
    raise exception 'Solo desde tu propio equipo' using errcode = '42501';
  end if;
  if p_sesion is null or p_sesion = yo.id then
    return false;
  end if;
  update public.sesiones_dispositivo s set revocada_en = now()
   where s.id = p_sesion and s.personal_declarado_id = yo.personal_declarado_id
     and s.servicio_id = yo.servicio_id and s.unidad_id = yo.unidad_id
     and s.nombre_fijo and not s.compartida and s.revocada_en is null;
  get diagnostics n = row_count;
  if n > 0 then
    perform app.registrar_evento_acceso(yo.servicio_id, 'dispositivo_cerrado_por_persona',
                                        yo.personal_declarado_id, p_sesion);
  end if;
  return n > 0;
end $$;

-- ── Cerrar todos mis accesos ───────────────────────────────────────────────────
create or replace function app.fn_cerrar_todos_mis_accesos()
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
  p public.personal;
  s record;
  v_equipos integer;
begin
  if yo.id is null or not yo.nombre_fijo or yo.compartida then
    raise exception 'Solo desde tu propio equipo' using errcode = '42501';
  end if;
  -- Candado de la persona: un canje simultáneo de un boleto suyo espera y luego ya no sirve.
  select x.* into p from public.personal x
   where x.id = yo.personal_declarado_id and x.servicio_id = yo.servicio_id and x.unidad_id = yo.unidad_id
     for no key update;
  if p.id is null then
    raise exception 'Solo desde tu propio equipo' using errcode = '42501';
  end if;

  -- Boletos en vuelo (60 s): ya no se canjean (vencen ya; la emisión se corre un segundo atrás
  -- para que el boleto siga cumpliendo vence_en > creado_en).
  update privado.boletos_acceso b
     set creado_en = least(b.creado_en, now()) - interval '1 second', vence_en = least(b.creado_en, now())
   where b.personal_id = p.id and b.servicio_id = p.servicio_id and b.unidad_id = p.unidad_id
     and b.usado_en is null and b.vence_en > now();
  -- Sus equipos (este incluido).
  update public.sesiones_dispositivo x set revocada_en = now()
   where x.personal_declarado_id = p.id and x.servicio_id = p.servicio_id and x.unidad_id = p.unidad_id
     and x.nombre_fijo and not x.compartida and x.revocada_en is null;
  get diagnostics v_equipos = row_count;
  -- Sus huellas o caras (las de su persona; nunca una cuenta).
  update privado.credenciales_webauthn c set revocada_en = now()
   where c.personal_id = p.id and c.auth_user_id is null and c.revocada_en is null;
  -- Su PIN deja de servir hasta que cree otro con el código de la jefatura.
  update privado.pines k set apagado_en = now(), actualizado_en = now()
   where k.personal_id = p.id and k.apagado_en is null;
  -- Su enlace personal de antes y sus códigos sin usar.
  update privado.enlaces_acceso e set revocado_en = now()
   where e.personal_id = p.id and e.servicio_id = p.servicio_id and e.unidad_id = p.unidad_id
     and e.revocado_en is null;
  update privado.codigos_acceso c set anulado_en = now()
   where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.unidad_id = p.unidad_id
     and c.usado_en is null and c.anulado_en is null;
  -- La computadora del piso que tenía desbloqueada: sin su nombre y bloqueada al instante.
  for s in
    select x.id from public.sesiones_dispositivo x
     where x.personal_declarado_id = p.id and x.servicio_id = p.servicio_id and x.unidad_id = p.unidad_id
       and x.compartida and x.revocada_en is null
  loop
    update public.sesiones_dispositivo set personal_declarado_id = null where id = s.id;
    insert into privado.actividad_sesiones as a (sesion_id, bloqueada_en) values (s.id, now())
    on conflict (sesion_id) do update set bloqueada_en = now();
    perform app.registrar_evento_acceso(p.servicio_id, 'terminar_piso', p.id, s.id, 'Cerró todos sus accesos');
  end loop;

  perform app.registrar_evento_acceso(p.servicio_id, 'accesos_cerrados_por_persona', p.id, yo.id,
                                      format('%s equipos', v_equipos));
  perform app.fn_notificar(p.servicio_id, 'accesos_cerrados_por_persona', 'atencion',
    format('%s cerró todos sus accesos', p.nombre_completo),
    'accesos_cerrados_por_persona:' || p.id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISS'),
    'Su PIN quedó apagado. Para volver a entrar necesita un código de 10 minutos.', null, 'personal', p.id);
  return v_equipos;
end $$;

-- ── Cambiar mi PIN con el actual ───────────────────────────────────────────────
create or replace function app.fn_cambiar_pin(p_actual text, p_nuevo text,
                                              out resultado text, out pausado_hasta timestamptz)
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
begin
  if yo.id is null or not yo.nombre_fijo or yo.compartida then
    raise exception 'El PIN se cambia desde tu propio equipo' using errcode = '42501';
  end if;
  if coalesce(p_actual, '') !~ '^[0-9a-f]{64}$' or coalesce(p_nuevo, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'PIN con formato inválido' using errcode = '22023';
  end if;
  resultado := app.comprobar_pin(yo.personal_declarado_id, 'propio', p_actual);
  if resultado = 'pausado' then
    select f.pausado_hasta into pausado_hasta from privado.pin_fallos f
     where f.personal_id = yo.personal_declarado_id and f.clase = 'propio';
    return;
  end if;
  if resultado <> 'ok' then
    return;
  end if;
  insert into privado.pines as x (personal_id, hash, version, pimienta_version, apagado_en, actualizado_en)
  values (yo.personal_declarado_id, crypt(p_nuevo, gen_salt('bf', 10)), 2, 1, null, now())
  on conflict (personal_id) do update
    set hash = excluded.hash, version = 2, pimienta_version = excluded.pimienta_version,
        apagado_en = null, actualizado_en = now();
  update privado.pin_fallos f
     set fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0, pausado_hasta = null, actualizado_en = now()
   where f.personal_id = yo.personal_declarado_id and f.servicio_id = yo.servicio_id;
  perform app.registrar_evento_acceso(yo.servicio_id, 'pin_definido', yo.personal_declarado_id, yo.id,
                                      'cambio con el PIN actual');
  perform app.fn_notificar(yo.servicio_id, 'pin_cambiado', 'atencion', 'Cambiaste tu PIN',
    'pin_cambiado:' || yo.id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISS'),
    '¿No fuiste tú? Cierra todos tus accesos.', yo.personal_declarado_id, 'sesion_dispositivo', yo.id);
end $$;

-- ── Quitar la huella o cara de este equipo ─────────────────────────────────────
create or replace function app.fn_quitar_huella_aqui()
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
  n integer;
begin
  if yo.id is null or not yo.nombre_fijo or yo.compartida then
    raise exception 'Solo desde tu propio equipo' using errcode = '42501';
  end if;
  update privado.credenciales_webauthn c set revocada_en = now()
   where c.sesion_id = yo.id and c.personal_id = yo.personal_declarado_id
     and c.auth_user_id is null and c.revocada_en is null;
  get diagnostics n = row_count;
  if n > 0 then
    perform app.registrar_evento_acceso(yo.servicio_id, 'passkey_quitada', yo.personal_declarado_id, yo.id);
  end if;
  return n;
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.mis_equipos() from public, anon, authenticated, service_role;
revoke all on function app.fn_cerrar_mi_equipo(uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_cerrar_todos_mis_accesos() from public, anon, authenticated, service_role;
revoke all on function app.fn_cambiar_pin(text, text) from public, anon, authenticated, service_role;
revoke all on function app.fn_quitar_huella_aqui() from public, anon, authenticated, service_role;
grant execute on function app.mis_equipos() to authenticated;
grant execute on function app.fn_cerrar_mi_equipo(uuid) to authenticated;
grant execute on function app.fn_cerrar_todos_mis_accesos() to authenticated;
grant execute on function app.fn_cambiar_pin(text, text) to authenticated;
grant execute on function app.fn_quitar_huella_aqui() to authenticated;
