-- 1121 · Quirófano, colegiada (E4K): las cirugías pendientes de programar de cada servicio del
-- hospital (maqueta aceptada por Ángel el 17-dic-2026, «Mis cirugías, colegiada»).
--
-- El médico de la colegiada (jefe o encargado de programación de OTRO servicio del hospital) anota
-- sus cirugías SIN fecha, con el formulario corto de siempre; después, en el tablero colegiado, las
-- arrastra a un hueco y eligen la hora. Decisiones de Ángel (17-dic, «procede con tus
-- recomendaciones»):
--  · La lista es POR SERVICIO DEL HOSPITAL: todos los médicos de la colegiada de ese servicio ven y
--    editan las mismas pendientes.
--  · El moderador ve las de todos los servicios, SOLO para consultar.
--  · Programar una pendiente pasa por la MISMA lógica que cargar con el formulario corto
--    (app.colegiada_cirugia_corta, app.colegiada_lugar, app.colegiada_crear_corta): su tramo propio
--    queda programado; «Colegiada» y «Disponible» nacen propuesta según la fase; nada se encima.
--    Tras el cierre, en sala colegiada se pide con app.fn_solicitar_cambio (como el formulario corto).
--  · Una pendiente que no se programa se queda (sus días de espera siguen corriendo). Sin caducidad
--    ni tarea programada.
--  · «Regresar a mis pendientes»: la misma regla que quitar del tablero (app.fn_cancelar_colegiada).
--
-- Además, pedido de Ángel del mismo día para el formulario corto (también el del tablero): el NSS
-- son EXACTAMENTE 10 dígitos y el agregado calcula la edad (app.colegiada_cirugia_corta).
--
-- Varias unidades: la unidad, el servicio del hospital y la persona salen de la sesión
-- (app.colegiada_sesion()) en la primera línea; todo id se busca dentro de esa unidad y de ese
-- servicio del hospital (uno ajeno = no existe). Nadie escribe directo ni borra: se quita (estado).

-- ── 1. El formulario corto, más estricto (misma firma que 0987) ──────────────────────────────
create or replace function app.colegiada_cirugia_corta(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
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
                            'diagnostico', coalesce(v_dx_texto, (select d.descripcion from public.cat_diagnosticos d where d.cie10 = v_dx)),
                            'procedimiento_cie9', v_op,
                            'procedimiento', coalesce(v_op_texto, (select c.descripcion from public.cat_cie9 c where c.codigo = v_op)),
                            'cirujano', v_cirujano, 'duracion_min', v_duracion, 'material', v_material,
                            'material_texto', case when v_material then v_material_texto end,
                            'sangre_paquetes', v_paquetes, 'sangre_tipo', case when v_paquetes is not null then v_tipo end);
end $$;
revoke all on function app.colegiada_cirugia_corta(jsonb) from public, anon, authenticated, service_role;

-- ── 2. La tabla ──────────────────────────────────────────────────────────────────────────────
create table public.colegiada_pendientes (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- El anfitrión del Quirófano de la unidad (dueño del registro, como las demás de la colegiada).
  servicio_id uuid not null,
  -- El servicio del hospital dueño de la pendiente: todos sus médicos de la colegiada la ven.
  servicio_hospital_id uuid not null,
  anotada_por uuid not null references public.personal (id),
  -- El formulario corto (los mismos campos y reglas que app.colegiada_cirugia_corta).
  paciente_nombre text not null check (length(btrim(paciente_nombre)) between 3 and 120),
  nss text not null check (nss ~ '^[0-9]{10}$'),
  agregado text not null check (app.agregado_valido(agregado)),
  edad smallint not null check (edad between 0 and 120),
  diagnostico_cie10 text not null,
  diagnostico_texto text not null check (length(diagnostico_texto) between 1 and 500),
  procedimiento_cie9 text not null,
  procedimiento_texto text not null check (length(procedimiento_texto) between 1 and 300),
  cirujano_nombre text not null check (length(btrim(cirujano_nombre)) between 1 and 120),
  duracion_min integer not null check (duracion_min between 10 and 960),
  requiere_material boolean not null default false,
  material_texto text check (material_texto is null or length(material_texto) between 1 and 300),
  sangre_paquetes smallint check (sangre_paquetes is null or sangre_paquetes between 1 and 10),
  sangre_tipo text check (sangre_tipo is null
                          or sangre_tipo in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar')),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'programada', 'quitada')),
  -- Programada: su lugar en el tablero (la cirugía corta y su programación).
  programacion_id uuid,
  programada_por uuid references public.personal (id),
  programada_en timestamptz,
  -- Tras el cierre, en sala colegiada: la solicitud de «agregar» que espera al moderador.
  solicitud_id uuid,
  quitada_por uuid references public.personal (id),
  quitada_en timestamptz,
  editada_por uuid references public.personal (id),
  clave_idempotencia uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  foreign key (programacion_id, unidad_id) references public.programaciones_quirofano (id, unidad_id),
  foreign key (solicitud_id, unidad_id) references public.colegiada_solicitudes_cambio (id, unidad_id),
  check ((estado = 'programada') = (programacion_id is not null)),
  check ((programacion_id is null) = (programada_en is null) and (programada_en is null) = (programada_por is null)),
  check ((estado = 'quitada') = (quitada_en is not null)),
  check ((quitada_en is null) = (quitada_por is null)),
  check (solicitud_id is null or estado = 'pendiente'),
  check ((sangre_paquetes is null) = (sangre_tipo is null)),
  check (requiere_material = (material_texto is not null)),
  unique (id, unidad_id)
);
comment on table public.colegiada_pendientes is
  'Cirugías pendientes de programar de cada servicio del hospital en la colegiada (1121): el formulario corto sin fecha. Las ven y editan los médicos de la colegiada de ese servicio; el moderador solo las consulta. Nunca se borran (se quitan).';
create index colegiada_pendientes_servicio on public.colegiada_pendientes (unidad_id, servicio_hospital_id, estado);
create unique index colegiada_pendientes_programacion on public.colegiada_pendientes (unidad_id, programacion_id)
  where programacion_id is not null;
create unique index colegiada_pendientes_clave on public.colegiada_pendientes (unidad_id, clave_idempotencia)
  where clave_idempotencia is not null;

create trigger tocar before update on public.colegiada_pendientes
  for each row execute function app.tocar_fila();
-- Señal al tema quirofano:<unidad> (0851): el cajón «Mis pendientes» del tablero se refresca.
create trigger quirofano after insert or update on public.colegiada_pendientes
  for each row execute function app.quirofano_avisar();
alter table public.colegiada_pendientes enable row level security;
alter table public.colegiada_pendientes force row level security;
revoke all on public.colegiada_pendientes from public, anon, authenticated, service_role;
-- Sin grant de lectura: se lee por las funciones de abajo (su servicio del hospital o el
-- moderador). La política existe por si algún día se concede: nunca fuera de la unidad.
create policy colegiada_pendientes_leer on public.colegiada_pendientes for select to authenticated
  using (unidad_id = (select app.unidad_quirofano()) and (select app.ve_colegiada()));
call auditoria.activar('public.colegiada_pendientes', '{version}');

-- Unidad, servicios, quién la anotó y cuándo no cambian.
create or replace function app.colegiada_pendiente_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.servicio_hospital_id, new.anotada_por, new.creado_en)
     is distinct from (old.unidad_id, old.servicio_id, old.servicio_hospital_id, old.anotada_por, old.creado_en) then
    raise exception 'La pendiente no cambia de servicio ni de hospital' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger fija before update on public.colegiada_pendientes
  for each row execute function app.colegiada_pendiente_fija();

-- ── 3. Piezas internas ─────────────────────────────────────────────────────────────────────
-- La sesión que anota: un médico de la colegiada con su servicio del hospital (que opera).
create or replace function app.colegiada_pendientes_quien()
returns table (unidad uuid, anfitrion uuid, personal_id uuid, servicio_hospital uuid)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ses record;
begin
  select * into ses from app.colegiada_sesion();
  perform app.colegiada_exigir(ses.unidad);
  if ses.grupo is distinct from 'colegiada_medico' or ses.servicio_hospital is null then
    raise exception 'Solo los médicos de la colegiada anotan las cirugías pendientes de su servicio'
      using errcode = '42501';
  end if;
  unidad := ses.unidad;
  anfitrion := ses.anfitrion;
  personal_id := ses.personal_id;
  servicio_hospital := ses.servicio_hospital;
  return next;
end $$;
revoke all on function app.colegiada_pendientes_quien() from public, anon, authenticated, service_role;

-- Toma una pendiente de ese servicio del hospital, con candado y versión. Interna.
create or replace function app.colegiada_pendiente_tomar(p_unidad uuid, p_servicio_hospital uuid,
                                                         p_pendiente uuid, p_version integer)
returns public.colegiada_pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x public.colegiada_pendientes;
begin
  select * into x from public.colegiada_pendientes c
   where c.id = p_pendiente and c.unidad_id = p_unidad and c.servicio_hospital_id = p_servicio_hospital
     for update;
  if x.id is null then
    raise exception 'Cirugía pendiente no encontrada' using errcode = 'P0002';
  end if;
  if p_version is not null and x.version <> p_version then
    raise exception 'La cirugía cambió mientras la editabas; vuelve a cargar'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  return x;
end $$;
revoke all on function app.colegiada_pendiente_tomar(uuid, uuid, uuid, integer) from public, anon, authenticated, service_role;

-- Sigue pendiente y sin solicitud por resolver (si no, no se edita, quita ni programa). Interna.
create or replace function app.colegiada_pendiente_libre(x public.colegiada_pendientes) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if x.estado = 'programada' then
    raise exception 'Esa cirugía ya está en el tablero' using errcode = 'P0001', hint = 'programada';
  end if;
  if x.estado = 'quitada' then
    raise exception 'Esa cirugía ya se quitó de tus pendientes' using errcode = 'P0001', hint = 'quitada';
  end if;
  if x.solicitud_id is not null then
    raise exception 'Esa cirugía ya tiene una solicitud por resolver' using errcode = 'P0001', hint = 'solicitada';
  end if;
end $$;
revoke all on function app.colegiada_pendiente_libre(public.colegiada_pendientes) from public, anon, authenticated, service_role;

-- La pendiente como formulario corto (con otra duración si se cambió al programar). Interna.
create or replace function app.colegiada_pendiente_corta(x public.colegiada_pendientes, p_duracion integer)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('paciente', x.paciente_nombre, 'nss', x.nss, 'agregado', x.agregado, 'edad', x.edad,
                            'diagnostico_cie10', x.diagnostico_cie10, 'diagnostico', x.diagnostico_texto,
                            'procedimiento_cie9', x.procedimiento_cie9, 'procedimiento', x.procedimiento_texto,
                            'cirujano', x.cirujano_nombre, 'duracion_min', coalesce(p_duracion, x.duracion_min),
                            'material', x.requiere_material, 'material_texto', x.material_texto,
                            'sangre', case when x.sangre_paquetes is not null
                                           then jsonb_build_object('paquetes', x.sangre_paquetes, 'tipo', x.sangre_tipo) end)
$$;
revoke all on function app.colegiada_pendiente_corta(public.colegiada_pendientes, integer) from public, anon, authenticated, service_role;

-- Una pendiente para la pantalla (días de espera en el día de la unidad). Interna.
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
    'sangre', case when x.sangre_paquetes is not null
                   then jsonb_build_object('paquetes', x.sangre_paquetes, 'tipo', x.sangre_tipo) end,
    'estado', x.estado,
    'solicitada', x.solicitud_id is not null,
    'dias', greatest(0, app.hoy_de_la_unidad(x.unidad_id)
                        - (x.creado_en at time zone app.zona_horaria_unidad(x.unidad_id))::date),
    'anotada_en', x.creado_en,
    'anotada_por', (select p.nombre_completo from public.personal p where p.id = x.anotada_por))
$$;
revoke all on function app.colegiada_pendiente_json(public.colegiada_pendientes) from public, anon, authenticated, service_role;

-- ── 4. Anotar, editar, quitar y deshacer ─────────────────────────────────────────────────────
-- p_datos: el formulario corto sin lugar → {id, version, repetido}
create or replace function app.fn_anotar_pendiente(p_datos jsonb, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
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
  d := app.colegiada_cirugia_corta(p_datos);
  insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por, paciente_nombre,
                                           nss, agregado, edad, diagnostico_cie10, diagnostico_texto,
                                           procedimiento_cie9, procedimiento_texto, cirujano_nombre, duracion_min,
                                           requiere_material, material_texto, sangre_paquetes, sangre_tipo,
                                           clave_idempotencia)
  values (q.unidad, q.anfitrion, q.servicio_hospital, q.personal_id, d ->> 'paciente', d ->> 'nss', d ->> 'agregado',
          (d ->> 'edad')::smallint, d ->> 'diagnostico_cie10', left(d ->> 'diagnostico', 500),
          d ->> 'procedimiento_cie9', left(d ->> 'procedimiento', 300), d ->> 'cirujano', (d ->> 'duracion_min')::integer,
          (d ->> 'material')::boolean, d ->> 'material_texto', (d ->> 'sangre_paquetes')::smallint, d ->> 'sangre_tipo',
          p_clave)
  returning * into x;
  return jsonb_build_object('id', x.id, 'version', x.version, 'repetido', false);
end $$;
revoke all on function app.fn_anotar_pendiente(jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_anotar_pendiente(jsonb, uuid) to authenticated;

create or replace function app.fn_editar_pendiente(p_pendiente uuid, p_datos jsonb, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record;
  d jsonb;
  x public.colegiada_pendientes;
begin
  select * into q from app.colegiada_pendientes_quien();
  x := app.colegiada_pendiente_tomar(q.unidad, q.servicio_hospital, p_pendiente, p_version);
  perform app.colegiada_pendiente_libre(x);
  d := app.colegiada_cirugia_corta(p_datos);
  update public.colegiada_pendientes
     set paciente_nombre = d ->> 'paciente', nss = d ->> 'nss', agregado = d ->> 'agregado',
         edad = (d ->> 'edad')::smallint, diagnostico_cie10 = d ->> 'diagnostico_cie10',
         diagnostico_texto = left(d ->> 'diagnostico', 500), procedimiento_cie9 = d ->> 'procedimiento_cie9',
         procedimiento_texto = left(d ->> 'procedimiento', 300), cirujano_nombre = d ->> 'cirujano',
         duracion_min = (d ->> 'duracion_min')::integer, requiere_material = (d ->> 'material')::boolean,
         material_texto = d ->> 'material_texto', sangre_paquetes = (d ->> 'sangre_paquetes')::smallint,
         sangre_tipo = d ->> 'sangre_tipo', editada_por = q.personal_id
   where id = x.id and unidad_id = q.unidad
  returning * into x;
  return jsonb_build_object('id', x.id, 'version', x.version);
end $$;
revoke all on function app.fn_editar_pendiente(uuid, jsonb, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_editar_pendiente(uuid, jsonb, integer) to authenticated;

-- Quitar: ya no se programará (no se borra; «Deshacer» la regresa).
create or replace function app.fn_quitar_pendiente(p_pendiente uuid, p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record;
  x public.colegiada_pendientes;
begin
  select * into q from app.colegiada_pendientes_quien();
  x := app.colegiada_pendiente_tomar(q.unidad, q.servicio_hospital, p_pendiente, p_version);
  perform app.colegiada_pendiente_libre(x);
  update public.colegiada_pendientes set estado = 'quitada', quitada_en = now(), quitada_por = q.personal_id
   where id = x.id and unidad_id = q.unidad
  returning * into x;
  return jsonb_build_object('id', x.id, 'version', x.version);
end $$;
revoke all on function app.fn_quitar_pendiente(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_quitar_pendiente(uuid, integer) to authenticated;

-- «Deshacer» de quitar: vuelve a sus pendientes con sus días de espera.
create or replace function app.fn_restaurar_pendiente(p_pendiente uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record;
  x public.colegiada_pendientes;
begin
  select * into q from app.colegiada_pendientes_quien();
  x := app.colegiada_pendiente_tomar(q.unidad, q.servicio_hospital, p_pendiente, null);
  if x.estado = 'pendiente' then
    return jsonb_build_object('id', x.id, 'version', x.version);
  end if;
  if x.estado <> 'quitada' then
    raise exception 'Esa cirugía ya está en el tablero' using errcode = 'P0001', hint = 'programada';
  end if;
  update public.colegiada_pendientes set estado = 'pendiente', quitada_en = null, quitada_por = null
   where id = x.id and unidad_id = q.unidad
  returning * into x;
  return jsonb_build_object('id', x.id, 'version', x.version);
end $$;
revoke all on function app.fn_restaurar_pendiente(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_restaurar_pendiente(uuid) to authenticated;

-- ── 5. Programar una pendiente (y su inversa) ──────────────────────────────────────────────
-- Lo mismo que app.fn_cargar_colegiada para el médico de la colegiada, con los datos de la
-- pendiente: el lugar lo decide app.colegiada_lugar (fase, tramo, sala de lista), la cirugía y su
-- programación app.colegiada_crear_corta (nada se encima). Todo o nada: la pendiente queda
-- «programada» con su lugar.
--   → {programacion_id, pendiente_id, repetido, estado, fecha, turno, version, avisos[]}
create or replace function app.fn_programar_pendiente(p_pendiente uuid, p_sala uuid, p_inicio timestamptz,
                                                      p_duracion_min integer default null,
                                                      p_version integer default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record;
  x public.colegiada_pendientes;
  d jsonb;
  v_lugar jsonb;
  p public.programaciones_quirofano;
begin
  select * into q from app.colegiada_pendientes_quien();
  x := app.colegiada_pendiente_tomar(q.unidad, q.servicio_hospital, p_pendiente, null);
  -- Idempotente por clave: la misma programación.
  if p_clave is not null and x.estado = 'programada' then
    select y.* into p from public.programaciones_quirofano y
      join public.cirugias_otros_servicios o on o.id = y.cirugia_otro_id and o.unidad_id = y.unidad_id
     where y.id = x.programacion_id and y.unidad_id = q.unidad and o.clave_idempotencia = p_clave;
    if p.id is not null then
      return jsonb_build_object('programacion_id', p.id, 'pendiente_id', x.id, 'repetido', true, 'estado', p.estado,
                                'fecha', p.fecha, 'turno', p.turno, 'version', p.version, 'avisos', '[]'::jsonb);
    end if;
  end if;
  if p_version is not null and x.version <> p_version then
    raise exception 'La cirugía cambió mientras la editabas; vuelve a cargar'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  perform app.colegiada_pendiente_libre(x);
  d := app.colegiada_cirugia_corta(app.colegiada_pendiente_corta(x, p_duracion_min));
  v_lugar := app.colegiada_lugar(q.unidad, p_sala, p_inicio, q.servicio_hospital, false, false, null);
  p := app.colegiada_crear_corta(q.unidad, q.anfitrion, q.servicio_hospital, d, p_sala, p_inicio, v_lugar,
                                 q.personal_id, null, p_clave);
  update public.colegiada_pendientes
     set estado = 'programada', programacion_id = p.id, programada_en = now(), programada_por = q.personal_id,
         duracion_min = (d ->> 'duracion_min')::integer
   where id = x.id and unidad_id = q.unidad;
  return jsonb_build_object('programacion_id', p.id, 'pendiente_id', x.id, 'repetido', false, 'estado', p.estado,
                            'fecha', p.fecha, 'turno', p.turno, 'version', p.version,
                            'avisos', app.quirofano_avisos(q.unidad, p_sala, v_lugar, p_inicio, p.fin, array[p.id])
                                      || (v_lugar -> 'avisos'));
end $$;
revoke all on function app.fn_programar_pendiente(uuid, uuid, timestamptz, integer, integer, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_programar_pendiente(uuid, uuid, timestamptz, integer, integer, uuid) to authenticated;

-- Tras el cierre, en sala colegiada o hueco disponible: se pide al moderador con la solicitud de
-- siempre (app.fn_solicitar_cambio «agregar» con el formulario corto). La pendiente queda
-- «solicitada» hasta que conteste: aprobada → programada; rechazada → vuelve a estar libre.
create or replace function app.fn_solicitar_pendiente(p_pendiente uuid, p_sala uuid, p_inicio timestamptz,
                                                      p_duracion_min integer, p_motivo text, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record;
  x public.colegiada_pendientes;
  r jsonb;
begin
  select * into q from app.colegiada_pendientes_quien();
  x := app.colegiada_pendiente_tomar(q.unidad, q.servicio_hospital, p_pendiente, null);
  if p_clave is not null and x.solicitud_id is not null
     and exists (select from public.colegiada_solicitudes_cambio s
                  where s.id = x.solicitud_id and s.unidad_id = q.unidad and s.clave_idempotencia = p_clave) then
    return jsonb_build_object('id', x.solicitud_id, 'pendiente_id', x.id, 'repetido', true);
  end if;
  perform app.colegiada_pendiente_libre(x);
  r := app.fn_solicitar_cambio('agregar', null,
                               jsonb_build_object('sala_id', p_sala, 'inicio', p_inicio,
                                                  'cirugia', app.colegiada_pendiente_corta(x, p_duracion_min)),
                               p_motivo, p_clave);
  update public.colegiada_pendientes set solicitud_id = (r ->> 'id')::uuid
   where id = x.id and unidad_id = q.unidad;
  return r || jsonb_build_object('pendiente_id', x.id);
end $$;
revoke all on function app.fn_solicitar_pendiente(uuid, uuid, timestamptz, integer, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_solicitar_pendiente(uuid, uuid, timestamptz, integer, text, uuid) to authenticated;

-- El moderador contesta la solicitud de una pendiente: aprobada → queda en el tablero (la
-- programación que creó la aprobación); rechazada → vuelve a estar libre en la lista.
create or replace function app.colegiada_pendiente_por_solicitud() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.tipo <> 'agregar' or new.estado = old.estado then
    return new;
  end if;
  if new.estado = 'aprobada' and new.resultado_programacion_id is not null then
    update public.colegiada_pendientes
       set estado = 'programada', programacion_id = new.resultado_programacion_id, solicitud_id = null,
           programada_en = coalesce(new.resuelta_en, now()), programada_por = new.solicitada_por
     where unidad_id = new.unidad_id and solicitud_id = new.id;
  elsif new.estado = 'rechazada' then
    update public.colegiada_pendientes set solicitud_id = null
     where unidad_id = new.unidad_id and solicitud_id = new.id;
  end if;
  return new;
end $$;
revoke all on function app.colegiada_pendiente_por_solicitud() from public, anon, authenticated, service_role;
create trigger pendientes after update of estado on public.colegiada_solicitudes_cambio
  for each row execute function app.colegiada_pendiente_por_solicitud();

-- «Regresar a mis pendientes»: una cirugía corta de su servicio sale del tablero con la regla de
-- siempre (app.fn_cancelar_colegiada: lo suyo en la carga, su sala propia siempre, de mañana en
-- adelante) y vuelve a la lista sin fecha. Si vino de una pendiente, es esa (con sus días de
-- espera); si se cargó con el formulario corto, nace una con sus datos. → {pendiente_id, version}
create or replace function app.fn_regresar_a_pendientes(p_programacion uuid, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record;
  p public.programaciones_quirofano;
  o public.cirugias_otros_servicios;
  x public.colegiada_pendientes;
begin
  select * into q from app.colegiada_pendientes_quien();
  select * into p from public.programaciones_quirofano y
   where y.id = p_programacion and y.unidad_id = q.unidad and y.servicio_hospital_id = q.servicio_hospital
     and y.cirugia_otro_id is not null;
  if p.id is null then
    raise exception 'Cirugía programada no encontrada' using errcode = 'P0002';
  end if;
  select * into o from public.cirugias_otros_servicios c where c.id = p.cirugia_otro_id and c.unidad_id = q.unidad;
  perform app.fn_cancelar_colegiada(p_programacion, 'Regresó a las pendientes de su servicio', p_version);
  select * into x from public.colegiada_pendientes c
   where c.unidad_id = q.unidad and c.programacion_id = p.id for update;
  if x.id is not null then
    update public.colegiada_pendientes
       set estado = 'pendiente', programacion_id = null, programada_en = null, programada_por = null,
           duracion_min = greatest(10, least(960, (extract(epoch from p.fin - p.inicio) / 60)::integer))
     where id = x.id and unidad_id = q.unidad
    returning * into x;
  else
    insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por, paciente_nombre,
                                             nss, agregado, edad, diagnostico_cie10, diagnostico_texto,
                                             procedimiento_cie9, procedimiento_texto, cirujano_nombre, duracion_min,
                                             requiere_material, material_texto, sangre_paquetes, sangre_tipo)
    values (q.unidad, q.anfitrion, q.servicio_hospital, q.personal_id, o.paciente_nombre,
            left(regexp_replace(o.nss, '[^0-9]', '', 'g'), 10), o.agregado, o.edad,
            o.diagnostico_cie10, coalesce(o.diagnostico_texto, (select d.descripcion from public.cat_diagnosticos d where d.cie10 = o.diagnostico_cie10)),
            o.procedimiento_cie9, coalesce(o.procedimiento_texto, (select c.descripcion from public.cat_cie9 c where c.codigo = o.procedimiento_cie9)),
            o.cirujano_nombre, greatest(10, least(960, (extract(epoch from p.fin - p.inicio) / 60)::integer)),
            o.requiere_material, case when o.requiere_material then coalesce(o.material_texto, 'Material') end,
            o.sangre_paquetes, case when o.sangre_paquetes is not null then coalesce(o.sangre_tipo, 'sin_tipificar') end)
    returning * into x;
  end if;
  return jsonb_build_object('pendiente_id', x.id, 'version', x.version);
end $$;
revoke all on function app.fn_regresar_a_pendientes(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_regresar_a_pendientes(uuid, integer) to authenticated;

-- ── 6. Lecturas ──────────────────────────────────────────────────────────────────────────────
-- Lo del médico de la colegiada: su servicio, sus pendientes (las de todo su servicio), cuántas
-- anotó hoy y lo de su servicio ya en el tablero (de hoy en adelante).
create or replace function app.colegiada_mis_pendientes() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record;
  v_hoy date;
  v_zona text;
begin
  select * into q from app.colegiada_pendientes_quien();
  v_hoy := app.hoy_de_la_unidad(q.unidad);
  v_zona := app.zona_horaria_unidad(q.unidad);
  return jsonb_build_object(
    'hoy', v_hoy,
    'servicio', (select jsonb_build_object('id', h.id, 'nombre', h.nombre, 'abreviatura', h.abreviatura, 'color', h.color)
                   from public.servicios_hospital h where h.id = q.servicio_hospital and h.unidad_id = q.unidad),
    'anotadas_hoy', (select count(*) from public.colegiada_pendientes c
                      where c.unidad_id = q.unidad and c.servicio_hospital_id = q.servicio_hospital
                        and c.anotada_por = q.personal_id
                        and (c.creado_en at time zone v_zona)::date = v_hoy),
    'pendientes', coalesce((select jsonb_agg(app.colegiada_pendiente_json(c) order by c.creado_en)
                              from public.colegiada_pendientes c
                             where c.unidad_id = q.unidad and c.servicio_hospital_id = q.servicio_hospital
                               and c.estado = 'pendiente'), '[]'::jsonb),
    'en_tablero', coalesce((select jsonb_agg(jsonb_build_object(
                               'programacion_id', p.id, 'version', p.version, 'fecha', p.fecha,
                               'inicio_min', (extract(epoch from (p.inicio at time zone v_zona) - p.fecha::timestamp) / 60)::integer,
                               'duracion_min', (extract(epoch from p.fin - p.inicio) / 60)::integer,
                               'sala', s.nombre, 'estado', p.estado, 'tramo', app.colegiada_tramo_de(p),
                               'paciente', o.paciente_nombre, 'edad', o.edad, 'diagnostico', o.diagnostico_texto,
                               'procedimiento', o.procedimiento_texto,
                               'pendiente_id', (select c.id from public.colegiada_pendientes c
                                                 where c.unidad_id = q.unidad and c.programacion_id = p.id))
                             order by p.inicio)
                              from public.programaciones_quirofano p
                              join public.salas s on s.id = p.sala_id and s.unidad_id = p.unidad_id
                              join public.cirugias_otros_servicios o on o.id = p.cirugia_otro_id and o.unidad_id = p.unidad_id
                             where p.unidad_id = q.unidad and p.servicio_hospital_id = q.servicio_hospital
                               and p.liberada_en is null and p.fecha >= v_hoy), '[]'::jsonb));
end $$;
revoke all on function app.colegiada_mis_pendientes() from public, anon, authenticated, service_role;
grant execute on function app.colegiada_mis_pendientes() to authenticated;

-- El moderador: las pendientes de todos los servicios, solo para consultar.
create or replace function app.colegiada_pendientes_de_todos() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ses record;
begin
  select * into ses from app.colegiada_sesion();
  perform app.colegiada_exigir(ses.unidad);
  if not ses.moderador then
    raise exception 'Solo el moderador ve las pendientes de todos los servicios' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
                     'servicio', jsonb_build_object('id', h.id, 'nombre', h.nombre, 'abreviatura', h.abreviatura,
                                                    'color', h.color),
                     'pendientes', (select jsonb_agg(app.colegiada_pendiente_json(c) order by c.creado_en)
                                      from public.colegiada_pendientes c
                                     where c.unidad_id = ses.unidad and c.servicio_hospital_id = h.id
                                       and c.estado = 'pendiente'))
                   order by h.nombre)
                     from public.servicios_hospital h
                    where h.unidad_id = ses.unidad
                      and exists (select from public.colegiada_pendientes c
                                   where c.unidad_id = ses.unidad and c.servicio_hospital_id = h.id
                                     and c.estado = 'pendiente')), '[]'::jsonb);
end $$;
revoke all on function app.colegiada_pendientes_de_todos() from public, anon, authenticated, service_role;
grant execute on function app.colegiada_pendientes_de_todos() to authenticated;

-- ── 7. La huella de Quirófano en vivo (misma firma que 0989) + las pendientes ───────────────
create or replace function app.quirofano_version(p_desde date, p_hasta date) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_servicio uuid := case when coalesce(app.ambito(), '') in ('jefe', 'personal') then app.servicio_id() end;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  return md5(concat_ws('|',
    v_unidad::text, p_desde::text, p_hasta::text,
    -- Material (0850): lo del servicio de la sesión (no tiene fecha propia; es una tabla chica).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.solicitudes_material x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- El hospital (0860): configuración de la unidad.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.quirofano_unidad x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.quirofano_turnos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.servicios_hospital x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.salas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_servicios_permitidos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_semana_tipo x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_excepciones x
      where x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta),
    -- Festivos (0870): todos los cambios de la unidad (ver 0871).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.festivos x where x.unidad_id = v_unidad),
    -- Programación (0900).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.programaciones_quirofano x
      where x.unidad_id = v_unidad and x.fecha between p_desde - 1 and p_hasta + 1),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cola_orden x where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cirugias_otros_servicios x where x.unidad_id = v_unidad),
    -- Consulta externa (0890, 0904): las solicitudes del servicio de la sesión (la cola externa).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.solicitudes_externa x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- Cierre y suspensión (0942): las cirugías del servicio con programación en el rango (cerrar no
    -- cambia la programación viva) y sus suspensiones (la pestaña «Suspendidas»).
    (select count(*) || '.' || coalesce(sum(hashtext(c.xmin::text)::bigint), 0)
       from public.cirugias c
      where c.servicio_id = v_servicio and c.unidad_id = v_unidad
        and exists (select from public.programaciones_quirofano p
                     where p.cirugia_id = c.id and p.servicio_id = v_servicio
                       and p.fecha between p_desde - 1 and p_hasta + 1)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cirugia_suspensiones x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- Publicar (0930, Q3A; 0942 lo había dejado fuera): lo publicado y las hojas quirúrgicas impresas
    -- del servicio en el rango.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.publicaciones_dia x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.impresos_quirofano x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.tipo = 'hoja_quirurgica'
        and x.fecha between p_desde and p_hasta),
    -- Urgencias (0950, Q3C; 0954): las de la última semana y las que siguen sin cerrar, con el
    -- estado de su cirugía (cerrar o suspender una urgencia cambia la cirugía, no la urgencia).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text || '/' || coalesce(
              (select c.xmin::text || c.estado::text from public.cirugias c
                where c.id = x.cirugia_id and c.servicio_id = v_servicio), ''))::bigint), 0)
       from public.cirugia_urgencias x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad
        and (x.guardia >= app.hoy_de_la_unidad(v_unidad) - 8
             or exists (select from public.cirugias c
                         where c.id = x.cirugia_id and c.servicio_id = v_servicio and c.estado = 'programada'))),
    -- Colegiada (0981, Q4A; 0984): juntas, pausas y ciclos de la unidad (tablas chicas).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_juntas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_pausas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_ciclos x where x.unidad_id = v_unidad),
    -- La junta (0985, Q4B): compromisos, asistentes, suspendidas a mano y solicitudes de cambio de la
    -- unidad (tablas chicas; se ven en el panel y en el tablero colegiado).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_compromisos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_asistencias x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_suspendidas_mano x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_solicitudes_cambio x where x.unidad_id = v_unidad),
    -- Las pendientes de la colegiada (1121, E4K): el cajón «Mis pendientes» del tablero.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_pendientes x where x.unidad_id = v_unidad)));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;
