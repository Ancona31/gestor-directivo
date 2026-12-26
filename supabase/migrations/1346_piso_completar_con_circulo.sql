-- 1346 · Piso: completar con el círculo, y «Deshacer» que no toca lo de otra persona (pedido 2026-12-26-19).
-- Origen: maqueta aprobada por Ángel el 26-dic-2026, opción A.
--
--  · app.fn_deshacer_pendiente recibe una clave y mira toda la cadena: si después de deshacer otra persona volvió a
--    completarlo, un segundo «Deshacer» ya no lo reabre; dice quién. Lo reabierto conserva a quién estaba asignado y
--    quién dijo «Voy yo». Si otra persona ya le anotó algo a lo hecho, se queda como está.
--  · app.fn_deshacer_asignacion, app.fn_deshacer_foto y app.fn_deshacer_bateria (nuevas): «Deshacer» de asignar, de una
--    foto y de una captura de laboratorios. Solo lo propio, 10 minutos, y nada si otra persona ya siguió.
--    Regresan a lo que ese guardado reemplazó en la base, no a lo que la persona veía al abrir. Si no cambió nada
--    (app.fn_asignar_pendiente contesta «cambio»), la pantalla no ofrece «Deshacer».
--    Lo que otra persona ya terminó con esos números se queda, y el rechazo dice quién.
--  · Lo que se reabre es el mismo pendiente: quién lo pidió, cuándo, si es del jefe, su guardia, su foto exigida, a
--    quién está asignado y si es prioritario (app.pendiente_nacimiento). Quién deshizo queda en datos.deshecho.
--  · app.fn_deshacer_hecho (nueva): el «Deshacer» de cada pendiente hecho en la lista.
--  · app.fn_actualizacion_diaria y app.fn_regresa_ortopedia: la clave vale dentro de su servicio.
--  · app.pendientes_del_servicio dice cuántas fotos tiene cada pendiente; app.fotos_del_pendiente las da.
--
-- Nada de esto depende del interruptor de «piso»: protege igual encendido o apagado.
-- Varias unidades: el servicio sale de la sesión en la primera línea y cada búsqueda filtra por él.

-- La última fila que siguió a un pendiente cerrado (cada «Deshacer» agrega una); vacía si no siguió ninguna.
create function app.pendiente_siguiente(p public.pendientes) returns public.pendientes
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n public.pendientes;
  x public.pendientes;
begin
  for i in 1..50 loop
    select * into x from public.pendientes y
     where y.anterior_id = coalesce(n.id, p.id) and y.tipo = p.tipo and y.servicio_id = p.servicio_id
     order by (y.estado = 'abierto') desc, y.creado_en desc, y.id limit 1;
    exit when x.id is null;
    n := x;
  end loop;
  return n;
end $$;

-- ¿Esta fila reabre a la anterior porque se deshizo algo? (No: un pendiente que se vuelve a pedir o una revaloración.)
create function app.pendiente_deshecho(p public.pendientes) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p.anterior_id is not null
     and coalesce(p.datos ->> 'deshace' = p.anterior_id::text
                  or p.datos ->> 'reabre' in ('egreso_deshecho', 'ingreso_restituido', 'valoracion_anulada',
                                              'urgencia_deshecha', 'protocolo_deshecho', 'sin_cirugia_deshecho'), false)
$$;

create or replace function app.pendiente_nacimiento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
as $function$
declare
  a public.pendientes;
  r public.pendientes;
begin
  -- Lo que llegue en estas columnas no cuenta.
  new.nacio_de := null;
  new.nacio_en := new.creado_en;
  new.proceso_desde := new.creado_en;
  if new.anterior_id is not null then
    select * into a from public.pendientes x where x.id = new.anterior_id and x.servicio_id = new.servicio_id;
    if a.tipo = new.tipo then
      -- 1. Reapertura: el mismo pendiente sigue sin hacerse.
      new.nacio_en := a.nacio_en;
      new.nacio_de := coalesce(a.nacio_de, a.id);
      new.proceso_desde := a.proceso_desde;
      -- 1346: «Deshacer» no es pedirlo de nuevo: sigue siendo de quien lo pidió, cuando lo pidió. Quién deshizo
      -- queda en la fila nueva.
      if app.pendiente_deshecho(new) then
        new.datos := new.datos || jsonb_build_object('deshecho', jsonb_build_object('por', new.creado_por, 'en', now()));
        new.creado_por := a.creado_por;
        new.creado_en := a.creado_en;
        new.del_jefe := a.del_jefe;
        new.guardia_dia := a.guardia_dia;
        new.guardia_id := a.guardia_id;
      end if;
    elsif a.id is not null then
      -- 2. Eslabón: nacimiento propio; el proceso viene de antes.
      new.proceso_desde := least(a.proceso_desde, new.creado_en);
    end if;
  elsif new.origen = 'manual' and not (new.datos ? 'serie') then
    -- 3. Se vuelve a pedir: manda el último cierre del mismo pendiente (sin reabrir).
    select * into r from public.pendientes x
     where x.estancia_id = new.estancia_id and x.servicio_id = new.servicio_id and x.tipo = new.tipo and x.estado <> 'abierto'
       and (not (new.tipo = any (app.tipos_por_texto()) or new.datos ? 'escrito')
            or app.texto_pendiente_normalizado(x.descripcion) = app.texto_pendiente_normalizado(new.descripcion))
       and not exists (select from public.pendientes s where s.anterior_id = x.id and s.servicio_id = x.servicio_id and s.tipo = x.tipo)
     order by x.cerrado_en desc, x.id
     limit 1;
    if r.id is not null
       and ((r.estado = 'cancelado' and r.cierre_decision is distinct from 'anulado')
            or r.cerrado_en >= new.creado_en - interval '10 minutes') then
      new.nacio_en := r.nacio_en;
      new.nacio_de := coalesce(r.nacio_de, r.id);
      new.proceso_desde := r.proceso_desde;
    end if;
  end if;
  return new;
end $function$;

create or replace function app.pendiente_datos_pedido()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
as $function$
declare
  v_servicio text;
  v_ambito text;
  v_n numeric;
  v_raro text;
begin
  if jsonb_typeof(new.datos) <> 'object' then
    return new;
  end if;
  -- Interconsulta con su servicio y su ámbito (rápida o escrita).
  -- («servicio» sin ámbito es lo que ya escribía el hilo de valoración, 0468: no cambia.)
  if new.datos ? 'ambito' then
    if new.tipo <> 'interconsulta' then
      raise exception 'Solo la interconsulta lleva servicio y ámbito' using errcode = '22023';
    end if;
    v_ambito := new.datos ->> 'ambito';
    v_servicio := left(nullif(regexp_replace(trim(coalesce(new.datos ->> 'servicio', '')), '\s+', ' ', 'g'), ''), 120);
    if v_ambito is null or v_ambito not in ('dentro', 'fuera') then
      raise exception 'Elige si es dentro o fuera de la unidad' using errcode = '22023';
    end if;
    if v_servicio is null then
      raise exception 'Elige a qué servicio' using errcode = '22023';
    end if;
    if new.descripcion is null then
      raise exception 'La interconsulta lleva su texto' using errcode = '22023';
    end if;
    new.datos := new.datos || jsonb_build_object(
      'servicio', v_servicio, 'ambito', v_ambito,
      'formato', case v_ambito when 'fuera' then 'referencia' else 'servicios' end);
  end if;
  -- Escrito a mano con su tipo: el texto es su nombre (0565; n1: los 10 tipos de la lista; q1: varios
  -- abiertos del mismo tipo, cada uno el suyo).
  if new.datos ? 'escrito' then
    if new.datos -> 'escrito' is distinct from 'true'::jsonb then
      raise exception 'Marca de pendiente escrito inválida' using errcode = '22023';
    end if;
    if new.tipo not in ('otro', 'lab_especial', 'rx_control', 'interconsulta', 'otra_unidad',
                        'hb_posquirurgica', 'transfundir', 'curacion', 'material_osteosintesis', 'donadores') then
      raise exception 'Ese tipo de pendiente no existe' using errcode = '22023';
    end if;
    if new.descripcion is null or trim(new.descripcion) = '' then
      raise exception 'Escribe el pendiente' using errcode = '22023';
    end if;
    if new.tipo = 'interconsulta' and not new.datos ? 'ambito' then
      raise exception 'Elige a qué servicio' using errcode = '22023';
    end if;
    if new.tipo = 'donadores' and not new.datos ? 'paquetes' then
      raise exception 'Elige cuántos paquetes' using errcode = '22023';
    end if;
  end if;
  -- 0962: el laboratorio con sus estudios marcados (Ángel, 11 dic).
  -- 1315: «Con foto», en lo escrito a mano. «resultado_en» lo pone la base al capturar.
  if new.datos ? 'exige_foto' then
    if new.datos -> 'exige_foto' is distinct from 'true'::jsonb or not new.datos ? 'escrito' then
      raise exception 'Marca de foto inválida' using errcode = '22023';
    end if;
    if new.tipo = 'material_osteosintesis' then
      raise exception 'El material se cumple al elegirlo: no lleva foto' using errcode = '22023';
    end if;
  end if;
  if new.datos ? 'resultado_en' and new.anterior_id is null then
    raise exception 'Lo capturado lo anota la base' using errcode = '22023';
  end if;
  -- 1346: al deshacer, lo ya capturado sigue con el pendiente.
  if new.datos ? 'capturados'
     and not exists (select from public.pendientes x
                      where x.id = new.anterior_id and x.servicio_id = new.servicio_id and x.tipo = new.tipo
                        and x.datos -> 'capturados' = new.datos -> 'capturados') then
    raise exception 'Lo capturado lo anota la base' using errcode = '22023';
  end if;
  if new.datos ? 'estudios' or new.datos ? 'raro' then
    if new.tipo <> 'lab_especial' or not new.datos ? 'escrito' then
      raise exception 'Solo el laboratorio escrito lleva estudios' using errcode = '22023';
    end if;
    if jsonb_typeof(new.datos -> 'estudios') is distinct from 'array'
       or jsonb_array_length(new.datos -> 'estudios') = 0 then
      raise exception 'Marca al menos un estudio' using errcode = '22023';
    end if;
    if exists (select from jsonb_array_elements(new.datos -> 'estudios') k
                where jsonb_typeof(k) <> 'string' or not (k #>> '{}') = any (app.estudios_de_pendiente()))
       or (select count(*) <> count(distinct k) from jsonb_array_elements_text(new.datos -> 'estudios') k) then
      raise exception 'Estudio desconocido o repetido' using errcode = '22023';
    end if;
    if new.datos ? 'raro' then
      v_raro := left(nullif(regexp_replace(trim(coalesce(new.datos ->> 'raro', '')), '\s+', ' ', 'g'), ''), 120);
      if jsonb_typeof(new.datos -> 'raro') <> 'string' or v_raro is null then
        raise exception 'Escribe el estudio' using errcode = '22023';
      end if;
      new.datos := new.datos || jsonb_build_object('raro', v_raro);
    end if;
  end if;
  -- Donadores: cuántos paquetes y, si se dijo, el tipo de sangre (0566).
  if new.datos ? 'paquetes' or new.datos ? 'tipo_sangre' then
    if new.tipo <> 'donadores' then
      raise exception 'Solo los donadores llevan paquetes' using errcode = '22023';
    end if;
    if jsonb_typeof(new.datos -> 'paquetes') is distinct from 'number' then
      raise exception 'Elige cuántos paquetes' using errcode = '22023';
    end if;
    v_n := (new.datos ->> 'paquetes')::numeric;
    if v_n <> trunc(v_n) or v_n < 1 or v_n > 10 then
      raise exception 'Elige cuántos paquetes (1 a 10)' using errcode = '22023';
    end if;
    if new.datos ? 'tipo_sangre'
       and not coalesce((new.datos ->> 'tipo_sangre') = any (array['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']), false) then
      raise exception 'Tipo de sangre no válido' using errcode = '22023';
    end if;
  end if;
  return new;
end $function$;

create or replace function app.pendiente_historial_json(p pendientes)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
as $function$
  select jsonb_build_object(
    'id', p.id, 'tipo', p.tipo, 'descripcion', p.descripcion, 'estado', p.estado, 'origen', p.origen,
    'cierre_decision', p.cierre_decision, 'cierre_nota', p.cierre_nota,
    'creado_en', p.creado_en, 'cerrado_en', p.cerrado_en,
    'nacio_en', p.nacio_en, 'nacio_de', p.nacio_de, 'proceso_desde', p.proceso_desde,
    'creado_por', case when p.creado_por is not null then jsonb_build_object(
      'id', p.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.creado_por and m.servicio_id = p.servicio_id)) end,
    'cerrado_por', case when p.cerrado_por is not null then jsonb_build_object(
      'id', p.cerrado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.cerrado_por and m.servicio_id = p.servicio_id)) end,
    'resultado', app.resultado_de_pendiente(p),
    'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en desc), '[]'::jsonb)
                from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
               where j.servicio_id = p.servicio_id and j.pendiente_id = any (case when p.tipo in ('rx_lesion', 'rx_control')
                                                then app.cadena_de_estudio(p) else array[p.id] end)
                 and a.subido_en is not null))
    || case when p.tipo in ('rx_lesion', 'rx_control')
            then jsonb_build_object('momento', app.momento_de_estudio(p)) else '{}'::jsonb end
    -- 1346: la última vez que se deshizo, quién y cuándo.
    || case when p.datos ? 'deshecho'
            then jsonb_build_object('deshecho', jsonb_build_object(
              'por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo) from public.personal m
                       where m.id = (p.datos #>> '{deshecho,por}')::uuid and m.servicio_id = p.servicio_id),
              'en', p.datos #> '{deshecho,en}')) else '{}'::jsonb end
$function$;

-- A quién estaba asignado y quién dijo «Voy yo» pasan a la fila que sigue: eso lo puso otra persona. Lo que ya
-- tenga la nueva se queda.
create function app.pendiente_pasar_quien_lo_tiene(p_de uuid, p_a uuid, p_servicio uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  with t as (
    update public.pendiente_asignaciones x set retirada_en = now(), retirada_por = x.asignada_por
     where x.servicio_id = p_servicio and x.pendiente_id = p_de and x.retirada_en is null
       and not exists (select from public.pendiente_asignaciones y
                        where y.servicio_id = p_servicio and y.pendiente_id = p_a and y.retirada_en is null)
    returning x.*)
  insert into public.pendiente_asignaciones
    (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, asignada_en, vista_en)
  select t.unidad_id, t.servicio_id, p_a, t.estancia_id, t.asignada_a, t.asignada_por, t.origen, t.asignada_en, t.vista_en
    from t;
  with t as (
    update public.pendiente_tomas x set soltada_en = now(), soltada_motivo = 'reasignada'
     where x.servicio_id = p_servicio and x.pendiente_id = p_de and x.soltada_en is null and x.origen = 'prioritario'
       and not exists (select from public.pendiente_tomas y
                        where y.servicio_id = p_servicio and y.pendiente_id = p_a and y.soltada_en is null)
    returning x.*)
  insert into public.pendiente_tomas
    (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, origen, tomada_en, ultimo_avance_en)
  select t.unidad_id, t.servicio_id, p_a, t.estancia_id, t.persona_id, t.origen, t.tomada_en, t.ultimo_avance_en from t;
end $$;

-- 0380, 1346: lo reabierto al deshacer sigue prioritario y con quien lo tenía.
create or replace function app.prioridad_sigue_al_reabierto() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.estado = 'abierto' and app.pendiente_deshecho(new) then
    update public.pendiente_prioridades r set pendiente_id = new.id
     where r.servicio_id = new.servicio_id and r.pendiente_id = new.anterior_id and r.retirada_en is null;
    perform app.pendiente_pasar_quien_lo_tiene(new.anterior_id, new.id, new.servicio_id);
  end if;
  return null;
end $$;

drop function app.fn_deshacer_pendiente(uuid);
create or replace function app.fn_deshacer_pendiente(p_pendiente uuid, p_clave uuid default null)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  n public.pendientes;
  c public.pendientes;
  s public.pendiente_solicitudes;
  v_yo uuid := app.personal_actual();
  r jsonb;
  v_quien text;
begin
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  -- Mismo orden de candados que las demás operaciones: estancia y luego sus filas hijas.
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio for update;
  -- 1346: el reintento de un «Deshacer» sin respuesta contesta lo mismo; no vuelve a deshacer lo que siguió.
  r := app.guardado_repetido(p_clave, 'deshacer_pendiente', jsonb_build_object('pendiente', p_pendiente));
  if r is not null then
    return jsonb_build_object('repetido', true, 'cancelado', null, 'pendiente',
      (select to_jsonb(x) from public.pendientes x
        where x.id = (r ->> 'pendiente_id')::uuid and x.servicio_id = v_servicio));
  end if;
  if p.estado = 'abierto' then
    select * into s from public.pendiente_solicitudes x
     where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.deshecha_en is null and x.contestada_en is null
       for update;
    if s.id is null then
      -- Nada que deshacer: sigue abierto (y en su primer tiempo).
      perform app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', p.id));
      return jsonb_build_object('pendiente', to_jsonb(p), 'cancelado', null, 'solicitud_deshecha', null);
    end if;
    -- 1346: la suya ya la había deshecho, y otra persona volvió a pedirlo: esa se queda (también ante el jefe).
    if s.registrada_por is distinct from v_yo
       and exists (select from public.pendiente_solicitudes x
                    where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.registrada_por = v_yo
                      and x.deshecha_en is not null) then
      perform app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', p.id));
      return jsonb_build_object('pendiente', to_jsonb(p), 'cancelado', null, 'solicitud_deshecha', null);
    end if;
    if not app.es_jefe() and s.registrada_por is distinct from app.personal_actual() then
      raise exception 'Solo quien la registró puede deshacerla' using errcode = '42501';
    end if;
    if not app.es_jefe() and s.creado_en < now() - interval '10 minutes' then
      raise exception 'Ya pasó el tiempo para deshacer' using errcode = 'P0001';
    end if;
    update public.pendiente_solicitudes set deshecha_en = now(), deshecha_por = app.personal_actual()
     where id = s.id and servicio_id = v_servicio returning * into s;
    perform app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', p.id));
    return jsonb_build_object('pendiente', to_jsonb(p), 'cancelado', null, 'solicitud_deshecha', to_jsonb(s));
  end if;

  -- ¿Ya se deshizo? Manda la última fila de la cadena: abierta, se contesta esa; si alguien ya la volvió a cerrar,
  -- se dice quién y no se reabre (1346).
  n := app.pendiente_siguiente(p);
  if n.estado = 'abierto' then
    perform app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', n.id));
    return jsonb_build_object('pendiente', to_jsonb(n), 'cancelado', null);
  elsif n.id is not null then
    perform app.rechazar_ya_hecho(
      case when n.cierre_decision = 'anulado' then 'anulado' when n.estado = 'cancelado' then 'no_aplica'
           else 'cerrado' end, n.cerrado_por, n.cerrado_en, v_servicio);
  end if;

  if p.cerrado_por is distinct from app.personal_actual() then
    raise exception 'Solo quien lo marcó puede deshacerlo' using errcode = '42501';
  end if;
  if p.cerrado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; agrega el pendiente de nuevo' using errcode = 'P0001';
  end if;
  if p.tipo in ('a_cargo_otro_servicio', 'envio_tercer_nivel') then
    raise exception 'Ese pendiente se registra con su propia operación' using errcode = '22023';
  end if;
  -- 1346: otra persona ya le anotó algo a lo hecho. Reabrirlo escondería su nota.
  select x.nombre_completo into v_quien
    from public.pendiente_resultados_agregados g join public.personal x on x.id = g.creado_por and x.servicio_id = g.servicio_id
   where g.servicio_id = v_servicio and g.pendiente_id = p.id and g.creado_por is distinct from v_yo
   order by g.creado_en limit 1;
  if v_quien is not null then
    raise exception '% ya le agregó una nota: se queda como está', v_quien using errcode = 'P0001';
  end if;

  -- El "¿ya se tomaron?" que abrió este cierre antes de 0401 (cadena), si nadie lo ha tocado.
  update public.pendientes x
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'no_aplica', cierre_nota = 'Se deshizo el pendiente anterior'
   where x.estancia_id = p.estancia_id and x.servicio_id = v_servicio and x.estado = 'abierto' and x.tipo = 'labs_tomados'
     and (x.anterior_id = p.id
          or x.nacio_de in (select y.id from public.pendientes y
                         where y.anterior_id = p.id and y.servicio_id = v_servicio and y.tipo = 'labs_tomados'))
  returning * into c;

  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen,
                                 anterior_id, datos, creado_por)
  values (p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
          p.datos || jsonb_build_object('deshace', p.id), app.personal_actual())
  on conflict do nothing
  returning * into n;
  if n.id is null then
    -- Ya hay otro abierto del mismo tipo (lo agregó alguien más): ese es el vigente.
    select * into n from public.pendientes x
     where x.estancia_id = p.estancia_id and x.servicio_id = v_servicio and x.tipo = p.tipo and x.estado = 'abierto'
       and not (x.datos ? 'escrito')
       and (not (p.tipo = any (app.tipos_por_texto()))
            or coalesce(lower(trim(x.descripcion)), '') = coalesce(lower(trim(p.descripcion)), ''));
    if n.id is not null then
      perform app.pendiente_pasar_quien_lo_tiene(p.id, n.id, v_servicio);
    end if;
  end if;
  perform app.recalcular_estado(e.id);
  perform app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', n.id));
  return jsonb_build_object('pendiente', to_jsonb(n),
                            'cancelado', case when c.id is not null then to_jsonb(c) end);
end $function$;
comment on function app.fn_deshacer_pendiente(uuid, uuid) is
  'guardado: agrega una fila que sigue a la que cerró esa misma persona; si alguien ya siguió, no escribe y dice quién';
comment on function app.fn_decidir_pendiente(uuid, public.decision_pendiente, text) is
  'guardado: solo cierra lo que sigue abierto, con el renglón apartado; si otra persona ya lo cerró, dice quién y cuándo';
comment on function app.fn_resolver_pendiente(uuid, text) is
  'guardado: es app.fn_decidir_pendiente con «hecho»; si otra persona ya lo cerró, dice quién y cuándo';

create or replace function app.fn_agregar_resultado_pendiente(p_pendiente uuid, p_texto text, p_clave_idempotencia uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_texto text := nullif(regexp_replace(trim(coalesce(p_texto, '')), '\s+', ' ', 'g'), '');
  p public.pendientes;
  r public.pendiente_resultados_agregados;
begin
  perform app.exigir_quien_completa();
  if p_clave_idempotencia is not null then
    select * into r from public.pendiente_resultados_agregados x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave_idempotencia;
    if r.id is not null then
      if r.pendiente_id <> p_pendiente then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return jsonb_build_object('agregado', to_jsonb(r), 'repetido', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio
   for share;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  if p.estado <> 'resuelto' then
    raise exception 'Solo a un pendiente ya cerrado como hecho' using errcode = 'P0001';
  end if;
  -- 1346: si lo deshicieron mientras se escribía, la nota quedaría en una fila que ya nadie ve.
  if exists (select from public.pendientes x
              where x.anterior_id = p.id and x.tipo = p.tipo and x.servicio_id = v_servicio) then
    raise exception 'Ese pendiente se deshizo y sigue abierto: anótalo ahí' using errcode = 'P0001';
  end if;
  if v_texto is null then
    raise exception 'Escribe la nota' using errcode = '22023', hint = 'falta_resultado';
  end if;
  if length(v_texto) > 300 or v_texto ~ '[[:cntrl:]]' then
    raise exception 'La nota cabe en 300 letras' using errcode = '22023';
  end if;
  insert into public.pendiente_resultados_agregados
    (unidad_id, servicio_id, estancia_id, pendiente_id, texto, clave_idempotencia, creado_por)
  values (p.unidad_id, p.servicio_id, p.estancia_id, p.id, v_texto, p_clave_idempotencia, app.personal_actual())
  returning * into r;
  return jsonb_build_object('agregado', to_jsonb(r), 'repetido', false);
end $function$;
comment on function app.fn_agregar_resultado_pendiente(uuid, text, uuid) is
  'guardado: agrega un renglón a un pendiente hecho, con quién y cuándo; no reescribe el cierre (0671, 0979, 1346)';

-- Asignar dice si cambió algo: sin cambio (ya lo tenía esa persona) no hay nada propio que deshacer.
create or replace function app.fn_asignar_pendiente(p_pendiente uuid, p_para uuid DEFAULT NULL::uuid, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_jefe boolean := app.es_jefe();
  v_yo public.personal;
  v_para public.personal;
  v_previa public.pendiente_asignaciones;
  v_asig public.pendiente_asignaciones;
  v_prioridad uuid;
  v_dirigido jsonb;
  p public.pendientes;
begin
  select * into v_yo from public.personal x
   where x.id = app.personal_actual() and x.servicio_id = v_servicio and x.activo;
  if not v_jefe and (v_yo.id is null or v_yo.tipo <> 'medico_base') then
    raise exception 'Solo el jefe o un médico de base asigna pendientes' using errcode = '42501';
  end if;
  if p_clave is not null then
    select * into v_asig from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.clave_idempotencia = p_clave;
    if v_asig.id is not null then
      return jsonb_build_object('pendiente_id', v_asig.pendiente_id, 'asignada_a', v_asig.asignada_a,
                                'repetida', true, 'cambio', true);
    end if;
  end if;
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(p.estancia_id);
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio for update;
  if p.estado <> 'abierto' then
    -- Asignar algo ya cerrado no tiene «lo mismo que había»: siempre se dice quién lo cerró.
    perform app.rechazar_ya_hecho(
      case when p.cierre_decision = 'anulado' then 'anulado'
           when p.estado = 'cancelado' then 'no_aplica' else 'cerrado' end,
      p.cerrado_por, p.cerrado_en, v_servicio);
  end if;
  if p_para is not null then
    v_para := app.residente_activo(v_servicio, p_para);
    if v_para.id is null then
      raise exception 'Elige un residente activo del servicio' using errcode = '22023';
    end if;
  end if;
  select r.id into v_prioridad from public.pendiente_prioridades r
   where r.servicio_id = v_servicio and r.pendiente_id = p.id and r.retirada_en is null;
  if v_prioridad is not null then
    if not v_jefe then
      raise exception 'Es prioritario del jefe: lo dirige el jefe' using errcode = '42501';
    end if;
    v_dirigido := app.fn_prioridad_dirigir(v_prioridad, p_para);
    return jsonb_build_object('pendiente_id', p.id, 'asignada_a', p_para, 'repetida', false, 'prioritario', true,
                              'cambio', v_dirigido -> 'cambio');
  end if;
  select * into v_previa from public.pendiente_asignaciones a
   where a.servicio_id = v_servicio and a.pendiente_id = p.id and a.retirada_en is null
     for update;
  if v_previa.asignada_a is not distinct from p_para then
    return jsonb_build_object('pendiente_id', p.id, 'asignada_a', p_para, 'repetida', true, 'cambio', false);
  end if;
  if v_previa.id is not null then
    update public.pendiente_asignaciones set retirada_en = now(), retirada_por = v_yo.id
     where id = v_previa.id and servicio_id = v_servicio;
  end if;
  if p_para is not null then
    insert into public.pendiente_asignaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, clave_idempotencia)
    values (p.unidad_id, v_servicio, p.id, p.estancia_id, p_para, v_yo.id,
            case when v_jefe then 'jefe' else 'medico_base' end, p_clave);
  end if;
  return jsonb_build_object('pendiente_id', p.id, 'asignada_a', p_para, 'repetida', false, 'cambio', true);
end $function$;

-- «Deshacer» de asignar: regresa a quien lo tenía antes de ese cambio, si nadie lo cambió después.
create function app.fn_deshacer_asignacion(p_pendiente uuid, p_quedo uuid default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  p public.pendientes;
  a public.pendiente_asignaciones;
  antes public.pendiente_asignaciones;
  m public.pendiente_tomas;
  r jsonb;
  v_en timestamptz;
begin
  -- Quién puede, lo mismo que al asignar.
  if not app.es_jefe() and not exists (select from public.personal x
                                        where x.id = v_yo and x.servicio_id = v_servicio and x.activo
                                          and x.tipo = 'medico_base') then
    raise exception 'Solo el jefe o un médico de base asigna pendientes' using errcode = '42501';
  end if;
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(p.estancia_id);
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio for update;
  r := app.guardado_repetido(p_clave, 'deshacer_asignacion',
    jsonb_build_object('pendiente', p_pendiente, 'quedo', p_quedo));
  if r is not null then
    return r || jsonb_build_object('repetido', true);
  end if;
  if p.estado <> 'abierto' then
    perform app.rechazar_ya_hecho(
      case when p.cierre_decision = 'anulado' then 'anulado' when p.estado = 'cancelado' then 'no_aplica'
           else 'cerrado' end, p.cerrado_por, p.cerrado_en, v_servicio);
  end if;
  if not app.es_jefe() and exists (select from public.pendiente_prioridades x
                                    where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.retirada_en is null) then
    raise exception 'Es prioritario del jefe: lo dirige el jefe' using errcode = '42501';
  end if;
  select * into a from public.pendiente_asignaciones x
   where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.retirada_en is null for update;
  -- La que estaba: la que se retiró en ese mismo cambio.
  select * into antes from public.pendiente_asignaciones x
   where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.retirada_en is not null
     and (a.id is null or x.retirada_en = a.asignada_en)
   order by x.retirada_en desc, x.asignada_en desc limit 1;
  v_en := coalesce(a.asignada_en, antes.retirada_en);
  if v_en is null or a.asignada_a is distinct from p_quedo
     or v_yo is distinct from (case when a.id is null then antes.retirada_por else a.asignada_por end) then
    raise exception 'Otra persona ya cambió a quién le toca: se queda como está' using errcode = 'P0001';
  end if;
  if v_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; asígnalo de nuevo' using errcode = 'P0001';
  end if;
  -- Reasignar un prioritario atendió su «No se pudo»: deshacerlo dejaría sin aviso a quien lo dijo.
  if exists (select from public.prioridad_no_se_pudo x
               join public.pendiente_prioridades q on q.id = x.prioridad_id and q.servicio_id = v_servicio
              where x.servicio_id = v_servicio and q.pendiente_id = p.id and x.atendido_en = v_en) then
    raise exception 'Con ese cambio se atendió un «No se pudo»: asígnalo de nuevo' using errcode = 'P0001';
  end if;
  -- Quien se fue del servicio ya no lo puede tener: queda para quien lo tome.
  if antes.id is not null and (app.residente_activo(v_servicio, antes.asignada_a)).id is null then
    antes := null;
  end if;
  if a.id is not null then
    update public.pendiente_asignaciones set retirada_en = now(), retirada_por = v_yo where id = a.id and servicio_id = v_servicio;
  end if;
  if antes.id is not null then
    insert into public.pendiente_asignaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, asignada_en, vista_en)
    values (p.unidad_id, v_servicio, p.id, p.estancia_id, antes.asignada_a, antes.asignada_por, antes.origen,
            antes.asignada_en, antes.vista_en);
  end if;
  -- Un prioritario que alguien ya llevaba: reasignarlo se lo soltó (0380). Vuelve a ser suyo.
  select * into m from public.pendiente_tomas x
   where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.soltada_en = v_en and x.soltada_motivo = 'reasignada'
     and not exists (select from public.pendiente_tomas y
                      where y.servicio_id = v_servicio and y.pendiente_id = p.id and y.soltada_en is null)
   order by x.tomada_en desc limit 1;
  if m.id is not null then
    insert into public.pendiente_tomas
      (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, origen, tomada_en, ultimo_avance_en)
    values (m.unidad_id, m.servicio_id, m.pendiente_id, m.estancia_id, m.persona_id, 'prioritario', m.tomada_en,
            m.ultimo_avance_en);
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', p.id, 'asignada_a', antes.asignada_a))
         || jsonb_build_object('repetido', false);
end $$;
comment on function app.fn_deshacer_asignacion(uuid, uuid, uuid) is
  'guardado: solo regresa la asignación que hizo esa persona; si otra la cambió, no escribe y lo dice';

-- «Deshacer» de una foto recién guardada en un pendiente: se anula, no se borra. Después de 10 minutos, solo el jefe.
create function app.fn_deshacer_foto(p_archivo uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  j public.adjuntos;
  a public.archivos;
  p public.pendientes;
  v_motivo constant text := 'Se deshizo al guardarla';
begin
  select x.* into j from public.adjuntos x
   where x.archivo_id = p_archivo and x.servicio_id = v_servicio and x.pendiente_id is not null;
  if j.id is null then
    raise exception 'Foto no encontrada' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(j.estancia_id);
  select * into a from public.archivos x where x.id = p_archivo and x.servicio_id = v_servicio for update;
  if j.creado_por is distinct from app.personal_actual() then
    raise exception 'Solo quien la tomó puede deshacerla' using errcode = '42501';
  end if;
  if a.anulado_en is not null then
    return jsonb_build_object('archivo_id', a.id, 'repetido', true);
  end if;
  if a.subido_en is null or a.subido_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; pídele al jefe que la anule' using errcode = 'P0001';
  end if;
  -- Con ella ya quedó hecho (o la pide, y es la única): primero se deshace el pendiente.
  select * into p from public.pendientes x where x.id = j.pendiente_id and x.servicio_id = v_servicio;
  if (app.pendiente_siguiente(p)).id is not null then
    p := app.pendiente_siguiente(p);
  end if;
  if p.estado = 'resuelto' and p.cerrado_en >= a.subido_en then
    raise exception 'El pendiente ya quedó hecho con esta foto: se queda' using errcode = 'P0001';
  end if;
  update public.archivos set anulado_en = now(), anulado_motivo = v_motivo where id = a.id and servicio_id = v_servicio;
  return jsonb_build_object('archivo_id', a.id, 'repetido', false);
end $$;
comment on function app.fn_deshacer_foto(uuid) is
  'guardado: solo anula la foto que esa persona acaba de guardar; si el pendiente ya quedó hecho con ella, no';

-- ¿Este pendiente quedó hecho con algún número de esa captura? (los que pedía, o la que solo esperaba su foto).
create function app.pendiente_usa_captura(p public.pendientes, p_capturada_en timestamptz, p_labs text[]) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((p.datos ->> 'resultado_en')::timestamptz = p_capturada_en, false)
      or exists (select from jsonb_each(coalesce(p.datos -> 'capturados', '{}')) k
                  where k.value ->> 'laboratorio_id' = any (p_labs))
$$;

-- Hb, TP y plaquetas vigentes: lo que cierra «Laboratorios prequirúrgicos» (app.censo_capturar_fijos).
create function app.labs_prequirurgicos_completos(p_estancia uuid) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select v -> 'hb' <> 'null' and v -> 'tp' <> 'null' and v -> 'plaquetas' <> 'null'
    from app.censo_labs_vigentes(p_estancia) v
$$;

create function app.rechazar_captura_usada(p public.pendientes) returns void
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare q jsonb := app.persona_breve(p.cerrado_por, p.servicio_id);
begin
  raise exception '% ya terminó % con estos números: se quedan',
    coalesce(nullif(concat_ws(' ', q ->> 'grado', q ->> 'nombre'), ''), 'Otra persona'),
    '«' || app.texto_breve_pendiente(p) || '»' using errcode = 'P0001';
end $$;

-- «Deshacer» de una captura de laboratorios: anula esos números y su hoja, y regresa los pendientes a como estaban.
create function app.fn_deshacer_bateria(p_bateria uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_motivo constant text := 'Se deshizo la captura';
  b public.baterias_laboratorio;
  x public.pendientes;
  v_labs text[];
  v_completos boolean;
  v_reabiertos uuid[] := '{}';
begin
  select * into b from public.baterias_laboratorio y where y.id = p_bateria and y.servicio_id = v_servicio;
  if b.id is null then
    raise exception 'Captura no encontrada' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(b.estancia_id);
  if b.capturado_por is distinct from v_yo then
    raise exception 'Solo quien la capturó puede deshacerla' using errcode = '42501';
  end if;
  if not exists (select from public.laboratorios l
                  where l.bateria_id = b.id and l.servicio_id = v_servicio and l.anulado_en is null)
     and not exists (select from public.laboratorios_personalizados l
                      where l.bateria_id = b.id and l.servicio_id = v_servicio and l.anulado_en is null) then
    return jsonb_build_object('bateria_id', b.id, 'repetido', true, 'reabiertos', '[]'::jsonb);
  end if;
  if b.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; corrígelos en Laboratorios' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(l.id::text), '{}') into v_labs
    from public.laboratorios l where l.bateria_id = b.id and l.servicio_id = v_servicio;
  -- 1346: lo que otra persona ya terminó con estos números (los que faltaban, su foto o atender el valor) se queda, y
  -- con él los números.
  for x in select * from public.pendientes y
            where y.servicio_id = v_servicio and y.estancia_id = b.estancia_id and y.estado = 'resuelto'
              and y.cerrado_por <> v_yo
              and (y.datos ->> 'laboratorio_id' = any (v_labs) or app.pendiente_usa_captura(y, b.creado_en, v_labs))
              and (app.pendiente_siguiente(y)).id is null
            order by y.cerrado_en, y.id limit 1
  loop
    perform app.rechazar_captura_usada(x);
  end loop;
  if exists (select from public.laboratorios_personalizados l
              where l.bateria_id = b.id and l.servicio_id = v_servicio and l.corregido_por is distinct from v_yo
                and l.corregido_en is not null) then
    raise exception 'Otra persona ya corrigió estos laboratorios: se quedan' using errcode = 'P0001';
  end if;
  -- Un permiso para programar que terminó con estos números no se puede volver a abrir.
  if exists (select from public.labs_alterados_excepciones y
              where y.servicio_id = v_servicio and y.estancia_id = b.estancia_id and y.terminada_en = b.creado_en) then
    raise exception 'Con estos números terminó el permiso de programar con laboratorios alterados: corrígelos en Laboratorios'
      using errcode = 'P0001';
  end if;

  v_completos := app.labs_prequirurgicos_completos(b.estancia_id);
  update public.laboratorios set anulado_en = now(), anulado_motivo = v_motivo
   where bateria_id = b.id and servicio_id = v_servicio and anulado_en is null;
  update public.laboratorios_personalizados set anulado_en = now(), anulado_motivo = v_motivo, anulado_por = v_yo
   where bateria_id = b.id and servicio_id = v_servicio and anulado_en is null;
  update public.archivos a set anulado_en = now(), anulado_motivo = v_motivo
    from public.adjuntos j
   where j.bateria_id = b.id and j.servicio_id = v_servicio and a.id = j.archivo_id and a.servicio_id = v_servicio
     -- La hoja que subió otra persona se queda.
     and j.creado_por = v_yo and a.anulado_en is null;
  perform app.censo_actualizar_hb(b.estancia_id);

  v_completos := v_completos and not app.labs_prequirurgicos_completos(b.estancia_id);

  -- Lo que se cerró con estos números vuelve a quedar abierto, si nadie siguió con él.
  for x in select * from public.pendientes y
            where y.servicio_id = v_servicio and y.estancia_id = b.estancia_id and y.estado = 'resuelto'
              and (y.cerrado_por = v_yo and y.cerrado_en = b.creado_en
                     and y.tipo = any (app.tipos_que_cierra_la_bateria() || 'lab_especial'::public.tipo_pendiente)
                   or y.cerrado_por = v_yo and app.pendiente_usa_captura(y, b.creado_en, v_labs)
                   -- Los prequirúrgicos los cierra la captura que los completa: sin estos números ya no lo están.
                   or v_completos and y.tipo = 'labs_prequirurgicos' and y.cerrado_en >= b.creado_en)
              and (app.pendiente_siguiente(y)).id is null
            order by y.creado_en, y.id
  loop
    if x.cerrado_por is distinct from v_yo then
      perform app.rechazar_captura_usada(x);
    end if;
    v_reabiertos := v_reabiertos || (app.fn_deshacer_pendiente(x.id) -> 'pendiente' ->> 'id')::uuid;
  end loop;
  -- Los números que ya no valen dejan de contar en lo que sigue abierto.
  update public.pendientes y
     set datos = (y.datos - 'capturados' - 'resultado_en')
                 || case when y.datos ? 'capturados' and q.quedan <> '{}'
                         then jsonb_build_object('capturados', q.quedan) else '{}' end
                 || case when y.datos ? 'resultado_en' and (y.datos ->> 'resultado_en')::timestamptz <> b.creado_en
                         then jsonb_build_object('resultado_en', y.datos -> 'resultado_en') else '{}' end
    from (select z.id, coalesce(jsonb_object_agg(k.key, k.value)
                                  filter (where not k.value ->> 'laboratorio_id' = any (v_labs)), '{}') as quedan
            from public.pendientes z
            left join lateral jsonb_each(coalesce(z.datos -> 'capturados', '{}')) k on true
           where z.servicio_id = v_servicio and z.estancia_id = b.estancia_id and z.estado = 'abierto'
           group by z.id) q
   where y.id = q.id and y.servicio_id = v_servicio and (y.datos ? 'capturados' or y.datos ? 'resultado_en');
  -- «Corregir …»: se retira el que nació con esos números, si nadie lo tocó, y vuelve el que ellos habían retirado.
  update public.pendientes y
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = v_yo, cierre_decision = 'no_aplica', cierre_nota = v_motivo
   where y.servicio_id = v_servicio and y.estancia_id = b.estancia_id and y.estado = 'abierto' and y.datos ? 'lab_grave'
     and y.datos ->> 'laboratorio_id' = any (v_labs)
     and not exists (select from public.pendiente_asignaciones s where s.servicio_id = v_servicio and s.pendiente_id = y.id)
     and not exists (select from public.pendiente_prioridades s where s.servicio_id = v_servicio and s.pendiente_id = y.id);
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos, creado_por)
  select y.unidad_id, y.servicio_id, y.estancia_id, y.tipo, y.descripcion, 'cadena', y.id,
         y.datos || jsonb_build_object('deshace', y.id), v_yo
    from public.pendientes y
   where y.servicio_id = v_servicio and y.estancia_id = b.estancia_id and y.estado = 'cancelado' and y.datos ? 'lab_grave'
     and y.cerrado_por is null and y.cerrado_en = b.creado_en and (app.pendiente_siguiente(y)).id is null
     -- Solo si el valor vigente sigue siendo grave: otra captura pudo corregirlo.
     and exists (select from jsonb_array_elements(app.labs_graves(app.config_censo(v_servicio),
                                                                  app.censo_labs_vigentes(b.estancia_id))) g
                  where g ->> 'clave' = y.datos ->> 'lab_grave')
     and not exists (select from public.pendientes z
                      where z.servicio_id = v_servicio and z.estancia_id = b.estancia_id and z.estado = 'abierto'
                        and z.datos ->> 'lab_grave' = y.datos ->> 'lab_grave')
  on conflict do nothing;
  perform app.recalcular_estado(b.estancia_id);
  return jsonb_build_object('bateria_id', b.id, 'repetido', false, 'reabiertos', to_jsonb(v_reabiertos));
end $$;
comment on function app.fn_deshacer_bateria(uuid) is
  'guardado: solo anula los números que esa persona acaba de capturar; si otra los corrigió, no escribe y lo dice';

-- «Deshacer» de una valoración: además de anularla, el pendiente vuelve con lo suyo y su solicitud sigue esperando
-- respuesta (una copia: la contestada no se toca), sin imprimirla otra vez.
create or replace function app.fn_deshacer_valoracion(p_valoracion uuid) returns public.valoraciones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v public.valoraciones;
  n public.pendientes;
begin
  select * into v from public.valoraciones where id = p_valoracion and servicio_id = v_servicio;
  if not found then
    raise exception 'Valoración no encontrada' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(v.estancia_id);
  select * into v from public.valoraciones where id = v.id and servicio_id = v_servicio;
  if v.anulado_en is not null then
    return v;
  end if;
  if v.capturado_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien la capturó (o el jefe) puede deshacerla' using errcode = '42501';
  end if;
  if v.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; corrígela desde la ficha' using errcode = 'P0001';
  end if;
  v := app.fn_anular_valoracion(v.id, 'Se deshizo');
  select * into n from public.pendientes x
   where x.servicio_id = v_servicio and x.estancia_id = v.estancia_id and x.tipo::text = v.tipo::text and x.estado = 'abierto'
   order by x.creado_en desc, x.id limit 1;
  if n.id is not null then
    update public.pendientes x set datos = a.datos || x.datos
      from public.pendientes a
     where x.id = n.id and x.servicio_id = v_servicio and x.datos ->> 'valoracion_id' = v.id::text
       and a.id = x.anterior_id and a.servicio_id = v_servicio;
    insert into public.pendiente_solicitudes
      (unidad_id, servicio_id, pendiente_id, estancia_id, modo, formato_emitido_id, folio, desde, heredada_de, registrada_por)
    select s.unidad_id, s.servicio_id, n.id, s.estancia_id, s.modo, s.formato_emitido_id, s.folio, s.desde, s.id,
           s.registrada_por
      from public.pendiente_solicitudes s
     where s.servicio_id = v_servicio and s.pendiente_id in (n.id, n.anterior_id) and s.contestada_en = v.creado_en
       and s.deshecha_en is null and (app.solicitud_vigente(n.id)).id is null
     order by s.desde desc, s.id limit 1;
    perform app.hilo_anotar_pelota(n.id);
  end if;
  return v;
end $$;

-- «Deshacer» desde un pendiente ya hecho de la lista (al completar varios seguidos, cada uno el suyo): deshace lo que
-- lo cerró. Si fue una captura, la captura; si fue una respuesta o una valoración, esa; si no, el pendiente.
create function app.fn_deshacer_hecho(p_pendiente uuid, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  p public.pendientes;
  v_id uuid;
begin
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(p.estancia_id);
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio for update;
  if app.pendiente_se_cierra_haciendo(p) is not null or p.tipo = 'en_condiciones'
     or p.tipo = 'material_osteosintesis' and not app.material_es_llegada(p) then
    raise exception 'Se corrige donde se hizo' using errcode = 'P0001';
  end if;
  if p.estado = 'resuelto' and p.cerrado_por = v_yo and (app.pendiente_siguiente(p)).id is null then
    select b.id into v_id from public.baterias_laboratorio b
     where b.servicio_id = v_servicio and b.estancia_id = p.estancia_id and b.capturado_por = v_yo
       and b.creado_en = p.cerrado_en
       and p.tipo = any (app.tipos_que_cierra_la_bateria() || 'lab_especial'::public.tipo_pendiente)
     order by b.secuencia desc limit 1;
    if v_id is not null then
      return app.fn_deshacer_bateria(v_id);
    end if;
    select u.id into v_id from public.valoracion_vueltas u
     where u.servicio_id = v_servicio and u.nodo_id = p.id and u.anulada_en is null and u.creado_en = p.cerrado_en
     order by u.id limit 1;
    if v_id is not null then
      return app.fn_deshacer_vuelta(v_id);
    end if;
    if p.tipo in ('vpo', 'vpa') then
      select v.id into v_id from public.valoraciones v
       where v.servicio_id = v_servicio and v.estancia_id = p.estancia_id and v.tipo::text = p.tipo::text
         and v.anulado_en is null and v.creado_en = p.cerrado_en
       order by v.secuencia desc limit 1;
      if v_id is null then
        raise exception 'Se corrige en la ficha, en su valoración' using errcode = 'P0001';
      end if;
      return to_jsonb(app.fn_deshacer_valoracion(v_id));
    end if;
  end if;
  return app.fn_deshacer_pendiente(p.id, p_clave);
end $$;
comment on function app.fn_deshacer_hecho(uuid, uuid) is
  'guardado: deshace lo que cerró ese pendiente (la captura, la respuesta o el pendiente), solo si lo hizo esa persona';

-- Las fotos vivas de un pendiente, de la primera a la última; también las de antes de un «Deshacer».
create function app.fotos_del_pendiente(p_pendiente uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en, j.id), '[]'::jsonb)
            from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
           where j.servicio_id = v_servicio
             and j.pendiente_id = any (app.serie_cadena_de_pendiente(p_pendiente, v_servicio))
             and a.subido_en is not null and a.anulado_en is null);
end $$;

create or replace function app.pendientes_del_servicio_en(p_ahora timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_zona text;
  v_hoy date;
  v_desde timestamptz;
  v_resultado jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_zona := app.zona_horaria_servicio(v_servicio);
  v_hoy := app.fecha_local(p_ahora - interval '7 hours', v_zona);
  v_desde := (v_hoy::timestamp + interval '7 hours') at time zone v_zona;

  with lista as materialized (
    select x.*,
           coalesce(x.guardia_dia, app.fecha_local(x.creado_en - interval '7 hours', v_zona)) as dia_guardia,
           exists (select from public.pendientes a where a.id = x.anterior_id and a.servicio_id = v_servicio and a.tipo = x.tipo) as reabierto
      from public.pendientes x
      join public.estancias e on e.id = x.estancia_id and e.servicio_id = v_servicio and e.invalidada_en is null
     where x.servicio_id = v_servicio
       and ((x.estado = 'abierto' and e.egreso_en is null)
            or (x.estado <> 'abierto' and x.cerrado_en >= v_desde and x.cerrado_en <= p_ahora
                and not (x.cerrado_por is null and coalesce(x.cierre_nota, '') like 'Retirado: %')
                -- Lo automático que el sistema canceló solo (sin persona) no es trabajo de la guardia.
                and not (x.cerrado_por is null and x.estado = 'cancelado' and x.origen <> 'manual')
                and not exists (select from public.pendientes s
                                 where s.anterior_id = x.id and s.tipo = x.tipo and s.servicio_id = v_servicio)))
  ),
  guardias_de as (
    -- La guardia que lo dejó: la anotada (0973) o, en filas de antes, la de su día según la rotación.
    select d.dia, (select g.nombre from app.guardia_del_dia(v_servicio, d.dia) g) as nombre
      from (select distinct l.dia_guardia as dia from lista l where l.guardia_id is null) d
  ),
  asignaciones as (
    select distinct on (a.pendiente_id) a.pendiente_id, a.asignada_a
      from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.retirada_en is null
       and a.pendiente_id in (select l.id from lista l)
     order by a.pendiente_id, a.asignada_en desc
  ),
  personas as (
    select m.id, m.nombre_completo, m.tipo::text as tipo, re.grado
      from public.personal m
      left join public.residentes re on re.personal_id = m.id and re.servicio_id = v_servicio
     where m.servicio_id = v_servicio
       and m.id in (select l.creado_por from lista l union select l.cerrado_por from lista l
                    union select a.asignada_a from asignaciones a
                    union select s.registrada_por from public.pendiente_solicitudes s
                     where s.servicio_id = v_servicio and s.deshecha_en is null
                       and s.pendiente_id in (select l.id from lista l))
  )
  select jsonb_build_object(
    'fecha', v_hoy,
    'generado_en', p_ahora,
    'zona', v_zona,
    'yo', app.personal_actual(),
    'servicio', (select jsonb_build_object('id', s.id, 'nombre', s.nombre)
                   from public.servicios s where s.id = v_servicio),
    'guardia', jsonb_build_object('dia', v_hoy,
                                  'nombre', (select g.nombre from app.guardia_del_dia(v_servicio, v_hoy) g)),
    'pacientes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
               'espera', (select jsonb_build_object('lugar', w.lugar, 'detalle', w.detalle)
                            from public.esperas_de_cama w
                           where w.estancia_id = e.id and w.servicio_id = v_servicio and w.hasta is null),
               'tratante_id', e.medico_tratante_id, 'grave', e.grave,
               'egresado', e.egreso_en is not null)
             order by e.cama nulls last, e.ingreso_en)
        from public.estancias e
        join public.pacientes pa on pa.id = e.paciente_id and pa.unidad_id = e.unidad_id
       where e.servicio_id = v_servicio and e.id in (select l.estancia_id from lista l)), '[]'::jsonb),
    'pedidos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pedido_id', l.id, 'id', l.id, 'estancia_id', l.estancia_id,
               'dia', l.dia_guardia, 'tipo', l.tipo, 'descripcion', l.descripcion, 'origen', l.origen,
               'pedido_en', l.creado_en, 'del_jefe', l.del_jefe,
               'prioritario', exists (select from public.pendiente_prioridades pr
                                       where pr.pendiente_id = l.id and pr.servicio_id = v_servicio
                                         and pr.retirada_en is null),
               'pedido_por', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                       'tipo', q.tipo, 'grado', q.grado)
                                from personas q where q.id = l.creado_por),
               'asignado_a', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                       'tipo', q.tipo, 'grado', q.grado)
                                from asignaciones a join personas q on q.id = a.asignada_a
                               where a.pendiente_id = l.id),
               'guardia', jsonb_build_object(
                  'dia', l.dia_guardia,
                  'nombre', coalesce((select g.nombre from public.guardias g
                                       where g.id = l.guardia_id and g.servicio_id = v_servicio),
                                     (select d.nombre from guardias_de d where d.dia = l.dia_guardia))),
               'datos', l.datos,
               'estado', l.estado, 'decision', l.cierre_decision, 'cerrado_en', l.cerrado_en,
               'cerrado_por', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                        'tipo', q.tipo, 'grado', q.grado)
                                 from personas q where q.id = l.cerrado_por),
               'nota', l.cierre_nota, 'reabierto', l.reabierto,
               'serie', app.serie_de_pendiente(l.id, v_servicio),
               'resultado', case when l.estado <> 'abierto' then app.resultado_de_pendiente_id(l.id, v_servicio) end,
               -- 1346: fotos vivas, también las de antes de un «Deshacer».
               'fotos', (select count(*) from public.adjuntos j
                           join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
                          where j.servicio_id = v_servicio and a.subido_en is not null and a.anulado_en is null
                            and j.pendiente_id = any (case when l.anterior_id is null then array[l.id]
                                                           else app.serie_cadena_de_pendiente(l.id, v_servicio) end)),
               'solicitud', (select jsonb_build_object(
                                      'modo', s.modo, 'folio', s.folio, 'desde', s.desde,
                                      'por', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                                        'tipo', q.tipo, 'grado', q.grado)
                                                from personas q where q.id = s.registrada_por))
                               from public.pendiente_solicitudes s
                              where s.servicio_id = v_servicio and s.pendiente_id = l.id
                                and s.deshecha_en is null
                              -- La que espera respuesta; si ninguna espera, la más reciente.
                              order by (s.contestada_en is null) desc, s.desde desc, s.creado_en desc, s.id
                              limit 1),
               -- Abierto y sin ninguna que espere: la de arriba ya se contestó (1303).
               'solicitud_contestada', l.estado = 'abierto'
                 and exists (select from public.pendiente_solicitudes s
                              where s.servicio_id = v_servicio and s.pendiente_id = l.id
                                and s.deshecha_en is null and s.contestada_en is not null)
                 and not exists (select from public.pendiente_solicitudes s
                                  where s.servicio_id = v_servicio and s.pendiente_id = l.id
                                    and s.deshecha_en is null and s.contestada_en is null))
             order by l.creado_en, l.id)
        from lista l), '[]'::jsonb)
  ) into v_resultado;
  return v_resultado;
end $function$;

-- La clave de una actualización diaria vale dentro de su servicio.
alter table public.pendiente_actualizaciones
  drop constraint pendiente_actualizaciones_clave_idempotencia_key,
  add constraint pendiente_actualizaciones_clave_idempotencia_key unique (servicio_id, clave_idempotencia);

CREATE OR REPLACE FUNCTION app.fn_actualizacion_diaria(p_estancia uuid, p_valor valor_actualizacion, p_nota text DEFAULT NULL::text, p_clave_idempotencia uuid DEFAULT NULL::uuid, p_origen text DEFAULT 'embudo'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_nota text := left(nullif(trim(p_nota), ''), 1000);
  v_origen text := coalesce(p_origen, 'embudo');
  -- Día de guardia (corte de las 07:00) en la zona de la unidad del servicio.
  v_hoy date := app.fecha_local(now() - interval '7 hours', app.zona_horaria_servicio(v_servicio));
  p public.pendientes;
  a public.pendiente_actualizaciones;
begin
  if p_valor is null then
    raise exception 'Indica cómo sigue el paciente' using errcode = '22023';
  end if;
  if v_origen not in ('embudo', 'un_toque') then
    raise exception 'Origen desconocido (embudo, un_toque)' using errcode = '22023';
  end if;
  if v_origen = 'un_toque' and p_valor <> 'sigue_igual' then
    raise exception 'De un toque solo se marca «Sigue igual»' using errcode = '22023';
  end if;
  if p_clave_idempotencia is not null then
    select * into a from public.pendiente_actualizaciones
     where clave_idempotencia = p_clave_idempotencia and servicio_id = v_servicio;
    if found then
      return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = 'a_cargo_otro_servicio'
     and x.estado = 'abierto' for update;
  if p.id is null and e.estado not in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada')
     and not exists (select from public.manejos_conjuntos mc
                      where mc.estancia_id = e.id and mc.servicio_id = v_servicio and mc.concluido_en is null)
     and not app.no_apto_vigente(e) then
    raise exception 'La actualización diaria es para pacientes en evolución o a cargo de otro servicio'
      using errcode = 'P0001';
  end if;
  if p_valor = 'regresa_ortopedia' then
    raise exception 'Para regresar a Ortopedia indica la cama («Regresa a Ortopedia»)' using errcode = '22023';
  end if;
  -- De un toque: si ya está actualizado hoy (y no se deshizo), no se duplica.
  if v_origen = 'un_toque' then
    select * into a from public.pendiente_actualizaciones u
     where u.estancia_id = e.id and u.servicio_id = v_servicio and u.anulada_en is null
       and u.fecha_bitacora = v_hoy
     order by u.secuencia desc limit 1;
    if found then
      return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', true);
    end if;
  end if;
  insert into public.pendiente_actualizaciones
    (unidad_id, servicio_id, pendiente_id, estancia_id, fecha_bitacora, valor, texto, clave_idempotencia,
     creado_por, origen)
  values (e.unidad_id, e.servicio_id, p.id, e.id, v_hoy, p_valor, v_nota,
          p_clave_idempotencia, app.personal_actual(), v_origen)
  returning * into a;
  if p_valor = 'puede_irse' and p.id is not null then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Ya puede irse'
     where id = p.id and servicio_id = v_servicio;
  end if;
  -- 0422: «Empeoró» regresa a en evolución a quien ya podía irse.
  if p_valor = 'empeoro' and e.estado in ('prealta', 'listo_para_alta', 'alta_demorada') then
    update public.estancias
       set estado = 'en_evolucion', estado_manual = true, estado_motivo = 'Empeoró (actualización diaria)'
     where id = e.id and servicio_id = v_servicio returning * into e;
  end if;
  if p_valor = 'puede_irse' and e.estado not in ('listo_para_alta', 'alta_demorada') then
    update public.estancias
       set estado = 'listo_para_alta', estado_manual = true, estado_motivo = 'Ya puede irse (actualización diaria)'
     where id = e.id and servicio_id = v_servicio returning * into e;
  end if;
  return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', false);
end $function$
;

CREATE OR REPLACE FUNCTION app.fn_regresa_ortopedia(p_estancia uuid, p_cama text DEFAULT NULL::text, p_misma boolean DEFAULT false, p_nota text DEFAULT NULL::text, p_clave_idempotencia uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_cama text := upper(nullif(trim(p_cama), ''));
  p public.pendientes;
  m public.manejos_conjuntos;
  c public.cambios_de_servicio;
  v_actualizacion uuid;
  antes public.estancias := e;
begin
  if p_clave_idempotencia is not null then
    select x.* into c from public.cambios_de_servicio x
      join public.pendiente_actualizaciones u on u.id = x.actualizacion_id and u.servicio_id = x.servicio_id
     where u.clave_idempotencia = p_clave_idempotencia and x.servicio_id = v_servicio and x.estancia_id = e.id;
    if c.id is not null then
      return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'estado', e.estado, 'cama', e.cama,
                                'cama_ajena', e.cama_ajena, 'repetida', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = 'a_cargo_otro_servicio' and x.estado = 'abierto' for update;
  select * into m from public.manejos_conjuntos x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.concluido_en is null for update;
  if p.id is null and m.id is null and not e.cama_ajena then
    raise exception 'Ya está a cargo de Ortopedia en su cama' using errcode = 'P0001';
  end if;
  if coalesce(p_misma, false) then
    if e.cama_ajena then
      raise exception 'Su cama es de otro servicio: elige una cama de Ortopedia' using errcode = '22023';
    end if;
  else
    -- Cama de Ortopedia: el disparador censo_cama valida que esté libre (cama única).
    update public.estancias set cama_ajena = false, cama = v_cama where id = e.id and servicio_id = v_servicio;
  end if;
  -- La actualización del día (bitácora), como siempre: «Regresa a Ortopedia» (con el pendiente de
  -- antes de 0556 o con la marca; el check que exigía el pendiente se relaja arriba).
  if p.id is not null or m.id is not null then
    insert into public.pendiente_actualizaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, fecha_bitacora, valor, texto, clave_idempotencia, creado_por)
    values (e.unidad_id, e.servicio_id, p.id, e.id,
            -- Día de guardia (corte de las 07:00) en la zona de la unidad del servicio.
            app.fecha_local(now() - interval '7 hours', app.zona_horaria_servicio(e.servicio_id)),
            'regresa_ortopedia',
            left(nullif(trim(p_nota), ''), 1000), p_clave_idempotencia, app.personal_actual())
    returning id into v_actualizacion;
  end if;
  if p.id is not null then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Regresa a Ortopedia'
     where id = p.id and servicio_id = v_servicio;
  end if;
  if m.id is not null then
    update public.manejos_conjuntos
       set concluido_en = now(), concluido_por = app.personal_actual(), conclusion = 'regresa'
     where id = m.id and servicio_id = v_servicio;
  end if;
  if p.id is not null or m.id is not null then
    update public.estancias set estado_motivo = 'Regresó a Ortopedia'
     where id = e.id and servicio_id = v_servicio and estado = 'en_evolucion';
  end if;
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  insert into public.cambios_de_servicio
    (unidad_id, servicio_id, estancia_id, sentido, servicio_destino, cama_anterior, cama_ajena_anterior,
     cama_nueva, cama_ajena_nueva, estado_anterior, estado_motivo_anterior, estado_manual_anterior,
     pendiente_id, manejo_id, actualizacion_id, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, 'regresa',
          coalesce(m.servicio_conjunto, left(nullif(trim(p.datos ->> 'servicio'), ''), 100),
                   case when e.via_ingreso = 'otro_servicio' then left(e.via_ingreso_detalle, 100) end),
          antes.cama, antes.cama_ajena, e.cama, e.cama_ajena,
          antes.estado, antes.estado_motivo, antes.estado_manual, p.id, m.id,
          v_actualizacion, app.personal_actual())
  returning * into c;
  return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'estado', e.estado, 'cama', e.cama,
                            'cama_ajena', e.cama_ajena, 'repetida', false, 'version', e.version);
end $function$
;

revoke all on function app.pendiente_siguiente(public.pendientes), app.pendiente_deshecho(public.pendientes),
  app.pendiente_pasar_quien_lo_tiene(uuid, uuid, uuid), app.pendiente_usa_captura(public.pendientes, timestamptz, text[]),
  app.labs_prequirurgicos_completos(uuid), app.rechazar_captura_usada(public.pendientes), app.fn_deshacer_pendiente(uuid, uuid),
  app.fn_deshacer_asignacion(uuid, uuid, uuid), app.fn_deshacer_foto(uuid), app.fn_deshacer_bateria(uuid), app.fn_deshacer_hecho(uuid, uuid),
  app.fotos_del_pendiente(uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_deshacer_pendiente(uuid, uuid), app.fn_deshacer_asignacion(uuid, uuid, uuid),
  app.fn_deshacer_foto(uuid), app.fn_deshacer_bateria(uuid), app.fn_deshacer_hecho(uuid, uuid), app.fotos_del_pendiente(uuid) to authenticated;
