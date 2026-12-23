-- 0995 · Quirófano (E4D): el concentrado de solicitudes de cirugía de la jefatura (maqueta aprobada
-- docs/maquetas/quirofano-solicitudes-concentrado.html). Ninguna migración anterior se edita.
--
-- 1. app.solicitudes_del_servicio(desde, hasta): UNA lectura con TODAS las solicitudes de consulta
--    externa del servicio de la sesión, para el jefe y su suplente (médicos de base, residentes,
--    kiosko, colegiada y proveedor: 42501). Cada renglón trae su estado final derivado (en cola,
--    programada, suspendida, operada, retirada por el médico o cancelada, con quién la cerró), el
--    médico que la mandó y el cirujano, las fechas (solicitada, programada, de la cirugía, operada,
--    cerrada), la espera en días hábiles (corre mientras no tiene fecha; se detiene al tenerla o al
--    cerrarse) con su semáforo, la incapacidad con sus días y si es prolongada, diagnóstico CIE-10
--    (con su categoría de tres caracteres) y procedimiento CIE-9 (texto del médico y del catálogo),
--    protocolo con el vencimiento de cada punto según las vigencias del servicio, material, sangre y
--    el historial. La estadística futura (quién programa y opera más, diagnósticos más frecuentes)
--    sale de esta misma lectura. `desde`/`hasta` (día de envío, ambos opcionales) la dejan lista para
--    paginar por fecha si un servicio creciera; hoy la app la lee completa (el volumen es pequeño) y
--    filtra y ordena en el navegador.
-- 2. app.fn_retirar_externa(): la jefatura también quita de la cola una SUSPENDIDA de consulta externa
--    (la maqueta ofrece «Quitar de la cola» en las suspendidas: esperan en la pestaña «Suspendidas»,
--    sin fecha). El médico sigue retirando solo la suya en cola. Mismo cuerpo de 0891 más lo marcado
--    «0995»; la suspensión queda en el historial tal cual.
--
-- Varias unidades: servicio de la sesión en la primera línea; toda búsqueda filtra por el servicio y
-- la unidad de la sesión (nunca del cliente).

-- ── 1. El concentrado ───────────────────────────────────────────────────────────────────────────
create or replace function app.solicitudes_del_servicio(p_desde date default null, p_hasta date default null)
returns table (
  solicitud_id uuid,
  cirugia_id uuid,
  version integer,                 -- de la cirugía (retirar la usa)
  paciente_id uuid,
  paciente text,
  edad integer,
  nss text,
  agregado text,
  -- en_cola · programada · suspendida · operada · retirada (por quien la mandó) · cancelada (la quitó
  -- la jefatura, o se canceló en el quirófano)
  estado text,
  estado_cirugia public.estado_cirugia,
  cerrada_por text,                -- medico · jefatura · quirofano · null
  motivo text,                     -- del retiro, la cancelación o la suspensión vigente
  que_falta text,                  -- de la suspensión vigente
  medico_id uuid,
  medico text,
  mia boolean,                     -- la mandó quien mira
  cirujano_id uuid,
  cirujano text,
  enviada_el date,
  enviada_en timestamptz,
  programada_el date,              -- día en que se le dio la fecha que tiene (o con la que se operó)
  fecha_cirugia date,
  turno text,
  inicio timestamptz,
  programacion_estado text,        -- propuesta · programada
  sala text,
  operada_el date,
  suspendida_el date,
  cerrada_el date,
  espera_dias_habiles integer,
  espera_corre boolean,
  espera_semaforo text,            -- verde · naranja · rojo (solo mientras corre)
  incapacidad_tipo text,           -- RT · EG · null
  incapacidad_inicio date,
  dias_incapacidad integer,
  prolongada boolean,
  diagnostico_cie10 text,
  diagnostico text,
  diagnostico_catalogo text,
  diagnostico_grupo text,          -- categoría CIE-10 de tres caracteres
  diagnostico_grupo_texto text,
  procedimiento_cie9 text,
  procedimiento text,
  procedimiento_catalogo text,
  prioritaria boolean,
  ruta text,                       -- ambulatoria · con_ingreso
  laboratorios_fecha date,
  vpo_fecha date,
  vpa_fecha date,
  laboratorios_vence date,
  vpo_vence date,
  vpa_vence date,
  archivos integer,
  requiere_material boolean,
  material_nombre text,
  material_estado public.estado_material,
  sangre_paquetes smallint,
  sangre_tipo text,
  veces_suspendida integer,
  historial jsonb                  -- [{en, tipo, texto, por}] en orden
)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  v_zona text;
  v_hoy date;
  c record;
begin
  if v_servicio is null or v_unidad is null or coalesce(app.ambito(), '') <> 'jefe'
     or not coalesce(app.es_jefe(), false) then
    raise exception 'Solo la jefatura y su suplente ven el concentrado' using errcode = '42501';
  end if;
  if p_desde is not null and p_hasta is not null and p_hasta < p_desde then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  v_zona := app.zona_horaria_unidad(v_unidad);
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into c from app.config_externa(v_servicio);
  return query
  with base as (
    select se.id as solicitud_id, cx.id as cirugia_id, cx.version, pa.id as paciente_id,
           pa.nombre_completo as paciente, se.edad::integer as edad, pa.nss, pa.agregado,
           cx.estado as estado_cirugia, se.declarado_por as medico_id, pm.nombre_completo as medico,
           se.declarado_por = v_yo as mia, cx.cirujano_id, pc.nombre_completo as cirujano,
           se.enviada_el, se.declarado_en as enviada_en, se.retirada_en, se.retirada_por, se.retiro_motivo,
           cx.diagnostico_cie10, cx.diagnostico_texto, cx.procedimiento_planeado_cie9,
           cx.procedimiento_planeado_texto, cx.prioridad_solicitada as prioritaria,
           case cx.modalidad when 'ambulatoria' then 'ambulatoria' else 'con_ingreso' end as ruta,
           se.labs_fecha, se.vpo_fecha, se.vpa_fecha, cx.requiere_material, cx.sangre_paquetes,
           cx.sangre_tipo, cx.veces_suspendida::integer as veces_suspendida,
           cx.entrada_quirofano, cx.cerrada_en,
           -- La programación viva (una por cirugía); la operada la conserva.
           p.fecha as p_fecha, p.turno::text as p_turno, p.inicio as p_inicio, p.estado::text as p_estado,
           p.programada_en as p_en, (select s.nombre from public.salas s where s.id = p.sala_id
                                                                     and s.unidad_id = v_unidad) as p_sala,
           -- La suspensión o cancelación vigente (la última que no se anuló).
           su.tipo as s_tipo, su.causa as s_causa, su.que_falta as s_falta, su.registrada_en as s_en,
           inc.tipo as i_tipo, inc.inicio as i_inicio, inc.cerrada_en as i_cerrada,
           m.nombre as m_nombre, m.estado as m_estado,
           (select count(*)::integer from public.archivos a
             where a.servicio_id = v_servicio and a.recurso_id = se.id
               and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
               and a.subido_en is not null and a.anulado_en is null) as archivos
      from public.solicitudes_externa se
      join public.cirugias cx on cx.id = se.cirugia_id and cx.servicio_id = v_servicio and cx.unidad_id = v_unidad
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
      left join public.personal pm on pm.id = se.declarado_por and pm.servicio_id = v_servicio
      left join public.personal pc on pc.id = cx.cirujano_id and pc.servicio_id = v_servicio
      left join public.programaciones_quirofano p
        on p.cirugia_id = cx.id and p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.liberada_en is null
      left join lateral (
        select s.tipo, s.causa, s.que_falta, s.registrada_en from public.cirugia_suspensiones s
         where s.cirugia_id = cx.id and s.servicio_id = v_servicio and s.unidad_id = v_unidad
           and s.anulada_en is null
         order by s.registrada_en desc limit 1) su on true
      left join lateral (
        -- La incapacidad de la solicitud, abierta o ya cerrada (retirar la cierra): la estadística
        -- la quiere aunque la solicitud se haya cerrado.
        select i.tipo, i.inicio, i.cerrada_en from public.incapacidades i
         where i.cirugia_id = cx.id and i.servicio_id = v_servicio
         order by (i.cerrada_en is null) desc, i.creado_en desc limit 1) inc on true
      left join lateral (
        select x.nombre, x.estado from public.solicitudes_material x
         where x.cirugia_id = cx.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
         order by (x.anulada_en is null) desc, x.creado_en desc limit 1) m on true
     where se.servicio_id = v_servicio and se.unidad_id = v_unidad
       and (p_desde is null or se.enviada_el >= p_desde)
       and (p_hasta is null or se.enviada_el <= p_hasta)
  ), derivado as (
    select b.*,
           case
             when b.retirada_en is not null then
               case when b.retirada_por = b.medico_id then 'retirada' else 'cancelada' end
             when b.estado_cirugia = 'realizada' then 'operada'
             when b.estado_cirugia = 'cancelada' then 'cancelada'
             when b.estado_cirugia = 'suspendida' then 'suspendida'
             when b.estado_cirugia = 'programada' or b.p_fecha is not null then 'programada'
             else 'en_cola'
           end as est,
           case
             when b.retirada_en is not null then
               case when b.retirada_por = b.medico_id then 'medico' else 'jefatura' end
             when b.estado_cirugia = 'cancelada' then 'quirofano'
           end as por,
           case when b.estado_cirugia = 'realizada'
                then coalesce(app.fecha_local(b.entrada_quirofano, v_zona), b.p_fecha,
                              app.fecha_local(b.cerrada_en, v_zona)) end as operada,
           case when b.retirada_en is not null then app.fecha_local(b.retirada_en, v_zona)
                when b.estado_cirugia = 'cancelada' and b.s_tipo = 'cancelada' then app.fecha_local(b.s_en, v_zona)
           end as cerrada
      from base b
  ), calc as (
    select e.*,
           case when e.est in ('programada', 'operada') and e.p_en is not null
                then app.fecha_local(e.p_en, v_zona) end as programada,
           -- Hasta cuándo corre la espera: hoy sin fecha; el día en que se le dio la fecha; el cierre.
           case when e.est in ('en_cola', 'suspendida') then v_hoy
                when e.est in ('programada', 'operada')
                  then coalesce(app.fecha_local(e.p_en, v_zona), e.operada, v_hoy)
                else coalesce(e.cerrada, v_hoy) end as espera_hasta,
           -- Hasta cuándo cuenta la incapacidad: su cierre, la cirugía o el cierre de la solicitud.
           case when e.i_inicio is not null then
             least(coalesce(app.fecha_local(e.i_cerrada, v_zona), v_hoy), coalesce(e.operada, e.cerrada, v_hoy))
           end as inc_hasta
      from derivado e
  )
  select k.solicitud_id, k.cirugia_id, k.version, k.paciente_id, k.paciente, k.edad, k.nss, k.agregado,
         k.est, k.estado_cirugia, k.por,
         case when k.retirada_en is not null then k.retiro_motivo
              when k.est in ('suspendida', 'cancelada') and k.s_causa is not null then app.causa_con_grupo(k.s_causa)
         end,
         case when k.est = 'suspendida' then k.s_falta end,
         k.medico_id, coalesce(k.medico, ''), coalesce(k.mia, false), k.cirujano_id, k.cirujano,
         k.enviada_el, k.enviada_en, k.programada,
         case when k.est in ('programada', 'operada') then k.p_fecha end,
         case when k.est in ('programada', 'operada') then k.p_turno end,
         case when k.est in ('programada', 'operada') then k.p_inicio end,
         case when k.est in ('programada', 'operada') then k.p_estado end,
         case when k.est in ('programada', 'operada') then k.p_sala end,
         k.operada,
         case when k.est = 'suspendida' then app.fecha_local(k.s_en, v_zona) end,
         k.cerrada,
         app.dias_habiles_entre_unidad(v_unidad, k.enviada_el, greatest(k.espera_hasta, k.enviada_el)),
         k.est in ('en_cola', 'suspendida'),
         case when k.est in ('en_cola', 'suspendida') then
           app.semaforo_espera(app.dias_habiles_entre_unidad(v_unidad, k.enviada_el, v_hoy), c.espera) end,
         case k.i_tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end,
         k.i_inicio,
         case when k.i_inicio is not null then app.dias_de_incapacidad(k.i_inicio, k.inc_hasta) end,
         k.i_inicio is not null and app.dias_de_incapacidad(k.i_inicio, k.inc_hasta) > c.prolongada,
         coalesce(k.diagnostico_cie10, ''), coalesce(k.diagnostico_texto, ''),
         coalesce((select d.descripcion from public.cat_diagnosticos d where d.cie10 = k.diagnostico_cie10), ''),
         coalesce(left(k.diagnostico_cie10, 3), ''),
         coalesce((select d.descripcion from public.cat_diagnosticos d where d.cie10 = left(k.diagnostico_cie10, 3)), ''),
         coalesce(k.procedimiento_planeado_cie9, ''), coalesce(k.procedimiento_planeado_texto, ''),
         coalesce((select x.descripcion from public.cat_cie9 x where x.codigo = k.procedimiento_planeado_cie9), ''),
         k.prioritaria, k.ruta,
         k.labs_fecha, k.vpo_fecha, k.vpa_fecha,
         app.vence_protocolo(k.labs_fecha, c.laboratorios),
         app.vence_protocolo(k.vpo_fecha, c.vpo),
         app.vence_protocolo(k.vpa_fecha, c.vpa),
         k.archivos, k.requiere_material, k.m_nombre, k.m_estado, k.sangre_paquetes, k.sangre_tipo,
         k.veces_suspendida,
         (select coalesce(jsonb_agg(h.x order by h.en, h.orden), '[]'::jsonb) from (
            select k.enviada_en as en, 0 as orden, jsonb_build_object(
                     'en', k.enviada_en, 'tipo', 'solicitada', 'texto', null, 'por', k.medico) as x
            union all
            select pq.programada_en, 1, jsonb_build_object(
                     'en', pq.programada_en, 'tipo', 'programada', 'texto', null,
                     'fecha', pq.fecha, 'turno', pq.turno, 'inicio', pq.inicio,
                     'por', (select x.nombre_completo from public.personal x where x.id = pq.programada_por))
              from public.programaciones_quirofano pq
             where pq.cirugia_id = k.cirugia_id and pq.servicio_id = v_servicio and pq.unidad_id = v_unidad
            union all
            select pq.liberada_en, 2, jsonb_build_object(
                     'en', pq.liberada_en, 'tipo', 'desprogramada', 'texto', null, 'por', null)
              from public.programaciones_quirofano pq
             where pq.cirugia_id = k.cirugia_id and pq.servicio_id = v_servicio and pq.unidad_id = v_unidad
               and pq.liberada_motivo = 'desprogramada'
            union all
            select s.registrada_en, 3, jsonb_build_object(
                     'en', s.registrada_en, 'tipo', s.tipo, 'texto', app.causa_con_grupo(s.causa),
                     'por', (select x.nombre_completo from public.personal x where x.id = s.registrada_por))
              from public.cirugia_suspensiones s
             where s.cirugia_id = k.cirugia_id and s.servicio_id = v_servicio and s.unidad_id = v_unidad
               and s.anulada_en is null
            union all
            select coalesce(k.entrada_quirofano, k.cerrada_en), 4, jsonb_build_object(
                     'en', coalesce(k.entrada_quirofano, k.cerrada_en), 'tipo', 'operada', 'texto', null,
                     'por', k.cirujano)
             where k.estado_cirugia = 'realizada' and coalesce(k.entrada_quirofano, k.cerrada_en) is not null
            union all
            select k.retirada_en, 5, jsonb_build_object(
                     'en', k.retirada_en, 'tipo', case when k.retirada_por = k.medico_id then 'retirada' else 'quitada' end,
                     'texto', k.retiro_motivo,
                     'por', (select x.nombre_completo from public.personal x where x.id = k.retirada_por))
             where k.retirada_en is not null
          ) h)
    from calc k
   order by k.enviada_el desc, k.enviada_en desc, k.solicitud_id;
end $$;
revoke all on function app.solicitudes_del_servicio(date, date) from public, anon, authenticated, service_role;
grant execute on function app.solicitudes_del_servicio(date, date) to authenticated;
comment on function app.solicitudes_del_servicio(date, date) is
  'Concentrado de solicitudes de cirugía de consulta externa del servicio (E4D, 0995): jefe y suplente. Una lectura para la pantalla y la estadística.';

-- ── 2. La jefatura quita de la cola también una suspendida ──────────────────────────────────────
create or replace function app.fn_retirar_externa(p_cirugia uuid, p_motivo text, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  v_jefe boolean := coalesce(app.es_jefe(), false);
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  c public.cirugias;
  se public.solicitudes_externa;
  v_en timestamptz := now();
begin
  if v_unidad is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  select x.* into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.origen = 'externa'
     for update;
  if c.id is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  select x.* into se from public.solicitudes_externa x
   where x.cirugia_id = c.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
     for update;
  if se.id is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  -- Quién: la jefatura (titular o suplente) cualquiera; el médico, solo la suya y si sigue activo
  -- como médico de base o jefe del servicio (app.externa_solicitante).
  if not v_jefe then
    if v_yo is distinct from se.declarado_por then
      raise exception 'Solo quien la mandó o la jefatura la retiran' using errcode = '42501';
    end if;
    perform app.externa_solicitante(v_servicio);
  end if;
  if se.retirada_en is not null then
    raise exception 'Esta solicitud ya se retiró' using errcode = 'P0001', hint = 'retirada';
  end if;
  if p_version is not null and c.version <> p_version then
    raise exception 'La solicitud cambió mientras tanto; vuelve a cargar'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  -- Con fecha (programada o propuesta): el médico ya no; la jefatura primero la desprograma.
  if c.estado = 'programada' or exists (
       select from public.programaciones_quirofano p
        where p.cirugia_id = c.id and p.servicio_id = v_servicio and p.unidad_id = v_unidad
          and p.liberada_en is null) then
    if v_jefe then
      raise exception 'Ya tiene fecha: primero desprográmala y luego retírala'
        using errcode = 'P0001', hint = 'con_fecha';
    end if;
    raise exception 'Ya tiene fecha: solo la jefatura la puede quitar' using errcode = 'P0001', hint = 'con_fecha';
  end if;
  -- 0995: la jefatura también quita una suspendida (espera sin fecha en «Suspendidas»).
  if not (c.estado = 'en_cola' or (v_jefe and c.estado = 'suspendida')) then
    raise exception 'Ya no está en la cola' using errcode = 'P0001', hint = 'fuera_de_cola';
  end if;
  if v_motivo is null then
    raise exception 'Escribe el motivo' using errcode = '22023';
  end if;
  if length(v_motivo) > 300 then
    raise exception 'El motivo cabe en 300 letras' using errcode = '22023';
  end if;

  update public.solicitudes_externa
     set retirada_en = v_en, retirada_por = v_yo, retiro_motivo = v_motivo
   where id = se.id;
  update public.cirugias set estado = 'cancelada' where id = c.id;
  update public.solicitudes_material set anulada_en = v_en
   where servicio_id = v_servicio and unidad_id = v_unidad and cirugia_id = c.id and anulada_en is null;
  update public.incapacidades
     set cerrada_en = v_en, motivo_cierre = left('Solicitud de cirugía retirada: ' || v_motivo, 300)
   where servicio_id = v_servicio and unidad_id = v_unidad and cirugia_id = c.id and cerrada_en is null;
  update public.cola_orden set anulado_en = v_en
   where servicio_id = v_servicio and unidad_id = v_unidad and cola = 'externa' and cirugia_id = c.id
     and anulado_en is null;
  return jsonb_build_object('solicitud_id', se.id, 'cirugia_id', c.id, 'retirada_en', v_en);
end $$;
revoke all on function app.fn_retirar_externa(uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_retirar_externa(uuid, text, integer) to authenticated;
