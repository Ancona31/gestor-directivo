-- 1186 · Mesa de la colegiada: UNA sola regla para quién aparta en una sala (correcciones de Ángel,
-- 19-dic). Antes la mesa juntaba dos reglas y ganaba la vieja:
--   · la de «Salas y turnos» (0860–0862): una sala fija de un servicio, o una casilla de la semana tipo
--     de un servicio, era SOLO de ese servicio salvo que «ofreciera sus huecos»
--     (app.mesa_turno_abierto de 1151: permitidos = [dueño del tramo]);
--   · la de la configuración de la colegiada (1180): los chips «Servicios que pueden usarla»
--     (salas.admite y sala_servicios_permitidos).
-- Ángel marcó «Todos» en los chips de sus salas fijas de TyO y la mesa siguió diciendo «solo TyO».
-- Decisión del dueño: los chips son la regla. Desde aquí:
--   · quién aparta, propone, mueve o pide lugar en la mesa = los chips de la sala (Todos o su lista);
--   · el dueño de un tramo (sala fija o casilla de un servicio) sigue siendo de ese servicio en
--     «Mi servicio» (sus horas por sala y lo que programa por horas) y conserva lo de 1152: en su propio
--     tramo el jefe cambia directo después del cierre. Ya no cierra la sala a los demás en la mesa.
--   · el tramo sigue diciendo si la sala abre ese día y turno («Sin turno» o «Cerrada» no abren).
--
-- Datos existentes: lo que muestran los chips es lo que el dueño ve y eligió, así que se respeta tal
-- cual («Todos» sigue siendo todos). Para no dejar fuera a nadie que hoy aparta en su propio tramo, en
-- una sala de lista se agregan a la lista el servicio de la sala fija y el de cada casilla de la semana
-- tipo que no estuviera (la regla vieja ya los dejaba entrar: `v_lista || dueño`). Nada se borra.
--
-- Varias unidades: las funciones reciben la unidad que ya tomó de la sesión quien las llama
-- (app.mesa_contexto / app.mesa_sesion_json); toda búsqueda filtra por ella.

-- ── 1. Datos: la lista de una sala incluye a los dueños de sus tramos ───────────────────────────
insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
select distinct s.unidad_id, s.servicio_id, s.id, d.sh
  from public.salas s
  cross join lateral (
    select s.fija_servicio_hospital_id as sh where s.fija_servicio_hospital_id is not null
    union
    select st.servicio_hospital_id from public.sala_semana_tipo st
     where st.unidad_id = s.unidad_id and st.sala_id = s.id and st.asignacion = 'servicio'
       and st.servicio_hospital_id is not null
  ) d
  join public.servicios_hospital h on h.id = d.sh and h.unidad_id = s.unidad_id and h.quitado_en is null
 where s.admite = 'lista' and s.quitada_en is null
   and not exists (select from public.sala_servicios_permitidos p
                    where p.unidad_id = s.unidad_id and p.sala_id = s.id and p.servicio_hospital_id = d.sh
                      and p.anulado_en is null);

-- ── 2. ¿Dónde se puede apartar? ─────────────────────────────────────────────────────────────────
--   → {abierto, asignacion, solo_servicio_hospital_id, permitidos: uuid[] | null}
-- abierto: el tramo de ese día y turno es de un servicio o de la colegiada (no «sin turno» ni
-- «cerrada»). permitidos: los chips (null = todos). solo_servicio_hospital_id: el dueño del tramo en
-- «Mi servicio» (sala fija o casilla de un servicio que no ofrece sus huecos); ya NO limita quién
-- aparta, solo dice cuándo es el propio tramo de un jefe (app.mesa_lugar, 1152).
create or replace function app.mesa_turno_abierto(p_unidad uuid, p_sala uuid, p_fecha date,
                                                  p_turno public.turno_quirurgico) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  t record;
  s public.salas;
begin
  select * into s from public.salas x where x.id = p_sala and x.unidad_id = p_unidad and x.quitada_en is null;
  if s.id is null then
    return jsonb_build_object('abierto', false, 'asignacion', 'sin_turno', 'solo_servicio_hospital_id', null,
                              'permitidos', null);
  end if;
  select * into t from app.tramos_de_la_unidad(p_unidad, p_fecha, p_fecha, p_sala) x where x.turno = p_turno;
  return jsonb_build_object(
    'abierto', t.asignacion in ('servicio', 'colegiada'),
    'asignacion', t.asignacion,
    'solo_servicio_hospital_id', case when t.asignacion = 'servicio' and not t.ofrecido then t.servicio_hospital_id end,
    'permitidos', case when s.admite = 'lista' then
                    to_jsonb(array(select a.servicio_hospital_id from public.sala_servicios_permitidos a
                                    where a.unidad_id = p_unidad and a.sala_id = p_sala and a.anulado_en is null
                                    order by a.servicio_hospital_id))
                  end);
end $$;
revoke all on function app.mesa_turno_abierto(uuid, uuid, date, public.turno_quirurgico) from public, anon, authenticated, service_role;

-- ¿Ese servicio del hospital puede ocupar ese turno? Nulo si sí; si no, el porqué. Solo los chips.
create or replace function app.mesa_no_permitido(p_abierto jsonb, p_servicio_hospital uuid) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case
    when not coalesce((p_abierto ->> 'abierto')::boolean, false) then
      case p_abierto ->> 'asignacion' when 'cerrada' then 'La sala está cerrada ese día'
                                      else 'La sala no opera en ese turno' end
    when p_abierto -> 'permitidos' is not null and jsonb_typeof(p_abierto -> 'permitidos') = 'array'
         and not (p_abierto -> 'permitidos' ? p_servicio_hospital::text) then
      'Esa sala no la usa ese servicio'
  end
$$;
revoke all on function app.mesa_no_permitido(jsonb, uuid) from public, anon, authenticated, service_role;
