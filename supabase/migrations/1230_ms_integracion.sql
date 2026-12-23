-- 1230 · «Mi servicio» por bloques (S6): lo que ya existía al convertir las salas, y los datos de la
-- cirugía en su ficha (miservicio-decisiones.md §2.1, §5; miservicio-plan.md S6).
--
--  · Cirugías de OTROS servicios en una sala que 1200 dejó como propia (caso real: Sala 1 fija de TyO
--    con chips «Todos», con lugares ya apartados en la mesa): no se mueven, no se liberan y no cambian
--    de hora. Cada una queda como un préstamo YA tomado: su dueño la ve «Prestado a CG» (en lectura) y
--    CG o el moderador la siguen moviendo o liberando en la mesa. Como el dueño nunca prestó ese lugar
--    (`heredado`), al liberarse regresa a él y no queda «libre en la mesa».
--  · Lo del dueño apartado en la mesa en su propia sala y sin confirmar: queda programado (en sala propia
--    no hay junta que lo confirme). Lo que espera autorización no se toca: lo decide el moderador.
--  · La ficha dice y edita cirujano, sangre y notas (lo que tenía la hoja de programar por horas):
--    app.ms_cirugia_json los agrega y app.fn_ms_datos los guarda. Programar de nuevo una que volvió a la
--    cola conserva la sangre ya capturada (app.programar_efectos).
--
-- Varias unidades: la conversión va unidad por unidad; fn_ms_datos toma servicio y unidad de la sesión.
-- Nada se borra; ninguna hora, sala ni fecha cambia.

-- ── 1. Préstamos heredados de la conversión ─────────────────────────────────────────────────────
alter table public.mesa_prestamos add column heredado boolean not null default false;
comment on column public.mesa_prestamos.heredado is
  'true: no lo prestó el dueño; es la cirugía de otro servicio que ya estaba en la sala al volverse propia (1230). Al liberarse, el lugar regresa al dueño.';

create or replace function app.prestamo_soltar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.liberada_en is not null
     or (new.sala_id, new.fecha, new.turno, new.espacio) is distinct from (old.sala_id, old.fecha, old.turno, old.espacio) then
    update public.mesa_prestamos x
       set tomado_programacion_id = null, tomado_en = null,
           recuperado_en = case when x.heredado then now() else x.recuperado_en end,
           recuperado_por = case when x.heredado then x.prestado_por else x.recuperado_por end
     where x.unidad_id = new.unidad_id and x.tomado_programacion_id = new.id and x.recuperado_en is null
       and (new.liberada_en is not null
            or (x.sala_id, x.fecha, x.turno, x.espacio) is distinct from (new.sala_id, new.fecha, new.turno, new.espacio));
  end if;
  return null;
end $$;
revoke all on function app.prestamo_soltar() from public, anon, authenticated, service_role;

-- → {heredadas, confirmadas}. Idempotente.
create or replace function app.ms_heredar_ajenas(p_unidad uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n integer;
  m integer;
begin
  insert into public.mesa_prestamos (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio,
                                     turno_completo, prestado_por, prestado_en, tomado_programacion_id, tomado_en, heredado)
  select p.unidad_id, coalesce(h.servicio_argus_id, s.servicio_id), h.id, p.sala_id, p.fecha, p.turno, p.espacio,
         p.turno_completo, p.programada_por, p.programada_en, p.id, p.programada_en, true
    from public.programaciones_quirofano p
    join public.salas s on s.id = p.sala_id and s.unidad_id = p.unidad_id and s.quitada_en is null
    join public.servicios_hospital h on h.id = app.sala_propia_de(p.unidad_id, p.sala_id) and h.unidad_id = p.unidad_id
   where p.unidad_id = p_unidad and p.liberada_en is null and p.espacio is not null and p.turno is not null
     and p.servicio_hospital_id is distinct from h.id
     and not exists (select from public.mesa_prestamos k
                      where k.unidad_id = p.unidad_id and k.sala_id = p.sala_id and k.fecha = p.fecha
                        and k.turno = p.turno and k.espacio = p.espacio and k.recuperado_en is null);
  get diagnostics n = row_count;
  update public.programaciones_quirofano p
     set estado = 'programada', aceptacion = case when p.aceptacion = 'pendiente' then null else p.aceptacion end
   where p.unidad_id = p_unidad and p.liberada_en is null and p.estado = 'propuesta'
     and p.autorizacion is distinct from 'por_autorizar'
     and p.fecha >= app.hoy_de_la_unidad(p_unidad)
     and p.servicio_hospital_id = app.sala_propia_de(p.unidad_id, p.sala_id);
  get diagnostics m = row_count;
  return jsonb_build_object('heredadas', n, 'confirmadas', m);
end $$;
revoke all on function app.ms_heredar_ajenas(uuid) from public, anon, authenticated, service_role;

do $$
declare
  u uuid;
  r jsonb;
begin
  for u in select distinct x.unidad_id from public.salas x where x.quitada_en is null and x.admite = 'lista' loop
    r := app.ms_heredar_ajenas(u);
    raise notice '1230: unidad %: % cirugía(s) de otros servicios se quedan donde estaban (prestadas); % propia(s) confirmada(s)',
      u, r ->> 'heredadas', r ->> 'confirmadas';
  end loop;
end $$;

-- ── 2. La ficha: cirujano, diagnóstico, sangre y notas ──────────────────────────────────────────
-- Misma firma que 1204; agrega diagnostico, cirujanoId, sangre, tipoSangre (el del expediente) y notas,
-- solo a quien ve la cirugía completa (p_ver).
alter function app.ms_cirugia_json(public.programaciones_quirofano, boolean) rename to ms_cirugia_json_1204;
create or replace function app.ms_cirugia_json(p public.programaciones_quirofano, p_ver boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
begin
  if p_ver then
    select * into c from public.cirugias x where x.id = p.cirugia_id and x.servicio_id = p.servicio_id;
  end if;
  return app.ms_cirugia_json_1204(p, p_ver) || jsonb_build_object(
    'diagnostico', case when c.id is not null then jsonb_build_object('codigo', c.diagnostico_cie10,
                                                                      'texto', coalesce(c.diagnostico_texto, '')) end,
    'cirujanoId', c.cirujano_id,
    'sangre', case when c.sangre_paquetes is not null
                   then jsonb_build_object('paquetes', c.sangre_paquetes, 'tipo', c.sangre_tipo) end,
    'tipoSangre', (select pa.tipo_sangre from public.pacientes pa where pa.id = c.paciente_id),
    'notas', c.notas);
end $$;
revoke all on function app.ms_cirugia_json(public.programaciones_quirofano, boolean) from public, anon, authenticated, service_role;
revoke all on function app.ms_cirugia_json_1204(public.programaciones_quirofano, boolean) from public, anon, authenticated, service_role;

-- Guarda cirujano, sangre y notas de una programada en su sala propia (jefe o suplente). Todo el juego:
-- p_sangre nulo quita la sangre; p_notas vacío quita las notas; p_cirujano nulo, «sin asignar».
create or replace function app.fn_ms_datos(p_programacion uuid, p_version integer, p_cirujano uuid default null,
                                           p_sangre jsonb default null, p_notas text default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_servicio uuid := (c ->> 'servicio')::uuid;
  v_notas text := nullif(btrim(coalesce(p_notas, '')), '');
  v_paquetes smallint;
  v_tipo text;
  p public.programaciones_quirofano;
begin
  perform app.ms_exigir_programar(c);
  p := app.ms_tomar(c, p_programacion, p_version);
  if p.fecha < app.hoy_de_la_unidad(p.unidad_id) then
    raise exception 'Esa cirugía ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  if length(coalesce(v_notas, '')) > 500 then
    raise exception 'Las notas caben en 500 letras' using errcode = '22023';
  end if;
  if p_cirujano is not null
     and p_cirujano is distinct from (select x.cirujano_id from public.cirugias x where x.id = p.cirugia_id and x.servicio_id = v_servicio)
     and not exists (select from public.personal x where x.id = p_cirujano and x.servicio_id = v_servicio and x.activo) then
    raise exception 'Ese cirujano no es del servicio' using errcode = '22023';
  end if;
  if p_sangre is not null and jsonb_typeof(p_sangre) = 'object' then
    if coalesce(p_sangre ->> 'paquetes', '') !~ '^[0-9]{1,2}$' then
      raise exception 'Revisa los paquetes de sangre (1 a 10) y el tipo' using errcode = '22023', hint = 'sangre';
    end if;
    v_paquetes := (p_sangre ->> 'paquetes')::smallint;
    v_tipo := coalesce(nullif(p_sangre ->> 'tipo', ''), 'sin_tipificar');
    if v_paquetes not between 1 and 10
       or v_tipo not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar') then
      raise exception 'Revisa los paquetes de sangre (1 a 10) y el tipo' using errcode = '22023', hint = 'sangre';
    end if;
  end if;
  update public.cirugias
     set cirujano_id = p_cirujano, sangre_paquetes = v_paquetes, sangre_tipo = v_tipo, notas = v_notas
   where id = p.cirugia_id and servicio_id = v_servicio;
  return app.ms_respuesta(p, '[]'::jsonb, false);
end $$;
revoke all on function app.fn_ms_datos(uuid, integer, uuid, jsonb, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_ms_datos(uuid, integer, uuid, jsonb, text) to authenticated;

-- Dar lugar sin decir nada de la sangre conserva la que ya tenía (antes la borraba). Mismo cuerpo (1202).
create or replace function app.programar_efectos(p public.programaciones_quirofano, p_d jsonb, p_notas text,
                                                 p_quien uuid, p_lote uuid)
returns public.solicitudes_material
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
  m public.solicitudes_material;
begin
  update public.cirugias
     set estado = 'programada', programacion_actual_id = p.id, cirujano_id = (p_d ->> 'cirujano')::uuid,
         sangre_paquetes = case when p_d ->> 'paquetes' is not null then (p_d ->> 'paquetes')::smallint else sangre_paquetes end,
         sangre_tipo = case when p_d ->> 'paquetes' is not null then p_d ->> 'tipo' else sangre_tipo end,
         notas = coalesce(p_notas, notas)
   where id = (p_d ->> 'cirugia_id')::uuid
  returning * into c;
  m := app.quirofano_material_de_cirugia(c, true);
  if p_d ->> 'estancia_id' is not null then
    perform app.preparar_cirugia_interna(c.id, p.fecha);
  end if;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
  values (p.unidad_id, p.servicio_id, p.id, 'programada', null, app.programacion_foto(p), p_lote, p_quien);
  return m;
end $$;
revoke all on function app.programar_efectos(public.programaciones_quirofano, jsonb, text, uuid, uuid)
  from public, anon, authenticated, service_role;
