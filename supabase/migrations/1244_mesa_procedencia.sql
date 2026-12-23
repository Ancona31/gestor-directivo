-- 1244 · «Cama o externo»: la procedencia del paciente en la mesa de la colegiada.
--
-- La programación oficial y la vista concentrada dicen de dónde sale el paciente. De los servicios
-- con Argus se sabe (la cama de su estancia; la externa, «Externo»); los demás lo escriben en su
-- formulario corto.
--   · cirugias_otros_servicios.procedencia y colegiada_pendientes.procedencia: «Externo», «Cama 218»
--     o nulo (sin dato: en papel va en blanco). La pendiente la pasa sola a la cirugía al apartarle
--     lugar (disparador), así no se tocan las funciones que ponen en la mesa.
--   · app.mesa_procedencia(programación) → «Externo» | «Cama 218» | nulo, para CUALQUIER cirugía de
--     la mesa. app.mesa_cirugia_json la trae en `procedencia` (solo a quien ve el nombre).
--   · app.fn_mesa_poner_procedencia(programación, texto): el moderador la completa en una ya puesta
--     en la mesa (solo de servicios sin Argus; en los otros manda Piso).
--
-- Varias unidades: la unidad sale de la sesión o de la fila; todo id se busca dentro de ella.

alter table public.cirugias_otros_servicios
  add column procedencia text check (procedencia = 'Externo' or procedencia ~ '^Cama [^ ].{0,19}$');
comment on column public.cirugias_otros_servicios.procedencia is
  'De dónde sale el paciente (1244): «Externo» o «Cama 218». Nulo = no se sabe. Se lee con app.mesa_procedencia.';
alter table public.colegiada_pendientes
  add column procedencia text check (procedencia = 'Externo' or procedencia ~ '^Cama [^ ].{0,19}$');
comment on column public.colegiada_pendientes.procedencia is
  'De dónde sale el paciente (1244), como en cirugias_otros_servicios: pasa sola a la cirugía al apartarle lugar.';

-- «externo» → Externo · «cama  218», «218» → Cama 218 · vacío → nulo. Error en llano si no cabe.
create or replace function app.procedencia_normal(p text) returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v text := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
begin
  if v = '' then
    return null;
  end if;
  if lower(v) in ('externo', 'externa') then
    return 'Externo';
  end if;
  v := upper(btrim(regexp_replace(v, '^cama( |$)', '', 'i')));
  if length(v) not between 1 and 20 then
    raise exception 'Revisa la cama del paciente' using errcode = '22023', hint = 'procedencia';
  end if;
  return 'Cama ' || v;
end $$;
revoke all on function app.procedencia_normal(text) from public, anon, authenticated, service_role;

create or replace function app.mesa_procedencia(p public.programaciones_quirofano) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when p.cirugia_otro_id is not null then
      (select o.procedencia from public.cirugias_otros_servicios o
        where o.id = p.cirugia_otro_id and o.unidad_id = p.unidad_id)
    else
      (select case
                -- Sin estancia (consulta externa) o egresado antes de operarse: llega de su casa.
                when e.id is null or e.egreso_en < p.inicio then 'Externo'
                when nullif(btrim(e.cama), '') is null then null
                else 'Cama ' || btrim(regexp_replace(btrim(e.cama), '^cama ', '', 'i'))
              end
         from public.cirugias c
         left join public.estancias e on e.id = c.estancia_id and e.servicio_id = c.servicio_id and e.invalidada_en is null
        where c.id = p.cirugia_id and c.unidad_id = p.unidad_id)
  end
$$;
revoke all on function app.mesa_procedencia(public.programaciones_quirofano) from public, anon, authenticated, service_role;

-- Al apartarle lugar, la pendiente pasa su procedencia a la cirugía que nació de ella.
create or replace function app.pendiente_pasa_procedencia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.programacion_id is not null and new.procedencia is not null then
    update public.cirugias_otros_servicios o set procedencia = new.procedencia
      from public.programaciones_quirofano p
     where p.id = new.programacion_id and p.unidad_id = new.unidad_id
       and o.id = p.cirugia_otro_id and o.unidad_id = new.unidad_id
       and o.cancelada_en is null and o.procedencia is distinct from new.procedencia;
  end if;
  return new;
end $$;
revoke all on function app.pendiente_pasa_procedencia() from public, anon, authenticated, service_role;
create trigger procedencia after update of programacion_id on public.colegiada_pendientes
  for each row execute function app.pendiente_pasa_procedencia();

-- ── El formulario corto (cuerpos de 1134, 1121 y 1136; solo se agrega la procedencia) ──────────
CREATE OR REPLACE FUNCTION app.colegiada_cirugia_corta(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_nombre text := nullif(btrim(coalesce(p ->> 'paciente', '')), '');
  v_nss_crudo text := regexp_replace(coalesce(p ->> 'nss', ''), '[\s.-]', '', 'g');
  v_nss text;
  v_agregado text := upper(nullif(regexp_replace(coalesce(p ->> 'agregado', ''), '[\s-]', '', 'g'), ''));
  v_edad integer;
  v_anio_actual integer := extract(year from now())::integer;
  v_dx text := nullif(btrim(coalesce(p ->> 'diagnostico_cie10', '')), '');
  v_dx_texto text := nullif(btrim(coalesce(p ->> 'diagnostico', '')), '');
  v_op text := nullif(btrim(coalesce(p ->> 'procedimiento_cie9', '')), '');
  v_op_texto text := nullif(btrim(coalesce(p ->> 'procedimiento', '')), '');
  v_cirujano text := nullif(btrim(coalesce(p ->> 'cirujano', '')), '');
  v_duracion integer;
  v_material boolean := coalesce((p ->> 'material')::boolean, false);
  v_material_texto text := nullif(btrim(coalesce(p ->> 'material_texto', '')), '');
  v_paquetes smallint;
  v_tipo text;
  -- 1244: «Externo» o «Cama 218».
  v_proc text := app.procedencia_normal(p ->> 'procedencia');
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Revisa los datos de la cirugía' using errcode = '22023';
  end if;
  begin
    v_edad := (p ->> 'edad')::integer;
    v_duracion := (p ->> 'duracion_min')::integer;
    if p -> 'sangre' is not null and jsonb_typeof(p -> 'sangre') = 'object' then
      v_paquetes := (p -> 'sangre' ->> 'paquetes')::smallint;
      v_tipo := nullif(p -> 'sangre' ->> 'tipo', '');
    end if;
  exception when others then
    raise exception 'Revisa los datos de la cirugía' using errcode = '22023';
  end;
  if v_nombre is null or length(v_nombre) not between 3 and 120 then
    raise exception 'Escribe el nombre del paciente' using errcode = '22023', hint = 'paciente';
  end if;
  -- Exactamente 10 dígitos (Ángel, 17-dic): sin el verificador.
  if v_nss_crudo !~ '^[0-9]{10}$' then
    raise exception 'Revisa el NSS (10 números)' using errcode = '22023', hint = 'nss';
  end if;
  v_nss := app.normalizar_nss(v_nss_crudo);
  if v_nss is null or not app.nss_valido(v_nss) then
    raise exception 'Revisa el NSS (10 números)' using errcode = '22023', hint = 'nss';
  end if;
  -- El agregado de Piso (1M1990OR) y un año de nacimiento posible (como app.fn_ingresar_paciente).
  if v_agregado is null or not app.agregado_valido(v_agregado) or app.agregado_anio(v_agregado) > v_anio_actual then
    raise exception 'Revisa el agregado (8 caracteres, como 1M1985OR)' using errcode = '22023', hint = 'agregado';
  end if;
  -- La edad sale sola del agregado (se puede corregir a mano).
  v_edad := coalesce(v_edad, v_anio_actual - app.agregado_anio(v_agregado));
  if v_edad is null or v_edad not between 0 and 120 then
    raise exception 'Pon la edad del paciente' using errcode = '22023', hint = 'edad';
  end if;
  if v_dx is null or not exists (select from public.cat_diagnosticos d where d.cie10 = v_dx) then
    raise exception 'Elige el diagnóstico del catálogo' using errcode = '22023', hint = 'diagnostico';
  end if;
  if v_op is null or not exists (select from public.cat_cie9 c where c.codigo = v_op) then
    raise exception 'Elige la operación del catálogo' using errcode = '22023', hint = 'procedimiento';
  end if;
  if length(coalesce(v_dx_texto, '')) > 500 or length(coalesce(v_op_texto, '')) > 300 then
    raise exception 'El diagnóstico o la operación son demasiado largos' using errcode = '22023';
  end if;
  if v_cirujano is null or length(v_cirujano) > 120 then
    raise exception 'Escribe el nombre del cirujano' using errcode = '22023', hint = 'cirujano';
  end if;
  if v_duracion is null or v_duracion < 10 or v_duracion > 960 then
    raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
  end if;
  if v_material and (v_material_texto is null or length(v_material_texto) > 300) then
    raise exception 'Escribe qué material requiere' using errcode = '22023', hint = 'material';
  end if;
  if v_paquetes is not null and (v_paquetes not between 1 and 10
     or v_tipo is null or v_tipo not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar')) then
    raise exception 'Elige los paquetes de sangre (1 a 10) y el tipo; si no se sabe, «Sin tipificar»'
      using errcode = '22023', hint = 'sangre';
  end if;
  return jsonb_build_object('paciente', v_nombre, 'nss', v_nss, 'agregado', v_agregado, 'edad', v_edad,
                            'diagnostico_cie10', v_dx,
                            'diagnostico', v_dx_texto,
                            'procedimiento_cie9', v_op,
                            'procedimiento', v_op_texto,
                            'cirujano', v_cirujano, 'duracion_min', v_duracion, 'material', v_material,
                            'material_texto', case when v_material then v_material_texto end,
                            'sangre_paquetes', v_paquetes, 'sangre_tipo', case when v_paquetes is not null then v_tipo end,
                            'procedencia', v_proc);
end $function$;

CREATE OR REPLACE FUNCTION app.fn_anotar_pendiente(p_datos jsonb, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  q record;
  d jsonb;
  x public.colegiada_pendientes;
begin
  select * into q from app.colegiada_pendientes_quien();
  if p_clave is not null then
    select * into x from public.colegiada_pendientes c
     where c.unidad_id = q.unidad and c.clave_idempotencia = p_clave and c.servicio_hospital_id = q.servicio_hospital;
    if x.id is not null then
      return jsonb_build_object('id', x.id, 'version', x.version, 'repetido', true);
    end if;
  end if;
  d := app.colegiada_cirugia_capturada(p_datos);
  insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por, paciente_nombre,
                                           nss, agregado, edad, diagnostico_cie10, diagnostico_texto,
                                           procedimiento_cie9, procedimiento_texto, cirujano_nombre, duracion_min,
                                           requiere_material, material_texto, sangre_paquetes, sangre_tipo,
                                           clave_idempotencia, procedencia)
  values (q.unidad, q.anfitrion, q.servicio_hospital, q.personal_id, d ->> 'paciente', d ->> 'nss', d ->> 'agregado',
          (d ->> 'edad')::smallint, d ->> 'diagnostico_cie10', left(d ->> 'diagnostico', 500),
          d ->> 'procedimiento_cie9', left(d ->> 'procedimiento', 300), d ->> 'cirujano', (d ->> 'duracion_min')::integer,
          (d ->> 'material')::boolean, d ->> 'material_texto', (d ->> 'sangre_paquetes')::smallint, d ->> 'sangre_tipo',
          p_clave, d ->> 'procedencia')
  returning * into x;
  return jsonb_build_object('id', x.id, 'version', x.version, 'repetido', false);
end $function$;

CREATE OR REPLACE FUNCTION app.fn_editar_pendiente(p_pendiente uuid, p_datos jsonb, p_version integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  q record;
  d jsonb;
  x public.colegiada_pendientes;
begin
  select * into q from app.colegiada_pendientes_quien();
  x := app.colegiada_pendiente_tomar(q.unidad, q.servicio_hospital, p_pendiente, p_version);
  perform app.colegiada_pendiente_libre(x);
  d := app.colegiada_cirugia_capturada(p_datos);
  update public.colegiada_pendientes
     set paciente_nombre = d ->> 'paciente', nss = d ->> 'nss', agregado = d ->> 'agregado',
         edad = (d ->> 'edad')::smallint, diagnostico_cie10 = d ->> 'diagnostico_cie10',
         diagnostico_texto = left(d ->> 'diagnostico', 500), procedimiento_cie9 = d ->> 'procedimiento_cie9',
         procedimiento_texto = left(d ->> 'procedimiento', 300), cirujano_nombre = d ->> 'cirujano',
         duracion_min = (d ->> 'duracion_min')::integer, requiere_material = (d ->> 'material')::boolean,
         material_texto = d ->> 'material_texto', sangre_paquetes = (d ->> 'sangre_paquetes')::smallint,
         sangre_tipo = d ->> 'sangre_tipo', procedencia = d ->> 'procedencia', editada_por = q.personal_id
   where id = x.id and unidad_id = q.unidad
  returning * into x;
  return jsonb_build_object('id', x.id, 'version', x.version);
end $function$;

create or replace function app.colegiada_pendiente_corta(x public.colegiada_pendientes, p_duracion integer)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('paciente', x.paciente_nombre, 'nss', x.nss, 'agregado', x.agregado, 'edad', x.edad,
                            'diagnostico_cie10', x.diagnostico_cie10, 'diagnostico', x.diagnostico_texto,
                            'procedimiento_cie9', x.procedimiento_cie9, 'procedimiento', x.procedimiento_texto,
                            'cirujano', x.cirujano_nombre, 'duracion_min', coalesce(p_duracion, x.duracion_min),
                            'material', x.requiere_material, 'material_texto', x.material_texto,
                            'procedencia', x.procedencia,
                            'sangre', case when x.sangre_paquetes is not null
                                           then jsonb_build_object('paquetes', x.sangre_paquetes, 'tipo', x.sangre_tipo) end)
$$;

create or replace function app.colegiada_pendiente_json(x public.colegiada_pendientes) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', x.id, 'version', x.version, 'servicio_hospital_id', x.servicio_hospital_id,
    'paciente', x.paciente_nombre, 'nss', x.nss, 'agregado', x.agregado, 'edad', x.edad,
    'diagnostico_cie10', x.diagnostico_cie10,
    'diagnostico_catalogo', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = x.diagnostico_cie10),
    'diagnostico', x.diagnostico_texto,
    'procedimiento_cie9', x.procedimiento_cie9,
    'procedimiento_catalogo', (select c.descripcion from public.cat_cie9 c where c.codigo = x.procedimiento_cie9),
    'procedimiento', x.procedimiento_texto,
    'cirujano', x.cirujano_nombre, 'duracion_min', x.duracion_min,
    'material', x.requiere_material, 'material_texto', x.material_texto,
    'procedencia', x.procedencia,
    'sangre', case when x.sangre_paquetes is not null
                   then jsonb_build_object('paquetes', x.sangre_paquetes, 'tipo', x.sangre_tipo) end,
    'estado', x.estado,
    'solicitada', x.solicitud_id is not null,
    'dias', greatest(0, app.hoy_de_la_unidad(x.unidad_id)
                        - (x.creado_en at time zone app.zona_horaria_unidad(x.unidad_id))::date),
    'anotada_en', x.creado_en,
    'anotada_por', (select p.nombre_completo from public.personal p where p.id = x.anotada_por))
$$;

-- ── La mesa (cuerpo de 1204 más `procedencia`) ────────────────────────────────────────────────
create or replace function app.mesa_cirugia_json(p public.programaciones_quirofano, p_ver boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r jsonb := app.mesa_ref_de(p);
begin
  return app.mesa_cirugia_json_1155(p, p_ver) || jsonb_build_object(
    'procedencia', case when p_ver then app.mesa_procedencia(p) end,
    'subidaEn', case when r ->> 'id' is not null then app.ms_subida(r ->> 'tipo', (r ->> 'id')::uuid) end,
    'colocadaEn', p.colocada_en,
    'colocadaPor', (select x.nombre_completo from public.personal x where x.id = p.colocada_por and x.unidad_id = p.unidad_id));
end $$;

-- El moderador completa la de una cirugía ya puesta (servicio sin Argus). → {programacion_id, procedencia}
create or replace function app.fn_mesa_poner_procedencia(p_programacion uuid, p_procedencia text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_proc text := app.procedencia_normal(p_procedencia);
  p public.programaciones_quirofano;
begin
  perform app.colegiada_exigir(v_unidad);
  select * into p from public.programaciones_quirofano x
   where x.id = p_programacion and x.unidad_id = v_unidad and x.liberada_en is null;
  if p.id is null then
    raise exception 'Esa cirugía ya no está en la mesa' using errcode = 'P0002';
  end if;
  if p.cirugia_otro_id is null then
    raise exception 'La cama de este paciente se cambia en Piso' using errcode = 'P0001', hint = 'piso';
  end if;
  update public.cirugias_otros_servicios set procedencia = v_proc
   where id = p.cirugia_otro_id and unidad_id = v_unidad and cancelada_en is null
     and procedencia is distinct from v_proc;
  update public.colegiada_pendientes set procedencia = v_proc
   where programacion_id = p.id and unidad_id = v_unidad and procedencia is distinct from v_proc;
  return jsonb_build_object('programacion_id', p.id, 'procedencia', v_proc);
end $$;
revoke all on function app.fn_mesa_poner_procedencia(uuid, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_mesa_poner_procedencia(uuid, text) to authenticated;
