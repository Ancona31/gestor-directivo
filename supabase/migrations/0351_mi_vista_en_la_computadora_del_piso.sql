-- 0351 · «Mi vista» también se guarda en la computadora compartida del piso (entrevista del 2 dic,
-- punto 19: «en la computadora compartida Mi vista se guarda por persona, igual que en el
-- teléfono»; docs/decisiones/2026-12-02-entrevista-mesa-de-mejora.md).
--
-- 0290 excluía la computadora del piso (sesión «compartida») porque suponía que ahí no hay de
-- quién. Sí lo hay: la computadora del piso solo funciona desbloqueada con nombre y PIN (0080,
-- 0081); al desbloquear queda declarada la persona (personal_declarado_id) y al «Terminar» o
-- bloquearse se borra (app.fn_bloquear_ahora) y la sesión deja de tener servicio
-- (app.estado_de_sesion = 'bloqueada' → app.servicio_id() nulo). Es la misma persona que
-- app.exigir_captura usa para firmar todo lo que se captura en esa pantalla.
--
-- Cambio: la persona de la vista es app.personal_actual() (nombre declarado del dispositivo,
-- compartido o propio, o el jefe con su cuenta) en su servicio y activa. Nada más cambia:
--   · cada quien lee solo la suya (persona de la sesión) y solo en su servicio;
--   · la escriben solo app.fn_guardar_vista_censo / app.fn_guardar_pestana_censo, con la persona
--     y el servicio de la sesión (ningún id llega del cliente);
--   · quien desbloquea después la misma computadora ve la SUYA, no la del anterior;
--   · una computadora bloqueada (sin persona) no lee ni guarda nada.

-- Lectura: su servicio y su persona (también en la computadora del piso, desbloqueada).
drop policy vistas_de_censo_leer_propia on public.vistas_de_censo;
create policy vistas_de_censo_leer_propia on public.vistas_de_censo
  for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and personal_id = coalesce((select app.personal_declarado()), (select (app.jefe()).id)));

-- La persona de la sesión en SU servicio. Nula sin servicio (sesión bloqueada o sin acceso), sin
-- nombre declarado, o si la persona no es de ese servicio o está inactiva.
create or replace function app.persona_vista_censo(p_servicio uuid) returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_yo uuid;
  v public.personal;
begin
  if p_servicio is null then
    return null;
  end if;
  v_yo := app.personal_actual();
  select p.* into v from public.personal p
   where p.id = v_yo and p.servicio_id = p_servicio and p.activo;
  return v;
end $$;
-- create or replace conserva sus privilegios (nadie: solo la llaman las funciones de 0290).

-- El mensaje de quien no tiene persona ya no habla de la computadora del piso.
create or replace function app.fn_guardar_vista_censo(p_vista jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_persona public.personal;
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_persona := app.persona_vista_censo(v_servicio);
  if v_persona.id is null then
    raise exception 'Elige tu nombre para guardar tu vista' using errcode = '42501', hint = 'sin_nombre';
  end if;
  if p_vista is not null and jsonb_typeof(p_vista) = 'null' then
    p_vista := null;
  end if;
  insert into public.vistas_de_censo as x (unidad_id, servicio_id, personal_id, vista)
  values (v_persona.unidad_id, v_servicio, v_persona.id, p_vista)
  on conflict (servicio_id, personal_id) do update
     set vista = excluded.vista
   where x.vista is distinct from excluded.vista;
  return p_vista;
end $$;
