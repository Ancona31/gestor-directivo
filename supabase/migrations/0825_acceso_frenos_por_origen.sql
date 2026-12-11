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
-- 2. app.entrar_con_pin (parte de 0815, MISMA firma; segunda auditoría): un freno por ORIGEN (la
--    IP; las IPv6 por su /64, lo que tiene un solo cliente; sin IP, el equipo) que frena las
--    ADIVINANZAS, nunca al dueño:
--      · El origen queda «frenado» para una persona con 4 PIN equivocados contra ella en las
--        últimas 2 horas, y para todos con 20 equivocados (contra quien sea) en los últimos 15
--        minutos. Ventanas deslizantes (por minuto); el frenado se va solo cuando pasan.
--      · Desde un origen frenado el PIN SÍ se comprueba: el CORRECTO entra (y borra las cuentas de
--        origen de esa persona). El equivocado responde 'frenado' y cuenta hacia el apagado de su
--        PIN (10 de por vida, como siempre: el total de intentos por persona sigue acotado), pero no
--        la pausa ni alimenta el tope del hospital (app.comprobar_pin con p_origen_frenado, 0824).
--      · Un equipo que esa persona ya usó (su cookie de equipo en una de sus sesiones) no cuenta
--        como origen: ni se frena ni suma.
--    Números: en el cambio de turno casi todos entran con su teléfono recordado (no pasan por aquí);
--    quien estrena equipo se equivoca una o dos veces. 20 equivocados en 15 min desde una red es un
--    barrido, no un turno; y aun así el frenado no le cierra la puerta a nadie que escriba bien su
--    PIN. 4 en 2 h por persona: uno menos que la pausa, que así exige dos orígenes. Quien rota de IP
--    no gana nada respecto a antes de 0825: cada origen nuevo cuenta como cualquier otro (pausa a
--    las 5, apagado a las 10, tope del hospital), igual que sin frenos.
--    Cuentan los 'incorrecto', 'pausado' y 'apagado' (no 'configuracion', 0824, ni 'ok').
-- 3. Disparador pin_nuevo_libera_origenes (privado.pines): un PIN nuevo o cambiado borra las cuentas
--    de origen de esa persona. app.fn_desbloquear_pin («Quitar pausa» de la jefatura; parte de
--    0819, MISMA firma) también las borra.
-- 4. app.mantener_accesos_servicio (parte de 0817; la tarea diaria, servicio por servicio): las
--    cuentas 'codigo_persona:' duran 8 días desde su primer fallo (0824; antes se borraban cada
--    día, lo que reiniciaba la cuenta), y se limpian las de los frenos nuevos ya caducadas.
--
-- Reglas de varias unidades: cada cuenta lleva la unidad en su clave; la unidad sale del código del
-- hospital (app.unidad_de_codigo) o del servicio que procesa la tarea; nada viene del cliente.

-- ── Origen de un intento ───────────────────────────────────────────────────────
-- IPv4: la dirección; IPv6: su red /64. Nulo sin IP. Interna.
create or replace function app.origen_de_ip(p_ip inet)
returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_ip is null then null
              when family(p_ip) = 6 then host(network(set_masklen(p_ip, 64))) || '/64'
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

-- ── 2. Entrar con PIN: frenar adivinanzas, nunca al dueño ──────────────────────
create or replace function app.entrar_con_pin(p_hospital text, p_persona uuid, p_prehash text,
                                              p_equipo bytea, p_navegador text, p_ip inet,
                                              out resultado text, out boleto text,
                                              out pausado_hasta timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c_por_persona constant integer := 4;
  c_ventana_persona constant interval := interval '2 hours';
  c_por_origen constant integer := 20;
  c_ventana_origen constant interval := interval '15 minutes';
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  p public.personal;
  v_origen text;
  v_clave_origen text;
  v_clave_persona text;
  v_reconocido boolean := false;
  v_frenado boolean := false;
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
    -- Un equipo que esa persona ya usó no es un origen sospechoso.
    v_reconocido := p.id is not null and exists (
      select from public.sesiones_dispositivo s
       where s.personal_declarado_id = p.id and s.unidad_id = v_unidad and s.equipo = p_equipo);
    if not v_reconocido then
      -- El origen: la IP (IPv6, su /64) o, sin IP, el equipo. En la clave va su md5 (largo fijo).
      v_origen := md5(coalesce(app.origen_de_ip(p_ip), 'equipo:' || encode(p_equipo, 'hex')));
      v_clave_origen := 'pin_origen:' || v_unidad::text || ':' || v_origen;
      v_clave_persona := 'pin_origen_persona:' || v_unidad::text || ':' || v_origen || ':'
                         || coalesce(p_persona::text, '-');
      v_frenado := app.cuenta_reciente(v_clave_persona, c_ventana_persona) >= c_por_persona
                or app.cuenta_reciente(v_clave_origen, c_ventana_origen) >= c_por_origen;
    end if;
  end if;

  resultado := app.comprobar_pin(p.id, 'otros', p_prehash, null, v_frenado);
  -- Cuenta contra el origen lo que no entró con un PIN equivocado o contra un nombre en pausa o
  -- apagado (no 'configuracion' ni 'terminado' ni 'ok').
  if resultado in ('incorrecto', 'pausado', 'apagado') and v_clave_origen is not null then
    perform app.sumar_al_minuto(v_clave_origen);
    perform app.sumar_al_minuto(v_clave_persona);
  end if;
  if resultado = 'incorrecto' and v_frenado then
    resultado := 'frenado';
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
  -- Entró bien: ningún origen sigue frenado para ella.
  delete from privado.limites_intentos l
   where l.clave like 'pin_origen_persona:' || v_unidad::text || ':%:' || p.id::text;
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
    delete from privado.limites_intentos l
     where l.clave like 'pin_origen_persona:' || v_unidad::text || ':%:' || new.personal_id::text;
  end if;
  return null;
end $$;
revoke all on function app.liberar_origenes_de_persona() from public, anon, authenticated, service_role;
create trigger pin_nuevo_libera_origenes
  after insert or update of hash on privado.pines
  for each row when (new.hash is not null)
  execute function app.liberar_origenes_de_persona();

-- «Quitar pausa» de la jefatura (parte de 0819, misma firma): también las cuentas por origen.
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
  delete from privado.limites_intentos l
   where l.clave like 'pin_origen_persona:' || v_unidad::text || ':%:' || persona::text;
  perform app.registrar_evento_acceso(v_servicio, 'pin_desbloqueado_por_jefe', persona, null,
                                      null, auth.uid());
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
        or ((l.clave like 'pin_origen_persona:' || v_unidad::text || ':%'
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
