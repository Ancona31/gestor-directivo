-- 1509 · Piso: «Programar sin protocolo quirúrgico», directo a Quirófano (Ángel, 30 dic).
--
-- Quien sigue en el censo, también el ya operado, se programa aunque no tenga su protocolo: una advertencia dice lo que falta y se sigue.
-- Sin motivo: queda quién, cuándo y qué faltaba. Tocarlo no cambia el estado de la estancia, no inicia el protocolo otra vez y no toca la
-- primera cirugía ni sus pendientes.
--
--  · public.programaciones_directas: una abierta por estancia. Se deshace (quien la puso o el jefe) o termina cuando se opera o se cancela.
--    Nunca se borra. No es la excepción de 0641: aquella cuenta en el juicio del protocolo y cambia el estado; esta no.
--  · app.programar_directo_vigente(e): lo que Quirófano pregunta para ponerlo en «Por programar» y aceptarlo: {quien, cuando, falta}. Sigue
--    vigente ya programado: si se regresa a la cola o se suspende, se le da nuevo día. Nulo al egresar o si completó su protocolo.
--  · app.programar_directo_impide(e): lo que no deja. Piel, infección u otro, igual que hoy; una cirugía programada o una urgencia sin cerrar;
--    y, en quien está en protocolo, los laboratorios que piden «Programar de todos modos» (0960), que conserva su motivo.
--  · El paciente grave no pasa por aquí: se pide como urgencia, y la urgencia guarda lo suyo.

-- ── 1. Tabla ───────────────────────────────────────────────────────────────────
create table public.programaciones_directas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  -- Lo que faltaba al ponerla ({clave, nivel, texto}); nunca vacío.
  faltaba jsonb not null check (jsonb_typeof(faltaba) = 'array' and faltaba <> '[]'),
  puesta_por uuid not null,
  puesta_en timestamptz not null default now(),
  deshecha_en timestamptz,
  deshecha_por uuid,
  terminada_en timestamptz,
  cirugia_id uuid,
  clave_idempotencia uuid,
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id),
  foreign key (puesta_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (deshecha_por, servicio_id) references public.personal (id, servicio_id),
  constraint programaciones_directas_id_servicio unique (id, servicio_id),
  check ((deshecha_en is null) = (deshecha_por is null)),
  check ((terminada_en is null) = (cirugia_id is null)),
  check (deshecha_en is null or terminada_en is null)
);
comment on table public.programaciones_directas is
  '1509: «Programar sin protocolo quirúrgico». Quién, cuándo y qué faltaba. Abierta = sin deshacer ni terminar; termina con la cirugía que se operó o se canceló.';
create unique index programaciones_directas_abierta on public.programaciones_directas (servicio_id, estancia_id)
  where deshecha_en is null and terminada_en is null;
create unique index programaciones_directas_clave on public.programaciones_directas (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;

create trigger tocar before update on public.programaciones_directas
  for each row execute function app.tocar_fila();
create trigger en_vivo after insert or update on public.programaciones_directas
  for each row execute function app.en_vivo_avisar('estancia_id');

-- Fija: solo se deshace o termina, una vez.
create function app.programacion_directa_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  libres constant text[] := array['deshecha_en', 'deshecha_por', 'terminada_en', 'cirugia_id', 'version', 'actualizado_en'];
begin
  if (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres)
     or old.deshecha_en is not null or old.terminada_en is not null then
    raise exception '«Programar sin protocolo» no se edita: se deshace' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.programacion_directa_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.programaciones_directas
  for each row execute function app.programacion_directa_fija();

alter table public.programaciones_directas enable row level security;
alter table public.programaciones_directas force row level security;
revoke all on public.programaciones_directas from anon, authenticated, service_role;
grant select on public.programaciones_directas to authenticated;
create policy programaciones_directas_leer on public.programaciones_directas for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.programaciones_directas', '{version}');

-- ── 2. Lo que se pregunta ──────────────────────────────────────────────────────
-- La vigente de esa estancia, o nulo. Lee con los permisos de quien pregunta (como 1317): manda la RLS.
create function app.programar_directo_vigente(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  x public.programaciones_directas;
  v_programada boolean;
begin
  if e.egreso_en is not null or e.invalidada_en is not null or e.estado = 'listo_para_programar' then
    return null;
  end if;
  select * into x from public.programaciones_directas d
   where d.servicio_id = e.servicio_id and d.estancia_id = e.id and d.deshecha_en is null and d.terminada_en is null;
  if x.id is null then
    return null;
  end if;
  v_programada := exists (select from public.cirugias c where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'programada');
  return jsonb_build_object(
    'quien', app.nombre_del_servicio(x.puesta_por), 'cuando', x.puesta_en,
    'falta', (select coalesce(jsonb_agg(m ->> 'texto' order by o), '[]'::jsonb) from jsonb_array_elements(x.faltaba) with ordinality y (m, o)),
    -- Lo que lo detiene, aunque se haya puesto después.
    'detenido', (select string_agg(y ->> 'texto', '; ') from jsonb_array_elements(app.protocolo_detenciones(e)) y),
    'id', x.id, 'programada', v_programada, 'puede_deshacer', not v_programada and app.suyo_o_del_jefe(x.puesta_por));
end $$;
comment on function app.programar_directo_vigente(public.estancias) is
  '1509: «Programar sin protocolo quirúrgico» vigente, o nulo: quien, cuando y falta (textos), que usa Quirófano; detenido, id, programada y puede_deshacer, que usa la ficha.';

-- Lo que falta, para la advertencia y para guardarlo: laboratorios que detienen, lo del protocolo, las valoraciones abiertas (1507) y el
-- material sin elegir o sin contestar. En quien ya se operó, lo de la cirugía anterior no cuenta para esta: su valoración, sus laboratorios
-- ni «Se opera aceptando el riesgo». No dice «está en evolución». Nunca sale vacía.
create function app.programar_directo_faltas(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  v_corte timestamptz := (select max(app.material_salida(c)) from public.cirugias c
                           where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada');
  p public.estancias := e;
  s jsonb;
  m jsonb := app.material_de_estancia(e);
  d jsonb;
  v_previos text;
begin
  -- También a quien ingresó sin protocolo se le dice lo que falta para operarse.
  p.requiere_protocolo := true;
  s := app.semaforo_prequirurgico(p);
  if (s #>> '{urgencia,en}')::timestamptz <= v_corte then
    s := (s - 'urgencia') || jsonb_build_object('motivos', s #> '{urgencia,omitidos}');
  end if;
  d := app.protocolo_detalle(p, s, app.protocolo_labs_abiertos(e));
  if not exists (select from jsonb_array_elements(d) x where x ->> 'clave' in ('falta_vpo', 'falta_vpa', 'vpo_no_apto', 'vpa_no_apto'))
     and not exists (select from public.valoraciones v
                      where v.estancia_id = e.id and v.servicio_id = e.servicio_id and v.anulado_en is null
                        and (v_corte is null or v.creado_en > v_corte and v.fecha >= (v_corte at time zone app.zona_horaria_servicio(e.servicio_id))::date)) then
    d := d || '[{"clave": "sin_valoracion", "nivel": "amarillo", "texto": "No hay valoración para esta cirugía"}]'::jsonb;
  end if;
  if not exists (select from jsonb_array_elements(d) x
                  where x ->> 'clave' in ('labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'labs_vencidos')) then
    select string_agg(x.nombre, ', ' order by x.o) into v_previos
      from (values (1, 'hb', 'Hb'), (2, 'tp', 'TP'), (3, 'plaquetas', 'plaquetas')) x (o, clave, nombre)
     where (app.censo_labs_vigentes(e.id) -> x.clave ->> 'tomado_en')::timestamptz <= v_corte;
    if v_previos is not null then
      d := d || jsonb_build_object('clave', 'labs_de_antes', 'nivel', 'amarillo', 'texto', 'Laboratorios de antes de la última cirugía: ' || v_previos);
    end if;
  end if;
  -- El juicio solo cuenta la valoración de otra especialidad antes de programar (1507); aquí se dice siempre, una vez.
  if not d @> '[{"clave": "falta_valoracion"}]' then
    d := d || app.valoraciones_que_faltan(e);
  end if;
  d := (app.protocolo_graves_de(e, s) -> 'sin_cubrir') || d
       || case when (m ->> 'solicitado')::boolean then '[]'::jsonb
               when (m ->> 'requiere')::boolean or (m ->> 'respuesta')::boolean
               then '[{"clave": "material", "nivel": "amarillo", "texto": "Falta elegir el material"}]'::jsonb
               -- Lo contestado para una cirugía ya hecha no cuenta (app.material_desde).
               when not (m ->> 'contestado')::boolean
               then '[{"clave": "material_sin_contestar", "nivel": "amarillo", "texto": "Falta decir si lleva material"}]'::jsonb
               else '[]'::jsonb end;
  return coalesce((select jsonb_agg(f order by o) from jsonb_array_elements(d) with ordinality x (f, o)
                    where f ->> 'clave' <> 'estado'),
                  -- Todo lo que la base revisa está: lo único que falta es ese paso.
                  '[{"clave": "sin_listo", "nivel": "amarillo", "texto": "No está «Listo para programar» en Piso"}]'::jsonb);
end $$;

-- Lo que no deja programarlo así ({clave, texto}), o nulo.
create function app.programar_directo_impide(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  d jsonb := app.protocolo_detenciones(e);
  g jsonb;
begin
  if exists (select from public.cirugias c where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'programada') then
    return jsonb_build_object('clave', 'programado', 'texto',
      case when exists (select from public.cirugias c where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'programada'
                                                       and c.origen = 'urgencia')
           then 'Ya tiene una urgencia sin cerrar en Quirófano' else 'Ya tiene una cirugía programada' end);
  end if;
  if e.grave then
    return jsonb_build_object('clave', 'grave', 'texto', 'Está grave: su cirugía se pide como urgencia');
  end if;
  if jsonb_array_length(d) > 0 then
    return jsonb_build_object('clave', 'detenido', 'texto',
                              'Algo lo detiene: ' || (select string_agg(x ->> 'texto', '; ') from jsonb_array_elements(d) x));
  end if;
  if e.estado = 'listo_para_programar' then
    return jsonb_build_object('clave', 'listo', 'texto', 'No le falta nada: ya está para programar');
  end if;
  if e.requiere_protocolo and e.estado = 'recien_ingresado' then
    g := app.protocolo_graves_de(e, app.semaforo_prequirurgico(e)) -> 'sin_cubrir';
    if jsonb_array_length(g) > 0 then
      return jsonb_build_object('clave', 'labs_alterados', 'texto', (select string_agg(x ->> 'texto', '; ') from jsonb_array_elements(g) x));
    end if;
  end if;
  return null;
end $$;

-- Quién puede: los mismos de 0641.
create function app.puede_programar_directo() returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(app.es_jefe(), false) or exists (
    select from public.personal p where p.id = app.personal_actual() and p.servicio_id = app.servicio_id() and p.tipo in ('medico_base', 'jefe'))
$$;

-- La advertencia: qué falta, qué no deja y si ya está puesta.
create function app.programar_directo_ver(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
begin
  select * into e from public.estancias x
   where x.id = p_estancia and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  return jsonb_build_object('puede', app.puede_programar_directo(), 'faltan', app.programar_directo_faltas(e),
                            'impide', app.programar_directo_impide(e), 'vigente', app.programar_directo_vigente(e));
end $$;

-- ── 3. Ponerla y deshacerla ────────────────────────────────────────────────────
create function app.fn_programar_directo(p_estancia uuid, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  x public.programaciones_directas;
  v_impide jsonb;
begin
  if not app.puede_programar_directo() then
    raise exception 'Solo el jefe y los médicos de base programan sin protocolo' using errcode = '42501', hint = 'solo_jefe_o_base';
  end if;
  select * into e from public.estancias s
   where s.id = p_estancia and s.servicio_id = v_servicio and s.egreso_en is null and s.invalidada_en is null for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if p_clave is not null then
    select * into x from public.programaciones_directas d where d.servicio_id = v_servicio and d.clave_idempotencia = p_clave;
    if x.id is not null then
      if x.estancia_id <> e.id then
        raise exception 'Esa clave ya se usó con otros datos' using errcode = '22023', hint = 'clave_usada';
      end if;
      return jsonb_build_object('id', x.id, 'repetido', true, 'estado', e.estado);
    end if;
  end if;
  v_impide := app.programar_directo_impide(e);
  if v_impide is not null then
    raise exception '%', v_impide ->> 'texto' using errcode = 'P0001', hint = v_impide ->> 'clave';
  end if;
  select * into x from public.programaciones_directas d
   where d.servicio_id = v_servicio and d.estancia_id = e.id and d.deshecha_en is null and d.terminada_en is null;
  if x.id is not null then
    return jsonb_build_object('id', x.id, 'repetido', true, 'estado', e.estado);
  end if;
  insert into public.programaciones_directas (unidad_id, servicio_id, estancia_id, faltaba, puesta_por, clave_idempotencia)
  values (e.unidad_id, v_servicio, e.id, app.programar_directo_faltas(e), app.personal_actual(), p_clave)
  returning * into x;
  return jsonb_build_object('id', x.id, 'repetido', false, 'estado', e.estado);
end $$;
comment on function app.fn_programar_directo(uuid, uuid) is
  'guardado: solo agrega; con una ya abierta devuelve esa y no la cambia. «Programar sin protocolo quirúrgico» (1509)';

create function app.fn_deshacer_programar_directo(p_directa uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  x public.programaciones_directas;
begin
  select * into x from public.programaciones_directas d where d.id = p_directa and d.servicio_id = v_servicio for update;
  if x.id is null then
    raise exception 'No existe en este servicio' using errcode = 'P0002';
  end if;
  if x.puesta_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien lo puso o el jefe lo deshace' using errcode = '42501';
  end if;
  if x.deshecha_en is not null then
    return jsonb_build_object('id', x.id, 'repetido', true);
  end if;
  if x.terminada_en is not null or exists (select from public.cirugias c where c.estancia_id = x.estancia_id and c.servicio_id = v_servicio
                                                                          and c.estado = 'programada') then
    raise exception 'Ya se programó: el día se cambia o se quita en Quirófano' using errcode = 'P0001', hint = 'programado';
  end if;
  update public.programaciones_directas d set deshecha_en = now(), deshecha_por = app.personal_actual()
   where d.id = x.id and d.servicio_id = v_servicio;
  return jsonb_build_object('id', x.id, 'repetido', false);
end $$;
comment on function app.fn_deshacer_programar_directo(uuid) is
  'guardado: deshace solo la que se veía (p_directa); si ya se programó, lo dice y no cambia nada (1509)';

-- ── 4. Termina con su cirugía ──────────────────────────────────────────────────
-- Una urgencia aparte no la termina: la que se pidió sigue por hacerse.
create function app.programacion_directa_terminar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.programaciones_directas d set terminada_en = now(), cirugia_id = new.id
   where d.servicio_id = new.servicio_id and d.estancia_id = new.estancia_id and d.deshecha_en is null and d.terminada_en is null;
  return null;
end $$;
revoke all on function app.programacion_directa_terminar() from public, anon, authenticated, service_role;
create trigger programacion_directa after update of estado on public.cirugias
  for each row when (old.estado is distinct from new.estado and new.estado in ('realizada', 'cancelada')
                     and new.origen <> 'urgencia' and new.estancia_id is not null)
  execute function app.programacion_directa_terminar();

-- ── 5. El censo la dice, y se ve al momento ────────────────────────────────────
-- Cada una parte de su versión vigente. Si el texto que cambia ya no está, o está dos veces, la migración se detiene.
do $$
declare
  c record;
  v text;
begin
  for c in select * from (values
    ('censo_filas', $v$'operado', app.estancia_operada(e))$v$,
     $n$'operado', app.estancia_operada(e), 'programar_directo', app.programar_directo_vigente(e))$n$),
    ('en_vivo_version', $v$from public.protocolo_excepciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),$v$,
     $n$from public.protocolo_excepciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.programaciones_directas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),$n$)) as t (nombre, viejo, nuevo)
  loop
    select pg_get_functiondef(p.oid) into strict v from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = c.nombre;
    if (length(v) - length(replace(v, c.viejo, ''))) / length(c.viejo) <> 1 then
      raise exception 'app.% cambió: revisa 1509', c.nombre;
    end if;
    execute replace(v, c.viejo, c.nuevo);
  end loop;
end $$;

-- ── Permisos ───────────────────────────────────────────────────────────────────
revoke all on function app.programar_directo_vigente(public.estancias), app.programar_directo_faltas(public.estancias),
  app.programar_directo_impide(public.estancias), app.puede_programar_directo(), app.programar_directo_ver(uuid),
  app.fn_programar_directo(uuid, uuid), app.fn_deshacer_programar_directo(uuid) from public, anon, authenticated, service_role;
-- El censo se lee con los permisos de quien mira.
grant execute on function app.programar_directo_vigente(public.estancias), app.programar_directo_ver(uuid),
  app.fn_programar_directo(uuid, uuid), app.fn_deshacer_programar_directo(uuid) to authenticated;
