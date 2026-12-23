-- 0861 · Quirófano, etapa 1: configurar el hospital por funciones (plan técnico §2.3, §7.2).
--
-- Quién: SOLO el jefe y su suplente del servicio anfitrión (app.puede_configurar_quirofano(), 0850;
-- decisiones del 11-dic). El estreno (unidad sin anfitrión) lo hace el jefe titular:
-- app.fn_estrenar_quirofano() llama a la lógica de app.fn_estrenar_colegiada (0810) y siembra lo de
-- fábrica. Cada función toma la unidad de la sesión en su primera línea; ningún parámetro trae
-- unidad ni servicio; los identificadores que recibe (sala, servicio del hospital, excepción) se
-- buscan DENTRO de esa unidad (uno de la vecina es «no existe»).
--
-- Errores: 42501 quien no configura; P0002 no existe (o es de otra unidad); 22023 dato no válido;
-- 23505 nombre o abreviatura repetidos; 40001 versión vieja (hint 'conflicto_version'); P0001 regla
-- del hospital (con el mensaje en llano para la pantalla).
--
--   app.fn_estrenar_quirofano() → uuid
--   app.fn_guardar_turnos(p_turnos jsonb, p_preparacion integer, p_version integer) → integer
--   app.fn_guardar_servicio_hospital(p_servicio uuid, p_datos jsonb, p_version integer) → uuid
--   app.fn_quitar_servicio_hospital(p_servicio uuid) → void
--   app.fn_elegir_servicios_hospital(p_marcados uuid[]) → void
--   app.fn_guardar_sala(p_sala uuid, p_datos jsonb, p_version integer) → uuid
--   app.fn_quitar_sala(p_sala uuid) → void
--   app.fn_guardar_semana_tipo(p_sala uuid, p_casillas jsonb, p_version integer) → integer
--   app.fn_guardar_excepcion(p_sala uuid, p_fecha date, p_turno turno_quirurgico,
--                            p_asignacion asignacion_tramo, p_servicio_hospital uuid, p_motivo text) → jsonb
--   app.fn_anular_excepcion(p_excepcion uuid) → void
--
-- Programaciones y personas de la colegiada aún no existen (Q2A, Q4C): las cuentas que las miran
-- (app.programaciones_vivas, app.personas_de_servicio_hospital) las leen si la tabla ya está, con
-- las columnas del plan (§1.4 y §1.6); hasta entonces dan 0.

-- ── 1. Piezas internas ─────────────────────────────────────────────────────────
-- Quien configura: devuelve el anfitrión y deja sembrado lo de fábrica. Recibe la unidad que la
-- función llamadora ya tomó de la sesión y la vuelve a comparar con la sesión.
create or replace function app.quirofano_exigir_configurar(p_unidad uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_anfitrion uuid;
begin
  if p_unidad is null or p_unidad is distinct from app.unidad_quirofano()
     or not coalesce(app.puede_configurar_quirofano(), false) then
    raise exception 'Solo el jefe del servicio y su suplente configuran el quirófano' using errcode = '42501';
  end if;
  v_anfitrion := app.anfitrion_de(p_unidad);
  perform app.quirofano_sembrar(p_unidad, v_anfitrion);
  return v_anfitrion;
end $$;
revoke all on function app.quirofano_exigir_configurar(uuid) from public, anon, authenticated, service_role;

-- Programaciones vivas (no liberadas) de la unidad que cumplen los filtros dados (nulo = sin
-- filtro); con p_futuras, solo las que aún no terminan. 0 mientras Q2A no cree la tabla.
create or replace function app.programaciones_vivas(p_unidad uuid, p_sala uuid, p_servicio_hospital uuid,
                                                    p_fecha date, p_turno public.turno_quirurgico,
                                                    p_futuras boolean) returns integer
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n integer;
begin
  if p_unidad is null or to_regclass('public.programaciones_quirofano') is null then
    return 0;
  end if;
  execute 'select count(*)::integer from public.programaciones_quirofano p
            where p.unidad_id = $1 and p.liberada_en is null
              and ($2 is null or p.sala_id = $2)
              and ($3 is null or p.servicio_hospital_id = $3)
              and ($4 is null or p.fecha = $4)
              and ($5 is null or p.turno = $5)
              and (not $6 or p.fin > now())'
    into n using p_unidad, p_sala, p_servicio_hospital, p_fecha, p_turno, coalesce(p_futuras, false);
  return n;
end $$;
revoke all on function app.programaciones_vivas(uuid, uuid, uuid, date, public.turno_quirurgico, boolean)
  from public, anon, authenticated, service_role;

-- Personas vigentes de la colegiada de ese servicio del hospital. 0 mientras Q4C no cree la tabla.
create or replace function app.personas_de_servicio_hospital(p_unidad uuid, p_servicio_hospital uuid)
returns integer
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n integer;
begin
  if p_unidad is null or to_regclass('public.colegiada_personas') is null then
    return 0;
  end if;
  execute 'select count(*)::integer from public.colegiada_personas p
            where p.unidad_id = $1 and p.servicio_hospital_id = $2 and p.baja_en is null'
    into n using p_unidad, p_servicio_hospital;
  return n;
end $$;
revoke all on function app.personas_de_servicio_hospital(uuid, uuid) from public, anon, authenticated, service_role;

-- Lo que ata a un servicio del hospital (para no quitarlo ni volverlo «solo asiste»): salas vivas
-- donde es fijo, tiene casillas, está en la lista o tiene excepciones de hoy en adelante;
-- cirugías programadas a futuro; personas de la colegiada. Interna.
create or replace function app.uso_de_servicio_hospital(p_unidad uuid, p_servicio uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with salas_suyas as (
    select s.id, s.nombre, s.orden
      from public.salas s
     where s.unidad_id = p_unidad and s.quitada_en is null
       and (s.fija_servicio_hospital_id = p_servicio
            or exists (select from public.sala_semana_tipo t
                        where t.unidad_id = p_unidad and t.sala_id = s.id and t.servicio_hospital_id = p_servicio)
            or exists (select from public.sala_servicios_permitidos x
                        where x.unidad_id = p_unidad and x.sala_id = s.id and x.servicio_hospital_id = p_servicio
                          and x.anulado_en is null)
            or exists (select from public.sala_excepciones e
                        where e.unidad_id = p_unidad and e.sala_id = s.id and e.servicio_hospital_id = p_servicio
                          and e.anulada_en is null and e.fecha >= app.hoy_de_la_unidad(p_unidad)))
  )
  select jsonb_build_object(
    'salas', coalesce((select jsonb_agg(x.nombre order by x.orden, x.nombre) from salas_suyas x), '[]'::jsonb),
    'cirugias', app.programaciones_vivas(p_unidad, null, p_servicio, null, null, true),
    'personas', app.personas_de_servicio_hospital(p_unidad, p_servicio))
$$;
revoke all on function app.uso_de_servicio_hospital(uuid, uuid) from public, anon, authenticated, service_role;

-- «la Sala 1», «la Sala 1 y la Sala 3», «la Sala 1, la Sala 2 y la Sala 3».
create or replace function app.lista_en_llano(p_partes text[]) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case
    when coalesce(cardinality(p_partes), 0) = 0 then ''
    when cardinality(p_partes) = 1 then p_partes[1]
    else array_to_string(p_partes[1:cardinality(p_partes) - 1], ', ') || ' y ' || p_partes[cardinality(p_partes)]
  end
$$;
revoke all on function app.lista_en_llano(text[]) from public, anon, authenticated, service_role;

-- El porqué en llano de un uso (vacío si no tiene nada): «está en la Sala 4, tiene 3 cirugías
-- programadas y 2 personas en la colegiada».
create or replace function app.texto_uso_servicio(p_uso jsonb) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select app.lista_en_llano(array_remove(array[
    case when jsonb_array_length(p_uso -> 'salas') > 0 then
      'está en ' || app.lista_en_llano(array(select 'la ' || s from jsonb_array_elements_text(p_uso -> 'salas') s))
    end,
    case (p_uso ->> 'cirugias')::int when 0 then null when 1 then 'tiene 1 cirugía programada'
      else 'tiene ' || (p_uso ->> 'cirugias') || ' cirugías programadas' end,
    case (p_uso ->> 'personas')::int when 0 then null when 1 then 'tiene 1 persona en la colegiada'
      else 'tiene ' || (p_uso ->> 'personas') || ' personas en la colegiada' end], null))
$$;
revoke all on function app.texto_uso_servicio(jsonb) from public, anon, authenticated, service_role;

-- Un servicio del hospital vivo y que opera, de la unidad (para asignarlo a una sala). Interna.
create or replace function app.servicio_hospital_que_opera(p_unidad uuid, p_servicio uuid)
returns public.servicios_hospital
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  h public.servicios_hospital;
begin
  select * into h from public.servicios_hospital x
   where x.id = p_servicio and x.unidad_id = p_unidad and x.quitado_en is null;
  if not found then
    raise exception 'Ese servicio no está en el hospital' using errcode = '22023';
  end if;
  if not h.opera then
    raise exception '% solo asiste: no se le asignan salas', h.nombre using errcode = '22023';
  end if;
  return h;
end $$;
revoke all on function app.servicio_hospital_que_opera(uuid, uuid) from public, anon, authenticated, service_role;

-- Toma una sala viva de la unidad para escribirla (con versión, si la da). Interna.
create or replace function app.sala_tomar(p_unidad uuid, p_sala uuid, p_version integer default null)
returns public.salas
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.salas;
begin
  select * into s from public.salas x
   where x.id = p_sala and x.unidad_id = p_unidad and x.quitada_en is null
     for update;
  if not found then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  if p_version is not null and s.version <> p_version then
    raise exception 'La sala cambió mientras la editabas; vuelve a cargar'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  return s;
end $$;
revoke all on function app.sala_tomar(uuid, uuid, integer) from public, anon, authenticated, service_role;

-- «HH:MM» → time (nulo → nulo: no cambia); 22023 si no.
create or replace function app.hora_de_texto(p text) returns time
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if p is null then
    return null;
  end if;
  if p !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'Hora no válida: %', coalesce(p, '(vacía)') using errcode = '22023';
  end if;
  return p::time;
end $$;
revoke all on function app.hora_de_texto(text) from public, anon, authenticated, service_role;

-- ── 2. Estreno ─────────────────────────────────────────────────────────────────
-- El jefe titular estrena el quirófano de su hospital: si la unidad no tiene anfitrión, su servicio
-- lo es (lógica de app.fn_estrenar_colegiada, 0810); luego se siembra lo de fábrica. Si ya estaba,
-- solo comprueba que configure (jefe o suplente del anfitrión) y siembra lo que falte.
create or replace function app.fn_estrenar_quirofano() returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
begin
  if v_unidad is null or coalesce(app.ambito(), '') <> 'jefe' then
    raise exception 'Solo el jefe del servicio y su suplente configuran el quirófano' using errcode = '42501';
  end if;
  if app.anfitrion_de(v_unidad) is null then
    -- 42501 si no es el jefe titular.
    perform app.fn_estrenar_colegiada();
  end if;
  return app.quirofano_exigir_configurar(v_unidad);
end $$;
revoke all on function app.fn_estrenar_quirofano() from public, anon, authenticated, service_role;
grant execute on function app.fn_estrenar_quirofano() to authenticated;

-- ── 3. Turnos y preparación ────────────────────────────────────────────────────
-- p_turnos: {"matutino": {"inicio": "08:00", "fin": "14:00"}, …}; los que falten no cambian.
-- p_preparacion: minutos (0–240) o nulo (no cambia). Devuelve la versión nueva del quirófano.
-- Regla: matutino, vespertino y nocturno en ese orden dentro del día y sin encimarse (el nocturno
-- puede terminar al día siguiente, antes de que empiece el matutino). Espejo: validarTurnos de
-- src/lib/dominio/quirofano/turnos.ts.
create or replace function app.fn_guardar_turnos(p_turnos jsonb, p_preparacion integer, p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  q public.quirofano_unidad;
  k text;
  v_ini int[];
  v_fin int[];
  i int;
begin
  select * into q from public.quirofano_unidad x where x.unidad_id = v_unidad for update;
  if p_version is not null and q.version <> p_version then
    raise exception 'Los turnos cambiaron mientras los editabas; vuelve a cargar'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  if p_turnos is not null and jsonb_typeof(p_turnos) <> 'object' then
    raise exception 'Turnos no válidos' using errcode = '22023';
  end if;
  if p_preparacion is not null and p_preparacion not between 0 and 240 then
    raise exception 'La preparación de sala va de 0 a 240 minutos' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(coalesce(p_turnos, '{}')) loop
    if k not in ('matutino', 'vespertino', 'nocturno') or jsonb_typeof(p_turnos -> k) <> 'object' then
      raise exception 'Turno no válido: %', k using errcode = '22023';
    end if;
    if (select coalesce(app.hora_de_texto(p_turnos -> k ->> 'inicio'), t.inicio)
               = coalesce(app.hora_de_texto(p_turnos -> k ->> 'fin'), t.fin)
          from public.quirofano_turnos t
         where t.unidad_id = v_unidad and t.turno = k::public.turno_quirurgico) then
      raise exception 'Un turno debe terminar después de empezar' using errcode = '22023';
    end if;
    update public.quirofano_turnos t
       set inicio = coalesce(app.hora_de_texto(p_turnos -> k ->> 'inicio'), t.inicio),
           fin = coalesce(app.hora_de_texto(p_turnos -> k ->> 'fin'), t.fin)
     where t.unidad_id = v_unidad and t.turno = k::public.turno_quirurgico;
  end loop;
  -- Ventanas en minutos (el fin que no pasa del inicio es del día siguiente).
  select array_agg(extract(epoch from t.inicio)::int / 60 order by t.turno),
         array_agg(extract(epoch from t.fin)::int / 60
                   + case when t.fin <= t.inicio then 1440 else 0 end order by t.turno)
    into v_ini, v_fin
    from public.quirofano_turnos t where t.unidad_id = v_unidad;
  for i in 1..3 loop
    if v_fin[i] <= v_ini[i] then
      raise exception 'Un turno debe terminar después de empezar' using errcode = '22023';
    end if;
  end loop;
  if not (v_ini[1] < v_ini[2] and v_ini[2] < v_ini[3]) or v_fin[1] > v_ini[2] or v_fin[2] > v_ini[3]
     or v_fin[3] > v_ini[1] + 1440 or v_fin[1] > 1440 or v_fin[2] > 1440 then
    raise exception 'Los turnos se enciman: matutino, vespertino y nocturno van en ese orden y sin encimarse'
      using errcode = '22023';
  end if;
  update public.quirofano_unidad x
     set preparacion_min = coalesce(p_preparacion, x.preparacion_min)
   where x.id = q.id
  returning x.version into i;
  return i;
end $$;
revoke all on function app.fn_guardar_turnos(jsonb, integer, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardar_turnos(jsonb, integer, integer) to authenticated;

-- ── 4. Servicios del hospital ──────────────────────────────────────────────────
-- p_servicio nulo: agrega. p_datos: {nombre, abreviatura, color, opera} (al agregar: nombre
-- obligatorio; sin abreviatura se propone una libre; sin color, el menos usado; sin opera, opera).
-- Al editar, lo que no venga no cambia. El servicio de Argus no se edita aquí (lo liga el estreno).
create or replace function app.fn_guardar_servicio_hospital(p_servicio uuid, p_datos jsonb, p_version integer)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  h public.servicios_hospital;
  v_nombre text;
  v_abrev text;
  v_color int;
  v_opera boolean;
  v_otro text;
  v_uso jsonb;
  k text;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_datos) loop
    if k not in ('nombre', 'abreviatura', 'color', 'opera') then
      raise exception 'Dato desconocido: %', k using errcode = '22023';
    end if;
  end loop;
  if p_servicio is not null then
    select * into h from public.servicios_hospital x
     where x.id = p_servicio and x.unidad_id = v_unidad for update;
    if not found then
      raise exception 'Servicio no encontrado' using errcode = 'P0002';
    end if;
    if h.quitado_en is not null then
      raise exception 'Ese servicio está quitado; márcalo primero' using errcode = 'P0001';
    end if;
    if p_version is not null and h.version <> p_version then
      raise exception 'El servicio cambió mientras lo editabas; vuelve a cargar'
        using errcode = '40001', hint = 'conflicto_version';
    end if;
  end if;

  v_nombre := coalesce(btrim(p_datos ->> 'nombre'), h.nombre);
  if v_nombre is null or length(v_nombre) not between 1 and 80 then
    raise exception 'Escribe el nombre del servicio (hasta 80 letras)' using errcode = '22023';
  end if;
  if p_datos ? 'abreviatura' then
    v_abrev := upper(app.sin_acentos(btrim(coalesce(p_datos ->> 'abreviatura', ''))));
    if v_abrev !~ '^[A-Z]{2,4}$' then
      raise exception 'La abreviatura lleva de 2 a 4 letras' using errcode = '22023';
    end if;
  else
    v_abrev := coalesce(h.abreviatura, app.abreviatura_libre(v_unidad, v_nombre));
  end if;
  if p_datos ? 'color' then
    if jsonb_typeof(p_datos -> 'color') <> 'number' or (p_datos ->> 'color')::numeric not in
       (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11) then
      raise exception 'Color no válido' using errcode = '22023';
    end if;
    v_color := (p_datos ->> 'color')::int;
  else
    v_color := coalesce(h.color, app.color_libre(v_unidad));
  end if;
  if p_datos ? 'opera' then
    if jsonb_typeof(p_datos -> 'opera') <> 'boolean' then
      raise exception 'Dato no válido: opera' using errcode = '22023';
    end if;
    v_opera := (p_datos ->> 'opera')::boolean;
  else
    v_opera := coalesce(h.opera, true);
  end if;

  select x.nombre into v_otro from public.servicios_hospital x
   where x.unidad_id = v_unidad and x.quitado_en is null and x.abreviatura = v_abrev
     and x.id is distinct from h.id;
  if found then
    raise exception 'La abreviatura % ya es de %', v_abrev, v_otro using errcode = '23505';
  end if;
  if exists (select from public.servicios_hospital x
              where x.unidad_id = v_unidad and x.quitado_en is null and lower(x.nombre) = lower(v_nombre)
                and x.id is distinct from h.id) then
    raise exception 'Ya hay un servicio que se llama así' using errcode = '23505';
  end if;

  if h.id is null then
    insert into public.servicios_hospital (unidad_id, servicio_id, nombre, abreviatura, color, opera, orden)
    values (v_unidad, v_anfitrion, v_nombre, v_abrev, v_color, v_opera,
            coalesce((select max(x.orden) from public.servicios_hospital x where x.unidad_id = v_unidad), 0) + 1)
    returning * into h;
    return h.id;
  end if;

  if h.opera and not v_opera then
    v_uso := app.uso_de_servicio_hospital(v_unidad, h.id);
    if app.texto_uso_servicio(v_uso) <> '' then
      raise exception '% no puede pasar a «solo asiste»: %.', h.nombre, app.texto_uso_servicio(v_uso)
        using errcode = 'P0001';
    end if;
  end if;
  update public.servicios_hospital x
     set nombre = v_nombre, abreviatura = v_abrev, color = v_color, opera = v_opera
   where x.id = h.id;
  return h.id;
end $$;
revoke all on function app.fn_guardar_servicio_hospital(uuid, jsonb, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardar_servicio_hospital(uuid, jsonb, integer) to authenticated;

-- Por qué no se puede quitar (nulo: sí se puede). Interna.
create or replace function app.servicio_hospital_no_se_quita(p_unidad uuid, h public.servicios_hospital)
returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_uso text;
begin
  if h.servicio_argus_id is not null then
    return h.nombre || ' usa la plataforma: no se quita';
  end if;
  v_uso := app.texto_uso_servicio(app.uso_de_servicio_hospital(p_unidad, h.id));
  if v_uso <> '' then
    return h.nombre || ' ' || v_uso || '; primero cámbialo';
  end if;
  return null;
end $$;
revoke all on function app.servicio_hospital_no_se_quita(uuid, public.servicios_hospital)
  from public, anon, authenticated, service_role;

-- Quita (desmarca) un servicio. No se quita el que usa la plataforma (el anfitrión, dueño de la
-- plataforma, y cualquier servicio de Argus) ni el que tiene salas, cirugías o personas.
create or replace function app.fn_quitar_servicio_hospital(p_servicio uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  h public.servicios_hospital;
  v_porque text;
begin
  select * into h from public.servicios_hospital x
   where x.id = p_servicio and x.unidad_id = v_unidad for update;
  if not found then
    raise exception 'Servicio no encontrado' using errcode = 'P0002';
  end if;
  if h.quitado_en is not null then
    return;
  end if;
  v_porque := app.servicio_hospital_no_se_quita(v_unidad, h);
  if v_porque is not null then
    raise exception '%.', v_porque using errcode = 'P0001';
  end if;
  update public.servicios_hospital x set quitado_en = now() where x.id = h.id;
end $$;
revoke all on function app.fn_quitar_servicio_hospital(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_quitar_servicio_hospital(uuid) to authenticated;

-- Las casillas del catálogo: quedan marcados exactamente p_marcados (los demás se quitan con las
-- mismas reglas; los que vuelven a marcarse recuperan su lugar si su nombre y abreviatura siguen
-- libres). Todo o nada.
create or replace function app.fn_elegir_servicios_hospital(p_marcados uuid[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  h public.servicios_hospital;
  v_marcados uuid[] := coalesce(p_marcados, '{}');
  v_no text[] := '{}';
  v_porque text;
begin
  if array_position(v_marcados, null) is not null
     or exists (select from unnest(v_marcados) m
                 where not exists (select from public.servicios_hospital x
                                    where x.id = m and x.unidad_id = v_unidad)) then
    raise exception 'Servicio no encontrado' using errcode = '22023';
  end if;
  perform 1 from public.servicios_hospital x where x.unidad_id = v_unidad order by x.id for update;
  -- Primero se quitan (liberan nombres y abreviaturas), luego se marcan.
  for h in select * from public.servicios_hospital x
            where x.unidad_id = v_unidad and x.quitado_en is null and not (x.id = any (v_marcados))
            order by x.orden, x.nombre loop
    v_porque := app.servicio_hospital_no_se_quita(v_unidad, h);
    if v_porque is not null then
      v_no := v_no || v_porque;
    end if;
  end loop;
  if cardinality(v_no) > 0 then
    raise exception 'No se puede: %.', array_to_string(v_no, '. ') using errcode = 'P0001';
  end if;
  update public.servicios_hospital x set quitado_en = now()
   where x.unidad_id = v_unidad and x.quitado_en is null and not (x.id = any (v_marcados));
  for h in select * from public.servicios_hospital x
            where x.unidad_id = v_unidad and x.quitado_en is not null and x.id = any (v_marcados)
            order by x.orden, x.nombre loop
    if exists (select from public.servicios_hospital y
                where y.unidad_id = v_unidad and y.quitado_en is null and y.id <> h.id
                  and (y.abreviatura = h.abreviatura or lower(y.nombre) = lower(h.nombre))) then
      raise exception '% no se puede volver a marcar: su nombre o su abreviatura (%) ya los usa otro servicio',
        h.nombre, h.abreviatura using errcode = '23505';
    end if;
    update public.servicios_hospital x set quitado_en = null where x.id = h.id;
  end loop;
end $$;
revoke all on function app.fn_elegir_servicios_hospital(uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.fn_elegir_servicios_hospital(uuid[]) to authenticated;

-- ── 5. Salas ───────────────────────────────────────────────────────────────────
-- Las casillas y excepciones de hoy en adelante de un servicio que deja la lista de la sala pasan a
-- «Colegiada». Interna.
create or replace function app.sala_soltar_servicio(p_unidad uuid, p_sala uuid, p_servicio uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.sala_semana_tipo t set asignacion = 'colegiada', servicio_hospital_id = null
   where t.unidad_id = p_unidad and t.sala_id = p_sala and t.servicio_hospital_id = p_servicio;
  update public.sala_excepciones e set asignacion = 'colegiada', servicio_hospital_id = null
   where e.unidad_id = p_unidad and e.sala_id = p_sala and e.servicio_hospital_id = p_servicio
     and e.anulada_en is null and e.fecha >= app.hoy_de_la_unidad(p_unidad);
end $$;
revoke all on function app.sala_soltar_servicio(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- p_sala nulo: agrega una sala («Sala N» si no trae nombre; matutino y vespertino; sábado y
-- domingo; colegiada para todos; ofrece sus huecos). p_datos (lo que no venga no cambia):
--   nombre text · orden int · turnos ["matutino", …] · opera_fin_de_semana bool · ofrece_huecos bool
--   fija uuid|null («¿Esta sala es fija de un solo servicio?»: el servicio, o null = No)
--   admite "todos"|"lista" · permitidos [uuid, …] (la lista completa)
-- Reglas (maqueta quirofano-colegiada.html, Configuración › Salas y turnos):
--   · Volverse fija: toda la semana tipo es de ese servicio (fin de semana incluido) y «ofrecer los
--     huecos libres» se apaga (salvo que venga en p_datos). Cambiar de servicio: la semana pasa al
--     nuevo. Dejar de ser fija: la semana se queda; en una sala de lista, el servicio entra a la lista.
--   · Pasar a «lista»: entran a la lista los servicios que ya tienen casillas.
--   · Quitar un servicio de la lista: sus casillas (y excepciones de hoy en adelante) pasan a
--     «Colegiada».
create or replace function app.fn_guardar_sala(p_sala uuid, p_datos jsonb, p_version integer)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  s public.salas;
  v_nueva boolean := p_sala is null;
  v_nombre text;
  v_turnos public.turno_quirurgico[];
  v_fija uuid;
  v_fija_antes uuid;
  v_admite public.admite_sala;
  v_permitidos uuid[];
  v_actuales uuid[];
  v_x uuid;
  k text;
  n int;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_datos) loop
    if k not in ('nombre', 'orden', 'turnos', 'opera_fin_de_semana', 'ofrece_huecos', 'fija', 'admite',
                 'permitidos') then
      raise exception 'Dato desconocido: %', k using errcode = '22023';
    end if;
  end loop;
  foreach k in array array['opera_fin_de_semana', 'ofrece_huecos'] loop
    if p_datos ? k and jsonb_typeof(p_datos -> k) <> 'boolean' then
      raise exception 'Dato no válido: %', k using errcode = '22023';
    end if;
  end loop;

  if v_nueva then
    perform pg_advisory_xact_lock(hashtextextended('quirofano_salas:' || v_unidad::text, 0));
    v_nombre := btrim(p_datos ->> 'nombre');
    if v_nombre is null or v_nombre = '' then
      n := (select count(*) from public.salas x where x.unidad_id = v_unidad and x.quitada_en is null) + 1;
      while exists (select from public.salas x where x.unidad_id = v_unidad and x.quitada_en is null
                     and lower(x.nombre) = 'sala ' || n) loop
        n := n + 1;
      end loop;
      v_nombre := 'Sala ' || n;
    end if;
    if length(v_nombre) > 40 then
      raise exception 'El nombre de la sala lleva hasta 40 letras' using errcode = '22023';
    end if;
    if exists (select from public.salas x where x.unidad_id = v_unidad and x.quitada_en is null
                and lower(x.nombre) = lower(v_nombre)) then
      raise exception 'Ya hay una sala que se llama así' using errcode = '23505';
    end if;
    insert into public.salas (unidad_id, servicio_id, nombre, orden)
    values (v_unidad, v_anfitrion, v_nombre,
            coalesce((select max(x.orden) from public.salas x where x.unidad_id = v_unidad), 0) + 1)
    returning * into s;
    insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
      select v_unidad, v_anfitrion, s.id, d, t, 'colegiada'
        from generate_series(1, 7) d cross join unnest(enum_range(null::public.turno_quirurgico)) t;
  else
    s := app.sala_tomar(v_unidad, p_sala, p_version);
  end if;
  v_fija_antes := s.fija_servicio_hospital_id;

  -- Nombre y orden.
  if not v_nueva and p_datos ? 'nombre' then
    v_nombre := btrim(p_datos ->> 'nombre');
    if v_nombre is null or length(v_nombre) not between 1 and 40 then
      raise exception 'Escribe el nombre de la sala (hasta 40 letras)' using errcode = '22023';
    end if;
    if exists (select from public.salas x where x.unidad_id = v_unidad and x.quitada_en is null
                and lower(x.nombre) = lower(v_nombre) and x.id <> s.id) then
      raise exception 'Ya hay una sala que se llama así' using errcode = '23505';
    end if;
    s.nombre := v_nombre;
  end if;
  if p_datos ? 'orden' then
    if jsonb_typeof(p_datos -> 'orden') <> 'number' or (p_datos ->> 'orden')::numeric not between 0 and 999
       or (p_datos ->> 'orden')::numeric <> trunc((p_datos ->> 'orden')::numeric) then
      raise exception 'Orden no válido' using errcode = '22023';
    end if;
    s.orden := (p_datos ->> 'orden')::smallint;
  end if;
  -- Turnos que opera.
  if p_datos ? 'turnos' then
    if jsonb_typeof(p_datos -> 'turnos') <> 'array'
       or exists (select from jsonb_array_elements(p_datos -> 'turnos') e
                   where jsonb_typeof(e) <> 'string' or e #>> '{}' not in ('matutino', 'vespertino', 'nocturno')) then
      raise exception 'Turnos no válidos' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct t::public.turno_quirurgico order by t::public.turno_quirurgico), '{}')
      into v_turnos from jsonb_array_elements_text(p_datos -> 'turnos') t;
    s.turnos := v_turnos;
  end if;
  if p_datos ? 'opera_fin_de_semana' then
    s.opera_fin_de_semana := (p_datos ->> 'opera_fin_de_semana')::boolean;
  end if;
  if p_datos ? 'ofrece_huecos' then
    s.ofrece_huecos := (p_datos ->> 'ofrece_huecos')::boolean;
  end if;

  -- Qué servicios la usan.
  if p_datos ? 'admite' then
    if coalesce(p_datos ->> 'admite', '') not in ('todos', 'lista') then
      raise exception 'Dato no válido: admite' using errcode = '22023';
    end if;
    v_admite := (p_datos ->> 'admite')::public.admite_sala;
    if v_admite = 'lista' and s.admite = 'todos' then
      -- Entran a la lista los que ya tienen casillas (y el fijo, si lo hay).
      insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
        select distinct v_unidad, v_anfitrion, s.id, x.sid
          from (select t.servicio_hospital_id sid from public.sala_semana_tipo t
                 where t.unidad_id = v_unidad and t.sala_id = s.id and t.servicio_hospital_id is not null
                union select s.fija_servicio_hospital_id) x
         where x.sid is not null
           and not exists (select from public.sala_servicios_permitidos p
                            where p.unidad_id = v_unidad and p.sala_id = s.id and p.servicio_hospital_id = x.sid
                              and p.anulado_en is null);
    end if;
    s.admite := v_admite;
  end if;
  if p_datos ? 'permitidos' then
    if jsonb_typeof(p_datos -> 'permitidos') <> 'array'
       or exists (select from jsonb_array_elements(p_datos -> 'permitidos') e
                   where jsonb_typeof(e) <> 'string'
                      or e #>> '{}' !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') then
      raise exception 'Servicios no válidos' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct e::uuid), '{}') into v_permitidos
      from jsonb_array_elements_text(p_datos -> 'permitidos') e;
    foreach v_x in array v_permitidos loop
      perform app.servicio_hospital_que_opera(v_unidad, v_x);
    end loop;
    select coalesce(array_agg(p.servicio_hospital_id), '{}') into v_actuales
      from public.sala_servicios_permitidos p
     where p.unidad_id = v_unidad and p.sala_id = s.id and p.anulado_en is null;
    -- Los que salen: anulados y, si la sala es de lista, sus casillas a «Colegiada».
    foreach v_x in array v_actuales loop
      if not (v_x = any (v_permitidos)) then
        update public.sala_servicios_permitidos p set anulado_en = now()
         where p.unidad_id = v_unidad and p.sala_id = s.id and p.servicio_hospital_id = v_x and p.anulado_en is null;
        if s.admite = 'lista' and s.fija_servicio_hospital_id is distinct from v_x then
          perform app.sala_soltar_servicio(v_unidad, s.id, v_x);
        end if;
      end if;
    end loop;
    insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
      select v_unidad, v_anfitrion, s.id, x from unnest(v_permitidos) x where not (x = any (v_actuales));
  end if;

  -- ¿Fija de un solo servicio?
  if p_datos ? 'fija' then
    if jsonb_typeof(p_datos -> 'fija') = 'null' then
      v_fija := null;
    elsif jsonb_typeof(p_datos -> 'fija') = 'string'
          and p_datos ->> 'fija' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      v_fija := (p_datos ->> 'fija')::uuid;
      perform app.servicio_hospital_que_opera(v_unidad, v_fija);
    else
      raise exception 'Servicio no válido' using errcode = '22023';
    end if;
    s.fija_servicio_hospital_id := v_fija;
    if v_fija is not null and v_fija is distinct from v_fija_antes then
      update public.sala_semana_tipo t set asignacion = 'servicio', servicio_hospital_id = v_fija
       where t.unidad_id = v_unidad and t.sala_id = s.id;
      if v_fija_antes is null and not (p_datos ? 'ofrece_huecos') then
        s.ofrece_huecos := false;
      end if;
    elsif v_fija is null and v_fija_antes is not null and s.admite = 'lista'
          and not exists (select from public.sala_servicios_permitidos p
                           where p.unidad_id = v_unidad and p.sala_id = s.id
                             and p.servicio_hospital_id = v_fija_antes and p.anulado_en is null) then
      insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
      values (v_unidad, v_anfitrion, s.id, v_fija_antes);
    end if;
  end if;

  -- Al editar, la versión de la sala sube siempre (cubre su lista y su semana tipo); al agregar, solo
  -- si p_datos cambió algo de lo de fábrica.
  update public.salas x
     set nombre = s.nombre, orden = s.orden, turnos = s.turnos, opera_fin_de_semana = s.opera_fin_de_semana,
         ofrece_huecos = s.ofrece_huecos, admite = s.admite, fija_servicio_hospital_id = s.fija_servicio_hospital_id
   where x.id = s.id
     and (not v_nueva
          or (x.nombre, x.orden, x.turnos, x.opera_fin_de_semana, x.ofrece_huecos, x.admite, x.fija_servicio_hospital_id)
             is distinct from (s.nombre, s.orden, s.turnos, s.opera_fin_de_semana, s.ofrece_huecos, s.admite,
                               s.fija_servicio_hospital_id));
  return s.id;
end $$;
revoke all on function app.fn_guardar_sala(uuid, jsonb, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardar_sala(uuid, jsonb, integer) to authenticated;

-- Quita una sala: desaparece de toda configuración y vista. No se puede si tiene cirugías
-- programadas a futuro (lo dice con cuántas). El historial conserva su nombre por la llave.
create or replace function app.fn_quitar_sala(p_sala uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  s public.salas := app.sala_tomar(v_unidad, p_sala);
  n integer := app.programaciones_vivas(v_unidad, s.id, null, null, null, true);
begin
  if n = 1 then
    raise exception 'La % tiene 1 cirugía programada; muévela o cancélala primero.', s.nombre
      using errcode = 'P0001';
  elsif n > 1 then
    raise exception 'La % tiene % cirugías programadas; muévelas o cancélalas primero.', s.nombre, n
      using errcode = 'P0001';
  end if;
  update public.salas x set quitada_en = now() where x.id = s.id;
end $$;
revoke all on function app.fn_quitar_sala(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_quitar_sala(uuid) to authenticated;

-- ── 6. Semana tipo y excepciones ───────────────────────────────────────────────
-- p_casillas: [{"dia": 1–7, "turno": "matutino", "asignacion": "servicio"|"colegiada"|"sin_turno",
-- "servicio_hospital_id": uuid (solo con servicio)}, …]; las que no vengan no cambian. Una sala
-- fija no se edita casilla por casilla (toda es de su servicio; para prestarla, una excepción). En
-- una sala de lista, solo sus servicios. Devuelve la versión nueva de la sala.
create or replace function app.fn_guardar_semana_tipo(p_sala uuid, p_casillas jsonb, p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  s public.salas := app.sala_tomar(v_unidad, p_sala, p_version);
  c jsonb;
  v_dia int;
  v_turno public.turno_quirurgico;
  v_asig public.asignacion_tramo;
  v_sid uuid;
  h public.servicios_hospital;
  v_vistas text[] := '{}';
  v_version int;
begin
  if s.fija_servicio_hospital_id is not null then
    raise exception 'La % es fija de un solo servicio: su semana tipo es toda suya. Para prestarla un día, agrega una excepción.',
      s.nombre using errcode = 'P0001';
  end if;
  if p_casillas is null or jsonb_typeof(p_casillas) <> 'array' or jsonb_array_length(p_casillas) = 0 then
    raise exception 'Casillas no válidas' using errcode = '22023';
  end if;
  for c in select * from jsonb_array_elements(p_casillas) loop
    if jsonb_typeof(c) <> 'object' or jsonb_typeof(c -> 'dia') <> 'number'
       or (c ->> 'dia')::numeric not in (1, 2, 3, 4, 5, 6, 7)
       or coalesce(c ->> 'turno', '') not in ('matutino', 'vespertino', 'nocturno')
       or coalesce(c ->> 'asignacion', '') not in ('servicio', 'colegiada', 'sin_turno') then
      raise exception 'Casilla no válida' using errcode = '22023';
    end if;
    v_dia := (c ->> 'dia')::int;
    v_turno := (c ->> 'turno')::public.turno_quirurgico;
    v_asig := (c ->> 'asignacion')::public.asignacion_tramo;
    if (v_dia || v_turno::text) = any (v_vistas) then
      raise exception 'Casilla repetida' using errcode = '22023';
    end if;
    v_vistas := v_vistas || (v_dia || v_turno::text);
    v_sid := null;
    if v_asig = 'servicio' then
      if coalesce(c ->> 'servicio_hospital_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
        raise exception 'Falta el servicio de la casilla' using errcode = '22023';
      end if;
      h := app.servicio_hospital_que_opera(v_unidad, (c ->> 'servicio_hospital_id')::uuid);
      if s.admite = 'lista' and not exists (select from public.sala_servicios_permitidos p
                                             where p.unidad_id = v_unidad and p.sala_id = s.id
                                               and p.servicio_hospital_id = h.id and p.anulado_en is null) then
        raise exception '% no está entre los servicios de la %', h.nombre, s.nombre using errcode = '22023';
      end if;
      v_sid := h.id;
    elsif c ? 'servicio_hospital_id' and jsonb_typeof(c -> 'servicio_hospital_id') <> 'null' then
      raise exception 'Solo una casilla de servicio lleva servicio' using errcode = '22023';
    end if;
    insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion,
                                         servicio_hospital_id)
    values (v_unidad, v_anfitrion, s.id, v_dia, v_turno, v_asig, v_sid)
    on conflict (unidad_id, sala_id, dia_semana, turno)
      do update set asignacion = excluded.asignacion, servicio_hospital_id = excluded.servicio_hospital_id
      where (sala_semana_tipo.asignacion, sala_semana_tipo.servicio_hospital_id)
            is distinct from (excluded.asignacion, excluded.servicio_hospital_id);
  end loop;
  -- La versión de la sala cubre su semana tipo.
  update public.salas x set actualizado_en = now() where x.id = s.id returning x.version into v_version;
  return v_version;
end $$;
revoke all on function app.fn_guardar_semana_tipo(uuid, jsonb, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardar_semana_tipo(uuid, jsonb, integer) to authenticated;

-- Excepción por fecha (hoy o después): turno nulo = el día completo (y reemplaza las de cada turno de
-- ese día); la misma fecha y turno reemplaza la anterior. asignacion: servicio (en una sala de lista,
-- uno de la lista; en una fija o de todos, cualquiera que opere: «prestarla»), colegiada o cerrada
-- (sin quirófano). Devuelve {"id": uuid, "cirugias": cuántas programadas vivas hay en ese tramo}
-- para el aviso (no se mueven solas).
create or replace function app.fn_guardar_excepcion(p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                                    p_asignacion public.asignacion_tramo,
                                                    p_servicio_hospital uuid, p_motivo text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  s public.salas := app.sala_tomar(v_unidad, p_sala);
  h public.servicios_hospital;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_id uuid;
begin
  if p_fecha is null or p_fecha < app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Las excepciones son de hoy en adelante' using errcode = '22023';
  end if;
  if p_fecha > app.hoy_de_la_unidad(v_unidad) + 731 then
    raise exception 'Las excepciones son de los próximos dos años' using errcode = '22023';
  end if;
  if p_asignacion is null or p_asignacion not in ('servicio', 'colegiada', 'cerrada') then
    raise exception 'Elige un servicio, «Colegiada» o «Cerrada»' using errcode = '22023';
  end if;
  if v_motivo is not null and length(v_motivo) > 200 then
    raise exception 'El motivo lleva hasta 200 letras' using errcode = '22023';
  end if;
  if p_asignacion = 'servicio' then
    if p_servicio_hospital is null then
      raise exception 'Elige el servicio' using errcode = '22023';
    end if;
    h := app.servicio_hospital_que_opera(v_unidad, p_servicio_hospital);
    if s.fija_servicio_hospital_id is null and s.admite = 'lista'
       and not exists (select from public.sala_servicios_permitidos p
                        where p.unidad_id = v_unidad and p.sala_id = s.id and p.servicio_hospital_id = h.id
                          and p.anulado_en is null) then
      raise exception '% no está entre los servicios de la %', h.nombre, s.nombre using errcode = '22023';
    end if;
  elsif p_servicio_hospital is not null then
    raise exception 'Solo una excepción de servicio lleva servicio' using errcode = '22023';
  end if;

  update public.sala_excepciones e set anulada_en = now()
   where e.unidad_id = v_unidad and e.sala_id = s.id and e.fecha = p_fecha and e.anulada_en is null
     and (p_turno is null or e.turno is not distinct from p_turno);
  insert into public.sala_excepciones (unidad_id, servicio_id, sala_id, fecha, turno, asignacion,
                                       servicio_hospital_id, motivo, creada_por)
  values (v_unidad, v_anfitrion, s.id, p_fecha, p_turno, p_asignacion, h.id, v_motivo, app.personal_actual())
  returning id into v_id;
  return jsonb_build_object('id', v_id,
                            'cirugias', app.programaciones_vivas(v_unidad, s.id, null, p_fecha, p_turno, false));
end $$;
revoke all on function app.fn_guardar_excepcion(uuid, date, public.turno_quirurgico, public.asignacion_tramo, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_guardar_excepcion(uuid, date, public.turno_quirurgico, public.asignacion_tramo, uuid, text)
  to authenticated;

-- Anula una excepción vigente (vuelve a mandar la semana tipo). Idempotente.
create or replace function app.fn_anular_excepcion(p_excepcion uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  e public.sala_excepciones;
begin
  select * into e from public.sala_excepciones x
   where x.id = p_excepcion and x.unidad_id = v_unidad
     and exists (select from public.salas s where s.id = x.sala_id and s.unidad_id = v_unidad and s.quitada_en is null)
     for update;
  if not found then
    raise exception 'Excepción no encontrada' using errcode = 'P0002';
  end if;
  if e.anulada_en is null then
    update public.sala_excepciones x set anulada_en = now() where x.id = e.id;
  end if;
end $$;
revoke all on function app.fn_anular_excepcion(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_anular_excepcion(uuid) to authenticated;
