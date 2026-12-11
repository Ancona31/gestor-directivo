-- 0982 · Quirófano, etapa 4 (Q4B): cargar y mover en el tablero colegiado
-- (docs/especificacion/quirofano-colegiada.md §2, §4, §5, §6.2 y §7; plan técnico §2.3 «Etapa 4»).
--
--  · app.fn_cargar_colegiada: el formulario corto de los servicios que no usan Piso (paciente, NSS y
--    agregado, edad, diagnóstico CIE-10, operación CIE-9, cirujano, duración, material y sangre). Lo
--    usan el médico de la colegiada (su servicio del hospital) y el moderador (el servicio que elija,
--    también el dueño de la plataforma: la lista de listos solo la ve ese servicio). En sala
--    colegiada u hueco disponible nace «propuesta» y se autoriza al cerrar; en la sala propia del
--    servicio queda programada directo.
--  · app.fn_mover_colegiada: mover a cualquier lugar (moderador) o lo suyo durante la carga.
--  · app.fn_intercambiar_colegiada / app.fn_recorrer_colegiada: al soltar sobre un horario ocupado,
--    «Intercambiar las dos» o «Recorrer las siguientes» (solo el moderador; al terminar nada queda
--    encimado: lo impone la base, todo o nada).
--  · app.fn_cancelar_colegiada: quitar una cirugía del tablero (la de otro servicio se cancela; la de
--    un servicio de Argus vuelve a su cola, como «Desprogramar»).
--
-- Reglas (cada una con su prueba en supabase/tests/980_colegiada_tablero.sql):
--  · NADA SE ENCIMA: la restricción de exclusión de 0900; antes se revisa con todo lo de la sala
--    (de cualquier servicio) y se dice «No alcanza el tiempo quirúrgico para esta cirugía»; si otra
--    conexión ganó el lugar, «Ese horario se acaba de ocupar». Nunca sale el DETAIL de Postgres.
--  · Fase (app.colegiada_lugar): en la carga preliminar cada servicio carga y mueve lo suyo; en
--    sesión y congelada solo el moderador; después del cierre solo el moderador, con motivo (queda
--    autorizada y marcada «cambio posterior» en programacion_cambios.tras_cierre_colegiada) y se
--    avisa al servicio de Argus afectado. Pasarse del turno y poca preparación solo avisan.
--  · Hospitalizados: no pasan por la junta (quedan programados); Piso los mueve de día como siempre.
--
-- Varias unidades: la unidad, el servicio y la persona salen de la sesión (app.colegiada_sesion())
-- en la primera línea; todo id se busca dentro de esa unidad (uno de la vecina = no existe).

-- ── 1. Piezas internas ─────────────────────────────────────────────────────────
-- ¿En qué clase de tramo está hoy una programación, respecto de su servicio? Interna.
create or replace function app.colegiada_tramo_de(p public.programaciones_quirofano) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  u record;
  v_dueno public.turno_quirurgico;
  t record;
begin
  select * into u from app.quirofano_ubicar(p.unidad_id, p.inicio);
  v_dueno := app.quirofano_turno_dueno(p.unidad_id, u.turno, u.minuto);
  select * into t from app.tramos_de_la_unidad(p.unidad_id, p.fecha, p.fecha, p.sala_id) x where x.turno = v_dueno;
  return case
    when t.asignacion = 'servicio' and t.servicio_hospital_id = p.servicio_hospital_id then 'propio'
    when t.asignacion = 'colegiada' then 'colegiada'
    when t.asignacion = 'servicio' and t.ofrecido then 'disponible'
    when t.asignacion = 'servicio' then 'ajeno'
    else 'sin_turno'
  end;
end $$;
revoke all on function app.colegiada_tramo_de(public.programaciones_quirofano) from public, anon, authenticated, service_role;

-- ¿Esa programación ya quedó en una colegiada cerrada (tocarla es un «cambio posterior»)? Interna.
create or replace function app.colegiada_tras_cierre(p public.programaciones_quirofano) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.colegiada_tramo_de(p) <> 'propio'
     and app.colegiada_regla_carga(p.unidad_id, p.fecha, true) ->> 'fase' = 'cerrada'
$$;
revoke all on function app.colegiada_tras_cierre(public.programaciones_quirofano) from public, anon, authenticated, service_role;

-- Toma una programación viva de la unidad para el tablero colegiado, con candado y versión. El
-- moderador, cualquiera; los demás, solo las de su servicio del hospital (y, el jefe, de su
-- servicio de Argus). Interna.
create or replace function app.colegiada_tomar(p_unidad uuid, p_programacion uuid, p_version integer,
                                               p_moderador boolean, p_servicio_hospital uuid, p_servicio_argus uuid)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
begin
  select * into p from public.programaciones_quirofano x
   where x.id = p_programacion and x.unidad_id = p_unidad
     for update;
  if p.id is null then
    raise exception 'Cirugía programada no encontrada' using errcode = 'P0002';
  end if;
  if not coalesce(p_moderador, false)
     and (p.servicio_hospital_id is distinct from p_servicio_hospital
          or (p.cirugia_id is not null and p.servicio_id is distinct from p_servicio_argus)) then
    raise exception 'Solo mueves las cirugías de tu servicio' using errcode = '42501';
  end if;
  if p_version is not null and p.version <> p_version then
    raise exception 'La cirugía cambió mientras la movías; vuelve a cargar'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  if p.liberada_en is not null then
    raise exception 'Esa cirugía ya no está programada' using errcode = 'P0001', hint = 'liberada';
  end if;
  if p.cirugia_id is not null and not exists (select from public.cirugias c
                                               where c.id = p.cirugia_id and c.estado = 'programada') then
    raise exception 'Esa cirugía ya no se mueve' using errcode = 'P0001', hint = 'estado';
  end if;
  return p;
end $$;
revoke all on function app.colegiada_tomar(uuid, uuid, integer, boolean, uuid, uuid) from public, anon, authenticated, service_role;

-- Quien no modera solo toca lo suyo de salas colegiadas durante la carga (su sala propia, siempre).
create or replace function app.colegiada_puede_tocar(p public.programaciones_quirofano, p_moderador boolean)
returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_regla jsonb;
begin
  if coalesce(p_moderador, false) or app.colegiada_tramo_de(p) = 'propio' or app.quirofano_es_piso(p) then
    return;
  end if;
  v_regla := app.colegiada_regla_carga(p.unidad_id, p.fecha, false);
  if not coalesce((v_regla ->> 'puede')::boolean, false) then
    raise exception '%', coalesce(v_regla ->> 'motivo', 'Ahora no se mueve en salas colegiadas')
      using errcode = 'P0001', hint = 'fase';
  end if;
end $$;
revoke all on function app.colegiada_puede_tocar(public.programaciones_quirofano, boolean) from public, anon, authenticated, service_role;

-- Aviso a un servicio de Argus de lo que el moderador cambió de lo suyo (bandeja del jefe). Interna.
create or replace function app.colegiada_avisar_cambio(p public.programaciones_quirofano, p_quien uuid,
                                                       p_titulo text, p_cuerpo text, p_lote uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p.cirugia_id is null or p.servicio_id = (select x.servicio_id from public.personal x where x.id = p_quien) then
    return;
  end if;
  insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo,
                                     recurso_tipo, recurso_id, clave_dedupe)
  values (p.unidad_id, p.servicio_id, null, 'colegiada_cambio', 'atencion', left(p_titulo, 200), left(p_cuerpo, 2000),
          'programacion_quirofano', p.id, 'colegiada_cambio:' || p.id || ':' || p_lote)
  on conflict (servicio_id, clave_dedupe) do nothing;
end $$;
revoke all on function app.colegiada_avisar_cambio(public.programaciones_quirofano, uuid, text, text, uuid)
  from public, anon, authenticated, service_role;

-- El formulario corto, revisado. Devuelve los campos limpios o un error en llano. Pura (lee catálogos).
create or replace function app.colegiada_cirugia_corta(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_nombre text := nullif(btrim(coalesce(p ->> 'paciente', '')), '');
  v_nss text := app.normalizar_nss(nullif(btrim(coalesce(p ->> 'nss', '')), ''));
  v_agregado text := upper(nullif(btrim(coalesce(p ->> 'agregado', '')), ''));
  v_edad integer;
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
  if v_nss is null or not app.nss_valido(v_nss) then
    raise exception 'Revisa el NSS (10 números)' using errcode = '22023', hint = 'nss';
  end if;
  if v_agregado is null or not app.agregado_valido(v_agregado) then
    raise exception 'Revisa el agregado (8 caracteres, como 1M1985OR)' using errcode = '22023', hint = 'agregado';
  end if;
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

-- Crea la cirugía corta y su programación en un lugar ya revisado (la usan cargar y aprobar una
-- solicitud de «agregar»). Interna: quien llama tomó la unidad de la sesión.
create or replace function app.colegiada_crear_corta(p_unidad uuid, p_anfitrion uuid, p_servicio_hospital uuid,
                                                     p_datos jsonb, p_sala uuid, p_inicio timestamptz, p_lugar jsonb,
                                                     p_quien uuid, p_motivo text, p_clave uuid)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  o public.cirugias_otros_servicios;
  p public.programaciones_quirofano;
  v_fin timestamptz := p_inicio + make_interval(mins => (p_datos ->> 'duracion_min')::integer);
begin
  perform app.quirofano_candados(array[p_sala || '/' || (p_lugar ->> 'fecha')]);
  if not app.quirofano_libre(p_sala, p_inicio, v_fin, null) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  insert into public.cirugias_otros_servicios (unidad_id, servicio_id, servicio_hospital_id, paciente_nombre, nss,
                                               agregado, edad, diagnostico_cie10, diagnostico_texto,
                                               procedimiento_cie9, procedimiento_texto, cirujano_nombre,
                                               requiere_material, material_texto, sangre_paquetes, sangre_tipo,
                                               capturada_por, clave_idempotencia)
  values (p_unidad, p_anfitrion, p_servicio_hospital, p_datos ->> 'paciente', p_datos ->> 'nss', p_datos ->> 'agregado',
          (p_datos ->> 'edad')::smallint, p_datos ->> 'diagnostico_cie10', left(p_datos ->> 'diagnostico', 500),
          p_datos ->> 'procedimiento_cie9', left(p_datos ->> 'procedimiento', 300), p_datos ->> 'cirujano',
          (p_datos ->> 'material')::boolean, p_datos ->> 'material_texto', (p_datos ->> 'sangre_paquetes')::smallint,
          p_datos ->> 'sangre_tipo', p_quien, p_clave)
  returning * into o;
  begin
    insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                 inicio, fin, cirugia_otro_id, estado, ciclo_id, programada_por,
                                                 clave_idempotencia)
    values (p_unidad, p_anfitrion, p_servicio_hospital, p_sala, (p_lugar ->> 'fecha')::date,
            (p_lugar ->> 'turno')::public.turno_quirurgico, p_inicio, v_fin, o.id,
            (p_lugar ->> 'estado')::public.estado_programacion, (p_lugar ->> 'ciclo_id')::uuid, p_quien, p_clave)
    returning * into p;
  exception when exclusion_violation then
    raise exception 'Ese horario se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  if o.requiere_material then
    insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_otro_id, nombre, estado,
                                             solicitada_por)
    values (p_unidad, p_anfitrion, 'colegiada', o.id, left(o.material_texto, 200), 'solicitado', p_quien);
  end if;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                           tras_cierre_colegiada, motivo, lote, por)
  values (p_unidad, p_anfitrion, p.id, 'programada', null, app.programacion_foto(p),
          coalesce((p_lugar ->> 'tras_cierre')::boolean, false), left(nullif(btrim(coalesce(p_motivo, '')), ''), 300),
          gen_random_uuid(), p_quien);
  return p;
end $$;
revoke all on function app.colegiada_crear_corta(uuid, uuid, uuid, jsonb, uuid, timestamptz, jsonb, uuid, text, uuid)
  from public, anon, authenticated, service_role;

-- ── 2. Cargar con el formulario corto ──────────────────────────────────────────
-- p_cirugia: {servicio_hospital_id (solo el moderador; los demás, el suyo), paciente, nss, agregado,
-- edad, diagnostico_cie10, diagnostico, procedimiento_cie9, procedimiento, cirujano, duracion_min,
-- material, material_texto, sangre {paquetes, tipo}}.
--   → {programacion_id, cirugia_otro_id, repetido, estado, fecha, turno, version, lote, avisos[]}
create or replace function app.fn_cargar_colegiada(p_cirugia jsonb, p_sala uuid, p_inicio timestamptz,
                                                   p_motivo text default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ses record;
  v_sh uuid;
  d jsonb;
  v_lugar jsonb;
  p public.programaciones_quirofano;
  v_fin timestamptz;
begin
  select * into ses from app.colegiada_sesion();
  perform app.colegiada_exigir(ses.unidad);
  if p_clave is not null then
    select x.* into p from public.programaciones_quirofano x
      join public.cirugias_otros_servicios o on o.id = x.cirugia_otro_id and o.unidad_id = x.unidad_id
     where x.unidad_id = ses.unidad and o.clave_idempotencia = p_clave and o.servicio_id = ses.anfitrion;
    if p.id is not null then
      return jsonb_build_object('programacion_id', p.id, 'cirugia_otro_id', p.cirugia_otro_id, 'repetido', true,
                                'estado', p.estado, 'fecha', p.fecha, 'turno', p.turno, 'version', p.version,
                                'lote', null, 'avisos', '[]'::jsonb);
    end if;
  end if;
  if ses.moderador then
    begin
      v_sh := coalesce((p_cirugia ->> 'servicio_hospital_id')::uuid, ses.servicio_hospital);
    exception when others then
      raise exception 'Elige el servicio que opera' using errcode = '22023', hint = 'servicio';
    end;
  elsif ses.grupo = 'colegiada_medico' and ses.servicio_hospital is not null then
    v_sh := ses.servicio_hospital;
  else
    raise exception 'Solo el moderador y los médicos de la colegiada cargan con el formulario corto'
      using errcode = '42501';
  end if;
  if v_sh is null or not exists (select from public.servicios_hospital h
                                  where h.id = v_sh and h.unidad_id = ses.unidad and h.opera and h.quitado_en is null) then
    raise exception 'Elige el servicio que opera' using errcode = '22023', hint = 'servicio';
  end if;
  d := app.colegiada_cirugia_corta(p_cirugia);
  v_lugar := app.colegiada_lugar(ses.unidad, p_sala, p_inicio, v_sh, false, ses.moderador, p_motivo);
  p := app.colegiada_crear_corta(ses.unidad, ses.anfitrion, v_sh, d, p_sala, p_inicio, v_lugar, ses.personal_id,
                                 p_motivo, p_clave);
  v_fin := p.fin;
  return jsonb_build_object('programacion_id', p.id, 'cirugia_otro_id', p.cirugia_otro_id, 'repetido', false,
                            'estado', p.estado, 'fecha', p.fecha, 'turno', p.turno, 'version', p.version,
                            'lote', (select c.lote from public.programacion_cambios c
                                      where c.programacion_id = p.id and c.servicio_id = p.servicio_id
                                      order by c.orden desc limit 1),
                            'avisos', app.quirofano_avisos(ses.unidad, p_sala, v_lugar, p_inicio, v_fin, array[p.id])
                                      || (v_lugar -> 'avisos'));
end $$;
revoke all on function app.fn_cargar_colegiada(jsonb, uuid, timestamptz, text, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_cargar_colegiada(jsonb, uuid, timestamptz, text, uuid) to authenticated;

-- ── 3. Mover ───────────────────────────────────────────────────────────────────
-- Misma duración; lo pasado no; hoy solo sala u hora; cambia de día → material confirmado vuelve a
-- «Solicitado» y Piso mueve su fecha.   → {programacion_id, lote, version, fecha, turno, estado,
-- tras_cierre, avisos[]}
create or replace function app.fn_mover_colegiada(p_programacion uuid, p_sala uuid, p_inicio timestamptz,
                                                  p_version integer default null, p_motivo text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ses record;
  antes public.programaciones_quirofano;
  p public.programaciones_quirofano;
  v_lugar jsonb;
  v_fin timestamptz;
  v_tras boolean;
  v_lote uuid := gen_random_uuid();
  v_motivo text := left(nullif(btrim(coalesce(p_motivo, '')), ''), 300);
  v_avisos jsonb;
begin
  select * into ses from app.colegiada_sesion();
  perform app.colegiada_exigir(ses.unidad);
  if not ses.moderador and ses.servicio_hospital is null then
    raise exception 'Solo el moderador y los servicios que operan mueven cirugías' using errcode = '42501';
  end if;
  antes := app.colegiada_tomar(ses.unidad, p_programacion, p_version, ses.moderador, ses.servicio_hospital,
                               ses.servicio_argus);
  perform app.colegiada_puede_tocar(antes, ses.moderador);
  v_lugar := app.colegiada_lugar(ses.unidad, p_sala, p_inicio, antes.servicio_hospital_id, app.quirofano_es_piso(antes),
                                 ses.moderador, p_motivo);
  perform app.quirofano_puede_mover(ses.unidad, antes.fecha, (v_lugar ->> 'fecha')::date);
  v_tras := coalesce((v_lugar ->> 'tras_cierre')::boolean, false) or app.colegiada_tras_cierre(antes);
  if v_tras and v_motivo is null then
    raise exception 'Después del cierre, el cambio lleva motivo' using errcode = '22023', hint = 'motivo';
  end if;
  v_fin := p_inicio + (antes.fin - antes.inicio);
  if antes.sala_id = p_sala and antes.inicio = p_inicio then
    return jsonb_build_object('programacion_id', antes.id, 'lote', null, 'version', antes.version, 'fecha', antes.fecha,
                              'turno', antes.turno, 'estado', antes.estado, 'tras_cierre', false, 'avisos', '[]'::jsonb);
  end if;
  perform app.quirofano_candados(array[antes.sala_id || '/' || antes.fecha, p_sala || '/' || (v_lugar ->> 'fecha')]);
  if not app.quirofano_libre(p_sala, p_inicio, v_fin, array[antes.id]) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  begin
    update public.programaciones_quirofano
       set sala_id = p_sala, fecha = (v_lugar ->> 'fecha')::date, turno = (v_lugar ->> 'turno')::public.turno_quirurgico,
           inicio = p_inicio, fin = v_fin, estado = (v_lugar ->> 'estado')::public.estado_programacion,
           ciclo_id = (v_lugar ->> 'ciclo_id')::uuid
     where id = antes.id and unidad_id = ses.unidad
    returning * into p;
  exception when exclusion_violation then
    raise exception 'Ese horario se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  v_avisos := app.quirofano_cambio_de_dia(p, antes.fecha);
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                           tras_cierre_colegiada, motivo, lote, por)
  values (ses.unidad, p.servicio_id, p.id, 'movida', app.programacion_foto(antes), app.programacion_foto(p), v_tras,
          v_motivo, v_lote, ses.personal_id);
  if ses.moderador then
    perform app.colegiada_avisar_cambio(p, ses.personal_id, 'El moderador movió una cirugía en la colegiada',
      'Ahora es el ' || app.fecha_dia_mes(p.fecha) || ' a las '
      || to_char(p.inicio at time zone app.zona_horaria_unidad(p.unidad_id), 'HH24:MI')
      || coalesce('. Motivo: ' || v_motivo, '') || '.', v_lote);
  end if;
  return jsonb_build_object('programacion_id', p.id, 'lote', v_lote, 'version', p.version, 'fecha', p.fecha,
                            'turno', p.turno, 'estado', p.estado, 'tras_cierre', v_tras,
                            'avisos', app.quirofano_avisos(ses.unidad, p_sala, v_lugar, p_inicio, v_fin, array[p.id])
                                      || (v_lugar -> 'avisos') || v_avisos);
end $$;
revoke all on function app.fn_mover_colegiada(uuid, uuid, timestamptz, integer, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_mover_colegiada(uuid, uuid, timestamptz, integer, text) to authenticated;

-- ── 4. Intercambiar (solo el moderador) ────────────────────────────────────────
create or replace function app.fn_intercambiar_colegiada(p_a uuid, p_b uuid, p_version_a integer default null,
                                                         p_version_b integer default null, p_motivo text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ses record;
  a0 public.programaciones_quirofano;
  b0 public.programaciones_quirofano;
  a1 public.programaciones_quirofano;
  b1 public.programaciones_quirofano;
  la jsonb;
  lb jsonb;
  v_tras boolean;
  v_lote uuid := gen_random_uuid();
  v_motivo text := left(nullif(btrim(coalesce(p_motivo, '')), ''), 300);
  v_avisos jsonb := '[]'::jsonb;
begin
  select * into ses from app.colegiada_sesion();
  perform app.colegiada_exigir(ses.unidad);
  if not ses.moderador then
    raise exception 'Solo el moderador intercambia cirugías en la colegiada' using errcode = '42501';
  end if;
  if p_a is null or p_b is null or p_a = p_b then
    raise exception 'Elige dos cirugías distintas' using errcode = '22023';
  end if;
  -- En orden de id: dos intercambios cruzados no se interbloquean.
  if p_a < p_b then
    a0 := app.colegiada_tomar(ses.unidad, p_a, p_version_a, true, null, null);
    b0 := app.colegiada_tomar(ses.unidad, p_b, p_version_b, true, null, null);
  else
    b0 := app.colegiada_tomar(ses.unidad, p_b, p_version_b, true, null, null);
    a0 := app.colegiada_tomar(ses.unidad, p_a, p_version_a, true, null, null);
  end if;
  la := app.colegiada_lugar(ses.unidad, b0.sala_id, b0.inicio, a0.servicio_hospital_id, app.quirofano_es_piso(a0), true, p_motivo);
  lb := app.colegiada_lugar(ses.unidad, a0.sala_id, a0.inicio, b0.servicio_hospital_id, app.quirofano_es_piso(b0), true, p_motivo);
  perform app.quirofano_puede_mover(ses.unidad, a0.fecha, (la ->> 'fecha')::date);
  perform app.quirofano_puede_mover(ses.unidad, b0.fecha, (lb ->> 'fecha')::date);
  v_tras := coalesce((la ->> 'tras_cierre')::boolean, false) or coalesce((lb ->> 'tras_cierre')::boolean, false)
            or app.colegiada_tras_cierre(a0) or app.colegiada_tras_cierre(b0);
  if v_tras and v_motivo is null then
    raise exception 'Después del cierre, el cambio lleva motivo' using errcode = '22023', hint = 'motivo';
  end if;
  perform app.quirofano_candados(array[a0.sala_id || '/' || a0.fecha, b0.sala_id || '/' || b0.fecha]);
  begin
    set constraints public.programaciones_sin_traslape deferred;
    update public.programaciones_quirofano
       set sala_id = b0.sala_id, fecha = (la ->> 'fecha')::date, turno = (la ->> 'turno')::public.turno_quirurgico,
           inicio = b0.inicio, fin = b0.inicio + (a0.fin - a0.inicio),
           estado = (la ->> 'estado')::public.estado_programacion, ciclo_id = (la ->> 'ciclo_id')::uuid
     where id = a0.id and unidad_id = ses.unidad returning * into a1;
    update public.programaciones_quirofano
       set sala_id = a0.sala_id, fecha = (lb ->> 'fecha')::date, turno = (lb ->> 'turno')::public.turno_quirurgico,
           inicio = a0.inicio, fin = a0.inicio + (b0.fin - b0.inicio),
           estado = (lb ->> 'estado')::public.estado_programacion, ciclo_id = (lb ->> 'ciclo_id')::uuid
     where id = b0.id and unidad_id = ses.unidad returning * into b1;
    set constraints public.programaciones_sin_traslape immediate;
  exception when exclusion_violation then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end;
  v_avisos := app.quirofano_cambio_de_dia(a1, a0.fecha) || app.quirofano_cambio_de_dia(b1, b0.fecha)
              || (la -> 'avisos') || (lb -> 'avisos');
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                           tras_cierre_colegiada, motivo, lote, por)
  values (ses.unidad, a1.servicio_id, a1.id, 'intercambiada', app.programacion_foto(a0), app.programacion_foto(a1),
          v_tras, v_motivo, v_lote, ses.personal_id),
         (ses.unidad, b1.servicio_id, b1.id, 'intercambiada', app.programacion_foto(b0), app.programacion_foto(b1),
          v_tras, v_motivo, v_lote, ses.personal_id);
  perform app.colegiada_avisar_cambio(a1, ses.personal_id, 'El moderador intercambió una cirugía en la colegiada',
    'Ahora es el ' || app.fecha_dia_mes(a1.fecha) || ' a las '
    || to_char(a1.inicio at time zone app.zona_horaria_unidad(a1.unidad_id), 'HH24:MI') || '.', v_lote);
  perform app.colegiada_avisar_cambio(b1, ses.personal_id, 'El moderador intercambió una cirugía en la colegiada',
    'Ahora es el ' || app.fecha_dia_mes(b1.fecha) || ' a las '
    || to_char(b1.inicio at time zone app.zona_horaria_unidad(b1.unidad_id), 'HH24:MI') || '.', v_lote);
  return jsonb_build_object('lote', v_lote, 'avisos', v_avisos, 'tras_cierre', v_tras,
                            'programaciones', jsonb_build_array(
                              jsonb_build_object('programacion_id', a1.id, 'version', a1.version, 'fecha', a1.fecha),
                              jsonb_build_object('programacion_id', b1.id, 'version', b1.version, 'fecha', b1.fecha)));
end $$;
revoke all on function app.fn_intercambiar_colegiada(uuid, uuid, integer, integer, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_intercambiar_colegiada(uuid, uuid, integer, integer, text) to authenticated;

-- ── 5. Recorrer (solo el moderador) ────────────────────────────────────────────
-- Pone la cirugía en (sala, inicio) y recorre hacia adelante, con su duración y orden, las de esa
-- sala y ese día (de cualquier servicio) que se encimarían. Todo o nada.
create or replace function app.fn_recorrer_colegiada(p_programacion uuid, p_sala uuid, p_inicio timestamptz,
                                                     p_version integer default null, p_motivo text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ses record;
  antes public.programaciones_quirofano;
  p public.programaciones_quirofano;
  x public.programaciones_quirofano;
  v_lugar jsonb;
  lx jsonb;
  v_fin timestamptz;
  v_cursor timestamptz;
  v_tras boolean;
  v_lote uuid := gen_random_uuid();
  v_motivo text := left(nullif(btrim(coalesce(p_motivo, '')), ''), 300);
  v_avisos jsonb := '[]'::jsonb;
  v_movidas jsonb := '[]'::jsonb;
  v_antes jsonb := '{}'::jsonb;
begin
  select * into ses from app.colegiada_sesion();
  perform app.colegiada_exigir(ses.unidad);
  if not ses.moderador then
    raise exception 'Solo el moderador recorre cirugías en la colegiada' using errcode = '42501';
  end if;
  antes := app.colegiada_tomar(ses.unidad, p_programacion, p_version, true, null, null);
  v_lugar := app.colegiada_lugar(ses.unidad, p_sala, p_inicio, antes.servicio_hospital_id, app.quirofano_es_piso(antes),
                                 true, p_motivo);
  perform app.quirofano_puede_mover(ses.unidad, antes.fecha, (v_lugar ->> 'fecha')::date);
  v_tras := coalesce((v_lugar ->> 'tras_cierre')::boolean, false) or app.colegiada_tras_cierre(antes);
  v_fin := p_inicio + (antes.fin - antes.inicio);
  perform app.quirofano_candados(array[antes.sala_id || '/' || antes.fecha, p_sala || '/' || (v_lugar ->> 'fecha')]);
  -- Una que empieza antes y se encimaría no se recorre hacia atrás.
  if exists (select from public.programaciones_quirofano y
              where y.sala_id = p_sala and y.liberada_en is null and y.id <> antes.id
                and y.inicio < p_inicio and y.fin > p_inicio) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  begin
    set constraints public.programaciones_sin_traslape deferred;
    update public.programaciones_quirofano
       set sala_id = p_sala, fecha = (v_lugar ->> 'fecha')::date, turno = (v_lugar ->> 'turno')::public.turno_quirurgico,
           inicio = p_inicio, fin = v_fin, estado = (v_lugar ->> 'estado')::public.estado_programacion,
           ciclo_id = (v_lugar ->> 'ciclo_id')::uuid
     where id = antes.id and unidad_id = ses.unidad returning * into p;
    v_movidas := v_movidas || jsonb_build_object('id', p.id, 'fecha_antes', antes.fecha);
    v_antes := v_antes || jsonb_build_object(p.id::text, app.programacion_foto(antes));
    v_cursor := v_fin;
    for x in select * from public.programaciones_quirofano y
              where y.sala_id = p_sala and y.unidad_id = ses.unidad and y.liberada_en is null and y.id <> antes.id
                and y.fecha = p.fecha and y.inicio >= p_inicio
              order by y.inicio, y.id
              for update loop
      exit when x.inicio >= v_cursor;
      if x.cirugia_id is not null and not exists (select from public.cirugias c
                                                   where c.id = x.cirugia_id and c.estado = 'programada') then
        raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
      end if;
      v_tras := v_tras or app.colegiada_tras_cierre(x);
      v_antes := v_antes || jsonb_build_object(x.id::text, app.programacion_foto(x));
      lx := app.colegiada_lugar(ses.unidad, p_sala, v_cursor, x.servicio_hospital_id, app.quirofano_es_piso(x), true,
                                coalesce(p_motivo, 'Recorrida'));
      perform app.quirofano_puede_mover(ses.unidad, x.fecha, (lx ->> 'fecha')::date);
      perform app.quirofano_candados(array[p_sala || '/' || (lx ->> 'fecha')]);
      update public.programaciones_quirofano
         set fecha = (lx ->> 'fecha')::date, turno = (lx ->> 'turno')::public.turno_quirurgico,
             inicio = v_cursor, fin = v_cursor + (x.fin - x.inicio),
             estado = (lx ->> 'estado')::public.estado_programacion, ciclo_id = (lx ->> 'ciclo_id')::uuid
       where id = x.id;
      v_movidas := v_movidas || jsonb_build_object('id', x.id, 'fecha_antes', x.fecha);
      v_cursor := v_cursor + (x.fin - x.inicio);
    end loop;
    set constraints public.programaciones_sin_traslape immediate;
  exception when exclusion_violation then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end;
  if v_tras and v_motivo is null then
    raise exception 'Después del cierre, el cambio lleva motivo' using errcode = '22023', hint = 'motivo';
  end if;
  for x in select y.* from public.programaciones_quirofano y
            join jsonb_array_elements(v_movidas) mv on (mv ->> 'id')::uuid = y.id loop
    v_avisos := v_avisos || app.quirofano_cambio_de_dia(x, (select (mv ->> 'fecha_antes')::date
                                                           from jsonb_array_elements(v_movidas) mv
                                                          where (mv ->> 'id')::uuid = x.id));
    insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                             tras_cierre_colegiada, motivo, lote, por)
    values (ses.unidad, x.servicio_id, x.id, case when x.id = p.id then 'movida' else 'recorrida' end,
            v_antes -> x.id::text, app.programacion_foto(x), v_tras, v_motivo, v_lote, ses.personal_id);
    perform app.colegiada_avisar_cambio(x, ses.personal_id, 'El moderador recorrió una cirugía en la colegiada',
      'Ahora es el ' || app.fecha_dia_mes(x.fecha) || ' a las '
      || to_char(x.inicio at time zone app.zona_horaria_unidad(x.unidad_id), 'HH24:MI') || '.', v_lote);
  end loop;
  return jsonb_build_object('lote', v_lote, 'avisos', v_avisos || (v_lugar -> 'avisos'), 'tras_cierre', v_tras,
                            'recorridas', jsonb_array_length(v_movidas) - 1, 'programacion_id', p.id,
                            'version', (select y.version from public.programaciones_quirofano y where y.id = p.id));
end $$;
revoke all on function app.fn_recorrer_colegiada(uuid, uuid, timestamptz, integer, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_recorrer_colegiada(uuid, uuid, timestamptz, integer, text) to authenticated;

-- ── 6. Quitar del tablero ──────────────────────────────────────────────────────
-- La de otro servicio se cancela; la de un servicio de Argus vuelve a su cola (como «Desprogramar»;
-- el hospitalizado sale de «Programado»). Solo de mañana en adelante.   → {programacion_id, lote}
create or replace function app.fn_cancelar_colegiada(p_programacion uuid, p_motivo text default null,
                                                     p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ses record;
  antes public.programaciones_quirofano;
  p public.programaciones_quirofano;
  c public.cirugias;
  v_tras boolean;
  v_motivo text := left(nullif(btrim(coalesce(p_motivo, '')), ''), 300);
  v_lote uuid := gen_random_uuid();
begin
  select * into ses from app.colegiada_sesion();
  perform app.colegiada_exigir(ses.unidad);
  if not ses.moderador and ses.servicio_hospital is null then
    raise exception 'Solo el moderador y los servicios que operan quitan cirugías' using errcode = '42501';
  end if;
  antes := app.colegiada_tomar(ses.unidad, p_programacion, p_version, ses.moderador, ses.servicio_hospital,
                               ses.servicio_argus);
  perform app.colegiada_puede_tocar(antes, ses.moderador);
  if antes.fecha <= app.hoy_de_la_unidad(ses.unidad) then
    raise exception 'Solo se quita de mañana en adelante; la de hoy se suspende' using errcode = 'P0001', hint = 'hoy';
  end if;
  v_tras := app.colegiada_tras_cierre(antes);
  if v_tras and v_motivo is null then
    raise exception 'Después del cierre, el cambio lleva motivo' using errcode = '22023', hint = 'motivo';
  end if;
  if antes.cirugia_otro_id is not null then
    update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'cancelada'
     where id = antes.id and unidad_id = ses.unidad returning * into p;
    update public.cirugias_otros_servicios
       set cancelada_en = now(), cancelada_motivo = coalesce(v_motivo, 'Se quitó en la colegiada')
     where id = antes.cirugia_otro_id and unidad_id = ses.unidad;
    update public.solicitudes_material set anulada_en = now()
     where unidad_id = ses.unidad and cirugia_otro_id = antes.cirugia_otro_id and anulada_en is null;
  else
    update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'desprogramada'
     where id = antes.id and unidad_id = ses.unidad returning * into p;
    update public.cirugias set estado = 'en_cola', programacion_actual_id = null
     where id = antes.cirugia_id returning * into c;
    update public.solicitudes_material
       set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null, opcion_confirmada = null
     where servicio_id = c.servicio_id and cirugia_id = c.id and anulada_en is null and estado = 'confirmado';
    if c.estancia_id is not null then
      perform app.soltar_programado(c.estancia_id);
    end if;
  end if;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                           tras_cierre_colegiada, motivo, lote, por)
  values (ses.unidad, p.servicio_id, p.id, case when p.cirugia_otro_id is not null then 'cancelada' else 'desprogramada' end,
          app.programacion_foto(antes), null, v_tras, v_motivo, v_lote, ses.personal_id);
  if ses.moderador then
    perform app.colegiada_avisar_cambio(p, ses.personal_id, 'El moderador quitó una cirugía de la colegiada',
      'Vuelve a la cola de su servicio' || coalesce('. Motivo: ' || v_motivo, '') || '.', v_lote);
  end if;
  return jsonb_build_object('programacion_id', p.id, 'lote', v_lote);
end $$;
revoke all on function app.fn_cancelar_colegiada(uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_cancelar_colegiada(uuid, text, integer) to authenticated;
