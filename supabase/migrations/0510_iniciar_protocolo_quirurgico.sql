-- 0510 · «Iniciar protocolo quirúrgico» (Ángel, 4 dic; docs/especificacion/origen/iniciar-protocolo-y-material.md).
--
-- «Imagínate que llega un infectado, está en evolución y está en antibiótico, no mejora, entonces
-- hay que pasarlo a quirófano. Si no tiene protocolo, lo van a pedir.» Hasta hoy, quien entraba sin
-- protocolo (manejo médico, «se va sin operarse», posquirúrgico que necesita otra cirugía) no tenía
-- forma de pedirlo: el sistema no sabía que debía iniciarlo ni había cómo pedir VPO y VPA.
--
--  1. app.protocolo_tipos_regla(e, al_ingresar): LA regla del protocolo (la de 0138, sin cambios):
--     laboratorios prequirúrgicos, ECG, radiografía de la lesión y tele de tórax al ingresar; VPO y
--     VPA si pasa de la edad de valoración o tiene alguna enfermedad crónica; TSH si es tiroideo y no
--     la tiene. app.asegurar_pendientes_regla la usa (mismo cuerpo, la lista ahora vive en un lugar)
--     y «Iniciar protocolo» la usa también: no hay lista paralela.
--  2. app.fn_protocolo_propuesto(estancia): la pantalla. Cada renglón del protocolo con lo que ya
--     tiene el paciente: laboratorios vigentes completos, estudio ya hecho, valoración vigente apta,
--     o ya pedido (abierto: nunca se duplica). Marcado por defecto lo que falta o venció; lo que ya
--     tiene, desmarcado con su leyenda (se puede volver a marcar). VPO y VPA solo marcadas si la
--     regla las pide. «Material de osteosíntesis», renglón opcional desmarcado.
--  3. public.protocolo_inicios: una fila por «Iniciar protocolo» (quién, cuándo, qué pidió, qué
--     dejó fuera, qué nació, el estado de antes). Auditada; RLS forzado por app.servicio_id(); sin
--     escritura directa ni delete; solo se marca «deshecha» una vez.
--  4. app.fn_iniciar_protocolo(estancia, tipos, material, clave): nacen los pendientes marcados en su
--     primer tiempo («pedir», que desemboca en su formato), la VPO/VPA con el hilo vivo de 0461 (si la
--     vigente era apta, como «Pedir revaloración» de 0468), el paciente queda en protocolo y, si
--     estaba en evolución o por irse, vuelve al tramo prequirúrgico: el estado automático lo deja en
--     «Completar protocolo» (o «Listo para programar» si no falta nada). Contesta «¿Va a requerir
--     cirugía?» si estaba abierta. Idempotente por clave. Cualquiera del personal con captura.
--  5. app.fn_deshacer_inicio_protocolo(inicio): 10 minutos, quien lo hizo o el jefe. Cancela lo que
--     nació y nadie ha pedido (lo ya impreso se queda y se dice cuál), reabre lo que contestó y, si
--     no quedó nada abierto, regresa el estado y «requiere protocolo» de antes.
--
-- Toda función security definer toma el servicio de la sesión en su primera línea
-- (app.exigir_captura) y busca la estancia solo dentro de él. Nada recibe unidad ni servicio.

-- ── 1. La regla, en un solo lugar ──────────────────────────────────────────────
create or replace function app.protocolo_tipos_regla(e public.estancias, al_ingresar boolean)
returns text[]
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  tipos text[] := '{}';
begin
  if al_ingresar then
    tipos := tipos || array['labs_prequirurgicos', 'ecg', 'rx_lesion', 'rx_torax'];
  end if;
  if e.edad_al_ingreso > (cfg ->> 'edad_valoracion')::numeric or cardinality(e.comorbilidades) > 0 then
    tipos := tipos || array['vpo', 'vpa'];
  end if;
  if 'tiroides' = any (e.comorbilidades)
     and not exists (select from public.laboratorios l
                      where l.estancia_id = e.id and l.anulado_en is null and l.tsh is not null) then
    tipos := tipos || array['tomar_tsh'];
  end if;
  return tipos;
end $$;

-- Mismo cuerpo que 0138; la lista sale de app.protocolo_tipos_regla.
create or replace function app.asegurar_pendientes_regla(e public.estancias, al_ingresar boolean)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n integer;
begin
  if not e.requiere_protocolo or e.egreso_en is not null then
    return 0;
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave)
  select e.unidad_id, e.servicio_id, e.id, t::public.tipo_pendiente, 'regla', t
    from unnest(app.protocolo_tipos_regla(e, al_ingresar)) t
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Los renglones que ofrece la pantalla, en su orden (los de la regla y el material, opcional).
create or replace function app.protocolo_renglones() returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['labs_prequirurgicos', 'ecg', 'rx_torax', 'rx_lesion', 'vpo', 'vpa', 'tomar_tsh',
               'material_osteosintesis']
$$;

-- ── 2. La propuesta (lectura de la pantalla) ───────────────────────────────────
create or replace function app.protocolo_propuesto_de(e public.estancias) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  regla text[] := app.protocolo_tipos_regla(e, true);
  labs jsonb := app.censo_labs_vigentes(e.id);
  vig jsonb := app.vigencia_labs(e);
  requeridos text[] := array['hb', 'tp', 'plaquetas']
                       || case when 'diabetes' = any (e.comorbilidades) then array['glucosa'] else '{}'::text[] end;
  renglones jsonb := '[]'::jsonb;
  t text;
  r jsonb;
  ab public.pendientes;
  hecho public.pendientes;
  v jsonb;
  vencidos jsonb;
  desde timestamptz;
  completos boolean;
begin
  foreach t in array app.protocolo_renglones() loop
    -- TSH: solo para el tiroideo (es lo único que la regla pide de laboratorio aparte).
    if t = 'tomar_tsh' and not ('tiroides' = any (e.comorbilidades)) then
      continue;
    end if;
    -- Ya pedido (abierto en cualquier tiempo): nunca se duplica. Los laboratorios cuentan con
    -- «Actualizar laboratorios» y el «¿Ya se tomaron?» de antes.
    select * into ab from public.pendientes x
     where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'abierto'
       and (x.tipo::text = t
            or (t = 'labs_prequirurgicos' and x.tipo in ('labs_tomados', 'actualizar_labs')))
     order by x.creado_en limit 1;
    if ab.id is not null then
      r := jsonb_build_object('tipo', t, 'estado', 'abierto', 'marcado', false, 'pendiente_id', ab.id,
                              'desde', coalesce(ab.nacio_en, ab.creado_en));
    elsif t = 'labs_prequirurgicos' then
      completos := not exists (select from unnest(requeridos) k
                                where coalesce(jsonb_typeof(labs -> k), '') <> 'object');
      vencidos := coalesce(vig -> 'vencidos', '[]'::jsonb);
      desde := (select min((labs -> k ->> 'tomado_en')::timestamptz) from unnest(requeridos) k
                 where jsonb_typeof(labs -> k) = 'object');
      if completos and jsonb_array_length(vencidos) = 0 then
        r := jsonb_build_object('tipo', t, 'estado', 'ya_tiene', 'marcado', false, 'desde', desde);
      elsif jsonb_array_length(vencidos) > 0 then
        r := jsonb_build_object('tipo', t, 'estado', 'vencido', 'marcado', true, 'desde', desde,
                                'detalle', vencidos);
      else
        r := jsonb_build_object('tipo', t, 'estado', 'falta', 'marcado', true);
      end if;
    elsif t in ('vpo', 'vpa') then
      v := app.censo_valoracion_vigente(e.id, t::public.tipo_valoracion);
      if v ->> 'resultado' in ('apto', 'condicionada', 'apto_con_recomendaciones') then
        r := jsonb_build_object('tipo', t, 'estado', 'ya_tiene', 'marcado', false, 'desde', v ->> 'fecha',
                                'detalle', jsonb_build_object('resultado', v ->> 'resultado', 'valoro', v ->> 'valoro'));
      elsif t = any (regla) then
        r := jsonb_build_object('tipo', t, 'estado', 'falta', 'marcado', true);
      else
        r := jsonb_build_object('tipo', t, 'estado', 'no_la_pide', 'marcado', false,
                                'detalle', jsonb_build_object('edad', cfg ->> 'edad_valoracion'));
      end if;
    elsif t = 'material_osteosintesis' then
      r := jsonb_build_object('tipo', t, 'estado', 'opcional', 'marcado', false);
    else
      -- ECG, tele de tórax, radiografía de la lesión, TSH: el último hecho en esta estancia.
      select * into hecho from public.pendientes x
       where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.tipo::text = t
         and x.estado = 'resuelto' and x.cierre_decision = 'hecho'
       order by x.cerrado_en desc limit 1;
      if t = 'tomar_tsh' and exists (select from public.laboratorios l
                                      where l.estancia_id = e.id and l.anulado_en is null and l.tsh is not null) then
        r := jsonb_build_object('tipo', t, 'estado', 'ya_tiene', 'marcado', false,
                                'desde', (select max(l.tomado_en) from public.laboratorios l
                                           where l.estancia_id = e.id and l.anulado_en is null and l.tsh is not null));
      elsif hecho.id is not null then
        r := jsonb_build_object('tipo', t, 'estado', 'ya_tiene', 'marcado', false, 'desde', hecho.cerrado_en);
      else
        r := jsonb_build_object('tipo', t, 'estado', 'falta', 'marcado', true);
      end if;
    end if;
    renglones := renglones || r;
    ab := null;
    hecho := null;
  end loop;
  return jsonb_build_object(
    'estancia_id', e.id,
    'en_protocolo', e.requiere_protocolo,
    'estado', e.estado,
    'operado', exists (select from public.cirugias c
                        where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada'),
    'renglones', renglones);
end $$;

create or replace function app.fn_protocolo_propuesto(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.egreso_en is not null then
    raise exception 'El paciente ya egresó del censo' using errcode = 'P0001';
  end if;
  return app.protocolo_propuesto_de(e);
end $$;

-- ── 3. Tabla ───────────────────────────────────────────────────────────────────
create table public.protocolo_inicios (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  -- Lo que se marcó y lo que la pantalla proponía marcado y se desmarcó («ya no se ocupa»).
  pedidos text[] not null default '{}',
  omitidos text[] not null default '{}',
  -- Lo que nació con este inicio y lo que contestó («¿Va a requerir cirugía?»).
  creados uuid[] not null default '{}',
  cerrados uuid[] not null default '{}',
  material text check (material is null or length(trim(material)) between 1 and 300),
  -- Cómo estaba antes (para «Deshacer»).
  estado_previo public.estado_estancia not null,
  estado_manual_previo boolean not null,
  estado_motivo_previo text,
  requeria_protocolo boolean not null,
  clave_idempotencia uuid,
  iniciado_por uuid not null,
  iniciado_en timestamptz not null default now(),
  deshecho_en timestamptz,
  deshecho_por uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (iniciado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (deshecho_por, servicio_id) references public.personal (id, servicio_id),
  check (pedidos <@ array['labs_prequirurgicos', 'ecg', 'rx_torax', 'rx_lesion', 'vpo', 'vpa', 'tomar_tsh',
                          'material_osteosintesis']
         and omitidos <@ array['labs_prequirurgicos', 'ecg', 'rx_torax', 'rx_lesion', 'vpo', 'vpa', 'tomar_tsh',
                               'material_osteosintesis']),
  check ((deshecho_en is null) = (deshecho_por is null))
);
comment on table public.protocolo_inicios is
  '«Iniciar protocolo quirúrgico» (0510): quién, cuándo, qué se pidió y qué nació. Solo se marca deshecho (10 min).';
create unique index protocolo_inicios_clave on public.protocolo_inicios (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index protocolo_inicios_estancia on public.protocolo_inicios (estancia_id, iniciado_en desc);

create trigger tocar before update on public.protocolo_inicios
  for each row execute function app.tocar_fila();

create or replace function app.protocolo_inicio_fijo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (to_jsonb(new) - array['deshecho_en', 'deshecho_por', 'version', 'actualizado_en'])
     is distinct from (to_jsonb(old) - array['deshecho_en', 'deshecho_por', 'version', 'actualizado_en'])
     or old.deshecho_en is not null then
    raise exception 'Un inicio de protocolo solo se deshace, una vez' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.protocolo_inicio_fijo() from public, anon, authenticated, service_role;
create trigger fijo before update on public.protocolo_inicios
  for each row execute function app.protocolo_inicio_fijo();

alter table public.protocolo_inicios enable row level security;
alter table public.protocolo_inicios force row level security;
revoke all on public.protocolo_inicios from anon, authenticated, service_role;
grant select on public.protocolo_inicios to authenticated;
create policy protocolo_inicios_leer on public.protocolo_inicios for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.protocolo_inicios', '{version}');

-- ── 4. Iniciar ─────────────────────────────────────────────────────────────────
create or replace function app.fn_iniciar_protocolo(
  p_estancia uuid, p_tipos text[], p_material text default null, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  i public.protocolo_inicios;
  prop jsonb;
  r jsonb;
  t text;
  v jsonb;
  m public.pendientes;
  v_id uuid := gen_random_uuid();
  v_tipos text[] := array(select distinct x from unnest(coalesce(p_tipos, '{}')) x where x is not null);
  v_material text := left(nullif(regexp_replace(trim(coalesce(p_material, '')), '\s+', ' ', 'g'), ''), 300);
  v_pedidos text[] := '{}';
  v_omitidos text[] := '{}';
  v_creados uuid[] := '{}';
  v_cerrados uuid[] := '{}';
  v_datos jsonb := jsonb_build_object('protocolo_inicio', v_id);
  v_salida boolean;
  v_previo public.estancias;
begin
  if not v_tipos <@ app.protocolo_renglones() then
    raise exception 'Renglón del protocolo desconocido' using errcode = '22023';
  end if;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  -- Con la estancia tomada (doble toque: el segundo espera y encuentra el primero).
  e := app.censo_tomar_estancia(e.id);
  if p_clave is not null then
    select * into i from public.protocolo_inicios
     where servicio_id = v_servicio and clave_idempotencia = p_clave;
    if found then
      return jsonb_build_object('inicio_id', i.id, 'creados', to_jsonb(i.creados), 'repetido', true,
                                'estado', e.estado);
    end if;
  end if;
  if e.invalidada_en is not null then
    raise exception 'Ese registro se retiró por error o se anuló' using errcode = 'P0001';
  end if;
  prop := app.protocolo_propuesto_de(e);
  -- Lo que la pantalla proponía marcado y no se pidió: «ya no se ocupa» (queda registrado).
  v_omitidos := array(select x ->> 'tipo' from jsonb_array_elements(prop -> 'renglones') x
                       where (x ->> 'marcado')::boolean and not (x ->> 'tipo') = any (v_tipos));

  -- Primero, el paciente entra al protocolo (así lo que nace ya cuenta para su estado). Lo de antes
  -- se guarda para «Deshacer».
  v_previo := e;
  v_salida := e.estado in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada');
  update public.estancias
     set requiere_protocolo = true,
         estado = case when v_salida then 'recien_ingresado' else estado end,
         estado_manual = case when v_salida then false else estado_manual end,
         estado_motivo = case when v_salida then null else estado_motivo end
   where id = e.id and servicio_id = v_servicio
  returning * into e;

  -- «¿Va a requerir cirugía?» (ingreso por otro servicio) queda contestada: sí.
  with c as (
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Sí va a requerir cirugía: se inició el protocolo quirúrgico'
     where estancia_id = e.id and servicio_id = v_servicio and tipo = 'preguntar_cirugia' and estado = 'abierto'
    returning id)
  select coalesce(array_agg(id), '{}') into v_cerrados from c;

  foreach t in array app.protocolo_renglones() loop
    if not t = any (v_tipos) then
      continue;
    end if;
    r := (select x from jsonb_array_elements(prop -> 'renglones') x where x ->> 'tipo' = t);
    -- Ya pedido: no se duplica.
    if r is null or r ->> 'estado' = 'abierto' then
      continue;
    end if;
    m := null;
    if t in ('vpo', 'vpa') and r ->> 'estado' = 'ya_tiene' then
      -- La vigente es apta: se vuelve a pedir como «Pedir revaloración» (0468), con su hoja redactada.
      v := app.censo_valoracion_vigente(e.id, t::public.tipo_valoracion);
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, datos, creado_por, del_jefe)
      values (e.unidad_id, e.servicio_id, e.id, t::public.tipo_pendiente, 'manual',
              v_datos || jsonb_build_object('revaloracion', jsonb_build_object(
                'motivo', 'Se inició el protocolo quirúrgico', 'valoracion_id', v ->> 'valoracion_id',
                'fecha_previa', v ->> 'fecha', 'resultado_previo', v ->> 'resultado', 'clave', null)),
              app.personal_actual(), app.es_jefe())
      on conflict do nothing
      returning * into m;
    else
      -- Como la regla del ingreso cuando nunca nació (mismo regla_clave: idempotente con
      -- app.asegurar_pendientes_regla); si ya nació y se cerró, nace de nuevo, a mano.
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, datos,
                                     creado_por, del_jefe)
      select e.unidad_id, e.servicio_id, e.id, t::public.tipo_pendiente, 'regla', t, v_datos,
             app.personal_actual(), app.es_jefe()
       where t <> 'material_osteosintesis'
      on conflict do nothing
      returning * into m;
      if m.id is null then
        insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos,
                                       creado_por, del_jefe)
        values (e.unidad_id, e.servicio_id, e.id, t::public.tipo_pendiente,
                case when t = 'material_osteosintesis' then v_material end, 'manual', v_datos,
                app.personal_actual(), app.es_jefe())
        on conflict do nothing
        returning * into m;
      end if;
    end if;
    if m.id is not null then
      v_creados := v_creados || m.id;
      v_pedidos := v_pedidos || t;
      if t in ('vpo', 'vpa') then
        perform app.hilo_anotar_pelota(m.id);
      end if;
    end if;
  end loop;

  insert into public.protocolo_inicios
    (id, unidad_id, servicio_id, estancia_id, pedidos, omitidos, creados, cerrados, material, estado_previo,
     estado_manual_previo, estado_motivo_previo, requeria_protocolo, clave_idempotencia, iniciado_por)
  values (v_id, e.unidad_id, e.servicio_id, e.id, v_pedidos, v_omitidos, v_creados, v_cerrados,
          case when 'material_osteosintesis' = any (v_pedidos) then v_material end, v_previo.estado,
          v_previo.estado_manual, v_previo.estado_motivo, v_previo.requiere_protocolo, p_clave,
          app.personal_actual());
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('inicio_id', v_id, 'creados', to_jsonb(v_creados), 'cerrados', to_jsonb(v_cerrados),
                            'pedidos', to_jsonb(v_pedidos), 'omitidos', to_jsonb(v_omitidos),
                            'estado', e.estado, 'repetido', false);
end $$;

-- ── 5. Deshacer ────────────────────────────────────────────────────────────────
create or replace function app.fn_deshacer_inicio_protocolo(p_inicio uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  i public.protocolo_inicios;
  e public.estancias;
  v_quedan uuid[];
  n integer := 0;
begin
  select * into i from public.protocolo_inicios where id = p_inicio and servicio_id = v_servicio;
  if i.id is null then
    raise exception 'No se encontró' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(i.estancia_id);
  select * into i from public.protocolo_inicios where id = i.id for update;
  if i.deshecho_en is not null then
    return jsonb_build_object('inicio_id', i.id, 'repetido', true, 'estado', e.estado);
  end if;
  if not app.es_mio_o_jefe(i.iniciado_por) then
    raise exception 'Solo quien lo inició (o el jefe) puede deshacerlo' using errcode = '42501';
  end if;
  if i.iniciado_en < now() - interval '10 minutes' then
    raise exception 'Ya no se deshace: pasaron más de 10 minutos' using errcode = 'P0001';
  end if;

  -- Lo que ya se pidió (hoja impresa o entregada) se queda: el papel ya salió.
  v_quedan := array(select x.id from public.pendientes x
                     where x.id = any (i.creados) and x.estado = 'abierto'
                       and (app.solicitud_vigente(x.id)).id is not null);
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'anulado',
         cierre_nota = 'Se deshizo «Iniciar protocolo quirúrgico»'
   where id = any (i.creados) and servicio_id = v_servicio and estado = 'abierto' and not id = any (v_quedan);
  get diagnostics n = row_count;

  -- «¿Va a requerir cirugía?» vuelve a preguntarse (reapertura encadenada, 0141).
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                 datos, creado_por, del_jefe)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
         x.datos || jsonb_build_object('reabre', 'protocolo_deshecho'), app.personal_actual(), x.del_jefe
    from public.pendientes x
   where x.id = any (i.cerrados) and x.estado <> 'abierto'
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
  on conflict do nothing;

  update public.protocolo_inicios set deshecho_en = now(), deshecho_por = app.personal_actual() where id = i.id;

  -- Si nada quedó abierto, el paciente vuelve como estaba (requiere protocolo y estado).
  if cardinality(v_quedan) = 0 then
    update public.estancias
       set requiere_protocolo = i.requeria_protocolo,
           estado = case when estado in ('recien_ingresado', 'listo_para_programar')
                              and i.estado_previo not in ('recien_ingresado', 'listo_para_programar')
                         then i.estado_previo else estado end,
           estado_manual = case when estado in ('recien_ingresado', 'listo_para_programar')
                                     and i.estado_previo not in ('recien_ingresado', 'listo_para_programar')
                                then i.estado_manual_previo else estado_manual end,
           estado_motivo = case when estado in ('recien_ingresado', 'listo_para_programar')
                                     and i.estado_previo not in ('recien_ingresado', 'listo_para_programar')
                                then i.estado_motivo_previo else estado_motivo end
     where id = e.id and servicio_id = v_servicio;
  end if;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('inicio_id', i.id, 'cancelados', n, 'quedan', to_jsonb(v_quedan),
                            'estado', e.estado, 'repetido', false);
end $$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
revoke all on function app.protocolo_tipos_regla(public.estancias, boolean) from public, anon, authenticated, service_role;
revoke all on function app.protocolo_renglones() from public, anon, authenticated, service_role;
revoke all on function app.protocolo_propuesto_de(public.estancias) from public, anon, authenticated, service_role;
revoke all on function app.fn_protocolo_propuesto(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_protocolo_propuesto(uuid) to authenticated;
revoke all on function app.fn_iniciar_protocolo(uuid, text[], text, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_iniciar_protocolo(uuid, text[], text, uuid) to authenticated;
revoke all on function app.fn_deshacer_inicio_protocolo(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_deshacer_inicio_protocolo(uuid) to authenticated;
