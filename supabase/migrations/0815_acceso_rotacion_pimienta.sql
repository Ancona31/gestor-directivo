-- 0815 · Acceso, rotación de la pimienta de punta a punta (plan técnico
-- docs/propuestas/acceso-plan-tecnico.md §2 «Pimienta» y §5 parte N; especificación
-- docs/especificacion/acceso.md §5.5).
--
-- Hasta 0814 la base guardaba pimienta_version = 1 en cada PIN y solo comparaba contra el prehash
-- de la pimienta vigente: cambiar ACCESO_PIMIENTA dejaba inservibles todos los PIN de 6. Ahora:
--
-- 1. El prehash que manda el servidor (src/lib/servidor/privilegiado/pimienta.ts) lleva la versión
--    de su pimienta: «<hex64>:<v>». Durante una rotación (ACCESO_PIMIENTA_ANTERIOR puesta) lleva
--    también el de la anterior: «<hex64>:<v>,<hex64>:<v_anterior>». La versión (2…32767) la deriva
--    el servidor de la pimienta misma (HMAC), así que no hay número que llevar a mano; nunca revela
--    la pimienta. «<hex64>» sin versión sigue valiendo (versión 1: la pimienta con la que se
--    estrenó 0815; así llegan las pruebas SQL y los PIN de 6 guardados antes). Lo interpreta
--    app.prehash_partes(text) (interna, sin permisos).
-- 2. app.comprobar_pin compara contra el prehash de la pimienta con la que se guardó ESE PIN
--    (siempre un solo bcrypt: los tiempos no cambian). Si era la anterior y acierta, lo vuelve a
--    guardar con la vigente y su versión; si era la 1, solo le pone la versión vigente (el hash ya
--    es de ella). Un PIN de una pimienta que ya no está (ni vigente ni anterior) no acierta nunca:
--    su dueño crea otro (huella o código de la jefatura).
-- 3. app.fn_definir_pin, app.fn_olvide_con_passkey y app.fn_cambiar_pin guardan siempre con la
--    vigente y su versión. app.entrar_con_pin acepta el formato nuevo (lo valida prehash_partes).
--    app.fn_desbloquear_con_pin y app.fn_desbloquear_piso no cambian: pasan el prehash a
--    comprobar_pin.
-- 4. Códigos de un solo uso: la huella (HMAC de la pimienta) ya identifica su pimienta; no se
--    guarda versión aparte. app.intento_de_codigo acepta 32 bytes (vigente) o 64 (vigente ‖
--    anterior) y app.codigo_de busca cualquiera de las dos. Los códigos se crean siempre con la
--    vigente (32 bytes; app.guardar_codigo no cambia). Viven 7 días como mucho: tras una rotación,
--    la anterior debe seguir puesta al menos 7 días para los códigos de alta impresos.
--
-- Firmas y permisos iguales: se redefinen con `create or replace` desde su última definición
-- (comprobar_pin y fn_definir_pin: 0802; fn_olvide_con_passkey: 0804; fn_cambiar_pin: 0806;
-- entrar_con_pin y codigo_de: 0810; intento_de_codigo: 0805). Nada de esto toma la unidad ni el
-- servicio de otro lado que no sea la sesión o el código del hospital, como antes.

-- ── 1. Las partes del prehash ──────────────────────────────────────────────────
-- «<hex64>» (sin versión: 1), «<hex64>:<v>» o «<hex64>:<v>,<hex64>:<v>» (vigente y anterior).
-- Versiones de 2 a 32767 (las calcula el servidor de la pimienta misma); la anterior, distinta de
-- la vigente. Cualquier otra forma: 22023, como antes.
create or replace function app.prehash_partes(p_prehash text,
                                              out vigente text, out version smallint,
                                              out anterior text, out version_anterior smallint)
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  m text[];
begin
  if coalesce(p_prehash, '') ~ '^[0-9a-f]{64}$' then
    vigente := p_prehash;
    version := 1;
    return;
  end if;
  m := regexp_match(coalesce(p_prehash, ''),
                    '^([0-9a-f]{64}):([0-9]{1,5})(?:,([0-9a-f]{64}):([0-9]{1,5}))?$');
  if m is null or m[2]::integer not between 2 and 32767
     or (m[3] is not null and (m[4]::integer not between 2 and 32767 or m[4]::integer = m[2]::integer)) then
    raise exception 'PIN con formato inválido' using errcode = '22023';
  end if;
  vigente := m[1];
  version := m[2]::smallint;
  anterior := m[3];
  version_anterior := m[4]::smallint;
end $$;


-- ── 2. Comprobar: la pimienta de su PIN, y volver a guardar con la vigente ─────
create or replace function app.comprobar_pin(p_persona uuid, p_clase text, p_prehash text,
                                             p_pin_v1 text default null)
returns text
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  v_pausas constant integer[] := array[10, 20, 40, 60];
  p public.personal;
  k privado.pines;
  f privado.pin_fallos;
  v_intento text;
  v_hash text;
  v_calculado text;
  v_ok boolean;
  v_tanda integer;
  v_vig text;
  v_ver smallint;
  v_ant text;
  v_ver_ant smallint;
  v_rehacer boolean := false;
begin
  if p_clase is null or p_clase not in ('propio', 'otros') then
    raise exception 'Clase de intento inválida' using errcode = '22023';
  end if;
  -- Exactamente una de las dos formas: prehash (v2) o PIN de 4 en claro (v1).
  if p_pin_v1 is null then
    -- 0815: el prehash con la versión de su pimienta y, durante una rotación, el de la anterior.
    select x.vigente, x.version, x.anterior, x.version_anterior into v_vig, v_ver, v_ant, v_ver_ant
      from app.prehash_partes(p_prehash) x;
    v_intento := v_vig;
  else
    if p_prehash is not null or p_pin_v1 !~ '^[0-9]{4}$' then
      raise exception 'PIN con formato inválido' using errcode = '22023';
    end if;
    v_intento := p_pin_v1;
  end if;

  if p_persona is not null then
    select * into p from public.personal x where x.id = p_persona;
  end if;
  if p.id is not null then
    -- Fila de fallos de esta persona y clase, con candado: los intentos simultáneos se forman.
    insert into privado.pin_fallos (personal_id, unidad_id, servicio_id, clase)
    values (p.id, p.unidad_id, p.servicio_id, p_clase)
    on conflict (personal_id, clase) do nothing;
    select * into f from privado.pin_fallos x
     where x.personal_id = p.id and x.clase = p_clase
       for update;
    select * into k from privado.pines x where x.personal_id = p.id;
    if k.hash is not null and k.apagado_en is null
       and ((p_pin_v1 is null and k.version = 2)
            or (p_pin_v1 is not null and k.version = 1 and app.pin_v1_vigente(p.servicio_id))) then
      v_hash := k.hash;
      -- 0815: su PIN se guardó con la pimienta anterior (rotación en curso): se compara contra el
      -- prehash de la anterior y, si acierta, se vuelve a guardar con la vigente. Un PIN de 6 de
      -- antes de 0815 (pimienta_version 1) es de la pimienta con la que se estrenó: la vigente.
      if p_pin_v1 is null and v_ant is not null and k.pimienta_version = v_ver_ant then
        v_intento := v_ant;
        v_rehacer := true;
      elsif p_pin_v1 is null and k.pimienta_version = 1 and v_ver <> 1 then
        v_rehacer := true;
      end if;
    end if;
  end if;

  -- Siempre un bcrypt, real o ficticio.
  v_calculado := crypt(v_intento, coalesce(v_hash, app.hash_pin_ficticio()));
  v_ok := v_hash is not null and v_calculado = v_hash;

  if p.id is null then
    return 'incorrecto';
  end if;
  if k.apagado_en is not null or (p_clase = 'otros' and f.fallos_desde_ok >= 10) then
    return 'apagado';
  end if;
  if f.pausado_hasta is not null and f.pausado_hasta > now() then
    return 'pausado';
  end if;

  if v_ok then
    update privado.pin_fallos x
       set fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0, pausado_hasta = null, actualizado_en = now()
     where x.personal_id = p.id and x.clase = p_clase;
    if v_rehacer then
      -- Con la pimienta vigente (y su versión): la anterior se puede retirar cuando ya nadie la use.
      update privado.pines x
         set hash = case when v_intento = v_vig then x.hash else crypt(v_vig, gen_salt('bf', 10)) end,
             pimienta_version = v_ver
       where x.personal_id = p.id and x.version = 2;
    end if;
    return 'ok';
  end if;

  -- Fallo.
  f.fallos_tanda := f.fallos_tanda + 1;
  f.fallos_desde_ok := f.fallos_desde_ok + 1;
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_fallido', p.id, null, 'clase ' || p_clase);

  if p_clase = 'otros' and f.fallos_desde_ok >= 10 then
    update privado.pin_fallos x
       set fallos_tanda = 0, fallos_desde_ok = f.fallos_desde_ok, pausado_hasta = null, actualizado_en = now()
     where x.personal_id = p.id and x.clase = p_clase;
    update privado.pines x set apagado_en = now()
     where x.personal_id = p.id and x.hash is not null and x.apagado_en is null;
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_apagado', p.id, null,
      case when k.hash is not null then '10 fallos desde equipos desconocidos' else '10 fallos (sin PIN)' end);
    if k.hash is not null then
      perform app.fn_notificar(p.servicio_id, 'pin_apagado', 'atencion',
        'Por seguridad apagamos tu PIN',
        'pin_apagado:' || p.id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISS'),
        'Hubo muchos intentos fallidos desde otros equipos. Crea uno nuevo.', p.id, 'personal', p.id);
    end if;
    perform app.tope_hospital_contar(p.unidad_id);
    return 'apagado';
  end if;

  if f.fallos_tanda >= 5 then
    v_tanda := f.tandas + 1;
    update privado.pin_fallos x
       set fallos_tanda = 0, tandas = v_tanda, fallos_desde_ok = f.fallos_desde_ok,
           pausado_hasta = now() + make_interval(mins => v_pausas[least(v_tanda, 4)]),
           actualizado_en = now()
     where x.personal_id = p.id and x.clase = p_clase;
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_pausado', p.id, null,
      format('clase %s · %s min', p_clase, v_pausas[least(v_tanda, 4)]));
    perform app.fn_notificar(p.servicio_id, 'pin_bloqueado', 'atencion',
      format('PIN de %s en pausa por intentos fallidos', p.nombre_completo),
      'pin_pausado:' || p.id::text || ':' || p_clase || ':' || v_tanda::text || ':' ||
        to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'),
      format('Cinco intentos fallidos: %s min de espera. Puedes quitar la pausa en su ficha.',
             v_pausas[least(v_tanda, 4)]),
      null, 'personal', p.id);
    if p_clase = 'otros' then
      perform app.tope_hospital_contar(p.unidad_id);
    end if;
    return 'pausado';
  end if;

  update privado.pin_fallos x
     set fallos_tanda = f.fallos_tanda, fallos_desde_ok = f.fallos_desde_ok, actualizado_en = now()
   where x.personal_id = p.id and x.clase = p_clase;
  if p_clase = 'otros' then
    perform app.tope_hospital_contar(p.unidad_id);
  end if;
  return 'incorrecto';
end $$;

-- ── 3. Guardar: siempre con la vigente y su versión ────────────────────────────
create or replace function app.fn_definir_pin(prehash text)
returns void
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
  pp record;
begin
  if yo.id is null or not yo.nombre_fijo then
    raise exception 'El PIN se crea desde tu propio dispositivo' using errcode = '42501';
  end if;
  pp := app.prehash_partes(prehash);
  insert into privado.pines as x (personal_id, hash, version, pimienta_version, apagado_en, actualizado_en)
  values (yo.personal_declarado_id, crypt(pp.vigente, gen_salt('bf', 10)), 2, pp.version, null, now())
  on conflict (personal_id) do update
    set hash = excluded.hash, version = 2, pimienta_version = excluded.pimienta_version,
        apagado_en = null, actualizado_en = now();
  -- PIN nuevo: se olvidan los fallos de las dos clases (y el apagado).
  update privado.pin_fallos x
     set fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0, pausado_hasta = null, actualizado_en = now()
   where x.personal_id = yo.personal_declarado_id and x.servicio_id = yo.servicio_id;
  perform app.registrar_evento_acceso(yo.servicio_id, 'pin_definido', yo.personal_declarado_id, yo.id);
end $$;

create or replace function app.fn_olvide_con_passkey(prehash text)
returns void
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  n integer;
  pp record;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null or not s.nombre_fijo or app.estado_de_sesion(s) = 'cerrada' then
    raise exception 'Sin sesión de dispositivo personal' using errcode = '42501';
  end if;
  pp := app.prehash_partes(prehash);
  -- Consume la autorización (un solo uso) y desbloquea el equipo.
  update privado.actividad_sesiones a
     set olvido_pin_hasta = null, actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null
   where a.sesion_id = s.id and a.olvido_pin_hasta > now();
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'Primero confirma con tu huella o cara' using errcode = '42501';
  end if;
  insert into privado.pines as x (personal_id, hash, version, pimienta_version, apagado_en, actualizado_en)
  values (s.personal_declarado_id, crypt(pp.vigente, gen_salt('bf', 10)), 2, pp.version, null, now())
  on conflict (personal_id) do update
    set hash = excluded.hash, version = 2, pimienta_version = excluded.pimienta_version,
        apagado_en = null, actualizado_en = now();
  update privado.pin_fallos f
     set fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0, pausado_hasta = null, actualizado_en = now()
   where f.personal_id = s.personal_declarado_id and f.servicio_id = s.servicio_id;
  perform app.registrar_evento_acceso(s.servicio_id, 'pin_definido', s.personal_declarado_id, s.id,
                                      'olvido con huella');
  perform app.fn_notificar(s.servicio_id, 'pin_cambiado', 'atencion', 'Cambiaste tu PIN',
    'pin_cambiado:' || s.id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISS'),
    '¿No fuiste tú? Cierra todos tus accesos.', s.personal_declarado_id, 'sesion_dispositivo', s.id);
end $$;

create or replace function app.fn_cambiar_pin(p_actual text, p_nuevo text,
                                              out resultado text, out pausado_hasta timestamptz)
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
  pp record;
begin
  if yo.id is null or not yo.nombre_fijo or yo.compartida then
    raise exception 'El PIN se cambia desde tu propio equipo' using errcode = '42501';
  end if;
  perform app.prehash_partes(p_actual);
  pp := app.prehash_partes(p_nuevo);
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
  values (yo.personal_declarado_id, crypt(pp.vigente, gen_salt('bf', 10)), 2, pp.version, null, now())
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

-- ── 4. Entrar con PIN: el formato nuevo ─────────────────────────────────────────
create or replace function app.entrar_con_pin(p_hospital text, p_persona uuid, p_prehash text,
                                              p_equipo bytea, p_navegador text, p_ip inet,
                                              out resultado text, out boleto text,
                                              out pausado_hasta timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  p public.personal;
begin
  if p_equipo is null or octet_length(p_equipo) <> 32 then
    raise exception 'Equipo inválido' using errcode = '22023';
  end if;
  perform app.prehash_partes(p_prehash);
  if v_unidad is not null then
    if not app.registrar_intento('entrar_con_pin:' || v_unidad::text || ':' || encode(p_equipo, 'hex'), 20,
                                 interval '10 minutes') then
      raise exception 'Demasiados intentos' using errcode = '54000';
    end if;
    -- Tope del hospital: no depende de la persona, se dice tal cual.
    if app.tope_hospital_vigente(v_unidad) then
      resultado := 'tope_hospital';
      select max(e.ocurrido_en) + interval '15 minutes' into pausado_hasta
        from public.eventos_acceso e
       where e.unidad_id = v_unidad and e.tipo = 'tope_hospital';
      return;
    end if;
    -- Médicos de base y residentes de un servicio activo de ESTA unidad, o la colegiada de esta
    -- unidad; cualquier otro (o inexistente) se comprueba contra el hash ficticio: misma
    -- respuesta que un PIN incorrecto.
    select x.* into p
      from public.personal x
     where x.id = p_persona and x.unidad_id = v_unidad and app.persona_de_entrada(x.id, v_unidad);
  end if;

  -- Solo el PIN de 6 (sin p_pin_v1): el de 4 nunca entra en un equipo nuevo.
  resultado := app.comprobar_pin(p.id, 'otros', p_prehash);
  if resultado = 'pausado' then
    select f.pausado_hasta into pausado_hasta from privado.pin_fallos f
     where f.personal_id = p.id and f.clase = 'otros';
    return;
  end if;
  if resultado <> 'ok' then
    return;
  end if;
  -- PIN correcto: solo ahora se dice si su acceso terminó.
  if not p.activo or (app.fin_de_acceso(p.id) is not null
                      and app.fin_de_acceso(p.id) < app.hoy_del_servicio(p.servicio_id)) then
    resultado := 'terminado';
    return;
  end if;
  boleto := app.emitir_boleto(p.id, 'pin', p_equipo, p_navegador, p_ip);
end $$;

-- ── 5. Códigos: la huella de la pimienta anterior también sirve ───────────────
create or replace function app.intento_de_codigo(p_unidad uuid, p_huella bytea, p_equipo bytea)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_equipo is null or octet_length(p_equipo) <> 32 then
    raise exception 'Equipo inválido' using errcode = '22023';
  end if;
  -- 0815: la huella con la pimienta vigente y, durante una rotación, la de la anterior detrás.
  if p_huella is null or octet_length(p_huella) not in (32, 64) then
    raise exception 'Código con formato inválido' using errcode = '22023';
  end if;
  if p_unidad is null then
    return;
  end if;
  if not app.registrar_intento('codigo:' || p_unidad::text || ':' || encode(p_equipo, 'hex'), 20,
                               interval '10 minutes')
     or not app.registrar_intento('codigo_unidad:' || p_unidad::text, 600, interval '1 hour') then
    raise exception 'Demasiados intentos' using errcode = '54000';
  end if;
end $$;

create or replace function app.codigo_de(p_unidad uuid, p_huella bytea,
                                         out resultado text, out codigo_id uuid, out persona uuid,
                                         out nombre text, out tipo text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  k privado.codigos_acceso;
  p public.personal;
begin
  resultado := 'no_valido';
  -- El vigente si lo hay; si no, el más reciente con esa huella (para «vencido» o «usado»).
  select * into k from privado.codigos_acceso c
   where c.unidad_id = p_unidad
     -- 0815: con la pimienta vigente o, durante una rotación, con la anterior (los 32 de detrás).
     and c.huella in (substring(p_huella from 1 for 32), substring(p_huella from 33 for 32))
   order by (c.usado_en is null and c.anulado_en is null) desc, c.creado_en desc
   limit 1;
  if k.id is null or k.anulado_en is not null then
    return;
  end if;
  select x.* into p from public.personal x
   where x.id = k.personal_id and x.servicio_id = k.servicio_id and x.unidad_id = p_unidad and x.activo
     and app.persona_de_entrada(x.id, p_unidad)
     and (app.fin_de_acceso(x.id) is null or app.fin_de_acceso(x.id) >= app.hoy_del_servicio(x.servicio_id));
  if p.id is null then
    return;
  end if;
  if k.tipo = 'pin' then
    if k.usado_en is not null or k.vence_en <= now() then
      return;
    end if;
  elsif k.usado_en is not null or app.tiene_pin_v2(p.id) then
    resultado := 'usado';
    return;
  elsif k.vence_en <= now() then
    resultado := 'vencido';
    return;
  end if;
  resultado := 'ok';
  codigo_id := k.id;
  persona := p.id;
  nombre := p.nombre_completo;
  tipo := k.tipo;
end $$;

revoke all on function app.prehash_partes(text) from public, anon, authenticated, service_role;
