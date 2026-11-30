-- "Programar cirugía" automático y condicionado (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-
-- labs-programar.md, sección 3 y el criterio del orquestador al final).
--
-- El pendiente 'programar_cirugia' (uno abierto por estancia: índice pendientes_uno_abierto):
--   · NACE solo cuando el paciente cumple (app.protocolo_para_programar): requiere protocolo,
--     está en "recién ingresado" o "listo para programar", semáforo prequirúrgico en verde
--     (Hb, TP y plaquetas en rango; glucosa/TSH cuando aplican; ECG, radiografía de la lesión,
--     tele de tórax, VPO y VPA hechos y sin "no apto"; no grave), sin pendientes de laboratorio
--     abiertos y con laboratorios vigentes (vigencia_labs_dias, 30 por omisión, configurable por
--     servicio); y sin cirugía programada. Su antigüedad es su nacimiento (nacio_en, 0141): si
--     vuelve a nacer tras cerrarse sin que el paciente se operara, se encadena al anterior y lo
--     hereda (0143: no hay vía para reiniciar la antigüedad de algo que sigue sin hacerse). Sus
--     faltantes y su historial se ligan a la raíz del linaje (coalesce(nacio_de, id)).
--   · SE CIERRA SOLO al programarse: estado "programado" (app.fn_preparar_cirugia), una cirugía
--     de la estancia en estado "programada", o una realizada después de que nació. Si deja de
--     requerir protocolo se cancela ("no aplica"). Nunca se borra.
--   · Mientras está abierto tiene una condición en datos: "listo" o "condicionado". Pasa a
--     condicionado (a) solo, si una condición deja de cumplirse (p. ej. vencen los labs, aparece
--     un pendiente de protocolo, se marca grave), con esos motivos; o (b) a mano, cuando al abrirlo
--     se contesta "No" a "¿El protocolo está completo y el paciente es apto?" y se elige qué hizo
--     falta: cada faltante nace como pendiente propio (con su antigüedad) ligado por
--     datos.programar_id. Vuelve SOLO a "listo" cuando se cumplen las condiciones y no queda
--     ningún faltante abierto; entonces vuelve a preguntar (se borra la confirmación).
--   · "Sí" (fn_confirmar_programar) deja la confirmación: queda "Listo para programar" visible
--     para el jefe. La programación en calendario llega con el bloque de Quirófano.
-- public.programar_eventos: historial de solo inserción (nace, condicionado, listo, confirmado,
-- deshecho, cerrado) con faltantes, quién lo pidió y motivos: cuántas veces y por qué.
--
-- Sincronización: app.sincronizar_programar(estancia) es idempotente. Se llama al recalcular el
-- estado (labs, valoraciones, pendientes), al cambiar estado/protocolo/grave de la estancia, al
-- cambiar una cirugía y al cerrarse o reabrirse un faltante; y cada hora con pg_cron para lo que
-- vence con el reloj (laboratorios).

-- Vigencia de los laboratorios prequirúrgicos (días), configurable por servicio como las demás
-- cifras del censo (banderas.censo.vigencia_labs_dias). Se agrega a los valores de fábrica sobre la
-- definición vigente (app.config_censo solo acepta llaves que existan ahí).
do $$
declare
  def text := pg_get_functiondef('app.censo_valores_de_fabrica()'::regprocedure);
  nueva text;
begin
  if position('vigencia_labs_dias' in def) > 0 then
    return;
  end if;
  nueva := regexp_replace(def, 'jsonb_build_object\(', 'jsonb_build_object(''vigencia_labs_dias'', 30, ');
  if nueva = def then
    raise exception 'app.censo_valores_de_fabrica cambió: revisa dónde agregar vigencia_labs_dias';
  end if;
  execute nueva;
end $$;

-- ── Condiciones ────────────────────────────────────────────────────────────────
create or replace function app.protocolo_para_programar(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  dias integer := greatest(coalesce((cfg ->> 'vigencia_labs_dias')::integer, 30), 1);
  labs jsonb := app.censo_labs_vigentes(e.id);
  motivos text[] := '{}';
  m jsonb;
  t text;
  viejo timestamptz;
begin
  if not e.requiere_protocolo then
    return jsonb_build_object('cumple', false, 'motivos', jsonb_build_array('No requiere protocolo prequirúrgico'));
  end if;
  if e.estado not in ('recien_ingresado', 'listo_para_programar') then
    motivos := motivos || case e.estado
      when 'en_evolucion' then 'En evolución' || coalesce(': ' || nullif(trim(e.estado_motivo), ''), '')
      when 'programado' then 'Ya está programado'
      else 'Ya no está en protocolo (' || replace(e.estado::text, '_', ' ') || ')' end;
  end if;
  for m in select * from jsonb_array_elements(app.semaforo_prequirurgico(e) -> 'motivos') loop
    motivos := motivos || (m ->> 'texto');
  end loop;
  for t in select distinct x.tipo::text from public.pendientes x
            where x.estancia_id = e.id and x.estado = 'abierto'
              and x.tipo in ('labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'tomar_tsh')
            order by 1 loop
    motivos := motivos || case t
      when 'labs_prequirurgicos' then 'Faltan laboratorios prequirúrgicos'
      when 'labs_tomados' then 'Falta el resultado de laboratorios'
      when 'actualizar_labs' then 'Faltan laboratorios actualizados'
      else 'Falta TSH' end;
  end loop;
  select min((labs -> k ->> 'tomado_en')::timestamptz) into viejo
    from unnest(array['hb', 'tp', 'plaquetas']
                || case when 'diabetes' = any (e.comorbilidades) then array['glucosa'] else '{}'::text[] end
                || case when 'tiroides' = any (e.comorbilidades) then array['tsh'] else '{}'::text[] end) k
   where jsonb_typeof(labs -> k) = 'object';
  if viejo is not null and viejo < now() - make_interval(days => dias) then
    motivos := motivos || format('Laboratorios vencidos (más de %s días)', dias);
  end if;
  return jsonb_build_object('cumple', cardinality(motivos) = 0, 'motivos', to_jsonb(motivos));
end $$;

-- ¿Ya se programó (o se operó después de nacer el pendiente)?
create or replace function app.programar_hecho(e public.estancias, desde timestamptz) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select e.estado = 'programado'
      or exists (select from public.cirugias c
                  where c.estancia_id = e.id
                    and (c.estado = 'programada'
                         or (c.estado = 'realizada'
                             and coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) >= desde)))
$$;

-- ── Historial ──────────────────────────────────────────────────────────────────
create table public.programar_eventos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  pendiente_id uuid not null references public.pendientes (id),
  secuencia bigint generated always as identity,
  tipo text not null check (tipo in ('nace', 'condicionado', 'listo', 'confirmado', 'deshecho', 'cerrado')),
  origen text not null check (origen in ('automatico', 'manual')),
  faltantes text[] not null default '{}'
    check (faltantes <@ array['mas_laboratorios', 'valoracion_otro_servicio', 'control_metabolico',
                              'suspender_anticoagulante', 'material', 'tiempo_quirurgico',
                              'piel_infeccion', 'otro']),
  otro_texto text check (length(trim(otro_texto)) between 1 and 200),
  pidio text check (pidio in ('anestesiologia', 'medicina_interna', 'cirujano', 'otro')),
  pidio_otro text check (length(trim(pidio_otro)) between 1 and 100),
  motivos text[] not null default '{}',
  pendientes_creados uuid[] not null default '{}',
  deshace_id uuid references public.programar_eventos (id),
  creado_en timestamptz not null default now(),
  creado_por uuid,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  check ((tipo = 'deshecho') = (deshace_id is not null)),
  check (tipo = 'condicionado' and origen = 'manual' or cardinality(faltantes) = 0),
  check ('otro' <> all (faltantes) or otro_texto is not null)
);
create index programar_eventos_pendiente on public.programar_eventos (pendiente_id, secuencia);
create unique index programar_eventos_un_deshecho on public.programar_eventos (deshace_id) where deshace_id is not null;

create trigger inmutable before update or delete on public.programar_eventos
  for each row execute function app.impedir_cambios();

alter table public.programar_eventos enable row level security;
alter table public.programar_eventos force row level security;
revoke all on public.programar_eventos from anon, authenticated;
revoke delete, truncate on public.programar_eventos from service_role;
grant select on public.programar_eventos to authenticated;
create policy programar_eventos_leer on public.programar_eventos for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.programar_eventos');

create or replace function app.programar_evento(p public.pendientes, tipo text, origen text,
                                                motivos text[] default '{}') returns uuid
language sql set search_path = pg_catalog, public, pg_temp as $$
  insert into public.programar_eventos (unidad_id, servicio_id, estancia_id, pendiente_id, tipo, origen, motivos,
                                        creado_por)
  values (p.unidad_id, p.servicio_id, p.estancia_id, p.id, tipo, origen, coalesce(motivos, '{}'),
          app.personal_actual())
  returning id
$$;

-- ── Sincronización (idempotente) ───────────────────────────────────────────────
create or replace function app.sincronizar_programar(estancia uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  p public.pendientes;
  a public.pendientes;
  r jsonb;
  faltan boolean;
  nueva text;
  vieja text;
  motivos text[];
begin
  select * into e from public.estancias x where x.id = sincronizar_programar.estancia;
  if e.id is null or e.egreso_en is not null or e.invalidada_en is not null then
    return;
  end if;
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.tipo = 'programar_cirugia' and x.estado = 'abierto' for update;

  if app.programar_hecho(e, coalesce(p.creado_en, now())) then
    if p.id is not null then
      update public.pendientes
         set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
             cierre_nota = 'Cirugía programada'
       where id = p.id;
      perform app.programar_evento(p, 'cerrado', 'automatico', array['Cirugía programada']);
    end if;
    return;
  end if;
  if p.id is not null and not e.requiere_protocolo then
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'no_aplica',
           cierre_nota = 'Ya no requiere protocolo prequirúrgico'
     where id = p.id;
    perform app.programar_evento(p, 'cerrado', 'automatico', array['Ya no requiere protocolo prequirúrgico']);
    return;
  end if;

  r := app.protocolo_para_programar(e);
  motivos := array(select jsonb_array_elements_text(r -> 'motivos'));
  if p.id is null then
    if (r ->> 'cumple')::boolean then
      -- Antigüedad sin falseo (0141/0143): si ya hubo un "Programar" que se cerró sin que el
      -- paciente se operara (dejó de requerir protocolo, se desprogramó la cirugía, se anuló…),
      -- el nuevo es el mismo pendiente que vuelve: se encadena y hereda su nacimiento.
      select * into a from public.pendientes x
       where x.estancia_id = e.id and x.tipo = 'programar_cirugia' and x.estado <> 'abierto'
         and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
       order by x.cerrado_en desc, x.id
       limit 1;
      if a.id is not null and exists (select from public.cirugias c
                                       where c.estancia_id = e.id and c.estado = 'realizada'
                                         and coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) >= a.nacio_en) then
        a := null;  -- ya se operó: un "Programar" nuevo es legítimamente nuevo (otra cirugía).
      end if;
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, anterior_id, regla_clave, datos)
      values (e.unidad_id, e.servicio_id, e.id, 'programar_cirugia',
              case when a.id is null then 'regla' else 'cadena' end::public.origen_pendiente, a.id,
              case when a.id is null then 'prog_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16) end,
              jsonb_build_object('condicion', 'listo', 'motivos', '[]'::jsonb))
      on conflict do nothing
      returning * into p;
      if p.id is not null then
        perform app.programar_evento(p, 'nace', 'automatico');
      end if;
    end if;
    return;
  end if;

  faltan := exists (select from public.pendientes x
                     where x.estancia_id = e.id and x.estado = 'abierto' and x.datos ->> 'programar_id' = coalesce(p.nacio_de, p.id)::text);
  nueva := case when (r ->> 'cumple')::boolean and not faltan then 'listo' else 'condicionado' end;
  vieja := coalesce(p.datos ->> 'condicion', 'listo');
  if nueva = vieja and to_jsonb(motivos) = coalesce(p.datos -> 'motivos', '[]'::jsonb) then
    return;
  end if;
  update public.pendientes
     set datos = datos || jsonb_build_object('condicion', nueva, 'motivos', to_jsonb(motivos))
                 || case when nueva = 'listo' and vieja = 'condicionado'
                         then jsonb_build_object('confirmado_en', null, 'confirmado_por', null) else '{}'::jsonb end
   where id = p.id;
  if nueva <> vieja then
    perform app.programar_evento(p, nueva, 'automatico', motivos);
  end if;
end $$;
revoke all on function app.sincronizar_programar(uuid) from public;

create or replace function app.sincronizar_programar_todos() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x record;
  n integer := 0;
begin
  for x in select e.id from public.estancias e
            where e.egreso_en is null and e.invalidada_en is null and e.requiere_protocolo loop
    perform app.sincronizar_programar(x.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app.sincronizar_programar_todos() from public;

-- Recalcular el estado (lo llaman labs, valoraciones y pendientes) también sincroniza "Programar".
create or replace function app.recalcular_estado(estancia uuid) returns public.estado_estancia
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  nuevo public.estado_estancia;
begin
  select * into e from public.estancias where id = recalcular_estado.estancia;
  if e.id is null or e.egreso_en is not null then
    return e.estado;
  end if;
  nuevo := app.estado_derivado(e);
  if nuevo is distinct from e.estado then
    update public.estancias set estado = nuevo where id = e.id;
  end if;
  perform app.sincronizar_programar(e.id);
  return nuevo;
end $$;

create or replace function app.programar_al_cambiar_estancia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.sincronizar_programar(new.id);
  return null;
end $$;
revoke all on function app.programar_al_cambiar_estancia() from public;
create trigger programar_al_cambiar after update of estado, requiere_protocolo, grave, estado_motivo
  on public.estancias for each row execute function app.programar_al_cambiar_estancia();

create or replace function app.programar_al_cambiar_cirugia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.estancia_id is not null then
    perform app.sincronizar_programar(new.estancia_id);
  end if;
  return null;
end $$;
revoke all on function app.programar_al_cambiar_cirugia() from public;
create trigger programar_al_cambiar after insert or update of estado, estancia_id on public.cirugias
  for each row execute function app.programar_al_cambiar_cirugia();

-- Un faltante que se cierra (o se reabre) mueve la condición.
create or replace function app.programar_al_cambiar_faltante() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.sincronizar_programar(new.estancia_id);
  return null;
end $$;
revoke all on function app.programar_al_cambiar_faltante() from public;
create trigger programar_faltante after insert or update of estado on public.pendientes
  for each row when (new.datos ? 'programar_id') execute function app.programar_al_cambiar_faltante();

-- ── Operaciones ────────────────────────────────────────────────────────────────
-- Toma el pendiente "Programar" del servicio de quien captura, con su estancia bloqueada.
create or replace function app.programar_tomar(p_pendiente uuid) returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  p public.pendientes;
begin
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio and x.tipo = 'programar_cirugia';
  if v_estancia is null then
    raise exception 'Pendiente de programar no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(v_estancia);
  perform app.sincronizar_programar(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.estado <> 'abierto' then
    raise exception 'Ya no está por programar (%)', coalesce(p.cierre_nota, p.estado::text) using errcode = 'P0001';
  end if;
  return p;
end $$;
revoke all on function app.programar_tomar(uuid) from public;

-- "¿El protocolo está completo y el paciente es apto?" → Sí.
create or replace function app.fn_confirmar_programar(p_pendiente uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.pendientes := app.programar_tomar(p_pendiente);
  v_evento uuid;
begin
  if p.datos ->> 'condicion' = 'condicionado' then
    raise exception 'Está condicionado: %',
      coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(p.datos -> 'motivos')), ', '), ''),
               'falta resolver lo que se pidió')
      using errcode = 'P0001';
  end if;
  update public.pendientes
     set datos = datos || jsonb_build_object('confirmado_en', now(), 'confirmado_por', app.personal_actual())
   where id = p.id returning * into p;
  v_evento := app.programar_evento(p, 'confirmado', 'manual');
  return jsonb_build_object('pendiente_id', p.id, 'condicion', p.datos ->> 'condicion',
                            'confirmado_en', p.datos ->> 'confirmado_en', 'evento_id', v_evento);
end $$;

-- → No: qué hizo falta (uno o varios) y, opcional, quién lo pidió. Cada faltante nace como
-- pendiente propio ligado al de programar; el de programar pasa a condicionado y no muere.
create or replace function app.fn_condicionar_programar(p_pendiente uuid, p_faltantes text[], p_otro text default null,
                                                        p_pidio text default null, p_pidio_otro text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.pendientes := app.programar_tomar(p_pendiente);
  v_faltantes text[] := array(select distinct f from unnest(coalesce(p_faltantes, '{}')) f where f is not null order by f);
  v_otro text := left(nullif(trim(p_otro), ''), 200);
  v_pidio text := nullif(trim(p_pidio), '');
  v_pidio_otro text := left(nullif(trim(p_pidio_otro), ''), 100);
  v_quien text;
  v_datos jsonb;
  v_desc text;
  v_id uuid;
  v_creados uuid[] := '{}';
  v_todos uuid[] := '{}';
  v_evento uuid;
  f text;
begin
  if cardinality(v_faltantes) = 0 then
    raise exception 'Elige qué hizo falta' using errcode = '22023';
  end if;
  if not v_faltantes <@ array['mas_laboratorios', 'valoracion_otro_servicio', 'control_metabolico',
                              'suspender_anticoagulante', 'material', 'tiempo_quirurgico', 'piel_infeccion', 'otro'] then
    raise exception 'Faltante no reconocido' using errcode = '22023';
  end if;
  if 'otro' = any (v_faltantes) and v_otro is null then
    raise exception 'Escribe qué otra cosa hizo falta' using errcode = '22023';
  end if;
  if v_pidio is not null and v_pidio not in ('anestesiologia', 'medicina_interna', 'cirujano', 'otro') then
    raise exception 'Quién lo pidió: anestesiología, medicina interna, cirujano u otro' using errcode = '22023';
  end if;
  if v_pidio is distinct from 'otro' then
    v_pidio_otro := null;
  end if;
  v_quien := case v_pidio when 'anestesiologia' then 'Anestesiología' when 'medicina_interna' then 'Medicina interna'
                          when 'cirujano' then 'el cirujano' when 'otro' then coalesce(v_pidio_otro, 'otro servicio') end;
  -- Primero la condición (así los faltantes que nacen no la cuentan como un condicionamiento automático).
  update public.pendientes
     set datos = datos || jsonb_build_object('condicion', 'condicionado', 'confirmado_en', null, 'confirmado_por', null)
   where id = p.id returning * into p;

  foreach f in array v_faltantes loop
    v_datos := jsonb_strip_nulls(jsonb_build_object('programar_id', coalesce(p.nacio_de, p.id), 'faltante', f, 'pidio', v_pidio,
                                                    'pidio_otro', v_pidio_otro));
    v_id := null;
    if f = 'mas_laboratorios' then
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, datos, creado_por, del_jefe)
      values (p.unidad_id, p.servicio_id, p.estancia_id, 'actualizar_labs', 'manual', v_datos, app.personal_actual(),
              app.es_jefe())
      on conflict do nothing
      returning id into v_id;
      if v_id is null then
        update public.pendientes set datos = datos || v_datos
         where estancia_id = p.estancia_id and tipo = 'actualizar_labs' and estado = 'abierto'
        returning id into v_id;
      else
        v_creados := v_creados || v_id;
      end if;
    else
      v_desc := left('Para programar: ' || case f
          when 'valoracion_otro_servicio' then 'valoración por otro servicio'
          when 'control_metabolico' then 'control metabólico o de presión'
          when 'suspender_anticoagulante' then 'suspender anticoagulante'
          when 'material' then 'material no disponible'
          when 'tiempo_quirurgico' then 'sin tiempo quirúrgico'
          when 'piel_infeccion' then 'condición de piel o infección'
          else v_otro end
        || coalesce(' (pidió ' || v_quien || ')', ''), 300);
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos, creado_por,
                                     del_jefe)
      values (p.unidad_id, p.servicio_id, p.estancia_id, 'otro', v_desc, 'manual', v_datos, app.personal_actual(),
              app.es_jefe())
      on conflict do nothing
      returning id into v_id;
      if v_id is null then
        update public.pendientes set datos = datos || v_datos
         where estancia_id = p.estancia_id and tipo = 'otro' and estado = 'abierto'
           and lower(trim(descripcion)) = lower(trim(v_desc))
        returning id into v_id;
      else
        v_creados := v_creados || v_id;
      end if;
    end if;
    v_todos := v_todos || v_id;
  end loop;

  insert into public.programar_eventos (unidad_id, servicio_id, estancia_id, pendiente_id, tipo, origen, faltantes,
                                        otro_texto, pidio, pidio_otro, pendientes_creados, creado_por)
  values (p.unidad_id, p.servicio_id, p.estancia_id, p.id, 'condicionado', 'manual', v_faltantes,
          case when 'otro' = any (v_faltantes) then v_otro end, v_pidio, v_pidio_otro, v_creados,
          app.personal_actual())
  returning id into v_evento;
  perform app.recalcular_estado(p.estancia_id);
  return jsonb_build_object('evento_id', v_evento, 'pendiente_id', p.id, 'condicion', 'condicionado',
                            'pendientes', to_jsonb(v_todos), 'creados', to_jsonb(v_creados));
end $$;

-- Deshacer un condicionamiento en su plazo (10 min, quien lo hizo o el jefe): los faltantes que
-- creó y siguen abiertos se cancelan; la condición se recalcula sola.
create or replace function app.fn_deshacer_condicion(p_evento uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v public.programar_eventos;
  p public.pendientes;
  d uuid;
begin
  select * into v from public.programar_eventos x where x.id = p_evento and x.servicio_id = v_servicio;
  if v.id is null or v.tipo <> 'condicionado' or v.origen <> 'manual' then
    raise exception 'Condicionamiento no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(v.estancia_id);
  select x.id into d from public.programar_eventos x where x.deshace_id = v.id;
  if d is not null then
    return jsonb_build_object('evento_id', d, 'repetido', true);
  end if;
  if v.creado_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien lo hizo (o el jefe) puede deshacerlo' using errcode = '42501';
  end if;
  if v.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; resuelve o anula los pendientes que se pidieron'
      using errcode = 'P0001';
  end if;
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'no_aplica',
         cierre_nota = 'Se deshizo: no hizo falta para programar'
   where id = any (v.pendientes_creados) and estado = 'abierto';
  select * into p from public.pendientes where id = v.pendiente_id;
  insert into public.programar_eventos (unidad_id, servicio_id, estancia_id, pendiente_id, tipo, origen, deshace_id,
                                        creado_por)
  values (v.unidad_id, v.servicio_id, v.estancia_id, v.pendiente_id, 'deshecho', 'manual', v.id, app.personal_actual())
  returning id into d;
  perform app.sincronizar_programar(v.estancia_id);
  select * into p from public.pendientes where id = v.pendiente_id;
  return jsonb_build_object('evento_id', d, 'repetido', false, 'condicion', p.datos ->> 'condicion');
end $$;

-- ¿Quien mira es quien lo hizo, o el jefe? (para ofrecer "Deshacer" en la lectura).
create or replace function app.es_mio_o_jefe(por uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(app.es_jefe(), false) or (por is not null and por = app.personal_actual())
$$;

-- ── Lectura: lo de "Programar" de una estancia (ficha, Hoy en el piso, tablero) ─
create or replace function app.programar_json(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'pendiente_id', p.id,
    -- Su nacimiento (0141): se conserva al condicionarse y al volver tras cerrarse sin operarse.
    'desde', p.nacio_en,
    'condicion', coalesce(p.datos ->> 'condicion', 'listo'),
    'motivos', coalesce(p.datos -> 'motivos', '[]'::jsonb),
    -- En vivo (lo que vence con el reloj se ve antes de la sincronización de cada hora).
    'ahora', app.protocolo_para_programar(e),
    'confirmado_en', p.datos ->> 'confirmado_en',
    'confirmado_por', (select m.nombre_completo from public.personal m
                        where m.id = (p.datos ->> 'confirmado_por')::uuid),
    'faltantes', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'descripcion', x.descripcion,
                                          'faltante', x.datos ->> 'faltante', 'creado_en', x.creado_en)
                       order by x.creado_en, x.id)
        from public.pendientes x
       where x.estancia_id = e.id and x.estado = 'abierto' and x.datos ->> 'programar_id' = coalesce(p.nacio_de, p.id)::text), '[]'::jsonb),
    'veces_condicionado', (
      select count(*) from public.programar_eventos v
       where v.pendiente_id in (select y.id from public.pendientes y
                                 where y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                   and coalesce(y.nacio_de, y.id) = coalesce(p.nacio_de, p.id))
         and v.tipo = 'condicionado'
         and not exists (select from public.programar_eventos d where d.deshace_id = v.id)),
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', v.id, 'tipo', v.tipo, 'origen', v.origen, 'faltantes', to_jsonb(v.faltantes),
               'otro_texto', v.otro_texto, 'pidio', v.pidio, 'pidio_otro', v.pidio_otro,
               'motivos', to_jsonb(v.motivos), 'creado_en', v.creado_en,
               'por', (select m.nombre_completo from public.personal m where m.id = v.creado_por),
               'deshecho', exists (select from public.programar_eventos d where d.deshace_id = v.id),
               'puede_deshacer', v.tipo = 'condicionado' and v.origen = 'manual'
                                 and v.creado_en > now() - interval '10 minutes'
                                 and not exists (select from public.programar_eventos d where d.deshace_id = v.id)
                                 and app.es_mio_o_jefe(v.creado_por))
             order by v.secuencia)
        from public.programar_eventos v
       where v.pendiente_id in (select y.id from public.pendientes y
                                 where y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                   and coalesce(y.nacio_de, y.id) = coalesce(p.nacio_de, p.id))
         and v.tipo <> 'deshecho'), '[]'::jsonb))
    from public.pendientes p
   where p.estancia_id = e.id and p.tipo = 'programar_cirugia' and p.estado = 'abierto'
$$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
revoke all on function app.protocolo_para_programar(public.estancias) from public;
grant execute on function app.protocolo_para_programar(public.estancias) to authenticated;
revoke all on function app.programar_hecho(public.estancias, timestamptz) from public;
revoke all on function app.programar_evento(public.pendientes, text, text, text[]) from public;
revoke all on function app.es_mio_o_jefe(uuid) from public;
grant execute on function app.es_mio_o_jefe(uuid) to authenticated;
revoke all on function app.programar_json(public.estancias) from public;
grant execute on function app.programar_json(public.estancias) to authenticated;
revoke all on function app.fn_confirmar_programar(uuid) from public;
grant execute on function app.fn_confirmar_programar(uuid) to authenticated;
revoke all on function app.fn_condicionar_programar(uuid, text[], text, text, text) from public;
grant execute on function app.fn_condicionar_programar(uuid, text[], text, text, text) to authenticated;
revoke all on function app.fn_deshacer_condicion(uuid) from public;
grant execute on function app.fn_deshacer_condicion(uuid) to authenticated;

-- Quien ya cumple hoy: nace su "Programar" (con la fecha de hoy; antes no existía).
do $$ begin perform app.sincronizar_programar_todos(); end $$;

-- Cada hora: lo que vence con el reloj (laboratorios) pasa a condicionado.
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa sincronizar_programar (normal en el Postgres local de pruebas)';
    return;
  end if;
  create extension if not exists pg_cron;
  if not has_function_privilege('cron.schedule(text, text, text)', 'EXECUTE') then
    raise exception 'El rol % no puede ejecutar cron.schedule; concédelo antes de esta migración',
      current_user using errcode = '42501';
  end if;
  perform cron.schedule('sincronizar_programar', '7 * * * *', 'select app.sincronizar_programar_todos()');
end $$;
