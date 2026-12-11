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
-- 2. app.entrar_con_pin (parte de 0815, MISMA firma; segunda a cuarta auditoría). El freno de la
--    entrada con PIN en un equipo nuevo. La matriz de escenarios que lo decide está en
--    supabase/tests/825_acceso_frenos_escenarios.sql (relevo, insider, pausados, víctima elegida,
--    barrido de 30 días, apagado en masa) y la concurrencia en concurrencia_acceso.sh; vale solo si
--    todos pasan a la vez. Origen: la IP (IPv4) o su /48 (IPv6; quien tiene un /48 es UN origen); sin
--    IP, el equipo. Un equipo que la persona ya usó (sesión NO revocada) no es un origen.
--    Solo cuentan los PIN COMPROBADOS y equivocados contra alguien que existe: ni 'pausado', ni
--    'apagado', ni 'configuracion', ni las refs que no existen (no hay nada que adivinar).
--
--    a) Pareja (persona, origen): sus fallos en 30 días. Con menos de 4, cada intento se comprueba
--       al momento. Desde el 4.º, el siguiente también al momento y luego 2 h, 8 h y 24 h después
--       del último fallo (en_espera entre tanto, sin comprobar nada). El acierto desde ese origen la
--       borra. Acota lo que un origen saca de UNA persona: 4 + 32 en 30 días.
--    b) Fallos «contados» (pausa a los 5, apagado a los 10, tope del hospital, como siempre): solo
--       los de una pareja con menos de 4 desde un origen que en los últimos 7 días no ha juntado 10
--       contados. Un origen así está «barrido»: lo suyo ya no castiga a nadie. Así una IP apaga a lo
--       más 1 PIN por semana (10 contados) y el tope del hospital (200 en 1 h) pide 20 orígenes
--       nuevos; un /48 es uno. El relevo de la mañana barre la IP del hospital y no pasa nada: en un
--       origen barrido todos siguen entrando igual.
--    c) Lo que no cuenta («frenado») tiene presupuesto: por unidad, 100 en 24 h (sin contar los dos
--       primeros fallos de cada pareja, que son los errores de dedo); por persona, 10 en 24 h. Al
--       agotarse el de la unidad, aviso urgente a la jefatura (uno al día) y desde ahí, en orígenes
--       barridos o parejas frenadas, solo se comprueban los dos primeros intentos de cada pareja:
--       quien se equivoca una vez entra al segundo. Al agotarse el de la persona, aviso a la
--       jefatura con su nombre (uno al día) y desde ahí solo se comprueba el PRIMER intento desde
--       cada origen: la persona, con su PIN bueno en un equipo nuevo en una red donde no ha fallado,
--       entra a la primera; el atacante, para cada intento más, necesita otro origen barrido (que
--       le costó 10 fallos contados contra otros).
--    d) Aviso a la jefatura cuando un origen queda barrido (a lo más uno al día por unidad).
--    'frenado': PIN equivocado y el siguiente desde ahí tendrá que esperar (pausado_hasta).
--    'en_espera': no se comprobó; pausado_hasta dice cuándo.
--    Lo medido (escenarios) y las cuentas de conjeturas van en la matriz y en
--    docs/especificacion/acceso.md §3.
--    Candados: el del origen y el de la persona (consultivos), luego la fila de la pareja (FOR
--    UPDATE), luego app.comprobar_pin bloquea privado.pines y después privado.pin_fallos. Definir o
--    restablecer un PIN toma privado.pines y su disparador borra las parejas con SKIP LOCKED (no
--    espera a nadie), así que no hay ciclo (cuarta auditoría, G).
-- 3. Disparador pin_nuevo_libera_origenes (privado.pines): un PIN nuevo o cambiado borra las parejas
--    de esa persona. app.fn_desbloquear_pin («Quitar pausa» de la jefatura; parte de 0819, MISMA
--    firma y permisos) también. app.fn_quitar_espera_colegiada(persona) [authenticated] (cuarta
--    auditoría, L): lo mismo, para el moderador con la gente de su colegiada.
-- 4. app.mantener_accesos_servicio (parte de 0817; la tarea diaria, servicio por servicio): las
--    cuentas 'codigo_persona:' duran 8 días desde su primer fallo (0824; antes se borraban cada
--    día, lo que reiniciaba la cuenta); las parejas (persona, origen), 30 días desde su último
--    fallo. Y las demás cuentas de privado.limites_intentos de su unidad (registrar_intento por
--    equipo) y las que no llevan unidad (freno por IP del servidor) se borran a los 8 días de su
--    última ventana: la tabla no crece sin fin (cuarta auditoría, I).
-- 5. app.freno_por_ip(clave, maximo, ventana, sumar) → boolean                        [service_role]
--    El freno por IP del SERVIDOR (privilegiado/entrada.ts), con ventana deslizante por minuto: true
--    si lo contado en la ventana está por debajo del máximo; con sumar, además cuenta este (solo si
--    entra: lo rechazado no alarga la espera de los demás). El
--    servidor cuenta solo los FALLOS de la entrada con PIN y con código (los «ok» nunca), y cada
--    búsqueda de nombre. La clave llega ya resumida (HMAC del servidor).
-- 6. app.registrar_freno_ip(p_hospital, p_operacion) → void                          [service_role]
--    El servidor la llama cuando su freno por IP se llena (entrada con PIN, código o búsqueda): aviso
--    a la jefatura de cada servicio de esa unidad, a lo más uno por hora y operación.
--
-- Reglas de varias unidades: cada cuenta lleva la unidad en su clave; la unidad sale del código del
-- hospital (app.unidad_de_codigo) o del servicio que procesa la tarea; nada viene del cliente.

-- ── Origen de un intento ───────────────────────────────────────────────────────
-- IPv4: la dirección; IPv6: su red /48 (cuarta auditoría: quien tiene un /48 es UN origen; el /64 o
-- el /56 de un cliente quedan dentro). Nulo sin IP. Interna. El servidor agrupa igual
-- (privilegiado/entrada.ts).
create or replace function app.origen_de_ip(p_ip inet)
returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_ip is null then null
              when family(p_ip) = 6 then host(network(set_masklen(p_ip, 48))) || '/48'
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
-- Las parejas de una persona se buscan por prefijo ('pin_par:<unidad>:<persona>:…'): con este índice
-- definir un PIN no recorre toda la tabla (un recorrido por cada PIN nuevo pesaba con la tabla grande).
create index if not exists limites_intentos_clave_prefijo on privado.limites_intentos (clave text_pattern_ops);

-- Borra los frenos de una persona: sus parejas (persona, origen) y su presupuesto de 24 h. Interna.
-- Con SKIP LOCKED: la fila que una entrada en curso tiene tomada no se espera (la actualiza ella al
-- terminar); así definir un PIN nunca espera a una entrada que espera a ese PIN (cuarta auditoría, G).
create or replace function app.liberar_frenos_de_persona(p_unidad uuid, p_persona uuid)
returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  delete from privado.limites_intentos l
   where (l.clave, l.ventana) in (
     select x.clave, x.ventana from privado.limites_intentos x
      where x.clave like 'pin_par:' || p_unidad::text || ':' || p_persona::text || ':%'
         or x.clave = 'pin_sin_contar_persona:' || p_unidad::text || ':' || p_persona::text
        for update skip locked)
$$;
revoke all on function app.liberar_frenos_de_persona(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function app.entrar_con_pin(p_hospital text, p_persona uuid, p_prehash text,
                                              p_equipo bytea, p_navegador text, p_ip inet,
                                              out resultado text, out boleto text,
                                              out pausado_hasta timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c_libres_pareja constant integer := 4;            -- a) fallos al momento por pareja
  c_esperas constant interval[] := array[interval '0', interval '2 hours', interval '8 hours',
                                         interval '24 hours'];
  c_pareja_dura constant interval := interval '30 days';
  c_contados_origen constant integer := 10;         -- b) contados por origen …
  c_ventana_origen constant interval := interval '7 days';   -- … en esta ventana
  c_gracia constant integer := 2;                   -- c) intentos de cada pareja que no gastan presupuesto
  c_presupuesto_unidad constant integer := 100;     -- c) no contados por unidad en 24 h
  c_presupuesto_persona constant integer := 10;     -- c) no contados por persona en 24 h
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  p public.personal;
  v_origen text;
  v_clave_origen text;
  v_clave_pareja text;
  v_clave_unidad text;
  v_clave_persona text;
  v_pareja privado.limites_intentos;
  v_fallos integer := 0;            -- fallos de la pareja (sin caducar)
  v_ultimo timestamptz;             -- su último fallo
  v_barrido boolean := false;
  v_sin_contar boolean := false;    -- este intento, si falla, no cuenta para la persona
  v_gasta boolean := false;         -- y gasta presupuesto de la unidad
  v_listo timestamptz;
  v_reconocido boolean := false;
  v_antes integer;
  v_fallo boolean := false;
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
    -- Primero por su id (llave primaria) y luego la regla de entrada: así el planificador nunca
    -- evalúa app.persona_de_entrada fila por fila sobre toda la plantilla.
    select x.* into p from public.personal x where x.id = p_persona and x.unidad_id = v_unidad;
    if p.id is not null and not app.persona_de_entrada(p.id, v_unidad) then
      p := null;
    end if;
    -- Un equipo que esa persona ya usó (en una sesión no revocada) no es un origen sospechoso.
    v_reconocido := p.id is not null and exists (
      select from public.sesiones_dispositivo s
       where s.personal_declarado_id = p.id and s.unidad_id = v_unidad and s.equipo = p_equipo
         and s.revocada_en is null);
    -- Sin persona (ref que no existe) no hay nada que adivinar ni que contar.
    if p.id is not null and not v_reconocido then
      v_origen := md5(coalesce(app.origen_de_ip(p_ip), 'equipo:' || encode(p_equipo, 'hex')));
      v_clave_origen := 'pin_contados_origen:' || v_unidad::text || ':' || v_origen;
      v_clave_pareja := 'pin_par:' || v_unidad::text || ':' || p.id::text || ':' || v_origen;
      v_clave_unidad := 'pin_sin_contar:' || v_unidad::text;
      v_clave_persona := 'pin_sin_contar_persona:' || v_unidad::text || ':' || p.id::text;
      -- Candados, siempre en este orden: origen, persona, fila de la pareja; luego comprobar_pin
      -- (privado.pines y privado.pin_fallos). Los intentos simultáneos desde un origen se forman.
      perform pg_advisory_xact_lock(hashtextextended('freno:' || v_clave_origen, 0));
      perform pg_advisory_xact_lock(hashtextextended('freno:' || v_clave_persona, 0));
      select l.* into v_pareja from privado.limites_intentos l
       where l.clave = v_clave_pareja order by l.ventana desc limit 1 for update;
      if v_pareja.clave is not null and v_pareja.ventana > now() - c_pareja_dura then
        v_fallos := v_pareja.conteo;
        v_ultimo := v_pareja.ventana;
      end if;
      v_barrido := app.cuenta_reciente(v_clave_origen, c_ventana_origen) >= c_contados_origen;
      v_sin_contar := v_barrido or v_fallos >= c_libres_pareja;
      -- a) La escalera de la pareja.
      if v_fallos >= c_libres_pareja then
        v_listo := v_ultimo + c_esperas[least(v_fallos - c_libres_pareja + 1, array_length(c_esperas, 1))];
      end if;
      if v_sin_contar then
        if app.cuenta_reciente(v_clave_persona, interval '24 hours') >= c_presupuesto_persona then
          -- c) Sin presupuesto de la persona: solo el primer intento desde cada origen (no cuenta ni
          -- gasta el de la unidad; el origen ya está barrido, así que costó 10 contados ajenos).
          if v_fallos > 0 then
            v_listo := greatest(v_listo, app.libre_desde(v_clave_persona, c_presupuesto_persona));
          end if;
        elsif v_fallos >= c_gracia then
          v_gasta := true;
          if app.cuenta_reciente(v_clave_unidad, interval '24 hours') >= c_presupuesto_unidad then
            -- c) Sin presupuesto de la unidad: solo los dos primeros de cada pareja.
            v_listo := greatest(v_listo, app.libre_desde(v_clave_unidad, c_presupuesto_unidad));
          end if;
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
  -- ¿Fue un PIN equivocado de verdad? Sin contar: 'incorrecto'. Contado: si sumó a la persona (el
  -- que la pausa o la apaga responde 'pausado' o 'apagado' y también es un fallo).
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
      perform app.sumar_al_minuto(v_clave_persona);
      if v_gasta then
        perform app.sumar_al_minuto(v_clave_unidad);
        if app.cuenta_reciente(v_clave_unidad, interval '24 hours') = c_presupuesto_unidad then
          for v_serv in select x.id from public.servicios x where x.unidad_id = v_unidad and x.activo order by x.id loop
            perform app.fn_notificar(v_serv.id, 'tope_pin_frenados', 'urgente',
              'Alguien está probando PIN en el hospital',
              'tope_pin_frenados:' || v_unidad::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDD'),
              'Muchos PIN equivocados desde redes ya frenadas en 24 h. Desde esas redes la entrada con PIN se volvió más estricta: quien se equivoca una vez entra al segundo intento; después espera. El teléfono de siempre y la huella no cambian.');
          end loop;
        end if;
      end if;
      if app.cuenta_reciente(v_clave_persona, interval '24 hours') = c_presupuesto_persona then
        perform app.fn_notificar(p.servicio_id, 'pin_persona_frenada', 'atencion',
          format('Muchos intentos con el nombre de %s', p.nombre_completo),
          'pin_persona_frenada:' || p.id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDD'),
          'Hubo muchos PIN equivocados con su nombre desde redes desconocidas. Su teléfono de siempre y su huella siguen igual. Si no fue ella, puede que alguien esté probando su PIN.',
          null, 'personal', p.id);
      end if;
    else
      perform app.sumar_al_minuto(v_clave_origen);
      if not v_barrido and app.cuenta_reciente(v_clave_origen, c_ventana_origen) = c_contados_origen
         and not exists (select from public.notificaciones n
                          where n.unidad_id = v_unidad
                            and n.clave_dedupe = 'origen_frenado:' || v_unidad::text || ':'
                                                 || to_char(now() at time zone 'UTC', 'YYYYMMDD')) then
        for v_serv in select x.id from public.servicios x where x.unidad_id = v_unidad and x.activo order by x.id loop
          perform app.fn_notificar(v_serv.id, 'origen_frenado', 'atencion',
            'Muchos PIN equivocados desde una misma red',
            'origen_frenado:' || v_unidad::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDD'),
            'Desde una red hubo muchos PIN equivocados esta semana; desde ahí ya no cuentan para pausar a nadie. Quien escribe bien su PIN entra igual. Si nadie de tu gente se equivocó, alguien podría estar probando PIN.');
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
  -- Entró bien: ese origen ya no tiene fallos con ella (los demás orígenes siguen como estaban:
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

-- Cuándo vuelve a haber lugar en una cuenta de 24 h que llegó a su máximo: cuando sale de la ventana
-- el minuto que la llenó. Interna.
create or replace function app.libre_desde(p_clave text, p_maximo integer)
returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.ventana + interval '24 hours' + interval '1 minute'
    from (select l.ventana, sum(l.conteo) over (order by l.ventana desc) as acumulado
            from privado.limites_intentos l
           where l.clave = p_clave and l.ventana > now() - interval '24 hours') x
   where x.acumulado >= p_maximo
   order by x.ventana desc
   limit 1
$$;
revoke all on function app.libre_desde(text, integer) from public, anon, authenticated, service_role;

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

-- «Quitar pausa» de la jefatura (parte de 0819, misma firma y mismos permisos): también los frenos
-- por origen (sin esperar a nadie: primero los frenos, luego la pausa).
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
  perform app.liberar_frenos_de_persona(v_unidad, persona);
  -- Quita la pausa de las dos clases; el conteo hacia el apagado sigue (no lo borra el jefe).
  update privado.pin_fallos f set fallos_tanda = 0, pausado_hasta = null, actualizado_en = now()
   where f.personal_id = persona and f.servicio_id = v_servicio and f.unidad_id = v_unidad;
  perform app.registrar_evento_acceso(v_servicio, 'pin_desbloqueado_por_jefe', persona, null,
                                      null, auth.uid());
end $$;

-- «Quitar la espera del PIN» del moderador de la colegiada con la gente de SU colegiada (cuarta
-- auditoría, L: nadie podía quitársela). Primero la sesión (app.exigir_moderador, 42501 a los
-- demás); la persona tiene que ser de la colegiada de su unidad. Lo mismo que «Quitar pausa».
create or replace function app.fn_quitar_espera_colegiada(persona uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  p public.personal;
begin
  select x.* into p from public.personal x
    join public.colegiada_miembros c on c.personal_id = x.id and c.servicio_id = x.servicio_id
   where x.id = persona and x.unidad_id = m.unidad_id and x.servicio_id = app.anfitrion_de(m.unidad_id)
     and x.activo;
  if p.id is null then
    raise exception 'Solo el moderador de su colegiada' using errcode = '42501';
  end if;
  perform app.liberar_frenos_de_persona(p.unidad_id, p.id);
  update privado.pin_fallos f set fallos_tanda = 0, pausado_hasta = null, actualizado_en = now()
   where f.personal_id = p.id and f.servicio_id = p.servicio_id and f.unidad_id = p.unidad_id;
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_desbloqueado_por_jefe', p.id, null,
                                      'por el moderador de la colegiada', auth.uid());
end $$;
revoke all on function app.fn_quitar_espera_colegiada(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_quitar_espera_colegiada(uuid) to authenticated;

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
        or (l.clave like 'pin_contados_origen:' || v_unidad::text || ':%' and l.ventana < now() - interval '8 days')
        or ((l.clave like 'pin_sin_contar%:' || v_unidad::text || '%'
             or l.clave = 'codigo_fallos_unidad:' || v_unidad::text)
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

-- ── 6. El freno por IP del servidor se llenó: aviso a la jefatura ──────────────
create or replace function app.registrar_freno_ip(p_hospital text, p_operacion text)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  v_que text := case p_operacion when 'entrar_con_pin' then 'la entrada con PIN'
                                 when 'codigo_entrada' then 'la entrada con código'
                                 when 'buscar_personas' then 'la búsqueda de nombres' end;
  v_serv record;
begin
  if v_unidad is null or v_que is null then
    return;
  end if;
  for v_serv in select x.id from public.servicios x where x.unidad_id = v_unidad and x.activo order by x.id loop
    perform app.fn_notificar(v_serv.id, 'freno_ip_lleno', 'urgente',
      format('Demasiados intentos desde una red: %s se detuvo un rato', v_que),
      'freno_ip_lleno:' || p_operacion || ':' || v_unidad::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'),
      'Desde una misma red llegaron demasiados intentos fallidos en poco tiempo y el servidor la frenó unos minutos. Si es la red del hospital y nadie de tu gente tuvo problemas, alguien podría estar probando PIN o códigos.');
  end loop;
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
revoke all on function app.registrar_freno_ip(text, text) from public, anon, authenticated, service_role;
grant execute on function app.registrar_freno_ip(text, text) to service_role;
