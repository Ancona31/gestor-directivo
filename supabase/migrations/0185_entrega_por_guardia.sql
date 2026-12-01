-- La entrega es de guardia a guardia (decisión del dueño, 1 dic):
--
--   «El jefe de servicio no entrega guardia. Las guardias entregan entre residentes. Una guardia
--    es un equipo y entrega el equipo A al equipo B; no hay que seleccionar un residente
--    específico, toda la guardia entrega. Siempre la A a la B, la B a la C, la C a la D y la D a
--    la A. Eso nunca se mueve.»
--
-- 1. public.entregas_guardia deja de pedir a una persona que recibe:
--    · recibe_id pasa a ser opcional y obsoleto (las entregas viejas lo conservan y se siguen
--      leyendo); las nuevas lo dejan nulo.
--    · Toda fila dice a quién se entregó: o la guardia que entrega y la que recibe (las nuevas,
--      obligatorias), o la persona (las anteriores a esta migración).
--    · entrega_por sigue siendo quién tocó «Entregar guardia»: dato de auditoría, NO «quien
--      entrega» (entrega la guardia).
--    · cierre_fuera_del_relevo: true si quien cerró no era de la guardia que entrega ni de la que
--      recibe (rotante, sin guardia asignada, cambio de última hora); nulo en las anteriores.
--    · La clave de idempotencia queda acotada al servicio (regla de varias unidades; era deuda
--      en la guarda 18).
--
-- 2. app.fn_entregar_guardia(clave, pacientes, secciones) sustituye a
--    app.fn_registrar_entrega_guardia(recibe, clave, pacientes, secciones), que se retira:
--    · solo la cierra un residente activo del servicio (ni el jefe ni los médicos de base;
--      pueden recorrerla en lectura);
--    · qué guardia entrega y cuál recibe lo decide la base con la rotación en el instante del
--      cierre (el relevo de las 07:00 más cercano, como app.guardia_en); el cliente no lo manda;
--    · sin rotación con fecha de arranque (o sin guardia para alguno de los dos días) no se
--      inventan equipos: no se cierra (hint sin_guardias).
--
-- La sección «Fuera de la unidad» y app.entrega_de_guardia() no cambian aquí. Idempotente.

-- ── 1. Tabla ───────────────────────────────────────────────────────────────────
alter table public.entregas_guardia
  alter column recibe_id drop not null,
  add column if not exists cierre_fuera_del_relevo boolean;

do $$
declare
  c record;
begin
  -- El check de 0093 (entrega_por distinto de recibe_id) falla con las dos nulas: se acota a las
  -- filas con persona que recibe.
  for c in
    select conname from pg_constraint
     where conrelid = 'public.entregas_guardia'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%entrega_por IS DISTINCT FROM recibe_id%'
       and conname <> 'entregas_guardia_no_a_si_mismo'
  loop
    execute format('alter table public.entregas_guardia drop constraint %I', c.conname);
  end loop;
  if not exists (select from pg_constraint where conname = 'entregas_guardia_no_a_si_mismo') then
    alter table public.entregas_guardia add constraint entregas_guardia_no_a_si_mismo
      check (recibe_id is null or entrega_por is distinct from recibe_id);
  end if;
  -- A quién se entregó: a una guardia (desde 0185) o, en las anteriores, a una persona.
  if not exists (select from pg_constraint where conname = 'entregas_guardia_a_quien') then
    alter table public.entregas_guardia add constraint entregas_guardia_a_quien
      check (recibe_id is not null or (guardia_entrega_id is not null and guardia_recibe_id is not null));
  end if;
  -- Clave de idempotencia acotada al servicio.
  if not exists (select from pg_constraint where conname = 'entregas_guardia_clave_servicio') then
    alter table public.entregas_guardia add constraint entregas_guardia_clave_servicio
      unique (servicio_id, clave_idempotencia);
  end if;
  if exists (select from pg_constraint where conname = 'entregas_guardia_clave_idempotencia_key') then
    alter table public.entregas_guardia drop constraint entregas_guardia_clave_idempotencia_key;
  end if;
end $$;

comment on column public.entregas_guardia.entrega_por is
  'Quién tocó «Entregar guardia» (auditoría). No es quien entrega: entrega la guardia (guardia_entrega_id).';
comment on column public.entregas_guardia.recibe_id is
  'Obsoleta desde 0185: persona que recibía en las entregas anteriores. Las nuevas reciben de guardia a guardia.';
comment on column public.entregas_guardia.guardia_entrega_id is
  'Guardia que entregó, según la rotación en entregada_en (la decide la base).';
comment on column public.entregas_guardia.guardia_recibe_id is
  'Guardia que recibió, según la rotación en entregada_en (la decide la base).';
comment on column public.entregas_guardia.cierre_fuera_del_relevo is
  'true: quien cerró no era de la guardia que entrega ni de la que recibe. Nulo antes de 0185.';

-- ── 2. El relevo de un instante ────────────────────────────────────────────────
-- El corte de las 07:00 más cercano (de 19:00 a 19:00): el día de guardia de 12 h después.
-- Entrega la guardia del día anterior al corte y recibe la del corte. Misma regla que
-- app.guardia_en (0174) y que el disparador de 0177, que ahora la usa. Solo para funciones de la
-- base (recibe el servicio; nadie de la app la ejecuta).
create or replace function app.relevo_de_entrega(servicio uuid, instante timestamptz)
returns table (corte date, entrega uuid, recibe uuid)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select c.dia,
         (select g.guardia_id from app.guardia_del_dia(servicio, c.dia - 1) g),
         (select g.guardia_id from app.guardia_del_dia(servicio, c.dia) g)
    from (select app.dia_de_guardia(instante + interval '12 hours') as dia) c
$$;
revoke all on function app.relevo_de_entrega(uuid, timestamptz) from public, anon, authenticated, service_role;

create or replace function app.entrega_con_guardias() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
begin
  select * into v from app.relevo_de_entrega(new.servicio_id, coalesce(new.entregada_en, now()));
  new.guardia_entrega_id := v.entrega;
  new.guardia_recibe_id := v.recibe;
  return new;
end $$;
revoke all on function app.entrega_con_guardias() from public, anon, authenticated, service_role;

-- La auditoría reinstala su disparador con las columnas vigentes.
call auditoria.activar('public.entregas_guardia');

-- ── 3. Cerrar la entrega ───────────────────────────────────────────────────────
-- Lo que la pantalla necesita para «Hecho»: qué guardia entregó a cuál y a qué hora. Solo la
-- llama app.fn_entregar_guardia (con la fila de su servicio); nadie de la app la ejecuta.
create or replace function app.entrega_guardia_json(e public.entregas_guardia) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', e.id,
    'entregada_en', e.entregada_en,
    'pacientes', e.pacientes,
    'guardia_entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre)
                          from public.guardias g
                         where g.id = e.guardia_entrega_id and g.servicio_id = e.servicio_id),
    'guardia_recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre)
                         from public.guardias g
                        where g.id = e.guardia_recibe_id and g.servicio_id = e.servicio_id),
    'cierre_fuera_del_relevo', e.cierre_fuera_del_relevo)
$$;
revoke all on function app.entrega_guardia_json(public.entregas_guardia)
  from public, anon, authenticated, service_role;

create or replace function app.fn_entregar_guardia(
  p_clave_idempotencia uuid, p_pacientes integer default 0, p_secciones jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_ahora timestamptz := now();
  v_relevo record;
  v_de_las_guardias boolean;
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
  -- Solo un residente activo del servicio cierra la entrega (decisión del dueño, 1 dic).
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
  -- ¿Era de la guardia que entrega (el día anterior al corte) o de la que recibe (el del corte)?
  -- Si no, cierra igual (rotantes, cambios de última hora) y queda anotado.
  v_de_las_guardias := exists (
    select from public.guardia_asignaciones a
     where a.servicio_id = v_servicio and a.residente_id = v_yo and a.anulado_en is null
       and ((a.guardia_id = v_relevo.entrega and a.desde <= v_relevo.corte - 1
             and (a.hasta is null or a.hasta >= v_relevo.corte - 1))
         or (a.guardia_id = v_relevo.recibe and a.desde <= v_relevo.corte
             and (a.hasta is null or a.hasta >= v_relevo.corte))));
  insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por,
                                       entrega_sesion, recibe_id, pacientes, secciones, entregada_en,
                                       cierre_fuera_del_relevo)
  select s.unidad_id, s.id, p_clave_idempotencia, app.guardia_desde(), v_yo, auth.uid(), null,
         greatest(coalesce(p_pacientes, 0), 0), coalesce(p_secciones, '{}'::jsonb), v_ahora,
         not v_de_las_guardias
    from public.servicios s where s.id = v_servicio
  on conflict (servicio_id, clave_idempotencia) do nothing
  returning * into r;
  if r.id is null then
    select * into r from public.entregas_guardia
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
  end if;
  return app.entrega_guardia_json(r);
end $$;
revoke all on function app.fn_entregar_guardia(uuid, integer, jsonb) from public, anon, authenticated, service_role;
grant execute on function app.fn_entregar_guardia(uuid, integer, jsonb) to authenticated;

-- La entrega a una persona se retira: con ella el jefe o un médico de base podían cerrarla.
drop function if exists app.fn_registrar_entrega_guardia(uuid, uuid, integer, jsonb);
