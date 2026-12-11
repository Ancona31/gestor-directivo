-- 0825 · Acceso: lo mínimo en la búsqueda de nombres y frenos por origen antes de castigar a la
-- persona o al hospital (auditoría de arranque, docs/especificacion/origen/acceso.md «Arranque y
-- auditoría externa (10 dic 2026, noche)», hallazgo G4).
--
-- 1. app.buscar_personas (parte de 0819, MISMA firma): devuelve solo lo que la pantalla necesita
--    para elegir el nombre:
--      ref     el id con el que se elige (sin él no se puede pedir el PIN o el código);
--      nombre  lo que se busca;
--      grupo   «Médico de base», «Residente», «Proveedor»… (dos homónimos de grupos distintos);
--      detalle el servicio (homónimos de dos servicios del mismo hospital), «Colegiada · <servicio
--              de origen>» o la empresa del proveedor (especificación §2.4).
--    Se quita app.detalle_persona (grado y GUARDIA del residente): decía a cualquiera con la
--    dirección en qué guardia está cada residente, y no hace falta para elegir el nombre.
-- 2. app.entrar_con_pin (parte de 0815, MISMA firma; segunda y tercera auditoría): un freno por
--    ORIGEN (la IP; las IPv6 por su /56, que contiene el /64 de un cliente; sin IP, el equipo) que
--    acota las ADIVINANZAS sin apagar ni pausar a nadie por lo que hacen otros:
--      · Cada pareja (persona, origen) tiene 4 fallos «libres»: se comprueban y cuentan como
--        siempre (pausa a los 5 de la persona, apagado a los 10, tope del hospital).
--      · Con 4 fallos de la pareja (en 30 días) o con 20 PIN equivocados desde ese origen en los
--        últimos 15 minutos (contra quien sea), el origen queda FRENADO para esa persona. Desde ahí,
--        un intento se comprueba solo cuando le toca: el primero enseguida, el siguiente 2 h después
--        del último fallo, luego 8 h, luego 24 h (y 24 h en adelante). Además, por persona, a lo más
--        3 intentos frenados en 24 h sumando TODOS los orígenes. Antes de que le toque, el intento NO
--        se comprueba (no revela nada): 'en_espera', con la hora en pausado_hasta.
--      · Un intento frenado que se comprueba y falla responde 'frenado' (con la hora del siguiente)
--        y NO cuenta para la pausa, ni para el apagado, ni para el tope del hospital (app.comprobar_pin
--        con p_origen_frenado, 0824). El correcto entra y borra el freno de esa pareja.
--      · Un equipo que esa persona ya usó (cookie de equipo de una de sus sesiones NO revocadas) no
--        es un origen: ni se frena ni suma.
--      · La jefatura recibe un aviso cuando un origen queda frenado (a lo más uno por hora y unidad,
--        en cada servicio de la unidad).
--    Candados (carrera de la tercera auditoría): antes de leer las cuentas se toman, en este orden,
--    pg_advisory_xact_lock del origen y de la persona; después app.comprobar_pin bloquea la fila de
--    privado.pin_fallos. Nadie toma esos candados en otro orden (fn_desbloquear_con_pin y las demás
--    solo toman la fila), así que no hay interbloqueos. Los intentos simultáneos desde un origen se
--    forman: 12 a la vez contra una persona dan 4 'incorrecto', 1 'frenado' y 7 'en_espera'.
--
--    Conjeturas útiles de un atacante contra UNA persona en 30 días (PIN de 6, ~10^6 posibles):
--      Antes (8c8827a), 1 origen: 4 libres + 6 frenados = 10 en segundos y el PIN quedaba APAGADO
--        sin avisar a la jefatura (el fallo frenado sí sumaba al apagado). 1000 orígenes: igual, 10
--        y apagado; y con 100 intentos se apagaban 10 PIN sin un solo aviso.
--      Ahora, 1 origen: 4 libres + frenados a las 0 h, 2 h, 10 h y luego cada 24 h (34 h, 58 h, …,
--        706 h) = 4 + 32 = 36, ninguno apaga ni pausa (el tope de 3 frenados por persona al día no
--        estorba: el horario ya da 3 el primer día y 1 los demás). 1000 orígenes: los libres de
--        cada origen sí cuentan (pausa a los 5, apagado a los 10 de la persona, CON aviso a la
--        persona y a la jefatura): a lo más 10 libres antes del apagado; los frenados, a lo más 3
--        al día por persona: 90 en 30 días. Total ≤ 100 (probabilidad ≤ 10^-4 de acertar un PIN).
--        Apagar el PIN de alguien solo se logra con fallos libres desde varios orígenes, que pasan
--        por la pausa, sus avisos y el tope del hospital.
--    El dueño: desde su equipo de siempre, con su huella o desde otra red entra siempre. Desde un
--    equipo nuevo en la misma red, entra a la primera aunque otros hayan fallado ahí (el primer
--    intento frenado se comprueba enseguida); solo si alguien gastó a propósito sus intentos desde
--    esa red espera a la hora que se le dice, o la jefatura le quita la espera («Quitar pausa»).
--    Cuentan para la ventana del origen los 'incorrecto', 'pausado' y 'apagado' comprobados.
-- 3. Disparador pin_nuevo_libera_origenes (privado.pines): un PIN nuevo o cambiado borra los frenos
--    de esa persona. app.fn_desbloquear_pin («Quitar pausa» de la jefatura; parte de 0819, MISMA
--    firma) también los borra.
-- 4. app.mantener_accesos_servicio (parte de 0817; la tarea diaria, servicio por servicio): las
--    cuentas 'codigo_persona:' duran 8 días desde su primer fallo (0824; antes se borraban cada
--    día, lo que reiniciaba la cuenta); las parejas (persona, origen), 30 días desde su último
--    fallo; las demás cuentas de los frenos, 2 días.
-- 5. app.freno_por_ip(clave, maximo, ventana, sumar) → boolean                        [service_role]
--    El freno por IP del SERVIDOR (privilegiado/entrada.ts), con ventana deslizante por minuto: true
--    si lo contado en la ventana está por debajo del máximo; con sumar, además cuenta este (solo si
--    entra: lo rechazado no alarga la espera de los demás). El
--    servidor cuenta solo los FALLOS de la entrada con PIN y con código (los «ok» nunca), y cada
--    búsqueda de nombre. La clave llega ya resumida (HMAC del servidor).
--
-- Reglas de varias unidades: cada cuenta lleva la unidad en su clave; la unidad sale del código del
-- hospital (app.unidad_de_codigo) o del servicio que procesa la tarea; nada viene del cliente.

-- ── Origen de un intento ───────────────────────────────────────────────────────
-- IPv4: la dirección; IPv6: su red /56 (tercera auditoría: por /64, quien tiene un /48 tendría
-- 65 536 orígenes; con /56, 256; el /64 de un cliente queda dentro de un solo origen). Nulo sin IP.
-- Interna.
create or replace function app.origen_de_ip(p_ip inet)
returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_ip is null then null
              when family(p_ip) = 6 then host(network(set_masklen(p_ip, 56))) || '/56'
              else host(p_ip) end
$$;
revoke all on function app.origen_de_ip(inet) from public, anon, authenticated, service_role;

-- Ventana deslizante por minuto. app.sumar_al_minuto suma 1 a la clave en el minuto en curso;
-- app.cuenta_reciente suma lo de la clave en el último intervalo. Internas.
create or replace function app.sumar_al_minuto(p_clave text)
returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into privado.limites_intentos as l (clave, ventana, conteo)
  values (p_clave, date_trunc('minute', now()), 1)
  on conflict on constraint limites_intentos_pkey do update set conteo = l.conteo + 1
$$;
revoke all on function app.sumar_al_minuto(text) from public, anon, authenticated, service_role;

create or replace function app.cuenta_reciente(p_clave text, p_intervalo interval)
returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(sum(l.conteo), 0)::integer from privado.limites_intentos l
   where l.clave = p_clave and l.ventana > now() - p_intervalo
$$;
revoke all on function app.cuenta_reciente(text, interval) from public, anon, authenticated, service_role;

-- ── 1. Búsqueda de nombres: lo mínimo ──────────────────────────────────────────
create or replace function app.buscar_personas(p_hospital text, p_texto text, p_equipo bytea)
returns table (ref uuid, nombre text, grupo text, detalle text)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  v_palabras text[];
begin
  if v_unidad is null then
    return;
  end if;
  if p_equipo is null or octet_length(p_equipo) <> 32 then
    raise exception 'Equipo inválido' using errcode = '22023';
  end if;
  v_palabras := app.palabras_de_busqueda(p_texto);
  if length(array_to_string(v_palabras, '')) < 3 then
    return;
  end if;
  if not app.registrar_intento('buscar_personas:' || v_unidad::text || ':' || encode(p_equipo, 'hex'), 30,
                               interval '10 minutes') then
    raise exception 'Demasiadas búsquedas' using errcode = '54000';
  end if;
  return query
    select p.id, p.nombre_completo, p.tipo::text,
           case when p.tipo in ('colegiada_medico', 'colegiada_asistente')
                then concat_ws(' · ', 'Colegiada', c.servicio_origen_nombre)
                when p.tipo = 'proveedor' then m.empresa_nombre
                else sv.nombre end
      from public.personal p
      join public.servicios sv on sv.id = p.servicio_id and sv.unidad_id = v_unidad and sv.activo
      left join public.colegiada_miembros c on c.personal_id = p.id and c.servicio_id = p.servicio_id
      left join public.proveedores_miembros m on m.personal_id = p.id and m.servicio_id = p.servicio_id
     where p.unidad_id = v_unidad and p.activo
       and app.nombre_coincide(p.nombre_completo, v_palabras)
       and app.persona_de_entrada(p.id, v_unidad)
     order by p.nombre_completo, p.id
     limit 6;
end $$;

-- ── 2. Entrar con PIN: acotar adivinanzas sin castigar al dueño ────────────────
-- Borra los frenos de una persona: sus parejas (persona, origen) y su cuenta diaria. Interna.
create or replace function app.liberar_frenos_de_persona(p_unidad uuid, p_persona uuid)
returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  delete from privado.limites_intentos l
   where l.clave like 'pin_par:' || p_unidad::text || ':%:' || p_persona::text
      or l.clave = 'pin_frenado_persona:' || p_unidad::text || ':' || p_persona::text
$$;
revoke all on function app.liberar_frenos_de_persona(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function app.entrar_con_pin(p_hospital text, p_persona uuid, p_prehash text,
                                              p_equipo bytea, p_navegador text, p_ip inet,
                                              out resultado text, out boleto text,
                                              out pausado_hasta timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c_libres constant integer := 4;                    -- fallos «libres» por pareja (persona, origen)
  c_esperas constant interval[] := array[interval '0', interval '2 hours', interval '8 hours',
                                         interval '24 hours'];
  c_pareja_dura constant interval := interval '30 days';
  c_por_origen constant integer := 20;               -- equivocados desde un origen …
  c_ventana_origen constant interval := interval '15 minutes';   -- … en esta ventana
  c_frenados_dia constant integer := 3;              -- intentos frenados por persona en 24 h
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  p public.personal;
  v_origen text;
  v_clave_origen text;
  v_clave_pareja text;
  v_clave_dia text;
  v_pareja privado.limites_intentos;
  v_fallos integer := 0;            -- fallos de la pareja (sin caducar)
  v_ultimo timestamptz;             -- su último fallo
  v_efectivos integer;
  v_listo timestamptz;
  v_reconocido boolean := false;
  v_frenado boolean := false;
  v_marca text := to_char(now() at time zone 'UTC', 'YYYYMMDDHH24');
  v_serv record;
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
    if app.tope_hospital_vigente(v_unidad) then
      resultado := 'tope_hospital';
      select max(e.ocurrido_en) + interval '15 minutes' into pausado_hasta
        from public.eventos_acceso e
       where e.unidad_id = v_unidad and e.tipo = 'tope_hospital';
      return;
    end if;
    select x.* into p
      from public.personal x
     where x.id = p_persona and x.unidad_id = v_unidad and app.persona_de_entrada(x.id, v_unidad);
    -- Un equipo que esa persona ya usó (en una sesión no revocada) no es un origen sospechoso.
    v_reconocido := p.id is not null and exists (
      select from public.sesiones_dispositivo s
       where s.personal_declarado_id = p.id and s.unidad_id = v_unidad and s.equipo = p_equipo
         and s.revocada_en is null);
    if not v_reconocido then
      -- El origen: la IP (IPv6, su /56) o, sin IP, el equipo. En la clave va su md5 (largo fijo).
      v_origen := md5(coalesce(app.origen_de_ip(p_ip), 'equipo:' || encode(p_equipo, 'hex')));
      v_clave_origen := 'pin_origen:' || v_unidad::text || ':' || v_origen;
      v_clave_pareja := 'pin_par:' || v_unidad::text || ':' || v_origen || ':'
                        || coalesce(p_persona::text, '-');
      v_clave_dia := 'pin_frenado_persona:' || v_unidad::text || ':' || coalesce(p_persona::text, '-');
      -- Candados, siempre en este orden: el origen y luego la persona (comprobar_pin toma después
      -- la fila de privado.pin_fallos). Los intentos simultáneos desde un origen se forman.
      perform pg_advisory_xact_lock(hashtextextended('freno:' || v_clave_origen, 0));
      perform pg_advisory_xact_lock(hashtextextended('freno:' || v_clave_dia, 0));
      select l.* into v_pareja from privado.limites_intentos l
       where l.clave = v_clave_pareja order by l.ventana desc limit 1;
      if v_pareja.clave is not null and v_pareja.ventana > now() - c_pareja_dura then
        v_fallos := v_pareja.conteo;
        v_ultimo := v_pareja.ventana;
      end if;
      v_frenado := v_fallos >= c_libres
                or app.cuenta_reciente(v_clave_origen, c_ventana_origen) >= c_por_origen;
      if v_frenado then
        -- ¿Ya le toca? El primero frenado enseguida; luego 2 h, 8 h y 24 h tras el último fallo.
        v_efectivos := greatest(v_fallos, c_libres);
        v_listo := coalesce(v_ultimo, '-infinity'::timestamptz)
                   + c_esperas[least(v_efectivos - c_libres + 1, array_length(c_esperas, 1))];
        if app.cuenta_reciente(v_clave_dia, interval '24 hours') >= c_frenados_dia then
          v_listo := greatest(v_listo,
            (select min(l.ventana) + interval '24 hours' + interval '1 minute' from privado.limites_intentos l
              where l.clave = v_clave_dia and l.ventana > now() - interval '24 hours'));
        end if;
        if v_listo > now() then
          -- No se comprueba: no revela nada ni cuenta.
          resultado := 'en_espera';
          pausado_hasta := v_listo;
          return;
        end if;
      end if;
    end if;
  end if;

  resultado := app.comprobar_pin(p.id, 'otros', p_prehash, null, v_frenado);
  if v_clave_origen is not null and resultado in ('incorrecto', 'pausado', 'apagado') then
    perform app.sumar_al_minuto(v_clave_origen);
  end if;
  if v_clave_pareja is not null and resultado = 'incorrecto' then
    v_efectivos := case when v_frenado then greatest(v_fallos, c_libres) else v_fallos end + 1;
    delete from privado.limites_intentos l where l.clave = v_clave_pareja;
    insert into privado.limites_intentos (clave, ventana, conteo) values (v_clave_pareja, now(), v_efectivos);
    if v_frenado then
      perform app.sumar_al_minuto(v_clave_dia);
    elsif v_efectivos >= c_libres
          or app.cuenta_reciente(v_clave_origen, c_ventana_origen) >= c_por_origen then
      -- El origen acaba de quedar frenado: aviso a la jefatura (a lo más uno por hora y unidad).
      if not exists (select from public.notificaciones n
                      where n.unidad_id = v_unidad and n.clave_dedupe = 'origen_frenado:' || v_unidad::text || ':' || v_marca) then
        for v_serv in select x.id from public.servicios x where x.unidad_id = v_unidad and x.activo order by x.id loop
          perform app.fn_notificar(v_serv.id, 'origen_frenado', 'atencion',
            'Muchos PIN equivocados desde una misma red',
            'origen_frenado:' || v_unidad::text || ':' || v_marca,
            'Desde una red o un equipo hubo muchos PIN equivocados seguidos; ahí la entrada con PIN va más despacio. Quien escribe bien su PIN entra; su teléfono de siempre y la huella no cambian. Si nadie de tu gente se equivocó, alguien podría estar probando PIN.');
        end loop;
      end if;
    end if;
  end if;
  if resultado = 'incorrecto' and v_frenado then
    resultado := 'frenado';
    pausado_hasta := now() + c_esperas[least(v_efectivos - c_libres + 1, array_length(c_esperas, 1))];
    return;
  end if;
  if resultado = 'pausado' then
    select f.pausado_hasta into pausado_hasta from privado.pin_fallos f
     where f.personal_id = p.id and f.clase = 'otros';
    return;
  end if;
  if resultado <> 'ok' then
    return;
  end if;
  -- Entró bien: ese origen ya no está frenado para ella (los demás orígenes siguen como estaban:
  -- lo que un atacante gastó en otra red no se le devuelve porque ella entre).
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

-- ── 3. Un PIN nuevo libera a la persona de los frenos de origen ────────────────
create or replace function app.liberar_origenes_de_persona()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (select p.unidad_id from public.personal p where p.id = new.personal_id);
begin
  if v_unidad is not null then
    perform app.liberar_frenos_de_persona(v_unidad, new.personal_id);
  end if;
  return null;
end $$;
revoke all on function app.liberar_origenes_de_persona() from public, anon, authenticated, service_role;
create trigger pin_nuevo_libera_origenes
  after insert or update of hash on privado.pines
  for each row when (new.hash is not null)
  execute function app.liberar_origenes_de_persona();

-- «Quitar pausa» de la jefatura (parte de 0819, misma firma): también los frenos por origen.
create or replace function app.fn_desbloquear_pin(persona uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe()
     or not exists (select from public.personal p
                     where p.id = persona and p.servicio_id = v_servicio and p.unidad_id = v_unidad
                       and p.tipo in ('jefe', 'medico_base', 'residente', 'proveedor')) then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  -- Quita la pausa de las dos clases; el conteo hacia el apagado sigue (no lo borra el jefe).
  update privado.pin_fallos f set fallos_tanda = 0, pausado_hasta = null, actualizado_en = now()
   where f.personal_id = persona and f.servicio_id = v_servicio and f.unidad_id = v_unidad;
  perform app.liberar_frenos_de_persona(v_unidad, persona);
  perform app.registrar_evento_acceso(v_servicio, 'pin_desbloqueado_por_jefe', persona, null,
                                      null, auth.uid());
end $$;

-- ── 5. Freno por IP del servidor: ventana deslizante ───────────────────────────
create or replace function app.freno_por_ip(p_clave text, p_maximo integer, p_ventana interval,
                                            p_sumar boolean)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_dentro boolean;
begin
  if p_clave is null or length(p_clave) not between 8 and 200 or p_maximo is null or p_maximo < 1
     or p_ventana is null or p_ventana not between interval '1 minute' and interval '1 day' then
    raise exception 'Parámetros del freno inválidos' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('freno_ip:' || p_clave, 0));
  -- Lo de esa clave que ya salió de la ventana no se vuelve a contar.
  delete from privado.limites_intentos l where l.clave = p_clave and l.ventana <= now() - p_ventana;
  v_dentro := app.cuenta_reciente(p_clave, p_ventana) < p_maximo;
  if coalesce(p_sumar, false) and v_dentro then
    perform app.sumar_al_minuto(p_clave);
  end if;
  return v_dentro;
end $$;

-- ── 4. Tarea diaria (parte de 0817) ────────────────────────────────────────────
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

  -- Cuentas de intentos de la unidad del servicio ya caducadas (0824 y 0825).
  if v_unidad is not null then
    delete from privado.limites_intentos l
     where (l.clave like 'codigo_persona:' || v_unidad::text || ':%' and l.ventana < now() - interval '8 days')
        or (l.clave like 'pin_par:' || v_unidad::text || ':%' and l.ventana < now() - interval '30 days')
        or ((l.clave like 'pin_frenado_persona:' || v_unidad::text || ':%'
             or l.clave like 'pin_origen:' || v_unidad::text || ':%'
             or l.clave = 'codigo_fallos_unidad:' || v_unidad::text)
            and l.ventana < now() - interval '2 days');
  end if;
  return n;
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.buscar_personas(text, text, bytea) from public, anon, authenticated, service_role;
revoke all on function app.entrar_con_pin(text, uuid, text, bytea, text, inet) from public, anon, authenticated, service_role;
revoke all on function app.mantener_accesos_servicio(uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_desbloquear_pin(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_desbloquear_pin(uuid) to authenticated;
grant execute on function app.buscar_personas(text, text, bytea) to service_role;
grant execute on function app.entrar_con_pin(text, uuid, text, bytea, text, inet) to service_role;
revoke all on function app.freno_por_ip(text, integer, interval, boolean) from public, anon, authenticated, service_role;
grant execute on function app.freno_por_ip(text, integer, interval, boolean) to service_role;
