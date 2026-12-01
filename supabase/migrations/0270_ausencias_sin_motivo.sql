-- 0270 · De las ausencias de OTRAS personas, el personal solo ve «ausente» y las fechas
-- (decisión del dueño, 1 dic: docs/decisiones/2026-12-01-quirofano-y-agenda-rondas-1-6.md, ronda 1;
-- docs/especificacion/quirurgico.md §Agenda 9; docs/propuestas/modelo-quirofano-y-agenda.md §9.2).
--
-- Antes: la política ausentismos_leer (0016) dejaba leer la fila completa (tipo y nota) a todo el
-- personal y al quirófano del servicio, y app.cobertura_personas (0174) ponía el tipo como
-- «motivo» en cada «falta» de app.guardia_en (Hoy en el piso, tablero, entrega de guardia).
--
-- Regla: el motivo (tipo) y la nota de una ausencia los ve el jefe (y su suplente vigente:
-- app.es_jefe) y la propia persona (la declarada en la sesión: su teléfono, o la computadora del
-- piso que desbloqueó con su PIN). Los demás saben que está ausente y hasta cuándo, nada más.
-- Una sesión bloqueada no lee nada (app.sesion() es nula), como siempre.
--
-- Cambios (como capa: no se toca ningún cálculo ni ninguna función que cambie otro escritor):
--   1. app.motivo_ausencia_visible(persona): ¿quien consulta puede ver el motivo de esa persona?
--   2. Política ausentismos_leer: jefe, o las propias (personal y quirófano). Sin cambio de grants.
--   3. app.cobertura_personas: misma firma y mismo cálculo; solo la columna «motivo» pasa por (1).
--      Así app.cobertura_guardia, app.guardia_en, app.calendario_guardias (jefe) y la entrega lo
--      respetan sin cambiar una línea suya (0245 de f1-cimientos-indicadores reescribe guardia_en
--      y dia_de_guardia: no chocan).
--   4. app.ausentes(desde, hasta): quién está ausente en un periodo, con fechas, para todo el
--      servicio; el motivo solo con (1). Es la lectura de ausencias para quien no es jefe.

-- ── 1. ¿Puede quien consulta ver el motivo de la ausencia de esa persona? ─────
create or replace function app.motivo_ausencia_visible(persona uuid) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if app.servicio_id() is null then
    return false;
  end if;
  return app.es_jefe()
         or (persona is not null and persona = app.personal_declarado()
             and app.ambito() in ('personal', 'quirofano'));
end $$;
-- Sin EXECUTE para nadie: la llaman las funciones security definer de abajo.
revoke all on function app.motivo_ausencia_visible(uuid) from public, anon, authenticated, service_role;

-- ── 2. La tabla: el jefe todas; los demás, solo las propias ──────────────────
drop policy if exists ausentismos_leer on public.ausentismos;
create policy ausentismos_leer on public.ausentismos for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and ((select app.es_jefe())
              or ((select app.ambito()) in ('personal', 'quirofano')
                  and personal_id = (select app.personal_declarado()))));

-- ── 3. Cobertura de una guardia: el motivo solo a quien puede verlo ──────────
-- Idéntica a 0174 salvo la columna «motivo» (au.tipo::text → case … end).
create or replace function app.cobertura_personas(servicio uuid, dia date, guardia uuid)
returns table (id uuid, nombre text, grado text, ausente boolean, motivo text, ausente_hasta date)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.id, p.nombre_completo, r.grado, au.desde is not null,
         case when au.desde is not null and app.motivo_ausencia_visible(p.id) then au.tipo::text end,
         au.hasta
    from public.guardia_asignaciones a
    join public.personal p on p.id = a.residente_id and p.activo
    join public.residentes r on r.personal_id = p.id
    left join lateral (
      select x.desde, x.hasta, x.tipo from public.ausentismos x
       where x.personal_id = p.id and x.anulado_en is null and dia between x.desde and x.hasta
       limit 1) au on true
   where guardia is not null and a.guardia_id = guardia and a.servicio_id = servicio
     and a.anulado_en is null and a.desde <= dia and (a.hasta is null or a.hasta >= dia)
     and (r.fin_rotacion is null or r.fin_rotacion >= dia)
$$;
revoke all on function app.cobertura_personas(uuid, date, uuid) from public, anon, authenticated, service_role;

-- ── 4. Ausencias del servicio en un periodo (hasta 93 días) ──────────────────
-- Un renglón por ausencia vigente que toque el periodo: persona, su tipo de personal y fechas.
-- «motivo» solo para el jefe o la propia persona; nula para los demás. La nota nunca sale de aquí
-- (el jefe y la propia persona la leen de la tabla).
create or replace function app.ausentes(p_desde date, p_hasta date)
returns table (personal_id uuid, nombre text, tipo_personal text, desde date, hasta date, motivo text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 93 then
    raise exception 'Periodo no válido (hasta 93 días)' using errcode = '22023';
  end if;
  return query
    select x.personal_id, p.nombre_completo, p.tipo::text, x.desde, x.hasta,
           case when app.motivo_ausencia_visible(x.personal_id) then x.tipo::text end
      from public.ausentismos x
      join public.personal p on p.id = x.personal_id and p.servicio_id = v_servicio
     where x.servicio_id = v_servicio and x.anulado_en is null
       and x.desde <= p_hasta and x.hasta >= p_desde
     order by x.desde, p.nombre_completo;
end $$;
revoke all on function app.ausentes(date, date) from public, anon, authenticated, service_role;
grant execute on function app.ausentes(date, date) to authenticated;
