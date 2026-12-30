-- 1496 · Los detalles de una cirugía desde la cola «Por programar» de «Mi servicio» (pedido 2026-12-29-128;
-- docs/especificacion/quirofano-mi-servicio.md).
--
--  · app.ms_cola: cada renglón trae «ficha»: agregado, diagnóstico (código y texto), protocolo punto por punto y sangre pedida.
--  · app.ms_puntos_externa y app.ms_puntos_piso: el protocolo punto por punto, con las mismas reglas que ya deciden si está completo
--    (app.mesa_protocolo y app.protocolo_detalle). Aquí no se decide nada nuevo.
--
-- Varias unidades: el servicio y la unidad salen de la sesión.

-- Consulta externa: los tres puntos de su solicitud, con las vigencias del servicio.
create function app.ms_puntos_externa(p_cirugia uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_agg(jsonb_build_object('punto', p.punto, 'fecha', p.fecha, 'vence', p.vence,
                                      'estado', case when p.punto = any (f.faltan) or p.fecha is null or p.fecha > h.hoy or p.vence <= h.hoy
                                                     then 'falta' else 'si' end,
                                      'textos', case when p.punto = any (f.faltan) then '["Le pidieron otro al suspenderla"]'::jsonb
                                                     else '[]'::jsonb end) order by p.o)
    from (select x.* from public.solicitudes_externa x
           where x.cirugia_id = p_cirugia and x.servicio_id = app.servicio_id() and x.unidad_id = app.unidad_id()
             and x.retirada_en is null
           order by x.creado_en desc limit 1) se
   cross join lateral app.config_externa(se.servicio_id) c
   cross join lateral (select app.hoy_de_la_unidad(se.unidad_id) as hoy) h
   cross join lateral (select app.faltan_de_externa(se.id) as faltan) f
   cross join lateral (values
     (1, 'laboratorios', se.labs_fecha, app.vence_protocolo(se.labs_fecha, c.laboratorios)),
     (2, 'vpo', se.vpo_fecha, app.vence_protocolo(se.vpo_fecha, c.vpo)),
     (3, 'vpa', se.vpa_fecha, app.vence_protocolo(se.vpa_fecha, c.vpa))) p (o, punto, fecha, vence)
$$;

-- Piso: lo que dice su protocolo, repartido en sus puntos. Lo que falta trae el mismo texto que en Piso.
create function app.ms_puntos_piso(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  e public.estancias;
  d jsonb;
  labs jsonb;
  vig jsonb;
begin
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = app.unidad_id();
  if e.id is null then
    return null;
  end if;
  d := app.protocolo_detalle(e, app.semaforo_prequirurgico(e), app.protocolo_labs_abiertos(e));
  labs := app.censo_labs_vigentes(e.id);
  vig := app.vigencia_labs_de(e, app.config_censo(v_servicio), labs, app.vigencia_aplica(e));
  return (
    with motivos as (
      select o, m ->> 'texto' as texto,
             case when m ->> 'clave' in ('falta_vpo', 'vpo_no_apto') then 'vpo'
                  when m ->> 'clave' in ('falta_vpa', 'vpa_no_apto') then 'vpa'
                  when m ->> 'clave' in ('falta_hb', 'falta_tp', 'falta_plaquetas', 'falta_glucosa', 'falta_tsh', 'labs_vencidos',
                                         'labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'tomar_tsh') then 'laboratorios'
                  else 'otro' end as punto
        from jsonb_array_elements(d) with ordinality z (m, o)
       where m ->> 'clave' <> 'estado'
    ), puntos as (
      select * from (values
        (1, 'laboratorios', (vig ->> 'vence_el')::date - (vig ->> 'dias')::integer, (vig ->> 'vence_el')::date),
        (2, 'vpo', (app.censo_valoracion_vigente(e.id, 'vpo') ->> 'fecha')::date, null),
        (3, 'vpa', (app.censo_valoracion_vigente(e.id, 'vpa') ->> 'fecha')::date, null),
        (4, 'otro', null, null)) x (o, punto, fecha, vence)
    ), dichos as (
      select p.*, coalesce((select jsonb_agg(m.texto order by m.o) from motivos m where m.punto = p.punto), '[]'::jsonb) as textos
        from puntos p)
    select jsonb_agg(jsonb_build_object('punto', x.punto, 'fecha', x.fecha, 'vence', x.vence, 'textos', x.textos,
                                        'estado', case when jsonb_array_length(x.textos) > 0 then 'falta'
                                                       when x.fecha is null then 'no_pide' else 'si' end) order by x.o)
      from dichos x where x.punto <> 'otro' or jsonb_array_length(x.textos) > 0);
end $$;

-- La sangre que se pidió: paquetes de la cirugía o, si no los dice, los de los donadores de Piso. «sangreLista»: en Piso ya se
-- dijo que están los donadores.
create function app.ms_sangre_de(p_estancia uuid, p_cirugia uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'sangre', coalesce(
      (select c.sangre_paquetes::integer from public.cirugias c where c.id = p_cirugia and c.servicio_id = app.servicio_id()),
      max(case when d.datos ->> 'paquetes' ~ '^[0-9]{1,2}$' then (d.datos ->> 'paquetes')::integer end)),
    'sangreLista', coalesce(bool_or(d.estado = 'resuelto'), false))
    from (select p.datos, p.estado from public.pendientes p
           where p.estancia_id = p_estancia and p.servicio_id = app.servicio_id() and p.tipo = 'donadores' and p.estado <> 'cancelado'
           order by p.creado_en desc, p.id limit 1) d
$$;
revoke all on function app.ms_puntos_externa(uuid), app.ms_puntos_piso(uuid), app.ms_sangre_de(uuid, uuid)
  from public, anon, authenticated, service_role;

do $$
declare
  f regprocedure := 'app.ms_cola()';
  v text := pg_get_functiondef(f);
  c record;
begin
  for c in select * from (values
    ($a$      'subidaEn', app.ms_subida('estancia', e.id), 'urgente', false);$a$,
     $d$      'subidaEn', app.ms_subida('estancia', e.id), 'urgente', false,
      'ficha', jsonb_build_object('agregado', x -> 'agregado', 'cie10', nullif(x ->> 'diagnostico_cie10', ''),
                                  'diagnostico', coalesce(x ->> 'diagnostico', ''), 'puntos', app.ms_puntos_piso(e.id))
               || app.ms_sangre_de(e.id, (x ->> 'cirugia_id')::uuid));$d$),
    ($a$      'subidaEn', app.ms_subida('cirugia', r.id), 'urgente',$a$,
     $d$      'ficha', jsonb_build_object('agregado', r.agregado, 'cie10', r.diagnostico_cie10, 'diagnostico', r.diagnostico,
                                  'puntos', app.ms_puntos_externa(r.id), 'sangre', r.sangre_paquetes),
      'subidaEn', app.ms_subida('cirugia', r.id), 'urgente',$d$),
    ($a$      'subidaEn', app.ms_subida('cirugia', (x ->> 'cirugia_id')::uuid), 'urgente', false);$a$,
     $d$      'subidaEn', app.ms_subida('cirugia', (x ->> 'cirugia_id')::uuid), 'urgente', false,
      'ficha', jsonb_build_object('agregado', x -> 'agregado', 'cie10', nullif(x ->> 'diagnostico_cie10', ''),
                                  'diagnostico', coalesce(x ->> 'diagnostico', ''),
                                  'puntos', case when x ->> 'estancia_id' is not null then app.ms_puntos_piso((x ->> 'estancia_id')::uuid)
                                                 else app.ms_puntos_externa((x ->> 'cirugia_id')::uuid) end)
               || app.ms_sangre_de((x ->> 'estancia_id')::uuid, (x ->> 'cirugia_id')::uuid));$d$)) z (antes, ahora) loop
    if (length(v) - length(replace(v, c.antes, ''))) <> length(c.antes) then
      raise exception 'La función % ya no es la que se esperaba: %', f, c.antes;
    end if;
    v := replace(v, c.antes, c.ahora);
  end loop;
  execute v;
end $$;
