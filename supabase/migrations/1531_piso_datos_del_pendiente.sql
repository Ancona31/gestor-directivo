-- 1531 · Piso: un pendiente guarda solo los datos que la pantalla manda, cada uno con su tipo.
--
--  · Al crear («Agregar pendiente», el médico de base, el prioritario y el que se repite): la lista de
--    app.pendiente_datos_de_la_pantalla. Lo demás lo anota la base.
--  · Al leer: cada dato cuenta con su tipo.

-- Lo que arma la pantalla (src/lib/dominio/censo/pedido.ts, y «pedido» en el ingreso). Las reglas de cada tipo de pendiente
-- siguen en app.pendiente_datos_pedido. Un dato nuevo de la pantalla se agrega aquí.
create function app.pendiente_datos_de_la_pantalla(p_datos jsonb) returns jsonb
language plpgsql immutable set search_path = pg_catalog, public, pg_temp as $$
declare
  k text;
  v jsonb;
  t text;
  v_vale boolean;
begin
  if p_datos is null then
    return '{}';
  end if;
  if jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos del pendiente inválidos' using errcode = '22023';
  end if;
  for k, v in select * from jsonb_each(p_datos) loop
    t := jsonb_typeof(v);
    case
      when k in ('escrito', 'exige_foto') then v_vale := t = 'boolean';
      when k = 'paquetes' then v_vale := t = 'number';
      when k = 'formato' then v_vale := v in ('"servicios"', '"referencia"');
      when k in ('servicio', 'ambito', 'raro', 'tipo_sangre') then v_vale := t = 'string' and length(v #>> '{}') <= 120;
      when k in ('estudios', 'pedido') then
        v_vale := t = 'array';
        if v_vale then
          v_vale := jsonb_array_length(v) <= 10
                    and not exists (select from jsonb_array_elements(v) x
                                     where jsonb_typeof(x) <> 'string' or length(x #>> '{}') > 60);
        end if;
      else v_vale := false;
    end case;
    if not v_vale then
      raise exception 'Datos del pendiente inválidos' using errcode = '22023';
    end if;
  end loop;
  return p_datos;
end $$;

-- El identificador guardado en un texto, o nada si no lo es.
create function app.uuid_o_nulo(p_texto text) returns uuid
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case when p_texto ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then p_texto::uuid end
$$;

revoke all on function app.pendiente_datos_de_la_pantalla(jsonb), app.uuid_o_nulo(text)
  from public, anon, authenticated, service_role;
-- Lo usan lecturas que corren con la sesión de quien mira (app.pendiente_historial_json, app.adjunto_json).
grant execute on function app.uuid_o_nulo(text) to authenticated;

-- ── Al crear ──────────────────────────────────────────────────────────────────
create or replace function app.fn_crear_pendiente(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null, p_datos jsonb default '{}'::jsonb,
  p_clave uuid default null
) returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.exigir_captura();
  return app.crear_pendiente_manual(
    p_estancia, p_tipo, p_descripcion,
    app.pendiente_datos_de_la_pantalla(case when jsonb_typeof(p_datos) = 'object' then p_datos - 'solicitado_por' else p_datos end),
    p_clave);
end $$;

create or replace function app.fn_pedir_pendiente(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null,
  p_para uuid default null, p_clave uuid default null, p_datos jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo public.personal;
  v_para public.personal;
  v_previa public.pendiente_asignaciones;
  v_asig public.pendiente_asignaciones;
  p public.pendientes;
begin
  select * into v_yo from public.personal x
   where x.id = app.personal_actual() and x.servicio_id = v_servicio and x.activo;
  if v_yo.id is null or v_yo.tipo <> 'medico_base' then
    raise exception 'Solo el médico de base pide pendientes a su nombre' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_datos, '{}'::jsonb)) <> 'object' then
    raise exception 'Datos del pendiente inválidos' using errcode = '22023';
  end if;
  -- Reintento del mismo toque: lo que ya quedó.
  if p_clave is not null then
    select * into v_asig from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.clave_idempotencia = p_clave;
    if v_asig.id is not null then
      return jsonb_build_object('pendiente_id', v_asig.pendiente_id, 'asignada_a', v_asig.asignada_a,
                                'solicitado', true);
    end if;
  end if;
  if p_para is not null then
    select * into v_para from public.personal x
     where x.id = p_para and x.servicio_id = v_servicio and x.activo and x.tipo = 'residente';
    if v_para.id is null then
      raise exception 'Elige un residente activo del servicio' using errcode = '22023';
    end if;
  end if;

  p := app.crear_pendiente_manual(
    p_estancia, p_tipo, p_descripcion,
    app.pendiente_datos_de_la_pantalla(coalesce(p_datos, '{}'::jsonb) - 'solicitado_por')
      || jsonb_build_object('solicitado_por', jsonb_build_object('id', v_yo.id, 'nombre', v_yo.nombre_completo)), p_clave);

  if v_para.id is not null then
    select * into v_previa from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.pendiente_id = p.id and a.retirada_en is null
       for update;
    if v_previa.id is not null and v_previa.asignada_a = v_para.id then
      v_asig := v_previa;
    else
      if v_previa.id is not null then
        update public.pendiente_asignaciones set retirada_en = now(), retirada_por = v_yo.id
         where id = v_previa.id;
      end if;
      insert into public.pendiente_asignaciones as a
        (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, clave_idempotencia)
      values (p.unidad_id, v_servicio, p.id, p.estancia_id, v_para.id, v_yo.id, p_clave)
      returning * into v_asig;
    end if;
  end if;
  return jsonb_build_object('pendiente_id', p.id, 'asignada_a', v_asig.asignada_a,
                            'solicitado', coalesce(p.datos -> 'solicitado_por' ->> 'id' = v_yo.id::text, false));
end $$;

create or replace function app.fn_pendiente_prioritario_crear(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null,
  p_nota text default null, p_para uuid default null, p_clave uuid default null, p_datos jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_prioritarios();
  r public.pendiente_prioridades;
  x public.pendientes;
begin
  if jsonb_typeof(coalesce(p_datos, '{}'::jsonb)) <> 'object' then
    raise exception 'Datos del pendiente inválidos' using errcode = '22023';
  end if;
  if p_clave is not null then
    select * into r from public.pendiente_prioridades a
     where a.servicio_id = v_servicio and a.clave_idempotencia = p_clave;
    if r.id is not null then
      return app.prioridad_marcar(v_servicio, r.pendiente_id, p_nota, p_para, false, p_clave);
    end if;
  end if;
  if p_para is not null and (app.residente_activo(v_servicio, p_para)).id is null then
    raise exception 'Elige un residente activo del servicio' using errcode = '22023';
  end if;
  x := app.crear_pendiente_manual(p_estancia, p_tipo, p_descripcion,
                                  app.pendiente_datos_de_la_pantalla(coalesce(p_datos, '{}'::jsonb) - 'solicitado_por'), p_clave);
  return app.prioridad_marcar(v_servicio, x.id, p_nota, p_para, p_para is not null, p_clave);
end $$;

create or replace function app.fn_serie_crear(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null, p_datos jsonb default '{}',
  p_frecuencia public.frecuencia_serie default 'diario', p_hasta text default 'alta', p_veces integer default null,
  p_hasta_fecha date default null, p_exige_foto boolean default false, p_para uuid default null,
  p_prioritario boolean default false, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_jefe boolean := app.es_jefe();
  v_yo public.personal;
  v_desc text := left(nullif(regexp_replace(trim(coalesce(p_descripcion, '')), '\s+', ' ', 'g'), ''), 300);
  v_datos jsonb;
  v_hoy date;
  e public.estancias;
  s public.pendiente_series;
  v public.pendiente_serie_vueltas;
begin
  select * into v_yo from public.personal x
   where x.id = app.personal_actual() and x.servicio_id = v_servicio and x.activo;
  if v_yo.id is null or not (v_jefe or v_yo.tipo in ('medico_base', 'residente')) then
    raise exception 'Solo el jefe, los médicos de base y los residentes del servicio piden pendientes que se repiten'
      using errcode = '42501';
  end if;
  -- Reintento del mismo toque: lo que ya quedó.
  if p_clave is not null then
    select * into s from public.pendiente_series x where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if s.id is not null then
      select * into v from public.pendiente_serie_vueltas x
       where x.servicio_id = v_servicio and x.serie_id = s.id order by x.numero desc limit 1;
      return jsonb_build_object('serie_id', s.id, 'pendiente_id', v.pendiente_id, 'repetida', true);
    end if;
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  if p_tipo is null or not (p_tipo = any (app.tipos_que_se_repiten())) then
    raise exception 'Ese pendiente no se puede repetir' using errcode = '22023';
  end if;
  if p_tipo in ('otro', 'lab_especial') and v_desc is null then
    raise exception 'Escribe el pendiente' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_datos, '{}'::jsonb)) <> 'object' then
    raise exception 'Datos del pendiente inválidos' using errcode = '22023';
  end if;
  if p_frecuencia is null then
    raise exception 'Elige cada cuánto se repite' using errcode = '22023';
  end if;
  if coalesce(p_hasta, 'alta') not in ('alta', 'veces', 'fecha') then
    raise exception 'Hasta cuándo: hasta el alta, unas veces o una fecha' using errcode = '22023';
  end if;
  v_hoy := app.dia_de_guardia_de(v_servicio, now());
  if p_hasta = 'veces' and (p_veces is null or p_veces not between 1 and 60) then
    raise exception 'Cuántas veces: de 1 a 60' using errcode = '22023';
  end if;
  if p_hasta = 'fecha' and (p_hasta_fecha is null or p_hasta_fecha < v_hoy or p_hasta_fecha > v_hoy + 180) then
    raise exception 'La fecha fin va de hoy a 6 meses' using errcode = '22023';
  end if;
  if coalesce(p_exige_foto, false) and not (p_tipo = any (app.tipos_con_foto_de_vuelta())) then
    raise exception 'Solo la curación, la transfusión y el pendiente simple piden foto en cada vuelta'
      using errcode = '22023';
  end if;
  if p_para is not null then
    if not (v_jefe or v_yo.tipo = 'medico_base') then
      raise exception 'Solo el jefe o un médico de base asigna pendientes' using errcode = '42501';
    end if;
    if (app.residente_activo(v_servicio, p_para)).id is null then
      raise exception 'Elige un residente activo del servicio' using errcode = '22023';
    end if;
  end if;
  if coalesce(p_prioritario, false) and not v_jefe then
    raise exception 'Solo el jefe marca prioritarios' using errcode = '42501';
  end if;
  -- Lo que llega del cliente no trae la marca de serie ni la leyenda: la pone la base.
  v_datos := app.pendiente_datos_de_la_pantalla(coalesce(p_datos, '{}'::jsonb) - 'serie' - 'solicitado_por');
  if not v_jefe and v_yo.tipo = 'medico_base' then
    v_datos := v_datos || jsonb_build_object('solicitado_por',
                                             jsonb_build_object('id', v_yo.id, 'nombre', v_yo.nombre_completo));
  end if;
  begin
    insert into public.pendiente_series
      (unidad_id, servicio_id, estancia_id, tipo, descripcion, datos, frecuencia, ancla, exige_foto, hasta, veces,
       hasta_fecha, asignada_a, del_jefe, creada_por, clave_idempotencia)
    values (e.unidad_id, v_servicio, e.id, p_tipo, v_desc, v_datos, p_frecuencia, v_hoy, coalesce(p_exige_foto, false),
            coalesce(p_hasta, 'alta'), case when p_hasta = 'veces' then p_veces end,
            case when p_hasta = 'fecha' then p_hasta_fecha end, p_para, v_jefe, v_yo.id, p_clave)
    returning * into s;
  exception when unique_violation then
    raise exception 'Ya se repite «%» para este paciente: cámbiale la frecuencia o termínala',
      app.serie_nombre(p_tipo, v_desc)
      using errcode = '23505', hint = 'serie_repetida';
  end;
  insert into public.pendiente_serie_cambios
    (unidad_id, servicio_id, estancia_id, serie_id, accion, despues, por, clave_idempotencia)
  values (s.unidad_id, v_servicio, s.estancia_id, s.id, 'crear',
          jsonb_build_object('frecuencia', s.frecuencia, 'hasta', s.hasta, 'veces', s.veces, 'hasta_fecha', s.hasta_fecha,
                             'exige_foto', s.exige_foto, 'asignada_a', s.asignada_a),
          v_yo.id, p_clave);
  perform app.serie_poner_al_dia(s.id, v_servicio, now());
  select * into v from public.pendiente_serie_vueltas x
   where x.servicio_id = v_servicio and x.serie_id = s.id and x.resultado is null;
  if coalesce(p_prioritario, false) and v.pendiente_id is not null then
    perform app.prioridad_marcar(v_servicio, v.pendiente_id, null, p_para, p_para is not null, null);
  end if;
  return jsonb_build_object('serie_id', s.id, 'pendiente_id', v.pendiente_id, 'repetida', false);
end $$;

-- ── Al leer ───────────────────────────────────────────────────────────────────
create or replace function app.pendiente_nacimiento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
as $$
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
      -- 1386: «Deshacer» no es pedirlo de nuevo: sigue siendo de quien lo pidió, cuando lo pidió. Quién deshizo
      -- queda en la fila nueva.
      if app.pendiente_deshecho(new) then
        new.datos := new.datos || jsonb_build_object('deshecho', jsonb_build_object('por', new.creado_por, 'en', now()));
        new.creado_por := a.creado_por;
        new.creado_en := a.creado_en;
        new.del_jefe := a.del_jefe;
        new.guardia_dia := a.guardia_dia;
        new.guardia_id := a.guardia_id;
        -- Lo que alguien quitó a mano («no lo detenía») no vuelve.
        if exists (select from public.programar_detenciones d
                    where d.servicio_id = new.servicio_id and d.id = app.uuid_o_nulo(new.datos ->> 'detencion_id')
                      and d.terminada_nota = 'Se deshizo') then
          new.datos := new.datos - 'detencion_id';
        end if;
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
end $$;

create or replace function app.detencion_al_cerrar_pendiente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  d public.programar_detenciones;
  s public.pendiente_solicitudes;
  v_sigue uuid;
  v_creado boolean;
begin
  if new.estado <> 'abierto' then
    select * into d from public.programar_detenciones x
     where x.id = app.uuid_o_nulo(new.datos ->> 'detencion_id') and x.servicio_id = new.servicio_id
       and x.pendiente_id = new.id and x.terminada_en is null
       for update;
    if d.motivo = 'material' and not new.datos ? 'confirma_llegada' and app.material_se_eligio(new) then
      -- Ya se eligió, pero no ha llegado: la misma detención espera ahora a que se confirme.
      select * into s from public.pendiente_solicitudes x
       where x.pendiente_id = new.id and x.servicio_id = new.servicio_id and x.deshecha_en is null
       order by x.creado_en desc, x.id limit 1;
      v_sigue := app.material_nace_llegada(s, d.id);
      v_creado := v_sigue is not null;
      if not v_creado then
        -- Hay otro «Elegir» abierto, que se cierra en la misma vuelta: la detención lo sigue.
        update public.pendientes set datos = datos || jsonb_build_object('detencion_id', d.id)
         where estancia_id = new.estancia_id and servicio_id = new.servicio_id and tipo = new.tipo
           and estado = 'abierto' and not (datos ? 'escrito')
        returning id into v_sigue;
      end if;
      update public.programar_detenciones set pendiente_id = v_sigue, pendiente_creado = v_creado where id = d.id;
    elsif d.id is not null then
      update public.programar_detenciones
         set terminada_en = now(), terminada_por = app.personal_actual(),
             terminada_nota = case new.estado when 'resuelto' then 'Se resolvió su pendiente'
                                              else 'Se cerró su pendiente' end
       where id = d.id;
    end if;
  end if;
  -- Al egreso se cierran todos juntos (0670): «Programar» no debe renacer mientras el paciente sale.
  if current_setting('argus.cierre_al_egreso', true) is distinct from new.estancia_id::text || '@' || statement_timestamp()::text then
    perform app.sincronizar_programar(new.estancia_id);
  end if;
  return null;
end $$;

create or replace function app.detencion_material_reabierta() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  d public.programar_detenciones;
  v_id uuid := gen_random_uuid();
begin
  select * into d from public.programar_detenciones x
   where x.id = app.uuid_o_nulo(new.datos ->> 'detencion_id') and x.servicio_id = new.servicio_id
     and x.pendiente_id = new.anterior_id and x.motivo = 'material' and x.terminada_en is not null;
  if d.id is null
     or not exists (select from public.pendientes p
                     where p.estancia_id = new.estancia_id and p.servicio_id = new.servicio_id
                       and p.tipo = 'programar_cirugia' and p.estado = 'abierto' and coalesce(p.nacio_de, p.id) = d.programar_id)
     or exists (select from public.programar_detenciones x
                 where x.programar_id = d.programar_id and x.motivo = 'material' and x.terminada_en is null) then
    return null;
  end if;
  insert into public.programar_detenciones (id, unidad_id, servicio_id, estancia_id, programar_id, motivo, texto,
                                            pendiente_id, pendiente_creado, creado_en, creado_por)
  values (v_id, d.unidad_id, d.servicio_id, d.estancia_id, d.programar_id, d.motivo, d.texto, new.id, d.pendiente_creado,
          d.creado_en, d.creado_por);
  update public.pendientes set datos = datos || jsonb_build_object('detencion_id', v_id) where id = new.id;
  return null;
end $$;

create or replace function app.rechazar_si_cambio(p public.pendientes) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_yo uuid := app.personal_actual();
  n public.pendientes := app.pendiente_siguiente(p);
  x public.pendientes;
  d public.programar_detenciones;
  o public.programar_detenciones;
  k public.valoracion_decisiones;
  v public.pendiente_serie_vueltas;
  v_quien uuid;
begin
  if n.estado = 'abierto' then
    perform app.rechazar_por_cambio(app.persona_breve(coalesce(app.uuid_o_nulo(n.datos #>> '{deshecho,por}'), n.creado_por), p.servicio_id),
                                    'ya lo volvió a abrir: está pendiente');
  elsif n.id is not null then
    perform app.rechazar_ya_hecho(
      case when n.cierre_decision = 'anulado' then 'anulado' when n.estado = 'cancelado' then 'no_aplica' else 'cerrado' end,
      n.cerrado_por, n.cerrado_en, p.servicio_id);
  end if;
  perform app.rechazar_si_otra_persona_anoto(p);

  -- Otro igual ya abierto: la base solo admite uno (0605; lo escrito a mano sí se repite).
  if not p.datos ? 'escrito' then
    select * into x from public.pendientes y
     where y.servicio_id = p.servicio_id and y.estancia_id = p.estancia_id and y.tipo = p.tipo and y.estado = 'abierto'
       and not (y.datos ? 'escrito')
       and (not (p.tipo = any (app.tipos_por_texto()))
            or coalesce(lower(trim(y.descripcion)), '') = coalesce(lower(trim(p.descripcion)), ''))
     limit 1;
    v_quien := coalesce(app.uuid_o_nulo(x.datos #>> '{deshecho,por}'), x.creado_por);
    if v_quien is not null then
      perform app.rechazar_por_cambio(app.persona_breve(v_quien, p.servicio_id),
                                      'ya agregó otro igual, que sigue abierto: este se queda como está');
    elsif x.id is not null then
      raise exception 'Ya hay otro igual abierto: este se queda como está' using errcode = 'P0001';
    end if;
  end if;

  -- Lo que detenía al paciente para programar, y este cierre terminó.
  for d in select * from public.programar_detenciones y
            where y.servicio_id = p.servicio_id and y.pendiente_id = p.id and y.terminada_en = p.cerrado_en
              and y.terminada_nota in ('Se resolvió su pendiente', 'Se cerró su pendiente') loop
    select * into o from public.programar_detenciones y
     where y.servicio_id = p.servicio_id and y.programar_id = d.programar_id and y.motivo = d.motivo and y.terminada_en is null
       and (d.motivo <> 'otro' or lower(trim(y.texto)) = lower(trim(d.texto)))
     limit 1;
    if o.id is not null then
      perform app.rechazar_por_cambio(app.persona_breve(o.creado_por, p.servicio_id),
                                      'ya lo detuvo otra vez por lo mismo: este se queda como está');
    end if;
    select * into x from public.pendientes y
     where y.servicio_id = p.servicio_id and y.estancia_id = p.estancia_id and y.tipo = 'programar_cirugia'
       and coalesce(y.nacio_de, y.id) = d.programar_id
     order by (y.estado = 'abierto') desc, y.cerrado_en desc limit 1;
    if x.estado <> 'abierto' and x.cerrado_en > p.cerrado_en and x.cerrado_por is distinct from v_yo then
      perform app.rechazar_por_cambio(app.persona_breve(x.cerrado_por, p.servicio_id),
                                      'ya siguió con la cirugía: este se queda como está');
    end if;
  end loop;

  -- Jefatura ya decidió qué sigue porque esto no se pudo.
  select * into k from public.valoracion_decisiones y
   where y.servicio_id = p.servicio_id and y.hijo_id = p.id and y.sobre = 'no_se_pudo' and y.anulada_en is null
     and (y.decision is not null or y.a_jefatura and y.a_jefatura_por is distinct from v_yo) limit 1;
  if k.id is not null then
    perform app.rechazar_por_cambio(app.persona_breve(coalesce(k.decidida_por, k.a_jefatura_por), p.servicio_id),
      case when k.decision is null then 'ya mandó a Jefatura' else 'ya decidió' end || ' qué sigue sin esto: se queda como está');
  end if;

  -- La vuelta de una serie solo vuelve si su periodo sigue corriendo y nadie cambió la serie (app.serie_vuelta_al_reabrir).
  if p.datos ? 'serie' then
    select * into v from public.pendiente_serie_vueltas y
     where y.servicio_id = p.servicio_id and y.pendiente_id = p.id and y.resultado in ('hecha', 'cancelada');
    if v.id is not null and (v.periodo_hasta <= now()
         or not exists (select from public.pendiente_series s
                         where s.id = v.serie_id and s.servicio_id = p.servicio_id and s.estado = 'activa')
         or exists (select from public.pendiente_serie_vueltas w
                     where w.servicio_id = p.servicio_id and w.serie_id = v.serie_id
                       and (w.periodo_desde > v.periodo_desde or w.resultado is null))) then
      select c.por into v_quien from public.pendiente_serie_cambios c
       where c.servicio_id = p.servicio_id and c.serie_id = v.serie_id and c.en > p.cerrado_en order by c.en desc limit 1;
      if v_quien is not null then
        perform app.rechazar_por_cambio(app.persona_breve(v_quien, p.servicio_id),
                                        'ya cambió cómo se repite: esta vuelta se queda como está');
      end if;
      raise exception 'Ya empezó la vuelta siguiente: esta se queda como está' using errcode = 'P0001';
    end if;
  end if;
end $$;

create or replace function app.pendiente_historial_json(p public.pendientes) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', p.id, 'tipo', p.tipo, 'descripcion', p.descripcion, 'estado', p.estado, 'origen', p.origen,
    'cierre_decision', p.cierre_decision, 'cierre_nota', app.nota_vigente(p.estancia_id, p.tipo::text, p.cierre_decision::text, p.cierre_nota),
    'creado_en', p.creado_en, 'cerrado_en', p.cerrado_en,
    'nacio_en', p.nacio_en, 'nacio_de', p.nacio_de, 'proceso_desde', p.proceso_desde,
    'creado_por', case when p.creado_por is not null then jsonb_build_object(
      'id', p.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.creado_por and m.servicio_id = p.servicio_id)) end,
    'cerrado_por', case when p.cerrado_por is not null then jsonb_build_object(
      'id', p.cerrado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.cerrado_por and m.servicio_id = p.servicio_id)) end,
    'resultado', app.resultado_de_pendiente(p),
    'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en desc, j.id), '[]'::jsonb)
                from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
               where j.servicio_id = p.servicio_id and j.pendiente_id = any (case when p.tipo in ('rx_lesion', 'rx_control')
                                                then app.cadena_de_estudio(p) else app.pendiente_con_lo_deshecho(p) end)
                 and a.subido_en is not null))
    || case when p.tipo in ('rx_lesion', 'rx_control')
            then jsonb_build_object('momento', app.momento_de_estudio(p)) else '{}'::jsonb end
    -- 1386: la última vez que se deshizo, quién y cuándo.
    || case when p.anterior_id is not null and pg_input_is_valid(p.datos #>> '{deshecho,en}', 'timestamptz')
            then jsonb_build_object('deshecho', jsonb_build_object(
              'por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo) from public.personal m
                       where m.id = app.uuid_o_nulo(p.datos #>> '{deshecho,por}') and m.servicio_id = p.servicio_id),
              'en', p.datos #> '{deshecho,en}')) else '{}'::jsonb end
    || case when app.pendiente_de_solicitud(p.tipo) then jsonb_strip_nulls(jsonb_build_object('regresadas', (
         select jsonb_agg(jsonb_build_object('folio', s.folio, 'en', s.deshecha_en,
                  'por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo) from public.personal m
                           where m.id = s.deshecha_por and m.servicio_id = p.servicio_id)) order by s.deshecha_en, s.id)
           from public.pendiente_solicitudes s
          where s.servicio_id = p.servicio_id and s.pendiente_id = any (app.pendiente_con_lo_deshecho(p))
            and s.modo = 'impresa' and s.deshecha_en is not null))) else '{}'::jsonb end
$$;

create or replace function app.fn_deshacer_con_fotos(p_pendiente uuid, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  p public.pendientes;
  r jsonb;
  c jsonb;
  f record;
  v_quitar uuid[] := '{}';
  v_se_queda boolean;
begin
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(p.estancia_id);
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio for update;
  r := app.guardado_repetido(p_clave, 'deshacer_con_fotos', jsonb_build_object('pendiente', p.id));
  if r is not null then
    return r;
  end if;

  if p.cerrado_por = app.personal_actual() and (case when pg_input_is_valid(p.datos #>> '{fotos_del_cierre,en}', 'timestamptz')
      then (p.datos #>> '{fotos_del_cierre,en}')::timestamptz = p.cerrado_en end) then
    for f in
      select a.id, a.anulado_en, a.anulado_motivo, j.id as adjunto, j.version, k.value::int as version_al_cerrar
        from jsonb_each_text(p.datos #> '{fotos_del_cierre,fotos}') k
        join public.archivos a on a.id = k.key::uuid and a.servicio_id = v_servicio
        join public.adjuntos j on j.archivo_id = a.id and j.servicio_id = v_servicio
       order by a.id for update of a, j
    loop
      if f.anulado_en is not null then
        c := app.quien_lo_anulo('archivos', f.id);
        if not coalesce((c ->> 'tu')::boolean, false) then
          perform app.rechazar_por_cambio(c, 'ya anuló esa foto: el pendiente se queda como está');
        end if;
        continue;
      end if;
      if f.version <> f.version_al_cerrar then
        c := app.guardado_ultimo_cambio('public.adjuntos', f.adjunto, array['modalidad', 'descripcion', 'titulo', 'fecha']);
        if (c ->> 'en')::timestamptz >= p.cerrado_en and not coalesce((c #>> '{por,tu}')::boolean, false) then
          perform app.rechazar_por_cambio(c -> 'por', 'ya cambió los datos de esa foto: todo se queda como está');
        end if;
      end if;
      v_quitar := v_quitar || f.id;
    end loop;
  end if;

  perform app.fn_deshacer_hecho(p.id, null);
  -- Las de ese toque, en los 10 minutos de siempre, contados desde el cierre.
  if p.cerrado_en >= now() - interval '10 minutes' then
    update public.archivos set anulado_en = now(), anulado_motivo = 'Se deshizo al guardarla'
     where id = any (v_quitar) and servicio_id = v_servicio;
  else
    v_quitar := '{}';
  end if;
  -- Sin la anotación no se adivina: si tiene foto, se queda y se dice.
  v_se_queda := v_quitar = '{}' and not p.datos ? 'fotos_del_cierre' and exists (
    select from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = v_servicio
     where j.servicio_id = v_servicio and j.pendiente_id = p.id and a.subido_en <= p.cerrado_en and a.anulado_en is null);
  return app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', p.id, 'fotos', cardinality(v_quitar), 'se_queda', v_se_queda));
end $$;

create or replace function app.adjunto_json(j public.adjuntos, a public.archivos) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', j.id, 'archivo_id', a.id, 'estancia_id', j.estancia_id, 'tipo', j.tipo, 'modalidad', j.modalidad,
    'descripcion', j.descripcion, 'titulo', j.titulo, 'fecha', j.fecha, 'paginas', j.paginas,
    'mime', a.mime, 'bytes', a.bytes, 'subido_en', a.subido_en, 'creado_en', j.creado_en, 'version', j.version,
    'creado_por', case when j.creado_por is not null then jsonb_build_object(
      'id', j.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = j.creado_por)) end,
    'pendiente_id', j.pendiente_id,
    'pendiente_tipo', x.tipo,
    'bateria_id', j.bateria_id,
    'anulado_en', a.anulado_en, 'anulado_motivo', a.anulado_motivo,
    -- 1129: la vista y de qué momento es la foto del estudio de imagen.
    'vista', j.vista,
    'cirugia_id', coalesce(j.cirugia_id,
                           case when j.tipo = 'estudio' and x.tipo = 'rx_control'
                                then app.uuid_o_nulo(x.datos ->> 'cirugia_id') end),
    'momento', case when j.tipo = 'estudio' then app.momento_de_estudio(x) end)
    from (select 1) uno
    left join public.pendientes x on x.id = j.pendiente_id
$$;

create or replace function app.fn_reservar_adjunto(
  p_estancia uuid, p_tipo public.tipo_archivo, p_mime text, p_bytes bigint,
  p_modalidad public.modalidad_estudio default null, p_descripcion text default null,
  p_titulo text default null, p_fecha date default null, p_paginas integer default null,
  p_pendiente uuid default null, p_vista text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  cfg jsonb := app.config_censo(e.servicio_id);
  v_max_archivos integer := greatest(1, (cfg ->> 'adjuntos_max_por_estancia')::integer);
  v_max_bytes bigint := greatest(1, (cfg ->> 'adjuntos_mb_por_estancia')::numeric) * 1048576;
  v_desc text := left(app.texto_corto(p_descripcion), 80);
  v_titulo text := left(app.texto_corto(p_titulo), 80);
  v_hoy date := app.hoy_de_la_unidad(e.unidad_id);
  v_fecha date := coalesce(p_fecha, v_hoy);
  v_usados record;
  v_p public.pendientes;
  v_cirugia uuid;
  a public.archivos;
  j public.adjuntos;
begin
  if p_tipo is null or p_tipo not in ('estudio', 'documento') then
    raise exception 'Un adjunto es un estudio o un documento' using errcode = '22023';
  end if;
  if p_tipo = 'estudio' and p_modalidad is null then
    raise exception 'Indica el tipo de estudio (Rx, TAC, RM u otro)' using errcode = '22023';
  end if;
  if p_tipo = 'documento' and v_titulo is null then
    raise exception 'El documento necesita un título corto' using errcode = '22023';
  end if;
  if v_fecha > v_hoy then
    raise exception 'La fecha no puede ser futura' using errcode = '22023';
  end if;
  if p_paginas is not null and (p_tipo <> 'documento' or p_paginas not between 1 and 50) then
    raise exception 'Páginas: de 1 a 50, solo en documentos' using errcode = '22023';
  end if;
  if p_pendiente is not null and not exists (
       select from public.pendientes x
        where x.id = p_pendiente and x.estancia_id = e.id
          and (x.tipo = any (app.pendientes_con_foto(p_tipo))
               or exists (select from public.pendiente_serie_vueltas v
                           where v.servicio_id = e.servicio_id and v.pendiente_id = x.id))) then
    raise exception 'La foto solo se liga a la VPO, VPA, electrocardiograma (documento) o radiografía (estudio) de este paciente'
      using errcode = '22023';
  end if;
  if p_pendiente is not null and p_tipo = 'estudio' then
    select * into v_p from public.pendientes x where x.id = p_pendiente and x.estancia_id = e.id;
  end if;
  -- 1129: la vista, solo en la radiografía de la lesión o en el estudio de imagen de control.
  if p_vista is not null then
    if p_vista not in ('ap', 'lateral', 'corte') then
      raise exception 'La vista es AP, lateral o corte' using errcode = '22023';
    end if;
    if p_tipo <> 'estudio' or v_p.id is null or v_p.tipo not in ('rx_lesion', 'rx_control') then
      raise exception 'La vista solo va en la foto del estudio de la lesión o del resultado' using errcode = '22023';
    end if;
    if (p_vista = 'corte') <> (p_modalidad in ('tac', 'rm')) or (p_vista <> 'corte' and p_modalidad <> 'rx') then
      raise exception 'AP y lateral son de radiografía; el corte, de TAC o resonancia' using errcode = '22023';
    end if;
  end if;
  -- El resultado de una cirugía: la del pendiente que nació al operar (0139), del mismo servicio.
  if v_p.tipo = 'rx_control' and v_p.datos ? 'cirugia_id' then
    select c.id into v_cirugia from public.cirugias c
     where c.id = app.uuid_o_nulo(v_p.datos ->> 'cirugia_id') and c.servicio_id = e.servicio_id;
  end if;

  select * into v_usados from app.adjuntos_ocupacion(e.id);
  if v_usados.archivos + 1 > v_max_archivos
     or v_usados.bytes + coalesce(p_bytes, 0) > v_max_bytes then
    raise exception 'Este internamiento llegó al límite de adjuntos (% archivos, % MB)',
      v_max_archivos, v_max_bytes / 1048576 using errcode = '22023', hint = 'cuota_adjuntos';
  end if;

  a := app.insertar_archivo(e.servicio_id, p_tipo, p_mime, p_bytes, 'estancia', e.id, app.personal_actual());
  insert into public.adjuntos
    (unidad_id, servicio_id, estancia_id, paciente_id, archivo_id, tipo, modalidad, descripcion, titulo, fecha,
     paginas, creado_por, pendiente_id, vista, cirugia_id)
  values (e.unidad_id, e.servicio_id, e.id, e.paciente_id, a.id, p_tipo,
          case when p_tipo = 'estudio' then p_modalidad end, v_desc,
          case when p_tipo = 'documento' then v_titulo end, v_fecha, p_paginas, app.personal_actual(), p_pendiente,
          p_vista, v_cirugia)
  returning * into j;

  return jsonb_build_object(
    'adjunto_id', j.id, 'archivo_id', a.id, 'bucket', a.bucket, 'ruta', a.ruta, 'mime', a.mime, 'bytes', a.bytes,
    'pendiente_id', j.pendiente_id, 'vista', j.vista, 'cirugia_id', j.cirugia_id,
    'cuota', jsonb_build_object('archivos', v_usados.archivos + 1, 'bytes', v_usados.bytes + a.bytes,
                                'max_archivos', v_max_archivos, 'max_bytes', v_max_bytes));
end $$;

create or replace function app.hilos_nodos(p_estancias uuid[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp
set jit = off as $$
declare v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return coalesce((
      with madres as (
        select m.* from public.pendientes m
          join public.estancias e on e.id = m.estancia_id and e.servicio_id = v_servicio and e.egreso_en is null
         where m.servicio_id = v_servicio and m.estado = 'abierto' and m.tipo in ('vpo', 'vpa')
           and (p_estancias is null or m.estancia_id = any (p_estancias))
      ),
      colgados as (
        select m.id as madre_id, m.tipo as madre_tipo, d.*
          from madres m cross join lateral app.hilo_descendientes(m.id) d
      )
      -- Lo que pidieron las dos valoraciones sale dos veces con el mismo id: la madre desempata.
      select jsonb_agg(n order by n ->> 'nacio_en', n ->> 'pendiente_id', n ->> 'madre_tipo', n ->> 'madre_id')
        from (
          select jsonb_build_object(
                   'pendiente_id', m.id, 'estancia_id', m.estancia_id, 'tipo', m.tipo, 'madre', true,
                   'madre_id', m.id, 'madre_tipo', m.tipo, 'nivel', 0, 'padre_id', null,
                   'fase', app.hilo_fase(m), 'quien', app.hilo_quien(m),
                   'dueno', app.hilo_dueno(m.estancia_id, m.tipo::text::public.tipo_valoracion),
                   'pelota', app.hilo_pelota(m), 'ultima', app.hilo_ultima(m.id), 'nacio_en', m.nacio_en,
                   'decision', app.hilo_decision_json(m),
                   'resultados', coalesce((
                     select jsonb_agg(z.t order by z.en, z.id)
                       from (select distinct x.id, x.cerrado_en as en, app.lab_especial_resumen(x.datos) as t
                               from app.hilo_descendientes(m.id) d
                               join public.pendientes x on x.id = d.hijo_id and x.servicio_id = v_servicio
                              where x.tipo = 'lab_especial' and x.estado = 'resuelto') z
                      where z.t is not null), '[]'::jsonb),
                   'revaloracion', case when jsonb_typeof(m.datos -> 'revaloracion') = 'object'
                                        then (m.datos -> 'revaloracion') - 'clave'
                                             || jsonb_build_object('en', m.creado_en, 'por_id', m.creado_por) end,
                   'compartibles', coalesce((
                     select jsonb_agg(distinct jsonb_build_object('pendiente_id', x.id, 'tipo', x.tipo,
                                                                  'descripcion', x.descripcion, 'de', o.tipo))
                       from public.pendientes o
                       cross join lateral app.hilo_descendientes(o.id) d
                       join public.pendientes x on x.id = d.hijo_id
                      where o.estancia_id = m.estancia_id and o.servicio_id = v_servicio and o.estado = 'abierto'
                        and o.tipo in ('vpo', 'vpa') and o.id <> m.id and x.estado = 'abierto'
                        and x.tipo <> 'interconsulta'
                        and not exists (select from public.valoracion_pedidos y
                                         where y.hijo_id = x.id and y.madre_id = m.id and y.retirado_en is null)),
                     '[]'::jsonb),
                   'espera', coalesce((
                     select jsonb_agg(jsonb_build_object('pendiente_id', x.id, 'tipo', x.tipo,
                                                         'descripcion', x.descripcion, 'nivel', d.nivel)
                                      order by d.nivel, x.nacio_en, x.id)
                       from app.hilo_descendientes(m.id) d join public.pendientes x on x.id = d.hijo_id
                      where x.estado = 'abierto'), '[]'::jsonb),
                   'vueltas', coalesce((
                     select jsonb_agg(jsonb_build_object('quien', u.quien, 'respuesta', u.respuesta,
                                                         'motivo', u.motivo, 'siguiente', u.siguiente,
                                                         'pasa_a', u.pasa_a, 'en', u.creado_en,
                                                         'interconsulta', u.nodo_id <> u.madre_id)
                                      order by u.orden)
                       from public.valoracion_vueltas u
                      where u.servicio_id = v_servicio and u.estancia_id = m.estancia_id and u.tipo::text = m.tipo::text
                        and u.anulada_en is null), '[]'::jsonb)) as n
            from madres m
          union all
          select jsonb_build_object(
                   'pendiente_id', x.id, 'estancia_id', x.estancia_id, 'tipo', x.tipo, 'madre', false,
                   'madre_id', c.madre_id, 'madre_tipo', c.madre_tipo, 'nivel', c.nivel, 'padre_id', c.padre_id,
                   'fase', case when x.tipo = 'interconsulta' then app.hilo_fase(x) end,
                   'quien', app.hilo_quien(x), 'pedido_por', c.pedido_por, 'pedido_en', c.pedido_en,
                   'valora', coalesce(x.datos -> 'valora' = 'true', false),
                   'ultima', app.hilo_ultima(x.id), 'nacio_en', x.nacio_en,
                   'espera', case when x.tipo = 'interconsulta' then coalesce((
                     select jsonb_agg(jsonb_build_object('pendiente_id', y.id, 'tipo', y.tipo,
                                                         'descripcion', y.descripcion, 'nivel', d.nivel)
                                      order by d.nivel, y.nacio_en, y.id)
                       from app.hilo_descendientes(x.id) d join public.pendientes y on y.id = d.hijo_id
                      where y.estado = 'abierto'), '[]'::jsonb) end)
            from colgados c join public.pendientes x on x.id = c.hijo_id and x.servicio_id = v_servicio
           where x.estado = 'abierto'
        ) t(n)), '[]'::jsonb);
end $$;
