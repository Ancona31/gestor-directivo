-- La computadora del piso, para las pruebas que cambian de persona en el mismo equipo. Después de «begin;»:
--   \ir lib/computadora_del_piso.sql
--   select app.canjear_enlace(app.crear_enlace_piso(<servicio>), <usuario anónimo>, null, null);
--   … con ese usuario: select pg_temp.entrar_al_piso(<persona>); o, desde fuera, (<persona>, <usuario>).
-- Deja la sesión como app.fn_desbloquear_piso con el PIN correcto: con su nombre y desbloqueada. Mientras nadie entra,
-- la computadora está bloqueada y no lee nada. El PIN se prueba en 080, 801 y 803.
create function pg_temp.entrar_al_piso(persona uuid, usuario uuid default auth.uid()) returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  update public.sesiones_dispositivo s set personal_declarado_id = p.id, ultimo_uso_en = now()
    from public.personal p
   where s.id = usuario and s.compartida and s.revocada_en is null
     and p.id = persona and p.servicio_id = s.servicio_id and p.activo and not app.sin_empezar(p.id)
     and coalesce(app.fin_de_acceso(p.id) >= app.hoy_del_servicio(s.servicio_id), true);
  if not found then
    raise exception 'Sin computadora del piso, o la persona no es de su servicio' using errcode = '42501';
  end if;
  insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
  values (usuario, now(), now())
  on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
end $$;
grant execute on function pg_temp.entrar_al_piso(uuid, uuid) to public;

-- Lo mismo cuando no importa quién: alguien de ese servicio (si no hay nadie, un residente nuevo).
create function pg_temp.entrar_alguien_al_piso() returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  v_persona uuid;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid();
  select p.id into v_persona from public.personal p
   where p.servicio_id = s.servicio_id and p.activo and p.tipo in ('residente', 'medico_base') order by p.tipo desc, p.id limit 1;
  if v_persona is null then
    insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
      values (s.unidad_id, s.servicio_id, 'residente', 'Residente De Turno') returning id into v_persona;
  end if;
  perform pg_temp.entrar_al_piso(v_persona);
end $$;
grant execute on function pg_temp.entrar_alguien_al_piso() to public;

-- Un equipo sin persona (1460): la base no deja crear su enlace ni canjearlo. Sirve para comprobar que tampoco lee ni
-- escribe. Parámetros: servicio y ámbito; token y usuario.
create function pg_temp.enlace_sin_persona(servicio uuid, ambito public.ambito_acceso) returns text
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  token text := translate(encode(sha256(gen_random_uuid()::text::bytea), 'base64'), '+/=', '-_');
begin
  insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash, revocado_en)
  select s.id, s.unidad_id, enlace_sin_persona.ambito, sha256(convert_to(token, 'UTF8')), now()
    from public.servicios s where s.id = servicio;
  return token;
end $$;
create function pg_temp.abrir_sin_persona(token text, usuario uuid, navegador text, ip inet) returns public.sesiones_dispositivo
language sql security definer set search_path = pg_catalog, pg_temp as $$
  insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, navegador, ip, origen)
  select usuario, e.servicio_id, e.unidad_id, e.ambito, e.id, abrir_sin_persona.navegador, abrir_sin_persona.ip, 'enlace'
    from privado.enlaces_acceso e where e.token_hash = sha256(convert_to(token, 'UTF8'))
  returning * $$;
grant execute on function pg_temp.enlace_sin_persona(uuid, public.ambito_acceso), pg_temp.abrir_sin_persona(text, uuid, text, inet) to public;
