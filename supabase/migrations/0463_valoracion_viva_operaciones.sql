-- 0463 · La valoración que no se suelta: las operaciones.
--
--  1. app.fn_capturar_valoracion (misma firma que 0450): «no apto» YA NO cierra la madre. Anota quién
--     valoró (el dueño), marca contestada la solicitud vigente y, si el paciente no tenía madre
--     abierta (llegó con la valoración, ingreso), la abre: el no apto nunca se pierde.
--  2. app.fn_valoracion_no_apta: el embudo «¿Cómo salió? → ¿Por qué no es apto? → ¿Qué sigue? → ¿Qué
--     pidió?» en una sola operación. Las reglas las aplica la base:
--       · VPA: siempre la revalora Anestesiología (no existe «pasa a otro servicio»).
--       · VPO «pasa a otro servicio»: si es Cardiología, la valoración pasa a ser del cardiólogo y ya
--         no vuelve a interna. Cualquier otro servicio (neumología, nefrología, geriatría…) no da la
--         VPO: nace la interconsulta hija y la valoración regresa a su dueño cuando conteste.
--       · «No es candidato a cirugía»: se captura y queda a decisión de la jefatura (entrega 5).
--  3. app.fn_contestar_interconsulta: «¿Qué contestó Neumología?» de una interconsulta del hilo: sin
--     pendientes (por su parte se puede operar: sus recomendaciones se conservan), pidió algo y vuelve
--     a valorar, o pidió algo más y no vuelve. Lo que pide nace colgado de ella (nietos).
--  4. app.fn_agregar_pedido: «Agregar algo que pidieron» y «Todavía no está en condiciones».
--  5. app.fn_deshacer_vuelta: 10 minutos, quien la capturó o el jefe. Anula la respuesta (y la
--     valoración), cancela los hijos que nacieron con ella y siguen por pedir, deja los ya pedidos
--     (y dice cuáles) y el nodo vuelve a «Revisar si ya valoró».
--
-- Todo con el servicio y la persona de la sesión (app.exigir_captura en la primera línea); los ids
-- que llegan se buscan solo dentro de ese servicio. Los médicos de base no contestan valoraciones
-- (asignan): app.exigir_quien_completa.

-- ── Interna: lo que pidió, como pendientes con su formato ─────────────────────────
-- p_pedidos: [{que, texto, estudio?, formato?, valora?}]. Devuelve [{id, tipo, descripcion, nuevo}].
create or replace function app.hilo_crear_pedidos(
  e public.estancias, m public.pendientes, p_padre uuid, p_vuelta uuid, p_por text, p_pedidos jsonb
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  it jsonb;
  v_que text;
  v_txt text;
  v_tipo public.tipo_pendiente;
  v_desc text;
  v_datos jsonb;
  v_formato text;
  v_previo uuid;
  h public.pendientes;
  salida jsonb := '[]'::jsonb;
begin
  if p_pedidos is null or jsonb_typeof(p_pedidos) <> 'array' or jsonb_array_length(p_pedidos) > 12 then
    raise exception 'Lo que pidió llegó mal formado' using errcode = '22023';
  end if;
  for it in select x from jsonb_array_elements(p_pedidos) x loop
    if jsonb_typeof(it) <> 'object' then
      raise exception 'Lo que pidió llegó mal formado' using errcode = '22023';
    end if;
    v_que := it ->> 'que';
    v_txt := left(nullif(regexp_replace(trim(coalesce(it ->> 'texto', '')), '\s+', ' ', 'g'), ''), 200);
    v_datos := jsonb_build_object('para', m.tipo::text);
    v_desc := v_txt;
    if v_que in ('laboratorios', 'interconsulta', 'otra_unidad', 'indicaciones', 'otro')
       and v_txt is null then
      raise exception '%', case v_que when 'laboratorios' then 'Escribe qué laboratorios'
                                     when 'interconsulta' then 'Escribe a qué servicio'
                                     when 'otra_unidad' then 'Escribe qué se pide a otra unidad'
                                     when 'indicaciones' then 'Escribe qué indicaciones'
                                     else 'Escribe qué pidió' end
        using errcode = '22023';
    end if;
    case v_que
      when 'laboratorios' then v_tipo := 'lab_especial';
      when 'interconsulta' then v_tipo := 'interconsulta';
      when 'otra_unidad' then v_tipo := 'otra_unidad';
      when 'indicaciones' then
        v_tipo := 'otro';
        v_desc := left('Actualizar indicaciones: ' || v_txt, 300);
      when 'otro' then v_tipo := 'otro';
      when 'esperar' then
        v_tipo := 'en_condiciones';
        v_desc := 'Revisar si ya está en condiciones';
      when 'estudio' then
        case coalesce(it ->> 'estudio', 'especial')
          when 'eco' then
            -- Ecocardiograma: 4-30-200 a electrodiagnóstico, de fábrica (decisión 6).
            v_tipo := 'estudio_gabinete';
            v_desc := 'Ecocardiograma';
            v_datos := v_datos || jsonb_build_object('formato', 'servicios', 'servicio', 'Electrodiagnóstico');
          when 'rx' then
            v_tipo := 'rx_control';
            v_desc := coalesce(v_txt, 'Radiografía');
          when 'especial' then
            if v_txt is null then
              raise exception 'Escribe qué estudio' using errcode = '22023';
            end if;
            -- Los demás estudios especiales: el usuario elige 4-30-200 o 4-30-8 (otra unidad).
            v_formato := coalesce(it ->> 'formato', 'servicios');
            if v_formato not in ('servicios', 'referencia') then
              raise exception 'Elige con qué formato se pide el estudio' using errcode = '22023';
            end if;
            v_tipo := 'estudio_gabinete';
            v_datos := v_datos || jsonb_build_object('formato', v_formato);
          else
            raise exception 'No se entendió qué estudio' using errcode = '22023';
        end case;
      else
        raise exception 'No se entendió lo que pidió' using errcode = '22023';
    end case;
    if coalesce((it ->> 'valora')::boolean, false) then
      v_datos := v_datos || jsonb_build_object('valora', true);
    end if;
    -- ¿Ya estaba abierto (mismo tipo y texto)? Entonces cuelga el que hay: no nace otro.
    select x.id into v_previo from public.pendientes x
     where x.estancia_id = e.id and x.tipo = v_tipo and x.estado = 'abierto'
       and coalesce(lower(trim(x.descripcion)), '') = coalesce(lower(trim(v_desc)), '')
     limit 1;
    h := app.crear_pendiente_manual(e.id, v_tipo, v_desc, v_datos);
    insert into public.valoracion_pedidos
      (unidad_id, servicio_id, estancia_id, tipo, madre_id, padre_id, hijo_id, vuelta_id, pedido_por, creado_por)
    values (e.unidad_id, e.servicio_id, e.id, m.tipo::text::public.tipo_valoracion, m.id, p_padre, h.id, p_vuelta,
            p_por, app.personal_actual())
    on conflict do nothing;
    salida := salida || jsonb_build_object('id', h.id, 'tipo', h.tipo, 'descripcion', h.descripcion,
                                           'nuevo', v_previo is null);
  end loop;
  return salida;
end $$;

-- Lo que devuelven las respuestas.
create or replace function app.hilo_respuesta(u public.valoracion_vueltas, p_hijos jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'vuelta_id', u.id, 'valoracion_id', u.valoracion_id, 'madre_id', u.madre_id, 'nodo_id', u.nodo_id,
    'fase', (select app.hilo_fase(m) from public.pendientes m where m.id = u.madre_id),
    'dueno', app.hilo_dueno(u.estancia_id, u.tipo), 'hijos', coalesce(p_hijos, '[]'::jsonb))
$$;

-- Marca contestada la solicitud vigente de un nodo (si la hay) y la devuelve.
create or replace function app.hilo_contestar_solicitud(p_nodo uuid) returns public.pendiente_solicitudes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s public.pendiente_solicitudes := app.solicitud_vigente(p_nodo);
begin
  if s.id is not null then
    update public.pendiente_solicitudes set contestada_en = now(), contestada_por = app.personal_actual()
     where id = s.id returning * into s;
  end if;
  return s;
end $$;

-- ── 1. Capturar (apto, con recomendaciones, o no apto sin embudo) ─────────────────
create or replace function app.fn_capturar_valoracion(
  p_estancia uuid, p_tipo public.tipo_valoracion, p_resultado public.resultado_valoracion,
  p_fecha date default null, p_riesgo text default null, p_nota text default null,
  p_clave_idempotencia uuid default null)
returns public.valoraciones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v public.valoraciones;
  m public.pendientes;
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

-- ── 2. No apto con el embudo ──────────────────────────────────────────────────
create or replace function app.fn_valoracion_no_apta(
  p_pendiente uuid, p_motivo text, p_siguiente text, p_pasa_a text default null,
  p_pedidos jsonb default '[]'::jsonb, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  m public.pendientes;
  e public.estancias;
  u public.valoracion_vueltas;
  s public.pendiente_solicitudes;
  v public.valoraciones;
  v_tipo public.tipo_valoracion;
  v_dueno text;
  v_motivo text := nullif(trim(regexp_replace(coalesce(p_motivo, ''), '\r\n?', E'\n', 'g')), '');
  v_siguiente text := p_siguiente;
  v_pasa text;
  v_otro text := left(nullif(regexp_replace(trim(coalesce(p_pasa_a, '')), '\s+', ' ', 'g'), ''), 80);
  v_pedidos jsonb := coalesce(p_pedidos, '[]'::jsonb);
  v_hijos jsonb := '[]'::jsonb;
begin
  perform app.exigir_quien_completa();
  if p_clave is not null then
    select * into u from public.valoracion_vueltas x where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if u.id is not null then
      if u.nodo_id <> p_pendiente then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return app.hilo_respuesta(u, '[]'::jsonb) || jsonb_build_object('repetida', true);
    end if;
  end if;
  select x.* into m from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if m.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(m.estancia_id);
  select * into m from public.pendientes where id = m.id for update;
  if m.tipo not in ('vpo', 'vpa') then
    raise exception 'Ese pendiente no es una valoración' using errcode = '22023';
  end if;
  if m.estado <> 'abierto' then
    raise exception 'Esa valoración ya se cerró' using errcode = 'P0001';
  end if;
  if v_motivo is null then
    raise exception 'Escribe por qué no es apto' using errcode = '22023';
  end if;
  if length(v_motivo) > 500 then
    raise exception 'El motivo cabe en 500 letras' using errcode = '22023';
  end if;
  if v_siguiente is null or v_siguiente not in ('revalora', 'pasa_a_otro_servicio', 'no_candidato') then
    raise exception 'Elige qué sigue' using errcode = '22023';
  end if;
  if jsonb_typeof(v_pedidos) <> 'array' then
    raise exception 'Lo que pidió llegó mal formado' using errcode = '22023';
  end if;
  v_tipo := m.tipo::text::public.tipo_valoracion;
  v_dueno := app.hilo_dueno(e.id, v_tipo);
  if v_siguiente = 'pasa_a_otro_servicio' then
    if v_tipo = 'vpa' then
      raise exception 'La valoración preanestésica siempre la revalora Anestesiología: lo que pida va como interconsulta'
        using errcode = '22023';
    end if;
    if v_otro is null then
      raise exception 'Elige a qué servicio' using errcode = '22023';
    end if;
    if translate(lower(v_otro), 'áéíóú', 'aeiou') like 'cardiolog%' then
      if v_dueno = 'Cardiología' then
        raise exception 'La valoración ya es de Cardiología' using errcode = '22023';
      end if;
      -- Solo medicina interna o cardiología dan la VPO: pasa al cardiólogo y ya no vuelve a interna.
      v_pasa := 'Cardiología';
    else
      -- Otro servicio: pide sus cosas y deja sus recomendaciones; la valoración regresa a su dueño.
      v_siguiente := 'revalora';
      v_pedidos := v_pedidos || jsonb_build_array(
        jsonb_build_object('que', 'interconsulta', 'texto', v_otro, 'valora', true));
    end if;
  elsif v_otro is not null then
    raise exception 'Solo «Pidió valoración por otro servicio» lleva servicio' using errcode = '22023';
  end if;
  if v_siguiente = 'revalora' and jsonb_array_length(v_pedidos) = 0 then
    raise exception 'Marca lo que pidió' using errcode = '22023';
  end if;
  if v_siguiente = 'no_candidato' then
    v_pedidos := '[]'::jsonb;
  end if;
  insert into public.valoraciones
    (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha, nota, capturado_por, valoro)
  values (e.unidad_id, e.servicio_id, e.id, v_tipo, 'no_apto',
          app.fecha_local(now(), app.zona_horaria_servicio(v_servicio)), v_motivo, app.personal_actual(), v_dueno)
  returning * into v;
  s := app.hilo_contestar_solicitud(m.id);
  insert into public.valoracion_vueltas
    (unidad_id, servicio_id, estancia_id, tipo, madre_id, nodo_id, valoracion_id, solicitud_id, quien, respuesta,
     motivo, siguiente, pasa_a, clave_idempotencia, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, v_tipo, m.id, m.id, v.id, s.id, v_dueno, 'no_apto', v_motivo,
          v_siguiente, v_pasa, p_clave, app.personal_actual())
  returning * into u;
  if v_siguiente = 'revalora' then
    v_hijos := app.hilo_crear_pedidos(e, m, m.id, u.id, v_dueno, v_pedidos);
  end if;
  perform app.recalcular_estado(e.id);
  perform app.hilo_anotar_pelota(m.id);
  return app.hilo_respuesta(u, v_hijos) || jsonb_build_object('repetida', false);
end $$;

-- ── 3. ¿Qué contestó la interconsulta? ──────────────────────────────────────────
create or replace function app.fn_contestar_interconsulta(
  p_pendiente uuid, p_respuesta text, p_texto text default null, p_pedidos jsonb default '[]'::jsonb,
  p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  i public.pendientes;
  m public.pendientes;
  e public.estancias;
  pd public.valoracion_pedidos;
  u public.valoracion_vueltas;
  s public.pendiente_solicitudes;
  v_texto text := nullif(trim(regexp_replace(coalesce(p_texto, ''), '\r\n?', E'\n', 'g')), '');
  v_pedidos jsonb := coalesce(p_pedidos, '[]'::jsonb);
  v_hijos jsonb := '[]'::jsonb;
  v_quien text;
  r uuid;
begin
  perform app.exigir_quien_completa();
  if p_clave is not null then
    select * into u from public.valoracion_vueltas x where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if u.id is not null then
      if u.nodo_id <> p_pendiente then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return app.hilo_respuesta(u, '[]'::jsonb) || jsonb_build_object('repetida', true);
    end if;
  end if;
  select x.* into i from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if i.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(i.estancia_id);
  select * into i from public.pendientes where id = i.id for update;
  if i.tipo <> 'interconsulta' then
    raise exception 'Ese pendiente no es una interconsulta' using errcode = '22023';
  end if;
  if i.estado <> 'abierto' then
    raise exception 'Esa interconsulta ya se cerró' using errcode = 'P0001';
  end if;
  select * into pd from public.valoracion_pedidos x
   where x.hijo_id = i.id and x.servicio_id = v_servicio and x.retirado_en is null
   order by x.creado_en, x.id limit 1;
  if pd.id is null then
    raise exception 'Esa interconsulta no es de una valoración: ciérrala con «Ya está»' using errcode = '22023';
  end if;
  select * into m from public.pendientes where id = pd.madre_id;
  if p_respuesta is null or p_respuesta not in ('sin_pendientes', 'pidio_y_vuelve', 'pidio_y_no_vuelve') then
    raise exception 'Elige qué contestó' using errcode = '22023';
  end if;
  if p_respuesta = 'sin_pendientes' and v_texto is null then
    raise exception 'Escribe lo que dijo' using errcode = '22023';
  end if;
  if length(v_texto) > 500 then
    raise exception 'El texto cabe en 500 letras' using errcode = '22023';
  end if;
  if p_respuesta <> 'sin_pendientes' and (jsonb_typeof(v_pedidos) <> 'array' or jsonb_array_length(v_pedidos) = 0) then
    raise exception 'Marca lo que pidió' using errcode = '22023';
  end if;
  v_quien := app.hilo_quien(i);
  s := app.hilo_contestar_solicitud(i.id);
  insert into public.valoracion_vueltas
    (unidad_id, servicio_id, estancia_id, tipo, madre_id, nodo_id, solicitud_id, quien, respuesta, motivo,
     clave_idempotencia, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, pd.tipo, pd.madre_id, i.id, s.id, v_quien, p_respuesta, v_texto,
          p_clave, app.personal_actual())
  returning * into u;
  if p_respuesta <> 'sin_pendientes' then
    v_hijos := app.hilo_crear_pedidos(e, m, i.id, u.id, v_quien, v_pedidos);
  end if;
  if p_respuesta in ('sin_pendientes', 'pidio_y_no_vuelve') then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = left(case p_respuesta when 'sin_pendientes' then 'Por su parte se puede operar: ' || v_texto
                                               else 'Contestó; pidió algo más' end, 300)
     where id = i.id;
  end if;
  perform app.recalcular_estado(e.id);
  for r in select distinct x.madre_id from public.valoracion_pedidos x where x.hijo_id = i.id and x.retirado_en is null loop
    perform app.hilo_anotar_pelota(r);
  end loop;
  return app.hilo_respuesta(u, v_hijos) || jsonb_build_object('repetida', false);
end $$;

-- ── 4. Agregar algo que pidieron (también «Todavía no está en condiciones») ─────
create or replace function app.fn_agregar_pedido(p_nodo uuid, p_pedidos jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  n public.pendientes;
  m public.pendientes;
  e public.estancias;
  pd public.valoracion_pedidos;
  v_hijos jsonb;
begin
  select x.* into n from public.pendientes x where x.id = p_nodo and x.servicio_id = v_servicio;
  if n.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(n.estancia_id);
  select * into n from public.pendientes where id = n.id for update;
  if n.estado <> 'abierto' then
    raise exception 'Ese pendiente ya se cerró' using errcode = 'P0001';
  end if;
  if n.tipo in ('vpo', 'vpa') then
    m := n;
  elsif n.tipo = 'interconsulta' then
    select * into pd from public.valoracion_pedidos x
     where x.hijo_id = n.id and x.servicio_id = v_servicio and x.retirado_en is null
     order by x.creado_en, x.id limit 1;
    if pd.id is null then
      raise exception 'Esa interconsulta no es de una valoración' using errcode = '22023';
    end if;
    select * into m from public.pendientes where id = pd.madre_id;
  else
    raise exception 'Solo una valoración o su interconsulta piden cosas' using errcode = '22023';
  end if;
  if coalesce(jsonb_array_length(p_pedidos), 0) = 0 then
    raise exception 'Marca lo que pidió' using errcode = '22023';
  end if;
  v_hijos := app.hilo_crear_pedidos(e, m, n.id, null, app.hilo_quien(n), p_pedidos);
  perform app.recalcular_estado(e.id);
  perform app.hilo_anotar_pelota(m.id);
  return jsonb_build_object('hijos', v_hijos,
                            'fase', (select app.hilo_fase(x) from public.pendientes x where x.id = m.id));
end $$;

-- ── 5. Deshacer una respuesta ────────────────────────────────────────────────────
create or replace function app.fn_deshacer_vuelta(p_vuelta uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  u public.valoracion_vueltas;
  e public.estancias;
  n public.pendientes;
  n2 public.pendientes;
  h public.pendientes;
  pd public.valoracion_pedidos;
  s0 public.pendiente_solicitudes;
  cancelados jsonb := '[]'::jsonb;
  quedan jsonb := '[]'::jsonb;
  r uuid;
begin
  select * into u from public.valoracion_vueltas x where x.id = p_vuelta and x.servicio_id = v_servicio;
  if u.id is null then
    raise exception 'Respuesta no encontrada' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(u.estancia_id);
  select * into u from public.valoracion_vueltas where id = u.id for update;
  if u.anulada_en is not null then
    return jsonb_build_object('repetida', true, 'cancelados', '[]'::jsonb, 'quedan', '[]'::jsonb);
  end if;
  if u.creado_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien la capturó (o el jefe) puede deshacerla' using errcode = '42501';
  end if;
  if u.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer' using errcode = 'P0001';
  end if;
  update public.valoracion_vueltas
     set anulada_en = now(), anulada_por = app.personal_actual(), anulada_motivo = 'Se deshizo'
   where id = u.id;
  if u.valoracion_id is not null then
    update public.valoraciones set anulado_en = now(), anulado_motivo = 'Se deshizo'
     where id = u.valoracion_id and anulado_en is null;
  end if;
  -- Lo que pidió: se retira; lo que nació con ella y sigue por pedir se cancela; lo ya pedido queda.
  for pd in select * from public.valoracion_pedidos x where x.vuelta_id = u.id and x.retirado_en is null
             order by x.creado_en, x.id loop
    update public.valoracion_pedidos set retirado_en = now(), retirado_por = app.personal_actual() where id = pd.id;
    select * into h from public.pendientes where id = pd.hijo_id for update;
    if h.estado = 'abierto' and h.creado_en >= u.creado_en
       and (app.solicitud_vigente(h.id)).id is null
       and not exists (select from public.valoracion_pedidos y where y.hijo_id = h.id and y.retirado_en is null) then
      update public.pendientes
         set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'anulado', cierre_nota = 'Se deshizo la respuesta que lo pidió'
       where id = h.id;
      cancelados := cancelados || to_jsonb(coalesce(h.descripcion, h.tipo::text));
    elsif h.estado = 'abierto' then
      quedan := quedan || to_jsonb(coalesce(h.descripcion, h.tipo::text));
    end if;
  end loop;
  -- El nodo vuelve a «Revisar si ya valoró / contestó»: si esta respuesta lo cerró, se reabre (con su
  -- antigüedad) y lo que colgaba de él pasa al reabierto; su solicitud vuelve a estar vigente (una
  -- copia: la contestada no se toca).
  select * into n from public.pendientes where id = u.nodo_id for update;
  n2 := n;
  if n.estado <> 'abierto' then
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos,
                                   creado_por)
    values (n.unidad_id, n.servicio_id, n.estancia_id, n.tipo, n.descripcion, 'cadena', n.id,
            n.datos || jsonb_build_object('deshace', n.id), app.personal_actual())
    on conflict do nothing
    returning * into n2;
    if n2.id is null then
      raise exception 'Ya hay otra interconsulta igual abierta; corrige desde la ficha' using errcode = 'P0001';
    end if;
    for pd in select * from public.valoracion_pedidos x
               where (x.hijo_id = n.id or x.padre_id = n.id) and x.retirado_en is null loop
      update public.valoracion_pedidos set retirado_en = now(), retirado_por = app.personal_actual() where id = pd.id;
      insert into public.valoracion_pedidos
        (unidad_id, servicio_id, estancia_id, tipo, madre_id, padre_id, hijo_id, vuelta_id, pedido_por, creado_por)
      values (pd.unidad_id, pd.servicio_id, pd.estancia_id, pd.tipo, pd.madre_id,
              case when pd.padre_id = n.id then n2.id else pd.padre_id end,
              case when pd.hijo_id = n.id then n2.id else pd.hijo_id end,
              pd.vuelta_id, pd.pedido_por, app.personal_actual())
      on conflict do nothing;
    end loop;
  end if;
  if u.solicitud_id is not null and (app.solicitud_vigente(n2.id)).id is null then
    select * into s0 from public.pendiente_solicitudes where id = u.solicitud_id;
    insert into public.pendiente_solicitudes
      (unidad_id, servicio_id, pendiente_id, estancia_id, modo, formato_emitido_id, folio, desde, heredada_de,
       registrada_por)
    values (s0.unidad_id, s0.servicio_id, n2.id, s0.estancia_id, s0.modo, s0.formato_emitido_id, s0.folio, s0.desde,
            s0.id, s0.registrada_por);
  end if;
  perform app.recalcular_estado(e.id);
  for r in select u.madre_id
           union select x.madre_id from public.valoracion_pedidos x where x.hijo_id = n2.id and x.retirado_en is null loop
    perform app.hilo_anotar_pelota(r);
  end loop;
  return jsonb_build_object('repetida', false, 'nodo_id', n2.id, 'cancelados', cancelados, 'quedan', quedan);
end $$;

-- ── 6. Anular o deshacer un «No apto» cuando vale uno anterior ──────────────────
-- Si al anular el «No apto» la vigente vuelve a ser apta (había una anterior), la madre que seguía
-- abierta para la revaloración ya no tiene objeto: se cierra con esa nota. Si no queda ninguna
-- vigente, fn_anular_valoracion/fn_deshacer_valoracion la reabren como siempre.
create or replace function app.valoracion_anulada_no_apto() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app.censo_valoracion_vigente(new.estancia_id, new.tipo) ->> 'resultado' in ('apto', 'apto_con_recomendaciones') then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Se anuló el «No apto»: vale la valoración anterior'
     where estancia_id = new.estancia_id and servicio_id = new.servicio_id and tipo::text = new.tipo::text
       and estado = 'abierto';
  end if;
  return null;
end $$;
create trigger anulada_no_apto after update of anulado_en on public.valoraciones
  for each row when (old.anulado_en is null and new.anulado_en is not null and new.resultado = 'no_apto')
  execute function app.valoracion_anulada_no_apto();
revoke all on function app.valoracion_anulada_no_apto() from public, anon, authenticated, service_role;

-- ── Privilegios ─────────────────────────────────────────────────────────────────
revoke all on function app.hilo_crear_pedidos(public.estancias, public.pendientes, uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function app.hilo_respuesta(public.valoracion_vueltas, jsonb) from public, anon, authenticated, service_role;
revoke all on function app.hilo_contestar_solicitud(uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_valoracion_no_apta(uuid, text, text, text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_valoracion_no_apta(uuid, text, text, text, jsonb, uuid) to authenticated;
revoke all on function app.fn_contestar_interconsulta(uuid, text, text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_contestar_interconsulta(uuid, text, text, jsonb, uuid) to authenticated;
revoke all on function app.fn_agregar_pedido(uuid, jsonb) from public, anon, service_role;
grant execute on function app.fn_agregar_pedido(uuid, jsonb) to authenticated;
revoke all on function app.fn_deshacer_vuelta(uuid) from public, anon, service_role;
grant execute on function app.fn_deshacer_vuelta(uuid) to authenticated;
