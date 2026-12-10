-- 0813 · Acceso, lo que la pantalla /colegiada del moderador necesita de la base (tanda 4, parte L;
-- plan técnico docs/propuestas/acceso-plan-tecnico.md §8 y §5; especificación
-- docs/especificacion/acceso.md §1 y §9). No cambia nada de 0810: solo dos lecturas nuevas para el
-- moderador (app.es_moderador(): cuenta con membresía vigente, o jefe titular del anfitrión, con
-- su segundo factor vigente). La unidad sale SIEMPRE del moderador de la sesión; nada del cliente.
--
-- 1. app.candidatos_a_moderador(p_texto text)                                 [authenticated]
--    → table (personal_id uuid, servicio_id uuid, nombre text, servicio_nombre text, grupo text,
--             tiene_cuenta boolean)
--    «Nombrar moderador»: se escribe el nombre o el apellido y, desde 3 letras, salen hasta 6
--    coincidencias (sin acentos ni mayúsculas; nunca la lista completa) entre los jefes y médicos de
--    base activos de los servicios activos de SU unidad, y los moderadores sin cuenta en otro
--    servicio (tipo 'moderador') del anfitrión a los que se les quitó. Fuera: quien ya es moderador
--    vigente y el jefe titular del anfitrión (lo es de fábrica). `personal_id` y `servicio_id` son
--    los que pide app.fn_nombrar_moderador. `tiene_cuenta`: ya entra con su cuenta (si no, su
--    jefe le instala una). 60 búsquedas cada 10 min por moderador. 42501 sin ser moderador; 54000
--    con demasiadas búsquedas. Menos de 3 letras: cero filas.
--
-- 2. app.hospital_de_la_colegiada()                                            [authenticated]
--    → table (codigo text, hospital text, anfitrion text)
--    Para el encabezado de /colegiada y la hoja de códigos: el código vigente de la dirección fija
--    de SU hospital (/h/<código>; nulo si aún no tiene), el nombre del hospital y el del servicio
--    anfitrión. 42501 sin ser moderador.

-- ── 1. Candidatos a moderador ──────────────────────────────────────────────────
create or replace function app.candidatos_a_moderador(p_texto text)
returns table (personal_id uuid, servicio_id uuid, nombre text, servicio_nombre text, grupo text,
               tiene_cuenta boolean)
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
     where p.unidad_id = m.unidad_id and p.activo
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

-- ── 2. Hospital y anfitrión de la colegiada del moderador ──────────────────────
create or replace function app.hospital_de_la_colegiada()
returns table (codigo text, hospital text, anfitrion text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
begin
  return query
    select (select c.codigo from privado.codigos_hospital c
             where c.unidad_id = m.unidad_id and c.revocado_en is null),
           u.nombre,
           (select sv.nombre from public.servicios sv where sv.id = v_anfitrion and sv.unidad_id = m.unidad_id)
      from public.unidades u
     where u.id = m.unidad_id;
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.candidatos_a_moderador(text) from public, anon, authenticated, service_role;
revoke all on function app.hospital_de_la_colegiada() from public, anon, authenticated, service_role;
grant execute on function app.candidatos_a_moderador(text) to authenticated;
grant execute on function app.hospital_de_la_colegiada() to authenticated;
