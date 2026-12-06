-- 0607 · Camino 2: «Programar sin protocolo / de urgencia», la ÚNICA salida de lo que detiene el
-- camino normal (falta o vence algo del protocolo, VPO/VPA «no apto», paciente grave).
-- Origen: docs/especificacion/origen/fallas-de-fondo-6-dic.md, decisión 3. Ángel: «debe de haber
-- una forma de programar sin protocolo completo, en casos excepcionales, evidentemente con un aviso
-- de que al paciente le hacen falta cosas… la excepción la pueden usar el jefe y los médicos de
-- base, y el motivo sí obligatorio»; «no puede haber ningún candado» sin salida, pero los candados
-- del camino normal NO se liberan.
--
--  · public.protocolo_excepciones: una fila por excepción (quién, cuándo, motivo, qué faltaba al
--    ponerla). Vigente = sin deshacer y sin terminar; una vigente por estancia. Se deshace (quien la
--    puso o el jefe) o termina sola cuando el protocolo se completa. Nunca se borra.
--  · app.protocolo_excepcion_vigente(e): LA puerta. La excepción vigente o, si no hay, la «urgencia
--    aceptada» de 0467 («Se opera aceptando el riesgo», vigente) leída como excepción con motivo
--    Urgencia: los casos existentes migran POR REGLA, sin tocar pacientes (su quién, cuándo y nota
--    salen de su decisión; se deshacen anulando esa decisión, como hoy).
--  · app.protocolo_juicio: con la puerta abierta, lo que falta del protocolo deja de detener el paso
--    (queda «Listo para programar») y viaja en `sin_protocolo_completo` (motivo, quién, cuándo y la
--    lista de lo que falta, de la misma fuente). Lo que detiene a «Programar» (piel o infección,
--    otro) sigue deteniendo: es una decisión explícita aparte. app.protocolo_de (el «Programar»)
--    usa la misma regla: estado y «Programar» no se separan.
--  · app.fn_programar_sin_protocolo / app.fn_deshacer_sin_protocolo: jefe y médicos de base
--    (comprobado aquí, desde la sesión); motivo obligatorio (urgencia · indicacion · sin_especialista
--    · otro con texto). Auditoría por la tabla (auditoria.activar).
--  · app.recalcular_estado termina la excepción cuando ya no falta nada (la marca se va sola).
--
-- Varias unidades: unidad y servicio obligatorios con llaves compuestas; RLS forzado por
-- app.servicio_id(); el servicio sale de la sesión (app.exigir_captura) en la primera línea de
-- cada función de escritura. Sin escritura directa ni delete.

-- ── 1. Tabla ───────────────────────────────────────────────────────────────────
create table public.protocolo_excepciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  motivo text not null check (motivo in ('urgencia', 'indicacion', 'sin_especialista', 'otro')),
  nota text check (nota is null or length(trim(nota)) between 1 and 300),
  -- Lo que faltaba al ponerla ({clave, nivel, texto}), de app.protocolo_juicio.
  faltaba jsonb not null check (jsonb_typeof(faltaba) = 'array' and jsonb_array_length(faltaba) > 0),
  puesta_por uuid not null,
  puesta_en timestamptz not null default now(),
  deshecha_en timestamptz,
  deshecha_por uuid,
  terminada_en timestamptz,
  terminada_nota text check (terminada_nota is null or length(trim(terminada_nota)) between 1 and 120),
  clave_idempotencia uuid,
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (puesta_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (deshecha_por, servicio_id) references public.personal (id, servicio_id),
  constraint protocolo_excepciones_id_servicio unique (id, servicio_id),
  check (motivo <> 'otro' or nota is not null),
  check ((deshecha_en is null) = (deshecha_por is null)),
  check (deshecha_en is null or terminada_en is null)
);
comment on table public.protocolo_excepciones is
  'Camino 2 (0607): programar sin protocolo completo. Quién, cuándo, motivo y qué faltaba. Vigente = sin deshacer ni terminar; termina sola al completarse el protocolo.';
create unique index protocolo_excepciones_vigente on public.protocolo_excepciones (servicio_id, estancia_id)
  where deshecha_en is null and terminada_en is null;
create unique index protocolo_excepciones_clave on public.protocolo_excepciones (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;

create trigger tocar before update on public.protocolo_excepciones
  for each row execute function app.tocar_fila();

-- Fija: solo se deshace o se termina, una vez.
create or replace function app.protocolo_excepcion_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  libres constant text[] := array['deshecha_en', 'deshecha_por', 'terminada_en', 'terminada_nota', 'version',
                                  'actualizado_en'];
begin
  if (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres)
     or old.deshecha_en is not null or old.terminada_en is not null then
    raise exception 'Una excepción del protocolo no se edita: se deshace' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.protocolo_excepcion_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.protocolo_excepciones
  for each row execute function app.protocolo_excepcion_fija();

alter table public.protocolo_excepciones enable row level security;
alter table public.protocolo_excepciones force row level security;
revoke all on public.protocolo_excepciones from anon, authenticated, service_role;
grant select on public.protocolo_excepciones to authenticated;
create policy protocolo_excepciones_leer on public.protocolo_excepciones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.protocolo_excepciones', '{version}');

-- ── 2. La puerta ───────────────────────────────────────────────────────────────
-- Etiqueta del motivo (la misma que la app).
create or replace function app.motivo_sin_protocolo_texto(p_motivo text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case p_motivo
    when 'urgencia' then 'Urgencia'
    when 'indicacion' then 'Indicación de la dirección o del servicio'
    when 'sin_especialista' then 'No hay especialista en la unidad'
    else 'Otro' end
$$;

-- La excepción vigente de la estancia (o la urgencia aceptada de 0467, leída igual). Lectura: la
-- estancia ya llegó leída con RLS; busca dentro de su servicio.
create or replace function app.protocolo_excepcion_vigente(e public.estancias) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x public.protocolo_excepciones;
  u jsonb;
begin
  select * into x from public.protocolo_excepciones p
   where p.estancia_id = e.id and p.servicio_id = e.servicio_id
     and p.deshecha_en is null and p.terminada_en is null;
  if x.id is not null then
    return jsonb_build_object(
      'origen', 'excepcion', 'id', x.id, 'motivo', x.motivo,
      'motivo_texto', app.motivo_sin_protocolo_texto(x.motivo), 'nota', x.nota, 'en', x.puesta_en,
      'por', (select p.nombre_completo from public.personal p where p.id = x.puesta_por and p.servicio_id = e.servicio_id),
      'puede_deshacer', x.puesta_por = app.personal_actual() or app.es_jefe());
  end if;
  u := app.urgencia_de(e.id);
  if u is not null then
    return jsonb_build_object(
      'origen', 'urgencia_aceptada', 'id', u ->> 'decision_id', 'motivo', 'urgencia',
      'motivo_texto', 'Urgencia · se opera aceptando el riesgo', 'nota', u ->> 'nota', 'en', u -> 'en',
      'por', u ->> 'por', 'puede_deshacer', false);
  end if;
  return null;
end $$;

-- ── 3. El juez y «Programar» con la puerta ────────────────────────────────────
-- Lo que falta del protocolo (sin el estado puesto a mano, que no es del protocolo).
create or replace function app.protocolo_faltas_de(d jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(m order by o), '[]'::jsonb)
    from jsonb_array_elements(d) with ordinality x (m, o) where m ->> 'clave' <> 'estado'
$$;

create or replace function app.protocolo_juicio(e public.estancias, p_semaforo jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  d jsonb;
  faltan jsonb;
  ex jsonb;
begin
  if e.requiere_protocolo is false then
    -- Sin protocolo: no hay «Programar»; el estado lo fija «Sin protocolo» (en evolución, a mano).
    -- Si algo lo dejó en recién ingresado o listo, manda el semáforo sin sus avisos, como antes.
    return jsonb_build_object('listo', not exists (
                                select from jsonb_array_elements(coalesce(p_semaforo -> 'motivos', '[]'::jsonb)) m
                                 where not app.protocolo_es_aviso(m ->> 'clave')),
                              'requiere', false,
                              'motivos', app.protocolo_detalle(e, p_semaforo, '{}'),
                              'avisos', app.protocolo_avisos(p_semaforo));
  end if;
  d := app.protocolo_detalle(e, p_semaforo, app.protocolo_labs_abiertos(e));
  faltan := app.protocolo_faltas_de(d);
  ex := case when jsonb_array_length(faltan) > 0 then app.protocolo_excepcion_vigente(e) end;
  if ex is not null then
    -- Camino 2: lo que falta ya no detiene el paso; se dice aparte, con la misma lista.
    d := (select coalesce(jsonb_agg(m order by o), '[]'::jsonb)
            from jsonb_array_elements(d) with ordinality x (m, o) where m ->> 'clave' = 'estado');
  end if;
  d := d || app.protocolo_detenciones(e);
  return jsonb_build_object('listo', jsonb_array_length(d) = 0, 'requiere', true, 'motivos', d,
                            'avisos', app.protocolo_avisos(p_semaforo))
         || case when ex is not null
                 then jsonb_build_object('sin_protocolo_completo', ex || jsonb_build_object('faltan', faltan))
                 else '{}'::jsonb end;
end $$;
comment on function app.protocolo_juicio(public.estancias, jsonb) is
  'El juez del protocolo (0606, 0607): listo ⇔ sin motivos (lo que falta, «no apto», grave, laboratorios por recabar, lo que detiene a «Programar»). Las analíticas fuera de rango van en avisos. Con la excepción vigente (camino 2), lo que falta va en sin_protocolo_completo y no detiene.';

create or replace function app.protocolo_de(e public.estancias, p_semaforo jsonb, p_labs_abiertos text[])
returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  d jsonb := app.protocolo_detalle(e, p_semaforo, p_labs_abiertos);
begin
  -- Camino 2 (0607): con la excepción vigente, lo que falta no detiene a «Programar» (sí el estado).
  if e.requiere_protocolo and jsonb_array_length(app.protocolo_faltas_de(d)) > 0
     and app.protocolo_excepcion_vigente(e) is not null then
    d := (select coalesce(jsonb_agg(m order by o), '[]'::jsonb)
            from jsonb_array_elements(d) with ordinality x (m, o) where m ->> 'clave' = 'estado');
  end if;
  return jsonb_build_object(
    'cumple', jsonb_array_length(d) = 0,
    'motivos', coalesce((select jsonb_agg(x ->> 'texto' order by o) from jsonb_array_elements(d) with ordinality y (x, o)),
                        '[]'::jsonb));
end $$;

-- La excepción termina sola cuando ya no falta nada (la marca se va; si después vuelve a faltar
-- algo, el camino normal se detiene otra vez y hace falta otra excepción).
create or replace function app.protocolo_excepcion_terminar(p_estancia uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
begin
  select * into e from public.estancias where id = p_estancia;
  if e.id is null or not exists (select from public.protocolo_excepciones x
                                  where x.estancia_id = e.id and x.servicio_id = e.servicio_id
                                    and x.deshecha_en is null and x.terminada_en is null) then
    return;
  end if;
  if jsonb_array_length(app.protocolo_faltas_de(app.protocolo_detalle(e, app.semaforo_prequirurgico(e),
                                                                      app.protocolo_labs_abiertos(e)))) = 0 then
    update public.protocolo_excepciones
       set terminada_en = now(), terminada_nota = 'Se completó el protocolo'
     where estancia_id = e.id and servicio_id = e.servicio_id and deshecha_en is null and terminada_en is null;
  end if;
end $$;

-- recalcular_estado: termina la excepción antes de sincronizar (la marca se va sola).
do $$
declare
  d text := pg_get_functiondef('app.recalcular_estado(uuid)'::regprocedure);
  viejo text := $v$  perform app.protocolo_vpa_abierta(e.id);$v$;
  nuevo text := $v$  perform app.protocolo_vpa_abierta(e.id);
  -- 0607: el camino 2 termina solo cuando ya no falta nada.
  perform app.protocolo_excepcion_terminar(e.id);$v$;
begin
  if position(viejo in d) = 0 then
    raise exception '0607: app.recalcular_estado cambió; revisa el parche';
  end if;
  execute replace(d, viejo, nuevo);
end $$;

-- ── 4. Escritura ───────────────────────────────────────────────────────────────
create or replace function app.fn_programar_sin_protocolo(p_estancia uuid, p_motivo text, p_nota text default null,
                                                          p_clave_idempotencia uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_quien uuid := app.personal_actual();
  e public.estancias;
  x public.protocolo_excepciones;
  j jsonb;
  faltan jsonb;
  nota text := nullif(trim(coalesce(p_nota, '')), '');
begin
  if not app.es_jefe() and not exists (select from public.personal p
                                        where p.id = v_quien and p.servicio_id = v_servicio
                                          and p.tipo in ('medico_base', 'jefe')) then
    raise exception 'Solo el jefe y los médicos de base programan sin protocolo completo'
      using errcode = '42501', hint = 'solo_jefe_o_base';
  end if;
  if p_clave_idempotencia is not null then
    select * into x from public.protocolo_excepciones
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
    if x.id is not null then
      return jsonb_build_object('excepcion_id', x.id, 'repetido', true,
                                'estado', (select estado from public.estancias where id = x.estancia_id));
    end if;
  end if;
  if p_motivo is null or p_motivo not in ('urgencia', 'indicacion', 'sin_especialista', 'otro') then
    raise exception 'Elige el motivo' using errcode = '22023', hint = 'motivo';
  end if;
  if p_motivo = 'otro' and nota is null then
    raise exception 'Escribe el motivo' using errcode = '22023', hint = 'motivo';
  end if;
  if length(coalesce(nota, '')) > 300 then
    raise exception 'El motivo es muy largo (300 letras como máximo)' using errcode = '22023';
  end if;
  select * into e from public.estancias
   where id = p_estancia and servicio_id = v_servicio and egreso_en is null and invalidada_en is null
   for update;
  if e.id is null then
    raise exception 'No está en el censo de este servicio' using errcode = '42501';
  end if;
  if not e.requiere_protocolo or e.estado not in ('recien_ingresado', 'listo_para_programar') then
    raise exception 'Solo para quien está en «Completar protocolo»' using errcode = '22023';
  end if;
  if exists (select from public.protocolo_excepciones p
              where p.estancia_id = e.id and p.servicio_id = v_servicio
                and p.deshecha_en is null and p.terminada_en is null) then
    raise exception 'Ya está marcado «Sin protocolo completo»' using errcode = '22023';
  end if;
  j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
  faltan := app.protocolo_faltas_de(app.protocolo_detalle(e, app.semaforo_prequirurgico(e),
                                                          app.protocolo_labs_abiertos(e)));
  if jsonb_array_length(faltan) = 0 then
    raise exception 'No le falta nada del protocolo: sigue el camino normal' using errcode = '22023';
  end if;
  insert into public.protocolo_excepciones (unidad_id, servicio_id, estancia_id, motivo, nota, faltaba, puesta_por,
                                            clave_idempotencia)
  values (e.unidad_id, v_servicio, e.id, p_motivo, nota, faltan, v_quien, p_clave_idempotencia)
  returning * into x;
  return jsonb_build_object('excepcion_id', x.id, 'repetido', false, 'faltaba', faltan,
                            'estado', app.recalcular_estado(e.id));
end $$;

create or replace function app.fn_deshacer_sin_protocolo(p_excepcion uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  x public.protocolo_excepciones;
begin
  select * into x from public.protocolo_excepciones
   where id = p_excepcion and servicio_id = v_servicio for update;
  if x.id is null then
    raise exception 'No existe en este servicio' using errcode = '42501';
  end if;
  if x.puesta_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien la puso o el jefe la deshace' using errcode = '42501';
  end if;
  if x.deshecha_en is not null or x.terminada_en is not null then
    return jsonb_build_object('excepcion_id', x.id, 'repetido', true,
                              'estado', (select estado from public.estancias where id = x.estancia_id));
  end if;
  update public.protocolo_excepciones set deshecha_en = now(), deshecha_por = app.personal_actual()
   where id = x.id;
  return jsonb_build_object('excepcion_id', x.id, 'repetido', false, 'estado', app.recalcular_estado(x.estancia_id));
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['app.motivo_sin_protocolo_texto(text)',
                           'app.protocolo_excepcion_vigente(public.estancias)',
                           'app.protocolo_faltas_de(jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach f in array array['app.fn_programar_sin_protocolo(uuid, text, text, uuid)',
                           'app.fn_deshacer_sin_protocolo(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  execute 'revoke all on function app.protocolo_excepcion_terminar(uuid) from public, anon, authenticated, service_role';
end $$;
