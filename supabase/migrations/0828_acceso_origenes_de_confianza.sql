-- 0828 · Acceso: orígenes de confianza (quinta auditoría de arranque, «apto para staging»; ver
-- docs/especificacion/origen/acceso.md y docs/especificacion/acceso.md §3). 0822–0827 quedan como
-- están; todo cambio va aquí, con create or replace (o drop y create donde cambia lo que devuelve).
-- La matriz que lo decide: supabase/tests/828_acceso_frenos_confianza.sql (C1–C10, que fallaban todos
-- sobre 0827) junto con 825_acceso_frenos_escenarios.sql y concurrencia_acceso.sh.
--
-- 1. Origen de confianza: una red (IPv4, o el /64 de una IPv6) por la que en los últimos 7 días
--    entraron bien al menos 5 personas distintas de esa unidad (lo apunta un disparador en
--    privado.boletos_acceso: cada boleto con IP es una entrada buena). En la red del hospital eso
--    pasa con el primer relevo (o con las altas con código); la de un atacante no lo logra sin las
--    credenciales de 5 personas. Sin IP nunca hay confianza. Al aplicar 0828 se toman los boletos
--    de los últimos 7 días.
--      app.origen_de_confianza(p_hospital, p_ip) → 'confianza' | 'normal' | null  [service_role]
--    (null: ese hospital no existe; el servidor responde «sin hospital» sin escribir nada).
-- 2. app.entrar_con_pin (MISMA entrada; devuelve además `comprobado`, que el servidor usa y nunca
--    manda al navegador: true si hubo un PIN de verdad contra el cual comparar). El freno:
--    a) La escalera de la pareja (persona, origen) de 0825, igual en todas partes: 4 al momento,
--       luego 0, 2 h, 8 h y 24 h. Si el PIN cambió después del último fallo de la pareja, la pareja
--       empieza de cero (aunque el borrado con SKIP LOCKED se la haya saltado).
--    b) Nadie llega a la pausa (5) ni al apagado (10) por fallos desde un equipo que no es suyo: un
--       fallo desde otro origen cuenta para la persona solo mientras lleve menos de 4 desde su
--       último acierto. Pausa y apagado quedan para sus propios equipos (los de una sesión suya).
--    c) En un origen de confianza no hay presupuestos de unidad ni de persona: los acota la
--       escalera de cada pareja y el barrido (10 contados en 7 días). Así un atacante que agota
--       todo desde fuera no deja a nadie del relevo esperando (quinta auditoría, 1–2).
--    d) En los demás orígenes, techo diario de la UNIDAD: 30 fallos contados y 100 sin contar en 24
--       h (y 10 sin contar por persona). Pasado el techo, desde esos orígenes la respuesta es
--       'en_espera' (sin comprobar nada) hasta que haya lugar; los contados de más pasan a sin
--       contar, nunca a pausa, apagado ni tope del hospital. Aviso urgente a la jefatura al llegar
--       a cualquiera de los dos techos (uno al día). Ya no hay «gracia» ni «primer intento por
--       origen»: con cualquier número de orígenes, desde fuera se comprueban a lo más 130 PIN por
--       hospital y día.
-- 3. app.revisar_codigo y app.canjear_codigo (MISMA entrada; devuelven además `comprobado`: había
--    un código vigente de esa persona que adivinar). app.intento_de_codigo ya no tiene el tope de
--    600 por hora de la unidad: dos IP lo llenaban y dejaban al hospital sin entrar con código (lo
--    acotan el freno por equipo, el de cada persona y el del servidor).
-- 4. app.origen_de_ip: una IPv4 dentro de IPv6 (::ffff:a.b.c.d) es esa IPv4 (como origen.ts).
-- 5. Prefijos por rango (app.con_prefijo): en LIKE «_» es comodín y el índice de prefijos no se
--    usaba. Lo usan app.liberar_frenos_de_persona, la confianza y la tarea diaria.
-- 6. app.registrar_freno_ip: a lo más un aviso al día por servicio.
-- 7. app.version_de_codigos_nuevos(p_unidad, p_huellas, p_version) [service_role]: solo códigos de
--    la unidad que el servidor sacó de la sesión ya comprobada (sustituye a la de dos argumentos).
--
-- Reglas de varias unidades: cada cuenta lleva la unidad en su clave; la unidad sale del código del
-- hospital o de la fila del boleto; nada viene del cliente.

-- ── 4. Origen de un intento ────────────────────────────────────────────────────
create or replace function app.origen_de_ip(p_ip inet)
returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_ip is null then null
              when family(p_ip) = 6 and p_ip <<= '::ffff:0.0.0.0/96'::inet
                then regexp_replace(host(p_ip), '^::ffff:', '')
              when family(p_ip) = 6 then host(network(set_masklen(p_ip, 48))) || '/48'
              else host(p_ip) end
$$;
revoke all on function app.origen_de_ip(inet) from public, anon, authenticated, service_role;

-- La red de una entrada buena: IPv4 tal cual; IPv6, su /64 (la red de un sitio; con /48 un
-- operador de telefonía juntaría a miles de clientes). Interna.
create or replace function app.red_de_confianza(p_ip inet)
returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_ip is null then null
              when family(p_ip) = 6 and p_ip <<= '::ffff:0.0.0.0/96'::inet
                then regexp_replace(host(p_ip), '^::ffff:', '')
              when family(p_ip) = 6 then host(network(set_masklen(p_ip, 64))) || '/64'
              else host(p_ip) end
$$;
revoke all on function app.red_de_confianza(inet) from public, anon, authenticated, service_role;

-- ── 5. Prefijos por rango ──────────────────────────────────────────────────────
-- El primer texto que ya no empieza con el prefijo (todas las claves terminan su prefijo en ':' u
-- otro carácter ASCII). Sin search_path propio para que el planificador las incorpore a la consulta
-- y use el índice text_pattern_ops (no son security definer ni «strict»: con «strict» no se
-- incorporan).
create or replace function app.tras_prefijo(p_prefijo text)
returns text
language sql immutable as $$
  select left(p_prefijo, -1) || chr(ascii(right(p_prefijo, 1)) + 1)
$$;
create or replace function app.con_prefijo(p_clave text, p_prefijo text)
returns boolean
language sql immutable as $$
  select p_clave operator(pg_catalog.~>=~) p_prefijo
     and p_clave operator(pg_catalog.~<~) app.tras_prefijo(p_prefijo)
$$;
revoke all on function app.tras_prefijo(text) from public, anon, authenticated, service_role;
revoke all on function app.con_prefijo(text, text) from public, anon, authenticated, service_role;

create or replace function app.liberar_frenos_de_persona(p_unidad uuid, p_persona uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_parejas text := 'pin_par:' || p_unidad::text || ':' || p_persona::text || ':';
begin
  delete from privado.limites_intentos l
   where (l.clave, l.ventana) in (
     select x.clave, x.ventana from privado.limites_intentos x
      where app.con_prefijo(x.clave, v_parejas)
         or x.clave = 'pin_sin_contar_persona:' || p_unidad::text || ':' || p_persona::text
        for update skip locked);
end $$;
revoke all on function app.liberar_frenos_de_persona(uuid, uuid) from public, anon, authenticated, service_role;

-- ── 1. Orígenes de confianza ───────────────────────────────────────────────────
-- Cada boleto con IP (PIN, huella o código correctos) apunta «esta persona entró bien por esta red
-- hoy» (una fila por persona, red y día; 8 días en la tarea diaria).
create or replace function app.apuntar_entrada_buena()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.limites_intentos (clave, ventana, conteo)
  values ('origen_exito:' || new.unidad_id::text || ':' || md5(app.red_de_confianza(new.ip)) || ':'
            || new.personal_id::text,
          date_trunc('day', now(), 'UTC'), 1)
  on conflict on constraint limites_intentos_pkey do nothing;
  return null;
end $$;
revoke all on function app.apuntar_entrada_buena() from public, anon, authenticated, service_role;
create trigger entrada_buena_da_confianza
  after insert on privado.boletos_acceso
  for each row when (new.ip is not null)
  execute function app.apuntar_entrada_buena();
-- Lo de los últimos 7 días que ya está en los boletos (para no arrancar sin ninguna red de
-- confianza donde ya hay gente entrando).
insert into privado.limites_intentos (clave, ventana, conteo)
select distinct 'origen_exito:' || b.unidad_id::text || ':' || md5(app.red_de_confianza(b.ip)) || ':'
         || b.personal_id::text,
       date_trunc('day', b.creado_en, 'UTC'), 1
  from privado.boletos_acceso b
 where b.ip is not null and b.creado_en > now() - interval '7 days'
on conflict on constraint limites_intentos_pkey do nothing;

-- ¿Entraron bien por esta red al menos 5 personas distintas de la unidad en 7 días? Interna.
create or replace function app.es_origen_de_confianza(p_unidad uuid, p_ip inet)
returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c_personas constant integer := 5;
  v_red text;
begin
  if p_unidad is null or p_ip is null then
    return false;
  end if;
  v_red := 'origen_exito:' || p_unidad::text || ':' || md5(app.red_de_confianza(p_ip)) || ':';
  return (select count(distinct l.clave) from privado.limites_intentos l
           where app.con_prefijo(l.clave, v_red) and l.ventana > now() - interval '7 days') >= c_personas;
end $$;
revoke all on function app.es_origen_de_confianza(uuid, inet) from public, anon, authenticated, service_role;

-- Para el servidor (privilegiado/entrada.ts), antes de su freno por IP: null si el hospital no
-- existe (no escribe nada); si no, 'confianza' o 'normal'.
create or replace function app.origen_de_confianza(p_hospital text, p_ip inet)
returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
begin
  if v_unidad is null then
    return null;
  end if;
  return case when app.es_origen_de_confianza(v_unidad, p_ip) then 'confianza' else 'normal' end;
end $$;
revoke all on function app.origen_de_confianza(text, inet) from public, anon, authenticated, service_role;
grant execute on function app.origen_de_confianza(text, inet) to service_role;

-- ── 2. Entrada con PIN en un equipo nuevo ──────────────────────────────────────
drop function app.entrar_con_pin(text, uuid, text, bytea, text, inet);
create function app.entrar_con_pin(p_hospital text, p_persona uuid, p_prehash text,
                                   p_equipo bytea, p_navegador text, p_ip inet,
                                   out resultado text, out boleto text,
                                   out pausado_hasta timestamptz, out comprobado boolean)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c_libres_pareja constant integer := 4;            -- a) fallos al momento por pareja
  c_esperas constant interval[] := array[interval '0', interval '2 hours', interval '8 hours',
                                         interval '24 hours'];
  c_pareja_dura constant interval := interval '30 days';
  c_contados_origen constant integer := 10;         -- barrido: contados por origen …
  c_ventana_origen constant interval := interval '7 days';   -- … en esta ventana
  c_antes_de_la_pausa constant integer := 4;        -- b) desde otro origen nadie pasa de aquí
  c_contados_unidad constant integer := 30;         -- d) contados desde fuera, por unidad en 24 h
  c_sin_contar_unidad constant integer := 100;      -- d) sin contar desde fuera, por unidad en 24 h
  c_sin_contar_persona constant integer := 10;      -- d) sin contar desde fuera, por persona en 24 h
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  p public.personal;
  v_tiene_pin boolean := false;
  v_pin_desde timestamptz;
  v_origen text;
  v_confianza boolean := false;
  v_clave_origen text;
  v_clave_pareja text;
  v_clave_unidad text;
  v_clave_persona text;
  v_clave_contados text;
  v_pareja privado.limites_intentos;
  v_fallos integer := 0;            -- fallos de la pareja (sin caducar)
  v_ultimo timestamptz;             -- su último fallo
  v_barrido boolean := false;
  v_de_la_persona integer := 0;     -- fallos contados de la persona desde su último acierto
  v_sin_contar boolean := false;    -- este intento, si falla, no cuenta para la persona
  v_listo timestamptz;
  v_reconocido boolean := false;
  v_antes integer;
  v_fallo boolean := false;
  v_serv record;
begin
  comprobado := false;
  if p_equipo is null or octet_length(p_equipo) <> 32 then
    raise exception 'Equipo inválido' using errcode = '22023';
  end if;
  perform app.prehash_partes(p_prehash);
  if v_unidad is not null then
    if not app.registrar_intento('entrar_con_pin:' || v_unidad::text || ':' || encode(p_equipo, 'hex'), 20,
                                 interval '10 minutes') then
      raise exception 'Demasiados intentos' using errcode = '54000';
    end if;
    if app.tope_hospital_vigente(v_unidad) then
      resultado := 'tope_hospital';
      select max(e.ocurrido_en) + interval '15 minutes' into pausado_hasta
        from public.eventos_acceso e
       where e.unidad_id = v_unidad and e.tipo = 'tope_hospital';
      return;
    end if;
    -- Primero por su id (llave primaria) y luego la regla de entrada.
    select x.* into p from public.personal x where x.id = p_persona and x.unidad_id = v_unidad;
    if p.id is not null and not app.persona_de_entrada(p.id, v_unidad) then
      p := null;
    end if;
    if p.id is not null then
      select k.hash is not null, k.actualizado_en into v_tiene_pin, v_pin_desde
        from privado.pines k where k.personal_id = p.id;
      v_tiene_pin := coalesce(v_tiene_pin, false);
    end if;
    -- Un equipo que esa persona ya usó (en una sesión no revocada) es suyo: no es un origen.
    v_reconocido := p.id is not null and exists (
      select from public.sesiones_dispositivo s
       where s.personal_declarado_id = p.id and s.unidad_id = v_unidad and s.equipo = p_equipo
         and s.revocada_en is null);
    -- Sin persona (ref que no existe) no hay nada que adivinar ni que contar.
    if p.id is not null and not v_reconocido then
      v_origen := md5(coalesce(app.origen_de_ip(p_ip), 'equipo:' || encode(p_equipo, 'hex')));
      v_confianza := app.es_origen_de_confianza(v_unidad, p_ip);
      v_clave_origen := 'pin_contados_origen:' || v_unidad::text || ':' || v_origen;
      v_clave_pareja := 'pin_par:' || v_unidad::text || ':' || p.id::text || ':' || v_origen;
      v_clave_unidad := 'pin_sin_contar:' || v_unidad::text;
      v_clave_persona := 'pin_sin_contar_persona:' || v_unidad::text || ':' || p.id::text;
      v_clave_contados := 'pin_contados_fuera:' || v_unidad::text;
      -- Candados, siempre en este orden: origen, persona, fila de la pareja; luego comprobar_pin
      -- (privado.pines y privado.pin_fallos).
      perform pg_advisory_xact_lock(hashtextextended('freno:' || v_clave_origen, 0));
      perform pg_advisory_xact_lock(hashtextextended('freno:' || v_clave_persona, 0));
      select l.* into v_pareja from privado.limites_intentos l
       where l.clave = v_clave_pareja order by l.ventana desc limit 1 for update;
      -- a) Una pareja de antes del PIN actual no cuenta (el PIN cambió después de su último fallo).
      if v_pareja.clave is not null and v_pareja.ventana > now() - c_pareja_dura
         and (v_pin_desde is null or v_pin_desde <= v_pareja.ventana) then
        v_fallos := v_pareja.conteo;
        v_ultimo := v_pareja.ventana;
      end if;
      v_barrido := app.cuenta_reciente(v_clave_origen, c_ventana_origen) >= c_contados_origen;
      select coalesce(max(f.fallos_desde_ok), 0) into v_de_la_persona from privado.pin_fallos f
       where f.personal_id = p.id and f.clase = 'otros';
      v_sin_contar := v_barrido or v_fallos >= c_libres_pareja
                      or v_de_la_persona >= c_antes_de_la_pausa
                      or (not v_confianza
                          and app.cuenta_reciente(v_clave_contados, interval '24 hours') >= c_contados_unidad);
      -- a) La escalera de la pareja (en todas partes).
      if v_fallos >= c_libres_pareja then
        v_listo := v_ultimo + c_esperas[least(v_fallos - c_libres_pareja + 1, array_length(c_esperas, 1))];
      end if;
      -- d) Fuera de un origen de confianza, lo que no cuenta tiene techo de unidad y de persona.
      if v_sin_contar and not v_confianza then
        if app.cuenta_reciente(v_clave_persona, interval '24 hours') >= c_sin_contar_persona then
          v_listo := greatest(v_listo, app.libre_desde(v_clave_persona, c_sin_contar_persona));
        end if;
        if app.cuenta_reciente(v_clave_unidad, interval '24 hours') >= c_sin_contar_unidad then
          v_listo := greatest(v_listo, app.libre_desde(v_clave_unidad, c_sin_contar_unidad));
        end if;
      end if;
      if v_listo > now() then
        resultado := 'en_espera';
        pausado_hasta := v_listo;
        return;
      end if;
    end if;
  end if;

  if v_clave_pareja is not null then
    select coalesce(max(f.fallos_desde_ok), 0) into v_antes from privado.pin_fallos f
     where f.personal_id = p.id and f.clase = 'otros';
  end if;
  resultado := app.comprobar_pin(p.id, 'otros', p_prehash, null, v_sin_contar);
  -- Hubo un PIN de verdad contra el cual comparar (el servidor solo cuenta esos en su freno).
  comprobado := v_tiene_pin;
  -- ¿Fue un PIN equivocado de verdad? Sin contar: 'incorrecto'. Contado: si sumó a la persona.
  if v_clave_pareja is not null then
    v_fallo := case when v_sin_contar then resultado = 'incorrecto'
                    else resultado in ('incorrecto', 'pausado', 'apagado')
                         and (select coalesce(max(f.fallos_desde_ok), 0) from privado.pin_fallos f
                               where f.personal_id = p.id and f.clase = 'otros') > v_antes end;
  end if;
  if v_fallo then
    v_fallos := v_fallos + 1;
    delete from privado.limites_intentos l where l.clave = v_clave_pareja;
    insert into privado.limites_intentos (clave, ventana, conteo) values (v_clave_pareja, now(), v_fallos);
    if v_sin_contar then
      if not v_confianza then
        perform app.sumar_al_minuto(v_clave_persona);
        perform app.sumar_al_minuto(v_clave_unidad);
        if app.cuenta_reciente(v_clave_unidad, interval '24 hours') = c_sin_contar_unidad then
          perform app.avisar_techo_de_pin(v_unidad);
        end if;
        if app.cuenta_reciente(v_clave_persona, interval '24 hours') = c_sin_contar_persona then
          perform app.fn_notificar(p.servicio_id, 'pin_persona_frenada', 'atencion',
            format('Muchos intentos con el nombre de %s', p.nombre_completo),
            'pin_persona_frenada:' || p.id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDD'),
            'Hubo muchos PIN equivocados con su nombre desde redes que no son las del hospital. Desde ellas su entrada con PIN espera hasta mañana; en el hospital, en su teléfono de siempre y con su huella entra igual. Si no fue ella, alguien podría estar probando su PIN.',
            null, 'personal', p.id);
        end if;
      end if;
    else
      perform app.sumar_al_minuto(v_clave_origen);
      if not v_confianza then
        perform app.sumar_al_minuto(v_clave_contados);
        if app.cuenta_reciente(v_clave_contados, interval '24 hours') = c_contados_unidad then
          perform app.avisar_techo_de_pin(v_unidad);
        end if;
      end if;
      if not v_barrido and app.cuenta_reciente(v_clave_origen, c_ventana_origen) = c_contados_origen
         and not exists (select from public.notificaciones n
                          where n.unidad_id = v_unidad
                            and n.clave_dedupe = 'origen_frenado:' || v_unidad::text || ':'
                                                 || to_char(now() at time zone 'UTC', 'YYYYMMDD')) then
        for v_serv in select x.id from public.servicios x where x.unidad_id = v_unidad and x.activo order by x.id loop
          perform app.fn_notificar(v_serv.id, 'origen_frenado', 'atencion',
            'Muchos PIN equivocados desde una misma red',
            'origen_frenado:' || v_unidad::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDD'),
            'Desde una red hubo muchos PIN equivocados esta semana; desde ahí ya no cuentan para nadie. Quien escribe bien su PIN entra igual. Si nadie de tu gente se equivocó, alguien podría estar probando PIN.');
        end loop;
      end if;
    end if;
    -- ¿Tendrá que esperar el siguiente desde aquí?
    if v_fallos >= c_libres_pareja then
      v_listo := now() + c_esperas[least(v_fallos - c_libres_pareja + 1, array_length(c_esperas, 1))];
    else
      v_listo := null;
    end if;
    if resultado = 'incorrecto' then
      if v_listo > now() then
        resultado := 'frenado';
        pausado_hasta := v_listo;
      end if;
      return;
    end if;
  end if;
  if resultado = 'pausado' then
    select f.pausado_hasta into pausado_hasta from privado.pin_fallos f
     where f.personal_id = p.id and f.clase = 'otros';
    return;
  end if;
  if resultado <> 'ok' then
    return;
  end if;
  -- Entró bien: ese origen ya no tiene fallos con ella (los demás orígenes siguen como estaban).
  if v_clave_pareja is not null then
    delete from privado.limites_intentos l where l.clave = v_clave_pareja;
  end if;
  if not p.activo or (app.fin_de_acceso(p.id) is not null
                      and app.fin_de_acceso(p.id) < app.hoy_del_servicio(p.servicio_id)) then
    resultado := 'terminado';
    return;
  end if;
  boleto := app.emitir_boleto(p.id, 'pin', p_equipo, p_navegador, p_ip);
end $$;

-- Aviso urgente a la jefatura de cada servicio: se llegó al techo diario de PIN desde redes que no
-- son de confianza (uno al día por servicio). Interna.
create or replace function app.avisar_techo_de_pin(p_unidad uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_serv record;
begin
  for v_serv in select x.id from public.servicios x where x.unidad_id = p_unidad and x.activo order by x.id loop
    perform app.fn_notificar(v_serv.id, 'tope_pin_frenados', 'urgente',
      'Alguien está probando PIN en el hospital',
      'tope_pin_frenados:' || p_unidad::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDD'),
      'Muchos PIN equivocados en 24 h desde redes que no son las de siempre del hospital. Desde esas redes la entrada con PIN queda en espera hasta mañana. En la red del hospital, en los teléfonos de siempre y con la huella todo sigue igual.');
  end loop;
end $$;
revoke all on function app.avisar_techo_de_pin(uuid) from public, anon, authenticated, service_role;

-- ── 3. Códigos ─────────────────────────────────────────────────────────────────
create or replace function app.intento_de_codigo(p_unidad uuid, p_huella bytea, p_equipo bytea)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_equipo is null or octet_length(p_equipo) <> 32 then
    raise exception 'Equipo inválido' using errcode = '22023';
  end if;
  perform app.huella_partes(p_huella);
  if p_unidad is null then
    return;
  end if;
  if not app.registrar_intento('codigo:' || p_unidad::text || ':' || encode(p_equipo, 'hex'), 20,
                               interval '10 minutes') then
    raise exception 'Demasiados intentos' using errcode = '54000';
  end if;
end $$;

-- ¿Tiene esa persona un código vigente en la unidad (algo que adivinar)? Interna.
create or replace function app.hay_codigo_que_probar(p_unidad uuid, p_persona uuid)
returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p_unidad is not null and p_persona is not null and exists (
    select from privado.codigos_acceso c
     where c.personal_id = p_persona and c.unidad_id = p_unidad
       and c.usado_en is null and c.anulado_en is null and c.vence_en > now())
$$;
revoke all on function app.hay_codigo_que_probar(uuid, uuid) from public, anon, authenticated, service_role;

drop function app.revisar_codigo(text, uuid, bytea, bytea);
drop function app.canjear_codigo(text, uuid, bytea, bytea, text, inet);

create function app.revisar_codigo(p_hospital text, p_persona uuid, p_huella bytea, p_equipo bytea,
                                   out resultado text, out nombre text, out tipo text,
                                   out restantes integer, out comprobado boolean)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  c record;
begin
  perform app.intento_de_codigo(v_unidad, p_huella, p_equipo);
  comprobado := app.hay_codigo_que_probar(v_unidad, p_persona);
  c := app.comprobar_codigo(v_unidad, p_persona, p_huella);
  resultado := c.resultado;
  nombre := c.nombre;
  tipo := c.tipo;
  restantes := c.restantes;
end $$;

create function app.canjear_codigo(p_hospital text, p_persona uuid, p_huella bytea, p_equipo bytea,
                                   p_navegador text, p_ip inet,
                                   out resultado text, out persona uuid, out nombre text,
                                   out tipo text, out boleto text, out restantes integer,
                                   out comprobado boolean)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  c record;
begin
  perform app.intento_de_codigo(v_unidad, p_huella, p_equipo);
  comprobado := app.hay_codigo_que_probar(v_unidad, p_persona);
  c := app.comprobar_codigo(v_unidad, p_persona, p_huella);
  resultado := c.resultado;
  restantes := c.restantes;
  if resultado <> 'ok' then
    return;
  end if;
  persona := p_persona;
  nombre := c.nombre;
  tipo := c.tipo;
  boleto := app.emitir_boleto(p_persona, 'codigo', p_equipo, p_navegador, p_ip, c.codigo_id);
end $$;

-- ── Tarea diaria (parte de 0825): prefijos por rango y las cuentas nuevas ──────
create or replace function app.mantener_accesos_servicio(p_servicio uuid)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  hoy date := app.hoy_del_servicio(p_servicio);
  v_unidad uuid := (select s.unidad_id from public.servicios s where s.id = p_servicio);
  r record;
  n integer := 0;
begin
  for r in
    select s.* from public.sesiones_dispositivo s
     where s.servicio_id = p_servicio and s.revocada_en is null and app.estado_de_sesion(s) = 'cerrada'
  loop
    update public.sesiones_dispositivo set revocada_en = now() where id = r.id and revocada_en is null;
    perform app.registrar_evento_acceso(r.servicio_id,
      case when r.nombre_fijo and exists (select from public.personal p
                                           where p.id = r.personal_declarado_id and app.fin_de_acceso(p.id) < hoy)
           then 'acceso_vencido' else 'sesion_inactiva_cerrada' end,
      r.personal_declarado_id, r.id);
    n := n + 1;
  end loop;

  -- Transición terminada (0823: solo si su plazo ya empezó y venció).
  if not app.transicion_vigente(p_servicio) then
    for r in
      select s.* from public.sesiones_dispositivo s
       where s.servicio_id = p_servicio and s.revocada_en is null and s.origen = 'enlace'
         and not s.compartida and s.migrada_en is null and (s.nombre_fijo or s.ambito = 'personal')
    loop
      update public.sesiones_dispositivo set revocada_en = now() where id = r.id and revocada_en is null;
      perform app.registrar_evento_acceso(r.servicio_id, 'sesion_inactiva_cerrada', r.personal_declarado_id,
                                          r.id, 'los enlaces se apagaron');
      n := n + 1;
    end loop;
    update privado.enlaces_acceso e set revocado_en = now()
     where e.servicio_id = p_servicio and e.revocado_en is null and not e.para_piso
       and (e.personal_id is not null or e.ambito = 'personal');
  end if;

  update privado.enlaces_acceso e set revocado_en = now()
    from public.personal p
   where e.personal_id = p.id and e.servicio_id = p_servicio and p.servicio_id = p_servicio
     and e.revocado_en is null and app.fin_de_acceso(p.id) < hoy;

  for r in
    select p.* from public.personal p
     where p.servicio_id = p_servicio and p.activo and app.fin_de_acceso(p.id) between hoy and hoy + 7
  loop
    perform app.fn_notificar(r.servicio_id, 'rotante_por_vencer', 'atencion',
      format('El acceso de %s termina el %s', r.nombre_completo, to_char(app.fin_de_acceso(r.id), 'DD/MM/YYYY')),
      'rotante_por_vencer:' || r.id::text || ':' || app.fin_de_acceso(r.id)::text,
      'Si sigue en el servicio, cambia su fecha de fin en la plantilla.', null, 'personal', r.id);
  end loop;

  -- Cuentas de intentos de la unidad del servicio ya caducadas (0824, 0825 y 0828). Por rango de
  -- prefijo (quinta auditoría, 5: en LIKE «_» es comodín y el índice no se usaba).
  if v_unidad is not null then
    delete from privado.limites_intentos l
     where (app.con_prefijo(l.clave, 'codigo_persona:' || v_unidad::text || ':') and l.ventana < now() - interval '8 days')
        or (app.con_prefijo(l.clave, 'pin_par:' || v_unidad::text || ':') and l.ventana < now() - interval '30 days')
        or (app.con_prefijo(l.clave, 'pin_contados_origen:' || v_unidad::text || ':') and l.ventana < now() - interval '8 days')
        or (app.con_prefijo(l.clave, 'origen_exito:' || v_unidad::text || ':') and l.ventana < now() - interval '8 days')
        or (app.con_prefijo(l.clave, 'pin_sin_contar_persona:' || v_unidad::text || ':') and l.ventana < now() - interval '2 days')
        or (l.clave in ('pin_sin_contar:' || v_unidad::text, 'pin_contados_fuera:' || v_unidad::text,
                        'codigo_fallos_unidad:' || v_unidad::text)
            and l.ventana < now() - interval '2 days');
  end if;
  -- Cuarta auditoría (I): cualquier otra cuenta de la unidad (registrar_intento por equipo:
  -- 'entrar_con_pin:<unidad>:…', 'codigo:<unidad>:…', 'buscar_personas:<unidad>:…'…) a los 8 días.
  -- Y las que no llevan unidad (el freno por IP del servidor: la clave es un HMAC): a los 8 días;
  -- repetirlo en cada servicio no cambia nada.
  if v_unidad is not null then
    delete from privado.limites_intentos l
     where l.clave like '%' || v_unidad::text || '%' and l.clave not like 'pin_par:%'
       and l.ventana < now() - interval '8 days';
  end if;
  delete from privado.limites_intentos l
   where l.clave !~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
     and l.ventana < now() - interval '8 days';
  return n;
end $$;

-- ── 6. El freno por IP del servidor se llenó: un aviso al día por servicio ─────
create or replace function app.registrar_freno_ip(p_hospital text, p_operacion text)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  v_que text := case p_operacion when 'entrar_con_pin' then 'la entrada con PIN'
                                 when 'pin_sin_comprobar' then 'la entrada con PIN'
                                 when 'codigo_entrada' then 'la entrada con código'
                                 when 'codigo_sin_comprobar' then 'la entrada con código'
                                 when 'buscar_personas' then 'la búsqueda de nombres' end;
  v_serv record;
begin
  if v_unidad is null or v_que is null then
    return;
  end if;
  for v_serv in select x.id from public.servicios x where x.unidad_id = v_unidad and x.activo order by x.id loop
    perform app.fn_notificar(v_serv.id, 'freno_ip_lleno', 'urgente',
      format('Demasiados intentos desde una red: %s se detuvo un rato', v_que),
      'freno_ip_lleno:' || v_unidad::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDD'),
      'Desde una misma red llegaron demasiados intentos fallidos en poco tiempo y el servidor la frenó unos minutos. Si es la red del hospital y nadie de tu gente tuvo problemas, alguien podría estar probando PIN o códigos.');
  end loop;
end $$;

-- ── 7. La versión de los códigos de un alta en bloque, solo de la unidad ───────
drop function app.version_de_codigos_nuevos(bytea[], smallint);
create function app.version_de_codigos_nuevos(p_unidad uuid, p_huellas bytea[], p_version smallint)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_marcados integer;
begin
  if p_unidad is null or p_version is null or p_version not between 2 and 32767 or p_huellas is null
     or cardinality(p_huellas) not between 1 and 200
     or exists (select from unnest(p_huellas) h where h is null or octet_length(h) <> 32) then
    raise exception 'Huellas o versión inválidas' using errcode = '22023';
  end if;
  update privado.codigos_acceso c set pimienta_version = p_version
   where c.unidad_id = p_unidad and c.huella = any (p_huellas) and c.pimienta_version is null
     and c.usado_en is null and c.anulado_en is null and c.creado_en > now() - interval '10 minutes';
  get diagnostics v_marcados = row_count;
  return v_marcados;
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.entrar_con_pin(text, uuid, text, bytea, text, inet) from public, anon, authenticated, service_role;
grant execute on function app.entrar_con_pin(text, uuid, text, bytea, text, inet) to service_role;
revoke all on function app.revisar_codigo(text, uuid, bytea, bytea) from public, anon, authenticated, service_role;
grant execute on function app.revisar_codigo(text, uuid, bytea, bytea) to service_role;
revoke all on function app.canjear_codigo(text, uuid, bytea, bytea, text, inet) from public, anon, authenticated, service_role;
grant execute on function app.canjear_codigo(text, uuid, bytea, bytea, text, inet) to service_role;
revoke all on function app.version_de_codigos_nuevos(uuid, bytea[], smallint) from public, anon, authenticated, service_role;
grant execute on function app.version_de_codigos_nuevos(uuid, bytea[], smallint) to service_role;
revoke all on function app.mantener_accesos_servicio(uuid) from public, anon, authenticated, service_role;
revoke all on function app.registrar_freno_ip(text, text) from public, anon, authenticated, service_role;
grant execute on function app.registrar_freno_ip(text, text) to service_role;
revoke all on function app.intento_de_codigo(uuid, bytea, bytea) from public, anon, authenticated, service_role;
