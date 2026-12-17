-- 0980 · Quirófano: el material de osteosíntesis se puede pedir AL PROGRAMAR (regla nueva del jefe,
-- 16-dic; sustituye la del 10-dic «se elige y se pide antes de programar»; quirofano-servicio.md §6 bis).
--
-- «necesito que al programar al paciente me dé la opción de agregar material de osteosíntesis, ya sea
-- desde piso o desde el tablero de programación… sale en el tablero que este paciente no ocupa
-- material de osteosíntesis. Pero si… en ese momento quiero agregarle un material, no me debe
-- bloquear.» (Ángel, 16-dic)
--
-- 1. public.solicitudes_material.clave_idempotencia (única por servicio): la clave de la función nueva.
-- 2. app.fn_pedir_material_simple(estancia, material, clave) → {solicitud_id, estado, nombre}: el jefe
--    o su suplente pide el material de un paciente de Piso desde Quirófano (hoja de programar, o el
--    detalle de un «Detenido · Falta pedir el material»). En una transacción:
--      · la estancia queda «¿Requiere material? Sí» (estancias.requiere_material, como 0968, con su
--        cuándo y su quién). No se llama a app.fn_contestar_material: con Sí haría nacer un pendiente
--        `material_osteosintesis` que en el mismo instante habría que dar por pedido;
--      · nace la solicitud viva (origen piso, «Solicitado», nombre = el texto o «Material a medida») o,
--        si ya hay una viva de ese paciente, se le cambia el nombre (si estaba confirmada o «sin
--        existencia», vuelve a «Solicitado»: el proveedor confirma lo nuevo);
--      · el pendiente `material_osteosintesis` abierto de la estancia (el «Sí» de Piso sin vale) se da por
--        solicitado con el mecanismo de siempre: su solicitud «sin imprimir» (app.registrar_solicitud,
--        0401) y el disparador de 0642 lo cierra «Hecho · Material solicitado» a nombre de quien pidió;
--      · las cirugías vivas del paciente (en cola o programada) quedan «requiere material»; si ya está
--        programado, la solicitud se liga a su cirugía.
--    Idempotente por p_clave. No hay «No» que borre un pedido (anular no es parte de este encargo).
-- 3. app.material_de_estancia(e): misma firma y mismo `requiere`/`solicitado` que leen fn_programar,
--    cola_piso y fn_marcar_material; agrega `contestado` (la pregunta de Piso tiene respuesta) y
--    `respuesta` (estancias.requiere_material: true = Sí, false = No, null = sin contestar).
-- 4. app.cola_piso(): mismo cuerpo de 0942 más `material_respuesta` (para «No requiere» o «Sin
--    contestar» en la hoja de programar). La cola de consulta externa no cambia.
--
-- Varias unidades: sin tablas nuevas. La función toma el servicio de la sesión en su primera línea
-- (app.exigir_captura) y la unidad de Quirófano de la sesión; exige jefe o suplente
-- (app.quirofano_exigir_programar) y busca la estancia, las solicitudes, el pendiente y las cirugías
-- dentro de ese servicio. Ningún parámetro trae unidad ni servicio.

-- ── 1. Clave de idempotencia de la solicitud ────────────────────────────────────────────────────
alter table public.solicitudes_material add column clave_idempotencia uuid;
create unique index solicitudes_material_clave on public.solicitudes_material (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
comment on column public.solicitudes_material.clave_idempotencia is
  'Clave de quien la pidió con app.fn_pedir_material_simple (0980): repetir la llamada no duplica. Única por servicio.';

-- ── 2. Pedir el material desde Quirófano ────────────────────────────────────────────────────────
create or replace function app.fn_pedir_material_simple(p_estancia uuid, p_material text, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_yo uuid := app.personal_actual();
  v_nombre text := coalesce(
    left(nullif(regexp_replace(btrim(coalesce(p_material, '')), '\s+', ' ', 'g'), ''), 200), 'Material a medida');
  e public.estancias;
  m public.solicitudes_material;
  p public.pendientes;
  c public.cirugias;
begin
  perform app.quirofano_exigir_programar(v_unidad);
  if p_clave is not null then
    select * into m from public.solicitudes_material x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if m.id is not null then
      return jsonb_build_object('solicitud_id', m.id, 'estado', m.estado, 'nombre', m.nombre, 'repetido', true);
    end if;
  end if;
  select * into e from public.estancias x
   where x.id = p_estancia and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null
   for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;

  -- «¿Requiere material de osteosíntesis?» Sí (0968), con su cuándo y su quién.
  if e.requiere_material is distinct from true then
    update public.estancias
       set requiere_material = true, requiere_material_en = now(), requiere_material_por = v_yo
     where id = e.id;
  end if;

  -- El «Sí» de Piso sin vale: su pendiente abierto se da por solicitado (0642 lo cierra).
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = 'material_osteosintesis'
     and x.estado = 'abierto'
   order by x.creado_en desc, x.id
   limit 1
   for update;
  if p.id is not null then
    perform app.registrar_solicitud(p, 'sin_imprimir', null, null, null);
  end if;

  -- La cirugía viva del paciente (programada primero), si ya existe.
  select * into c from public.cirugias x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado in ('en_cola', 'programada')
   order by (x.estado = 'programada') desc, x.creado_en, x.id
   limit 1;
  update public.cirugias set requiere_material = true
   where estancia_id = e.id and servicio_id = v_servicio and estado in ('en_cola', 'programada')
     and requiere_material is distinct from true;

  -- La solicitud viva del paciente: la de su cirugía viva o la que espera cirugía.
  select * into m from public.solicitudes_material x
   where x.servicio_id = v_servicio and x.anulada_en is null
     and ((c.id is not null and x.cirugia_id = c.id) or (x.estancia_id = e.id and x.cirugia_id is null))
   order by (x.cirugia_id is not null) desc, x.creado_en desc, x.id
   limit 1
   for update;
  if m.id is null then
    insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, pendiente_id,
                                             nombre, estado, solicitada_por, clave_idempotencia)
    values (e.unidad_id, v_servicio, 'piso', case when c.estado = 'programada' then c.id end, e.id, p.id,
            v_nombre, 'solicitado', v_yo, p_clave)
    returning * into m;
  elsif m.nombre is distinct from v_nombre then
    -- Otro material: vuelve a «Solicitado» (el proveedor confirma lo nuevo).
    update public.solicitudes_material
       set nombre = v_nombre, estado = 'solicitado', confirmada_por = null, confirmada_en = null,
           confirmada_via = null, opcion_confirmada = null,
           cirugia_id = coalesce(cirugia_id, case when c.estado = 'programada' then c.id end),
           clave_idempotencia = coalesce(p_clave, clave_idempotencia)
     where id = m.id
    returning * into m;
  elsif m.cirugia_id is null and c.estado = 'programada' then
    update public.solicitudes_material set cirugia_id = c.id where id = m.id returning * into m;
  end if;
  return jsonb_build_object('solicitud_id', m.id, 'estado', m.estado, 'nombre', m.nombre, 'repetido', false);
end $$;
revoke all on function app.fn_pedir_material_simple(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_pedir_material_simple(uuid, text, uuid) to authenticated;
comment on function app.fn_pedir_material_simple(uuid, text, uuid) is
  'Jefe o suplente: pide el material de osteosíntesis de un paciente de Piso desde Quirófano (0980). Sí en la estancia, solicitud viva y pendiente de Piso dado por solicitado. Idempotente por clave.';

-- ── 3. El material de una estancia, con la respuesta de Piso ────────────────────────────────────
create or replace function app.material_de_estancia(e public.estancias) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.material_solicitado_de(e);
  m public.solicitudes_material;
  v_abierto boolean;
  v_en_cirugia boolean;
begin
  select * into m from public.solicitudes_material x
   where x.servicio_id = e.servicio_id and x.estancia_id = e.id and x.anulada_en is null
   order by x.creado_en desc, x.id limit 1;
  v_abierto := exists (select from public.pendientes p
                        where p.estancia_id = e.id and p.servicio_id = e.servicio_id
                          and p.tipo = 'material_osteosintesis' and p.estado = 'abierto');
  v_en_cirugia := exists (select from public.cirugias c
                           where c.estancia_id = e.id and c.servicio_id = e.servicio_id
                             and c.estado in ('en_cola', 'programada') and c.requiere_material);
  return jsonb_build_object(
    'requiere', v_abierto or v_en_cirugia or (s ->> 'solicitado')::boolean or m.id is not null,
    'solicitado', (s ->> 'solicitado')::boolean or m.id is not null,
    'nombre', coalesce(m.nombre, nullif(btrim(s ->> 'material'), ''), 'Material a medida'),
    'estado', coalesce(m.estado::text, 'solicitado'),
    'solicitud_id', m.id,
    'pendiente_id', coalesce(m.pendiente_id, (s ->> 'pendiente_id')::uuid),
    'en', coalesce(m.solicitada_en, (s ->> 'en')::timestamptz),
    'por', coalesce(s ->> 'por', (select x.nombre_completo from public.personal x
                                   where x.id = m.solicitada_por and x.servicio_id = e.servicio_id)),
    -- 0980: la pregunta de Piso «¿Requiere material?» (0968): contestada o no, y su respuesta.
    'contestado', e.requiere_material is not null,
    'respuesta', e.requiere_material);
end $$;
revoke all on function app.material_de_estancia(public.estancias) from public, anon, authenticated, service_role;

-- ── 4. Cola de Piso con la respuesta de material ────────────────────────────────────────────────
create or replace function app.cola_piso() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  e public.estancias;
  j jsonb;
  m jsonb;
  c public.cirugias;
  pa public.pacientes;
  v_det jsonb;
  v_meta public.metas_tiempo;
  v_sin jsonb;
  out jsonb := '[]'::jsonb;
begin
  for e in select * from public.estancias x
            where x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null
              and x.requiere_protocolo and x.estado in ('recien_ingresado', 'listo_para_programar')
              and not exists (select from public.cirugias c2 where c2.estancia_id = x.id and c2.servicio_id = v_servicio
                                                               and c2.estado = 'programada')
              and not exists (select from public.cirugia_suspensiones s2
                               join public.cirugias c3 on c3.id = s2.cirugia_id and c3.servicio_id = v_servicio
                              where s2.servicio_id = v_servicio and c3.estancia_id = x.id and s2.tipo = 'suspendida'
                                and s2.resuelta_en is null and s2.anulada_en is null and c3.estado = 'suspendida')
            order by x.ingreso_en, x.id loop
    j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
    v_det := null;
    if e.estado = 'listo_para_programar' and coalesce((j ->> 'listo')::boolean, false) then
      m := app.material_de_estancia(e);
      if (m ->> 'requiere')::boolean and not (m ->> 'solicitado')::boolean then
        v_det := jsonb_build_object('titulo', 'Falta pedir el material',
                                    'detalle', 'Pide el material en su ficha (vale de material) para poder programarlo.',
                                    'por_material', true);
      end if;
    elsif jsonb_array_length(coalesce(j -> 'motivos', '[]')) > 0
          and not exists (select from jsonb_array_elements(j -> 'motivos') x where x ->> 'clave' <> 'detencion') then
      m := app.material_de_estancia(e);
      v_det := jsonb_build_object('titulo', 'Detenido',
                                  'detalle', (select string_agg(x ->> 'texto', '; ') from jsonb_array_elements(j -> 'motivos') x),
                                  'por_material', false);
    else
      continue;
    end if;
    select * into c from public.cirugias x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'en_cola'
     order by x.creado_en, x.id limit 1;
    select * into pa from public.pacientes x where x.id = e.paciente_id;
    v_meta := app.meta_tiempo_para(v_servicio, e.diagnostico_cie10);
    v_sin := j -> 'sin_protocolo_completo';
    out := out || jsonb_build_object(
      'estancia_id', e.id, 'cirugia_id', c.id, 'version', e.version,
      'paciente', pa.nombre_completo, 'nss', pa.nss, 'agregado', pa.agregado,
      'edad', app.quirofano_edad(pa.id, app.hoy_de_la_unidad(e.unidad_id), e.edad_al_ingreso),
      'cama', e.cama, 'dias_estancia', app.dias_estancia(e), 'ingreso_en', e.ingreso_en,
      'reloj', case when v_meta.id is not null then jsonb_build_object(
                 'nombre', v_meta.nombre, 'horas', round((extract(epoch from now() - e.ingreso_en) / 3600)::numeric, 1),
                 'horas_amarillo', v_meta.horas_amarillo, 'horas_rojo', v_meta.horas_rojo) end,
      'diagnostico', coalesce(nullif(btrim(e.diagnostico_texto), ''),
                              (select d.descripcion from public.cat_diagnosticos d where d.cie10 = e.diagnostico_cie10), ''),
      'diagnostico_cie10', coalesce(e.diagnostico_cie10, ''),
      'procedimiento', coalesce(c.procedimiento_planeado_texto, nullif(btrim(e.tratamiento_requerido), ''), ''),
      'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, ''),
      'tratante_id', e.medico_tratante_id,
      'tratante', (select x.nombre_completo from public.personal x where x.id = e.medico_tratante_id and x.servicio_id = v_servicio),
      'material', case when (m ->> 'requiere')::boolean then m end,
      -- 0980: la respuesta de Piso (true Sí, false No, null sin contestar) para la hoja de programar.
      'material_respuesta', coalesce(m -> 'respuesta', 'null'::jsonb),
      'sangre', case when c.sangre_paquetes is not null
                     then jsonb_build_object('paquetes', c.sangre_paquetes, 'tipo', c.sangre_tipo) end,
      'tipo_sangre', pa.tipo_sangre,
      'avisos', coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(j -> 'avisos') x), '[]'),
      'sin_protocolo', case when v_sin is not null then jsonb_build_object(
                         'motivo', v_sin ->> 'motivo_texto', 'quien', v_sin ->> 'por', 'cuando', v_sin -> 'en',
                         'falta', coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(v_sin -> 'faltan') x), '[]'))
                       end,
      'detenido', v_det,
      'posicion', (select o.posicion from public.cola_orden o
                    where o.servicio_id = v_servicio and o.estancia_id = e.id and o.anulado_en is null));
    m := null;
  end loop;
  return out;
end $$;
revoke all on function app.cola_piso() from public, anon, authenticated, service_role;
grant execute on function app.cola_piso() to authenticated;
