-- 1490 · Base: las piezas comunes de los guardados reconocen a quien modera la colegiada con su cuenta.
-- NÚMERO PROVISIONAL: 1490 aparta el lugar; se cambia al unir el PR. Pedido 2026-12-26-43.
--
-- app.guardado_ambito (1308) dice la unidad, el servicio y la persona de quien guarda. Quién puede guardar:
--  · sesión de dispositivo con su persona: médico de base, residente, colegiada (médico y asistente) y proveedor;
--  · cuenta: jefe, suplente vigente y, desde aquí, quien modera la colegiada sin ser jefe ni suplente.
-- El servicio de quien modera es el anfitrión de la colegiada de su hospital, el mismo que app.contexto_acceso() le da
-- y el de las sesiones de la colegiada. Un jefe o suplente que también modera sigue con su propio servicio.
-- Kiosko y pantalla no tienen persona y no guardan nada que otro pueda pisar: siguen fuera. La computadora del piso sin
-- nombre elegido contesta lo mismo que app.exigir_captura(): que lo elija.
--
-- auditoria.contexto (0012): lo que cambia quien modera queda a su nombre en la bitácora, no como «sistema». De ahí sale
-- el «quién» que se le dice a la otra persona. Lo ya guardado no se toca.
--
-- Varias unidades: todo sale de la sesión; el anfitrión se busca con la unidad de la persona.

create or replace function app.guardado_ambito(out unidad_id uuid, out servicio_id uuid, out personal_id uuid)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
  p public.personal;
begin
  if s.id is not null then
    unidad_id := s.unidad_id;
    servicio_id := s.servicio_id;
    personal_id := s.personal_declarado_id;
    if personal_id is null and s.ambito = 'personal' then
      raise exception 'Elige tu nombre antes de capturar: lo que guardes queda a tu nombre'
        using errcode = '42501', hint = 'sin_nombre';
    end if;
  else
    p := app.jefe();
    servicio_id := p.servicio_id;
    if p.id is null then
      p := app.moderador();
      servicio_id := app.anfitrion_de(p.unidad_id);
    end if;
    unidad_id := p.unidad_id;
    personal_id := p.id;
  end if;
  if servicio_id is null or personal_id is null then
    raise exception 'Sin sesión con permiso de captura' using errcode = '42501';
  end if;
end $$;

create or replace function auditoria.contexto() returns auditoria.contexto_peticion
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  c auditoria.contexto_peticion;
  s public.sesiones_dispositivo := app.sesion();
  cabeceras jsonb;
  nav_config text := nullif(current_setting('app.navegador', true), '');
  ip_config inet := auditoria.ip_segura(current_setting('app.ip', true));
  nav_app text;
  ip_app inet;
  nav_gen text;
  ip_gen inet;
begin
  c.sesion_id := auth.uid();
  if s.id is not null then
    c.ambito := s.ambito::text;
    c.personal_declarado_id := s.personal_declarado_id;
  elsif app.es_jefe() then
    c.ambito := 'jefe';
    c.personal_declarado_id := (app.jefe()).id;
  elsif app.es_moderador() then
    c.ambito := 'moderador';
    c.personal_declarado_id := (app.moderador()).id;
  else
    c.ambito := case current_setting('role', true)
                  when 'service_role' then 'servidor'
                  when 'trabajador_mensajes' then 'worker'
                  else 'sistema' end;
  end if;

  begin
    cabeceras := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    cabeceras := null;
  end;
  nav_app := nullif(cabeceras ->> 'x-dispositivo-navegador', '');
  ip_app := auditoria.ip_segura(cabeceras ->> 'x-dispositivo-ip');
  nav_gen := nullif(cabeceras ->> 'user-agent', '');
  ip_gen := auditoria.ip_segura(split_part(cabeceras ->> 'x-forwarded-for', ',', 1));

  c.navegador := left(coalesce(nav_config, nav_app, s.navegador, nav_gen), 512);
  c.ip := coalesce(ip_config, ip_app, s.ip, ip_gen);
  c.contexto_origen := case
    when nav_config is not null or ip_config is not null then 'servidor'
    when nav_app is not null or ip_app is not null then 'cabeceras_app'
    when s.navegador is not null or s.ip is not null then 'sesion'
    when nav_gen is not null or ip_gen is not null then 'cabeceras'
    else 'ninguno' end;
  return c;
end $$;
