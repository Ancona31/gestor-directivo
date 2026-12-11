-- 0941 · Quirófano (Q3B): cerrar, suspender, cancelar y reprogramar una suspendida; el QR de cierre;
-- «Sin cierre registrado» (docs/propuestas/quirofano-plan-tecnico.md §2.3, §5 y §8; quirofano-dia.md
-- §3 y §4; docs/decisiones/2026-11-30-cirugias-sin-salida.md).
--
-- Reglas (cada una con su prueba en supabase/tests/940_quirofano_cierre.sql):
--  · Cierran, suspenden y cancelan el jefe, su suplente, los médicos de base y los RESIDENTES del
--    servicio (app.exigir_captura: queda a nombre de quien lo llenó). Reprogramar una suspendida es
--    programar: solo el jefe y su suplente (lo comprueba app.fn_programar).
--  · Cerrar: solo una cirugía programada cuyo día ya llegó (o una urgencia). El tipo de herida SIEMPRE
--    viene del médico (nunca de fábrica); sin él, no se cierra. Horas reales de entrada y salida (la
--    app nunca inventa una); si el cierre llega pasado el tope (fin programado + horas de «sin
--    cierre», 6 de fábrica), queda marcado `cierre_tardio`. La radiografía de control nace sola por el
--    disparador de 0139 (cirugía realizada con estancia). La Hb de control se pide sola SOLO si el
--    sangrado pasa de 100 ml (Ángel, 11-dic): pendiente 'hb_posquirurgica' de regla 'hbc_<cirugía>'
--    (como la Rx; si ya hay una abierta no se duplica). La programación viva se queda (historia).
--  · Suspender (se reprograma) o cancelar (ya no se opera) con su causa OFICIAL: libera la
--    programación (`suspendida` / `cancelada`, con su renglón en programacion_cambios), suelta a Piso
--    («Programado» → lo que diga su protocolo, app.soltar_programado de Q2A; en cancelada también: el
--    plan §8.7 recomienda que Piso decida, pendiente de confirmar con Ángel), el material confirmado
--    vuelve a «Solicitado» (suspendida) o se anula (cancelada).
--  · El QR de la hoja (privado.tokens_recurso, tipo 'cierre_cirugia', con servicio y unidad; lo emite
--    Q3A): app.cirugia_de_token lo canjea por la cirugía con la sesión del MISMO servicio; cerrar,
--    suspender o cancelar consume TODOS los tokens vivos de esa cirugía: el QR deja de servir.
--  · La suspendida vuelve a la pestaña «Suspendidas» (app.cola_suspendidas) con su causa y lo que
--    falta, y sale de la cola de Piso hasta reprogramarse (app.cola_piso); se reprograma sin
--    recapturar (app.fn_reprogramar). La cancelada no vuelve a ninguna cola.
--  · «Sin cierre registrado» (fin programado + horas; en urgencia, solicitud + horas): el jefe lo ve
--    en la lista app.sin_cierre_registrado y, por decisión del jefe del 11-dic, cada una se vuelve
--    un PENDIENTE PRIORITARIO de la guardia en que se hizo (app.quirofano_pendiente_sin_cierre, tarea
--    programada servicio por servicio), que se cumple solo al registrar el cierre.
--  · Internado que no se operó (suspendida o cancelada): por causa NO inherente al paciente vuelve a
--    listo (la suspendida, a «Suspendidas», reprogramable); por causa INHERENTE queda detenido (no
--    listo) hasta rehacer lo que falte (app.quirofano_detener_por_causa, mecanismo de Piso de 0451).
--
-- Varias unidades: cada función toma el servicio de la sesión en su primera línea y busca todo id
-- dentro de él y de su unidad (uno de la vecina u otro servicio = «no existe», P0002). Ningún
-- parámetro trae unidad ni servicio. Ningún error lleva datos de otro servicio.

-- ── Piezas internas ────────────────────────────────────────────────────────────────────────────
-- Horas de «sin cierre» del servicio: configuracion_servicio.quirofano ->> 'sin_cierre_horas' (1–48),
-- 6 de fábrica (regla del 30-nov). No se usa el umbral viejo `cirugia_sin_cierre_h` (24 h, 0002).
create or replace function app.quirofano_sin_cierre_horas(p_servicio uuid) returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select case when jsonb_typeof(c.quirofano -> 'sin_cierre_horas') = 'number'
                                 and (c.quirofano ->> 'sin_cierre_horas')::numeric between 1 and 48
                               then (c.quirofano ->> 'sin_cierre_horas')::numeric::integer end
                     from public.configuracion_servicio c where c.servicio_id = p_servicio), 6)
$$;
revoke all on function app.quirofano_sin_cierre_horas(uuid) from public, anon, authenticated, service_role;

-- La programación viva de una cirugía (dentro de su servicio).
create or replace function app.programacion_viva_de(c public.cirugias) returns public.programaciones_quirofano
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.* from public.programaciones_quirofano p
   where p.cirugia_id = c.id and p.servicio_id = c.servicio_id and p.unidad_id = c.unidad_id
     and p.liberada_en is null
$$;
revoke all on function app.programacion_viva_de(public.cirugias) from public, anon, authenticated, service_role;

-- El momento desde el que corre el tope de «sin cierre»: fin programado; en urgencia, la solicitud.
create or replace function app.cirugia_tope_cierre(c public.cirugias) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((app.programacion_viva_de(c)).fin, case when c.origen = 'urgencia' then c.solicitada_en end)
         + make_interval(hours => app.quirofano_sin_cierre_horas(c.servicio_id))
$$;
revoke all on function app.cirugia_tope_cierre(public.cirugias) from public, anon, authenticated, service_role;

-- ¿Se puede cerrar o registrar como no realizada? Programada, o una urgencia sin cerrar.
create or replace function app.cirugia_abierta(c public.cirugias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select c.estado = 'programada' or (c.origen = 'urgencia' and c.estado = 'en_cola')
$$;
revoke all on function app.cirugia_abierta(public.cirugias) from public, anon, authenticated, service_role;

-- Toma la cirugía del servicio de la sesión para cerrarla o suspenderla (bloqueada).
create or replace function app.cirugia_para_cerrar(p_cirugia uuid, p_servicio uuid) returns public.cirugias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
begin
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = p_servicio and x.unidad_id = app.unidad_id()
     for update;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if not app.cirugia_abierta(c) then
    raise exception '%', case c.estado
        when 'realizada' then 'Esta cirugía ya se cerró'
        when 'suspendida' then 'Esta cirugía ya se registró como suspendida'
        when 'cancelada' then 'Esta cirugía ya se registró como cancelada'
        else 'Esta cirugía todavía no tiene fecha' end
      using errcode = 'P0001', hint = 'estado';
  end if;
  return c;
end $$;
revoke all on function app.cirugia_para_cerrar(uuid, uuid) from public, anon, authenticated, service_role;

-- El QR deja de servir: consume todos los tokens vivos de cierre de la cirugía (de su servicio).
create or replace function app.consumir_tokens_cierre(p_cirugia uuid, p_servicio uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n integer;
begin
  update privado.tokens_recurso
     set consumido_en = now()
   where tipo = 'cierre_cirugia' and recurso_id = p_cirugia and servicio_id = p_servicio
     and consumido_en is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function app.consumir_tokens_cierre(uuid, uuid) from public, anon, authenticated, service_role;

-- SOLO PARA PRUEBAS (SQL y e2e, como superusuario; sin grant a nadie): emite un token de cierre como
-- lo hará Q3A al imprimir la hoja (sha256 del texto en UTF-8, con servicio y unidad de la cirugía) y
-- devuelve el texto. Q3A trae su propia emisión; esta no la usa la app.
create or replace function app.token_cierre_para_pruebas(p_cirugia uuid) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  select * into c from public.cirugias where id = p_cirugia;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  insert into privado.tokens_recurso (tipo, recurso_id, token_hash, servicio_id, unidad_id)
  values ('cierre_cirugia', c.id, pg_catalog.sha256(convert_to(v_token, 'UTF8')), c.servicio_id, c.unidad_id);
  return v_token;
end $$;
revoke all on function app.token_cierre_para_pruebas(uuid) from public, anon, authenticated, service_role;

-- ── Causas inherentes al paciente (el jefe, 11-dic) ────────────────────────────────────────────
-- «Si fue por causa del paciente (requiere valoraciones, labs o intervenciones) NO queda listo; solo
-- regresa a listo si los motivos no fueron inherentes al paciente (falta de material, de tiempo,
-- falla del quirófano…)». Propuesta por grupo oficial (la confirma el jefe; espejo en causas.ts):
-- inherentes = todo el grupo Paciente, Valoración salvo «Mal programado», y las 5 de cancelación.
create or replace function app.causa_inherente(p_causa text) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select p_causa = any (array['no_se_presento', 'patologia_agregada', 'preparacion_inadecuada',
                              'sin_vigencia_derechos', 'indicacion_medica', 'protocolo_incompleto',
                              'ya_operado', 'defuncion', 'sin_vigencia_o_adscripcion', 'negativa_paciente',
                              'cambio_indicacion'])
$$;
revoke all on function app.causa_inherente(text) from public, anon, authenticated, service_role;
grant execute on function app.causa_inherente(text) to authenticated, service_role;

-- Internado que no se operó por una causa INHERENTE al paciente: vuelve a la cola de Piso como NO
-- listo, con el mecanismo de Piso tal como existe (una detención «otro» de «Programar» con su
-- pendiente, como app.fn_detener_programar, 0451): queda en «Detenidos» hasta que se cierre ese
-- pendiente (se rehace lo que falte). Sin «Programar» abierto (no estaba listo) no hace falta.
-- Interna: la llama fn_suspender con el servicio de la sesión y la persona que registra.
create or replace function app.quirofano_detener_por_causa(p_estancia uuid, p_servicio uuid, p_tipo text,
                                                           p_causa text, p_quien uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.pendientes;
  v_id uuid := gen_random_uuid();
  v_texto text;
  v_pendiente uuid;
  v_creado boolean := false;
begin
  if p_estancia is null or not app.causa_inherente(p_causa) then
    return null;
  end if;
  select * into p from public.pendientes x
   where x.estancia_id = p_estancia and x.servicio_id = p_servicio and x.tipo = 'programar_cirugia'
     and x.estado = 'abierto'
   order by x.creado_en desc limit 1;
  if p.id is null then
    return null;
  end if;
  v_texto := left('Cirugía ' || p_tipo || ': ' || lower(left(app.causa_texto(p_causa), 1))
                  || substr(app.causa_texto(p_causa), 2) || '. Revisar y completar antes de reprogramar', 200);
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos, creado_por)
  values (p.unidad_id, p.servicio_id, p.estancia_id, 'otro', v_texto, 'manual',
          jsonb_build_object('detencion_id', v_id, 'causa', p_causa), p_quien)
  on conflict do nothing
  returning id into v_pendiente;
  v_creado := v_pendiente is not null;
  if not v_creado then
    update public.pendientes set datos = datos || jsonb_build_object('detencion_id', v_id)
     where estancia_id = p.estancia_id and tipo = 'otro' and estado = 'abierto'
       and lower(trim(descripcion)) = lower(trim(v_texto)) and not (datos ? 'escrito')
    returning id into v_pendiente;
  end if;
  if v_pendiente is null then
    return null;
  end if;
  insert into public.programar_detenciones (id, unidad_id, servicio_id, estancia_id, programar_id, motivo, texto,
                                            pendiente_id, pendiente_creado, creado_por)
  values (v_id, p.unidad_id, p.servicio_id, p.estancia_id, coalesce(p.nacio_de, p.id), 'otro', v_texto,
          v_pendiente, v_creado, p_quien);
  perform app.sincronizar_programar(p.estancia_id);
  perform app.recalcular_estado(p.estancia_id);
  return v_id;
end $$;
revoke all on function app.quirofano_detener_por_causa(uuid, uuid, text, text, uuid)
  from public, anon, authenticated, service_role;

-- ── «Sin cierre»: pendiente prioritario de la guardia (el jefe, 11-dic) ────────────────────────
-- «El cierre debe agregarse como pendiente prioritario a la guardia donde se realizaron estas
-- cirugías, incluidas las de urgencias; debe haber aviso al jefe de que no están cerradas».
-- Con el mecanismo de Piso tal como existe: un pendiente «otro» de REGLA (clave cierre_<cirugía>, uno
-- por cirugía, como la Rx de control de 0139) en la estancia, marcado prioritario
-- (public.pendiente_prioridades, 0380, a nombre del jefe titular) y con la guardia en que se hizo en
-- `datos` (guardia_dia, guardia_id: la de madrugada cuenta en la que empezó el día anterior a las
-- 07:00, hora de la unidad). Se cumple solo al registrar el cierre (o la suspensión/cancelación).
-- Sin estancia (consulta externa no internada) no hay pendiente de Piso: queda la lista del jefe.
-- ESTA es la función que Q3C (urgencias) o el integrador llaman para una cirugía: devuelve el
-- pendiente, o null si no aplica (cerrada, sin estancia viva o aún dentro del tope). Interna.
create or replace function app.quirofano_pendiente_sin_cierre(p_cirugia uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
  e public.estancias;
  v_tope timestamptz;
  v_inicio timestamptz;
  v_dia date;
  v_pendiente uuid;
  v_jefe uuid;
  v_clave text;
begin
  select * into c from public.cirugias where id = p_cirugia;
  if c.id is null or not app.cirugia_abierta(c) then
    return null;
  end if;
  v_tope := app.cirugia_tope_cierre(c);
  if v_tope is null or v_tope > now() then
    return null;
  end if;
  select * into e from public.estancias x
   where x.id = c.estancia_id and x.servicio_id = c.servicio_id and x.egreso_en is null and x.invalidada_en is null;
  if e.id is null then
    return null;
  end if;
  v_clave := 'cierre_' || replace(c.id::text, '-', '');
  v_inicio := coalesce((app.programacion_viva_de(c)).inicio, c.solicitada_en);
  v_dia := app.dia_de_guardia_de(c.servicio_id, v_inicio);
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, regla_clave, datos)
  values (e.unidad_id, e.servicio_id, e.id, 'otro',
          'Cerrar la cirugía del ' || app.fecha_dia_mes(app.fecha_local(v_inicio, app.zona_horaria_unidad(c.unidad_id)))
            || ' (sin cierre registrado)',
          'regla', v_clave,
          jsonb_build_object('cirugia_id', c.id, 'guardia_dia', v_dia,
                             'guardia_id', (select g.guardia_id from app.guardia_del_dia(c.servicio_id, v_dia) g)))
  on conflict do nothing
  returning id into v_pendiente;
  if v_pendiente is null then
    select x.id into v_pendiente from public.pendientes x where x.estancia_id = e.id and x.regla_clave = v_clave;
    return v_pendiente;
  end if;
  -- Prioritario a nombre del jefe titular del servicio (si lo hay).
  select x.id into v_jefe from public.personal x
   where x.servicio_id = c.servicio_id and x.tipo = 'jefe' and x.activo
   order by x.creado_en, x.id limit 1;
  if v_jefe is not null then
    insert into public.pendiente_prioridades (unidad_id, servicio_id, pendiente_id, estancia_id, marcada_por, nota)
    values (e.unidad_id, e.servicio_id, v_pendiente, e.id, v_jefe, 'Sin cierre registrado: ciérrala con el QR o a mano')
    on conflict do nothing;
  end if;
  return v_pendiente;
end $$;
revoke all on function app.quirofano_pendiente_sin_cierre(uuid) from public, anon, authenticated, service_role;

-- Tarea programada: servicio por servicio (un error de uno no detiene a los demás).
create or replace function app.quirofano_pendientes_sin_cierre_todos() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  c record;
  n integer := 0;
begin
  for s in select x.id from public.servicios x order by x.id loop
    begin
      for c in select x.id from public.cirugias x
                where x.servicio_id = s.id and x.estancia_id is not null
                  and (x.estado = 'programada' or (x.origen = 'urgencia' and x.estado = 'en_cola'))
      loop
        if app.quirofano_pendiente_sin_cierre(c.id) is not null then
          n := n + 1;
        end if;
      end loop;
    exception when others then
      raise warning 'quirofano_pendientes_sin_cierre: servicio % (%)', s.id, sqlerrm;
    end;
  end loop;
  return n;
end $$;
revoke all on function app.quirofano_pendientes_sin_cierre_todos() from public, anon, authenticated, service_role;

do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa quirofano_sin_cierre (normal en el Postgres local de pruebas)';
    return;
  end if;
  create extension if not exists pg_cron;
  if not has_function_privilege('cron.schedule(text, text, text)', 'EXECUTE') then
    raise exception 'El rol % no puede ejecutar cron.schedule; concédelo antes de esta migración',
      current_user using errcode = '42501';
  end if;
  perform cron.schedule('quirofano_sin_cierre', '*/15 * * * *', 'select app.quirofano_pendientes_sin_cierre_todos()');
end $$;

-- El pendiente de cierre se cumple al registrar cómo terminó (cerrada, suspendida o cancelada).
create or replace function app.quirofano_cumplir_pendiente_cierre(c public.cirugias, p_quien uuid,
                                                                  p_nota text) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  update public.pendientes
     set estado = 'resuelto', cerrado_en = now(), cerrado_por = p_quien, cierre_decision = 'hecho',
         cierre_nota = left(p_nota, 300)
   where servicio_id = c.servicio_id and estancia_id = c.estancia_id
     and regla_clave = 'cierre_' || replace(c.id::text, '-', '') and estado = 'abierto'
$$;
revoke all on function app.quirofano_cumplir_pendiente_cierre(public.cirugias, uuid, text)
  from public, anon, authenticated, service_role;

-- ── El QR: token → cirugía ─────────────────────────────────────────────────────────────────────
-- p_hash = sha256 del texto del token (el servidor lo calcula; el token nunca se guarda en claro).
-- Con la sesión de captura del MISMO servicio (jefe, suplente, base, residente; con nombre). Vigente:
-- no consumido ni vencido. Un token de otro servicio o de la vecina es «no sirve» (P0002), sin decir
-- de quién es. Uno ya usado (cirugía cerrada o registrada) lo dice: «Este QR ya se usó».
create or replace function app.cirugia_de_token(p_hash bytea) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  t privado.tokens_recurso;
begin
  if p_hash is null or length(p_hash) <> 32 then
    raise exception 'Este QR no sirve' using errcode = 'P0002';
  end if;
  select * into t from privado.tokens_recurso x
   where x.token_hash = p_hash and x.tipo = 'cierre_cirugia'
     and x.servicio_id = v_servicio and x.unidad_id = app.unidad_id();
  if t.id is null then
    raise exception 'Este QR no es de tu servicio o ya no sirve' using errcode = 'P0002';
  end if;
  if t.consumido_en is not null then
    raise exception 'Este QR ya se usó: la cirugía ya quedó registrada' using errcode = 'P0001', hint = 'usado';
  end if;
  if t.expira_en is not null and t.expira_en <= now() then
    raise exception 'Este QR ya venció' using errcode = 'P0001', hint = 'vencido';
  end if;
  if not exists (select from public.cirugias c where c.id = t.recurso_id and c.servicio_id = v_servicio) then
    raise exception 'Este QR no es de tu servicio o ya no sirve' using errcode = 'P0002';
  end if;
  return t.recurso_id;
end $$;
revoke all on function app.cirugia_de_token(bytea) from public, anon, authenticated, service_role;
grant execute on function app.cirugia_de_token(bytea) to authenticated;

-- ── Lo que necesita el formulario ──────────────────────────────────────────────────────────────
create or replace function app.cierre_de_cirugia(p_cirugia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  c public.cirugias;
  p public.programaciones_quirofano;
  e public.estancias;
  pa public.pacientes;
  m public.solicitudes_material;
  s public.cirugia_suspensiones;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
  v_tope timestamptz;
begin
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  p := app.programacion_viva_de(c);
  if p.id is null and c.estado in ('suspendida', 'cancelada') then
    select x.* into p from public.programaciones_quirofano x
     where x.cirugia_id = c.id and x.servicio_id = v_servicio
     order by x.liberada_en desc nulls first, x.inicio desc limit 1;
  end if;
  select * into e from public.estancias x where x.id = c.estancia_id and x.servicio_id = v_servicio;
  select * into pa from public.pacientes x where x.id = c.paciente_id;
  select * into m from public.solicitudes_material x
   where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null;
  select * into s from public.cirugia_suspensiones x
   where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null
   order by x.registrada_en desc limit 1;
  v_tope := app.cirugia_tope_cierre(c);
  return jsonb_build_object(
    'cirugia_id', c.id, 'version', c.version, 'estado', c.estado,
    'origen', case when c.estancia_id is not null and c.origen <> 'urgencia' then 'piso' else c.origen::text end,
    'zona', app.zona_horaria_unidad(v_unidad), 'hoy', v_hoy, 'ahora', now(),
    'paciente', pa.nombre_completo,
    'edad', app.quirofano_edad(pa.id, coalesce(p.fecha, v_hoy), e.edad_al_ingreso),
    'cama', e.cama,
    'sala', (select x.nombre from public.salas x where x.id = p.sala_id),
    'fecha', p.fecha, 'inicio', p.inicio, 'fin', p.fin,
    'diagnostico', coalesce(nullif(btrim(c.diagnostico_texto), ''),
                            (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10), ''),
    'diagnostico_cie10', coalesce(c.diagnostico_cie10, ''),
    'procedimiento', coalesce(nullif(btrim(c.procedimiento_planeado_texto), ''),
                              (select x.nombre from public.cat_procedimientos x where x.id = c.procedimiento_planeado_id),
                              (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_planeado_cie9), ''),
    'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, ''),
    'cirujano_id', c.cirujano_id,
    'cirujanos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre_completo)
                                            order by (x.tipo = 'jefe') desc, x.nombre_completo), '[]')
                    from public.personal x
                   where x.servicio_id = v_servicio and x.activo and x.tipo in ('jefe', 'medico_base')),
    -- Precarga de «cirugía mayor»: la marca del médico o la regla de Piso (procedimiento o diagnóstico).
    'mayor', app.cirugia_hb_control(c),
    -- Lo que se pidió (hasta la etapa 5 es un solo renglón con el nombre del sistema).
    'material', case when m.id is not null then jsonb_build_array(jsonb_build_object(
                  'clave', null, 'descripcion', m.nombre, 'cantidad', 1, 'estado', m.estado)) else '[]'::jsonb end,
    -- Se cierra o se registra hoy o después de su día; suspender o cancelar, cuando sea.
    'cerrable', app.cirugia_abierta(c) and (p.id is null or p.fecha <= v_hoy),
    'suspendible', app.cirugia_abierta(c),
    'sin_cierre', app.cirugia_abierta(c) and v_tope is not null and v_tope < now(),
    'tope', v_tope,
    'cierre', case when c.estado = 'realizada' then jsonb_build_object(
                'fue_la_planeada', c.fue_la_planeada,
                'procedimiento_realizado', coalesce(c.procedimiento_realizado_texto,
                  (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_realizado_cie9)),
                'procedimiento_realizado_cie9', c.procedimiento_realizado_cie9,
                'complicaciones', c.complicaciones, 'complicaciones_texto', c.complicaciones_texto,
                'sangrado_ml', c.sangrado_ml, 'entrada', c.entrada_quirofano, 'salida', c.salida_quirofano,
                'herida', c.herida, 'mayor', c.mayor_medico, 'via', c.cerrada_via, 'tardio', coalesce(c.cierre_tardio, false),
                'en', c.cerrada_en,
                'por', (select x.nombre_completo from public.personal x where x.id = c.cerrada_por),
                'material', (select coalesce(jsonb_agg(jsonb_build_object('clave', u.clave, 'descripcion', u.descripcion,
                                                                          'cantidad', u.cantidad) order by u.creado_en, u.id), '[]')
                               from public.cirugia_material_usado u
                              where u.servicio_id = v_servicio and u.cirugia_id = c.id and u.anulado_en is null)) end,
    'suspension', case when s.id is not null then jsonb_build_object(
                    'id', s.id, 'tipo', s.tipo, 'grupo', s.grupo, 'causa', s.causa,
                    'causa_texto', app.causa_con_grupo(s.causa), 'detalle', s.detalle, 'que_falta', s.que_falta,
                    'en', s.registrada_en, 'via', s.via, 'resuelta', s.resuelta_en is not null,
                    'por', (select x.nombre_completo from public.personal x where x.id = s.registrada_por)) end);
end $$;
revoke all on function app.cierre_de_cirugia(uuid) from public, anon, authenticated, service_role;
grant execute on function app.cierre_de_cirugia(uuid) to authenticated;

-- ── Cerrar ─────────────────────────────────────────────────────────────────────────────────────
-- p_datos: {fue_la_planeada, procedimiento_cie9?, procedimiento_texto?, complicaciones,
-- complicaciones_texto?, sangrado_ml, entrada, salida, cirujano_id?, mayor, herida,
-- material: [{clave?, descripcion, cantidad, de_solicitud}]}. p_via: 'qr' | 'mano'.
create or replace function app.fn_cerrar_cirugia(p_cirugia uuid, p_datos jsonb, p_via text default 'mano',
                                                 p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_quien uuid := app.personal_actual();
  v_unidad uuid := app.unidad_id();
  c public.cirugias;
  p public.programaciones_quirofano;
  e public.estancias;
  d jsonb := coalesce(p_datos, '{}'::jsonb);
  v_planeada boolean;
  v_cie9 text;
  v_texto text;
  v_comp boolean;
  v_comp_texto text;
  v_sangrado integer;
  v_entrada timestamptz;
  v_salida timestamptz;
  v_cirujano uuid;
  v_mayor boolean;
  v_herida public.tipo_herida;
  v_tope timestamptz;
  v_tardio boolean;
  v_mat jsonb;
  r jsonb;
  n integer := 0;
  v_hb boolean := false;
  v_rx boolean;
begin
  if p_clave is not null then
    select * into c from public.cirugias x where x.servicio_id = v_servicio and x.cierre_clave = p_clave;
    if c.id is not null then
      return jsonb_build_object('cirugia_id', c.id, 'estado', c.estado, 'repetido', true,
                                'tardio', coalesce(c.cierre_tardio, false));
    end if;
  end if;
  if p_via is null or p_via not in ('qr', 'mano') then
    raise exception 'Vía de cierre no válida' using errcode = '22023';
  end if;
  if jsonb_typeof(d) <> 'object' then
    raise exception 'Datos del cierre no válidos' using errcode = '22023';
  end if;
  c := app.cirugia_para_cerrar(p_cirugia, v_servicio);
  p := app.programacion_viva_de(c);
  if p.id is not null and p.fecha > app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Todavía no es el día de esta cirugía' using errcode = 'P0001', hint = 'futura';
  end if;

  -- ¿Fue la planeada? Si no, cuál se hizo (buscador CIE-9).
  if jsonb_typeof(d -> 'fue_la_planeada') <> 'boolean' then
    raise exception 'Falta decir si fue la cirugía planeada' using errcode = '22023', hint = 'planeada';
  end if;
  v_planeada := (d ->> 'fue_la_planeada')::boolean;
  if not v_planeada then
    v_cie9 := nullif(btrim(coalesce(d ->> 'procedimiento_cie9', '')), '');
    v_texto := left(nullif(btrim(coalesce(d ->> 'procedimiento_texto', '')), ''), 300);
    if v_cie9 is not null and not exists (select from public.cat_cie9 x where x.codigo = v_cie9) then
      raise exception 'Esa clave CIE-9 no está en el catálogo' using errcode = '22023', hint = 'planeada';
    end if;
    if v_cie9 is null and v_texto is null then
      raise exception 'Falta buscar la cirugía que se hizo' using errcode = '22023', hint = 'planeada';
    end if;
    v_texto := coalesce(v_texto, (select x.descripcion from public.cat_cie9 x where x.codigo = v_cie9));
  end if;
  -- Complicaciones.
  if jsonb_typeof(d -> 'complicaciones') <> 'boolean' then
    raise exception 'Falta decir si hubo complicaciones' using errcode = '22023', hint = 'complicaciones';
  end if;
  v_comp := (d ->> 'complicaciones')::boolean;
  v_comp_texto := left(nullif(btrim(coalesce(d ->> 'complicaciones_texto', '')), ''), 300);
  if v_comp and v_comp_texto is null then
    raise exception 'Escribe cuál complicación' using errcode = '22023', hint = 'complicaciones';
  end if;
  if not v_comp then
    v_comp_texto := null;
  end if;
  -- Sangrado.
  if jsonb_typeof(d -> 'sangrado_ml') <> 'number' or (d ->> 'sangrado_ml')::numeric <> floor((d ->> 'sangrado_ml')::numeric)
     or (d ->> 'sangrado_ml')::numeric not between 0 and 20000 then
    raise exception 'Falta el sangrado (en mililitros)' using errcode = '22023', hint = 'sangrado';
  end if;
  v_sangrado := (d ->> 'sangrado_ml')::integer;
  -- Horas reales de entrada y salida (nunca se inventan).
  begin
    v_entrada := (d ->> 'entrada')::timestamptz;
    v_salida := (d ->> 'salida')::timestamptz;
  exception when others then
    raise exception 'Revisa las horas de entrada y salida' using errcode = '22023', hint = 'horas';
  end;
  if v_entrada is null or v_salida is null then
    raise exception 'Faltan las horas de entrada y salida' using errcode = '22023', hint = 'horas';
  end if;
  if v_salida <= v_entrada then
    raise exception 'La salida debe ser después de la entrada' using errcode = '22023', hint = 'horas';
  end if;
  if v_salida - v_entrada > interval '16 hours' then
    raise exception 'Revisa las horas: más de 16 horas en quirófano' using errcode = '22023', hint = 'horas';
  end if;
  if v_salida > now() + interval '10 minutes' then
    raise exception 'La salida todavía no llega: revisa la hora' using errcode = '22023', hint = 'horas';
  end if;
  -- Quién operó (del servicio; de fábrica, el programado).
  v_cirujano := coalesce(nullif(d ->> 'cirujano_id', '')::uuid, c.cirujano_id);
  if v_cirujano is not null and not exists (select from public.personal x
                                             where x.id = v_cirujano and x.servicio_id = v_servicio and x.activo) then
    raise exception 'Ese cirujano no es del servicio' using errcode = '22023';
  end if;
  -- Cirugía mayor.
  if jsonb_typeof(d -> 'mayor') <> 'boolean' then
    raise exception 'Falta decir si fue cirugía mayor' using errcode = '22023', hint = 'mayor';
  end if;
  v_mayor := (d ->> 'mayor')::boolean;
  -- Tipo de herida: SIEMPRE lo elige el médico (Ángel, 10-dic: nunca precargado).
  if coalesce(d ->> 'herida', '') not in ('limpia', 'limpia_contaminada', 'contaminada', 'sucia_infectada') then
    raise exception 'Falta elegir el tipo de herida' using errcode = '22023', hint = 'herida';
  end if;
  v_herida := (d ->> 'herida')::public.tipo_herida;
  -- Material usado: con material pedido, al menos un renglón palomeado.
  v_mat := coalesce(d -> 'material', '[]'::jsonb);
  if jsonb_typeof(v_mat) <> 'array' or jsonb_array_length(v_mat) > 60 then
    raise exception 'Revisa el material usado' using errcode = '22023', hint = 'material';
  end if;
  for r in select x from jsonb_array_elements(v_mat) x loop
    if jsonb_typeof(r) <> 'object' or length(btrim(coalesce(r ->> 'descripcion', ''))) not between 1 and 200
       or jsonb_typeof(r -> 'cantidad') <> 'number' or (r ->> 'cantidad')::numeric not between 0.01 and 999
       or length(coalesce(r ->> 'clave', '')) > 40 then
      raise exception 'Revisa el material usado' using errcode = '22023', hint = 'material';
    end if;
  end loop;
  if jsonb_array_length(v_mat) = 0 and exists (select from public.solicitudes_material x
                                                where x.servicio_id = v_servicio and x.cirugia_id = c.id
                                                  and x.anulada_en is null) then
    raise exception 'Falta palomear el material usado' using errcode = '22023', hint = 'material';
  end if;

  v_tope := app.cirugia_tope_cierre(c);
  v_tardio := v_tope is not null and now() > v_tope;
  update public.cirugias
     set estado = 'realizada', cerrada_en = now(), cerrada_por = v_quien, cerrada_via = p_via,
         fue_la_planeada = v_planeada,
         procedimiento_realizado_cie9 = case when v_planeada then procedimiento_planeado_cie9 else v_cie9 end,
         procedimiento_realizado_texto = case when v_planeada then procedimiento_planeado_texto else v_texto end,
         procedimiento_realizado_id = case when v_planeada then procedimiento_planeado_id else null end,
         complicaciones = v_comp, complicaciones_texto = v_comp_texto, sangrado_ml = v_sangrado,
         entrada_quirofano = v_entrada, salida_quirofano = v_salida, cirujano_id = v_cirujano,
         mayor_medico = v_mayor, mayor_marcada_por = v_quien, mayor_marcada_en = now(),
         herida = v_herida, cierre_tardio = v_tardio, cierre_clave = p_clave
   where id = c.id
  returning * into c;
  -- Lo palomeado.
  for r in select x from jsonb_array_elements(v_mat) x loop
    insert into public.cirugia_material_usado (unidad_id, servicio_id, cirugia_id, clave, descripcion, cantidad,
                                               de_solicitud, registrado_por)
    values (c.unidad_id, v_servicio, c.id, nullif(btrim(coalesce(r ->> 'clave', '')), ''), btrim(r ->> 'descripcion'),
            (r ->> 'cantidad')::numeric, coalesce((r ->> 'de_solicitud')::boolean, false), v_quien);
    n := n + 1;
  end loop;
  perform app.consumir_tokens_cierre(c.id, v_servicio);
  perform app.quirofano_cumplir_pendiente_cierre(c, v_quien, 'Cirugía cerrada en Quirófano');

  -- Piso: la Rx de control ya nació (disparador de 0139). La Hb de control, solo si pasa de 100 ml.
  select * into e from public.estancias x
   where x.id = c.estancia_id and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null;
  if e.id is not null and v_sangrado > 100 then
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, datos)
    values (e.unidad_id, e.servicio_id, e.id, 'hb_posquirurgica', 'regla', 'hbc_' || replace(c.id::text, '-', ''),
            jsonb_build_object('cirugia_id', c.id, 'sangrado_ml', v_sangrado))
    on conflict do nothing;
    v_hb := exists (select from public.pendientes x
                     where x.estancia_id = e.id and x.tipo = 'hb_posquirurgica' and x.estado = 'abierto');
  end if;
  v_rx := e.id is not null and exists (select from public.pendientes x
                                        where x.estancia_id = e.id and x.tipo = 'rx_control'
                                          and x.regla_clave = 'rxc_' || replace(c.id::text, '-', ''));
  -- El tablero de la unidad se pone al día (la programación viva no cambió).
  if p.id is not null then
    perform app.quirofano_enviar(p.unidad_id, p.sala_id, p.fecha, p.servicio_hospital_id);
  end if;
  return jsonb_build_object('cirugia_id', c.id, 'estado', c.estado, 'repetido', false, 'tardio', v_tardio,
                            'rx_control', v_rx, 'hb_control', v_hb, 'material', n,
                            'cerrada_en', c.cerrada_en);
end $$;
revoke all on function app.fn_cerrar_cirugia(uuid, jsonb, text, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_cerrar_cirugia(uuid, jsonb, text, uuid) to authenticated;

-- ── Suspender o cancelar ───────────────────────────────────────────────────────────────────────
create or replace function app.fn_suspender(p_cirugia uuid, p_tipo text, p_causa text, p_detalle text default null,
                                            p_que_falta text default null, p_via text default 'mano',
                                            p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_quien uuid := app.personal_actual();
  c public.cirugias;
  p public.programaciones_quirofano;
  s public.cirugia_suspensiones;
  v_detalle text := nullif(btrim(coalesce(p_detalle, '')), '');
  v_falta text := nullif(btrim(coalesce(p_que_falta, '')), '');
  v_antes jsonb;
  v_estado_paciente public.estado_estancia;
begin
  if p_clave is not null then
    select * into s from public.cirugia_suspensiones x where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if s.id is not null then
      return jsonb_build_object('suspension_id', s.id, 'cirugia_id', s.cirugia_id, 'tipo', s.tipo,
                                'causa', s.causa, 'causa_texto', app.causa_con_grupo(s.causa), 'repetido', true);
    end if;
  end if;
  if p_tipo is null or p_tipo not in ('suspendida', 'cancelada') then
    raise exception 'Di si se suspendió o se canceló' using errcode = '22023', hint = 'tipo';
  end if;
  if p_causa is null or not (p_causa = any (app.causas_de(p_tipo))) then
    raise exception 'Falta la causa (de la lista oficial)' using errcode = '22023', hint = 'causa';
  end if;
  if p_via is null or p_via not in ('qr', 'mano') then
    raise exception 'Vía no válida' using errcode = '22023';
  end if;
  if length(coalesce(v_detalle, '')) > 300 or length(coalesce(v_falta, '')) > 300 then
    raise exception 'La nota cabe en 300 letras' using errcode = '22023';
  end if;
  c := app.cirugia_para_cerrar(p_cirugia, v_servicio);
  p := app.programacion_viva_de(c);
  if p.id is not null then
    perform app.quirofano_candados(array[p.sala_id || '/' || p.fecha]);
    select * into p from public.programaciones_quirofano where id = p.id for update;
    v_antes := app.programacion_foto(p);
    update public.programaciones_quirofano
       set liberada_en = now(), liberada_motivo = p_tipo::public.fin_programacion
     where id = p.id
    returning * into p;
    insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, motivo,
                                             lote, por)
    values (p.unidad_id, v_servicio, p.id, p_tipo, v_antes, null, left(app.causa_con_grupo(p_causa), 300),
            gen_random_uuid(), v_quien);
  end if;
  update public.cirugias
     set estado = p_tipo::public.estado_cirugia, programacion_actual_id = null,
         veces_suspendida = veces_suspendida + case when p_tipo = 'suspendida' then 1 else 0 end
   where id = c.id
  returning * into c;
  -- El material: confirmado para esa fecha vuelve a «Solicitado» (se reconfirma al reprogramar); en
  -- una cancelada, la solicitud se anula (nada se borra).
  if p_tipo = 'suspendida' then
    update public.solicitudes_material
       set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null,
           opcion_confirmada = null
     where servicio_id = v_servicio and cirugia_id = c.id and anulada_en is null and estado = 'confirmado';
  else
    update public.solicitudes_material set anulada_en = now()
     where servicio_id = v_servicio and cirugia_id = c.id and anulada_en is null;
  end if;
  insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, tipo, grupo, causa,
                                           detalle, que_falta, registrada_por, via, clave_idempotencia)
  values (c.unidad_id, v_servicio, c.id, p.id, p_tipo, app.causa_grupo(p_causa), p_causa, v_detalle, v_falta,
          v_quien, p_via, p_clave)
  returning * into s;
  perform app.consumir_tokens_cierre(c.id, v_servicio);
  perform app.quirofano_cumplir_pendiente_cierre(c, v_quien,
    'Registrada como ' || p_tipo || ' en Quirófano: ' || app.causa_con_grupo(p_causa));
  -- Piso: sale de «Programado» a lo que diga su protocolo (y renace «Programar»). Si la causa es
  -- inherente al paciente, además queda DETENIDO (no listo) hasta rehacer lo que falte.
  if c.estancia_id is not null then
    v_estado_paciente := app.soltar_programado(c.estancia_id);
    if app.quirofano_detener_por_causa(c.estancia_id, v_servicio, p_tipo, p_causa, v_quien) is not null then
      select x.estado into v_estado_paciente from public.estancias x where x.id = c.estancia_id;
    end if;
  end if;
  return jsonb_build_object('suspension_id', s.id, 'cirugia_id', c.id, 'tipo', s.tipo, 'causa', s.causa,
                            'causa_texto', app.causa_con_grupo(s.causa), 'repetido', false,
                            'inherente', app.causa_inherente(s.causa), 'estado_paciente', v_estado_paciente);
end $$;
revoke all on function app.fn_suspender(uuid, text, text, text, text, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_suspender(uuid, text, text, text, text, text, uuid) to authenticated;

-- ── Reprogramar una suspendida (sin recapturar) ────────────────────────────────────────────────
-- La misma cirugía (diagnóstico, procedimiento, cirujano, sangre, material) vuelve a la cola y se
-- programa en el lugar elegido con app.fn_programar (todas sus reglas: jefe o suplente, protocolo de
-- Piso, tramo, nada se encima). Todo o nada.
create or replace function app.fn_reprogramar(p_cirugia uuid, p_sala uuid, p_inicio timestamptz,
                                              p_duracion_min integer, p_sin_protocolo boolean default false,
                                              p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  c public.cirugias;
  s public.cirugia_suspensiones;
  r jsonb;
begin
  if not coalesce(app.es_jefe(), false) then
    raise exception 'Solo el jefe del servicio y su suplente programan' using errcode = '42501';
  end if;
  if p_clave is not null and exists (select from public.programaciones_quirofano x
                                      where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave) then
    return app.fn_programar(p_cirugia, null, p_sala, p_inicio, p_duracion_min, null, null, null, p_sin_protocolo, p_clave);
  end if;
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = app.unidad_id() for update;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  select * into s from public.cirugia_suspensiones x
   where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.tipo = 'suspendida'
     and x.resuelta_en is null and x.anulada_en is null
   for update;
  if c.estado <> 'suspendida' or s.id is null then
    raise exception 'Esa cirugía no está suspendida' using errcode = 'P0001', hint = 'estado';
  end if;
  update public.cirugias set estado = 'en_cola' where id = c.id;
  update public.cirugia_suspensiones set resuelta_en = now() where id = s.id;
  r := app.fn_programar(c.id, null, p_sala, p_inicio, p_duracion_min, c.cirujano_id,
                        case when c.sangre_paquetes is not null
                             then jsonb_build_object('paquetes', c.sangre_paquetes, 'tipo', c.sangre_tipo) end,
                        null, p_sin_protocolo, p_clave);
  update public.cirugia_suspensiones set reprogramada_en_id = (r ->> 'programacion_id')::uuid where id = s.id;
  return r || jsonb_build_object('reprogramada', true);
end $$;
revoke all on function app.fn_reprogramar(uuid, uuid, timestamptz, integer, boolean, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_reprogramar(uuid, uuid, timestamptz, integer, boolean, uuid) to authenticated;

-- ── Pestaña «Suspendidas» ──────────────────────────────────────────────────────────────────────
-- Las suspendidas por reprogramar del servicio, con su causa, lo que falta y dónde estaban. Las de
-- Piso solo se reprograman si su protocolo sigue listo (si no, se ven con el motivo).
create or replace function app.cola_suspendidas() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  v_zona text := app.zona_horaria_unidad(v_unidad);
  r record;
  e public.estancias;
  j jsonb;
  m public.solicitudes_material;
  v_motivo text;
  out jsonb := '[]'::jsonb;
begin
  for r in
    select s.id as suspension_id, s.causa, s.grupo, s.detalle, s.que_falta, s.registrada_en,
           (select x.nombre_completo from public.personal x where x.id = s.registrada_por) as por,
           c.*, pq.sala_id as antes_sala, pq.inicio as antes_inicio, pq.duracion_min as antes_duracion,
           pa.nombre_completo as paciente_nombre, pa.nss as paciente_nss, pa.agregado as paciente_agregado,
           pa.tipo_sangre as paciente_tipo_sangre
      from public.cirugia_suspensiones s
      join public.cirugias c on c.id = s.cirugia_id and c.servicio_id = v_servicio
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.programaciones_quirofano pq on pq.id = s.programacion_id and pq.servicio_id = v_servicio
     where s.servicio_id = v_servicio and s.unidad_id = v_unidad and s.tipo = 'suspendida'
       and s.resuelta_en is null and s.anulada_en is null and c.estado = 'suspendida'
     order by s.registrada_en, s.id
  loop
    e := null;
    v_motivo := null;
    if r.estancia_id is not null then
      select * into e from public.estancias x
       where x.id = r.estancia_id and x.servicio_id = v_servicio;
      if e.egreso_en is not null or e.invalidada_en is not null then
        v_motivo := 'Ya salió del censo';
      else
        j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
        if e.estado <> 'listo_para_programar' or not coalesce((j ->> 'listo')::boolean, false) then
          v_motivo := coalesce('Todavía no está listo para programar: '
                               || (select string_agg(x ->> 'texto', '; ') from jsonb_array_elements(j -> 'motivos') x),
                               'Todavía no está listo para programar');
        end if;
      end if;
    end if;
    select * into m from public.solicitudes_material x
     where x.servicio_id = v_servicio and x.cirugia_id = r.id and x.anulada_en is null;
    out := out || jsonb_build_object(
      'cirugia_id', r.id, 'suspension_id', r.suspension_id, 'version', r.version,
      'origen', case when r.estancia_id is not null then 'piso' else 'externa' end,
      'estancia_id', r.estancia_id,
      'paciente', r.paciente_nombre, 'nss', r.paciente_nss, 'agregado', r.paciente_agregado,
      'edad', app.quirofano_edad(r.paciente_id, app.hoy_de_la_unidad(v_unidad), e.edad_al_ingreso),
      'cama', e.cama, 'dias_estancia', case when e.id is not null then app.dias_estancia(e) end,
      'diagnostico', coalesce(nullif(btrim(r.diagnostico_texto), ''),
                              (select d.descripcion from public.cat_diagnosticos d where d.cie10 = r.diagnostico_cie10), ''),
      'diagnostico_cie10', coalesce(r.diagnostico_cie10, ''),
      'procedimiento', coalesce(nullif(btrim(r.procedimiento_planeado_texto), ''),
                                (select x.descripcion from public.cat_cie9 x where x.codigo = r.procedimiento_planeado_cie9), ''),
      'procedimiento_cie9', coalesce(r.procedimiento_planeado_cie9, ''),
      'cirujano', coalesce((select x.nombre_completo from public.personal x where x.id = r.cirujano_id), ''),
      'material', case when m.id is not null then jsonb_build_object('nombre', m.nombre, 'estado', m.estado) end,
      'sangre', case when r.sangre_paquetes is not null
                     then jsonb_build_object('paquetes', r.sangre_paquetes, 'tipo', r.sangre_tipo) end,
      'tipo_sangre', r.paciente_tipo_sangre,
      'duracion_min', r.antes_duracion,
      'suspension', jsonb_build_object(
        'fecha', app.fecha_local(r.registrada_en, v_zona),
        'lugar', case when r.antes_inicio is not null then
                   coalesce((select x.nombre from public.salas x where x.id = r.antes_sala), '') || ' · '
                   || app.fecha_dia_mes(app.fecha_local(r.antes_inicio, v_zona)) || ' · '
                   || to_char(r.antes_inicio at time zone v_zona, 'HH24:MI') else '' end,
        'grupo', r.grupo, 'causa', r.causa, 'causa_texto', app.causa_con_grupo(r.causa),
        'inherente', app.causa_inherente(r.causa),
        'detalle', r.detalle, 'que_falta', r.que_falta, 'por', r.por,
        'reprogramable', v_motivo is null, 'motivo', v_motivo));
  end loop;
  return out;
end $$;
revoke all on function app.cola_suspendidas() from public, anon, authenticated, service_role;
grant execute on function app.cola_suspendidas() to authenticated;

-- ── «Sin cierre registrado» (la lista del jefe) ────────────────────────────────────────────────
-- Programadas cuyo fin pasó hace más del tope (o urgencias con la solicitud), sin cierre ni
-- suspensión. Se calcula al leer: nada la marca, nunca se inventa una hora.
create or replace function app.sin_cierre_registrado() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  v_horas integer := app.quirofano_sin_cierre_horas(v_servicio);
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'cirugia_id', c.id, 'origen', c.origen, 'paciente', pa.nombre_completo,
             'procedimiento', coalesce(nullif(btrim(c.procedimiento_planeado_texto), ''),
                                       (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_planeado_cie9), ''),
             'sala', (select x.nombre from public.salas x where x.id = p.sala_id),
             'fecha', p.fecha, 'inicio', coalesce(p.inicio, c.solicitada_en), 'fin', p.fin,
             'tope', coalesce(p.fin, c.solicitada_en) + make_interval(hours => v_horas))
             order by coalesce(p.fin, c.solicitada_en), c.id), '[]')
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.programaciones_quirofano p
        on p.cirugia_id = c.id and p.servicio_id = c.servicio_id and p.liberada_en is null
     where c.servicio_id = v_servicio and c.unidad_id = v_unidad
       and (c.estado = 'programada' or (c.origen = 'urgencia' and c.estado = 'en_cola'))
       and coalesce(p.fin, case when c.origen = 'urgencia' then c.solicitada_en end)
           + make_interval(hours => v_horas) < now());
end $$;
revoke all on function app.sin_cierre_registrado() from public, anon, authenticated, service_role;
grant execute on function app.sin_cierre_registrado() to authenticated;
