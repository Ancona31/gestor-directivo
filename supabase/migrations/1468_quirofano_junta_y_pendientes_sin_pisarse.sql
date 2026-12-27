-- 1468 · Quirófano: las juntas de la semana y las cirugías pendientes de la colegiada sin pisarse (fase 1 de guardados,
-- lo que faltaba de la pieza 12; docs/propuestas/fase-1-guardados.md). Parte de las versiones vigentes; parámetros
-- nuevos, opcionales y al final.
--
-- Antes: Ana cambia la hora de la junta y a Beto se le rechaza la hora límite; un médico corrige el cirujano de una
-- pendiente y a su compañero se le rechaza (y se le borra) el tiempo de sala que escribió.
--
--  · p_visto: {dato: lo que se vio al abrir}, SOLO de lo que se toca. Con quirófano protegido solo se guarda eso, sobre lo
--    que hay ahora; si otra persona ya cambió ese mismo dato, se dice qué hay, quién y cuándo. La versión de la fila deja
--    de rechazar lo que no chocaba.
--  · La apertura de la carga (tipo, día y hora), el código con su complemento, el material y la sangre son un dato cada uno.
--  · Quitar una junta o una pendiente la compara entera: si alguien la corrigió, no se quita sin verlo.
--  · «Deshacer» quitar una pendiente lleva la versión en que la dejó ese guardado: si otra persona la regresó y alguien la
--    volvió a quitar, no se deshace lo de esa otra persona.
--  · La lista de pendientes trae la zona del hospital, para decir a qué hora se cambió.
--  · p_clave: repetir contesta lo mismo sin guardar otra vez, si lo que dejó sigue ahí; si otra persona ya lo cambió,
--    choca, también con el interruptor apagado y sin p_visto (app.quirofano_revisar, 1463).
--  · Sin p_visto o con el interruptor apagado, todo se guarda como antes.
--
-- Varias unidades: la unidad y el servicio salen de la sesión; la junta, la colegiada y la pendiente se buscan ahí antes
-- de comparar.

-- Una junta como se compara y se enseña.
create function app.colegiada_junta_vista(j public.colegiada_juntas) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('dia', j.dia_semana, 'hora', to_char(j.hora, 'HH24:MI'), 'rango', to_jsonb(j.rango_dias),
    'apertura', jsonb_build_object('tipo', j.apertura, 'dia', j.apertura_dia, 'hora', to_char(j.apertura_hora, 'HH24:MI')),
    'limite_hora', to_char(j.limite_hora, 'HH24:MI'))
$$;
revoke all on function app.colegiada_junta_vista(public.colegiada_juntas) from public, anon, authenticated, service_role;

drop function app.fn_guardar_junta(uuid, jsonb, integer);
create function app.fn_guardar_junta(
  p_junta uuid, p_datos jsonb, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_anfitrion uuid := app.colegiada_exigir(m.unidad_id);
  j public.colegiada_juntas;
  v_ocupados smallint[];
  v_libres smallint[];
  v_rango smallint[];
  v_protegido boolean := p_junta is not null and p_visto is not null and app.guardados_protegidos('quirofano');
  v_ahora jsonb;
  v_toca text[];
  v_repetido jsonb;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos de la junta no válidos' using errcode = '22023';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{dia,hora,rango,apertura,limite_hora}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'guardar_junta', jsonb_build_array(p_junta, p_datos));
  if v_repetido is not null and p_junta is null then
    return (v_repetido ->> 'junta')::uuid;
  end if;
  if p_junta is null then
    perform pg_advisory_xact_lock(hashtextextended('colegiada_juntas:' || v_unidad::text, 0));
    select coalesce(array_agg(distinct d order by d), '{}') into v_ocupados
      from public.colegiada_juntas x cross join unnest(x.rango_dias) d
     where x.unidad_id = v_unidad and x.quitada_en is null;
    v_libres := array(select g::smallint from generate_series(0, 6) g where g::smallint <> all (v_ocupados) order by g);
    if cardinality(v_libres) = 0 and not (p_datos ? 'rango') then
      raise exception 'Todos los días ya los reparte otra junta: ajusta su rango primero' using errcode = 'P0001';
    end if;
    -- Los primeros días libres seguidos.
    v_rango := array(select v from unnest(v_libres) with ordinality u (v, i) where v - i = v_libres[1] - 1 order by v);
    j.dia_semana := 1;
    j.hora := '12:00';
    j.rango_dias := v_rango;
    j.apertura := 'dia';
    j.apertura_dia := 1;
    j.apertura_hora := '08:00';
    j.limite_hora := '15:00';
    j.orden := coalesce((select max(x.orden) from public.colegiada_juntas x where x.unidad_id = v_unidad), 0) + 1;
  else
    j := app.colegiada_junta_tomar(v_unidad, p_junta, case when not v_protegido and v_repetido is null then p_version end);
    v_ahora := app.colegiada_junta_vista(j);
  end if;

  begin
    if p_datos ? 'dia' then j.dia_semana := (p_datos ->> 'dia')::smallint; end if;
    if p_datos ? 'hora' then j.hora := (p_datos ->> 'hora')::time; end if;
    if p_datos ? 'rango' then
      j.rango_dias := array(select (e #>> '{}')::smallint from jsonb_array_elements(p_datos -> 'rango') e);
    end if;
    if p_datos ? 'apertura' then j.apertura := p_datos ->> 'apertura'; end if;
    if p_datos ? 'apertura_dia' then j.apertura_dia := (p_datos ->> 'apertura_dia')::smallint; end if;
    if p_datos ? 'apertura_hora' then j.apertura_hora := (p_datos ->> 'apertura_hora')::time; end if;
    if p_datos ? 'limite_hora' then j.limite_hora := (p_datos ->> 'limite_hora')::time; end if;
  exception when others then
    raise exception 'Revisa el día y las horas de la junta' using errcode = '22023';
  end;
  if j.apertura = 'al_cerrar' then
    j.apertura_dia := null;
    j.apertura_hora := null;
  elsif j.apertura = 'dia' then
    j.apertura_dia := coalesce(j.apertura_dia, 1);
    j.apertura_hora := coalesce(j.apertura_hora, '08:00');
  else
    raise exception 'Apertura de la carga no válida' using errcode = '22023';
  end if;

  -- Primero si ya lo cambió otra persona; después, si lo que queda es una junta posible.
  if v_protegido or v_repetido is not null then
    v_toca := array(select distinct case when k like 'apertura%' then 'apertura' else k end from jsonb_object_keys(p_datos) k);
    if app.quirofano_revisar(v_repetido, 'public.colegiada_juntas', j.id, p_visto, v_ahora,
         (select coalesce(jsonb_object_agg(x.key, x.value), '{}') from jsonb_each(app.colegiada_junta_vista(j)) x
           where x.key = any (v_toca)),
         '{"dia": ["dia_semana"], "rango": ["rango_dias"], "apertura": ["apertura", "apertura_dia", "apertura_hora"]}',
         p_version is not null) = 'igual' then
      if v_repetido is null then
        perform app.guardado_listo(p_clave, jsonb_build_object('junta', j.id));
      end if;
      return j.id;
    end if;
  end if;

  if j.dia_semana is null or j.dia_semana not between 1 and 5 then
    raise exception 'La junta es de lunes a viernes' using errcode = '22023';
  end if;
  if j.hora is null or j.limite_hora is null
     or extract(second from j.hora) <> 0 or extract(second from j.limite_hora) <> 0
     or extract(second from coalesce(j.apertura_hora, '00:00')) <> 0 then
    raise exception 'Revisa el día y las horas de la junta' using errcode = '22023';
  end if;
  if not coalesce(app.rango_dias_valido(j.rango_dias), false) then
    raise exception 'Los días que reparte deben ser seguidos, de lunes a domingo' using errcode = '22023';
  end if;
  if j.apertura = 'dia' and (j.apertura_dia not between 1 and 5 or (j.apertura_dia, j.apertura_hora) >= (j.dia_semana, j.hora)) then
    raise exception 'La carga debe abrir antes de la junta' using errcode = 'P0001';
  end if;
  if j.limite_hora <= j.hora then
    raise exception 'La hora límite debe ser después de la hora de la junta' using errcode = 'P0001';
  end if;
  if exists (select from public.colegiada_juntas x
              where x.unidad_id = v_unidad and x.quitada_en is null and x.id is distinct from j.id
                and x.rango_dias && j.rango_dias) then
    raise exception 'Esos días ya los reparte otra junta: ajusta uno de los rangos' using errcode = 'P0001';
  end if;

  if p_junta is null then
    insert into public.colegiada_juntas (unidad_id, servicio_id, dia_semana, hora, rango_dias, apertura,
                                         apertura_dia, apertura_hora, limite_hora, orden)
    values (v_unidad, v_anfitrion, j.dia_semana, j.hora, j.rango_dias, j.apertura, j.apertura_dia,
            j.apertura_hora, j.limite_hora, j.orden)
    returning id into j.id;
  else
    update public.colegiada_juntas
       set dia_semana = j.dia_semana, hora = j.hora, rango_dias = j.rango_dias, apertura = j.apertura,
           apertura_dia = j.apertura_dia, apertura_hora = j.apertura_hora, limite_hora = j.limite_hora
     where id = j.id and unidad_id = v_unidad;
  end if;
  perform app.guardado_listo(p_clave, jsonb_build_object('junta', j.id));
  return j.id;
end $$;
revoke all on function app.fn_guardar_junta(uuid, jsonb, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_guardar_junta(uuid, jsonb, integer, jsonb, uuid) to authenticated;

drop function app.fn_mover_junta(uuid, timestamptz, integer);
create function app.fn_mover_junta(
  p_ciclo uuid, p_junta_en timestamptz, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  c public.colegiada_ciclos;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  perform app.colegiada_exigir(v_unidad);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'junta_en' <> '{}'
       or not pg_input_is_valid(coalesce(p_visto ->> 'junta_en', ''), 'timestamptz')) then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'mover_junta', jsonb_build_array(p_ciclo, p_junta_en));
  c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, case when not v_protegido and v_repetido is null then p_version end);
  if v_repetido is not null then
    perform app.quirofano_revisar(v_repetido, 'public.colegiada_ciclos', c.id, p_visto, jsonb_build_object('junta_en', c.junta_en),
      jsonb_build_object('junta_en', p_junta_en), '{}', p_version is not null);
    return app.colegiada_ciclo_json(c, app.colegiada_pausada(v_unidad), now(), true, 'moderador', null);
  end if;
  if c.cerrada_en is not null then
    raise exception 'Esa colegiada ya se cerró' using errcode = 'P0001';
  end if;
  if p_junta_en is null then
    raise exception 'Falta la nueva hora de la junta' using errcode = '22023';
  end if;
  -- El instante visto se escribe como lo escribe la base.
  if v_protegido and app.revisar_guardado('quirofano', 'public.colegiada_ciclos', c.id,
       jsonb_build_object('junta_en', (p_visto ->> 'junta_en')::timestamptz), jsonb_build_object('junta_en', c.junta_en),
       jsonb_build_object('junta_en', p_junta_en)) = 'igual' then
    perform app.guardado_listo(p_clave, '{}');
    return app.colegiada_ciclo_json(c, app.colegiada_pausada(v_unidad), now(), true, 'moderador', null);
  end if;
  if p_junta_en <= now() then
    raise exception 'Elige una hora que aún no pase. Para empezar ya, usa «Iniciar la junta ahora»'
      using errcode = 'P0001';
  end if;
  if p_junta_en >= app.instante_en_unidad(v_unidad, upper(c.rango) - 1, 0) then
    raise exception 'La junta debe ser antes del último día que reparte' using errcode = 'P0001';
  end if;
  update public.colegiada_ciclos
     set limite_en = p_junta_en + (limite_en - junta_en), junta_en = p_junta_en,
         carga_desde = least(carga_desde, p_junta_en), junta_movida_por = m.id, junta_movida_en = now(),
         aviso_sin_cerrar_en = null
   where id = c.id and unidad_id = v_unidad
  returning * into c;
  perform app.guardado_listo(p_clave, '{}');
  return app.colegiada_ciclo_json(c, app.colegiada_pausada(v_unidad), now(), true, 'moderador', null);
end $$;
revoke all on function app.fn_mover_junta(uuid, timestamptz, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_mover_junta(uuid, timestamptz, integer, jsonb, uuid) to authenticated;

drop function app.fn_quitar_junta(uuid, integer);
create function app.fn_quitar_junta(
  p_junta uuid, p_version integer default null, p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  j public.colegiada_juntas;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
begin
  perform app.colegiada_exigir(v_unidad);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'junta' <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('colegiada_juntas:' || v_unidad::text, 0));
  if app.guardado_repetido(p_clave, 'quitar_junta', to_jsonb(p_junta)) is not null then
    return;
  end if;
  -- Si otra persona ya la quitó, no hay nada que hacer.
  if v_protegido and exists (select from public.colegiada_juntas x
                              where x.id = p_junta and x.unidad_id = v_unidad and x.quitada_en is not null) then
    perform app.guardado_listo(p_clave, '{}');
    return;
  end if;
  j := app.colegiada_junta_tomar(v_unidad, p_junta, case when not v_protegido then p_version end);
  if v_protegido then
    perform app.revisar_guardado('quirofano', 'public.colegiada_juntas', j.id, p_visto,
      jsonb_build_object('junta', app.colegiada_junta_vista(j)), '{"junta": null}',
      '{"junta": ["dia_semana", "hora", "rango_dias", "apertura", "apertura_dia", "apertura_hora", "limite_hora"]}');
  end if;
  if not exists (select from public.colegiada_juntas x
                  where x.unidad_id = v_unidad and x.quitada_en is null and x.id <> j.id) then
    raise exception 'Debe quedar al menos una junta. Para que no abra la colegiada, usa la pausa'
      using errcode = 'P0001';
  end if;
  update public.colegiada_juntas set quitada_en = now(), quitada_por = m.id
   where id = j.id and unidad_id = v_unidad;
  perform app.guardado_listo(p_clave, '{}');
end $$;
revoke all on function app.fn_quitar_junta(uuid, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_quitar_junta(uuid, integer, jsonb, uuid) to authenticated;

comment on function app.fn_pausar_colegiada(boolean) is
  'guardado: en pausa o no; si otra persona ya lo hizo, quedó como se quería y repetirlo deja lo mismo';

-- Una pendiente como se compara y se enseña: los datos del formulario corto, cada uno por su nombre.
create function app.colegiada_pendiente_vista(x public.colegiada_pendientes) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('paciente', x.paciente_nombre, 'nss', x.nss, 'agregado', x.agregado, 'edad', x.edad,
    'diagnostico', jsonb_build_object('codigo', x.diagnostico_cie10, 'texto', nullif(x.diagnostico_texto, '')),
    'operacion', jsonb_build_object('codigo', x.procedimiento_cie9, 'texto', nullif(x.procedimiento_texto, '')),
    'cirujano', x.cirujano_nombre, 'duracion', x.duracion_min,
    'material', case when x.requiere_material then coalesce(x.material_texto, '') end,
    'sangre', case when x.sangre_paquetes is not null
                   then jsonb_build_object('paquetes', x.sangre_paquetes, 'tipo', x.sangre_tipo) end,
    'procedencia', x.procedencia)
$$;
revoke all on function app.colegiada_pendiente_vista(public.colegiada_pendientes) from public, anon, authenticated, service_role;

drop function app.fn_editar_pendiente(uuid, jsonb, integer);
create function app.fn_editar_pendiente(
  p_pendiente uuid, p_datos jsonb, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record;
  d jsonb;
  x public.colegiada_pendientes;
  n public.colegiada_pendientes;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  select * into q from app.colegiada_pendientes_quien();
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{paciente,nss,agregado,edad,diagnostico,operacion,cirujano,duracion,material,sangre,procedencia}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'editar_pendiente', jsonb_build_array(p_pendiente, p_datos,
    case when p_visto is not null then (select jsonb_agg(k order by k collate "C") from jsonb_object_keys(p_visto) k) end));
  x := app.colegiada_pendiente_tomar(q.unidad, q.servicio_hospital, p_pendiente,
                                     case when not v_protegido and v_repetido is null then p_version end);
  -- Repetida y ya en el tablero o en una solicitud: se guardó antes; lo que cuenta es si sigue igual.
  if v_repetido is null or x.estado = 'quitada' then
    perform app.colegiada_pendiente_libre(x);
  end if;
  if v_protegido then
    -- Lo que no se tocó queda como está ahora, no como se veía.
    p_datos := app.colegiada_pendiente_json(x) || (select coalesce(jsonb_object_agg(k, p_datos -> k), '{}')
      from jsonb_object_keys(p_visto) v
      cross join unnest(case v when 'diagnostico' then array['diagnostico_cie10', 'diagnostico']
                               when 'operacion' then array['procedimiento_cie9', 'procedimiento']
                               when 'duracion' then array['duracion_min']
                               when 'material' then array['material', 'material_texto']
                               else array[v] end) k);
  end if;
  d := app.colegiada_cirugia_capturada(p_datos);
  n := x;
  n.paciente_nombre := d ->> 'paciente';
  n.nss := d ->> 'nss';
  n.agregado := d ->> 'agregado';
  n.edad := (d ->> 'edad')::smallint;
  n.diagnostico_cie10 := d ->> 'diagnostico_cie10';
  n.diagnostico_texto := left(d ->> 'diagnostico', 500);
  n.procedimiento_cie9 := d ->> 'procedimiento_cie9';
  n.procedimiento_texto := left(d ->> 'procedimiento', 300);
  n.cirujano_nombre := d ->> 'cirujano';
  n.duracion_min := (d ->> 'duracion_min')::integer;
  n.requiere_material := (d ->> 'material')::boolean;
  n.material_texto := d ->> 'material_texto';
  n.sangre_paquetes := (d ->> 'sangre_paquetes')::smallint;
  n.sangre_tipo := d ->> 'sangre_tipo';
  n.procedencia := d ->> 'procedencia';
  if (v_protegido or v_repetido is not null)
     and app.quirofano_revisar(v_repetido, 'public.colegiada_pendientes', x.id, p_visto, app.colegiada_pendiente_vista(x),
       -- Apagado o sin lo visto se guardó la captura completa.
       (select coalesce(jsonb_object_agg(k.key, k.value), '{}') from jsonb_each(app.colegiada_pendiente_vista(n)) k
         where not v_protegido or p_visto ? k.key),
       '{"paciente": ["paciente_nombre"], "diagnostico": ["diagnostico_cie10", "diagnostico_texto"],
         "operacion": ["procedimiento_cie9", "procedimiento_texto"], "cirujano": ["cirujano_nombre"],
         "duracion": ["duracion_min"], "material": ["requiere_material", "material_texto"],
         "sangre": ["sangre_paquetes", "sangre_tipo"]}', p_version is not null) = 'igual' then
    if v_repetido is not null then
      return v_repetido;
    end if;
    return app.guardado_listo(p_clave, jsonb_build_object('id', x.id, 'version', x.version));
  end if;
  update public.colegiada_pendientes
     set paciente_nombre = n.paciente_nombre, nss = n.nss, agregado = n.agregado, edad = n.edad,
         diagnostico_cie10 = n.diagnostico_cie10, diagnostico_texto = n.diagnostico_texto,
         procedimiento_cie9 = n.procedimiento_cie9, procedimiento_texto = n.procedimiento_texto,
         cirujano_nombre = n.cirujano_nombre, duracion_min = n.duracion_min, requiere_material = n.requiere_material,
         material_texto = n.material_texto, sangre_paquetes = n.sangre_paquetes, sangre_tipo = n.sangre_tipo,
         procedencia = n.procedencia, editada_por = q.personal_id
   where id = x.id and unidad_id = q.unidad
  returning * into x;
  return app.guardado_listo(p_clave, jsonb_build_object('id', x.id, 'version', x.version));
end $$;
revoke all on function app.fn_editar_pendiente(uuid, jsonb, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_editar_pendiente(uuid, jsonb, integer, jsonb, uuid) to authenticated;

drop function app.fn_quitar_pendiente(uuid, integer);
create function app.fn_quitar_pendiente(
  p_pendiente uuid, p_version integer default null, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record;
  x public.colegiada_pendientes;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  select * into q from app.colegiada_pendientes_quien();
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'cirugia' <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'quitar_pendiente', to_jsonb(p_pendiente));
  x := app.colegiada_pendiente_tomar(q.unidad, q.servicio_hospital, p_pendiente,
                                     case when not v_protegido and v_repetido is null then p_version end);
  if v_repetido is not null and x.estado = 'quitada' then
    return v_repetido;
  end if;
  perform app.colegiada_pendiente_libre(x);
  if v_protegido or v_repetido is not null then
    -- Repetida: la quitó, y alguien la regresó.
    perform app.quirofano_revisar(v_repetido, 'public.colegiada_pendientes', x.id, p_visto,
      jsonb_build_object('cirugia', app.colegiada_pendiente_vista(x)), '{"cirugia": null}',
      '{"cirugia": ["paciente_nombre", "nss", "agregado", "edad", "diagnostico_cie10", "diagnostico_texto",
        "procedimiento_cie9", "procedimiento_texto", "cirujano_nombre", "duracion_min", "requiere_material", "material_texto",
        "sangre_paquetes", "sangre_tipo", "procedencia", "quitada_en"]}', p_version is not null);
  end if;
  update public.colegiada_pendientes set estado = 'quitada', quitada_en = now(), quitada_por = q.personal_id
   where id = x.id and unidad_id = q.unidad
  returning * into x;
  return app.guardado_listo(p_clave, jsonb_build_object('id', x.id, 'version', x.version));
end $$;
revoke all on function app.fn_quitar_pendiente(uuid, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_quitar_pendiente(uuid, integer, jsonb, uuid) to authenticated;

drop function app.fn_restaurar_pendiente(uuid);
create function app.fn_restaurar_pendiente(
  p_pendiente uuid, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record;
  x public.colegiada_pendientes;
  v_repetido jsonb;
begin
  select * into q from app.colegiada_pendientes_quien();
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'quitada' <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'restaurar_pendiente', to_jsonb(p_pendiente));
  x := app.colegiada_pendiente_tomar(q.unidad, q.servicio_hospital, p_pendiente, null);
  if v_repetido is not null and x.estado <> 'quitada' then
    return v_repetido;
  end if;
  if x.estado = 'pendiente' then
    return app.guardado_listo(p_clave, jsonb_build_object('id', x.id, 'version', x.version));
  end if;
  if x.estado <> 'quitada' then
    raise exception 'Esa cirugía ya está en el tablero' using errcode = 'P0001', hint = 'programada';
  end if;
  -- Solo se deshace la que quitó ese guardado: la versión en que la dejó.
  if v_repetido is not null or (p_visto is not null and app.guardados_protegidos('quirofano')) then
    perform app.quirofano_revisar(v_repetido, 'public.colegiada_pendientes', x.id, p_visto,
      jsonb_build_object('quitada', x.version), '{"quitada": null}', '{"quitada": ["quitada_en"]}');
  end if;
  update public.colegiada_pendientes set estado = 'pendiente', quitada_en = null, quitada_por = null
   where id = x.id and unidad_id = q.unidad
  returning * into x;
  return app.guardado_listo(p_clave, jsonb_build_object('id', x.id, 'version', x.version));
end $$;
revoke all on function app.fn_restaurar_pendiente(uuid, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_restaurar_pendiente(uuid, jsonb, uuid) to authenticated;

-- La zona del hospital, para decir la hora del cambio.
create or replace function app.colegiada_mis_pendientes() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record;
  v_hoy date;
  v_zona text;
begin
  select * into q from app.colegiada_pendientes_quien();
  v_hoy := app.hoy_de_la_unidad(q.unidad);
  v_zona := app.zona_horaria_unidad(q.unidad);
  return jsonb_build_object(
    'hoy', v_hoy,
    'zona', v_zona,
    'servicio', (select jsonb_build_object('id', h.id, 'nombre', h.nombre, 'abreviatura', h.abreviatura, 'color', h.color)
                   from public.servicios_hospital h where h.id = q.servicio_hospital and h.unidad_id = q.unidad),
    'anotadas_hoy', (select count(*) from public.colegiada_pendientes c
                      where c.unidad_id = q.unidad and c.servicio_hospital_id = q.servicio_hospital
                        and c.anotada_por = q.personal_id
                        and (c.creado_en at time zone v_zona)::date = v_hoy),
    'pendientes', coalesce((select jsonb_agg(app.colegiada_pendiente_json(c) order by c.creado_en)
                              from public.colegiada_pendientes c
                             where c.unidad_id = q.unidad and c.servicio_hospital_id = q.servicio_hospital
                               and c.estado = 'pendiente'), '[]'::jsonb),
    'en_tablero', coalesce((select jsonb_agg(jsonb_build_object(
                               'programacion_id', p.id, 'version', p.version, 'fecha', p.fecha,
                               'inicio_min', (extract(epoch from (p.inicio at time zone v_zona) - p.fecha::timestamp) / 60)::integer,
                               'duracion_min', (extract(epoch from p.fin - p.inicio) / 60)::integer,
                               'sala', s.nombre, 'estado', p.estado, 'tramo', app.colegiada_tramo_de(p),
                               'paciente', o.paciente_nombre, 'edad', o.edad, 'diagnostico', o.diagnostico_texto,
                               'procedimiento', o.procedimiento_texto,
                               'pendiente_id', (select c.id from public.colegiada_pendientes c
                                                 where c.unidad_id = q.unidad and c.programacion_id = p.id))
                             order by p.inicio)
                              from public.programaciones_quirofano p
                              join public.salas s on s.id = p.sala_id and s.unidad_id = p.unidad_id
                              join public.cirugias_otros_servicios o on o.id = p.cirugia_otro_id and o.unidad_id = p.unidad_id
                             where p.unidad_id = q.unidad and p.servicio_hospital_id = q.servicio_hospital
                               and p.liberada_en is null and p.fecha >= v_hoy), '[]'::jsonb));
end $$;

comment on function app.fn_guardar_junta(uuid, jsonb, integer, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
comment on function app.fn_editar_pendiente(uuid, jsonb, integer, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
comment on function app.fn_quitar_pendiente(uuid, integer, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
comment on function app.fn_restaurar_pendiente(uuid, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
