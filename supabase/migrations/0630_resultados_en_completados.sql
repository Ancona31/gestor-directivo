-- 0630 · Todo pendiente completado muestra su resultado ahí mismo (t1; Ángel, 6 dic:
-- docs/especificacion/origen/resultados-en-completados.md).
--
-- Ángel completó una Hb posquirúrgica capturando el valor: en «Otros pendientes completados» decía
-- «Hecho… tardó…» pero no el valor («¿dónde quedan?»). «Parte del pase de visita es corroborar que
-- los pendientes previos se hayan hecho.»
--
-- Auditoría (docs/estado/reportes/t1-resultados-en-completados.md): de todo lo que cierra un
-- pendiente, solo dos resultados NO quedaban ligados a él por id:
--   · la batería de laboratorio (fn_capturar_bateria, fn_completar_ingreso, captura suelta de la
--     ficha): el pendiente se cerraba por TIPO (censo_cerrar_pendientes) o por el id que mandaba la
--     pantalla, pero la batería no decía qué pendiente cerró;
--   · la valoración VPO/VPA (fn_capturar_valoracion): ídem.
-- Lo demás ya va por id: fotos (adjuntos.pendiente_id), hoja impresa (pendiente_solicitudes,
-- formatos_emitidos), vuelta de serie (pendiente_serie_vueltas), respuesta de interconsulta
-- (valoracion_vueltas.nodo_id), actualización diaria (pendiente_actualizaciones) y la nota de cierre
-- en la propia fila (pendiente simple, transfusión, «Ya está», no aplica, anulado).
--
-- 1. public.pendiente_resultados: el enlace pendiente ↔ batería o valoración, escrito por la base en
--    la misma operación que cierra el pendiente. Inmutable; RLS activo y forzado; sin escritura
--    directa ni delete; sus únicos incluyen el servicio.
--    Cómo se escribe sin tocar las funciones que cierran (las cambia otro escritor; desde 0606 la
--    captura de Hb posquirúrgica cierra solo la más antigua): al insertar una batería o una
--    valoración, un disparador la anota en la transacción (set_config local) con la estancia y el
--    instante de la SENTENCIA; al pasar un pendiente de «abierto» a «resuelto», otro disparador lo
--    liga con lo anotado de su estancia en esa misma sentencia, solo si es de su clase (batería →
--    pendientes de laboratorio; valoración → el pendiente de su mismo tipo). Es por id: se liga el
--    pendiente que de verdad se cerró, nunca «el del tipo».
-- 2. Cerrados antes de 0630 (sin enlace): regla de lectura determinista, sin tocar datos.
--    · Laboratorio: la batería de la misma estancia y servicio creada en la MISMA transacción que el
--      cierre (baterias.creado_en = pendientes.cerrado_en: las dos son now() de la transacción) y con
--      el valor que el tipo pide (Hb para la Hb posquirúrgica, TSH para «Tomar TSH», cualquiera para
--      los demás) → «misma_captura». Si no hay, la última batería con ese valor capturada entre el
--      nacimiento y el cierre del pendiente → «aproximado» (la pantalla lo dice).
--    · Valoración: la de la misma estancia y tipo creada en la misma transacción que el cierre.
--    · Corte: app.resultados_ligados_desde() (el instante en que corrió esta migración); lo cerrado
--      después sin enlace es «Completado sin resultado capturado».
-- 3. app.resultado_de_pendiente(p): lo que se registró al cerrar (laboratorios con lo fuera de
--    rango según la configuración del servicio, valoraciones, solicitud y actualización). Va en cada
--    renglón del historial (app.pendiente_historial_json), en «Lo último» del pase y en «Pendientes
--    de hoy».
-- 4. app.ultimo_pase_de(estancia, ahora): desde cuándo cuenta «Desde el último pase» (ver la
--    definición abajo). Lo trae app.historial_pendientes.
--
-- Reglas de varias unidades: la tabla lleva unidad_id y servicio_id con llaves compuestas a
-- servicios, estancias, pendientes, baterías y valoraciones; la política filtra por
-- app.servicio_id(). Las funciones security definer toman el servicio de la sesión en su primera
-- línea; los disparadores toman el de la fila (que ya pasó por la función que la escribió). Sin zona
-- fija: el día de guardia sale de app.dia_de_guardia_de (zona de la unidad del servicio).

-- ── 1. Enlace pendiente ↔ resultado ───────────────────────────────────────────
create table public.pendiente_resultados (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  pendiente_id uuid not null,
  bateria_id uuid,
  valoracion_id uuid,
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (pendiente_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (pendiente_id, estancia_id) references public.pendientes (id, estancia_id),
  foreign key (bateria_id, estancia_id) references public.baterias_laboratorio (id, estancia_id),
  foreign key (valoracion_id, servicio_id) references public.valoraciones (id, servicio_id),
  constraint pendiente_resultados_uno check (num_nonnulls(bateria_id, valoracion_id) = 1)
);
comment on table public.pendiente_resultados is
  'El resultado con que se cerró un pendiente (0630): la batería o la valoración, por id. Lo escribe la base al cerrar. Inmutable.';
create unique index pendiente_resultados_bateria on public.pendiente_resultados (servicio_id, pendiente_id, bateria_id)
  where bateria_id is not null;
create unique index pendiente_resultados_valoracion
  on public.pendiente_resultados (servicio_id, pendiente_id, valoracion_id) where valoracion_id is not null;
create index pendiente_resultados_pendiente on public.pendiente_resultados (pendiente_id);
create trigger inmutable before update or delete on public.pendiente_resultados
  for each row execute function app.impedir_cambios();

alter table public.pendiente_resultados enable row level security;
alter table public.pendiente_resultados force row level security;
revoke all on public.pendiente_resultados from public, anon, authenticated, service_role;
grant select on public.pendiente_resultados to authenticated;
create policy pendiente_resultados_leer on public.pendiente_resultados for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.pendiente_resultados');

-- Corte de la regla de lectura (2): el instante en que corrió esta migración en ESTA base.
do $$
begin
  execute format($f$create function app.resultados_ligados_desde() returns timestamptz
    language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $c$ select %L::timestamptz $c$ $f$,
    now());
end $$;
comment on function app.resultados_ligados_desde() is
  'Instante de la migración 0630: lo cerrado antes sin enlace usa la regla de lectura; lo de después, solo el enlace.';

-- Tipos que se cierran con una batería (los mismos que app.tipos_que_cierra_la_bateria, 0593).
create or replace function app.tipos_con_resultado_de_laboratorio() returns public.tipo_pendiente[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'hb_posquirurgica',
               'tomar_tsh']::public.tipo_pendiente[]
$$;

-- Lo anotado en la transacción: {"<estancia>": {"s": instante de la sentencia, "b": batería, "v": valoración}}.
-- Solo la ÚLTIMA de cada clase: cada captura inserta su batería y enseguida cierra lo suyo; si una
-- misma sentencia captura dos veces (un guion), el cierre de la segunda no se liga a la primera.
create or replace function app.resultado_anotar(p_estancia uuid, p_clase text, p_id uuid) returns void
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  v jsonb := coalesce(nullif(current_setting('argus.resultados_en_curso', true), '')::jsonb, '{}'::jsonb);
  k text := p_estancia::text;
  ahora text := statement_timestamp()::text;
  x jsonb := v -> k;
begin
  if x is null or x ->> 's' is distinct from ahora then
    x := jsonb_build_object('s', ahora);
  end if;
  x := x || jsonb_build_object(p_clase, p_id);
  perform set_config('argus.resultados_en_curso', (v || jsonb_build_object(k, x))::text, true);
end $$;

create or replace function app.resultado_al_insertar_bateria() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.resultado_anotar(new.estancia_id, 'b', new.id);
  return null;
end $$;

create or replace function app.resultado_al_insertar_valoracion() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.resultado_anotar(new.estancia_id, 'v', new.id);
  return null;
end $$;

-- Al resolverse un pendiente: se liga con lo capturado para su estancia en la misma sentencia.
create or replace function app.resultado_al_cerrar_pendiente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x jsonb := nullif(current_setting('argus.resultados_en_curso', true), '')::jsonb -> new.estancia_id::text;
begin
  if x is null or x ->> 's' is distinct from statement_timestamp()::text then
    return null;
  end if;
  if new.tipo = any (app.tipos_con_resultado_de_laboratorio()) then
    insert into public.pendiente_resultados (unidad_id, servicio_id, estancia_id, pendiente_id, bateria_id)
    select new.unidad_id, new.servicio_id, new.estancia_id, new.id, b.id
      from public.baterias_laboratorio b
     where b.id = (x ->> 'b')::uuid
       and b.servicio_id = new.servicio_id and b.estancia_id = new.estancia_id
    on conflict do nothing;
  elsif new.tipo in ('vpo', 'vpa') then
    insert into public.pendiente_resultados (unidad_id, servicio_id, estancia_id, pendiente_id, valoracion_id)
    select new.unidad_id, new.servicio_id, new.estancia_id, new.id, v.id
      from public.valoraciones v
     where v.id = (x ->> 'v')::uuid
       and v.servicio_id = new.servicio_id and v.estancia_id = new.estancia_id
       and v.tipo::text = new.tipo::text
    on conflict do nothing;
  end if;
  return null;
end $$;

create trigger resultado_anotar after insert on public.baterias_laboratorio
  for each row execute function app.resultado_al_insertar_bateria();
create trigger resultado_anotar after insert on public.valoraciones
  for each row execute function app.resultado_al_insertar_valoracion();
create trigger resultado_ligar after update of estado on public.pendientes
  for each row when (old.estado = 'abierto' and new.estado = 'resuelto')
  execute function app.resultado_al_cerrar_pendiente();

-- ── 2 y 3. Lo que se registró al cerrar ─────────────────────────────────────────
-- La batería de un pendiente de laboratorio: {bateria_id, tomado_en, con_hora, contexto,
-- valores: [{clave, valor, fuera, anulado}], otros: [{nombre, valor, unidad, anulado}]}.
-- «fuera» con la configuración del servicio (las mismas reglas que labEnRojo en la app).
create or replace function app.bateria_resultado_json(b public.baterias_laboratorio) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with cfg as (select app.config_censo(b.servicio_id) as c),
  fijos as (
    select k.clave, k.orden, k.valor, l.anulado_en is not null as anulado,
           case k.clave
             when 'hb' then k.valor < (cfg.c ->> 'hb_baja')::numeric
             when 'tp' then k.valor > (cfg.c ->> 'tp_prolongado_seg')::numeric
             when 'plaquetas' then k.valor < (cfg.c ->> 'plaquetas_bajas')::numeric
             when 'glucosa' then k.valor > (cfg.c ->> 'glucosa_no_operable')::numeric
             when 'tsh' then k.valor > (cfg.c ->> 'tsh_critica')::numeric end as fuera
      from public.laboratorios l
      cross join cfg
      cross join lateral (values ('hb', 1, l.hb), ('tp', 2, l.tp_seg), ('plaquetas', 3, l.plaquetas::numeric),
                                 ('glucosa', 4, l.glucosa), ('tsh', 5, l.tsh)) as k (clave, orden, valor)
     where l.bateria_id = b.id and l.estancia_id = b.estancia_id and k.valor is not null
  )
  select jsonb_build_object(
    'bateria_id', b.id, 'tomado_en', b.tomado_en, 'con_hora', b.con_hora, 'contexto', b.contexto,
    'valores', coalesce((select jsonb_agg(jsonb_build_object('clave', f.clave, 'valor', f.valor,
                                                            'fuera', coalesce(f.fuera, false), 'anulado', f.anulado)
                                          order by f.anulado, f.orden) from fijos f), '[]'::jsonb),
    'otros', coalesce((select jsonb_agg(jsonb_build_object('nombre', o.nombre, 'valor', o.valor, 'unidad', o.unidad,
                                                          'anulado', o.anulado_en is not null)
                                        order by o.secuencia)
                         from public.laboratorios_personalizados o
                        where o.bateria_id = b.id and o.estancia_id = b.estancia_id), '[]'::jsonb))
$$;

-- ¿La batería trae lo que el tipo de pendiente pide? (para la regla de lectura de lo anterior a 0630)
create or replace function app.bateria_sirve_a(b public.baterias_laboratorio, t public.tipo_pendiente) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.laboratorios l
                  where l.bateria_id = b.id and l.estancia_id = b.estancia_id
                    and case t when 'hb_posquirurgica' then l.hb is not null
                               when 'tomar_tsh' then l.tsh is not null
                               else true end)
      or (t not in ('hb_posquirurgica', 'tomar_tsh')
          and exists (select from public.laboratorios_personalizados o
                       where o.bateria_id = b.id and o.estancia_id = b.estancia_id))
$$;

create or replace function app.resultado_de_pendiente(p public.pendientes) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  v_labs jsonb := '[]'::jsonb;
  v_vals jsonb := '[]'::jsonb;
  v_ligado text := null;
  b public.baterias_laboratorio;
  v public.valoraciones;
begin
  if p.id is null or p.estado = 'abierto' then
    return null;
  end if;
  -- Por id (0630).
  select coalesce(jsonb_agg(app.bateria_resultado_json(x) order by x.tomado_en, x.secuencia), '[]'::jsonb)
    into v_labs
    from public.baterias_laboratorio x
   where x.id in (select r.bateria_id from public.pendiente_resultados r
                   where r.pendiente_id = p.id and r.servicio_id = p.servicio_id and r.bateria_id is not null)
     and x.servicio_id = p.servicio_id;
  select coalesce(jsonb_agg(jsonb_build_object('tipo', x.tipo, 'resultado', x.resultado, 'riesgo', x.riesgo,
                                               'nota', x.nota, 'fecha', x.fecha, 'anulada', x.anulado_en is not null)
                            order by x.creado_en), '[]'::jsonb)
    into v_vals
    from public.valoraciones x
   where x.id in (select r.valoracion_id from public.pendiente_resultados r
                   where r.pendiente_id = p.id and r.servicio_id = p.servicio_id and r.valoracion_id is not null)
     and x.servicio_id = p.servicio_id;
  if jsonb_array_length(v_labs) > 0 or jsonb_array_length(v_vals) > 0 then
    v_ligado := 'id';
  elsif p.estado = 'resuelto' and p.cerrado_en < app.resultados_ligados_desde() then
    -- Regla de lectura de lo cerrado antes de 0630 (2).
    if p.tipo = any (app.tipos_con_resultado_de_laboratorio()) then
      select x.* into b from public.baterias_laboratorio x
       where x.servicio_id = p.servicio_id and x.estancia_id = p.estancia_id
         and x.creado_en <= p.cerrado_en and (x.creado_en = p.cerrado_en or x.creado_en >= p.creado_en)
         and app.bateria_sirve_a(x, p.tipo)
       order by (x.creado_en = p.cerrado_en) desc, x.creado_en desc, x.secuencia desc
       limit 1;
      if b.id is not null then
        v_labs := jsonb_build_array(app.bateria_resultado_json(b));
        v_ligado := case when b.creado_en = p.cerrado_en then 'misma_captura' else 'aproximado' end;
      end if;
    elsif p.tipo in ('vpo', 'vpa') then
      select x.* into v from public.valoraciones x
       where x.servicio_id = p.servicio_id and x.estancia_id = p.estancia_id and x.tipo::text = p.tipo::text
         and x.creado_en = p.cerrado_en
       order by x.secuencia desc limit 1;
      if v.id is not null then
        v_vals := jsonb_build_array(jsonb_build_object('tipo', v.tipo, 'resultado', v.resultado, 'riesgo', v.riesgo,
                                                       'nota', v.nota, 'fecha', v.fecha,
                                                       'anulada', v.anulado_en is not null));
        v_ligado := 'misma_captura';
      end if;
    end if;
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'ligado', v_ligado,
    'labs', nullif(v_labs, '[]'::jsonb),
    'valoraciones', nullif(v_vals, '[]'::jsonb),
    -- El primer tiempo de un pendiente de solicitud (hoja impresa con su folio, o entregada sin hoja).
    'solicitud', (select jsonb_build_object('modo', s.modo, 'folio', s.folio, 'desde', s.desde)
                    from public.pendiente_solicitudes s
                   where s.servicio_id = p.servicio_id and s.pendiente_id = p.id and s.deshecha_en is null
                   order by s.desde desc limit 1),
    -- La nota con que se cerró (para las listas que no la traen, como «Lo último» del pase).
    'nota', nullif(trim(p.cierre_nota), ''),
    -- Cuántas fotos vivas tiene ligadas (para las listas que no traen las fotos).
    'fotos', nullif((select count(*) from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                      where j.pendiente_id = p.id and j.estancia_id = p.estancia_id
                        and a.subido_en is not null and a.anulado_en is null), 0),
    -- Paciente a cargo de otro servicio: la última actualización diaria.
    'actualizacion', (select jsonb_build_object('texto', a.texto, 'en', a.creado_en)
                        from public.pendiente_actualizaciones a
                       where a.servicio_id = p.servicio_id and a.pendiente_id = p.id
                       order by a.secuencia desc limit 1)));
end $$;

-- Por id, para las lecturas security definer (pase de visita, pendientes de hoy).
create or replace function app.resultado_de_pendiente_id(p_pendiente uuid, p_servicio uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select app.resultado_de_pendiente(p) from public.pendientes p where p.id = p_pendiente and p.servicio_id = p_servicio
$$;

-- ── 4. «Desde el último pase» ───────────────────────────────────────────────────
-- Definición (t1): el pase anterior de ESTE paciente es el día de guardia (07–07, zona de la
-- unidad) más reciente ANTERIOR al de hoy en que alguien lo marcó «Visto en pase de visita»; cuenta
-- desde el PRIMER visto de ese día (lo cerrado entre el primero y el último visto también se
-- corrobora). Si nunca se marcó: desde el inicio del día de guardia de ayer (07:00), o desde su
-- ingreso si es posterior. Lo de hoy no cuenta como «el anterior»: durante el pase de hoy el bloque
-- sigue mostrando lo hecho desde el de ayer.
create or replace function app.ultimo_pase_de(p_estancia uuid, p_ahora timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  e public.estancias;
  v_hoy date;
  v_dia date;
  v_desde timestamptz;
  v_por uuid;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return null;
  end if;
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  if e.id is null then
    return null;
  end if;
  v_hoy := app.dia_de_guardia_de(v_servicio, p_ahora);
  select max(v.fecha) into v_dia from public.pase_vistos v
   where v.servicio_id = v_servicio and v.estancia_id = e.id and v.anulado_en is null and v.fecha < v_hoy;
  if v_dia is not null then
    select v.visto_en, v.persona_id into v_desde, v_por from public.pase_vistos v
     where v.servicio_id = v_servicio and v.estancia_id = e.id and v.anulado_en is null and v.fecha = v_dia
     order by v.visto_en, v.id limit 1;
    return jsonb_build_object('desde', v_desde, 'de_pase', true, 'dia', v_dia,
                              'por', (select m.nombre_completo from public.personal m
                                       where m.id = v_por and m.servicio_id = v_servicio));
  end if;
  return jsonb_build_object('desde', greatest(app.inicio_de_guardia(v_servicio, v_hoy - 1), e.ingreso_en),
                            'de_pase', false, 'dia', null, 'por', null);
end $$;

-- ── 5. Las lecturas que muestran lo completado ──────────────────────────────────
-- Historial de la ficha: cada renglón con su resultado (sobre la definición vigente).
do $$
declare
  def text := pg_get_functiondef('app.pendiente_historial_json(public.pendientes)'::regprocedure);
  nueva text;
begin
  nueva := replace(def, $v$'fotos', (select coalesce($v$, $v$'resultado', app.resultado_de_pendiente(p),
    'fotos', (select coalesce($v$);
  if nueva = def or (length(nueva) - length(replace(nueva, 'app.resultado_de_pendiente', ''))) <> length('app.resultado_de_pendiente') then
    raise exception 'app.pendiente_historial_json cambió: revisa dónde agregar el resultado';
  end if;
  execute nueva;
end $$;

-- Y la definición de «Desde el último pase».
do $$
declare
  def text := pg_get_functiondef('app.historial_pendientes(uuid)'::regprocedure);
  nueva text;
begin
  nueva := replace(def, $v$'anulados', case when app.es_jefe()$v$,
                   $v$'ultimo_pase', app.ultimo_pase_de(p_estancia, now()),
    'anulados', case when app.es_jefe()$v$);
  if nueva = def then
    raise exception 'app.historial_pendientes cambió: revisa dónde agregar el último pase';
  end if;
  execute nueva;
end $$;

-- Pase de visita, «Lo último»: el pendiente cerrado con su resultado.
do $$
declare
  def text := pg_get_functiondef('app.pase_de_visita_en(timestamptz)'::regprocedure);
  nueva text;
begin
  nueva := replace(def,
    $v$x.cierre_decision::text as decision, p.nombre_completo as por$v$,
    $v$x.cierre_decision::text as decision, p.nombre_completo as por,
           app.resultado_de_pendiente(x) as resultado$v$);
  nueva := replace(nueva,
    $v$select v.estancia_id, v.visto_en, 'visto', null, null, null, p.nombre_completo$v$,
    $v$select v.estancia_id, v.visto_en, 'visto', null, null, null, p.nombre_completo, null::jsonb$v$);
  nueva := replace(nueva,
    $v$'descripcion', u.descripcion, 'decision', u.decision, 'por', u.por)$v$,
    $v$'descripcion', u.descripcion, 'decision', u.decision, 'por', u.por, 'resultado', u.resultado)$v$);
  if (length(nueva) - length(replace(nueva, 'resultado', ''))) / length('resultado')
     - (length(def) - length(replace(def, 'resultado', ''))) / length('resultado') <> 4 then
    raise exception 'app.pase_de_visita_en cambió: revisa dónde agregar el resultado';
  end if;
  execute nueva;
end $$;

-- Pendientes de hoy: lo cerrado con su resultado.
do $$
declare
  def text := pg_get_functiondef('app.pendientes_de_hoy_en(timestamptz)'::regprocedure);
  nueva text;
begin
  nueva := replace(def, $v$'serie', app.serie_de_pendiente(l.id, v_servicio),$v$,
                   $v$'serie', app.serie_de_pendiente(l.id, v_servicio),
               'resultado', case when l.estado <> 'abierto' then app.resultado_de_pendiente_id(l.id, v_servicio) end,$v$);
  if nueva = def then
    raise exception 'app.pendientes_de_hoy_en cambió: revisa dónde agregar el resultado';
  end if;
  execute nueva;
end $$;

-- ── 6. Privilegios (misma lista en 999) ─────────────────────────────────────────
revoke all on function app.resultados_ligados_desde() from public, anon, authenticated, service_role;
grant execute on function app.resultados_ligados_desde() to authenticated;
revoke all on function app.tipos_con_resultado_de_laboratorio() from public, anon, authenticated, service_role;
grant execute on function app.tipos_con_resultado_de_laboratorio() to authenticated;
revoke all on function app.resultado_anotar(uuid, text, uuid) from public, anon, authenticated, service_role;
revoke all on function app.resultado_al_insertar_bateria() from public, anon, authenticated, service_role;
revoke all on function app.resultado_al_insertar_valoracion() from public, anon, authenticated, service_role;
revoke all on function app.resultado_al_cerrar_pendiente() from public, anon, authenticated, service_role;
revoke all on function app.bateria_resultado_json(public.baterias_laboratorio) from public, anon, authenticated, service_role;
grant execute on function app.bateria_resultado_json(public.baterias_laboratorio) to authenticated;
revoke all on function app.bateria_sirve_a(public.baterias_laboratorio, public.tipo_pendiente)
  from public, anon, authenticated, service_role;
grant execute on function app.bateria_sirve_a(public.baterias_laboratorio, public.tipo_pendiente) to authenticated;
revoke all on function app.resultado_de_pendiente(public.pendientes) from public, anon, authenticated, service_role;
grant execute on function app.resultado_de_pendiente(public.pendientes) to authenticated;
revoke all on function app.resultado_de_pendiente_id(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.ultimo_pase_de(uuid, timestamptz) from public, anon, authenticated, service_role;
grant execute on function app.ultimo_pase_de(uuid, timestamptz) to authenticated;
