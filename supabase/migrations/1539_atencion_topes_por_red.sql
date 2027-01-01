-- 1539 · Topes de la página del paciente (docs/especificacion/atencion-a-pacientes.md §3.1).
-- Quien tiene expediente en el servicio no cuenta para los topes de su red ni del servicio, ni lo detienen.
-- De los demás, al día: 10 quejas y 20 mensajes sin turno por red; 20 quejas y 30 mensajes por servicio.

-- Ese nombre y esa afiliación son de alguien que este servicio ha atendido.
create function app.atencion_conocido(p_unidad uuid, p_servicio uuid, p_nss text, p_nombre text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.pacientes pa
                  where pa.unidad_id = p_unidad and pa.nss = p_nss and pa.fusionado_en_id is null and app.mismo_nombre(pa.nombre_completo, p_nombre)
                    and (exists (select from public.estancias x where x.paciente_id = pa.id and x.servicio_id = p_servicio and x.invalidada_en is null)
                         or exists (select from public.cirugias x where x.paciente_id = pa.id and x.servicio_id = p_servicio)))
$$;
comment on function app.atencion_conocido(uuid, uuid, text, text) is 'Ese nombre y esa afiliación, ¿tienen expediente en el servicio? (1539).';

-- Mira la cuenta de app.atencion_cabe sin sumarle.
create function app.atencion_lleno(p_clave text, p_maximo integer, p_intervalo interval) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.cuenta_reciente('atencion:' || encode(sha256(convert_to(p_clave, 'UTF8')), 'hex'), p_intervalo) >= p_maximo
$$;
comment on function app.atencion_lleno(text, integer, interval) is 'La cuenta de app.atencion_cabe, sin sumarle (1539).';

create function app.atencion_cabe_hoy(p public.atencion_personas, p_que text, p_ip text) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_por_red constant integer := case p_que when 'queja' then 10 else 20 end;
  v_por_servicio constant integer := case p_que when 'queja' then 20 else 30 end;
  v_origen text := app.origen_de_ip(case when p_ip ~ '^[0-9a-fA-F:.]{2,45}$' then p_ip::inet end);
  v_clave text := 'atencion_' || p_que || ':' || p.servicio_id;
begin
  if app.atencion_conocido(p.unidad_id, p.servicio_id, p.nss, p.nombre) then
    return true;
  end if;
  -- De uno en uno: la cuenta es exacta.
  perform pg_advisory_xact_lock(hashtextextended(v_clave, 0));
  return not app.atencion_lleno(v_clave, v_por_servicio, interval '1 day')
         and (v_origen is null or app.atencion_cabe(v_clave || ':' || v_origen, v_por_red, interval '1 day'))
         and app.atencion_cabe(v_clave, v_por_servicio, interval '1 day');
end $$;
comment on function app.atencion_cabe_hoy(public.atencion_personas, text, text) is 'Queja o mensaje sin turno de quien no tiene expediente en el servicio: ¿cabe en el tope de hoy? (1539).';

-- Entrar: el tope por red, solo para quien no tiene expediente en el servicio y entra por primera vez desde ese teléfono.
CREATE OR REPLACE FUNCTION app.atencion_entrar(p_canal bytea, p_nombre text, p_nss text, p_curp text, p_ip text, p_aparato bytea DEFAULT NULL::bytea)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  e privado.atencion_enlaces := app.atencion_enlace_de(p_canal);
  v_origen text := coalesce(app.origen_de_ip(case when p_ip ~ '^[0-9a-fA-F:.]{2,45}$' then p_ip::inet end), 'sin_ip');
  v_nombre text := trim(regexp_replace(p_nombre, '\s+', ' ', 'g'));
  v_junto text := upper(regexp_replace(p_nss, '[\s-]', '', 'g'));
  -- «0000 00 0014 0F0000OR»: los 10 u 11 números y, si lo escribió, el agregado.
  v_agregado text := substring(v_junto from '^[0-9]{10,11}([1-6][MF][0-9]{4}(?:OR|ES|PE))$');
  v_nss text := app.nss_canonico(left(v_junto, length(v_junto) - coalesce(length(v_agregado), 0)));
  v_curp text := app.normalizar_curp(p_curp);
  v_clave text := app.nombre_clave(v_nombre);
  v_persona uuid;
  v_conocido boolean;
  v_lleno boolean;
  v_red text;
begin
  if e.id is null then
    return jsonb_build_object('estado', case when app.oficial_enlace_inventado(p_ip) then 'no_disponible' else 'espera' end);
  end if;
  if app.atencion_apagada(e.servicio_id) then
    return '{"estado": "apagada"}';
  end if;
  if length(v_nombre) not between 5 and 120 or position(' ' in v_nombre) = 0 or v_nss is null or not coalesce(app.curp_valida(v_curp), false) then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  select p.id into v_persona from public.atencion_personas p
   where p.servicio_id = e.servicio_id and p.nss = v_nss and p.nombre_clave = v_clave and p.aparato = p_aparato;
  if v_persona is not null then
    -- Ya entró desde ese teléfono: lleva su propia cuenta.
    if not app.atencion_cabe('atencion_vuelve:' || v_persona, 120, interval '10 minutes') then
      return '{"estado": "espera"}';
    end if;
    -- Queda lo último que escribió.
    update public.atencion_personas p set agregado = coalesce(v_agregado, p.agregado), curp = v_curp
     where p.id = v_persona and p.servicio_id = e.servicio_id and (p.agregado, p.curp) is distinct from (coalesce(v_agregado, p.agregado), v_curp::char(18));
  else
    -- De uno en uno por afiliación: la cuenta es exacta.
    perform pg_advisory_xact_lock(hashtextextended('atencion:entrar:' || e.servicio_id || ':' || v_nss, 0));
    -- Quien tiene expediente en el servicio no cuenta para el tope de su red, ni lo detiene.
    v_conocido := app.atencion_conocido(e.unidad_id, e.servicio_id, v_nss, v_nombre);
    v_red := 'atencion_entrar:' || e.servicio_id || ':' || v_origen;
    v_lleno := case when v_conocido then app.atencion_lleno(v_red, 120, interval '10 minutes') else not app.atencion_cabe(v_red, 120, interval '10 minutes') end;
    if v_lleno and not (app.atencion_cabe('atencion_con_la_red_llena:' || e.servicio_id || ':' || v_nss, 10, interval '1 day') and v_conocido) then
      return '{"estado": "espera"}';
    end if;
    if not (app.atencion_cabe('atencion_nueva:' || e.servicio_id || ':' || v_nss || ':' || v_origen, 6, interval '1 day')
            and app.atencion_cabe('atencion_nueva:' || e.servicio_id || ':' || v_nss, 30, interval '1 day')
            and (exists (select from public.atencion_personas p where p.servicio_id = e.servicio_id and p.nss = v_nss and p.nombre_clave = v_clave)
                 or app.atencion_cabe('atencion_nombres:' || e.servicio_id || ':' || v_nss, 10, interval '1 day'))) then
      return '{"estado": "espera"}';
    end if;
    insert into public.atencion_personas (unidad_id, servicio_id, nombre, nombre_clave, nss, agregado, curp, aparato)
    values (e.unidad_id, e.servicio_id, v_nombre, v_clave, v_nss, v_agregado, v_curp, p_aparato)
    on conflict (servicio_id, nss, nombre_clave, aparato) do update set nombre = excluded.nombre returning id into v_persona;
  end if;
  return jsonb_build_object('persona', v_persona);
end $function$;

-- Los dos reciben la red de donde se manda. Sin ella, cuenta solo el tope del servicio.
drop function app.atencion_escribir(bytea, uuid, public.motivo_turno, text, boolean);
CREATE OR REPLACE FUNCTION app.atencion_escribir(p_canal bytea, p_persona uuid, p_motivo motivo_turno, p_texto text, p_con_turno boolean, p_ip text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  v_texto text := trim(p_texto);
  v_caso uuid;
  t public.turnos;
begin
  if p.id is null then
    return null;
  end if;
  if p_motivo is distinct from 'otro' or coalesce(length(v_texto), 0) not between 3 and 600 or p.telefono is null
     or app.atencion_sin_turno(p) or (p_con_turno is not true and app.atencion_fallecio(p)) then
    raise exception 'Falta lo que pide' using errcode = '22023';
  end if;
  if not app.atencion_cabe('atencion_escribir:' || p.id, 10, interval '1 day') then
    return '{"estado": "espera"}';
  end if;
  if p_con_turno then
    begin
      t := app.atencion_tomar_turno(p, p_motivo);
    exception when sqlstate 'GT001' or sqlstate 'GT002' then
      if app.atencion_fallecio(p) then
        raise exception 'Ya no hay turno' using errcode = '22023';
      end if;
      t := null;
    end;
  end if;
  -- Sin turno, un mensaje nuevo de quien no tiene expediente en el servicio cuenta para el tope del día.
  if t.id is null and not exists (select from public.atencion_casos c where c.persona_id = p.id and c.servicio_id = p.servicio_id and c.motivo = p_motivo
                                     and c.atendido_en is null and c.respondido_en is null)
     and not app.atencion_cabe_hoy(p, 'mensaje', p_ip) then
    return '{"estado": "espera"}';
  end if;
  -- El que ya tenía abierto es el mismo: queda lo último que escribió.
  insert into public.atencion_casos as c (unidad_id, servicio_id, persona_id, motivo, texto)
  values (p.unidad_id, p.servicio_id, p.id, p_motivo, v_texto)
  on conflict (servicio_id, persona_id, motivo) where atendido_en is null and respondido_en is null
  do update set texto = excluded.texto, escrito_en = now()
  returning c.id into v_caso;
  if t.id is not null then
    update public.atencion_casos c set turno_id = app.atencion_turno_para(t, p.id, p_motivo) where c.id = v_caso and c.servicio_id = p.servicio_id;
  end if;
  return jsonb_build_object('estado', 'listo', 'turno', t.numero);
end $function$;

drop function app.atencion_queja(bytea, uuid, uuid, text, date);
CREATE OR REPLACE FUNCTION app.atencion_queja(p_canal bytea, p_persona uuid, p_medico uuid, p_texto text, p_dia date, p_ip text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  v_texto text := trim(p_texto);
  v_hoy date;
  v_queja uuid;
begin
  if p.id is null then
    return null;
  end if;
  v_hoy := (now() at time zone app.zona_horaria_servicio(p.servicio_id))::date;
  if p_dia is distinct from v_hoy then
    return '{"estado": "qr"}';
  end if;
  if coalesce(length(v_texto), 0) not between 3 and 600 or p.telefono is null or not app.medico_tratante_valido(p_medico, p.servicio_id) then
    raise exception 'Falta lo que pide' using errcode = '22023';
  end if;
  -- De una en una en el servicio: ni dos del mismo paciente a la vez, ni el mismo número.
  perform pg_advisory_xact_lock(hashtextextended('atencion:queja:' || p.servicio_id::text, 0));
  select q.id into v_queja from public.atencion_quejas q where q.persona_id = p.id and q.servicio_id = p.servicio_id and q.fecha = v_hoy
     and q.medico_id = p_medico and q.texto = v_texto;
  if found then
    return jsonb_build_object('estado', 'listo', 'id', v_queja);
  end if;
  -- Una al día. La descartada también cuenta.
  if exists (select from public.atencion_quejas q join public.atencion_personas x on x.id = q.persona_id and x.servicio_id = q.servicio_id
              where q.servicio_id = p.servicio_id and q.fecha = v_hoy and (x.nss = p.nss and (x.curp = p.curp or x.nombre_clave = p.nombre_clave) or x.aparato = p.aparato)) then
    return '{"estado": "ya"}';
  end if;
  if not app.atencion_cabe_hoy(p, 'queja', p_ip) then
    return '{"estado": "espera"}';
  end if;
  insert into public.atencion_quejas (unidad_id, servicio_id, persona_id, medico_id, anio, numero, fecha, texto)
  select p.unidad_id, p.servicio_id, p.id, p_medico, extract(year from v_hoy)::integer,
         (select coalesce(max(x.numero), 0) + 1 from public.atencion_quejas x
           where x.servicio_id = p.servicio_id and x.anio = extract(year from v_hoy)::integer), v_hoy, v_texto
  returning id into v_queja;
  return jsonb_build_object('estado', 'listo', 'id', v_queja);
end $function$;

revoke all on function app.atencion_conocido(uuid, uuid, text, text), app.atencion_lleno(text, integer, interval),
  app.atencion_cabe_hoy(public.atencion_personas, text, text), app.atencion_escribir(bytea, uuid, public.motivo_turno, text, boolean, text),
  app.atencion_queja(bytea, uuid, uuid, text, date, text) from public, anon, authenticated, service_role;
grant execute on function app.atencion_escribir(bytea, uuid, public.motivo_turno, text, boolean, text),
  app.atencion_queja(bytea, uuid, uuid, text, date, text) to service_role;
