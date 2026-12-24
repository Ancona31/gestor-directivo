-- 1299 · Lecturas más rápidas: misma respuesta, mismo orden y mismos permisos.
--
-- Nada cambia de lo que se ve ni de quién lo ve. Todo sale de la versión vigente de cada función.
--   1. Índice de pendientes por estancia (los cerrados también): el pase, el historial y las reglas
--      leían la tabla del servicio entera. Los que había solo cubren los abiertos.
--   2. app.pase_de_visita_en: a igual hora, desempata por id. Dos pendientes cerrados en el mismo
--      instante salían en el orden que tocara; ahora siempre en el mismo.
--   3. app.ocupacion_en: las camas del servicio se leen una vez, no una por paciente y por conteo.
--   4. app.cobertura_censos: el tamaño de un censo grande se toma de su apuntador, sin
--      descomprimirlo entero. El número es el mismo, byte por byte.
--   5. Funciones chicas que se llaman por paciente o por renglón pasan de sql a plpgsql: una función
--      sql con «set search_path» no se integra en la consulta que la llama y se vuelve a planear en
--      cada consulta; plpgsql conserva su plan en la sesión. Mismo cuerpo; «use_column» deja la misma
--      regla de nombres que sql (gana la columna).

-- ── 1. Pendientes por estancia ─────────────────────────────────────────────────────────────────
create index pendientes_estancia on public.pendientes (servicio_id, estancia_id);

-- ── 2. El pase, con orden estable ──────────────────────────────────────────────────────────────
create or replace function app.pase_de_visita_en(p_ahora timestamptz)
returns jsonb
language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
  v_zona text;
  v_hoy date;
  v_inicio timestamptz;
  v_resultado jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  v_zona := app.zona_horaria_servicio(v_servicio);
  v_hoy := app.fecha_local(p_ahora - interval '7 hours', v_zona);
  select min(v.visto_en) into v_inicio from public.pase_vistos v
   where v.servicio_id = v_servicio and v.fecha = v_hoy and v.persona_id = v_yo and v.anulado_en is null;

  with
  activos as materialized (
    select e.id, e.ingreso_en from public.estancias e
     where e.servicio_id = v_servicio and e.egreso_en is null and e.invalidada_en is null
  ),
  hoy as materialized (
    select v.* from public.pase_vistos v
     where v.servicio_id = v_servicio and v.fecha = v_hoy and v.anulado_en is null
  ),
  hechos as (
    -- Pendientes cerrados (no anulados) de los últimos 14 días y vistos del pase (cualquier día).
    select x.id, x.estancia_id, x.cerrado_en as en, 'pendiente' as clase, x.tipo::text as tipo, x.descripcion,
           x.cierre_decision::text as decision, p.nombre_completo as por,
           app.resultado_de_pendiente(x) as resultado
      from public.pendientes x
      join activos a on a.id = x.estancia_id
      left join public.personal p on p.id = x.cerrado_por and p.servicio_id = v_servicio
     where x.servicio_id = v_servicio and x.estado <> 'abierto'
       and x.cierre_decision is distinct from 'anulado'
       and x.cerrado_en > p_ahora - interval '14 days'
    union all
    select v.id, v.estancia_id, v.visto_en, 'visto', null, null, null, p.nombre_completo, null::jsonb
      from public.pase_vistos v
      join activos a on a.id = v.estancia_id
      left join public.personal p on p.id = v.persona_id and p.servicio_id = v_servicio
     where v.servicio_id = v_servicio and v.anulado_en is null and v.visto_en > p_ahora - interval '14 days'
  ),
  ultimos as (
    select h.*, row_number() over (partition by h.estancia_id order by h.en desc, h.id) as n from hechos h
  ),
  ayer as (
    -- Los que ya estaban internados ayer (ingresaron antes del fin de ese día de guardia) y nadie
    -- marcó en el pase de ayer.
    select a.id from activos a
     where app.fecha_local(a.ingreso_en - interval '7 hours', v_zona) < v_hoy
       and not exists (select from public.pase_vistos v
                        where v.servicio_id = v_servicio and v.estancia_id = a.id
                          and v.fecha = v_hoy - 1 and v.anulado_en is null)
  )
  select jsonb_build_object(
    'fecha', v_hoy,
    'generado_en', p_ahora,
    -- Zona de la unidad: la pantalla dice «Hoy 08:12» con la hora de pared de la unidad.
    'zona', v_zona,
    'yo', v_yo,
    'vistos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', h.id, 'estancia_id', h.estancia_id, 'persona_id', h.persona_id,
               'nombre', p.nombre_completo, 'visto_en', h.visto_en, 'mio', h.persona_id = v_yo)
             order by h.visto_en, h.id)
        from hoy h
        join activos a on a.id = h.estancia_id
        left join public.personal p on p.id = h.persona_id and p.servicio_id = v_servicio), '[]'::jsonb),
    'mi_inicio', v_inicio,
    -- Pendientes que agregó a mano quien mira desde su primer visto de hoy (aproximación de «nació
    -- en el pase» mientras el pendiente no traiga su origen; ver el reporte p2).
    'agregados', case when v_inicio is null then 0 else (
      select count(*) from public.pendientes x
       where x.servicio_id = v_servicio and x.creado_por = v_yo and x.origen = 'manual'
         and x.creado_en >= v_inicio) end,
    -- Del servicio, para la línea del jefe: pacientes vistos hoy por alguien y pendientes agregados a
    -- mano hoy (desde el inicio del día de guardia).
    'vistos_servicio', (select count(distinct h.estancia_id) from hoy h join activos a on a.id = h.estancia_id),
    'agregados_servicio', (
      select count(*) from public.pendientes x
       where x.servicio_id = v_servicio and x.origen = 'manual'
         and app.fecha_local(x.creado_en - interval '7 hours', v_zona) = v_hoy),
    'ultimos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'estancia_id', u.estancia_id, 'en', u.en, 'clase', u.clase, 'tipo', u.tipo,
               'descripcion', u.descripcion, 'decision', u.decision, 'por', u.por, 'resultado', u.resultado)
             order by u.estancia_id, u.en desc, u.id)
        from ultimos u where u.n <= 10), '[]'::jsonb),
    'ayer_sin_ver', coalesce((select jsonb_agg(y.id) from ayer y), '[]'::jsonb),
    'hubo_pase_ayer', exists (select from public.pase_vistos v
                               where v.servicio_id = v_servicio and v.fecha = v_hoy - 1 and v.anulado_en is null)
  ) into v_resultado;
  return v_resultado;
end $$;

-- ── 3. Ocupación: las camas, una sola vez ──────────────────────────────────────────────────────
create or replace function app.ocupacion_en(p_servicio uuid, p_instante timestamptz)
returns table (instante timestamptz, en_vivo boolean, camas_censables integer, camas_fuente text, pacientes
  integer, en_cama_propia integer, fuera_cama_guardada integer, fuera_de_catalogo integer, prestadas
  integer, a_cargo_de_otro integer, esperando_cama integer, fuera_cama_liberada integer,
  a_cargo_de_otro_conserva_cama integer, carga_real integer, camas_propias_ocupadas integer, carga_real_pct
  integer, camas_propias_pct integer, aproximado text[], esperando_recuperacion integer,
  esperando_otro_lugar integer)
language sql stable
set search_path = pg_catalog, public, pg_temp
as $$
  with p as (
    select coalesce(p_instante, 'infinity'::timestamptz) as t,
           coalesce(p_instante, 'infinity'::timestamptz) = 'infinity'::timestamptz as vivo
  ), e as (
    select x.id, x.servicio_id, x.cama, x.cama_ajena, p.t, p.vivo,
           s.id is not null as fuera,
           coalesce(s.cama_liberada_en < p.t, false) as liberada,
           -- Lugar de la espera vigente en el instante (ahora: la abierta); null si no esperaba.
           (select w.lugar from public.esperas_de_cama w
             where w.estancia_id = x.id and w.servicio_id = x.servicio_id
               and case when p.vivo then w.hasta is null
                        else w.desde < p.t and (w.hasta is null or w.hasta >= p.t) end
             order by w.secuencia desc limit 1) as espera_lugar,
           exists (select from public.pendientes q
                    where q.estancia_id = x.id and q.servicio_id = x.servicio_id
                      and q.tipo = 'a_cargo_otro_servicio'
                      and q.creado_en < p.t and (q.cerrado_en is null or q.cerrado_en >= p.t))
           or exists (select from public.manejos_conjuntos mc
                       where mc.estancia_id = x.id and mc.servicio_id = x.servicio_id
                         and mc.iniciado_en < p.t and (mc.concluido_en is null or mc.concluido_en >= p.t)
                         and mc.conclusion is distinct from 'deshecho') as de_otro
      from public.estancias x
      cross join p
      left join lateral (select y.id, y.cama_liberada_en from public.salidas_de_unidad y
                          where y.estancia_id = x.id and y.servicio_id = x.servicio_id
                            and y.cierre is distinct from 'deshecho'
                            and y.salio_en < p.t and (y.cerrada_en is null or y.cerrada_en >= p.t)
                          order by y.salio_en desc limit 1) s on true
     where x.servicio_id = p_servicio
       and x.invalidada_en is null and x.egreso_tipo is distinct from 'registro_invalido'
       and x.ingreso_en < p.t and (x.egreso_en is null or x.egreso_en >= p.t)
  ), camas as materialized (
    -- Lo mismo que app.cama_censable, leído una vez: sin camas activas no hay catálogo que comparar.
    select coalesce(array_agg(upper(k.identificador)), '{}') as ids
      from public.camas k where k.servicio_id = p_servicio and k.activa
  ), c as materialized (
    select e.*,
           case
             when e.fuera and ((e.cama is null and not e.cama_ajena) or (not e.vivo and e.liberada))
               then 'fuera_cama_liberada'
             -- Esperando cama: ahora, sin cama y en la unidad; antes, con su espera abierta. Por lugar.
             when (e.vivo and e.cama is null and not e.cama_ajena)
                  or (not e.vivo and e.espera_lugar is not null) then
               case coalesce(e.espera_lugar, 'urgencias')
                 when 'recuperacion' then 'esperando_recuperacion'
                 when 'otro' then 'esperando_otro_lugar'
                 else 'esperando_cama' end
             when e.cama_ajena then case when e.de_otro then 'a_cargo_de_otro' else 'prestadas' end
             when e.cama is null then 'en_cama_propia'
             when cardinality(camas.ids) > 0 and not (upper(trim(e.cama)) = any (camas.ids)) then 'fuera_de_catalogo'
             when e.fuera then 'fuera_cama_guardada'
             else 'en_cama_propia' end as cat
      from e cross join camas
  ), n as (
    select count(*)::integer as pacientes,
           count(*) filter (where cat = 'en_cama_propia')::integer as propia,
           count(*) filter (where cat = 'fuera_cama_guardada')::integer as guardada,
           count(*) filter (where cat = 'fuera_de_catalogo')::integer as catalogo,
           count(*) filter (where cat = 'prestadas')::integer as prestadas,
           count(*) filter (where cat = 'a_cargo_de_otro')::integer as de_otro,
           count(*) filter (where cat = 'esperando_cama')::integer as esperando,
           count(*) filter (where cat = 'esperando_recuperacion')::integer as recuperacion,
           count(*) filter (where cat = 'esperando_otro_lugar')::integer as otro_lugar,
           count(*) filter (where cat = 'fuera_cama_liberada')::integer as liberada,
           count(*) filter (where de_otro and cat in ('en_cama_propia', 'fuera_cama_guardada', 'fuera_de_catalogo'))::integer
             as de_otro_propia
      from c
  ), k as (
    select n.*,
           n.pacientes - n.liberada
             - case when app.ocupacion_cuenta_a_cargo_de_otro() then 0 else n.de_otro + n.de_otro_propia end as carga,
           n.propia + n.guardada as propias
      from n
  )
  select p.t, p.vivo, cc.camas, cc.fuente,
         k.pacientes, k.propia, k.guardada, k.catalogo, k.prestadas, k.de_otro, k.esperando, k.liberada,
         k.de_otro_propia, k.carga, k.propias,
         case when cc.camas > 0 then round(100.0 * k.carga / cc.camas)::integer end,
         case when cc.camas > 0 then round(100.0 * k.propias / cc.camas)::integer end,
         case when p.vivo then '{}'::text[]
              else array['camas_censables', 'en_cama_propia', 'fuera_cama_guardada', 'fuera_de_catalogo',
                         'prestadas', 'a_cargo_de_otro', 'a_cargo_de_otro_conserva_cama',
                         'camas_propias_ocupadas'] end,
         k.recuperacion, k.otro_lugar
    from k cross join p
    left join lateral app.camas_censables_servicio(p_servicio) cc on true
$$;

-- ── 4. Tamaño de los censos guardados ──────────────────────────────────────────────────────────
create or replace function app.cobertura_censos(p_servicio uuid, p_desde date, p_hasta date)
returns table (copias integer, exportadas integer, bytes bigint, ultima_exportacion timestamptz)
language sql stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select count(*)::integer,
         count(*) filter (where x.cubierta)::integer,
         -- Un valor de más de 2,032 bytes siempre está fuera del renglón: ahí pg_column_size lee el
         -- apuntador, que no cuenta los 4 bytes de cabecera que sí cuenta app.bytes_de_censo (164 = 160 + 4).
         -- El resto se mide con ella, buscando la fila aparte: nombrar aquí la fila entera traería el
         -- contenido de todas.
         coalesce(sum(case when pg_column_size(c.contenido) > 2032
                           then pg_column_size(c.contenido)::bigint + 164
                           else (select app.bytes_de_censo(y) from public.censos_diarios y where y.id = c.id) end), 0)::bigint,
         max(x.ultima)
    from public.censos_diarios c
    cross join lateral (
      select bool_or(true) is true as cubierta, max(e.creado_en) as ultima
        from public.exportaciones_censos e
       where e.servicio_id = c.servicio_id and e.unidad_id = c.unidad_id
         and c.fecha between e.desde and e.hasta and c.tomado_en <= e.cubre_hasta) x
   where c.servicio_id = p_servicio and c.fecha between p_desde and p_hasta
$$;

-- ── 5. Funciones chicas con plan guardado ──────────────────────────────────────────────────────
create or replace function app.config_censo(servicio uuid)
returns jsonb
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  with c as (
    select cs.umbrales, cs.banderas from public.configuracion_servicio cs
     where cs.servicio_id = config_censo.servicio
  ), sobre as (
    select jsonb_strip_nulls(jsonb_build_object(
             'hb_baja', (select umbrales -> 'hb_minima_cirugia' from c),
             'hb_transfusion', (select umbrales -> 'hb_critica_posquirurgica' from c),
             'edad_valoracion', (select umbrales -> 'edad_valoracion_prequirurgica' from c),
             'estancia_prolongada_dias', (select umbrales -> 'estancia_prolongada_dias' from c),
             'alerta_listo_alta_dias', (select umbrales -> 'alerta_listo_alta_dias' from c),
             'alerta_en_evolucion_dias', (select umbrales -> 'alerta_en_evolucion_dias' from c)))
           || coalesce((select case when jsonb_typeof(banderas -> 'censo') = 'object'
                                    then banderas -> 'censo' end from c), '{}'::jsonb) as o
  )
  select jsonb_object_agg(f.key,
           case when f.key = 'glucosa_normal_min'
                  then app.glucosa_normal(config_censo.servicio) -> 'min'
                when f.key = 'glucosa_normal_max'
                  then app.glucosa_normal(config_censo.servicio) -> 'max'
                when f.key = 'espera_cama_alerta_horas'
                  then to_jsonb(app.umbral_espera_cama(config_censo.servicio))
                when f.key = 'entrega_hora_corte'
                  then to_jsonb(to_char(app.hora_corte_entrega(config_censo.servicio), 'HH24:MI'))
                when jsonb_typeof(s.o -> f.key) is distinct from jsonb_typeof(f.value) then f.value
                -- 0254: los números con rango, dentro de su rango (y enteros donde la función los
                -- pide enteros); si no, el de fábrica.
                when app.rango_bandera_censo(f.key) is not null
                  then case when (s.o ->> f.key)::numeric <@ app.rango_bandera_censo(f.key)
                                 and (s.o ->> f.key)::numeric = trunc((s.o ->> f.key)::numeric)
                            then s.o -> f.key else f.value end
                when f.key = 'tratante_modo'
                  then case when s.o ->> f.key in ('quien_ingresa', 'rol_al_ingresar', 'rol_al_asignar_cama')
                            then s.o -> f.key else f.value end
                when f.key = 'unidades_destino'
                  then case when jsonb_array_length(s.o -> f.key) <= 40
                                 and not exists (select from jsonb_array_elements(s.o -> f.key) u
                                                  where jsonb_typeof(u) <> 'string')
                            then s.o -> f.key else f.value end
                else s.o -> f.key end)
    from jsonb_each(app.censo_valores_de_fabrica()) f cross join sobre s
  );
end $$;

create or replace function app.umbral_espera_cama(p_servicio uuid)
returns integer
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  select coalesce(
    (select case when jsonb_typeof(c.banderas #> '{censo,espera_cama_alerta_horas}') = 'number'
                  and (c.banderas #>> '{censo,espera_cama_alerta_horas}')::numeric between 1 and 72
                 then (c.banderas #>> '{censo,espera_cama_alerta_horas}')::numeric::integer end
       from public.configuracion_servicio c
      where c.servicio_id = p_servicio),
    app.umbral_urgencias_por_tipo(p_servicio),
    8)
  );
end $$;

create or replace function app.umbral_urgencias_por_tipo(p_servicio uuid)
returns integer
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  select case app.nivel_de_tipo_hospital(u.tipo_hospital) when 2 then 12 when 3 then 8 end
    from public.servicios s
    join public.unidades u on u.id = s.unidad_id
   where s.id = p_servicio
  );
end $$;

create or replace function app.hora_corte_entrega(p_servicio uuid)
returns time without time zone
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  select coalesce(
    (select case when c.banderas #>> '{censo,entrega_hora_corte}' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                  and (c.banderas #>> '{censo,entrega_hora_corte}')::time between time '07:15' and time '19:00'
                 then (c.banderas #>> '{censo,entrega_hora_corte}')::time end
       from public.configuracion_servicio c
      where c.servicio_id = p_servicio),
    time '09:00')
  );
end $$;

create or replace function app.bateria_resultado_json(b public.baterias_laboratorio)
returns jsonb
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  with cfg as materialized (select app.config_censo(b.servicio_id) as c),
  fijos as (
    select k.clave, k.orden, k.valor, l.anulado_en is not null as anulado,
           case k.clave
             when 'hb' then k.valor < (cfg.c ->> 'hb_baja')::numeric
             when 'tp' then k.valor > (cfg.c ->> 'tp_prolongado_seg')::numeric
             when 'plaquetas' then k.valor < (cfg.c ->> 'plaquetas_bajas')::numeric
             when 'glucosa' then k.valor > (cfg.c ->> 'glucosa_no_operable')::numeric
                                 or k.valor < (cfg.c ->> 'glucosa_normal_min')::numeric
             when 'tsh' then k.valor > (cfg.c ->> 'tsh_critica')::numeric end as fuera,
           k.clave = 'glucosa' and k.valor > (cfg.c ->> 'glucosa_normal_max')::numeric
             and k.valor <= (cfg.c ->> 'glucosa_no_operable')::numeric as alerta
      from public.laboratorios l
      cross join cfg
      cross join lateral (values ('hb', 1, l.hb), ('tp', 2, l.tp_seg), ('plaquetas', 3, l.plaquetas::numeric),
                                 ('glucosa', 4, l.glucosa), ('tsh', 5, l.tsh)) as k (clave, orden, valor)
     where l.bateria_id = b.id and l.estancia_id = b.estancia_id and k.valor is not null
  )
  select jsonb_build_object(
    'bateria_id', b.id, 'tomado_en', b.tomado_en, 'con_hora', b.con_hora, 'contexto', b.contexto,
    'valores', coalesce((select jsonb_agg(jsonb_build_object('clave', f.clave, 'valor', f.valor,
                                                            'fuera', coalesce(f.fuera, false),
                                                            'alerta', coalesce(f.alerta, false),
                                                            'anulado', f.anulado)
                                          order by f.anulado, f.orden) from fijos f), '[]'::jsonb),
    'otros', coalesce((select jsonb_agg(jsonb_build_object('nombre', o.nombre, 'valor', o.valor, 'unidad', o.unidad,
                                                          'anulado', o.anulado_en is not null)
                                        order by o.secuencia)
                         from public.laboratorios_personalizados o
                        where o.bateria_id = b.id and o.estancia_id = b.estancia_id), '[]'::jsonb))
  );
end $$;

create or replace function app.hilo_linaje(p_madre uuid)
returns uuid[]
language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  with recursive l as (
    select p.id, p.anterior_id, p.tipo, 1 as n from public.pendientes p where p.id = p_madre
    union all
    select a.id, a.anterior_id, a.tipo, l.n + 1
      from l join public.pendientes a on a.id = l.anterior_id and a.tipo = l.tipo
     where l.n < 12
  )
  select coalesce(array_agg(l.id order by l.n), array[]::uuid[]) from l
  );
end $$;

create or replace function app.hilo_descendientes(p_nodo uuid)
returns table (hijo_id uuid, padre_id uuid, nivel integer, pedido_id uuid, vuelta_id uuid, pedido_por text,
  pedido_en timestamptz)
language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return query
  with recursive d as (
    select p.hijo_id, p.padre_id, 1 as nivel, p.id as pedido_id, p.vuelta_id, p.pedido_por, p.creado_en,
           array[p.padre_id, p.hijo_id] as camino
      from public.valoracion_pedidos p
     where p.padre_id = p_nodo and p.retirado_en is null
    union all
    select p.hijo_id, p.padre_id, d.nivel + 1, p.id, p.vuelta_id, p.pedido_por, p.creado_en, d.camino || p.hijo_id
      from d join public.valoracion_pedidos p on p.padre_id = d.hijo_id and p.retirado_en is null
     where not p.hijo_id = any (d.camino) and d.nivel < 8
  )
  select distinct on (d.hijo_id) d.hijo_id, d.padre_id, d.nivel, d.pedido_id, d.vuelta_id, d.pedido_por, d.creado_en
    from d
   order by d.hijo_id, d.nivel, d.creado_en;
end $$;

create or replace function app.tramos_de_la_unidad(p_unidad uuid, p_desde date, p_hasta date, p_sala uuid
  default NULL::uuid)
returns table (sala_id uuid, fecha date, turno public.turno_quirurgico, asignacion public.asignacion_tramo,
  servicio_hospital_id uuid, ofrecido boolean, excepcion_id uuid)
language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return query
  select r.sala_id, r.fecha, r.turno, r.asignacion, r.servicio_hospital_id,
         r.asignacion = 'servicio' and r.ofrece_huecos, r.excepcion_id
    from (
      select s.id as sala_id, d::date as fecha, t.turno, s.ofrece_huecos,
             case
               when ex.id is not null then ex.asignacion
               when not (t.turno = any (s.turnos))
                    or (extract(isodow from d) >= 6 and not s.opera_fin_de_semana) then 'sin_turno'
               when s.fija_servicio_hospital_id is not null and st.asignacion = 'sin_turno' then 'sin_turno'
               when s.fija_servicio_hospital_id is not null then 'servicio'
               else coalesce(st.asignacion, 'sin_turno')
             end::public.asignacion_tramo as asignacion,
             case
               when ex.id is not null then ex.servicio_hospital_id
               when not (t.turno = any (s.turnos))
                    or (extract(isodow from d) >= 6 and not s.opera_fin_de_semana) then null
               when s.fija_servicio_hospital_id is not null and st.asignacion = 'sin_turno' then null
               when s.fija_servicio_hospital_id is not null then s.fija_servicio_hospital_id
               else st.servicio_hospital_id
             end as servicio_hospital_id,
             ex.id as excepcion_id,
             s.orden, s.nombre
        from public.salas s
        cross join generate_series(p_desde, p_hasta, interval '1 day') d
        cross join unnest(enum_range(null::public.turno_quirurgico)) t (turno)
        left join public.sala_semana_tipo st
          on st.unidad_id = s.unidad_id and st.sala_id = s.id
         and st.dia_semana = extract(isodow from d) and st.turno = t.turno
        left join lateral (
          select e.id, e.asignacion, e.servicio_hospital_id
            from public.sala_excepciones e
           where e.unidad_id = s.unidad_id and e.sala_id = s.id and e.fecha = d::date and e.anulada_en is null
             and (e.turno = t.turno or e.turno is null)
           order by e.turno nulls last
           limit 1) ex on true
       where s.unidad_id = p_unidad and s.quitada_en is null
         and (p_sala is null or s.id = p_sala)
    ) r
   order by r.fecha, r.orden, r.nombre, r.sala_id, r.turno;
end $$;

create or replace function app.urgencia_de(p_estancia uuid)
returns jsonb
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  select jsonb_build_object('tipo', d.tipo, 'nota', d.nota, 'en', d.decidida_en, 'decision_id', d.id,
                            'por', (select x.nombre_completo from public.personal x where x.id = d.decidida_por))
    from public.valoracion_decisiones d
    join public.estancias e on e.id = d.estancia_id and e.servicio_id = d.servicio_id and e.egreso_en is null
   where d.estancia_id = p_estancia and d.decision = 'se_opera_con_riesgo' and d.anulada_en is null
   order by d.decidida_en desc, d.orden desc
   limit 1
  );
end $$;

create or replace function app.vpa_exigida(e public.estancias)
returns boolean
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  select coalesce(e.requiere_protocolo, false) and e.egreso_en is null and e.invalidada_en is null
     and e.estado in ('recien_ingresado', 'listo_para_programar', 'programado')
     and coalesce(app.censo_valoracion_vigente(e.id, 'vpa') ->> 'resultado', '')
           not in ('apto', 'apto_con_recomendaciones', 'condicionada', 'no_apto')
     and (e.grave or app.urgencia_de(e.id) is null)
  );
end $$;

create or replace function app.labs_ultimos(p_estancia uuid)
returns jsonb
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  with m as (
    select k.clave, k.valor, k.unidad, l.tomado_en, l.secuencia, false as otro
      from public.laboratorios l
     cross join lateral (values ('hb', l.hb, null::text), ('tp', l.tp_seg, null), ('inr', l.inr, null),
                                ('ttpa', l.ttpa_seg, null), ('plaquetas', l.plaquetas::numeric, null),
                                ('glucosa', l.glucosa, null), ('creatinina', l.creatinina, null),
                                ('pcr', l.pcr, l.pcr_unidad), ('procalcitonina', l.procalcitonina, null),
                                ('tsh', l.tsh, null)) k (clave, valor, unidad)
     where l.estancia_id = p_estancia and l.servicio_id = app.servicio_id() and l.anulado_en is null
       and k.valor is not null
    union all
    select c.clave, p.valor_numero, app.lab_unidad_de(c.clave, p.unidad), p.tomado_en, p.secuencia, true
      from public.laboratorios_personalizados p
     cross join lateral (select app.lab_clave_de_nombre(p.nombre) as clave) c
     where p.estancia_id = p_estancia and p.servicio_id = app.servicio_id() and p.anulado_en is null
       and p.valor_numero is not null and c.clave is not null
       and app.lab_unidad_de(c.clave, p.unidad) is not null
  ),
  o as (
    select m.*, row_number() over (partition by m.clave order by m.tomado_en desc, m.otro, m.secuencia desc) as n
      from m
  )
  select coalesce(jsonb_object_agg(y.clave, y.x), '{}'::jsonb)
    from (select o.clave,
                 jsonb_agg(jsonb_build_object('valor', o.valor, 'unidad', o.unidad, 'tomado_en', o.tomado_en,
                                              'otro', o.otro) order by o.n) as x
            from o where o.n <= 2 group by o.clave) y
  );
end $$;

create or replace function app.protocolo_detenciones(e public.estancias)
returns jsonb
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  select coalesce(jsonb_agg(jsonb_build_object(
           'clave', 'detencion', 'nivel', 'amarillo', 'detencion_id', x.id, 'pendiente_id', x.pendiente_id,
           'texto', case x.motivo when 'piel_infeccion' then 'Piel o infección en el sitio: ' || x.texto else x.texto end)
           order by x.creado_en, x.id), '[]'::jsonb)
    from public.pendientes p
    join public.programar_detenciones x
      on x.estancia_id = e.id and x.programar_id = coalesce(p.nacio_de, p.id)
     and x.terminada_en is null and x.motivo in ('piel_infeccion', 'otro')
   where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.tipo = 'programar_cirugia'
     and p.estado = 'abierto'
  );
end $$;

create or replace function app.protocolo_labs_abiertos(e public.estancias)
returns text[]
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  select array(select distinct x.tipo::text from public.pendientes x
                where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'abierto'
                  and x.tipo in ('labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'tomar_tsh')
                order by 1)
  );
end $$;

create or replace function app.censo_valoracion_vigente(estancia uuid, tipo public.tipo_valoracion)
returns jsonb
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  select jsonb_build_object('valoracion_id', v.id, 'resultado', v.resultado, 'fecha', v.fecha,
                            'riesgo', v.riesgo, 'nota', v.nota, 'valoro', v.valoro)
    from public.valoraciones v
   where v.estancia_id = censo_valoracion_vigente.estancia and v.tipo = censo_valoracion_vigente.tipo
     and v.anulado_en is null
   order by v.fecha desc, v.secuencia desc
   limit 1
  );
end $$;

create or replace function app.censo_labs_vigentes(estancia uuid)
returns jsonb
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  select jsonb_build_object(
    'hb', (select jsonb_build_object('valor', l.hb, 'tomado_en', l.tomado_en, 'contexto', l.contexto,
                                     'laboratorio_id', l.id)
             from public.laboratorios l
            where l.estancia_id = censo_labs_vigentes.estancia and l.anulado_en is null and l.hb is not null
            order by l.tomado_en desc, l.secuencia desc limit 1),
    'tp', (select jsonb_build_object('valor', l.tp_seg, 'tomado_en', l.tomado_en, 'contexto', l.contexto,
                                     'laboratorio_id', l.id)
             from public.laboratorios l
            where l.estancia_id = censo_labs_vigentes.estancia and l.anulado_en is null and l.tp_seg is not null
            order by l.tomado_en desc, l.secuencia desc limit 1),
    'plaquetas', (select jsonb_build_object('valor', l.plaquetas, 'tomado_en', l.tomado_en,
                                            'contexto', l.contexto, 'laboratorio_id', l.id)
             from public.laboratorios l
            where l.estancia_id = censo_labs_vigentes.estancia and l.anulado_en is null and l.plaquetas is not null
            order by l.tomado_en desc, l.secuencia desc limit 1),
    'glucosa', (select jsonb_build_object('valor', l.glucosa, 'tomado_en', l.tomado_en,
                                          'contexto', l.contexto, 'laboratorio_id', l.id)
             from public.laboratorios l
            where l.estancia_id = censo_labs_vigentes.estancia and l.anulado_en is null and l.glucosa is not null
            order by l.tomado_en desc, l.secuencia desc limit 1),
    'tsh', (select jsonb_build_object('valor', l.tsh, 'tomado_en', l.tomado_en, 'contexto', l.contexto,
                                      'laboratorio_id', l.id)
             from public.laboratorios l
            where l.estancia_id = censo_labs_vigentes.estancia and l.anulado_en is null and l.tsh is not null
            order by l.tomado_en desc, l.secuencia desc limit 1))
  );
end $$;

create or replace function app.mesa_filas_turno(p_unidad uuid, p_sala uuid, p_fecha date, p_turno
  public.turno_quirurgico, p_excluir uuid default NULL::uuid)
returns table (espacio smallint, duracion_min integer, turno_completo boolean, hora_fija boolean, inicio_min
  integer, fin_min integer, programacion_id uuid, es_bloqueo boolean)
language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return query
  select x.espacio, (extract(epoch from x.fin - x.inicio) / 60)::integer, x.turno_completo, x.hora_fija,
         app.mesa_minuto_de(p_unidad, p_fecha, x.inicio), app.mesa_minuto_de(p_unidad, p_fecha, x.fin), x.id, false
    from public.programaciones_quirofano x
   where x.unidad_id = p_unidad and x.sala_id = p_sala and x.fecha = p_fecha and x.turno = p_turno
     and x.liberada_en is null and x.espacio is not null
     and (p_excluir is null or x.id <> p_excluir)
  union all
  select b.espacio, b.duracion_min, b.turno_completo, false, null, null, b.programacion_id, true
    from public.mesa_bloqueos b
   where b.unidad_id = p_unidad and b.sala_id = p_sala and b.fecha = p_fecha and b.turno = p_turno
     and b.liberado_en is null
  union all
  -- 1201: el préstamo libre reserva el tiempo de sala de fábrica en su espacio.
  select r.espacio, app.ms_tiempo_sala(p_unidad), r.turno_completo, false, null, null, r.id, true
    from public.mesa_prestamos r
   where r.unidad_id = p_unidad and r.sala_id = p_sala and r.fecha = p_fecha and r.turno = p_turno
     and r.recuperado_en is null and r.tomado_en is null
     and (p_excluir is null or r.id <> p_excluir);
end $$;

create or replace function app.vigencia_aplica(e public.estancias)
returns boolean
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  select app.vigencia_aplica_de(e, exists (select from public.cirugias c
                                            where c.estancia_id = e.id and c.estado = 'realizada'))
  );
end $$;

create or replace function app.cama_censable(servicio uuid, cama text)
returns boolean
language plpgsql stable
set search_path = pg_catalog, public, pg_temp
as $$
#variable_conflict use_column
begin
  return (
  select case when not exists (select from public.camas c where c.servicio_id = cama_censable.servicio and c.activa)
              then null
              when cama_censable.cama is null then null
              else exists (select from public.camas c where c.servicio_id = cama_censable.servicio and c.activa
                              and upper(c.identificador) = upper(trim(cama_censable.cama))) end
  );
end $$;
