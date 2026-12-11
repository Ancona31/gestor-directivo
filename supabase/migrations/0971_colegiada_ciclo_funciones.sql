-- 0971 · Quirófano, etapa 4 (Q4A): configurar el ciclo de la colegiada, sus controles manuales y
-- lo que leen las pantallas (docs/especificacion/quirofano-colegiada.md §2, §5 y §6.6;
-- docs/propuestas/quirofano-plan-tecnico.md §2.3 «Etapa 4»).
--
-- Quién: el MODERADOR (app.es_moderador(): el jefe titular del anfitrión de fábrica, o quien tenga
-- membresía vigente; con su segundo factor) configura las juntas, abre antes, adelanta, retrasa o
-- inicia la junta, pausa o reanuda y cierra. Todas toman la unidad del moderador en su primera
-- línea (app.exigir_moderador()); ningún parámetro trae unidad ni servicio; un id de otra unidad
-- es «no existe» (P0002).
--
-- Errores: 42501 quien no modera · P0002 no existe · 22023 dato no válido · 40001 versión vieja
-- (hint conflicto_version) · P0001 regla del ciclo (mensaje en llano).
--
-- Lectura (app.estado_colegiada): quien ve la colegiada (app.ve_colegiada()); los demás, 42501.
-- Trae el estado del ciclo, la junta vigente, la semana que cubre y los permisos efectivos de la
-- sesión («puede cargar», «puede mover», «solo ve»). Las firmas exactas están en
-- docs/estado/reportes/q4a-ciclo-colegiada.md.

-- ── 1. Piezas internas ─────────────────────────────────────────────────────────
-- El moderador de la sesión, su unidad y el anfitrión, con el quirófano ya estrenado. Interna.
create or replace function app.colegiada_exigir(p_unidad uuid) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_anfitrion uuid := app.anfitrion_de(p_unidad);
begin
  if v_anfitrion is null or not exists (select from public.quirofano_unidad q where q.unidad_id = p_unidad) then
    raise exception 'El quirófano del hospital aún no se estrena' using errcode = 'P0001';
  end if;
  return v_anfitrion;
end $$;
revoke all on function app.colegiada_exigir(uuid) from public, anon, authenticated, service_role;

-- Una junta viva de la unidad, con candado y versión. Interna.
create or replace function app.colegiada_junta_tomar(p_unidad uuid, p_junta uuid, p_version integer)
returns public.colegiada_juntas
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.colegiada_juntas;
begin
  select * into j from public.colegiada_juntas x
   where x.id = p_junta and x.unidad_id = p_unidad and x.quitada_en is null
     for update;
  if j.id is null then
    raise exception 'Esa junta ya no está' using errcode = 'P0002';
  end if;
  if p_version is not null and p_version <> j.version then
    raise exception 'Alguien más cambió la junta' using errcode = '40001', hint = 'conflicto_version';
  end if;
  return j;
end $$;
revoke all on function app.colegiada_junta_tomar(uuid, uuid, integer) from public, anon, authenticated, service_role;

-- Un ciclo de la unidad, con candado y versión. Interna.
create or replace function app.colegiada_ciclo_tomar(p_unidad uuid, p_ciclo uuid, p_version integer)
returns public.colegiada_ciclos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.colegiada_ciclos;
begin
  select * into c from public.colegiada_ciclos x
   where x.id = p_ciclo and x.unidad_id = p_unidad
     for update;
  if c.id is null then
    raise exception 'Esa colegiada no existe' using errcode = 'P0002';
  end if;
  if p_version is not null and p_version <> c.version then
    raise exception 'Alguien más cambió la colegiada' using errcode = '40001', hint = 'conflicto_version';
  end if;
  return c;
end $$;
revoke all on function app.colegiada_ciclo_tomar(uuid, uuid, integer) from public, anon, authenticated, service_role;

-- Abre (crea) el ciclo de una junta cuya junta cae en la semana del lunes p_lunes, con la carga
-- desde p_carga (o la de su horario). Devuelve la fila o nula si esos días ya los reparte otro
-- ciclo. Interna: la llaman la tarea (unidad de la fila) y las funciones del moderador.
create or replace function app.colegiada_abrir_interna(p_unidad uuid, p_junta public.colegiada_juntas,
                                                       p_lunes date, p_carga timestamptz, p_por uuid)
returns public.colegiada_ciclos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  h record;
  c public.colegiada_ciclos;
begin
  select * into h from app.colegiada_horario(p_unidad, p_junta, p_lunes);
  begin
    insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde,
                                         junta_en, limite_en, abierta_por, abierta_manual)
    values (p_unidad, p_junta.servicio_id, p_junta.id, h.semana, h.rango,
            least(coalesce(p_carga, h.carga_desde), h.junta_en), h.junta_en, h.limite_en, p_por, p_por is not null)
    on conflict (unidad_id, junta_id, semana) do nothing
    returning * into c;
  exception when exclusion_violation then
    return null;
  end;
  return c;
end $$;
revoke all on function app.colegiada_abrir_interna(uuid, public.colegiada_juntas, date, timestamptz, uuid)
  from public, anon, authenticated, service_role;

-- El próximo ciclo por abrir de una junta (o de todas, la que abre primero): el primero, desde la
-- semana pasada, que aún no existe y cuya hora límite no ha pasado. Interna.
create or replace function app.colegiada_proximo(p_unidad uuid, p_junta uuid, p_ahora timestamptz)
returns table (junta_id uuid, lunes date, semana date, rango daterange, carga_desde timestamptz,
               junta_en timestamptz, limite_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_lunes date := app.lunes_de(app.fecha_local(p_ahora, app.zona_horaria_unidad(p_unidad)));
begin
  return query
    select j.id, l.lunes, h.semana, h.rango, h.carga_desde, h.junta_en, h.limite_en
      from public.colegiada_juntas j
     cross join lateral (select v_lunes + 7 * k as lunes from generate_series(-1, 3) k) l
     cross join lateral app.colegiada_horario(p_unidad, j, l.lunes) h
     where j.unidad_id = p_unidad and j.quitada_en is null and (p_junta is null or j.id = p_junta)
       and h.limite_en > p_ahora
       and not exists (select from public.colegiada_ciclos c
                        where c.unidad_id = p_unidad and c.junta_id = j.id and c.semana = h.semana)
       and not exists (select from public.colegiada_ciclos c
                        where c.unidad_id = p_unidad and c.rango && h.rango)
     order by h.carga_desde, h.junta_en, j.orden, j.id
     limit 1;
end $$;
revoke all on function app.colegiada_proximo(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;

-- Por qué un servicio no carga en la colegiada en esa fase (nulo en la carga). Espejo:
-- MOTIVO_FASE de src/lib/dominio/quirofano/ciclo.ts. Pura.
create or replace function app.colegiada_motivo_fase(p_fase public.fase_ciclo) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case p_fase
    when 'carga' then null
    when 'por_abrir' then 'La carga de la colegiada aún no abre.'
    when 'en_sesion' then 'Durante la junta solo el moderador agrega y mueve en salas colegiadas.'
    when 'congelada' then 'La carga está congelada hasta que el moderador cierre la colegiada.'
    when 'pausada' then 'La colegiada está en pausa: las salas colegiadas y los huecos disponibles no se cargan.'
    when 'cerrada' then 'La colegiada ya se cerró: para cambiar algo, solicita el cambio.'
  end
$$;
revoke all on function app.colegiada_motivo_fase(public.fase_ciclo) from public, anon, authenticated, service_role;

-- Permisos efectivos de una sesión ante un ciclo en cierta fase (espejo: permisosColegiada de
-- src/lib/dominio/quirofano/ciclo.ts). Solo para lo que pasa por la junta (salas colegiadas y
-- huecos disponibles); la sala propia programa directo en cualquier momento. Pura.
--   p_grupo: el de app.contexto_acceso(); p_servicio: el servicio del hospital que opera de la
--   sesión (jefe o suplente: el de su servicio de Argus; médico de la colegiada: el del directorio).
create or replace function app.colegiada_permisos_de(p_fase public.fase_ciclo, p_moderador boolean,
                                                     p_grupo text, p_servicio uuid)
returns jsonb
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case
    when p_moderador then
      jsonb_build_object('cargar', true, 'mover', true, 'solicitar_cambio', false, 'solo_ve', false,
                         'motivo', null)
    when p_grupo not in ('jefe', 'suplente', 'colegiada_medico') or p_grupo is null then
      jsonb_build_object('cargar', false, 'mover', false, 'solicitar_cambio', false, 'solo_ve', true,
                         'motivo', 'Ves el tablero y tus compromisos; no cargas cirugías.')
    when p_servicio is null then
      jsonb_build_object('cargar', false, 'mover', false, 'solicitar_cambio', false, 'solo_ve', true,
                         'motivo', case when p_grupo = 'colegiada_medico'
                                        then 'Aún no tienes un servicio del hospital en la colegiada.'
                                        else 'Tu servicio no está en el catálogo del hospital.' end)
    else
      jsonb_build_object(
        'cargar', p_fase = 'carga', 'mover', p_fase = 'carga',
        'solicitar_cambio', p_fase = 'cerrada', 'solo_ve', p_fase not in ('carga', 'cerrada'),
        'motivo', app.colegiada_motivo_fase(p_fase))
  end
$$;
revoke all on function app.colegiada_permisos_de(public.fase_ciclo, boolean, text, uuid)
  from public, anon, authenticated, service_role;

-- Para Q4B (programar y mover en sala colegiada u hueco disponible): el ciclo que reparte esa
-- fecha y si se puede cargar ahí ahora. Sin ciclo: «por abrir» (o «pausada»). Interna: quien la
-- llama ya tomó la unidad de la sesión y sabe si es moderador.
--   → {ciclo_id, fase, puede, motivo}
create or replace function app.colegiada_regla_carga(p_unidad uuid, p_fecha date, p_moderador boolean)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.colegiada_ciclos;
  v_pausada boolean := app.colegiada_pausada(p_unidad);
  v_fase public.fase_ciclo;
begin
  select * into c from public.colegiada_ciclos x where x.unidad_id = p_unidad and x.rango @> p_fecha;
  v_fase := case when c.id is null then (case when v_pausada then 'pausada' else 'por_abrir' end)::public.fase_ciclo
                 else app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en, v_pausada, now()) end;
  return jsonb_build_object('ciclo_id', c.id, 'fase', v_fase,
                            'puede', coalesce(p_moderador, false) or v_fase = 'carga',
                            'motivo', case when not coalesce(p_moderador, false) then app.colegiada_motivo_fase(v_fase) end);
end $$;
revoke all on function app.colegiada_regla_carga(uuid, date, boolean) from public, anon, authenticated, service_role;

-- Un ciclo para las pantallas. Interna.
create or replace function app.colegiada_ciclo_json(c public.colegiada_ciclos, p_pausada boolean,
                                                    p_ahora timestamptz, p_moderador boolean,
                                                    p_grupo text, p_servicio uuid)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', c.id, 'junta_id', c.junta_id, 'semana', c.semana,
    'desde', lower(c.rango), 'hasta', upper(c.rango) - 1,
    'carga_desde', c.carga_desde, 'junta_en', c.junta_en, 'limite_en', c.limite_en,
    'fase', f.fase, 'abierta_manual', c.abierta_manual, 'cerrada_en', c.cerrada_en,
    'cerrada_por', (select p.nombre_completo from public.personal p where p.id = c.cerrada_por),
    'junta_movida', c.junta_movida_en is not null,
    -- Cuántas cirugías siguen propuestas en esos días (solo el número).
    'propuestas', (select count(*) from public.programaciones_quirofano x
                    where x.unidad_id = c.unidad_id and x.estado = 'propuesta' and x.liberada_en is null
                      and x.fecha >= lower(c.rango) and x.fecha < upper(c.rango)),
    'version', c.version,
    'permisos', app.colegiada_permisos_de(f.fase, p_moderador, p_grupo, p_servicio))
  from (select app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en, p_pausada, p_ahora) as fase) f
$$;
revoke all on function app.colegiada_ciclo_json(public.colegiada_ciclos, boolean, timestamptz, boolean, text, uuid)
  from public, anon, authenticated, service_role;

-- ── 2. Configurar las juntas ───────────────────────────────────────────────────
-- Agrega (p_junta nulo) o cambia una junta. p_datos (las llaves que falten no cambian; en una
-- nueva, lo de fábrica de una segunda junta: lunes 12:00, los primeros días libres, carga desde el
-- lunes 08:00, límite 15:00):
--   {"dia": 1–5, "hora": "HH:MM", "rango": [0–6 seguidos], "apertura": "dia" | "al_cerrar",
--    "apertura_dia": 1–5, "apertura_hora": "HH:MM", "limite_hora": "HH:MM"}
-- Lo cambiado vale para los ciclos que se abran después; el abierto se mueve con sus controles.
create or replace function app.fn_guardar_junta(p_junta uuid, p_datos jsonb, p_version integer default null)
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
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos de la junta no válidos' using errcode = '22023';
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
    j := app.colegiada_junta_tomar(v_unidad, p_junta, p_version);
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
  return j.id;
end $$;

-- Quita una junta (la última no: para no abrir la colegiada está la pausa). Sus ciclos abiertos
-- siguen hasta cerrarse.
create or replace function app.fn_quitar_junta(p_junta uuid, p_version integer default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  j public.colegiada_juntas;
begin
  perform app.colegiada_exigir(v_unidad);
  perform pg_advisory_xact_lock(hashtextextended('colegiada_juntas:' || v_unidad::text, 0));
  j := app.colegiada_junta_tomar(v_unidad, p_junta, p_version);
  if not exists (select from public.colegiada_juntas x
                  where x.unidad_id = v_unidad and x.quitada_en is null and x.id <> j.id) then
    raise exception 'Debe quedar al menos una junta. Para que no abra la colegiada, usa la pausa'
      using errcode = 'P0001';
  end if;
  update public.colegiada_juntas set quitada_en = now(), quitada_por = m.id
   where id = j.id and unidad_id = v_unidad;
end $$;

-- ── 3. Pausa ───────────────────────────────────────────────────────────────────
-- Pausar por tiempo indefinido o reanudar. Idempotente. → {pausada, desde}
create or replace function app.fn_pausar_colegiada(p_pausar boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_anfitrion uuid := app.colegiada_exigir(m.unidad_id);
  v_desde timestamptz;
begin
  if p_pausar is null then
    raise exception 'Falta decir si se pausa o se reanuda' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('colegiada_pausa:' || v_unidad::text, 0));
  select p.desde into v_desde from public.colegiada_pausas p where p.unidad_id = v_unidad and p.hasta is null;
  if p_pausar and v_desde is null then
    insert into public.colegiada_pausas (unidad_id, servicio_id, pausada_por)
    values (v_unidad, v_anfitrion, m.id)
    returning desde into v_desde;
  elsif not p_pausar and v_desde is not null then
    update public.colegiada_pausas set hasta = now(), reanudada_por = m.id
     where unidad_id = v_unidad and hasta is null;
    v_desde := null;
  end if;
  return jsonb_build_object('pausada', v_desde is not null, 'desde', v_desde);
end $$;

-- ── 4. Controles manuales del ciclo ────────────────────────────────────────────
-- «Abrir la carga antes»: abre ya el próximo ciclo de esa junta (nula: la que abre primero).
-- → el ciclo (como en app.estado_colegiada).
create or replace function app.fn_abrir_ciclo(p_junta uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  j public.colegiada_juntas;
  x record;
  c public.colegiada_ciclos;
begin
  perform app.colegiada_exigir(v_unidad);
  perform pg_advisory_xact_lock(hashtextextended('colegiada_ciclos:' || v_unidad::text, 0));
  if app.colegiada_pausada(v_unidad) then
    raise exception 'La colegiada está en pausa: reanúdala para abrir la carga' using errcode = 'P0001';
  end if;
  if p_junta is not null then
    j := app.colegiada_junta_tomar(v_unidad, p_junta, null);
  end if;
  select * into x from app.colegiada_proximo(v_unidad, p_junta, now());
  if x.junta_id is null then
    raise exception 'No hay otra semana por abrir' using errcode = 'P0001';
  end if;
  select * into j from public.colegiada_juntas where id = x.junta_id and unidad_id = v_unidad;
  c := app.colegiada_abrir_interna(v_unidad, j, x.lunes, now(), m.id);
  if c.id is null then
    raise exception 'Esos días ya los reparte otra colegiada' using errcode = 'P0001';
  end if;
  return app.colegiada_ciclo_json(c, false, now(), true, 'moderador', null);
end $$;

-- «Adelantar» o «retrasar» la junta: la pone a esa hora (futura) y corre la hora límite lo mismo.
-- Una congelada que se retrasa vuelve a la carga. → el ciclo.
create or replace function app.fn_mover_junta(p_ciclo uuid, p_junta_en timestamptz, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  c public.colegiada_ciclos;
begin
  perform app.colegiada_exigir(v_unidad);
  c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, p_version);
  if c.cerrada_en is not null then
    raise exception 'Esa colegiada ya se cerró' using errcode = 'P0001';
  end if;
  if p_junta_en is null then
    raise exception 'Falta la nueva hora de la junta' using errcode = '22023';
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
  return app.colegiada_ciclo_json(c, app.colegiada_pausada(v_unidad), now(), true, 'moderador', null);
end $$;

-- «Iniciar la junta ahora» (en la carga): empieza «En sesión» ya; la hora límite se corre lo mismo.
create or replace function app.fn_iniciar_junta(p_ciclo uuid, p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  c public.colegiada_ciclos;
  v_ahora timestamptz := now();
begin
  perform app.colegiada_exigir(v_unidad);
  c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, p_version);
  if app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en, app.colegiada_pausada(v_unidad), v_ahora)
     not in ('carga', 'por_abrir') then
    raise exception 'La junta ya empezó o la colegiada no está en carga' using errcode = 'P0001';
  end if;
  update public.colegiada_ciclos
     set limite_en = v_ahora + (limite_en - junta_en), junta_en = v_ahora,
         carga_desde = least(carga_desde, v_ahora), junta_movida_por = m.id, junta_movida_en = v_ahora
   where id = c.id and unidad_id = v_unidad
  returning * into c;
  return app.colegiada_ciclo_json(c, false, v_ahora, true, 'moderador', null);
end $$;

-- «Cerrar colegiada»: solo en sesión o congelada (sin pausa). Lo propuesto en los días que
-- reparte queda AUTORIZADO (programada, con su ciclo y su cambio «autorizada» en un lote). Si la
-- junta abre «al cerrar la junta anterior», abre su ciclo siguiente.
--   → {ciclo_id, cerrada_en, autorizadas, lote, siguiente_ciclo_id}
-- COSTURA con Q4B: el panel del moderador agrega el resumen previo (asistentes, compromisos) y el
-- acta; puede recrear esta función con la misma firma conservando lo de aquí.
create or replace function app.fn_cerrar_colegiada(p_ciclo uuid, p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  c public.colegiada_ciclos;
  j public.colegiada_juntas;
  s public.colegiada_ciclos;
  p public.programaciones_quirofano;
  v_antes jsonb;
  v_lote uuid := gen_random_uuid();
  n integer := 0;
begin
  perform app.colegiada_exigir(v_unidad);
  c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, p_version);
  case app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en, app.colegiada_pausada(v_unidad), now())
    when 'cerrada' then raise exception 'Esa colegiada ya se cerró' using errcode = 'P0001';
    when 'pausada' then raise exception 'La colegiada está en pausa: reanúdala para cerrarla' using errcode = 'P0001';
    when 'carga', 'por_abrir' then
      raise exception 'La junta aún no empieza: iníciala para poder cerrarla' using errcode = 'P0001';
    else null;
  end case;
  for p in select x.* from public.programaciones_quirofano x
            where x.unidad_id = v_unidad and x.estado = 'propuesta' and x.liberada_en is null
              and x.fecha >= lower(c.rango) and x.fecha < upper(c.rango)
            order by x.fecha, x.inicio, x.id
              for update loop
    v_antes := app.programacion_foto(p);
    update public.programaciones_quirofano set estado = 'programada', ciclo_id = c.id
     where id = p.id and unidad_id = v_unidad
    returning * into p;
    insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                             lote, por)
    values (v_unidad, p.servicio_id, p.id, 'autorizada', v_antes, app.programacion_foto(p), v_lote, m.id);
    n := n + 1;
  end loop;
  update public.colegiada_ciclos set cerrada_en = now(), cerrada_por = m.id
   where id = c.id and unidad_id = v_unidad
  returning * into c;
  -- El siguiente, si abre al cerrar éste.
  select * into j from public.colegiada_juntas x
   where x.id = c.junta_id and x.unidad_id = v_unidad and x.quitada_en is null and x.apertura = 'al_cerrar';
  if j.id is not null and not app.colegiada_pausada(v_unidad)
     and (select h.limite_en from app.colegiada_horario(v_unidad, j, c.semana) h) > now() then
    s := app.colegiada_abrir_interna(v_unidad, j, c.semana, now(), null);
  end if;
  return jsonb_build_object('ciclo_id', c.id, 'cerrada_en', c.cerrada_en, 'autorizadas', n,
                            'lote', case when n > 0 then v_lote end, 'siguiente_ciclo_id', s.id);
end $$;

-- ── 5. Lectura para las pantallas ──────────────────────────────────────────────
-- El estado de la colegiada de la unidad de la sesión (quien ve la colegiada; los demás 42501):
--   {estrenado, ahora, hoy, zona, grupo, moderador, puede_configurar, servicio_hospital_id,
--    pausa {desde, por} | null, juntas [{id, dia, hora, rango [0–6], apertura, apertura_dia,
--    apertura_hora, limite_hora, orden, version}], vigente <ciclo> | null, ciclos [<ciclo>],
--    proximo {junta_id, semana, desde, hasta, carga_desde, junta_en, limite_en} | null,
--    siguiente_cambio_en, fase, permisos {cargar, mover, solicitar_cambio, solo_ve, motivo,
--    configurar, abrir, iniciar, mover_junta, cerrar, pausar}}
--   <ciclo> = {id, junta_id, semana, desde, hasta, carga_desde, junta_en, limite_en, fase,
--              abierta_manual, cerrada_en, cerrada_por, junta_movida, propuestas, version, permisos}
-- `vigente`: el abierto ya en carga (o después) cuya junta va primero; si no hay, el último cerrado
-- cuya semana no ha terminado; si no, el abierto cuya carga aún no empieza. `ciclos`: los abiertos y los cerrados cuya semana no ha terminado, por semana.
-- `fase` es la del vigente; sin vigente, «pausada» o «por_abrir». `siguiente_cambio_en`: la próxima
-- hora en que cambia sola alguna fase (la pantalla vuelve a leer entonces).
create or replace function app.estado_colegiada() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_ahora timestamptz := now();
  v_zona text;
  v_hoy date;
  v_ctx record;
  v_moderador boolean;
  v_servicio uuid;
  v_pausa record;
  v_pausada boolean;
  v_estrenado boolean;
  v_ciclos jsonb;
  v_vigente jsonb;
  v_fase public.fase_ciclo;
  v_proximo record;
  v_permisos jsonb;
  v_siguiente timestamptz;
begin
  if v_unidad is null or not app.ve_colegiada() then
    raise exception 'Sin acceso a la colegiada' using errcode = '42501';
  end if;
  v_zona := app.zona_horaria_unidad(v_unidad);
  v_hoy := app.fecha_local(v_ahora, v_zona);
  select c.grupo, c.es_moderador, c.personal_id into v_ctx from app.contexto_acceso() c;
  v_moderador := coalesce(v_ctx.es_moderador, false);
  v_servicio := case
    when v_ctx.grupo in ('jefe', 'suplente') then
      (select h.id from public.servicios_hospital h
        where h.id = app.servicio_hospital_propio() and h.unidad_id = v_unidad and h.opera and h.quitado_en is null)
    when v_ctx.grupo = 'colegiada_medico' then
      (select h.id from public.servicios_hospital h
        where h.id = app.colegiada_servicio_de_persona(v_unidad, v_ctx.personal_id)
          and h.unidad_id = v_unidad and h.opera and h.quitado_en is null)
  end;
  v_estrenado := app.anfitrion_de(v_unidad) is not null
                 and exists (select from public.quirofano_unidad q where q.unidad_id = v_unidad);
  select p.desde, (select x.nombre_completo from public.personal x where x.id = p.pausada_por) as por
    into v_pausa
    from public.colegiada_pausas p where p.unidad_id = v_unidad and p.hasta is null;
  v_pausada := v_pausa.desde is not null;

  select coalesce(jsonb_agg(app.colegiada_ciclo_json(c, v_pausada, v_ahora, v_moderador, v_ctx.grupo, v_servicio)
                            order by c.semana, c.junta_en, c.id), '[]'::jsonb)
    into v_ciclos
    from public.colegiada_ciclos c
   where c.unidad_id = v_unidad and (c.cerrada_en is null or upper(c.rango) > v_hoy);

  -- Primero el abierto que ya está en carga (o después); luego el último cerrado; al final uno
  -- abierto cuya carga aún no empieza.
  select app.colegiada_ciclo_json(c, v_pausada, v_ahora, v_moderador, v_ctx.grupo, v_servicio) into v_vigente
    from public.colegiada_ciclos c
   cross join lateral (select case when c.cerrada_en is null and c.carga_desde <= v_ahora then 0
                                   when c.cerrada_en is not null then 1 else 2 end as rango_vigente) r
   where c.unidad_id = v_unidad and (c.cerrada_en is null or upper(c.rango) > v_hoy)
   order by r.rango_vigente,
            case when r.rango_vigente = 1 then -extract(epoch from c.junta_en) else extract(epoch from c.junta_en) end,
            c.id
   limit 1;

  -- En pausa no abre nada. (Sin filas, el registro queda con sus campos nulos.)
  select * into v_proximo from app.colegiada_proximo(v_unidad, null, v_ahora) x
   where not v_pausada and v_estrenado;

  v_fase := coalesce((v_vigente ->> 'fase')::public.fase_ciclo,
                     case when v_pausada then 'pausada' else 'por_abrir' end::public.fase_ciclo);
  v_permisos := app.colegiada_permisos_de(v_fase, v_moderador, v_ctx.grupo, v_servicio)
    || jsonb_build_object(
         'configurar', v_moderador and v_estrenado,
         'pausar', v_moderador and v_estrenado,
         'abrir', v_moderador and v_proximo.junta_id is not null,
         'iniciar', v_moderador and v_fase = 'carga',
         'mover_junta', v_moderador and v_fase in ('carga', 'en_sesion', 'congelada'),
         'cerrar', v_moderador and v_fase in ('en_sesion', 'congelada'));

  select min(t) into v_siguiente
    from (select unnest(array[c.carga_desde, c.junta_en, c.limite_en]) as t
            from public.colegiada_ciclos c
           where c.unidad_id = v_unidad and c.cerrada_en is null and not v_pausada
          union all
          select unnest(array[v_proximo.carga_desde, v_proximo.junta_en, v_proximo.limite_en])) s
   where t > v_ahora;

  return jsonb_build_object(
    'estrenado', v_estrenado, 'ahora', v_ahora, 'hoy', v_hoy, 'zona', v_zona,
    'grupo', v_ctx.grupo, 'moderador', v_moderador, 'puede_configurar', v_moderador and v_estrenado,
    'servicio_hospital_id', v_servicio,
    'pausa', case when v_pausada then jsonb_build_object('desde', v_pausa.desde, 'por', v_pausa.por) end,
    'juntas', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', j.id, 'dia', j.dia_semana, 'hora', to_char(j.hora, 'HH24:MI'),
                          'rango', to_jsonb(j.rango_dias), 'apertura', j.apertura,
                          'apertura_dia', j.apertura_dia, 'apertura_hora', to_char(j.apertura_hora, 'HH24:MI'),
                          'limite_hora', to_char(j.limite_hora, 'HH24:MI'), 'orden', j.orden,
                          'version', j.version) order by j.orden, j.creado_en, j.id)
                          from public.colegiada_juntas j
                         where j.unidad_id = v_unidad and j.quitada_en is null), '[]'::jsonb),
    'vigente', v_vigente,
    'ciclos', v_ciclos,
    'proximo', case when v_proximo.junta_id is not null then jsonb_build_object(
                 'junta_id', v_proximo.junta_id, 'semana', v_proximo.semana,
                 'desde', lower(v_proximo.rango), 'hasta', upper(v_proximo.rango) - 1,
                 'carga_desde', v_proximo.carga_desde, 'junta_en', v_proximo.junta_en,
                 'limite_en', v_proximo.limite_en) end,
    'siguiente_cambio_en', v_siguiente,
    'fase', v_fase,
    'permisos', v_permisos);
end $$;

-- ── 6. Permisos ────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.fn_guardar_junta(uuid, jsonb, integer)', 'app.fn_quitar_junta(uuid, integer)',
                           'app.fn_pausar_colegiada(boolean)', 'app.fn_abrir_ciclo(uuid)',
                           'app.fn_mover_junta(uuid, timestamptz, integer)', 'app.fn_iniciar_junta(uuid, integer)',
                           'app.fn_cerrar_colegiada(uuid, integer)', 'app.estado_colegiada()'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
