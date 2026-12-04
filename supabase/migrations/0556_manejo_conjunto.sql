-- 0556 · Manejo conjunto: una marca, no un pendiente vivo; y el egreso por cambio de servicio
-- (Ángel, 4 dic; docs/especificacion/origen/otro-servicio-conjunto-e-ingreso.md).
--
-- «Si está a cargo de otro servicio, con manejo conjunto con ortopedia, se queda en el censo; pero
-- si pasa a cargo de Interna o de otro servicio saldrá del censo, es decir un egreso.»
--
-- Hasta aquí «Pasa a otro servicio» (0151) abría el pendiente «a cargo de otro servicio» y lo
-- dejaba colgado en el censo: contaba como algo vivo, impedía «Dar de alta» (0530) y no había forma
-- de sacarlo. Desde aquí:
--
--  1. public.manejos_conjuntos: la MARCA «Manejo conjunto · Medicina Interna». Una vigente por
--     estancia. No es un pendiente: no cuenta en app.alta_bloqueos, en «Les falta algo» ni en la
--     pendientera. Se concluye con «Ya no hay manejo conjunto» (sigue en Ortopedia), con «Ortopedia
--     termina: pasa a cargo de X» (egreso por cambio de servicio) o con cualquier egreso (termina
--     sola; si se deshace el egreso, vuelve). Quién y cuándo en cada paso; nunca se borra.
--  2. app.fn_manejo_conjunto: inicia la marca (desde la ficha, el ingreso o la salida del operado).
--     Si el paciente no lleva protocolo prequirúrgico queda «en evolución» con el motivo, como
--     antes; con protocolo, el estado no se toca (la marca no estorba lo demás).
--     app.fn_a_cargo_otro_servicio (la de siempre, 0042) ya no abre el pendiente: inicia la marca.
--  3. «Pasa a otro servicio» (fn_pasa_a_otro_servicio), «Regresa a Ortopedia» (fn_regresa_ortopedia)
--     y su «Deshacer» (fn_deshacer_cambio_servicio) usan la marca en lugar del pendiente; el
--     registro de cambios guarda cuál (cambios_de_servicio.manejo_id).
--  4. app.fn_concluir_manejo_conjunto y app.fn_reabrir_manejo_conjunto («Deshacer», 10 min, quien lo
--     hizo o el jefe).
--  5. El egreso por cambio de servicio (tipo cambio_servicio, 0555): sin medio de egreso (no se va
--     del hospital), con el servicio que lo recibe (egreso_destino, obligatorio) y, si aplica, la
--     cama (estancias.egreso_cama_destino, hasta 8 caracteres como toda cama, 0500).
--     app.fn_egresar_cambio_servicio lo hace con el paso de los pendientes de siempre.
--
-- Toda función security definer toma el servicio de la sesión en su primera línea
-- (app.exigir_captura, directo o por app.censo_tomar_estancia) y busca solo dentro de él. Nada
-- recibe unidad ni servicio del cliente: el «servicio» de estas funciones es el NOMBRE del otro
-- servicio (texto), no un id.

-- ── 1. La marca ────────────────────────────────────────────────────────────────
create table public.manejos_conjuntos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  -- El otro servicio, por su nombre (catálogo de interconsultas o escrito).
  servicio_conjunto text not null check (length(trim(servicio_conjunto)) between 1 and 100),
  motivo text check (length(trim(motivo)) between 1 and 300),
  -- De dónde nació: «Pasa a otro servicio» (ficha o salida del operado), el ingreso «De otro
  -- servicio · interconsulta», o el pendiente «a cargo de otro servicio» que se convirtió (0559).
  origen text not null check (origen in ('pasa', 'ingreso', 'migrado')),
  pendiente_origen_id uuid references public.pendientes (id),
  clave_idempotencia uuid,
  iniciado_en timestamptz not null default now(),
  iniciado_por uuid,
  concluido_en timestamptz,
  concluido_por uuid,
  -- sin_manejo_conjunto: «Ya no hay manejo conjunto» (sigue en Ortopedia).
  -- regresa:             «Regresa a Ortopedia» (con cama de Ortopedia).
  -- pasa_a_cargo:        egreso por cambio de servicio («Ortopedia termina»).
  -- egreso:              cualquier otro egreso (alta, defunción, traslado, voluntaria, anulado).
  -- cambio:              pasó a manejo conjunto con OTRO servicio.
  -- deshecho:            se deshizo el «Pasa a otro servicio» que la creó.
  conclusion text check (conclusion in ('sin_manejo_conjunto', 'regresa', 'pasa_a_cargo', 'egreso',
                                        'cambio', 'deshecho')),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (iniciado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (concluido_por, servicio_id) references public.personal (id, servicio_id),
  check ((concluido_en is null) = (conclusion is null)),
  check (concluido_por is null or concluido_en is not null),
  check (origen <> 'migrado' or pendiente_origen_id is not null)
);
comment on table public.manejos_conjuntos is
  'Manejo conjunto con otro servicio (0556): una marca del paciente que sigue en el censo, no un pendiente. Se concluye; nunca se borra.';
create unique index manejos_conjuntos_vigente on public.manejos_conjuntos (servicio_id, estancia_id)
  where concluido_en is null;
create unique index manejos_conjuntos_clave on public.manejos_conjuntos (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create unique index manejos_conjuntos_migrado on public.manejos_conjuntos (servicio_id, pendiente_origen_id)
  where pendiente_origen_id is not null;
create index manejos_conjuntos_estancia on public.manejos_conjuntos (estancia_id, iniciado_en desc);

create trigger tocar before update on public.manejos_conjuntos
  for each row execute function app.tocar_fila();

-- Lo único que cambia: concluir (una vez) o volver a estar vigente (deshacer la conclusión o el
-- egreso que la terminó).
create or replace function app.manejo_conjunto_fijo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  movibles constant text[] := array['concluido_en', 'concluido_por', 'conclusion', 'version', 'actualizado_en'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Un manejo conjunto no se borra: se concluye' using errcode = 'P0001';
  end if;
  if (to_jsonb(new) - movibles) is distinct from (to_jsonb(old) - movibles) then
    raise exception 'Un manejo conjunto solo se concluye o se reabre' using errcode = 'P0001';
  end if;
  if old.concluido_en is not null and new.concluido_en is not null
     and (new.concluido_en, new.conclusion) is distinct from (old.concluido_en, old.conclusion) then
    raise exception 'Ese manejo conjunto ya terminó' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.manejo_conjunto_fijo() from public, anon, authenticated, service_role;
create trigger fijo before update or delete on public.manejos_conjuntos
  for each row execute function app.manejo_conjunto_fijo();

alter table public.manejos_conjuntos enable row level security;
alter table public.manejos_conjuntos force row level security;
revoke all on public.manejos_conjuntos from anon, authenticated, service_role;
grant select on public.manejos_conjuntos to authenticated;
create policy manejos_conjuntos_leer on public.manejos_conjuntos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.manejos_conjuntos', '{version}');

-- El registro de cambios de servicio guarda qué marca creó («pasa») o concluyó («regresa»).
alter table public.cambios_de_servicio add column manejo_id uuid references public.manejos_conjuntos (id);
alter table public.cambios_de_servicio add column manejo_creado boolean not null default false;

-- ── 5a. La cama que lo recibe en el otro servicio (egreso por cambio de servicio) ─
alter table public.estancias add column egreso_cama_destino text
  check (egreso_cama_destino is null or char_length(btrim(egreso_cama_destino)) between 1 and 8);
comment on column public.estancias.egreso_cama_destino is
  'Egreso por cambio de servicio (0556): la cama del otro servicio, si se anotó. Hasta 8 caracteres (0500).';
-- El destino (0093) era solo del traslado; ahora también el servicio que lo recibe. La cama de allá,
-- solo con el egreso por cambio de servicio.
alter table public.estancias drop constraint estancias_egreso_destino;
alter table public.estancias add constraint estancias_egreso_destino
  check (egreso_destino is null or (egreso_en is not null and egreso_tipo in ('traslado', 'cambio_servicio')));
alter table public.estancias add constraint estancias_egreso_cama_destino
  check (egreso_cama_destino is null or (egreso_en is not null and egreso_tipo = 'cambio_servicio'));

-- ── Terminar sola con el egreso; volver si se deshace ──────────────────────────
create or replace function app.manejo_conjunto_al_egreso() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.egreso_en is not null and old.egreso_en is null then
    update public.manejos_conjuntos
       set concluido_en = now(), concluido_por = app.personal_actual(),
           conclusion = case when new.egreso_tipo = 'cambio_servicio' then 'pasa_a_cargo' else 'egreso' end
     where estancia_id = new.id and servicio_id = new.servicio_id and concluido_en is null;
  elsif new.egreso_en is null and old.egreso_en is not null then
    update public.manejos_conjuntos m
       set concluido_en = null, concluido_por = null, conclusion = null
     where m.id = (select x.id from public.manejos_conjuntos x
                    where x.estancia_id = new.id and x.servicio_id = new.servicio_id
                      and x.conclusion in ('pasa_a_cargo', 'egreso')
                    order by x.concluido_en desc limit 1)
       and not exists (select from public.manejos_conjuntos v
                        where v.estancia_id = new.id and v.servicio_id = new.servicio_id and v.concluido_en is null);
  end if;
  return null;
end $$;
revoke all on function app.manejo_conjunto_al_egreso() from public, anon, authenticated, service_role;
create trigger manejo_conjunto_al_egreso after update of egreso_en on public.estancias
  for each row execute function app.manejo_conjunto_al_egreso();

-- Deshacer el egreso: la cama del otro servicio deja de ser «a dónde se fue».
create or replace function app.egreso_cama_destino_al_deshacer() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if new.egreso_en is null or new.egreso_tipo is distinct from 'cambio_servicio' then
    new.egreso_cama_destino := null;
  end if;
  return new;
end $$;
revoke all on function app.egreso_cama_destino_al_deshacer() from public, anon, authenticated, service_role;
create trigger egreso_cama_destino_al_deshacer before update of egreso_en, egreso_tipo on public.estancias
  for each row execute function app.egreso_cama_destino_al_deshacer();

-- ── 2. Iniciar la marca ────────────────────────────────────────────────────────
-- «Manejo conjunto con Medicina Interna: infarto» (sin repetir «manejo conjunto» como motivo).
create or replace function app.texto_manejo_conjunto(p_servicio text, p_motivo text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select left('Manejo conjunto con ' || coalesce(nullif(trim(p_servicio), ''), 'otro servicio')
              || case when nullif(trim(p_motivo), '') is null or lower(trim(p_motivo)) = 'manejo conjunto' then ''
                      else ': ' || lower(left(trim(p_motivo), 1)) || substr(trim(p_motivo), 2) end, 300)
$$;

-- Invoker: la llaman las funciones de abajo con la estancia ya tomada en su servicio. Si ya hay
-- una vigente con el mismo servicio, es esa (no se duplica); con otro servicio, la anterior
-- termina como «cambio» y nace la nueva.
create or replace function app.manejo_conjunto_iniciar(e public.estancias, p_servicio text, p_motivo text,
                                                       p_origen text, p_clave uuid default null)
returns public.manejos_conjuntos
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio text := left(nullif(regexp_replace(trim(p_servicio), '\s+', ' ', 'g'), ''), 100);
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  m public.manejos_conjuntos;
begin
  if v_servicio is null then
    raise exception 'Indica con qué servicio es el manejo conjunto' using errcode = '22023';
  end if;
  if p_clave is not null then
    select * into m from public.manejos_conjuntos where servicio_id = e.servicio_id and clave_idempotencia = p_clave;
    if found then
      return m;
    end if;
  end if;
  select * into m from public.manejos_conjuntos
   where estancia_id = e.id and servicio_id = e.servicio_id and concluido_en is null for update;
  if m.id is not null then
    if lower(m.servicio_conjunto) = lower(v_servicio) then
      return m;
    end if;
    update public.manejos_conjuntos
       set concluido_en = now(), concluido_por = app.personal_actual(), conclusion = 'cambio'
     where id = m.id;
  end if;
  insert into public.manejos_conjuntos (unidad_id, servicio_id, estancia_id, servicio_conjunto, motivo, origen,
                                        clave_idempotencia, iniciado_por)
  values (e.unidad_id, e.servicio_id, e.id, v_servicio, v_motivo, p_origen, p_clave, app.personal_actual())
  returning * into m;
  -- Desde el censo («pasa»): en evolución con el motivo, como «a cargo de otro servicio» (0042).
  -- Al ingresar como interconsulta («ingreso») el estado lo decide el ingreso (con o sin protocolo).
  if p_origen = 'pasa' then
    update public.estancias
       set estado = 'en_evolucion', estado_manual = true,
           estado_motivo = app.texto_manejo_conjunto(v_servicio, v_motivo)
     where id = e.id and servicio_id = e.servicio_id;
  end if;
  return m;
end $$;
revoke all on function app.manejo_conjunto_iniciar(public.estancias, text, text, text, uuid)
  from public, anon, authenticated, service_role;

create or replace function app.manejo_conjunto_json(m public.manejos_conjuntos) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', m.id, 'estancia_id', m.estancia_id, 'servicio', m.servicio_conjunto,
                            'motivo', m.motivo, 'origen', m.origen, 'desde', m.iniciado_en,
                            'concluido_en', m.concluido_en, 'conclusion', m.conclusion)
$$;
revoke all on function app.manejo_conjunto_json(public.manejos_conjuntos)
  from public, anon, authenticated, service_role;

create or replace function app.fn_manejo_conjunto(p_estancia uuid, p_servicio text, p_motivo text default null,
                                                  p_origen text default 'pasa', p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  m public.manejos_conjuntos;
begin
  if coalesce(p_origen, '') not in ('pasa', 'ingreso') then
    raise exception 'Origen del manejo conjunto: pasa o ingreso' using errcode = '22023';
  end if;
  m := app.manejo_conjunto_iniciar(e, p_servicio, p_motivo, p_origen, p_clave);
  select * into e from public.estancias where id = e.id;
  return app.manejo_conjunto_json(m) || jsonb_build_object('estado', e.estado, 'version', e.version);
end $$;

-- La de siempre (0042), con la misma firma: ya no abre el pendiente «a cargo de otro servicio»,
-- inicia el manejo conjunto. El motivo sigue siendo obligatorio aquí.
create or replace function app.fn_a_cargo_otro_servicio(
  p_estancia uuid, p_motivo text, p_servicio text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  m public.manejos_conjuntos;
begin
  if nullif(trim(p_motivo), '') is null then
    raise exception 'Escribe por qué está con otro servicio (p. ej. infarto, TEP, desaturación)'
      using errcode = '22023';
  end if;
  m := app.manejo_conjunto_iniciar(e, coalesce(nullif(trim(p_servicio), ''), 'Otro servicio'), p_motivo, 'pasa');
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('manejo_conjunto', app.manejo_conjunto_json(m), 'estancia_id', e.id,
                            'estado', e.estado, 'version', e.version);
end $$;

-- ── 3. Pasa a otro servicio · Regresa a Ortopedia · Deshacer ───────────────────
-- Manejo conjunto con otro servicio (sigue en el censo). p_conserva: sigue en su cama; si no,
-- p_cama es la del otro servicio (null = «no sé»: «Sin cama» y el pendiente de anotarla). «Pasa a
-- su cargo» no es esto: es el egreso por cambio de servicio (fn_egresar_cambio_servicio).
create or replace function app.fn_pasa_a_otro_servicio(p_estancia uuid, p_servicio text, p_motivo text,
                                                       p_conserva boolean default true, p_cama text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_servicio text := left(nullif(trim(p_servicio), ''), 100);
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  v_cama text := upper(nullif(trim(p_cama), ''));
  v_previo public.manejos_conjuntos;
  m public.manejos_conjuntos;
  c public.cambios_de_servicio;
  antes public.estancias := e;
begin
  if v_servicio is null then
    raise exception 'Indica a qué servicio pasa' using errcode = '22023';
  end if;
  if v_motivo is null then
    raise exception 'Escribe el motivo: es obligatorio' using errcode = '22023';
  end if;
  if p_conserva is null then
    raise exception 'Indica si conserva su cama o pasa a una cama del otro servicio' using errcode = '22023';
  end if;
  select * into v_previo from public.manejos_conjuntos x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.concluido_en is null;
  m := app.manejo_conjunto_iniciar(e, v_servicio, v_motivo, 'pasa');
  if not p_conserva then
    -- Su cama de Ortopedia se libera en este momento.
    update public.estancias set cama_ajena = true, cama = v_cama where id = e.id;
  end if;
  select * into e from public.estancias where id = e.id;
  insert into public.cambios_de_servicio
    (unidad_id, servicio_id, estancia_id, sentido, servicio_destino, motivo, cama_anterior, cama_ajena_anterior,
     cama_nueva, cama_ajena_nueva, estado_anterior, estado_motivo_anterior, estado_manual_anterior,
     manejo_id, manejo_creado, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, 'pasa', v_servicio, v_motivo, antes.cama, antes.cama_ajena,
          e.cama, e.cama_ajena, antes.estado, antes.estado_motivo, antes.estado_manual,
          m.id, v_previo.id is distinct from m.id, app.personal_actual())
  returning * into c;
  return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'manejo_id', m.id, 'estado', e.estado,
                            'cama', e.cama, 'cama_ajena', e.cama_ajena, 'cama_liberada',
                            case when antes.cama is not null and not antes.cama_ajena and e.cama_ajena then antes.cama end,
                            'version', e.version);
end $$;

-- «Regresa a Ortopedia» queda en la bitácora también con la marca (sin pendiente): el check de 0151
-- exigía el pendiente «a cargo». Ese valor solo lo escribe fn_regresa_ortopedia (fn_actualizacion_diaria
-- lo rechaza), así que basta con quitar la condición.
alter table public.pendiente_actualizaciones drop constraint pendiente_actualizaciones_regresa;

-- Regresa a Ortopedia: cama del catálogo (o escrita; validada como cualquier cambio de cama), null =
-- en espera, o p_misma = se queda en la misma (solo si conservó su cama de Ortopedia). Termina el
-- manejo conjunto si lo había (y, si quedara un pendiente «a cargo» de antes de 0556, lo cierra).
create or replace function app.fn_regresa_ortopedia(p_estancia uuid, p_cama text default null,
                                                    p_misma boolean default false, p_nota text default null,
                                                    p_clave_idempotencia uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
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
      join public.pendiente_actualizaciones u on u.id = x.actualizacion_id
     where u.clave_idempotencia = p_clave_idempotencia and x.estancia_id = e.id;
    if c.id is not null then
      return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'estado', e.estado, 'cama', e.cama,
                                'cama_ajena', e.cama_ajena, 'repetida', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.tipo = 'a_cargo_otro_servicio' and x.estado = 'abierto' for update;
  select * into m from public.manejos_conjuntos x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.concluido_en is null for update;
  if p.id is null and m.id is null and not e.cama_ajena then
    raise exception 'Ya está a cargo de Ortopedia en su cama' using errcode = 'P0001';
  end if;
  if coalesce(p_misma, false) then
    if e.cama_ajena then
      raise exception 'Su cama es de otro servicio: elige una cama de Ortopedia' using errcode = '22023';
    end if;
  else
    -- Cama de Ortopedia: el disparador censo_cama valida que esté libre (cama única).
    update public.estancias set cama_ajena = false, cama = v_cama where id = e.id;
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
     where id = p.id;
  end if;
  if m.id is not null then
    update public.manejos_conjuntos
       set concluido_en = now(), concluido_por = app.personal_actual(), conclusion = 'regresa'
     where id = m.id;
  end if;
  if p.id is not null or m.id is not null then
    update public.estancias set estado_motivo = 'Regresó a Ortopedia'
     where id = e.id and estado = 'en_evolucion';
  end if;
  select * into e from public.estancias where id = e.id;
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
end $$;

-- Deshacer un cambio de servicio: 10 minutos, quien lo hizo o el jefe. Regresa cama, estado y la
-- marca (la que creó «pasa» se da por deshecha; la que terminó «regresa» vuelve a estar vigente).
create or replace function app.fn_deshacer_cambio_servicio(p_cambio uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  c public.cambios_de_servicio;
  e public.estancias;
  p public.pendientes;
  n public.pendientes;
begin
  select x.estancia_id into v_estancia from public.cambios_de_servicio x
   where x.id = p_cambio and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Cambio de servicio no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into c from public.cambios_de_servicio where id = p_cambio for update;
  if c.deshecho_en is not null then
    return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'estado', e.estado, 'cama', e.cama,
                              'cama_ajena', e.cama_ajena, 'repetido', true);
  end if;
  if c.creado_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien lo hizo (o el jefe) puede deshacerlo' using errcode = '42501';
  end if;
  if c.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; registra el cambio contrario' using errcode = 'P0001';
  end if;
  if exists (select from public.cambios_de_servicio x
              where x.estancia_id = c.estancia_id and x.secuencia > c.secuencia and x.deshecho_en is null) then
    raise exception 'Hubo otro cambio de servicio después; deshaz primero el más reciente' using errcode = 'P0001';
  end if;

  if c.sentido = 'pasa' then
    if c.manejo_creado and c.manejo_id is not null then
      update public.manejos_conjuntos
         set concluido_en = now(), concluido_por = app.personal_actual(), conclusion = 'deshecho'
       where id = c.manejo_id and concluido_en is null;
      -- Si al crearla terminó otra (cambio de servicio del manejo conjunto), esa vuelve.
      update public.manejos_conjuntos m
         set concluido_en = null, concluido_por = null, conclusion = null
       where m.id = (select x.id from public.manejos_conjuntos x
                      where x.estancia_id = c.estancia_id and x.servicio_id = v_servicio and x.conclusion = 'cambio'
                        and x.concluido_en >= c.creado_en - interval '1 minute'
                      order by x.concluido_en desc limit 1);
    elsif c.pendiente_creado and c.pendiente_id is not null then
      -- Un cambio de antes de 0556 (pendiente «a cargo»).
      update public.pendientes
         set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'no_aplica', cierre_nota = 'Se deshizo el cambio de servicio'
       where id = c.pendiente_id and estado = 'abierto';
    end if;
  else
    if c.manejo_id is not null then
      -- Regresa: vuelve el manejo conjunto que terminó.
      update public.manejos_conjuntos
         set concluido_en = null, concluido_por = null, conclusion = null
       where id = c.manejo_id and conclusion = 'regresa'
         and not exists (select from public.manejos_conjuntos v
                          where v.estancia_id = c.estancia_id and v.servicio_id = v_servicio and v.concluido_en is null);
    end if;
    if c.pendiente_id is not null then
      -- Un pendiente «a cargo» de antes de 0556 vuelve como manejo conjunto, no como pendiente.
      select * into p from public.pendientes where id = c.pendiente_id;
      if not exists (select from public.manejos_conjuntos v
                      where v.estancia_id = c.estancia_id and v.servicio_id = v_servicio and v.concluido_en is null) then
        perform app.manejo_conjunto_iniciar(e, coalesce(p.datos ->> 'servicio', 'Otro servicio'), p.descripcion, 'pasa');
      end if;
    end if;
    if c.actualizacion_id is not null then
      update public.pendiente_actualizaciones
         set anulada_en = now(), anulada_por = app.personal_actual()
       where id = c.actualizacion_id and anulada_en is null;
    end if;
  end if;
  -- Cama: la de antes. Si su cama de Ortopedia ya la ocupó otro paciente, censo_cama lo impide.
  update public.estancias set cama_ajena = c.cama_ajena_anterior, cama = c.cama_anterior where id = e.id;
  update public.estancias
     set estado = c.estado_anterior, estado_manual = c.estado_manual_anterior, estado_motivo = c.estado_motivo_anterior
   where id = e.id;
  perform app.recalcular_estado(e.id);
  update public.cambios_de_servicio set deshecho_en = now(), deshecho_por = app.personal_actual() where id = c.id;
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'estado', e.estado, 'cama', e.cama,
                            'cama_ajena', e.cama_ajena, 'repetido', false, 'version', e.version);
end $$;

-- ── 4. Concluir el manejo conjunto («Ya no hay manejo conjunto») y deshacerlo ───
-- Sigue en Ortopedia, en su cama de ahora (si es de otro servicio, sigue ahí: «Regresa a
-- Ortopedia» le da cama de Ortopedia cuando haga falta). Un toque, con «Deshacer».
create or replace function app.fn_concluir_manejo_conjunto(p_estancia uuid, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  m public.manejos_conjuntos;
begin
  select * into m from public.manejos_conjuntos x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.concluido_en is null for update;
  if m.id is null then
    -- Repetir el toque: la que acaba de concluirse.
    select * into m from public.manejos_conjuntos x
     where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.conclusion = 'sin_manejo_conjunto'
       and x.concluido_en > now() - interval '10 minutes'
     order by x.concluido_en desc limit 1;
    if m.id is not null then
      return app.manejo_conjunto_json(m) || jsonb_build_object('estado', e.estado, 'repetido', true);
    end if;
    raise exception 'No está en manejo conjunto' using errcode = 'P0001';
  end if;
  update public.manejos_conjuntos
     set concluido_en = now(), concluido_por = app.personal_actual(), conclusion = 'sin_manejo_conjunto'
   where id = m.id
  returning * into m;
  update public.estancias set estado_motivo = 'Terminó el manejo conjunto con ' || m.servicio_conjunto
   where id = e.id and estado = 'en_evolucion'
     and estado_motivo is not distinct from app.texto_manejo_conjunto(m.servicio_conjunto, m.motivo);
  select * into e from public.estancias where id = e.id;
  return app.manejo_conjunto_json(m) || jsonb_build_object('estado', e.estado, 'repetido', false,
                                                           'version', e.version);
end $$;

create or replace function app.fn_reabrir_manejo_conjunto(p_manejo uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  m public.manejos_conjuntos;
  e public.estancias;
begin
  select * into m from public.manejos_conjuntos where id = p_manejo and servicio_id = v_servicio;
  if m.id is null then
    raise exception 'No se encontró' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(m.estancia_id);
  select * into m from public.manejos_conjuntos where id = m.id for update;
  if m.concluido_en is null then
    return app.manejo_conjunto_json(m) || jsonb_build_object('repetido', true);
  end if;
  if m.conclusion <> 'sin_manejo_conjunto' then
    raise exception 'Ese manejo conjunto terminó por otro camino' using errcode = 'P0001';
  end if;
  if m.concluido_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien lo hizo (o el jefe) puede deshacerlo' using errcode = '42501';
  end if;
  if m.concluido_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; vuelve a pasarlo a manejo conjunto' using errcode = 'P0001';
  end if;
  if exists (select from public.manejos_conjuntos v
              where v.estancia_id = m.estancia_id and v.servicio_id = v_servicio and v.concluido_en is null) then
    raise exception 'Ya tiene otro manejo conjunto' using errcode = 'P0001';
  end if;
  update public.manejos_conjuntos set concluido_en = null, concluido_por = null, conclusion = null
   where id = m.id returning * into m;
  update public.estancias set estado_motivo = app.texto_manejo_conjunto(m.servicio_conjunto, m.motivo)
   where id = e.id and estado = 'en_evolucion'
     and estado_motivo is not distinct from 'Terminó el manejo conjunto con ' || m.servicio_conjunto;
  return app.manejo_conjunto_json(m) || jsonb_build_object('repetido', false);
end $$;

-- ── 5b. El egreso por cambio de servicio ───────────────────────────────────────
-- app.fn_egresar_censo (0047 → 0215 → 0220): el cambio de servicio no lleva medio de egreso (no se
-- va del hospital) y su destino es el servicio que lo recibe (obligatorio).
do $$
declare
  def text := pg_get_functiondef(
    'app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz)'::regprocedure);
  nueva text := def;
  cambios constant text[][] := array[
    array[$v$  if p_tipo <> 'defuncion' and p_medio is null then$v$,
          $v$  if p_tipo = 'cambio_servicio' and p_medio is not null then
    raise exception 'El medio de egreso no aplica al cambio de servicio: sigue en el hospital' using errcode = '22023';
  end if;
  if p_tipo = 'cambio_servicio' and v_destino is null then
    raise exception 'Indica a qué servicio pasa' using errcode = '22023';
  end if;
  if p_tipo not in ('defuncion', 'cambio_servicio') and p_medio is null then$v$],
    array[$v$  if v_destino is not null and p_tipo <> 'traslado' then$v$,
          $v$  if v_destino is not null and p_tipo not in ('traslado', 'cambio_servicio') then$v$]];
  i integer;
begin
  for i in 1 .. array_length(cambios, 1) loop
    if position(cambios[i][1] in nueva) = 0 then
      raise exception 'app.fn_egresar_censo cambió: revisa «%»', cambios[i][1];
    end if;
    nueva := replace(nueva, cambios[i][1], cambios[i][2]);
  end loop;
  execute nueva;
end $$;

create or replace function app.fn_egresar_cambio_servicio(
  p_estancia uuid, p_servicio text, p_cama text default null, p_pendientes text default null,
  p_decisiones jsonb default '[]'::jsonb, p_egreso_en timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_destino text := app.texto_destino(p_servicio);
  v_cama text := upper(nullif(btrim(p_cama), ''));
  r jsonb;
begin
  if v_destino is null then
    raise exception 'Indica a qué servicio pasa' using errcode = '22023';
  end if;
  if v_cama is not null and char_length(v_cama) > 8 then
    raise exception 'La cama admite hasta 8 caracteres («%» tiene %).', v_cama, char_length(v_cama)
      using errcode = '22023', hint = 'cama_larga';
  end if;
  r := app.fn_egresar_censo(p_estancia, 'cambio_servicio', null, null, p_pendientes, p_decisiones, v_destino,
                            p_egreso_en);
  if (r ->> 'egresado')::boolean and not coalesce((r ->> 'repetido')::boolean, false) then
    update public.estancias set egreso_cama_destino = v_cama
     where id = p_estancia and servicio_id = v_servicio and egreso_tipo = 'cambio_servicio';
  end if;
  return r || jsonb_build_object('cama_destino', v_cama);
end $$;

-- ── Privilegios (misma lista en 999) ───────────────────────────────────────────
revoke all on function app.texto_manejo_conjunto(text, text) from public, anon, authenticated, service_role;
revoke all on function app.fn_manejo_conjunto(uuid, text, text, text, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_manejo_conjunto(uuid, text, text, text, uuid) to authenticated;
revoke all on function app.fn_concluir_manejo_conjunto(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_concluir_manejo_conjunto(uuid, uuid) to authenticated;
revoke all on function app.fn_reabrir_manejo_conjunto(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_reabrir_manejo_conjunto(uuid) to authenticated;
revoke all on function app.fn_egresar_cambio_servicio(uuid, text, text, text, jsonb, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_egresar_cambio_servicio(uuid, text, text, text, jsonb, timestamptz) to authenticated;

-- La actualización diaria sigue abierta al paciente en manejo conjunto aunque no esté en evolución
-- (lo estaba con el pendiente «a cargo de otro servicio»; la marca lo conserva).
do $$
declare
  def text := pg_get_functiondef(
    'app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid, text)'::regprocedure);
  viejo constant text := $v$  if p.id is null and e.estado not in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada')$v$;
  nuevo constant text := $v$  if p.id is null and e.estado not in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada')
     and not exists (select from public.manejos_conjuntos mc
                      where mc.estancia_id = e.id and mc.servicio_id = v_servicio and mc.concluido_en is null)$v$;
begin
  if position(viejo in def) = 0 then
    raise exception 'app.fn_actualizacion_diaria cambió: revisa quién puede actualizarse';
  end if;
  execute replace(def, viejo, nuevo);
end $$;
