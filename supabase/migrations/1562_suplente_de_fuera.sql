-- Suplente de fuera (fase 11, pedido 117, PR 5). Número provisional.
-- Decidido por Ángel: el jefe puede poner de suplente a un médico que no es del servicio. Se da de alta solo por esas
-- fechas y su acceso se cierra solo, sin borrar lo que hizo. Acordado con Acceso:
--   1. `medicos_base.de_fuera`: solo la ponen funciones. Nunca entra al rol.
--   2. Su acceso va del primer al último día de cada ausencia que suple: quitarla o acortarla lo cierra.
--   3. Se da de alta en el mismo guardado de la ausencia. Si su matrícula ya se usó aquí, se reusa con un sí del jefe.
--   4. No es suplente de la jefatura ni moderador de la colegiada, y no se avisa que «se le vence».

alter table public.medicos_base
  add column de_fuera boolean not null default false,
  add constraint medicos_base_de_fuera_sin_rol check (not de_fuera or orden_rol is null);
comment on column public.medicos_base.de_fuera is 'Solo entra en las fechas de las ausencias que suple. La app no la escribe.';

create function app.es_de_fuera(p_persona uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.medicos_base m where m.personal_id = p_persona and m.de_fuera)
$$;

-- Hasta cuándo entra. Del de fuera: el último día de la ausencia que suple hoy; si hoy no suple, un día ya pasado.
create or replace function app.fin_de_acceso(persona uuid) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(
    (select r.fin_rotacion from public.residentes r where r.personal_id = persona),
    (select coalesce(max(a.hasta) filter (where h.hoy between a.desde and a.hasta),
                     max(a.hasta) filter (where a.hasta < h.hoy), h.hoy - 1)
       from public.medicos_base m
       cross join lateral (select app.hoy_del_servicio(m.servicio_id) as hoy) h
       left join public.ausentismos a on a.suplente_id = m.personal_id and a.servicio_id = m.servicio_id and a.anulado_en is null
      where m.personal_id = persona and m.de_fuera
      group by h.hoy))
$$;

-- Como en 1300, con la fecha de fin de arriba en sus dos lugares.
create or replace function app.estado_de_sesion(s sesiones_dispositivo) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a privado.actividad_sesiones;
  ultima timestamptz;
  hasta date;
  -- Los plazos del servicio, leídos una vez.
  b jsonb;
  -- Equipo de una persona del acceso nuevo (no un enlace sin migrar ni la computadora del piso).
  v_por_persona boolean := s.nombre_fijo and (s.origen in ('pin', 'passkey', 'codigo') or s.migrada_en is not null);
begin
  if s.id is null or s.revocada_en is not null then
    return 'cerrada';
  end if;
  select * into a from privado.actividad_sesiones x where x.sesion_id = s.id;
  select c.banderas into b from public.configuracion_servicio c where c.servicio_id = s.servicio_id;
  ultima := greatest(s.ultimo_uso_en, s.creado_en, a.actividad_en, a.desbloqueada_en);
  if v_por_persona and s.recordado then
    if ultima < now() - make_interval(days => app.parametro_de(b, 'equipo_cierre_dias', 180)) then
      return 'cerrada';
    end if;
  elsif ultima < now() - make_interval(days => app.parametro_de(b, 'sesion_inactiva_dias', 30)) then
    return 'cerrada';
  end if;
  if s.nombre_fijo then
    hasta := app.fin_de_acceso(s.personal_declarado_id);
    if hasta is not null then
      if hasta < app.hoy_del_servicio(s.servicio_id) then
        return 'cerrada';
      end if;
    end if;
    if v_por_persona and not s.recordado
       and s.creado_en < now() - make_interval(hours => app.parametro_de(b, 'solo_esta_vez_horas', 12)) then
      return 'cerrada';
    end if;
    if v_por_persona and s.recordado
       and ultima < now() - make_interval(days => app.parametro_de(b, 'requiere_pin_dias', 30)) then
      return 'requiere_pin';
    end if;
    if a.bloqueada_en is not null and a.bloqueada_en >= coalesce(a.desbloqueada_en, '-infinity') then
      return 'bloqueada';
    end if;
    if ultima < now() - make_interval(mins => app.parametro_de(b, 'bloqueo_personal_min', 15)) then
      return 'bloqueada';
    end if;
  elsif s.compartida then
    if s.personal_declarado_id is null or a.desbloqueada_en is null
       or (a.bloqueada_en is not null and a.bloqueada_en >= a.desbloqueada_en) then
      return 'bloqueada';
    end if;
    if greatest(a.actividad_en, a.desbloqueada_en)
       < now() - make_interval(mins => app.parametro_de(b, 'bloqueo_piso_min', 3)) then
      return 'bloqueada';
    end if;
    hasta := app.fin_de_acceso(s.personal_declarado_id);
    if hasta is not null then
      if hasta < app.hoy_del_servicio(s.servicio_id) then
        return 'bloqueada';
      end if;
    end if;
  end if;
  return 'vigente';
end $$;

-- Como en 0819, más el de fuera.
create or replace function app.persona_para_codigo(p_persona uuid, p_servicio uuid, p_unidad uuid) returns personal
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
begin
  select * into p from public.personal x
   where x.id = p_persona and x.servicio_id = p_servicio and x.unidad_id = p_unidad and x.activo
     and (x.tipo in ('medico_base', 'residente')
          or (x.tipo = 'proveedor'
              and exists (select from public.proveedores_miembros m
                           where m.personal_id = x.id and m.servicio_id = p_servicio
                             and m.unidad_id = p_unidad)))
     and (app.fin_de_acceso(x.id) is null or app.fin_de_acceso(x.id) >= app.hoy_del_servicio(p_servicio)
          -- El de fuera: su código dura 7 días, así que se le puede dar desde 6 antes de su primer día.
          or (app.es_de_fuera(x.id)
              and exists (select from public.ausentismos a
                           where a.suplente_id = x.id and a.servicio_id = p_servicio and a.anulado_en is null
                             and a.desde between app.hoy_del_servicio(p_servicio) and app.hoy_del_servicio(p_servicio) + 6)))
     for no key update;
  if p.id is null then
    raise exception 'Persona no disponible en este servicio' using errcode = '42501';
  end if;
  return p;
end $$;

-- Da de alta al suplente de fuera o reusa al que ya tiene esa matrícula. Lo llama app.fn_guardar_ausencia.
-- p_fuera: {nombre, matricula} y, si el jefe ya dijo que es la misma persona, su id en `misma`.
create function app.suplente_de_fuera(j public.personal, p_fuera jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_nombre text := btrim(regexp_replace(coalesce(p_fuera ->> 'nombre', ''), '\s+', ' ', 'g'));
  v_matricula text := regexp_replace(coalesce(p_fuera ->> 'matricula', ''), '[\s.-]', '', 'g');
  x record;
  v_id uuid;
begin
  if exists (select from jsonb_object_keys(p_fuera) k where k not in ('nombre', 'matricula', 'misma'))
     or length(v_nombre) < 3 or v_matricula !~ '^[0-9]{5,12}$' then
    raise exception 'Escribe su nombre y su matrícula' using errcode = '22023', hint = 'fuera_incompleto';
  end if;
  select p.id, p.nombre_completo, p.activo, p.servicio_id, m.de_fuera into x
    from public.medicos_base m join public.personal p on p.id = m.personal_id
   where m.unidad_id = j.unidad_id and m.matricula = v_matricula for share of p;
  if found then
    -- De otro servicio: no se dice quién ni de cuál.
    if x.servicio_id <> j.servicio_id then
      raise exception 'Ya hay alguien con esa matrícula en la unidad (matricula)' using errcode = '23505';
    end if;
    if not x.activo then
      raise exception 'Esa persona está de baja' using errcode = 'P0001', hint = 'suplente_de_baja', detail = x.nombre_completo;
    end if;
    if not x.de_fuera then
      raise exception 'Ya es médico de base del servicio' using errcode = 'P0001', hint = 'ya_es_del_servicio', detail = x.nombre_completo;
    end if;
    if p_fuera ->> 'misma' is distinct from x.id::text then
      raise exception 'Esa matrícula ya se usó aquí' using errcode = 'P0001', hint = 'confirmar_suplente',
        detail = jsonb_build_object('id', x.id, 'nombre', x.nombre_completo)::text;
    end if;
    return x.id;
  end if;
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
  values (j.unidad_id, j.servicio_id, 'medico_base', v_nombre) returning id into v_id;
  insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, de_fuera)
  values (v_id, j.unidad_id, j.servicio_id, v_matricula, true);
  return v_id;
end $$;

-- Como en 1409, más `fuera` en p_datos: el suplente se da de alta en este mismo guardado y se contesta su id.
create or replace function app.fn_guardar_ausencia(p_id uuid, p_persona uuid, p_datos jsonb, p_guardias jsonb DEFAULT '{}'::jsonb, p_visto jsonb DEFAULT NULL::jsonb, p_clave uuid DEFAULT NULL::uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  a public.ausentismos;
  p public.personal;
  v_previo jsonb;
  v_ahora jsonb;
  v_todo jsonb;
  v_nuevo jsonb;
  v_desde date;
  v_hasta date;
  v_suplente uuid;
  v_cubre date[];
  v_fuera jsonb;
  g record;
  v_columnas constant jsonb := '{"suplente": ["suplente_id"], "cubre": ["cubre_dias"]}';
begin
  -- Suplente de fuera: se da de alta aquí mismo. Va aparte de lo demás para que la clave de repetición lo cuente.
  if p_datos ? 'fuera' then
    v_fuera := p_datos -> 'fuera';
    if jsonb_typeof(v_fuera) is distinct from 'object' or p_datos ->> 'suplente' is not null then
      raise exception 'Datos no válidos' using errcode = '22023';
    end if;
    p_datos := (p_datos - 'fuera') || '{"suplente": null}';
  end if;
  if p_id is null then
    p_datos := '{"cubre": []}' || p_datos;
  end if;
  perform app.agenda_exigir_datos(p_datos, '{tipo,desde,hasta,suplente,cubre}', p_id is null);
  if jsonb_typeof(p_guardias) is distinct from 'object' then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  v_previo := app.guardado_repetido(p_clave, 'ausencia', jsonb_build_object(
    'id', p_id, 'persona', p_persona, 'datos', p_datos, 'guardias', p_guardias, 'visto', p_visto)
    || case when v_fuera is null then '{}' else jsonb_build_object('fuera', v_fuera) end);
  -- El renglón de la persona pone en fila a quienes le guardan ausencias a la vez.
  select * into p from public.personal x
   where x.id = p_persona and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     and x.tipo in ('jefe', 'medico_base', 'residente') for no key update;
  if not found then
    raise exception 'Esa persona no es del servicio' using errcode = 'P0002';
  end if;
  if coalesce(v_previo ->> 'id', p_id::text) is not null then
    select * into a from public.ausentismos x
     where x.id = coalesce((v_previo ->> 'id')::uuid, p_id) and x.personal_id = p.id
       and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id for update;
    if not found then
      raise exception 'Esa ausencia no existe' using errcode = 'P0002';
    end if;
    if a.anulado_en is not null then
      perform app.repetido_se_retiro(true, 'public.ausentismos', a.id, '{anulado_en}');
    end if;
    v_ahora := app.agenda_ausencia_datos(a);
  end if;

  if v_fuera is not null then
    if p.tipo = 'residente' then
      raise exception 'Ese suplente no es médico de base del servicio' using errcode = 'P0002', hint = 'suplente_no_valido';
    end if;
    p_datos := p_datos || jsonb_build_object('suplente',
      case when v_previo is null then app.suplente_de_fuera(j, v_fuera)::text else v_previo ->> 'suplente' end);
  end if;
  v_todo := coalesce(v_ahora, '{}') || p_datos;
  v_desde := (v_todo ->> 'desde')::date;
  v_hasta := (v_todo ->> 'hasta')::date;
  v_suplente := (v_todo ->> 'suplente')::uuid;
  if v_desde is null or v_hasta is null or v_hasta < v_desde or v_todo ->> 'tipo' is null
     or jsonb_typeof(v_todo -> 'cubre') is distinct from 'array' then
    raise exception 'Revisa las fechas y el tipo' using errcode = '22023';
  end if;
  -- «La cubre» es de residentes y solo dentro de la ausencia: al acortarla, se cae lo que quedó fuera.
  v_cubre := array(select distinct d::date from jsonb_array_elements_text(v_todo -> 'cubre') d
                    where p.tipo = 'residente' and d::date between v_desde and v_hasta order by 1);
  v_todo := v_todo || jsonb_build_object('cubre', v_cubre);
  v_nuevo := (select jsonb_object_agg(k, v_todo -> k) from jsonb_object_keys(p_datos) k);

  if v_previo is not null then
    perform app.revisar_repetido('public.ausentismos', a.id, v_ahora, v_nuevo, v_columnas);
    for g in select key::date dia, value::uuid residente from jsonb_each_text(p_guardias) order by 1 loop
      perform app.agenda_poner_suplente_guardia(j, g.dia, g.residente, null, true);
    end loop;
    return v_previo;
  end if;

  if v_suplente is not null and v_suplente is distinct from a.suplente_id
     and (p.tipo = 'residente' or v_suplente = p.id or not exists (
       select from public.personal x where x.id = v_suplente and x.servicio_id = j.servicio_id
          and x.unidad_id = j.unidad_id and x.activo and x.tipo in ('jefe', 'medico_base'))) then
    raise exception 'Ese suplente no es médico de base del servicio' using errcode = 'P0002', hint = 'suplente_no_valido';
  end if;
  if a.id is null then
    if not p.activo then
      raise exception 'Esa persona está de baja' using errcode = 'P0001', hint = 'persona_de_baja';
    end if;
    insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, suplente_id, cubre_dias)
    values (j.unidad_id, j.servicio_id, p.id, (v_todo ->> 'tipo')::public.tipo_ausentismo, v_desde, v_hasta, v_suplente, v_cubre)
    returning * into a;
  elsif app.revisar_guardado('acceso', 'public.ausentismos', a.id, p_visto - 'guardias', v_ahora, v_nuevo, v_columnas) <> 'igual' then
    update public.ausentismos x
       set tipo = (v_todo ->> 'tipo')::public.tipo_ausentismo, desde = v_desde, hasta = v_hasta,
           suplente_id = v_suplente, cubre_dias = v_cubre
     where x.id = a.id and x.servicio_id = j.servicio_id;
  end if;
  perform 1 from public.suplencias_guardia s
    where s.servicio_id = j.servicio_id
      and (s.dia between least(v_desde, a.desde) and greatest(v_hasta, a.hasta) or p_guardias ? to_char(s.dia, 'YYYY-MM-DD'))
    order by s.dia for update;
  for g in select key::date dia, value::uuid residente from jsonb_each_text(p_guardias) order by 1 loop
    if p_visto is not null and not coalesce(p_visto -> 'guardias' ? to_char(g.dia, 'YYYY-MM-DD'), false) then
      raise exception 'Falta lo que se vio de: guardias' using errcode = '22023', hint = 'falta_visto';
    end if;
    perform app.agenda_poner_suplente_guardia(j, g.dia, g.residente,
      case when p_visto is not null then jsonb_build_object('residente', p_visto -> 'guardias' -> to_char(g.dia, 'YYYY-MM-DD')) end, false);
  end loop;
  perform app.agenda_soltar_suplentes(j, least(v_desde, a.desde), greatest(v_hasta, a.hasta));
  return app.guardado_listo(p_clave, jsonb_build_object('id', a.id)
    || case when v_fuera is null then '{}' else jsonb_build_object('suplente', v_suplente) end);
end $$;

-- Como en 0825, sin avisar del de fuera: su fecha no la cambia nadie a mano.
create or replace function app.mantener_accesos_servicio(p_servicio uuid) returns integer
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
       and not app.es_de_fuera(p.id)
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

-- No suple a la jefatura ni modera la colegiada.
create or replace function app.validar_suplencia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    if old.anulado_en is not null then
      raise exception 'Una suplencia anulada no se modifica' using errcode = 'P0001';
    end if;
    if new.personal_id is distinct from old.personal_id then
      raise exception 'La persona de una suplencia no cambia' using errcode = 'P0001';
    end if;
    if new.anulado_en is not null then
      new.anulado_en := now();
    end if;
  end if;
  if not exists (select from public.personal p
                  where p.id = new.personal_id and p.tipo = 'medico_base' and p.activo
                    and not app.es_de_fuera(p.id)) then
    raise exception 'El suplente debe ser un médico de base activo' using errcode = '22023';
  end if;
  return new;
end $$;

create or replace function app.candidatos_a_moderador(p_texto text) returns TABLE(personal_id uuid, servicio_id uuid, nombre text, servicio_nombre text, grupo text, tiene_cuenta boolean)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
  v_palabras text[] := app.palabras_de_busqueda(p_texto);
begin
  if length(array_to_string(v_palabras, '')) < 3 then
    return;
  end if;
  if not app.registrar_intento('candidatos_a_moderador:' || m.unidad_id::text || ':' || m.id::text, 60,
                               interval '10 minutes') then
    raise exception 'Demasiadas búsquedas' using errcode = '54000';
  end if;
  return query
    select p.id, p.servicio_id, p.nombre_completo, sv.nombre, p.tipo::text, p.auth_user_id is not null
      from public.personal p
      join public.servicios sv on sv.id = p.servicio_id and sv.unidad_id = m.unidad_id and sv.activo
     where p.unidad_id = m.unidad_id and p.activo and not app.es_de_fuera(p.id)
       and (p.tipo in ('jefe', 'medico_base')
            or (p.tipo = 'moderador' and p.servicio_id = v_anfitrion))
       and not (p.tipo = 'jefe' and p.servicio_id = v_anfitrion)
       and not exists (select from public.moderadores_colegiada k
                        where k.personal_id = p.id and k.personal_servicio_id = p.servicio_id
                          and k.servicio_id = v_anfitrion and k.unidad_id = m.unidad_id
                          and k.anulado_en is null)
       and app.nombre_coincide(p.nombre_completo, v_palabras)
     order by p.nombre_completo, p.id
     limit 6;
end $$;

create or replace function app.fn_nombrar_moderador(p_persona uuid, p_servicio uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
  p public.personal;
  v_id uuid;
begin
  select x.* into p from public.personal x
   where x.id = p_persona and x.servicio_id = p_servicio and x.unidad_id = m.unidad_id and x.activo
     and not app.es_de_fuera(x.id)
     and x.tipo in ('jefe', 'medico_base', 'moderador')
     and exists (select from public.servicios sv where sv.id = x.servicio_id and sv.activo)
     for no key update of x;
  if p.id is null then
    raise exception 'Persona no disponible en este hospital' using errcode = '42501';
  end if;
  select k.id into v_id from public.moderadores_colegiada k
   where k.servicio_id = v_anfitrion and k.personal_id = p.id and k.anulado_en is null;
  if v_id is not null then
    return v_id;
  end if;
  insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id, nombrado_por)
  values (m.unidad_id, v_anfitrion, p.id, p.servicio_id, m.id)
  returning id into v_id;
  perform app.registrar_evento_acceso(v_anfitrion, 'moderador_nombrado', p.id, null,
                                      format('Por %s', m.nombre_completo), auth.uid());
  return v_id;
end $$;

-- «X de Y con PIN»: el de fuera solo cuenta mientras entra.
create or replace function app.resumen_accesos_del_servicio()
returns table(total integer, con_pin integer, enlaces_hasta date, hoy date, plazo_iniciado boolean, con_enlace integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return query
    select count(*)::integer,
           count(*) filter (where exists (select from privado.pines k
                                           where k.personal_id = p.id and k.hash is not null
                                             and k.version = 2 and k.apagado_en is null))::integer,
           app.enlaces_hasta(v_servicio),
           app.hoy_del_servicio(v_servicio),
           app.enlaces_hasta(v_servicio) is not null,
           count(*) filter (where exists (select from privado.enlaces_acceso e
                                           where e.personal_id = p.id and e.servicio_id = v_servicio
                                             and e.revocado_en is null and not e.para_piso))::integer
      from public.personal p
     where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.activo
       and p.tipo in ('medico_base', 'residente')
       and not (app.es_de_fuera(p.id) and app.fin_de_acceso(p.id) < app.hoy_del_servicio(v_servicio));
end $$;

revoke all on function app.es_de_fuera(uuid) from public, anon, authenticated, service_role;
revoke all on function app.suplente_de_fuera(public.personal, jsonb) from public, anon, authenticated, service_role;
