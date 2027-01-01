-- 1532 · Un guardado solo queda a nombre de quien lo hizo. La app dice de quién es la pantalla de donde sale cada guardado
-- (cabecera x-persona-de-la-pestana, src/lib/navegacion/persona-de-la-peticion.ts). Si no es la persona que está en el equipo, no se
-- guarda nada. El dato solo sirve para rechazar: quién firma lo decide la sesión, como siempre.
--
-- Se revisa aquí, donde toda función pregunta quién es: cada vez que lo pregunta. Así, si la persona cambia mientras el guardado corre,
-- la siguiente pregunta lo detiene y se deshace completo.

-- El mismo resumen que src/lib/servidor/persona-pestana.ts.
create function app.resumen_de_persona(p_persona uuid) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select left(translate(encode(sha256(convert_to('pestana:' || p_persona::text, 'UTF8')), 'base64'), '+/', '-_'), 22)
$$;
comment on function app.resumen_de_persona(uuid) is 'Interna: distingue a cada persona sin decir quién es.';
revoke all on function app.resumen_de_persona(uuid) from public, anon, authenticated, service_role;

create function app.revisar_persona(p_persona uuid, p_compartida boolean) returns void
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  v_cabeceras text := current_setting('request.headers', true);
  v_dicha text;
begin
  -- Lo común (leer): sin abrir el jsonb.
  if v_cabeceras is null or strpos(v_cabeceras, '"x-persona-de-la-pestana"') = 0 then
    return;
  end if;
  v_dicha := v_cabeceras::jsonb ->> 'x-persona-de-la-pestana';
  if v_dicha ~ '^[A-Za-z0-9_-]{22}$' then
    if v_dicha = app.resumen_de_persona(p_persona) then
      return;
    end if;
  -- La pantalla no supo de quién es: solo importa donde varias personas usan el mismo equipo.
  elsif not p_compartida then
    return;
  end if;
  raise exception 'Tu sesión terminó. Vuelve a entrar para seguir.' using errcode = '42501', hint = 'otra_persona';
end $$;
comment on function app.revisar_persona(uuid, boolean) is
  'Interna: detiene el guardado de una pantalla que no es de la persona que está en el equipo.';
revoke all on function app.revisar_persona(uuid, boolean) from public, anon, authenticated, service_role;

-- Iguales que antes, y revisan a la persona.
create or replace function app.sesion()
 RETURNS sesiones_dispositivo
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$
declare
  r public.sesiones_dispositivo;
begin
  select s.* into r
    from public.sesiones_dispositivo s
    join public.servicios sv on sv.id = s.servicio_id and sv.activo
   where s.id = auth.uid() and s.revocada_en is null
     and app.estado_de_sesion(s) = 'vigente';
  if not found then
    return null;
  end if;
  perform app.revisar_persona(r.personal_declarado_id, r.compartida);
  return r;
end $$;

create or replace function app.jefe()
 RETURNS personal
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$
declare
  r public.personal;
begin
  select p.* into r
    from public.personal p
   where p.auth_user_id = auth.uid() and p.activo
     and (p.tipo = 'jefe'
          or exists (select from public.suplencias_jefatura s
                      where s.personal_id = p.id and s.anulado_en is null
                        and app.fecha_local(now(), (select u.zona_horaria from public.unidades u
                                                     where u.id = p.unidad_id))
                            between s.desde and s.hasta))
     and (not p.requiere_segundo_factor
          or exists (select from privado.segundo_factor_sesiones v
                      where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                        and v.verificado_en > now() - interval '12 hours'
                        and v.confirmado_en > now() - interval '7 days'));
  if not found then
    return null;
  end if;
  perform app.revisar_persona(r.id, false);
  return r;
end $$;

create or replace function app.moderador()
 RETURNS personal
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$
declare
  r public.personal;
begin
  select p.* into r
    from public.personal p
    join privado.colegiada_anfitrion a on a.unidad_id = p.unidad_id
    join public.servicios sv on sv.id = a.servicio_id and sv.unidad_id = a.unidad_id and sv.activo
   where p.auth_user_id = auth.uid() and p.activo
     and ((p.tipo = 'jefe' and p.servicio_id = a.servicio_id)
          or exists (select from public.moderadores_colegiada m
                      where m.personal_id = p.id and m.personal_servicio_id = p.servicio_id
                        and m.servicio_id = a.servicio_id and m.unidad_id = a.unidad_id
                        and m.anulado_en is null))
     and (not p.requiere_segundo_factor
          or exists (select from privado.segundo_factor_sesiones v
                      where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                        and v.verificado_en > now() - interval '12 hours'
                        and v.confirmado_en > now() - interval '7 days'));
  if not found then
    return null;
  end if;
  perform app.revisar_persona(r.id, false);
  return r;
end $$;
