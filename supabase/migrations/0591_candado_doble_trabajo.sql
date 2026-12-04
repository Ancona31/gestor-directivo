-- 0591 · Candado contra el doble trabajo: un pendiente se cierra (o avanza de tiempo) UNA vez; quien
-- llega después recibe un rechazo que dice quién y cuándo (Ángel, 4 dic: «inclusive pueden
-- seleccionar “yo voy por ese pendiente” cuando el jefe ya lo cerró»;
-- docs/especificacion/origen/tiempo-real-pase.md). No depende del tiempo real: vale en todos los
-- caminos (ficha, pase, censo, modo pendientes, ciclo de dos tiempos, valoraciones, prioritarios).
--
-- Regla, en todas las operaciones de abajo: se toma el candado de la estancia y luego el del
-- pendiente (el orden de siempre); si ya no está abierto (o su primer tiempo ya se cumplió):
--   · lo hizo la MISMA persona (doble toque, otro aparato suyo): se devuelve lo que ya estaba, como
--     antes (idempotencia), sin filas nuevas ni auditoría doble;
--   · lo hizo otra persona o el sistema: P0001 con hint `ya_cerrado` (o `ya_avanzado` si el pendiente
--     sigue abierto pero ya pasó al segundo tiempo), mensaje «Ya lo cerró Dra. … · hace 2 min» y en
--     `detail` un JSON {ya, por{id,nombre,tipo,grado}, en} para que la interfaz lo diga corto y amable.
--
-- Antes de esto: `fn_decidir_pendiente` (Hecho, No aplica, el cierre del segundo tiempo y «Otro»)
-- devolvía en silencio lo ya cerrado por otro (los dos creían haberlo hecho). `fn_pendiente_solicitar` y
-- `fn_marcar_solicitud_impresa` devolvían la solicitud ajena como propia. `fn_capturar_valoracion`
-- no sabía de qué pendiente venía: dos personas capturaban dos valoraciones. Las demás decían «ya se
-- cerró» sin quién.
--
-- Funciones: app.persona_breve, app.hace_cuanto, app.rechazar_ya_hecho (internas) y se reemplazan
-- fn_decidir_pendiente, fn_pendiente_solicitar, fn_marcar_solicitud_impresa, fn_asignar_pendiente,
-- fn_anular_pendiente, prioridad_tomar_fila, prioridad_marcar y fn_capturar_valoracion (esta con un
-- parámetro nuevo, p_pendiente, opcional). Todas siguen tomando el servicio de la sesión en su primera
-- línea; ninguna recibe servicio ni unidad del cliente.

-- ── Piezas internas ────────────────────────────────────────────────────────────
create or replace function app.persona_breve(p_persona uuid, p_servicio uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'tipo', p.tipo, 'grado', r.grado)
    from public.personal p
    left join public.residentes r on r.personal_id = p.id and r.servicio_id = p_servicio
   where p.id = p_persona and p.servicio_id = p_servicio
$$;
revoke all on function app.persona_breve(uuid, uuid) from public, anon, authenticated, service_role;

-- «hace un momento», «hace 2 min», «hace 3 h», «hace 2 días». Sin zona horaria: solo intervalos.
create or replace function app.hace_cuanto(p_en timestamptz) returns text
language sql stable set search_path = pg_catalog, pg_temp as $$
  select case
    when p_en is null then null
    when now() - p_en < interval '1 minute' then 'hace un momento'
    when now() - p_en < interval '1 hour' then 'hace ' || floor(extract(epoch from now() - p_en) / 60)::int || ' min'
    when now() - p_en < interval '1 day' then 'hace ' || floor(extract(epoch from now() - p_en) / 3600)::int || ' h'
    else 'hace ' || floor(extract(epoch from now() - p_en) / 86400)::int
         || case when now() - p_en < interval '2 days' then ' día' else ' días' end
  end
$$;
revoke all on function app.hace_cuanto(timestamptz) from public, anon, authenticated, service_role;

-- p_ya: cerrado | no_aplica | anulado | impresa | sin_imprimir.
create or replace function app.rechazar_ya_hecho(
  p_ya text, p_por uuid, p_en timestamptz, p_servicio uuid
) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_por jsonb := case when p_por is not null then app.persona_breve(p_por, p_servicio) end;
  v_quien text := case
    when v_por is null then null
    when v_por ->> 'grado' is not null then (v_por ->> 'grado') || ' ' || (v_por ->> 'nombre')
    else v_por ->> 'nombre' end;
  v_texto text;
begin
  v_texto := case p_ya
    when 'impresa' then coalesce('Ya la imprimió ' || v_quien, 'Ya se imprimió la solicitud')
    when 'sin_imprimir' then coalesce('Ya la entregó ' || v_quien, 'Ya se entregó la solicitud')
    when 'anulado' then coalesce('Ya lo anuló ' || v_quien, 'Ya se anuló')
    when 'no_aplica' then coalesce('Ya lo cerró ' || v_quien || ': no aplica', 'Ya se cerró: no aplica')
    else coalesce('Ya lo cerró ' || v_quien, 'Ya se cerró') end;
  raise exception '%', concat_ws(' · ', v_texto, app.hace_cuanto(p_en))
    using errcode = 'P0001',
          hint = case when p_ya in ('impresa', 'sin_imprimir') then 'ya_avanzado' else 'ya_cerrado' end,
          detail = jsonb_build_object('ya', p_ya, 'por', v_por, 'en', p_en)::text;
end $$;
revoke all on function app.rechazar_ya_hecho(text, uuid, timestamptz, uuid)
  from public, anon, authenticated, service_role;

-- El pendiente ya no está abierto: idempotente para quien lo cerró; rechazo para los demás.
-- Devuelve true si lo cerró la misma persona (quien llama devuelve lo que había).
create or replace function app.pendiente_ya_cerrado_por_mi(p public.pendientes) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p.estado = 'abierto' then
    return false;
  end if;
  if p.cerrado_por is not null and p.cerrado_por = app.personal_actual() then
    return true;
  end if;
  perform app.rechazar_ya_hecho(
    case when p.cierre_decision = 'anulado' then 'anulado'
         when p.estado = 'cancelado' then 'no_aplica'
         else 'cerrado' end,
    p.cerrado_por, p.cerrado_en, p.servicio_id);
  return false;
end $$;
revoke all on function app.pendiente_ya_cerrado_por_mi(public.pendientes)
  from public, anon, authenticated, service_role;

-- El primer tiempo ya se cumplió (solicitud vigente): true si fue la misma persona.
create or replace function app.solicitud_ya_registrada_por_mi(p public.pendientes) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare s public.pendiente_solicitudes;
begin
  select * into s from public.pendiente_solicitudes x
   where x.servicio_id = p.servicio_id and x.pendiente_id = p.id and x.deshecha_en is null
     and x.contestada_en is null;
  if s.id is null then
    return false;
  end if;
  if s.registrada_por is not null and s.registrada_por = app.personal_actual() then
    return true;
  end if;
  perform app.rechazar_ya_hecho(s.modo, s.registrada_por, s.creado_en, p.servicio_id);
  return false;
end $$;
revoke all on function app.solicitud_ya_registrada_por_mi(public.pendientes)
  from public, anon, authenticated, service_role;

-- ── fn_decidir_pendiente (Hecho, No aplica, cierre del segundo tiempo, «Otro») ──
create or replace function app.fn_decidir_pendiente(
  p_pendiente uuid, p_decision public.decision_pendiente, p_nota text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  s public.pendiente_solicitudes;
  v_nota text := left(nullif(regexp_replace(trim(coalesce(p_nota, '')), '\s+', ' ', 'g'), ''), 300);
begin
  if p_decision is null then
    raise exception 'Falta la decisión' using errcode = '22023';
  end if;
  if p_decision = 'anulado' then
    raise exception 'Para quitar un pendiente agregado por error, anúlalo' using errcode = '22023';
  end if;
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  -- Quien ingresa al paciente anota lo que ya trae (protocolo, preguntas) en la primera hora: es el
  -- ingreso, no completar un pendiente. Fuera de eso, el médico de base no completa.
  if not (e.ingresado_por = app.personal_actual() and e.creado_en > now() - interval '1 hour') then
    perform app.exigir_quien_completa();
  end if;
  select * into p from public.pendientes where id = p_pendiente for update;
  -- Ya cerrado: por mí, lo que había (doble toque); por otro, el rechazo con quién y cuándo (0591).
  if app.pendiente_ya_cerrado_por_mi(p) then
    return jsonb_build_object('pendiente', to_jsonb(p), 'siguiente', null, 'avanzo', false, 'repetido', true);
  end if;
  if p.estado = 'abierto' and p_decision = 'no_aplica' then
    if v_nota is null then
      raise exception 'Elige por qué ya no aplica' using errcode = '22023';
    end if;
    if v_nota ~ '[[:cntrl:]]' or length(v_nota) > 120 then
      raise exception 'Motivo inválido (hasta 120 caracteres)' using errcode = '22023';
    end if;
    if not app.es_jefe()
       and p.creado_por is distinct from app.personal_actual()
       and now() >= p.nacio_en + interval '10 minutes' then
      raise exception 'Pasados 10 minutos, solo el jefe marca "No aplica" en un pendiente que no agregaste'
        using errcode = '42501';
    end if;
  end if;
  -- Laboratorios en su primer tiempo: el «Hecho» es «ya se pidió» (sin hoja de Argus). Con la
  -- solicitud ya registrada, «Hecho» es el cierre del segundo tiempo («Ya están»), de quien sea.
  if p_decision = 'hecho' and p.tipo = any (app.tipos_de_laboratorio_con_resultado())
     and not exists (select from public.pendiente_solicitudes x
                      where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.deshecha_en is null and x.contestada_en is null) then
    s := app.registrar_solicitud(p, 'sin_imprimir', null, null, null);
    return jsonb_build_object('pendiente', to_jsonb(p), 'siguiente', to_jsonb(p), 'solicitud', to_jsonb(s),
                              'avanzo', true);
  end if;
  -- «Pendiente simple» (otro): la nota de cierre es opcional (0565).
  update public.pendientes
     set estado = case p_decision when 'no_aplica' then 'cancelado' else 'resuelto' end::public.estado_pendiente,
         cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = p_decision,
         cierre_nota = coalesce(v_nota, case p_decision when 'consulta_externa' then 'Se resuelve en consulta externa' end)
   where id = p.id returning * into p;
  if p_decision = 'no_aplica' and p.tipo = 'envio_tercer_nivel' and e.envio_tercer_nivel then
    update public.estancias
       set envio_tercer_nivel = false, envio_tercer_nivel_en = null, envio_tercer_nivel_folio = null
     where id = e.id;
  end if;
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('pendiente', to_jsonb(p), 'siguiente', null, 'avanzo', false);
end $$;

-- ── «Ya la entregué sin imprimir» (primer tiempo sin hoja) ─────────────────────
create or replace function app.fn_pendiente_solicitar(p_pendiente uuid, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  p public.pendientes;
  s public.pendiente_solicitudes;
begin
  perform app.exigir_quien_completa();
  if p_clave is not null then
    select * into s from public.pendiente_solicitudes x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if s.id is not null then
      return jsonb_build_object('pendiente_id', s.pendiente_id, 'solicitud', to_jsonb(s), 'repetida', true);
    end if;
  end if;
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.estado <> 'abierto' then
    perform app.pendiente_ya_cerrado_por_mi(p);
    raise exception 'Ese pendiente ya se cerró' using errcode = 'P0001';
  end if;
  if not app.pendiente_de_solicitud(p.tipo) then
    raise exception 'Ese pendiente no es una solicitud' using errcode = '22023';
  end if;
  if app.solicitud_ya_registrada_por_mi(p) then
    s := app.registrar_solicitud(p, 'sin_imprimir', null, null, null);
    return jsonb_build_object('pendiente_id', p.id, 'solicitud', to_jsonb(s), 'repetida', true);
  end if;
  s := app.registrar_solicitud(p, 'sin_imprimir', null, null, p_clave);
  return jsonb_build_object('pendiente_id', p.id, 'solicitud', to_jsonb(s), 'repetida', false);
end $$;

-- ── La hoja de la solicitud salió (primer tiempo con hoja, 0540) ───────────────
create or replace function app.fn_marcar_solicitud_impresa(p_formato_emitido uuid, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  f public.formatos_emitidos;
  p public.pendientes;
  s public.pendiente_solicitudes;
begin
  perform app.exigir_quien_completa();
  if p_clave is not null then
    select * into s from public.pendiente_solicitudes x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if s.id is not null then
      return jsonb_build_object('pendiente_id', s.pendiente_id, 'solicitud', to_jsonb(s), 'repetida', true);
    end if;
  end if;
  select * into f from public.formatos_emitidos x
   where x.id = p_formato_emitido and x.servicio_id = v_servicio;
  if f.id is null then
    raise exception 'Hoja no encontrada en este servicio' using errcode = 'P0002';
  end if;
  if f.pendiente_id is null or f.reimpresion_de is not null then
    raise exception 'Esa hoja no es la solicitud de un pendiente' using errcode = '22023';
  end if;
  perform app.censo_tomar_estancia(f.estancia_id);
  select * into p from public.pendientes x
   where x.id = f.pendiente_id and x.servicio_id = v_servicio for update;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  if p.estado <> 'abierto' then
    perform app.pendiente_ya_cerrado_por_mi(p);
    raise exception 'Ese pendiente ya se cerró' using errcode = 'P0001';
  end if;
  if not app.pendiente_de_solicitud(p.tipo) or f.formato <> app.formato_de_primer_tiempo(p) then
    raise exception 'Esa hoja no cumple la solicitud de su pendiente' using errcode = '22023';
  end if;
  if app.solicitud_ya_registrada_por_mi(p) then
    s := app.registrar_solicitud(p, 'impresa', f.id, f.folio, null);
    return jsonb_build_object('pendiente_id', p.id, 'solicitud', to_jsonb(s), 'repetida', true);
  end if;
  s := app.registrar_solicitud(p, 'impresa', f.id, f.folio, p_clave);
  return jsonb_build_object('pendiente_id', p.id, 'solicitud', to_jsonb(s), 'repetida', false);
end $$;

-- ── Asignar (jefe y médico de base) ────────────────────────────────────────────
create or replace function app.fn_asignar_pendiente(
  p_pendiente uuid, p_para uuid default null, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_jefe boolean := app.es_jefe();
  v_yo public.personal;
  v_para public.personal;
  v_previa public.pendiente_asignaciones;
  v_asig public.pendiente_asignaciones;
  v_prioridad uuid;
  p public.pendientes;
begin
  select * into v_yo from public.personal x
   where x.id = app.personal_actual() and x.servicio_id = v_servicio and x.activo;
  if not v_jefe and (v_yo.id is null or v_yo.tipo <> 'medico_base') then
    raise exception 'Solo el jefe o un médico de base asigna pendientes' using errcode = '42501';
  end if;
  if p_clave is not null then
    select * into v_asig from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.clave_idempotencia = p_clave;
    if v_asig.id is not null then
      return jsonb_build_object('pendiente_id', v_asig.pendiente_id, 'asignada_a', v_asig.asignada_a,
                                'repetida', true);
    end if;
  end if;
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(p.estancia_id);
  select * into p from public.pendientes x where x.id = p_pendiente for update;
  if p.estado <> 'abierto' then
    -- Asignar algo ya cerrado no tiene «lo mismo que había»: siempre se dice quién lo cerró.
    perform app.rechazar_ya_hecho(
      case when p.cierre_decision = 'anulado' then 'anulado'
           when p.estado = 'cancelado' then 'no_aplica' else 'cerrado' end,
      p.cerrado_por, p.cerrado_en, v_servicio);
  end if;
  if p_para is not null then
    v_para := app.residente_activo(v_servicio, p_para);
    if v_para.id is null then
      raise exception 'Elige un residente activo del servicio' using errcode = '22023';
    end if;
  end if;
  select r.id into v_prioridad from public.pendiente_prioridades r
   where r.servicio_id = v_servicio and r.pendiente_id = p.id and r.retirada_en is null;
  if v_prioridad is not null then
    if not v_jefe then
      raise exception 'Es prioritario del jefe: lo dirige el jefe' using errcode = '42501';
    end if;
    perform app.fn_prioridad_dirigir(v_prioridad, p_para);
    return jsonb_build_object('pendiente_id', p.id, 'asignada_a', p_para, 'repetida', false, 'prioritario', true);
  end if;
  select * into v_previa from public.pendiente_asignaciones a
   where a.servicio_id = v_servicio and a.pendiente_id = p.id and a.retirada_en is null
     for update;
  if v_previa.asignada_a is not distinct from p_para then
    return jsonb_build_object('pendiente_id', p.id, 'asignada_a', p_para, 'repetida', true);
  end if;
  if v_previa.id is not null then
    update public.pendiente_asignaciones set retirada_en = now(), retirada_por = v_yo.id
     where id = v_previa.id;
  end if;
  if p_para is not null then
    insert into public.pendiente_asignaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, clave_idempotencia)
    values (p.unidad_id, v_servicio, p.id, p.estancia_id, p_para, v_yo.id,
            case when v_jefe then 'jefe' else 'medico_base' end, p_clave);
  end if;
  return jsonb_build_object('pendiente_id', p.id, 'asignada_a', p_para, 'repetida', false);
end $$;

-- ── Anular (agregado por error) ────────────────────────────────────────────────
create or replace function app.fn_anular_pendiente(p_pendiente uuid, p_motivo text, p_detalle text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  v_detalle text := left(nullif(regexp_replace(trim(coalesce(p_detalle, '')), '\s+', ' ', 'g'), ''), 120);
  v_texto text;
begin
  if p_motivo is null or p_motivo not in ('repetido', 'paciente_equivocado', 'no_se_pidio', 'otro') then
    raise exception 'Elige el motivo' using errcode = '22023';
  end if;
  if v_detalle ~ '[[:cntrl:]]' then
    raise exception 'Motivo inválido' using errcode = '22023';
  end if;
  if p_motivo = 'otro' and v_detalle is null then
    raise exception 'Escribe el motivo' using errcode = '22023';
  end if;
  v_texto := case p_motivo
    when 'repetido' then 'Repetido'
    when 'paciente_equivocado' then 'Paciente equivocado'
    when 'no_se_pidio' then 'No se pidió'
    else v_detalle end;

  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  -- Mismo orden de candados que las demás operaciones: estancia y luego sus filas hijas.
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.estado <> 'abierto' then
    -- Ya anulado: lo mismo (lo anulara quien lo anulara, el resultado es el que se pidió).
    if p.cierre_decision = 'anulado' then
      return jsonb_build_object('pendiente', to_jsonb(p), 'repetido', true);
    end if;
    perform app.rechazar_ya_hecho(
      case when p.estado = 'cancelado' then 'no_aplica' else 'cerrado' end,
      p.cerrado_por, p.cerrado_en, v_servicio);
  end if;
  if p.tipo in ('a_cargo_otro_servicio', 'envio_tercer_nivel') then
    raise exception 'Ese pendiente se cierra con su propia operación' using errcode = '22023';
  end if;
  if not app.es_jefe() then
    if app.pendiente_nace_solo(p) or p.nacio_de is not null then
      raise exception 'Este pendiente nació solo: solo el jefe lo anula' using errcode = '42501';
    end if;
    if p.creado_por is null or p.creado_por is distinct from app.personal_actual() then
      raise exception 'Solo quien lo agregó (o el jefe) puede anularlo' using errcode = '42501';
    end if;
    if now() >= p.creado_en + interval '10 minutes' then
      raise exception 'Ya pasó el tiempo para anularlo; pídeselo al jefe' using errcode = 'P0001';
    end if;
  end if;

  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'anulado', cierre_nota = v_texto,
         datos = datos || jsonb_build_object('anulado',
                   jsonb_strip_nulls(jsonb_build_object('motivo', p_motivo, 'detalle', v_detalle)))
   where id = p.id
  returning * into p;
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('pendiente', to_jsonb(p), 'repetido', false);
end $$;

-- ── Prioritarios: «Voy yo» y marcar, sobre un pendiente que ya se cerró ───────
create or replace function app.prioridad_tomar_fila(p_servicio uuid, p_prioridad uuid)
returns public.pendiente_prioridades
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r public.pendiente_prioridades;
  x public.pendientes;
begin
  select * into r from public.pendiente_prioridades a
   where a.id = p_prioridad and a.servicio_id = p_servicio;
  if r.id is null then
    raise exception 'Prioritario no encontrado' using errcode = 'P0002';
  end if;
  -- Mismo orden de candados que las demás operaciones: estancia y luego sus filas hijas.
  perform app.censo_tomar_estancia(r.estancia_id);
  select * into r from public.pendiente_prioridades where id = p_prioridad for update;
  if r.retirada_en is not null then
    raise exception 'El jefe ya quitó la prioridad' using errcode = 'P0001';
  end if;
  select * into x from public.pendientes y where y.id = r.pendiente_id and y.servicio_id = p_servicio;
  if x.estado is distinct from 'abierto' then
    perform app.rechazar_ya_hecho(
      case when x.cierre_decision = 'anulado' then 'anulado'
           when x.estado = 'cancelado' then 'no_aplica' else 'cerrado' end,
      x.cerrado_por, x.cerrado_en, p_servicio);
  end if;
  return r;
end $$;
revoke all on function app.prioridad_tomar_fila(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function app.prioridad_marcar(
  p_servicio uuid, p_pendiente uuid, p_nota text, p_para uuid, p_dirigir boolean, p_clave uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_yo uuid := app.personal_actual();
  v_nota text := left(nullif(trim(p_nota), ''), 140);
  x public.pendientes;
  r public.pendiente_prioridades;
  v_nueva boolean := false;
begin
  if p_clave is not null then
    select * into r from public.pendiente_prioridades a
     where a.servicio_id = p_servicio and a.clave_idempotencia = p_clave;
    if r.id is not null then
      return jsonb_build_object('prioridad_id', r.id, 'pendiente_id', r.pendiente_id, 'nueva', false,
        'activos', (select count(*) from public.pendiente_prioridades a
                      join public.pendientes y on y.id = a.pendiente_id and y.estado = 'abierto'
                     where a.servicio_id = p_servicio and a.retirada_en is null));
    end if;
  end if;
  select * into x from public.pendientes where id = p_pendiente and servicio_id = p_servicio;
  if x.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(x.estancia_id);
  select * into x from public.pendientes where id = p_pendiente for update;
  if x.estado <> 'abierto' then
    perform app.rechazar_ya_hecho(
      case when x.cierre_decision = 'anulado' then 'anulado'
           when x.estado = 'cancelado' then 'no_aplica' else 'cerrado' end,
      x.cerrado_por, x.cerrado_en, p_servicio);
  end if;
  if p_dirigir and p_para is not null and (app.residente_activo(p_servicio, p_para)).id is null then
    raise exception 'Elige un residente activo del servicio' using errcode = '22023';
  end if;
  select * into r from public.pendiente_prioridades a
   where a.servicio_id = p_servicio and a.pendiente_id = x.id and a.retirada_en is null;
  if r.id is null then
    insert into public.pendiente_prioridades
      (unidad_id, servicio_id, pendiente_id, estancia_id, marcada_por, nota, clave_idempotencia)
    values (x.unidad_id, p_servicio, x.id, x.estancia_id, v_yo, v_nota, p_clave)
    returning * into r;
    v_nueva := true;
  end if;
  if p_dirigir then
    perform app.prioridad_asignar(p_servicio, x.id, p_para, v_yo);
  end if;
  return jsonb_build_object('prioridad_id', r.id, 'pendiente_id', x.id, 'nueva', v_nueva,
    'activos', (select count(*) from public.pendiente_prioridades a
                  join public.pendientes y on y.id = a.pendiente_id and y.estado = 'abierto'
                 where a.servicio_id = p_servicio and a.retirada_en is null));
end $$;
revoke all on function app.prioridad_marcar(uuid, uuid, text, uuid, boolean, uuid)
  from public, anon, authenticated, service_role;

-- ── Valoración (segundo tiempo de la VPO o la VPA) con su pendiente ────────────
-- Con p_pendiente (lo manda la hoja de cierre): si ya lo cerró otra persona, el rechazo; si lo
-- cerré yo (doble toque), mi valoración de ese pendiente. Sin él, como antes (captura suelta).
drop function app.fn_capturar_valoracion(
  uuid, public.tipo_valoracion, public.resultado_valoracion, date, text, text, uuid);
create function app.fn_capturar_valoracion(
  p_estancia uuid, p_tipo public.tipo_valoracion, p_resultado public.resultado_valoracion,
  p_fecha date default null, p_riesgo text default null, p_nota text default null,
  p_clave_idempotencia uuid default null, p_pendiente uuid default null
) returns public.valoraciones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v public.valoraciones;
  m public.pendientes;
  q public.pendientes;
  v_hoy date := app.fecha_local(now(), app.zona_horaria_servicio(v_servicio));
  v_fecha date := coalesce(p_fecha, v_hoy);
  v_nota text := nullif(trim(p_nota), '');
begin
  if p_tipo is null or p_resultado is null then
    raise exception 'Faltan el tipo y el resultado de la valoración' using errcode = '22023';
  end if;
  if v_fecha > v_hoy then
    raise exception 'La fecha de la valoración no puede ser futura' using errcode = '22023';
  end if;
  if p_resultado = 'apto_con_recomendaciones' and v_nota is null then
    raise exception 'Escribe las recomendaciones como vienen en la nota' using errcode = '22023';
  end if;
  if p_resultado = 'apto' and v_nota is not null then
    raise exception '«Apto» va sin indicaciones; si dejó alguna, es «Apto con recomendaciones»'
      using errcode = '22023';
  end if;
  if length(v_nota) > 500 then
    raise exception 'El texto cabe en 500 letras' using errcode = '22023';
  end if;
  if p_clave_idempotencia is not null then
    select * into v from public.valoraciones
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
    if found then
      if v.estancia_id <> e.id then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return v;
    end if;
  end if;
  -- El pendiente que se cierra (0591): ya cerrado por otro → rechazo; por mí → mi valoración.
  if p_pendiente is not null then
    select * into q from public.pendientes x
     where x.id = p_pendiente and x.servicio_id = v_servicio and x.estancia_id = e.id
       and x.tipo::text = p_tipo::text
       for update;
    if q.id is null then
      raise exception 'Pendiente no encontrado' using errcode = 'P0002';
    end if;
    if app.pendiente_ya_cerrado_por_mi(q) then
      select * into v from public.valoraciones x
       where x.servicio_id = v_servicio and x.estancia_id = e.id and x.tipo = p_tipo
         and x.capturado_por = app.personal_actual() and x.anulado_en is null
       order by x.creado_en desc limit 1;
      if v.id is not null then
        return v;
      end if;
      raise exception 'Ese pendiente ya se cerró' using errcode = 'P0001';
    end if;
  end if;
  insert into public.valoraciones
    (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha, riesgo, nota, clave_idempotencia, capturado_por,
     valoro)
  values (e.unidad_id, e.servicio_id, e.id, p_tipo, p_resultado, v_fecha,
          left(nullif(trim(p_riesgo), ''), 60), v_nota, p_clave_idempotencia, app.personal_actual(),
          app.hilo_dueno(e.id, p_tipo))
  returning * into v;
  select * into m from public.pendientes x
   where x.estancia_id = e.id and x.tipo::text = p_tipo::text and x.estado = 'abierto'
   for update;
  if m.id is not null then
    perform app.hilo_contestar_solicitud(m.id);
  end if;
  if p_resultado <> 'no_apto' then
    perform app.censo_cerrar_pendientes(e.id, array[p_tipo::text::public.tipo_pendiente], 'resuelto',
      'Valoración capturada: ' || case p_resultado when 'apto' then 'apto' else 'apto con recomendaciones' end);
    -- «Revisar si ya está en condiciones» era para esta revaloración: ya no hace falta.
    update public.pendientes h
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Ya lo revaloraron'
     where h.estado = 'abierto' and h.tipo = 'en_condiciones' and h.servicio_id = v_servicio
       and h.id in (select x.hijo_id from public.valoracion_pedidos x
                     where x.madre_id = m.id and x.retirado_en is null);
  elsif m.id is null and e.egreso_en is null then
    -- El no apto no se pierde: sin madre abierta (llegó con la valoración), se abre aquí.
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, datos, creado_por)
    values (e.unidad_id, e.servicio_id, e.id, p_tipo::text::public.tipo_pendiente, 'manual',
            jsonb_build_object('reabre', 'no_apto', 'valoracion_id', v.id), app.personal_actual())
    on conflict do nothing;
  end if;
  perform app.recalcular_estado(e.id);
  if m.id is not null then
    perform app.hilo_anotar_pelota(m.id);
  end if;
  return v;
end $$;
revoke all on function app.fn_capturar_valoracion(
  uuid, public.tipo_valoracion, public.resultado_valoracion, date, text, text, uuid, uuid) from public, anon;
grant execute on function app.fn_capturar_valoracion(
  uuid, public.tipo_valoracion, public.resultado_valoracion, date, text, text, uuid, uuid) to authenticated;
