-- Solo la guardia que entrega cierra la entrega (decisión del dueño, 1 dic):
--
--   «El botón "Entregar guardia" le aparece únicamente a los residentes que pertenecen a la
--    guardia que entrega según la rotación en ese instante (si A entrega a B, solo a los de A).
--    El jefe solo ve: no entrega ni recibe.»
--
-- 1. app.es_de_la_guardia(servicio, persona, guardia, dia): la pertenencia. Residente activo del
--    servicio con asignación vigente a esa guardia ese día de guardia (rotantes incluidos mientras
--    su rotación siga vigente). Una ausencia NO quita la pertenencia: si está y cierra, vale.
-- 2. app.fn_entregar_guardia(clave, pacientes, secciones, p_entrega, p_recibe) sustituye a la de
--    0185 (tres argumentos):
--    · jefe, médico de base o computadora del piso sin nombre: 42501, hint solo_residentes (igual);
--    · residente que no es de la guardia que entrega (otra guardia o sin guardia): 42501, hint
--      otra_guardia, «La entrega la cierra la Guardia A»;
--    · p_entrega/p_recibe: las guardias que mostraba la pantalla. Si el relevo ya es otro (pasaron
--      las 19:00 con la pantalla abierta, el jefe cambió el ancla…): P0001, hint relevo_cambio,
--      y no se registra. Nulas: sin comprobación (la base decide igual; el cliente no la manda).
--    · cierre_fuera_del_relevo queda siempre false en las nuevas: check NOT VALID (las anteriores
--      a esta migración conservan su valor; la tabla es inmutable).
-- 3. app.estado_entrega(): lo que necesitan la entrega, Hoy en el piso y el tablero para decir lo
--    mismo que la base: el relevo de ahora, si ya se cerró (y cómo) y si quien consulta puede
--    cerrarla (la misma regla que la función de cierre).
--
-- El relevo es el de 0185 (app.relevo_de_entrega): el corte de las 07:00 más cercano, de 19:00 a
-- 19:00; entrega la guardia del día anterior al corte y recibe la del corte. Idempotente.

-- ── 1. Pertenencia ─────────────────────────────────────────────────────────────
create or replace function app.es_de_la_guardia(servicio uuid, persona uuid, guardia uuid, dia date)
returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select persona is not null and guardia is not null and exists (
    select from public.guardia_asignaciones a
      join public.personal p on p.id = a.residente_id
      join public.residentes r on r.personal_id = p.id
     where a.servicio_id = servicio and a.residente_id = persona and a.guardia_id = guardia
       and a.anulado_en is null and a.desde <= dia and (a.hasta is null or a.hasta >= dia)
       and p.servicio_id = servicio and p.tipo = 'residente' and p.activo
       and (r.fin_rotacion is null or r.fin_rotacion >= dia))
$$;
revoke all on function app.es_de_la_guardia(uuid, uuid, uuid, date) from public, anon, authenticated, service_role;

-- ── 2. Cerrar la entrega ───────────────────────────────────────────────────────
do $$
begin
  if not exists (select from pg_constraint where conname = 'entregas_guardia_cierra_la_guardia') then
    alter table public.entregas_guardia add constraint entregas_guardia_cierra_la_guardia
      check (cierre_fuera_del_relevo is not true) not valid;
  end if;
end $$;
comment on column public.entregas_guardia.cierre_fuera_del_relevo is
  'Histórico (0185–0186): true si quien cerró no era de la guardia que entrega ni de la que recibe. Desde 0187 solo cierra la guardia que entrega: false en las nuevas.';

drop function if exists app.fn_entregar_guardia(uuid, integer, jsonb);
create or replace function app.fn_entregar_guardia(
  p_clave_idempotencia uuid, p_pacientes integer default 0, p_secciones jsonb default '{}',
  p_entrega uuid default null, p_recibe uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_ahora timestamptz := now();
  v_relevo record;
  v_nombre text;
  r public.entregas_guardia;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de la entrega' using errcode = '22023';
  end if;
  -- Doble toque o reintento: la misma entrega.
  select * into r from public.entregas_guardia
   where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
  if r.id is not null then
    return app.entrega_guardia_json(r);
  end if;
  -- Solo residentes (ni el jefe, ni los médicos de base, ni la computadora del piso sin nombre).
  if v_yo is null or not exists (
       select from public.personal p
        where p.id = v_yo and p.servicio_id = v_servicio and p.tipo = 'residente' and p.activo) then
    raise exception 'La entrega la cierran los residentes de la guardia'
      using errcode = '42501', hint = 'solo_residentes';
  end if;
  if jsonb_typeof(coalesce(p_secciones, '{}'::jsonb)) <> 'object' then
    raise exception 'Secciones inválidas' using errcode = '22023';
  end if;
  -- Qué guardia entrega y cuál recibe: la rotación en este instante. Sin ella no se inventa.
  select * into v_relevo from app.relevo_de_entrega(v_servicio, v_ahora);
  if v_relevo.entrega is null or v_relevo.recibe is null then
    raise exception 'Faltan las guardias del servicio: el jefe las configura en Configuración › Guardias'
      using errcode = 'P0001', hint = 'sin_guardias';
  end if;
  select g.nombre into v_nombre from public.guardias g
   where g.id = v_relevo.entrega and g.servicio_id = v_servicio;
  -- Lo que mostraba la pantalla ya no es el relevo de ahora: no se registra otra cosa.
  if (p_entrega is not null and p_entrega is distinct from v_relevo.entrega)
     or (p_recibe is not null and p_recibe is distinct from v_relevo.recibe) then
    raise exception 'Cambió el relevo: ahora entrega la Guardia % a la Guardia %', v_nombre,
      (select g.nombre from public.guardias g where g.id = v_relevo.recibe and g.servicio_id = v_servicio)
      using errcode = 'P0001', hint = 'relevo_cambio';
  end if;
  -- Solo la guardia que entrega (pertenencia vigente en el día de guardia del cierre).
  if not app.es_de_la_guardia(v_servicio, v_yo, v_relevo.entrega, app.dia_de_guardia(v_ahora)) then
    raise exception 'La entrega la cierra la Guardia %', v_nombre
      using errcode = '42501', hint = 'otra_guardia';
  end if;
  insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por,
                                       entrega_sesion, recibe_id, pacientes, secciones, entregada_en,
                                       cierre_fuera_del_relevo)
  select s.unidad_id, s.id, p_clave_idempotencia, app.guardia_desde(), v_yo, auth.uid(), null,
         greatest(coalesce(p_pacientes, 0), 0), coalesce(p_secciones, '{}'::jsonb), v_ahora, false
    from public.servicios s where s.id = v_servicio
  on conflict (servicio_id, clave_idempotencia) do nothing
  returning * into r;
  if r.id is null then
    select * into r from public.entregas_guardia
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
  end if;
  return app.entrega_guardia_json(r);
end $$;
revoke all on function app.fn_entregar_guardia(uuid, integer, jsonb, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_entregar_guardia(uuid, integer, jsonb, uuid, uuid) to authenticated;

-- ── 3. Estado de la entrega de ahora ───────────────────────────────────────────
-- {corte, entrega {id, nombre}, recibe {id, nombre}, puedo_cerrar, cerrada (la última entrega
-- registrada de este relevo, o null)}. Para jefe, personal y quirófano de su servicio.
create or replace function app.estado_entrega() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_ahora timestamptz := now();
  v_relevo record;
  v_yo uuid;
  r public.entregas_guardia;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  select * into v_relevo from app.relevo_de_entrega(v_servicio, v_ahora);
  -- Entregas de este relevo: las cerradas entre las 19:00 anteriores y las 19:00 del corte.
  select * into r from public.entregas_guardia e
   where e.servicio_id = v_servicio
     and e.entregada_en > v_ahora - interval '2 days'
     and app.dia_de_guardia(e.entregada_en + interval '12 hours') = v_relevo.corte
   order by e.entregada_en desc limit 1;
  return jsonb_build_object(
    'corte', v_relevo.corte,
    'entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                 where g.id = v_relevo.entrega and g.servicio_id = v_servicio),
    'recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                where g.id = v_relevo.recibe and g.servicio_id = v_servicio),
    'puedo_cerrar', v_relevo.recibe is not null
                    and app.es_de_la_guardia(v_servicio, v_yo, v_relevo.entrega, app.dia_de_guardia(v_ahora)),
    'cerrada', case when r.id is not null then app.entrega_guardia_json(r) end);
end $$;
revoke all on function app.estado_entrega() from public, anon, authenticated, service_role;
grant execute on function app.estado_entrega() to authenticated;
