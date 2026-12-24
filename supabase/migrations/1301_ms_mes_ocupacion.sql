-- 1301 · El Mes de «Mi servicio» trae lo ocupado de cada turno: una sola lectura para computadora,
-- plegable y teléfono. Antes el teléfono leía las 5 o 6 semanas completas (app.ms_semana) para sacar
-- esos porcentajes.
--
-- app.ms_mes: misma firma y mismas llaves; gana `ocupacion`: {turno: 0–100} de las salas propias que abren
-- ese turno ese día (sin dato, ninguna lo abre). Son las cuentas de la semana: minutos usados entre los
-- aprovechables (app.mesa_horas); el turno lleno cuenta entero y lo prestado, como usado.
-- Cuerpo de 1234 con esa llave de más.
--
-- Varias unidades: la unidad y el servicio salen de la sesión (app.ms_sesion_json), nunca de quien llama;
-- los permisos de la función no cambian.

create or replace function app.ms_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.ms_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_servicio uuid := (s ->> 'servicio')::uuid;
  v_sh uuid := (s ->> 'sh')::uuid;
  v_desde date;
  v_hasta date;
  d date;
  t record;
  h jsonb;
  v_libres integer;
  v_l integer;
  v_turnos jsonb;
  out jsonb := '[]'::jsonb;
begin
  if p_mes is null then
    raise exception 'Elige el mes' using errcode = '22023';
  end if;
  v_desde := date_trunc('month', p_mes)::date;
  v_hasta := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  for d in select x::date from generate_series(v_desde, v_hasta, interval '1 day') x loop
    v_libres := 0;
    v_turnos := '{}'::jsonb;
    if v_sh is not null then
      for t in select x.sala_id, x.turno from app.tramos_de_la_unidad(v_unidad, d, d) x
                where x.asignacion in ('servicio', 'colegiada') and app.sala_propia_de(v_unidad, x.sala_id) = v_sh loop
        h := app.mesa_horas(v_unidad, t.sala_id, d, t.turno, null);
        v_libres := v_libres + (h ->> 'libres')::integer;
        -- Minutos usados y aprovechables del turno, sumando las salas que lo abren; el lleno cuenta entero.
        v_l := (h ->> 'l')::integer;
        if v_l > 0 then
          v_turnos := v_turnos || jsonb_build_object(t.turno, jsonb_build_object(
            'usado', coalesce((v_turnos -> t.turno::text ->> 'usado')::integer, 0)
                     + case when (h ->> 'lleno')::boolean then v_l else v_l - (h ->> 'quedan')::integer end,
            'total', coalesce((v_turnos -> t.turno::text ->> 'total')::integer, 0) + v_l));
        end if;
      end loop;
    end if;
    out := out || jsonb_build_object(
      'fecha', d,
      'cirugias', (select count(*) from public.programaciones_quirofano p
                    where p.unidad_id = v_unidad and p.servicio_id = v_servicio and p.cirugia_id is not null
                      and p.fecha = d and p.liberada_en is null and app.sala_propia_de(v_unidad, p.sala_id) = v_sh),
      'libres', v_libres,
      'ocupacion', (select coalesce(jsonb_object_agg(x.key, least(100, greatest(0,
                             round(100.0 * (x.value ->> 'usado')::integer / (x.value ->> 'total')::integer)))::integer), '{}'::jsonb)
                      from jsonb_each(v_turnos) x),
      'festivo', app.ms_festivo(v_unidad, d),
      'publicado', exists (select from public.publicaciones_dia x
                            where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.fecha = d));
  end loop;
  return out;
end $$;
