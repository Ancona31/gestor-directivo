-- 1. Grados de residencia R1 a R8 (decisión del dueño, 30 nov): ortopedia llega a R4, pero otras
-- especialidades tienen R5–R8. Solo se amplía el check de residentes.grado (0171); lo que ya
-- estaba guardado sigue siendo válido. Idempotente.
alter table public.residentes drop constraint if exists residentes_grado_check;
alter table public.residentes
  add constraint residentes_grado_check
  check (grado in ('R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8'));

-- 2. Turnos de atención: "24:00" como hora de cierre (entrevista 4). Antes el máximo era 23:59 y
--    nadie podía tomar turno de 23:59:00 a 23:59:59. "24:00" = hasta el fin del día: el time de
--    Postgres lo admite (24:00:00 es mayor que cualquier hora del día) y app.tomar_turno compara
--    ahora < cierre, así que no cambia. Un horario que cruce la medianoche sigue sin poder darse
--    (abre < cierra): pasada la medianoche es otro día, con sus propios días de atención.
create or replace function app.turnos_atencion_validos(t jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select jsonb_typeof(t) = 'object' and (
    t = '{}'::jsonb or (
      (select count(*) from jsonb_object_keys(t)) = 4
      and jsonb_typeof(t -> 'dias') = 'array'
      and jsonb_array_length(t -> 'dias') between 1 and 7
      and not exists (select from jsonb_array_elements(t -> 'dias') d
                       where jsonb_typeof(d) <> 'number' or d::text !~ '^[1-7]$')
      and (select count(distinct d::text) from jsonb_array_elements(t -> 'dias') d)
          = jsonb_array_length(t -> 'dias')
      and jsonb_typeof(t -> 'abre') = 'string' and (t ->> 'abre') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and jsonb_typeof(t -> 'cierra') = 'string'
      and (t ->> 'cierra') ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'
      and (t ->> 'abre') < (t ->> 'cierra')
      and jsonb_typeof(t -> 'cupo') = 'number' and (t ->> 'cupo') ~ '^[0-9]{1,3}$'
      and (t ->> 'cupo')::integer between 1 and 500
    )
  )
$$;
