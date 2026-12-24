-- 1317 · Quirófano › Solicitudes: las cerradas, de los últimos 3 meses; las abiertas, siempre.
-- Origen: Ángel, 23-dic. La pantalla leía todas las solicitudes desde siempre (con 1000 más, 1.8 MB).
--
--  · Cerrada = operada, retirada por el médico, quitada por la jefatura o cancelada en el quirófano. Todo
--    lo demás (en cola, programada, suspendida) está abierta y se ve siempre, tenga la fecha que tenga.
--  · El límite va sobre el día en que se cerró, el mismo que enseña la pantalla: el de la operación, o el del
--    retiro o la cancelación. Una cerrada sin ese día no se esconde: se ve siempre.
--  · Los meses se cuentan desde hoy en la unidad de la sesión.
--
-- 1. app.solicitudes_servicio_detalle(desde, hasta, solicitudes): el cuerpo de solicitudes_del_servicio (1136)
--    más un filtro por solicitud, para no armar el renglón completo de las que no se muestran. Interna.
-- 2. app.solicitudes_del_servicio(desde, hasta): misma firma, permisos y resultado; llama a la 1.
-- 3. app.solicitudes_servicio_cierres(): de cada solicitud, si está abierta y qué día se cerró. Interna.
-- 4. app.concentrado_solicitudes(meses): 0, la primera carga (abiertas y cerradas de 3 meses); N, el tramo que
--    sigue a los N meses ya mostrados, saltando los que no tienen ninguna. Dice cuántas quedan más atrás.
-- 5. app.concentrado_buscar(texto, meses): busca en las cerradas de antes de esos meses (las no cargadas).
-- 4 y 5 regresan jsonb: una sola respuesta, sin el tope de renglones de la API (1000), que recortaría callando.
--
-- Varias unidades: servicio y unidad de la sesión en las primeras líneas; toda búsqueda filtra por los dos.

-- ── 1. El renglón completo ──────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION app.solicitudes_servicio_detalle(p_desde date, p_hasta date, p_solicitudes uuid[])
 RETURNS TABLE(solicitud_id uuid, cirugia_id uuid, version integer, paciente_id uuid, paciente text, edad integer, nss text, agregado text, estado text, estado_cirugia estado_cirugia, cerrada_por text, motivo text, que_falta text, medico_id uuid, medico text, mia boolean, cirujano_id uuid, cirujano text, enviada_el date, enviada_en timestamp with time zone, programada_el date, fecha_cirugia date, turno text, inicio timestamp with time zone, programacion_estado text, sala text, operada_el date, suspendida_el date, cerrada_el date, espera_dias_habiles integer, espera_corre boolean, espera_semaforo text, incapacidad_tipo text, incapacidad_inicio date, dias_incapacidad integer, prolongada boolean, diagnostico_cie10 text, diagnostico text, diagnostico_catalogo text, diagnostico_grupo text, diagnostico_grupo_texto text, procedimiento_cie9 text, procedimiento text, procedimiento_catalogo text, prioritaria boolean, ruta text, laboratorios_fecha date, vpo_fecha date, vpa_fecha date, laboratorios_vence date, vpo_vence date, vpa_vence date, archivos integer, requiere_material boolean, material_nombre text, material_estado estado_material, sangre_paquetes smallint, sangre_tipo text, veces_suspendida integer, historial jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
           cx.diagnostico_cie10, cx.diagnostico_texto, cx.procedimiento_planeado_cie9, cx.procedimiento_planeado_id,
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
       and (p_solicitudes is null or se.id = any (p_solicitudes))  -- 1317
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
         coalesce(app.diagnostico_de_cirugia(null, k.diagnostico_cie10), ''),
         coalesce(left(k.diagnostico_cie10, 3), ''),
         coalesce((select d.descripcion from public.cat_diagnosticos d where d.cie10 = left(k.diagnostico_cie10, 3)), ''),
         coalesce(k.procedimiento_planeado_cie9, ''), coalesce(k.procedimiento_planeado_texto, ''),
         coalesce(app.quirofano_nombre_cie9(null, k.procedimiento_planeado_cie9), ''),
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
end $function$;

revoke all on function app.solicitudes_servicio_detalle(date, date, uuid[]) from public, anon, authenticated, service_role;
comment on function app.solicitudes_servicio_detalle(date, date, uuid[]) is
  'Renglones del concentrado de solicitudes (1317): el cuerpo de app.solicitudes_del_servicio, con filtro opcional por solicitud. Interna; exige jefatura.';

-- ── 2. La lectura de antes, igual por fuera ─────────────────────────────────────────────────────────────────────
create or replace function app.solicitudes_del_servicio(p_desde date default null, p_hasta date default null)
 RETURNS TABLE(solicitud_id uuid, cirugia_id uuid, version integer, paciente_id uuid, paciente text, edad integer, nss text, agregado text, estado text, estado_cirugia estado_cirugia, cerrada_por text, motivo text, que_falta text, medico_id uuid, medico text, mia boolean, cirujano_id uuid, cirujano text, enviada_el date, enviada_en timestamp with time zone, programada_el date, fecha_cirugia date, turno text, inicio timestamp with time zone, programacion_estado text, sala text, operada_el date, suspendida_el date, cerrada_el date, espera_dias_habiles integer, espera_corre boolean, espera_semaforo text, incapacidad_tipo text, incapacidad_inicio date, dias_incapacidad integer, prolongada boolean, diagnostico_cie10 text, diagnostico text, diagnostico_catalogo text, diagnostico_grupo text, diagnostico_grupo_texto text, procedimiento_cie9 text, procedimiento text, procedimiento_catalogo text, prioritaria boolean, ruta text, laboratorios_fecha date, vpo_fecha date, vpa_fecha date, laboratorios_vence date, vpo_vence date, vpa_vence date, archivos integer, requiere_material boolean, material_nombre text, material_estado estado_material, sangre_paquetes smallint, sangre_tipo text, veces_suspendida integer, historial jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null then
    raise exception 'Solo la jefatura y su suplente ven el concentrado' using errcode = '42501';
  end if;
  return query select * from app.solicitudes_servicio_detalle(p_desde, p_hasta, null);
end $$;

-- ── 3. Abierta o cerrada, y qué día se cerró ────────────────────────────────────────────────────────────────────
create or replace function app.solicitudes_servicio_cierres()
returns table (solicitud_id uuid, abierta boolean, cerrada_el date)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_zona text := app.zona_horaria_unidad(v_unidad);
begin
  if v_servicio is null or v_unidad is null or coalesce(app.ambito(), '') <> 'jefe'
     or not coalesce(app.es_jefe(), false) then
    raise exception 'Solo la jefatura y su suplente ven el concentrado' using errcode = '42501';
  end if;
  return query
  select se.id,
         se.retirada_en is null and cx.estado not in ('realizada', 'cancelada'),
         -- El mismo día que «operada_el» o «cerrada_el» del renglón completo.
         case
           when se.retirada_en is not null then app.fecha_local(se.retirada_en, v_zona)
           when cx.estado = 'realizada' then
             coalesce(app.fecha_local(cx.entrada_quirofano, v_zona),
                      (select p.fecha from public.programaciones_quirofano p
                        where p.cirugia_id = cx.id and p.servicio_id = v_servicio and p.unidad_id = v_unidad
                          and p.liberada_en is null),
                      app.fecha_local(cx.cerrada_en, v_zona))
           when cx.estado = 'cancelada' then
             (select case when u.tipo = 'cancelada' then app.fecha_local(u.registrada_en, v_zona) end
                from (select s.tipo, s.registrada_en from public.cirugia_suspensiones s
                       where s.cirugia_id = cx.id and s.servicio_id = v_servicio and s.unidad_id = v_unidad
                         and s.anulada_en is null
                       order by s.registrada_en desc limit 1) u)
         end
    from public.solicitudes_externa se
    join public.cirugias cx on cx.id = se.cirugia_id and cx.servicio_id = v_servicio and cx.unidad_id = v_unidad
   where se.servicio_id = v_servicio and se.unidad_id = v_unidad;
end $$;
revoke all on function app.solicitudes_servicio_cierres() from public, anon, authenticated, service_role;
comment on function app.solicitudes_servicio_cierres() is
  'De cada solicitud del servicio de la sesión: si sigue abierta y, si no, el día en que se cerró (1317). Interna; exige jefatura.';

-- ── 4. La pantalla: abiertas siempre, cerradas por tramos de 3 meses ────────────────────────────────────────────
create or replace function app.concentrado_solicitudes(p_meses integer default 0)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_hoy date;
  v_meses integer;
  v_antes date;     -- las cerradas de este día en adelante ya se mostraron
  v_ultima date;    -- la cerrada más reciente que falta por mostrar
  v_ids uuid[];
  v_anteriores integer;
begin
  if v_servicio is null or coalesce(app.ambito(), '') <> 'jefe' or not coalesce(app.es_jefe(), false) then
    raise exception 'Solo la jefatura y su suplente ven el concentrado' using errcode = '42501';
  end if;
  if p_meses is null or p_meses < 0 or p_meses > 1200 then
    raise exception 'Periodo no válido' using errcode = '22023';
  end if;
  v_hoy := app.hoy_de_la_unidad(app.unidad_id());
  v_meses := p_meses + 3;
  if p_meses > 0 then
    v_antes := (v_hoy - make_interval(months => p_meses))::date;
    select max(x.cerrada_el) into v_ultima from app.solicitudes_servicio_cierres() x
     where not x.abierta and x.cerrada_el < v_antes;
    if v_ultima is null then
      v_meses := p_meses;  -- ya no hay más
    else
      while (v_hoy - make_interval(months => v_meses))::date > v_ultima loop
        v_meses := v_meses + 3;
      end loop;
    end if;
  end if;
  select coalesce(array_agg(x.solicitud_id) filter (where
           case when p_meses = 0 then x.abierta or x.cerrada_el is null
                                      or x.cerrada_el >= (v_hoy - make_interval(months => v_meses))::date
                else not x.abierta and x.cerrada_el < v_antes
                     and x.cerrada_el >= (v_hoy - make_interval(months => v_meses))::date end), '{}'),
         count(*) filter (where not x.abierta
                            and x.cerrada_el < (v_hoy - make_interval(months => v_meses))::date)
    into v_ids, v_anteriores
    from app.solicitudes_servicio_cierres() x;
  return jsonb_build_object(
    'desde', (v_hoy - make_interval(months => v_meses))::date,
    'meses', v_meses,
    'anteriores', v_anteriores,
    'filas', (select coalesce(jsonb_agg(to_jsonb(d) order by d.enviada_el desc, d.enviada_en desc, d.solicitud_id), '[]')
                from app.solicitudes_servicio_detalle(null, null, v_ids) d));
end $$;
revoke all on function app.concentrado_solicitudes(integer) from public, anon, authenticated, service_role;
grant execute on function app.concentrado_solicitudes(integer) to authenticated;
comment on function app.concentrado_solicitudes(integer) is
  'Quirófano › Solicitudes (1317), jefe y suplente. 0: todas las abiertas y las cerradas de los últimos 3 meses. N: el tramo de cerradas que sigue a los N meses ya mostrados. «anteriores» dice cuántas cerradas quedan más atrás.';

-- ── 5. El buscador en las que no se han cargado ─────────────────────────────────────────────────────────────────
-- La misma regla del buscador de la pantalla (coincideBusqueda en src/lib/dominio/quirofano/concentrado.ts): NSS
-- desde tres dígitos, nombre o agregado, o todas las palabras en diagnóstico y cirugía. A lo más 50, las que se
-- cerraron más recientemente; «total» dice cuántas coinciden.
create or replace function app.concentrado_buscar(p_texto text, p_meses integer)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_q text := lower(app.sin_acentos(btrim(left(coalesce(p_texto, ''), 120))));
  v_digitos text := regexp_replace(v_q, '\D', '', 'g');
  v_palabras text[] := regexp_split_to_array(v_q, '\s+');
  v_antes date;
  v_ids uuid[];
  v_total integer;
begin
  if v_servicio is null or v_unidad is null or coalesce(app.ambito(), '') <> 'jefe'
     or not coalesce(app.es_jefe(), false) then
    raise exception 'Solo la jefatura y su suplente ven el concentrado' using errcode = '42501';
  end if;
  if p_meses is null or p_meses < 0 or p_meses > 1200 or length(v_q) < 3 then
    raise exception 'Búsqueda no válida' using errcode = '22023';
  end if;
  v_antes := (app.hoy_de_la_unidad(v_unidad) - make_interval(months => p_meses))::date;
  with candidatas as materialized (
    select x.solicitud_id, x.cerrada_el, pa.nss, pa.agregado, pa.nombre_completo,
           cx.diagnostico_cie10 as dx, cx.diagnostico_texto as dx_texto,
           cx.procedimiento_planeado_cie9 as cx9, cx.procedimiento_planeado_texto as cx_texto
      from app.solicitudes_servicio_cierres() x
      join public.solicitudes_externa se on se.id = x.solicitud_id and se.servicio_id = v_servicio
                                        and se.unidad_id = v_unidad
      join public.cirugias cx on cx.id = se.cirugia_id and cx.servicio_id = v_servicio and cx.unidad_id = v_unidad
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
     where not x.abierta and x.cerrada_el < v_antes
  ), dxs as materialized (
    select d.dx, app.diagnostico_de_cirugia(null, d.dx) as nombre from (select distinct dx from candidatas) d
  ), cxs as materialized (
    select d.cx9, app.quirofano_nombre_cie9(null, d.cx9) as nombre from (select distinct cx9 from candidatas) d
  ), hallada as (
    select c.solicitud_id, c.cerrada_el
      from candidatas c
      left join dxs on dxs.dx = c.dx
      left join cxs on cxs.cx9 = c.cx9
     where (length(v_digitos) >= 3 and strpos(c.nss, v_digitos) > 0)
        or strpos(lower(app.sin_acentos(c.nombre_completo)), v_q) > 0
        or strpos(lower(coalesce(c.agregado, '')), v_q) > 0
        or (select bool_and(strpos(t.clinico, p) > 0)
              from unnest(v_palabras) p,
                   (select lower(app.sin_acentos(concat_ws(' ', c.dx, c.dx_texto, dxs.nombre,
                                                           c.cx9, c.cx_texto, cxs.nombre))) as clinico) t)
  )
  select (select array_agg(h.solicitud_id) from (select * from hallada order by cerrada_el desc, solicitud_id limit 50) h),
         (select count(*) from hallada)
    into v_ids, v_total;
  return jsonb_build_object(
    'total', v_total,
    'filas', (select coalesce(jsonb_agg(to_jsonb(d) order by d.enviada_el desc, d.enviada_en desc, d.solicitud_id), '[]')
                from app.solicitudes_servicio_detalle(null, null, coalesce(v_ids, '{}')) d));
end $$;
revoke all on function app.concentrado_buscar(text, integer) from public, anon, authenticated, service_role;
grant execute on function app.concentrado_buscar(text, integer) to authenticated;
comment on function app.concentrado_buscar(text, integer) is
  'Buscador de Quirófano › Solicitudes en las cerradas de antes de los meses mostrados (1317), jefe y suplente. Hasta 50, con el total.';
