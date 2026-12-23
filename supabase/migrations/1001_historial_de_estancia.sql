-- 1001 · Historial completo del internamiento, por páginas (p17).
--
-- El pase renovado (p16) arma su pestaña «Historial» con cuatro lecturas sueltas: los pendientes
-- cerrados (app.historial_pendientes, que esconde los que renacieron), los adjuntos, las tomas de
-- laboratorio y los cambios de estado (con la RLS, que tampoco dice el nombre de quien ya no está
-- activo). El jefe del servicio quiere ver TODO lo realizado durante el internamiento, por día, y
-- abrir cada entrada con quién, cuándo, la nota y la evidencia. Sin tablas nuevas:
--
--   app.historial_de_estancia(p_estancia, p_antes, p_limite) → jsonb
--     { entradas: [...], siguiente: timestamptz|null, ingreso_en, egreso_en, zona, config, ultimo_pase }
--   Lo más reciente primero. `siguiente` es el `p_antes` de la página que sigue (null: no hay más).
--   Una página nunca parte un instante: si la última entrada comparte su `en` con otras, entran
--   todas (así el corte por instante no salta ni repite nada).
--
--   Cada entrada lleva `clase`, `clave` (única) y `en`, y lo suyo:
--     · pendiente: lo cerrado (hecho, no aplica, consulta externa), aunque haya renacido después;
--       `renglon` es el mismo de app.historial_pendientes (quién lo pidió, quién lo cerró, la nota,
--       el resultado, las fotos) más `guardia_dia`. Lo anulado no es historia: no entra.
--     · adjunto: estudios y documentos sueltos (los ligados a un pendiente o a una toma van con ellos).
--     · toma: laboratorios capturados que no son el resultado de un pendiente cerrado (esos ya los
--       dice el pendiente), con sus valores crudos (como app.historico_laboratorios) y quién capturó.
--     · valoracion: VPO/VPA capturadas sin pendiente (con pendiente, las dice el pendiente).
--     · cirugia: realizadas, con quién operó y quién y cuándo se cerró; suspension: las suspensiones.
--     · movimiento: ingreso, cambios de estado (prealta incluida), pase a otro servicio y regreso,
--       salidas de la unidad y su regreso, alta iniciada o cancelada y el egreso.
--
--   app.novedades_del_pase() → jsonb { <estancia_id>: n }: por cama, cuántas entradas del
--   historial hay desde el último pase de visita (el mismo corte que «Hecho desde el último pase»,
--   app.ultimo_pase_de). Es lo «nuevo desde el último pase» del riel; no guarda nada.
--
-- Multiunidad: el servicio sale de la sesión en la primera línea de cada función; la estancia se
-- busca dentro de él (de otra unidad: «Paciente no encontrado») y cada tabla se filtra por ese
-- servicio. Los nombres se buscan solo dentro de la unidad de la estancia. Solo lectura.

-- ── Interna: todas las entradas de una estancia del servicio de la sesión ─────────────────────
-- `p_desde`: solo lo posterior; `p_contar`: sin armar el detalle de los pendientes (para contar lo
-- nuevo de todas las camas sin armar su historial).
create or replace function app.entradas_de_estancia(p_estancia uuid, p_desde timestamptz default null,
                                                    p_contar boolean default false)
returns table (clave text, en timestamptz, dato jsonb)
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  e public.estancias;
begin
  if v_servicio is null then
    return;
  end if;
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  if e.id is null then
    return;
  end if;
  return query
  with nombres as (
    select m.id, m.nombre_completo as nombre from public.personal m where m.unidad_id = e.unidad_id
  ), cerrados as (
    select p.* from public.pendientes p
     where p.servicio_id = v_servicio and p.estancia_id = e.id
       and p.estado <> 'abierto' and p.cerrado_en is not null
       and p.cierre_decision is distinct from 'anulado'
  ), ligados as (
    select r.bateria_id, r.valoracion_id from public.pendiente_resultados r
      join cerrados c on c.id = r.pendiente_id
     where r.servicio_id = v_servicio
  ), tomas as (
    -- Una toma: la batería; lo de antes de las baterías, por su instante (como el histórico).
    select coalesce(l.bateria_id::text, 'legado:' || l.tomado_en::text) as toma, l.bateria_id, l.tomado_en,
           l.capturado_por, l.creado_en, 'fijo' as de, jsonb_build_object(
             'id', l.id, 'bateria_id', l.bateria_id, 'tomado_en', l.tomado_en,
             'con_hora', coalesce(b.con_hora, true), 'contexto', l.contexto, 'secuencia', l.secuencia,
             'valores', jsonb_strip_nulls(jsonb_build_object(
               'hb', l.hb, 'tp', l.tp_seg, 'inr', l.inr, 'ttpa', l.ttpa_seg, 'plaquetas', l.plaquetas,
               'glucosa', l.glucosa, 'creatinina', l.creatinina, 'pcr', l.pcr,
               'procalcitonina', l.procalcitonina, 'tsh', l.tsh)),
             'pcr_unidad', l.pcr_unidad, 'anulado_en', null, 'anulado_motivo', null) as fila
      from public.laboratorios l
      left join public.baterias_laboratorio b on b.id = l.bateria_id and b.servicio_id = v_servicio
     where l.servicio_id = v_servicio and l.estancia_id = e.id and l.anulado_en is null
    union all
    select coalesce(l.bateria_id::text, 'legado:' || l.tomado_en::text), l.bateria_id, l.tomado_en,
           l.capturado_por, l.creado_en, 'otro',
           app.lab_personalizado_json(l) || jsonb_build_object(
             'bateria_id', l.bateria_id, 'secuencia', l.secuencia, 'con_hora', coalesce(b.con_hora, true),
             'clave', app.lab_clave_de_nombre(l.nombre),
             'unidad_normal', app.lab_unidad_de(app.lab_clave_de_nombre(l.nombre), l.unidad))
      from public.laboratorios_personalizados l
      left join public.baterias_laboratorio b on b.id = l.bateria_id and b.servicio_id = v_servicio
     where l.servicio_id = v_servicio and l.estancia_id = e.id and l.anulado_en is null
  ), tomas_sueltas as (
    select t.toma, min(t.tomado_en) as en,
           (array_agg(t.capturado_por order by t.creado_en) filter (where t.capturado_por is not null))[1] as por,
           coalesce(jsonb_agg(t.fila order by t.tomado_en) filter (where t.de = 'fijo'), '[]'::jsonb) as fijos,
           coalesce(jsonb_agg(t.fila order by t.tomado_en) filter (where t.de = 'otro'), '[]'::jsonb) as otros
      from tomas t
     where t.bateria_id is null or t.bateria_id not in (select g.bateria_id from ligados g where g.bateria_id is not null)
     group by t.toma
  ), movimientos as (
    -- El ingreso.
    select 'm:ingreso' as clave, e.ingreso_en as en, jsonb_build_object(
             'que', 'ingreso', 'cama', e.cama, 'via', e.via_ingreso,
             'por', (select n.nombre from nombres n where n.id = e.ingresado_por)) as dato
    union all
    -- Cambios de estado (el primero ya lo dice el ingreso).
    select 'm:estado:' || s.id, s.desde, jsonb_build_object(
             'que', 'estado', 'estado', s.estado, 'motivo', s.motivo, 'manual', s.manual)
      from public.estancia_estados s
     where s.servicio_id = v_servicio and s.estancia_id = e.id
       and s.desde > e.ingreso_en + interval '1 minute'
    union all
    -- Pasa a otro servicio o regresa (lo deshecho no).
    select 'm:servicio:' || c.id, c.creado_en, jsonb_build_object(
             'que', case c.sentido when 'regresa' then 'regresa' else 'otro_servicio' end,
             'servicio', c.servicio_destino, 'motivo', c.motivo,
             'cama_anterior', c.cama_anterior, 'cama_nueva', c.cama_nueva,
             'por', (select n.nombre from nombres n where n.id = c.creado_por))
      from public.cambios_de_servicio c
     where c.servicio_id = v_servicio and c.estancia_id = e.id and c.deshecho_en is null
    union all
    -- Sale de la unidad (a un estudio, interconsulta…) y regresa.
    select 'm:salida:' || u.id, u.salio_en, jsonb_build_object(
             'que', 'salida', 'destino', u.destino, 'motivo', u.motivo, 'detalle', u.motivo_texto,
             'por', (select n.nombre from nombres n where n.id = u.creado_por))
      from public.salidas_de_unidad u
     where u.servicio_id = v_servicio and u.estancia_id = e.id and u.salio_en is not null
    union all
    select 'm:regreso:' || u.id, u.cerrada_en, jsonb_build_object(
             'que', 'regreso', 'destino', u.destino, 'cama', u.cama_al_regresar,
             'por', (select n.nombre from nombres n where n.id = u.cerrada_por))
      from public.salidas_de_unidad u
     where u.servicio_id = v_servicio and u.estancia_id = e.id and u.cierre = 'regreso' and u.cerrada_en is not null
    union all
    -- Alta iniciada (y si se canceló).
    select 'm:alta:' || a.id, a.iniciada_en, jsonb_build_object(
             'que', 'alta_iniciada', 'fecha', a.fecha,
             'por', (select n.nombre from nombres n where n.id = a.iniciada_por))
      from public.altas_iniciadas a
     where a.servicio_id = v_servicio and a.estancia_id = e.id and a.iniciada_en is not null
    union all
    select 'm:alta_cancelada:' || a.id, a.cancelada_en, jsonb_build_object(
             'que', 'alta_cancelada',
             'por', (select n.nombre from nombres n where n.id = a.cancelada_por))
      from public.altas_iniciadas a
     where a.servicio_id = v_servicio and a.estancia_id = e.id and a.cancelada_en is not null
    union all
    -- El egreso.
    select 'm:egreso', e.egreso_en, jsonb_build_object(
             'que', 'egreso', 'tipo', e.egreso_tipo, 'destino', e.egreso_destino,
             'por', (select n.nombre from nombres n where n.id = e.egreso_registrado_por))
     where e.egreso_en is not null
  )
  -- Pendientes cerrados (también los que renacieron después: cada cierre es historia).
  select 'p:' || c.id::text, c.cerrado_en, jsonb_build_object(
           'clase', 'pendiente',
           'renglon', case when not p_contar
                           then app.pendiente_historial_json(c) || jsonb_build_object('guardia_dia', c.guardia_dia) end)
    from cerrados c
   where p_desde is null or c.cerrado_en > p_desde
  union all
  -- Estudios y documentos sueltos.
  select 'a:' || j.id::text, coalesce(a.subido_en, j.creado_en), jsonb_build_object(
           'clase', 'adjunto', 'adjunto', case when not p_contar then app.adjunto_json(j, a) end)
    from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = v_servicio
   where j.servicio_id = v_servicio and j.estancia_id = e.id and a.subido_en is not null and a.anulado_en is null
     and j.pendiente_id is null and j.bateria_id is null
     and (p_desde is null or coalesce(a.subido_en, j.creado_en) > p_desde)
  union all
  -- Tomas de laboratorio sueltas.
  select 'l:' || t.toma, t.en, jsonb_build_object(
           'clase', 'toma', 'toma', t.toma, 'fijos', t.fijos, 'otros', t.otros,
           'por', (select n.nombre from nombres n where n.id = t.por))
    from tomas_sueltas t
   where p_desde is null or t.en > p_desde
  union all
  -- Valoraciones sin pendiente.
  select 'v:' || v.id::text, v.creado_en, jsonb_build_object(
           'clase', 'valoracion', 'tipo', v.tipo, 'resultado', v.resultado, 'riesgo', v.riesgo,
           'nota', v.nota, 'fecha', v.fecha, 'valoro', v.valoro,
           'por', (select n.nombre from nombres n where n.id = v.capturado_por))
    from public.valoraciones v
   where v.servicio_id = v_servicio and v.estancia_id = e.id and v.anulado_en is null
     and v.id not in (select g.valoracion_id from ligados g where g.valoracion_id is not null)
     and (p_desde is null or v.creado_en > p_desde)
  union all
  -- Cirugías realizadas y su cierre.
  select 'q:' || q.id::text, coalesce(q.entrada_quirofano, q.salida_quirofano, q.cerrada_en), jsonb_build_object(
           'clase', 'cirugia',
           'texto', coalesce(q.procedimiento_realizado_texto, q.procedimiento_planeado_texto),
           'fue_la_planeada', q.fue_la_planeada, 'notas', q.notas,
           'cirujano', (select n.nombre from nombres n where n.id = q.cirujano_id),
           'cerrada_en', q.cerrada_en,
           'por', (select n.nombre from nombres n where n.id = q.cerrada_por))
    from public.cirugias q
   where q.servicio_id = v_servicio and q.estancia_id = e.id and q.estado = 'realizada'
     and coalesce(q.entrada_quirofano, q.salida_quirofano, q.cerrada_en) is not null
     and (p_desde is null or coalesce(q.entrada_quirofano, q.salida_quirofano, q.cerrada_en) > p_desde)
  union all
  -- Suspensiones de sus cirugías.
  select 's:' || x.id::text, x.registrada_en, jsonb_build_object(
           'clase', 'suspension', 'causa', x.causa, 'detalle', x.detalle, 'grupo', x.grupo,
           'texto', q.procedimiento_planeado_texto,
           'por', (select n.nombre from nombres n where n.id = x.registrada_por))
    from public.cirugia_suspensiones x
    join public.cirugias q on q.id = x.cirugia_id and q.servicio_id = v_servicio and q.estancia_id = e.id
   where x.servicio_id = v_servicio and x.anulada_en is null and x.registrada_en is not null
     and (p_desde is null or x.registrada_en > p_desde)
  union all
  select m.clave, m.en, m.dato || jsonb_build_object('clase', 'movimiento')
    from movimientos m
   where m.en is not null and (p_desde is null or m.en > p_desde);
end $$;
comment on function app.entradas_de_estancia(uuid, timestamptz, boolean) is
  'Interna (1001): todas las entradas del historial de una estancia del servicio de la sesión.';

-- ── El historial, por páginas ───────────────────────────────────────────────────────────────
create or replace function app.historial_de_estancia(p_estancia uuid, p_antes timestamptz default null,
                                                     p_limite integer default 50)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  e public.estancias;
  v_limite integer := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_corte timestamptz;
  v_entradas jsonb;
  v_hay_mas boolean;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión con permiso de lectura' using errcode = '42501';
  end if;
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  -- El instante de la última entrada de la página; las que lo comparten entran también.
  with todas as (
    select t.clave, t.en, t.dato from app.entradas_de_estancia(e.id) t
     where p_antes is null or t.en < p_antes
  ), corte as (
    select t.en from todas t order by t.en desc, t.clave desc offset v_limite - 1 limit 1
  )
  select max(c.en),
         coalesce(jsonb_agg(t.dato || jsonb_build_object('clave', t.clave, 'en', t.en)
                            order by t.en desc, t.clave desc)
                    filter (where c.en is null or t.en >= c.en), '[]'::jsonb),
         coalesce(bool_or(t.en < c.en), false)
    into v_corte, v_entradas, v_hay_mas
    from todas t left join corte c on true;
  return jsonb_build_object(
    'estancia_id', e.id,
    'ingreso_en', e.ingreso_en,
    'egreso_en', e.egreso_en,
    'zona', app.zona_horaria_sesion(),
    'config', app.config_labs(v_servicio),
    'ultimo_pase', app.ultimo_pase_de(e.id, now()),
    'entradas', v_entradas,
    'siguiente', case when v_hay_mas then v_corte end);
end $$;
comment on function app.historial_de_estancia(uuid, timestamptz, integer) is
  'Historial completo del internamiento (1001), lo más reciente primero y por páginas: p_antes = siguiente de la página anterior.';

-- ── Lo nuevo desde el último pase, por cama ─────────────────────────────────────────────────
create or replace function app.novedades_del_pase() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_ahora timestamptz := now();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión con permiso de lectura' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_object_agg(x.id::text, x.n)
      from (select e.id,
                   (select count(*)
                      from app.entradas_de_estancia(e.id, ((app.ultimo_pase_de(e.id, v_ahora)) ->> 'desde')::timestamptz,
                                                    true) t
                     where t.en <= v_ahora) as n
              from public.estancias e
             where e.servicio_id = v_servicio and e.egreso_en is null and e.invalidada_en is null) x
     where x.n > 0), '{}'::jsonb);
end $$;
comment on function app.novedades_del_pase() is
  'Por cama (1001): cuántas entradas del historial hay desde el último pase de visita (app.ultimo_pase_de). Solo lectura.';

revoke all on function app.entradas_de_estancia(uuid, timestamptz, boolean) from public, anon, authenticated, service_role;
revoke all on function app.historial_de_estancia(uuid, timestamptz, integer) from public, anon, service_role;
grant execute on function app.historial_de_estancia(uuid, timestamptz, integer) to authenticated;
revoke all on function app.novedades_del_pase() from public, anon, service_role;
grant execute on function app.novedades_del_pase() to authenticated;
