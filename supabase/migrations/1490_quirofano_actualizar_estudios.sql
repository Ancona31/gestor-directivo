-- 1490 · Quirófano: «Actualizar estudios» de una solicitud de consulta externa, y «Mis solicitudes» completas.
-- (Número provisional: se fija al integrar.) Origen: pedido 86, aprobado por Ángel el 26-dic-2026.
--
--  · app.fn_renovar_estudios_externa sustituye a app.fn_renovar_estudio_externa (1264): varios estudios en un solo guardado, por
--    quien la mandó o por la jefatura (jefe y suplente) de su servicio, también antes de que venzan. Regla de guardados: si otra
--    persona puso otra fecha, se dice cuál, quién y cuándo (1309); repetir contesta lo mismo (1367).
--  · solicitud_externa_estudios: cada cambio, con la fecha de antes, quién y cuándo. De ahí salen «Actualizó», los archivos
--    «Anteriores» y si ya se cumplió lo que faltaba.
--  · Al suspender se puede marcar qué estudio falta (cirugia_suspensiones.faltan); la nota libre se conserva.
--  · Un solo aviso a la jefatura cuando a una suspendida ya no le falta nada. Se quita al reprogramarla o anular la suspensión.
--  · Con el paciente internado y con protocolo de Piso, los estudios se leen de Piso y aquí no se capturan.
--  · El tope de 3 archivos por estudio cuenta los del vigente; los de antes quedan en «Anteriores». Nada se borra.
--  · Las lecturas de «Solicitudes» (1298) contestan también a cada médico con las suyas (p_mias), sin fechas propuestas.
--
-- Varias unidades: unidad y servicio salen de la sesión; lo de otro servicio contesta «no encontrada».

-- ── 1. Tabla ───────────────────────────────────────────────────────────────────────────────────
create table public.solicitud_externa_estudios (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  solicitud_id uuid not null,
  punto text not null check (punto in ('laboratorios', 'vpo', 'vpa')),
  antes date not null,
  fecha date not null check (fecha > antes),
  registrado_por uuid not null,
  registrado_en timestamptz not null default now(),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint solicitud_externa_estudios_id_servicio unique (id, servicio_id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (solicitud_id, servicio_id) references public.solicitudes_externa (id, servicio_id),
  foreign key (registrado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.solicitud_externa_estudios is
  'Quirófano (1490): cada estudio actualizado de una solicitud externa: fecha de antes, fecha nueva, quién y cuándo. Solo se agrega.';
create index solicitud_externa_estudios_solicitud
  on public.solicitud_externa_estudios (servicio_id, solicitud_id, punto, registrado_en desc);

alter table public.solicitud_externa_estudios enable row level security;
alter table public.solicitud_externa_estudios force row level security;
revoke all on public.solicitud_externa_estudios from public, anon, authenticated, service_role;
grant select on public.solicitud_externa_estudios to authenticated;
create policy ver on public.solicitud_externa_estudios for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));

create function app.solicitud_externa_estudio_fijo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'Un estudio registrado no se edita' using errcode = 'P0001';
end $$;
revoke all on function app.solicitud_externa_estudio_fijo() from public, anon, authenticated, service_role;
create trigger fijo before update on public.solicitud_externa_estudios
  for each row execute function app.solicitud_externa_estudio_fijo();
create trigger auditar after insert or update or delete on public.solicitud_externa_estudios
  for each row execute function auditoria.registrar('{actualizado_en,auth_user_id,chat_id,codigo_hash,correo_destino,telegram_usuario,token_hash,variables,version}', '{id}');

-- ── 2. Qué estudio falta, al suspender ─────────────────────────────────────────────────────────
alter table public.cirugia_suspensiones add column faltan text[]
  constraint cirugia_suspensiones_faltan check (
    faltan is null or (tipo = 'suspendida' and cardinality(faltan) between 1 and 3
                       and faltan <@ array['laboratorios', 'vpo', 'vpa']));
comment on column public.cirugia_suspensiones.faltan is
  'Los estudios que faltan para reprogramar una externa suspendida (laboratorios, vpo, vpa), marcados al suspender (1490).';

CREATE OR REPLACE FUNCTION app.suspension_fija()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
begin
  if (new.unidad_id, new.servicio_id, new.cirugia_id, new.programacion_id, new.tipo, new.grupo, new.causa,
      new.detalle, new.que_falta, new.faltan, new.registrada_por, new.registrada_en, new.via, new.clave_idempotencia,
      new.creado_en)
     is distinct from (old.unidad_id, old.servicio_id, old.cirugia_id, old.programacion_id, old.tipo, old.grupo,
                       old.causa, old.detalle, old.que_falta, old.faltan, old.registrada_por, old.registrada_en, old.via,
                       old.clave_idempotencia, old.creado_en)
     or old.anulada_en is not null
     or (old.resuelta_en is not null and new.resuelta_en is distinct from old.resuelta_en) then
    raise exception 'La suspensión registrada no se edita' using errcode = 'P0001';
  end if;
  return new;
end $function$;

drop function app.fn_suspender(uuid, text, text, text, text, text, uuid);
create function app.fn_suspender(p_cirugia uuid, p_tipo text, p_causa text, p_detalle text DEFAULT NULL::text, p_que_falta text DEFAULT NULL::text, p_via text DEFAULT 'mano'::text, p_clave uuid DEFAULT NULL::uuid, p_faltan text[] DEFAULT NULL::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_quien uuid := app.personal_actual();
  c public.cirugias;
  p public.programaciones_quirofano;
  s public.cirugia_suspensiones;
  v_detalle text := nullif(btrim(coalesce(p_detalle, '')), '');
  v_falta text := nullif(btrim(coalesce(p_que_falta, '')), '');
  v_faltan text[];
  v_antes jsonb;
  v_estado_paciente public.estado_estancia;
begin
  if p_clave is not null then
    select * into s from public.cirugia_suspensiones x where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if s.id is not null then
      return jsonb_build_object('suspension_id', s.id, 'cirugia_id', s.cirugia_id, 'tipo', s.tipo,
                                'causa', s.causa, 'causa_texto', app.causa_con_grupo(s.causa), 'repetido', true);
    end if;
  end if;
  if p_tipo is null or p_tipo not in ('suspendida', 'cancelada') then
    raise exception 'Di si se suspendió o se canceló' using errcode = '22023', hint = 'tipo';
  end if;
  if p_causa is null or not (p_causa = any (app.causas_de(p_tipo))) then
    raise exception 'Falta la causa (de la lista oficial)' using errcode = '22023', hint = 'causa';
  end if;
  if p_via is null or p_via not in ('qr', 'mano') then
    raise exception 'Vía no válida' using errcode = '22023';
  end if;
  if length(coalesce(v_detalle, '')) > 300 or length(coalesce(v_falta, '')) > 300 then
    raise exception 'La nota cabe en 300 letras' using errcode = '22023';
  end if;
  if not coalesce(p_faltan, '{}') <@ array['laboratorios', 'vpo', 'vpa'] then
    raise exception 'Ese estudio no existe' using errcode = '22023';
  end if;
  c := app.cirugia_para_cerrar(p_cirugia, v_servicio);
  -- 1490: los estudios que faltan, solo en consulta externa (los de Piso los lleva su protocolo).
  if p_tipo = 'suspendida' and c.origen = 'externa' and cardinality(p_faltan) > 0 then
    v_faltan := array(select x from unnest(array['laboratorios', 'vpo', 'vpa']) x where x = any (p_faltan));
  end if;
  p := app.programacion_viva_de(c);
  if p.id is not null then
    perform app.quirofano_candados(array[p.sala_id || '/' || p.fecha]);
    select * into p from public.programaciones_quirofano where id = p.id for update;
    v_antes := app.programacion_foto(p);
    update public.programaciones_quirofano
       set liberada_en = now(), liberada_motivo = p_tipo::public.fin_programacion
     where id = p.id
    returning * into p;
    insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, motivo,
                                             lote, por)
    values (p.unidad_id, v_servicio, p.id, p_tipo, v_antes, null, left(app.causa_con_grupo(p_causa), 300),
            gen_random_uuid(), v_quien);
  end if;
  update public.cirugias
     set estado = p_tipo::public.estado_cirugia, programacion_actual_id = null,
         veces_suspendida = veces_suspendida + case when p_tipo = 'suspendida' then 1 else 0 end
   where id = c.id
  returning * into c;
  -- El material: confirmado para esa fecha vuelve a «Solicitado» (se reconfirma al reprogramar); en
  -- una cancelada, la solicitud se anula (nada se borra).
  if p_tipo = 'suspendida' then
    update public.solicitudes_material
       set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null,
           opcion_confirmada = null
     where servicio_id = v_servicio and cirugia_id = c.id and anulada_en is null and estado = 'confirmado';
  else
    update public.solicitudes_material set anulada_en = now()
     where servicio_id = v_servicio and cirugia_id = c.id and anulada_en is null;
  end if;
  insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, tipo, grupo, causa,
                                           detalle, que_falta, faltan, registrada_por, via, clave_idempotencia)
  values (c.unidad_id, v_servicio, c.id, p.id, p_tipo, app.causa_grupo(p_causa), p_causa, v_detalle, v_falta, v_faltan,
          v_quien, p_via, p_clave)
  returning * into s;
  perform app.consumir_tokens_cierre(c.id, v_servicio);
  perform app.quirofano_cumplir_pendiente_cierre(c, v_quien,
    'Registrada como ' || p_tipo || ' en Quirófano: ' || app.causa_con_grupo(p_causa));
  if c.estancia_id is not null then
    if p_tipo = 'suspendida' then
      -- Piso: sale de «Programado» a lo que diga su protocolo (y renace «Programar»). Si la causa es
      -- inherente al paciente, además queda DETENIDO (no listo) hasta rehacer lo que falte.
      v_estado_paciente := app.soltar_programado(c.estancia_id);
      if app.quirofano_detener_por_causa(c.estancia_id, v_servicio, p_tipo, p_causa, v_quien) is not null then
        select x.estado into v_estado_paciente from public.estancias x where x.id = c.estancia_id;
      end if;
    else
      -- 0953: cancelada = definitiva; no vuelve a ninguna cola ni queda detenido.
      v_estado_paciente := app.quirofano_soltar_cancelada(c.estancia_id, v_servicio, p_causa);
    end if;
  end if;
  return jsonb_build_object('suspension_id', s.id, 'cirugia_id', c.id, 'tipo', s.tipo, 'causa', s.causa,
                            'causa_texto', app.causa_con_grupo(s.causa), 'repetido', false,
                            'inherente', app.causa_inherente(s.causa), 'estado_paciente', v_estado_paciente);
end $function$;
revoke all on function app.fn_suspender(uuid, text, text, text, text, text, uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function app.fn_suspender(uuid, text, text, text, text, text, uuid, text[]) to authenticated;

-- ── 3. Piezas ──────────────────────────────────────────────────────────────────────────────────
-- El internamiento abierto, con protocolo de Piso, del paciente de una solicitud externa sin operar. No hace falta que la cirugía
-- esté ligada: eso pasa al cerrarla.
create function app.estancia_de_externa(p_cirugia uuid) returns setof public.estancias
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select e.* from public.cirugias c
    join public.estancias e on e.paciente_id = c.paciente_id and e.servicio_id = c.servicio_id and e.unidad_id = c.unidad_id
   where c.id = p_cirugia and c.servicio_id = app.servicio_id() and c.origen = 'externa'
     and c.estado in ('en_cola', 'programada', 'suspendida')
     and e.egreso_en is null and e.invalidada_en is null and e.requiere_protocolo
   order by e.ingreso_en desc limit 1
$$;
revoke all on function app.estancia_de_externa(uuid) from public, anon, authenticated, service_role;

-- Desde cuándo cuenta el estudio vigente: los archivos de antes son de uno anterior.
create function app.estudio_externa_desde(p_solicitud uuid, p_punto text) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(max(x.registrado_en), '-infinity') from public.solicitud_externa_estudios x
   where x.servicio_id = app.servicio_id() and x.solicitud_id = p_solicitud and x.punto = p_punto
$$;
revoke all on function app.estudio_externa_desde(uuid, text) from public, anon, authenticated, service_role;

-- Los estudios marcados al suspender que siguen sin el nuevo.
create function app.faltan_de_externa(p_solicitud uuid) returns text[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((
    select array(select f from unnest(s.faltan) f
                  where app.estudio_externa_desde(se.id, f) <= s.registrada_en)
      from public.solicitudes_externa se
      join public.cirugias c on c.id = se.cirugia_id and c.servicio_id = se.servicio_id and c.estado = 'suspendida'
      join public.cirugia_suspensiones s on s.cirugia_id = c.id and s.servicio_id = c.servicio_id
       and s.tipo = 'suspendida' and s.anulada_en is null and s.resuelta_en is null
     where se.id = p_solicitud and se.servicio_id = app.servicio_id()
     order by s.registrada_en desc limit 1), '{}')
$$;
revoke all on function app.faltan_de_externa(uuid) from public, anon, authenticated, service_role;

-- Todo lo que hoy le falta: lo marcado al suspender y lo vencido.
create function app.pendientes_de_externa(p_solicitud uuid) returns text[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((
    select array(select t.punto
                   from (values (1, 'laboratorios', app.vence_protocolo(se.labs_fecha, c.laboratorios)),
                                (2, 'vpo', app.vence_protocolo(se.vpo_fecha, c.vpo)),
                                (3, 'vpa', app.vence_protocolo(se.vpa_fecha, c.vpa))) t (orden, punto, vence)
                  where t.vence <= app.hoy_de_la_unidad(se.unidad_id) or t.punto = any (app.faltan_de_externa(se.id))
                  order by t.orden)
      from public.solicitudes_externa se cross join lateral app.config_externa(se.servicio_id) c
     where se.id = p_solicitud and se.servicio_id = app.servicio_id()), '{}')
$$;
revoke all on function app.pendientes_de_externa(uuid) from public, anon, authenticated, service_role;

-- Lo que la pantalla necesita además de las fechas: {faltan, por: {punto: {nombre, en}}, piso}. «por», solo si no fue quien la
-- mandó. «piso», solo internado: su cama y, por estudio, su fecha allá (null: todavía no lo tiene).
create function app.estudios_de_externa(p_solicitud uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  se public.solicitudes_externa;
  e public.estancias;
  v_zona text;
begin
  select x.* into se from public.solicitudes_externa x where x.id = p_solicitud and x.servicio_id = v_servicio;
  if se.id is null then
    return null;
  end if;
  v_zona := app.zona_horaria_unidad(se.unidad_id);
  select x.* into e from app.estancia_de_externa(se.cirugia_id) x;
  return jsonb_build_object(
    'faltan', to_jsonb(app.faltan_de_externa(se.id)),
    'por', (select coalesce(jsonb_object_agg(u.punto, jsonb_build_object('nombre', p.nombre_completo, 'en', u.registrado_en)), '{}')
              from (select distinct on (x.punto) x.punto, x.registrado_por, x.registrado_en
                      from public.solicitud_externa_estudios x
                     where x.servicio_id = v_servicio and x.solicitud_id = se.id
                     order by x.punto, x.registrado_en desc) u
              join public.personal p on p.id = u.registrado_por and p.servicio_id = v_servicio
             where u.registrado_por <> se.declarado_por),
    'piso', case when e.id is not null then jsonb_build_object(
      'cama', e.cama,
      'laboratorios', (select app.fecha_local(min((l.x -> k ->> 'tomado_en')::timestamptz), v_zona)
                         from (select app.censo_labs_vigentes(e.id) as x) l, unnest(array['hb', 'tp', 'plaquetas']) k
                        where jsonb_typeof(l.x -> k) = 'object'),
      'vpo', app.censo_valoracion_vigente(e.id, 'vpo') ->> 'fecha',
      'vpa', app.censo_valoracion_vigente(e.id, 'vpa') ->> 'fecha') end);
end $$;
revoke all on function app.estudios_de_externa(uuid) from public, anon, authenticated, service_role;

-- ── 4. Actualizar ──────────────────────────────────────────────────────────────────────────────
drop function app.fn_renovar_estudio_externa(uuid, text, date);
create function app.fn_renovar_estudios_externa(
  p_cirugia uuid, p_fechas jsonb, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  c public.cirugias;
  se public.solicitudes_externa;
  s public.cirugia_suspensiones;
  v_cfg record;
  v_hoy date;
  v_ahora jsonb;
  v_nuevo jsonb := '{}';
  v_ya jsonb;
  v_punto text;
  v_fecha date;
  v_antes date;
  v_vence date;
  v_faltaban text[];
  v_faltan text[];
  v_paciente text;
  v_columnas constant jsonb := '{"laboratorios": ["labs_fecha"], "vpo": ["vpo_fecha"], "vpa": ["vpa_fecha"]}';
begin
  if v_unidad is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  select x.* into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.origen = 'externa'
     for update;
  if c.id is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  select x.* into se from public.solicitudes_externa x
   where x.cirugia_id = c.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
     for update;
  if se.id is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  -- Quien la mandó, si sigue activo como médico de base o jefe; o la jefatura de su servicio.
  if v_yo = se.declarado_por then
    perform app.externa_solicitante(v_servicio);
  elsif not coalesce(app.es_jefe(), false) then
    raise exception 'Solo quien la mandó o la jefatura actualizan sus estudios' using errcode = '42501';
  end if;

  if p_fechas is null or jsonb_typeof(p_fechas) <> 'object' or p_fechas = '{}' then
    raise exception 'Pon la fecha del estudio nuevo' using errcode = '22023';
  end if;
  if p_fechas - '{laboratorios,vpo,vpa}'::text[] <> '{}' then
    raise exception 'Ese estudio no existe' using errcode = '22023';
  end if;
  for v_punto in select k from jsonb_object_keys(p_fechas) k loop
    if jsonb_typeof(p_fechas -> v_punto) <> 'string' or p_fechas ->> v_punto !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Pon la fecha del estudio nuevo' using errcode = '22023';
    end if;
    begin
      v_nuevo := v_nuevo || jsonb_build_object(v_punto, (p_fechas ->> v_punto)::date);
    exception when datetime_field_overflow or invalid_datetime_format then
      raise exception 'Esa fecha no existe' using errcode = '22023';
    end;
  end loop;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{laboratorios,vpo,vpa}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;

  v_ahora := jsonb_build_object('laboratorios', se.labs_fecha, 'vpo', se.vpo_fecha, 'vpa', se.vpa_fecha);
  v_ya := app.guardado_repetido(p_clave, 'renovar_estudios_externa', jsonb_build_array(c.id, v_nuevo));
  if v_ya is not null then
    perform app.revisar_repetido('public.solicitudes_externa', se.id, v_ahora, v_nuevo, v_columnas);
    return v_ya;
  end if;

  if se.retirada_en is not null then
    raise exception 'Esta solicitud ya se retiró' using errcode = 'P0001', hint = 'retirada';
  end if;
  if c.estado not in ('en_cola', 'programada', 'suspendida') then
    raise exception 'Esta cirugía ya se cerró' using errcode = 'P0001', hint = 'cerrada';
  end if;
  if exists (select from app.estancia_de_externa(c.id)) then
    raise exception 'Ya está internado: sus estudios se capturan en Piso' using errcode = 'P0001', hint = 'internado';
  end if;

  perform app.revisar_guardado('quirofano', 'public.solicitudes_externa', se.id, p_visto, v_ahora, v_nuevo, v_columnas);

  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into v_cfg from app.config_externa(v_servicio);
  v_faltan := app.faltan_de_externa(se.id);
  v_faltaban := app.pendientes_de_externa(se.id);
  for v_punto in select k from jsonb_object_keys(v_nuevo) k loop
    v_fecha := (v_nuevo ->> v_punto)::date;
    v_antes := (v_ahora ->> v_punto)::date;
    if v_fecha > v_hoy then
      raise exception 'La fecha del estudio no puede ser futura' using errcode = '22023';
    end if;
    if v_fecha < v_antes then
      raise exception 'La fecha no puede ser anterior a la que ya tenía (%)', app.fecha_en_llano(v_antes) using errcode = '22023';
    end if;
    if v_fecha = v_antes then
      if v_punto = any (v_faltan) then
        raise exception 'Falta el estudio nuevo: tiene que ser después del %', app.fecha_en_llano(v_antes) using errcode = '22023';
      end if;
      continue;  -- Es la que ya estaba.
    end if;
    v_vence := app.vence_protocolo(v_fecha, case v_punto when 'laboratorios' then v_cfg.laboratorios
                                                         when 'vpo' then v_cfg.vpo else v_cfg.vpa end);
    if v_vence <= v_hoy then
      raise exception 'Con esa fecha también está vencido (venció el %)', app.fecha_en_llano(v_vence) using errcode = '22023';
    end if;
    -- La hora del reloj, no la de la transacción: decide qué archivos son de antes.
    insert into public.solicitud_externa_estudios (unidad_id, servicio_id, solicitud_id, punto, antes, fecha, registrado_por, registrado_en)
    values (v_unidad, v_servicio, se.id, v_punto, v_antes, v_fecha, v_yo, clock_timestamp());
  end loop;
  update public.solicitudes_externa
     set labs_fecha = coalesce((v_nuevo ->> 'laboratorios')::date, labs_fecha),
         vpo_fecha = coalesce((v_nuevo ->> 'vpo')::date, vpo_fecha),
         vpa_fecha = coalesce((v_nuevo ->> 'vpa')::date, vpa_fecha)
   where id = se.id and servicio_id = v_servicio and unidad_id = v_unidad
     and (labs_fecha, vpo_fecha, vpa_fecha) is distinct from
         (coalesce((v_nuevo ->> 'laboratorios')::date, labs_fecha), coalesce((v_nuevo ->> 'vpo')::date, vpo_fecha),
          coalesce((v_nuevo ->> 'vpa')::date, vpa_fecha));

  -- Suspendida a la que ya no le falta nada: un aviso, una sola vez por suspensión. Si solo hay una nota libre, no se sabe qué
  -- falta y no se avisa; si lo completó la jefatura, ya lo vio.
  v_faltan := app.pendientes_de_externa(se.id);
  if c.estado = 'suspendida' and cardinality(v_faltaban) > 0 and cardinality(v_faltan) = 0 and not coalesce(app.es_jefe(), false) then
    select x.* into s from public.cirugia_suspensiones x
     where x.cirugia_id = c.id and x.servicio_id = v_servicio and x.tipo = 'suspendida'
       and x.anulada_en is null and x.resuelta_en is null;
    if s.id is not null and (s.faltan is not null or s.que_falta is null) then
      select x.paciente into v_paciente from app.solicitudes_servicio_detalle(null, null, array[se.id], true) x;
      -- Con una nota libre no se sabe si falta algo más: se dice lo que se anotó, no que ya está completa.
      perform app.fn_notificar(v_servicio, 'externa_completa', 'atencion',
        left(case when s.que_falta is null then 'Ya no le falta nada: ' else 'Ya tiene sus estudios: ' end || v_paciente, 200),
        'externa_completa:' || s.id,
        case when s.que_falta is null then 'Estaba suspendida y ya tiene sus estudios al día. Se puede reprogramar.'
             else 'Estaba suspendida. Al suspenderla se anotó: «' || s.que_falta || '».' end, null, 'cirugia', c.id);
      v_ya := '{"avisada": true}';
    end if;
  end if;
  v_ya := jsonb_build_object('faltan', to_jsonb(v_faltan), 'avisada', false) || coalesce(v_ya, '{}');
  perform app.guardado_listo(p_clave, v_ya);
  return v_ya;
end $$;
revoke all on function app.fn_renovar_estudios_externa(uuid, jsonb, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_renovar_estudios_externa(uuid, jsonb, jsonb, uuid) to authenticated;
comment on function app.fn_renovar_estudios_externa(uuid, jsonb, jsonb, uuid) is
  'Actualiza las fechas de estudios (laboratorios, vpo, vpa) de una solicitud externa sin operar: quien la mandó o la jefatura. Avisa una vez si a una suspendida ya no le falta nada.';

-- En cuanto deja de estar suspendida (se reprograma, se anula la suspensión o se retira), el aviso ya no hace falta.
create function app.suspension_quitar_aviso() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.notificaciones n set resuelta_en = now()
   where n.servicio_id = new.servicio_id and n.tipo = 'externa_completa' and n.recurso_id = new.id and n.resuelta_en is null;
  return null;
end $$;
revoke all on function app.suspension_quitar_aviso() from public, anon, authenticated, service_role;
create trigger quitar_aviso_completa after update of estado on public.cirugias
  for each row when (old.estado = 'suspendida' and new.estado <> 'suspendida')
  execute function app.suspension_quitar_aviso();

-- ── 5. Archivos: 3 por estudio vigente; los de antes, aparte ───────────────────────────────────
CREATE OR REPLACE FUNCTION app.fn_reservar_archivo_externa(p_solicitud uuid, p_punto text, p_mime text, p_bytes bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.externa_solicitante(v_servicio);
  s public.solicitudes_externa;
  v_por_punto integer;
  v_bytes bigint;
  a public.archivos;
begin
  if p_punto is null or p_punto not in ('laboratorios', 'vpo', 'vpa') then
    raise exception 'El archivo es de laboratorios, valoración preoperatoria o preanestésica' using errcode = '22023';
  end if;
  select * into s from public.solicitudes_externa x
   where x.id = p_solicitud and x.servicio_id = v_servicio for update;
  if not found then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  if s.declarado_por <> v_yo and not app.es_jefe() then
    raise exception 'Solo quien mandó la solicitud o la jefatura suben sus archivos' using errcode = '42501';
  end if;
  if p_mime is distinct from 'application/pdf' then
    raise exception 'Sube un PDF o una captura' using errcode = '22023';
  end if;
  select count(*) filter (where a2.recurso_tipo = 'solicitud_externa_' || p_punto), coalesce(sum(a2.bytes), 0)
    into v_por_punto, v_bytes
    from public.archivos a2
   where a2.servicio_id = v_servicio and a2.recurso_id = s.id and a2.recurso_tipo like 'solicitud\_externa\_%'
     and a2.creado_en > app.estudio_externa_desde(s.id, substr(a2.recurso_tipo, 19))  -- 1490: los de antes no cuentan
     and a2.anulado_en is null and (a2.subido_en is not null or a2.creado_en > now() - interval '2 hours');
  if v_por_punto >= 3 then
    raise exception 'Ya hay 3 archivos en este punto' using errcode = '22023', hint = 'cuota_archivos';
  end if;
  if v_bytes + coalesce(p_bytes, 0) > 31457280 then
    raise exception 'La solicitud llegó al límite de archivos (30 MB)' using errcode = '22023', hint = 'cuota_archivos';
  end if;
  a := app.insertar_archivo(v_servicio, 'documento', p_mime, p_bytes, 'solicitud_externa_' || p_punto, s.id, v_yo);
  return jsonb_build_object('archivo_id', a.id, 'bucket', a.bucket, 'ruta', a.ruta, 'mime', a.mime, 'bytes', a.bytes);
end $function$;

drop function app.archivos_de_solicitud_externa(uuid);
create function app.archivos_de_solicitud_externa(p_solicitud uuid)
returns table (archivo_id uuid, punto text, mime text, bytes bigint, subido_en timestamptz, anulado boolean, fecha date, anterior boolean)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  -- De qué fecha es cada uno: la que tenía el estudio cuando se subió.
  select a.id, substr(a.recurso_tipo, 19), a.mime, a.bytes, a.subido_en, a.anulado_en is not null,
         coalesce(n.antes, case substr(a.recurso_tipo, 19) when 'laboratorios' then se.labs_fecha when 'vpo' then se.vpo_fecha
                                                           else se.vpa_fecha end),
         n.antes is not null
    from public.archivos a
    join public.solicitudes_externa se on se.id = a.recurso_id and se.servicio_id = a.servicio_id
    left join lateral (
      select x.antes from public.solicitud_externa_estudios x
       where x.servicio_id = a.servicio_id and x.solicitud_id = se.id and x.punto = substr(a.recurso_tipo, 19)
         and x.registrado_en >= a.creado_en
       order by x.registrado_en limit 1) n on true
   where a.servicio_id = app.servicio_id() and a.recurso_id = p_solicitud
     and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
     and a.subido_en is not null
   order by a.subido_en
$$;
revoke all on function app.archivos_de_solicitud_externa(uuid) from public, anon, authenticated, service_role;
grant execute on function app.archivos_de_solicitud_externa(uuid) to authenticated;

-- ── 6. Avisos al programar ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION app.quirofano_aviso_vigencia(p_cirugia uuid, p_fecha date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  e public.estancias;
  se public.solicitudes_externa;
  c record;
  v_dias integer;
  v_viejo timestamptz;
  v_vence date;
  l jsonb;
begin
  if p_fecha is null or v_servicio is null then
    return '[]'::jsonb;
  end if;
  -- Consulta externa: los tres puntos del protocolo con las vigencias del servicio. Un estudio vale
  -- hasta el día anterior a su vencimiento (vigencias.ts): el día de la cirugía ya no vale.
  select x.* into se from public.solicitudes_externa x
   where x.cirugia_id = p_cirugia and x.servicio_id = v_servicio;
  -- 1490: el que ya está internado sigue la regla de Piso.
  select x.* into e from app.estancia_de_externa(p_cirugia) x;
  if se.id is not null and e.id is null then
    select * into c from app.config_externa(v_servicio);
    return coalesce((
      select jsonb_agg(jsonb_build_object('clave', 'vence_antes', 'texto',
               t.sujeto || ' el ' || app.fecha_dia_mes(t.vence) || ', antes de la cirugía.') order by t.orden)
        from (values (1, 'Los laboratorios vencen', app.vence_protocolo(se.labs_fecha, c.laboratorios)),
                     (2, 'La valoración preoperatoria vence', app.vence_protocolo(se.vpo_fecha, c.vpo)),
                     (3, 'La valoración preanestésica vence', app.vence_protocolo(se.vpa_fecha, c.vpa)))
             t (orden, sujeto, vence)
       where t.vence <= p_fecha), '[]'::jsonb);
  end if;
  -- Piso (como 0902): vigencia del servicio (banderas.censo.vigencia_labs_dias, 30 de fábrica)
  -- sobre el más viejo de Hb, TP y plaquetas.
  if e.id is null then
    select x.* into e
      from public.cirugias cx
      join public.estancias x on x.id = cx.estancia_id and x.servicio_id = cx.servicio_id
     where cx.id = p_cirugia and cx.servicio_id = v_servicio;
  end if;
  if e.id is null or not e.requiere_protocolo then
    return '[]'::jsonb;
  end if;
  v_dias := greatest(coalesce((app.config_censo(e.servicio_id) ->> 'vigencia_labs_dias')::integer, 30), 1);
  l := app.censo_labs_vigentes(e.id);
  select min((l -> k ->> 'tomado_en')::timestamptz) into v_viejo
    from unnest(array['hb', 'tp', 'plaquetas']) k where l -> k is not null;
  if v_viejo is null then
    return '[]'::jsonb;
  end if;
  v_vence := app.fecha_local(v_viejo, app.zona_horaria_unidad(e.unidad_id)) + v_dias;
  if v_vence >= p_fecha then
    return '[]'::jsonb;
  end if;
  return jsonb_build_array(jsonb_build_object('clave', 'vence_antes', 'texto',
    'Los laboratorios vencen el ' || app.fecha_dia_mes(v_vence) || ', antes de la cirugía.'));
end $function$;

-- ── 7. «Solicitudes» y «Mis solicitudes» leen lo mismo ─────────────────────────────────────────
-- Las del servicio, la jefatura; las suyas, cada quien.
create function app.ve_solicitudes(p_mias boolean) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when p_mias then coalesce(app.ambito(), '') in ('jefe', 'personal') and app.personal_actual() is not null
              when not p_mias then coalesce(app.ambito(), '') = 'jefe' and coalesce(app.es_jefe(), false)
              else false end
$$;
revoke all on function app.ve_solicitudes(boolean) from public, anon, authenticated, service_role;

drop function app.concentrado_solicitudes(integer);
drop function app.concentrado_buscar(text, integer);
drop function app.solicitudes_del_servicio(date, date);
drop function app.solicitudes_servicio_detalle(date, date, uuid[]);
drop function app.solicitudes_servicio_cierres();

create function app.solicitudes_servicio_cierres(p_mias boolean DEFAULT false)
 RETURNS TABLE(solicitud_id uuid, abierta boolean, cerrada_el date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_zona text := app.zona_horaria_unidad(v_unidad);
begin
  if v_servicio is null or v_unidad is null or not app.ve_solicitudes(p_mias) then
    raise exception 'Solo la jefatura y su suplente ven el concentrado' using errcode = '42501';
  end if;
  return query
  select se.id,
         se.retirada_en is null and cx.estado not in ('realizada', 'cancelada'),
         -- El mismo día que «operada_el» o «cerrada_el» del renglón completo.
         case
           when se.retirada_en is not null then app.fecha_local(se.retirada_en, v_zona)
           when cx.estado = 'realizada' then
             coalesce(app.fecha_local(cx.entrada_quirofano, v_zona),
                      (select p.fecha from public.programaciones_quirofano p
                        where p.cirugia_id = cx.id and p.servicio_id = v_servicio and p.unidad_id = v_unidad
                          and p.liberada_en is null),
                      app.fecha_local(cx.cerrada_en, v_zona))
           when cx.estado = 'cancelada' then
             (select case when u.tipo = 'cancelada' then app.fecha_local(u.registrada_en, v_zona) end
                from (select s.tipo, s.registrada_en from public.cirugia_suspensiones s
                       where s.cirugia_id = cx.id and s.servicio_id = v_servicio and s.unidad_id = v_unidad
                         and s.anulada_en is null
                       order by s.registrada_en desc limit 1) u)
         end
    from public.solicitudes_externa se
    join public.cirugias cx on cx.id = se.cirugia_id and cx.servicio_id = v_servicio and cx.unidad_id = v_unidad
   where se.servicio_id = v_servicio and se.unidad_id = v_unidad
     and (not p_mias or se.declarado_por = app.personal_actual());
end $function$;
revoke all on function app.solicitudes_servicio_cierres(boolean) from public, anon, authenticated, service_role;

create function app.solicitudes_servicio_detalle(p_desde date, p_hasta date, p_solicitudes uuid[], p_mias boolean DEFAULT false)
 RETURNS TABLE(solicitud_id uuid, cirugia_id uuid, version integer, paciente_id uuid, paciente text, edad integer, nss text, agregado text, estado text, estado_cirugia estado_cirugia, cerrada_por text, motivo text, que_falta text, medico_id uuid, medico text, mia boolean, cirujano_id uuid, cirujano text, enviada_el date, enviada_en timestamp with time zone, programada_el date, fecha_cirugia date, turno text, inicio timestamp with time zone, programacion_estado text, sala text, operada_el date, suspendida_el date, cerrada_el date, espera_dias_habiles integer, espera_corre boolean, espera_semaforo text, incapacidad_tipo text, incapacidad_inicio date, dias_incapacidad integer, prolongada boolean, diagnostico_cie10 text, diagnostico text, diagnostico_catalogo text, diagnostico_grupo text, diagnostico_grupo_texto text, procedimiento_cie9 text, procedimiento text, procedimiento_catalogo text, prioritaria boolean, ruta text, laboratorios_fecha date, vpo_fecha date, vpa_fecha date, laboratorios_vence date, vpo_vence date, vpa_vence date, archivos integer, requiere_material boolean, material_nombre text, material_estado estado_material, sangre_paquetes smallint, sangre_tipo text, veces_suspendida integer, historial jsonb, estudios jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  v_zona text;
  v_hoy date;
  c record;
begin
  if v_servicio is null or v_unidad is null or not app.ve_solicitudes(p_mias) then
    raise exception 'Solo la jefatura y su suplente ven el concentrado' using errcode = '42501';
  end if;
  if p_desde is not null and p_hasta is not null and p_hasta < p_desde then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  v_zona := app.zona_horaria_unidad(v_unidad);
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into c from app.config_externa(v_servicio);
  return query
  with base as (
    select se.id as solicitud_id, cx.id as cirugia_id, cx.version, pa.id as paciente_id,
           pa.nombre_completo as paciente, se.edad::integer as edad, pa.nss, pa.agregado,
           -- 1490: a quien la mandó, una fecha solo propuesta le sigue diciendo «en cola».
           case when p_mias and cx.estado = 'programada' and p.id is null then 'en_cola' else cx.estado end as estado_cirugia,
           se.declarado_por as medico_id, pm.nombre_completo as medico,
           se.declarado_por = v_yo as mia, cx.cirujano_id, pc.nombre_completo as cirujano,
           se.enviada_el, se.declarado_en as enviada_en, se.retirada_en, se.retirada_por, se.retiro_motivo,
           cx.diagnostico_cie10, cx.diagnostico_texto, cx.procedimiento_planeado_cie9, cx.procedimiento_planeado_id,
           cx.procedimiento_planeado_texto, cx.prioridad_solicitada as prioritaria,
           case cx.modalidad when 'ambulatoria' then 'ambulatoria' else 'con_ingreso' end as ruta,
           se.labs_fecha, se.vpo_fecha, se.vpa_fecha, cx.requiere_material, cx.sangre_paquetes,
           cx.sangre_tipo, cx.veces_suspendida::integer as veces_suspendida,
           cx.entrada_quirofano, cx.cerrada_en,
           -- La programación viva (una por cirugía); la operada la conserva.
           p.fecha as p_fecha, p.turno::text as p_turno, p.inicio as p_inicio, p.estado::text as p_estado,
           p.programada_en as p_en, (select s.nombre from public.salas s where s.id = p.sala_id
                                                                     and s.unidad_id = v_unidad) as p_sala,
           -- La suspensión o cancelación vigente (la última que no se anuló).
           su.tipo as s_tipo, su.causa as s_causa, su.que_falta as s_falta, su.registrada_en as s_en,
           inc.tipo as i_tipo, inc.inicio as i_inicio, inc.cerrada_en as i_cerrada,
           m.nombre as m_nombre, m.estado as m_estado,
           (select count(*)::integer from public.archivos a
             where a.servicio_id = v_servicio and a.recurso_id = se.id
               and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
               and a.subido_en is not null and a.anulado_en is null) as archivos
      from public.solicitudes_externa se
      join public.cirugias cx on cx.id = se.cirugia_id and cx.servicio_id = v_servicio and cx.unidad_id = v_unidad
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
      left join public.personal pm on pm.id = se.declarado_por and pm.servicio_id = v_servicio
      left join public.personal pc on pc.id = cx.cirujano_id and pc.servicio_id = v_servicio
      left join public.programaciones_quirofano p
        on p.cirugia_id = cx.id and p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.liberada_en is null
       and (not p_mias or p.estado = 'programada')  -- 1490: a quien la mandó, solo la fecha firme
      left join lateral (
        select s.tipo, s.causa, s.que_falta, s.registrada_en from public.cirugia_suspensiones s
         where s.cirugia_id = cx.id and s.servicio_id = v_servicio and s.unidad_id = v_unidad
           and s.anulada_en is null
         order by s.registrada_en desc limit 1) su on true
      left join lateral (
        -- La incapacidad de la solicitud, abierta o ya cerrada (retirar la cierra): la estadística
        -- la quiere aunque la solicitud se haya cerrado.
        select i.tipo, i.inicio, i.cerrada_en from public.incapacidades i
         where i.cirugia_id = cx.id and i.servicio_id = v_servicio
         order by (i.cerrada_en is null) desc, i.creado_en desc limit 1) inc on true
      left join lateral (
        select x.nombre, x.estado from public.solicitudes_material x
         where x.cirugia_id = cx.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
         order by (x.anulada_en is null) desc, x.creado_en desc limit 1) m on true
     where se.servicio_id = v_servicio and se.unidad_id = v_unidad
       and (not p_mias or se.declarado_por = v_yo)  -- 1490
       and (p_desde is null or se.enviada_el >= p_desde)
       and (p_hasta is null or se.enviada_el <= p_hasta)
       and (p_solicitudes is null or se.id = any (p_solicitudes))  -- 1298
  ), derivado as (
    select b.*,
           case
             when b.retirada_en is not null then
               case when b.retirada_por = b.medico_id then 'retirada' else 'cancelada' end
             when b.estado_cirugia = 'realizada' then 'operada'
             when b.estado_cirugia = 'cancelada' then 'cancelada'
             when b.estado_cirugia = 'suspendida' then 'suspendida'
             when b.estado_cirugia = 'programada' or b.p_fecha is not null then 'programada'
             else 'en_cola'
           end as est,
           case
             when b.retirada_en is not null then
               case when b.retirada_por = b.medico_id then 'medico' else 'jefatura' end
             when b.estado_cirugia = 'cancelada' then 'quirofano'
           end as por,
           case when b.estado_cirugia = 'realizada'
                then coalesce(app.fecha_local(b.entrada_quirofano, v_zona), b.p_fecha,
                              app.fecha_local(b.cerrada_en, v_zona)) end as operada,
           case when b.retirada_en is not null then app.fecha_local(b.retirada_en, v_zona)
                when b.estado_cirugia = 'cancelada' and b.s_tipo = 'cancelada' then app.fecha_local(b.s_en, v_zona)
           end as cerrada
      from base b
  ), calc as (
    select e.*,
           case when e.est in ('programada', 'operada') and e.p_en is not null
                then app.fecha_local(e.p_en, v_zona) end as programada,
           -- Hasta cuándo corre la espera: hoy sin fecha; el día en que se le dio la fecha; el cierre.
           case when e.est in ('en_cola', 'suspendida') then v_hoy
                when e.est in ('programada', 'operada')
                  then coalesce(app.fecha_local(e.p_en, v_zona), e.operada, v_hoy)
                else coalesce(e.cerrada, v_hoy) end as espera_hasta,
           -- Hasta cuándo cuenta la incapacidad: su cierre, la cirugía o el cierre de la solicitud.
           case when e.i_inicio is not null then
             least(coalesce(app.fecha_local(e.i_cerrada, v_zona), v_hoy), coalesce(e.operada, e.cerrada, v_hoy))
           end as inc_hasta
      from derivado e
  )
  select k.solicitud_id, k.cirugia_id, k.version, k.paciente_id, k.paciente, k.edad, k.nss, k.agregado,
         k.est, k.estado_cirugia, k.por,
         case when k.retirada_en is not null then k.retiro_motivo
              when k.est in ('suspendida', 'cancelada') and k.s_causa is not null then app.causa_con_grupo(k.s_causa)
         end,
         case when k.est = 'suspendida' then k.s_falta end,
         k.medico_id, coalesce(k.medico, ''), coalesce(k.mia, false), k.cirujano_id, k.cirujano,
         k.enviada_el, k.enviada_en, k.programada,
         case when k.est in ('programada', 'operada') then k.p_fecha end,
         case when k.est in ('programada', 'operada') then k.p_turno end,
         case when k.est in ('programada', 'operada') then k.p_inicio end,
         case when k.est in ('programada', 'operada') then k.p_estado end,
         case when k.est in ('programada', 'operada') then k.p_sala end,
         k.operada,
         case when k.est = 'suspendida' then app.fecha_local(k.s_en, v_zona) end,
         k.cerrada,
         app.dias_habiles_entre_unidad(v_unidad, k.enviada_el, greatest(k.espera_hasta, k.enviada_el)),
         k.est in ('en_cola', 'suspendida'),
         case when k.est in ('en_cola', 'suspendida') then
           app.semaforo_espera(app.dias_habiles_entre_unidad(v_unidad, k.enviada_el, v_hoy), c.espera) end,
         case k.i_tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end,
         k.i_inicio,
         case when k.i_inicio is not null then app.dias_de_incapacidad(k.i_inicio, k.inc_hasta) end,
         k.i_inicio is not null and app.dias_de_incapacidad(k.i_inicio, k.inc_hasta) > c.prolongada,
         coalesce(k.diagnostico_cie10, ''), coalesce(k.diagnostico_texto, ''),
         coalesce(app.diagnostico_de_cirugia(null, k.diagnostico_cie10), ''),
         coalesce(left(k.diagnostico_cie10, 3), ''),
         coalesce((select d.descripcion from public.cat_diagnosticos d where d.cie10 = left(k.diagnostico_cie10, 3)), ''),
         coalesce(k.procedimiento_planeado_cie9, ''), coalesce(k.procedimiento_planeado_texto, ''),
         coalesce(app.quirofano_nombre_cie9(null, k.procedimiento_planeado_cie9), ''),
         k.prioritaria, k.ruta,
         k.labs_fecha, k.vpo_fecha, k.vpa_fecha,
         app.vence_protocolo(k.labs_fecha, c.laboratorios),
         app.vence_protocolo(k.vpo_fecha, c.vpo),
         app.vence_protocolo(k.vpa_fecha, c.vpa),
         k.archivos, k.requiere_material, k.m_nombre, k.m_estado, k.sangre_paquetes, k.sangre_tipo,
         k.veces_suspendida,
         (select coalesce(jsonb_agg(h.x order by h.en, h.orden), '[]'::jsonb) from (
            select k.enviada_en as en, 0 as orden, jsonb_build_object(
                     'en', k.enviada_en, 'tipo', 'solicitada', 'texto', null, 'por', k.medico) as x
            union all
            select pq.programada_en, 1, jsonb_build_object(
                     'en', pq.programada_en, 'tipo', 'programada', 'texto', null,
                     'fecha', pq.fecha, 'turno', pq.turno, 'inicio', pq.inicio,
                     'por', (select x.nombre_completo from public.personal x where x.id = pq.programada_por))
              from public.programaciones_quirofano pq
             where pq.cirugia_id = k.cirugia_id and pq.servicio_id = v_servicio and pq.unidad_id = v_unidad
               and (not p_mias or pq.estado = 'programada')
            union all
            select pq.liberada_en, 2, jsonb_build_object(
                     'en', pq.liberada_en, 'tipo', 'desprogramada', 'texto', null, 'por', null)
              from public.programaciones_quirofano pq
             where pq.cirugia_id = k.cirugia_id and pq.servicio_id = v_servicio and pq.unidad_id = v_unidad
               and (not p_mias or pq.estado = 'programada')
               and pq.liberada_motivo = 'desprogramada'
            union all
            select s.registrada_en, 3, jsonb_build_object(
                     'en', s.registrada_en, 'tipo', s.tipo, 'texto', app.causa_con_grupo(s.causa),
                     'por', (select x.nombre_completo from public.personal x where x.id = s.registrada_por))
              from public.cirugia_suspensiones s
             where s.cirugia_id = k.cirugia_id and s.servicio_id = v_servicio and s.unidad_id = v_unidad
               and s.anulada_en is null
            union all
            select coalesce(k.entrada_quirofano, k.cerrada_en), 4, jsonb_build_object(
                     'en', coalesce(k.entrada_quirofano, k.cerrada_en), 'tipo', 'operada', 'texto', null,
                     'por', k.cirujano)
             where k.estado_cirugia = 'realizada' and coalesce(k.entrada_quirofano, k.cerrada_en) is not null
            union all
            select k.retirada_en, 5, jsonb_build_object(
                     'en', k.retirada_en, 'tipo', case when k.retirada_por = k.medico_id then 'retirada' else 'quitada' end,
                     'texto', k.retiro_motivo,
                     'por', (select x.nombre_completo from public.personal x where x.id = k.retirada_por))
             where k.retirada_en is not null
          ) h),
         case when k.est in ('en_cola', 'programada', 'suspendida') then app.estudios_de_externa(k.solicitud_id) end
    from calc k
   order by k.enviada_el desc, k.enviada_en desc, k.solicitud_id;
end $function$;
revoke all on function app.solicitudes_servicio_detalle(date, date, uuid[], boolean) from public, anon, authenticated, service_role;

create function app.solicitudes_del_servicio(p_desde date DEFAULT NULL::date, p_hasta date DEFAULT NULL::date)
 RETURNS TABLE(solicitud_id uuid, cirugia_id uuid, version integer, paciente_id uuid, paciente text, edad integer, nss text, agregado text, estado text, estado_cirugia estado_cirugia, cerrada_por text, motivo text, que_falta text, medico_id uuid, medico text, mia boolean, cirujano_id uuid, cirujano text, enviada_el date, enviada_en timestamp with time zone, programada_el date, fecha_cirugia date, turno text, inicio timestamp with time zone, programacion_estado text, sala text, operada_el date, suspendida_el date, cerrada_el date, espera_dias_habiles integer, espera_corre boolean, espera_semaforo text, incapacidad_tipo text, incapacidad_inicio date, dias_incapacidad integer, prolongada boolean, diagnostico_cie10 text, diagnostico text, diagnostico_catalogo text, diagnostico_grupo text, diagnostico_grupo_texto text, procedimiento_cie9 text, procedimiento text, procedimiento_catalogo text, prioritaria boolean, ruta text, laboratorios_fecha date, vpo_fecha date, vpa_fecha date, laboratorios_vence date, vpo_vence date, vpa_vence date, archivos integer, requiere_material boolean, material_nombre text, material_estado estado_material, sangre_paquetes smallint, sangre_tipo text, veces_suspendida integer, historial jsonb, estudios jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null then
    raise exception 'Solo la jefatura y su suplente ven el concentrado' using errcode = '42501';
  end if;
  return query select * from app.solicitudes_servicio_detalle(p_desde, p_hasta, null);
end $function$;
revoke all on function app.solicitudes_del_servicio(date, date) from public, anon, authenticated, service_role;
grant execute on function app.solicitudes_del_servicio(date, date) to authenticated;

create function app.concentrado_solicitudes(p_meses integer DEFAULT 0, p_mias boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_hoy date;
  v_meses integer;
  v_antes date;     -- las cerradas de este día en adelante ya se mostraron
  v_ultima date;    -- la cerrada más reciente que falta por mostrar
  v_ids uuid[];
  v_anteriores integer;
begin
  if v_servicio is null or not app.ve_solicitudes(p_mias) then
    raise exception 'Solo la jefatura y su suplente ven el concentrado' using errcode = '42501';
  end if;
  if p_meses is null or p_meses < 0 or p_meses > 1200 then
    raise exception 'Periodo no válido' using errcode = '22023';
  end if;
  v_hoy := app.hoy_de_la_unidad(app.unidad_id());
  v_meses := p_meses + 3;
  if p_meses > 0 then
    v_antes := (v_hoy - make_interval(months => p_meses))::date;
    select max(x.cerrada_el) into v_ultima from app.solicitudes_servicio_cierres(p_mias) x
     where not x.abierta and x.cerrada_el < v_antes;
    if v_ultima is null then
      v_meses := p_meses;  -- ya no hay más
    else
      while (v_hoy - make_interval(months => v_meses))::date > v_ultima loop
        v_meses := v_meses + 3;
      end loop;
    end if;
  end if;
  select coalesce(array_agg(x.solicitud_id) filter (where
           case when p_meses = 0 then x.abierta or x.cerrada_el is null
                                      or x.cerrada_el >= (v_hoy - make_interval(months => v_meses))::date
                else not x.abierta and x.cerrada_el < v_antes
                     and x.cerrada_el >= (v_hoy - make_interval(months => v_meses))::date end), '{}'),
         count(*) filter (where not x.abierta
                            and x.cerrada_el < (v_hoy - make_interval(months => v_meses))::date)
    into v_ids, v_anteriores
    from app.solicitudes_servicio_cierres(p_mias) x;
  return jsonb_build_object(
    'desde', (v_hoy - make_interval(months => v_meses))::date,
    'meses', v_meses,
    'anteriores', v_anteriores,
    'filas', (select coalesce(jsonb_agg(to_jsonb(d) order by d.enviada_el desc, d.enviada_en desc, d.solicitud_id), '[]')
                from app.solicitudes_servicio_detalle(null, null, v_ids, p_mias) d));
end $function$;
revoke all on function app.concentrado_solicitudes(integer, boolean) from public, anon, authenticated, service_role;
grant execute on function app.concentrado_solicitudes(integer, boolean) to authenticated;

create function app.concentrado_buscar(p_texto text, p_meses integer, p_mias boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_q text := lower(app.sin_acentos(btrim(left(coalesce(p_texto, ''), 120))));
  v_digitos text := regexp_replace(v_q, '\D', '', 'g');
  v_palabras text[] := regexp_split_to_array(v_q, '\s+');
  v_antes date;
  v_ids uuid[];
  v_total integer;
begin
  if v_servicio is null or v_unidad is null or not app.ve_solicitudes(p_mias) then
    raise exception 'Solo la jefatura y su suplente ven el concentrado' using errcode = '42501';
  end if;
  if p_meses is null or p_meses < 0 or p_meses > 1200 or length(v_q) < 3 then
    raise exception 'Búsqueda no válida' using errcode = '22023';
  end if;
  v_antes := (app.hoy_de_la_unidad(v_unidad) - make_interval(months => p_meses))::date;
  with candidatas as materialized (
    select x.solicitud_id, x.cerrada_el, pa.nss, pa.agregado, pa.nombre_completo,
           cx.diagnostico_cie10 as dx, cx.diagnostico_texto as dx_texto,
           cx.procedimiento_planeado_cie9 as cx9, cx.procedimiento_planeado_texto as cx_texto
      from app.solicitudes_servicio_cierres(p_mias) x
      join public.solicitudes_externa se on se.id = x.solicitud_id and se.servicio_id = v_servicio
                                        and se.unidad_id = v_unidad
      join public.cirugias cx on cx.id = se.cirugia_id and cx.servicio_id = v_servicio and cx.unidad_id = v_unidad
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
     where not x.abierta and x.cerrada_el < v_antes
  ), dxs as materialized (
    select d.dx, app.diagnostico_de_cirugia(null, d.dx) as nombre from (select distinct dx from candidatas) d
  ), cxs as materialized (
    select d.cx9, app.quirofano_nombre_cie9(null, d.cx9) as nombre from (select distinct cx9 from candidatas) d
  ), hallada as (
    select c.solicitud_id, c.cerrada_el
      from candidatas c
      left join dxs on dxs.dx = c.dx
      left join cxs on cxs.cx9 = c.cx9
     where (length(v_digitos) >= 3 and strpos(c.nss, v_digitos) > 0)
        or strpos(lower(app.sin_acentos(c.nombre_completo)), v_q) > 0
        or strpos(lower(coalesce(c.agregado, '')), v_q) > 0
        or (select bool_and(strpos(t.clinico, p) > 0)
              from unnest(v_palabras) p,
                   (select lower(app.sin_acentos(concat_ws(' ', c.dx, c.dx_texto, dxs.nombre,
                                                           c.cx9, c.cx_texto, cxs.nombre))) as clinico) t)
  )
  select (select array_agg(h.solicitud_id) from (select * from hallada order by cerrada_el desc, solicitud_id limit 50) h),
         (select count(*) from hallada)
    into v_ids, v_total;
  return jsonb_build_object(
    'total', v_total,
    'filas', (select coalesce(jsonb_agg(to_jsonb(d) order by d.enviada_el desc, d.enviada_en desc, d.solicitud_id), '[]')
                from app.solicitudes_servicio_detalle(null, null, coalesce(v_ids, '{}'), p_mias) d));
end $function$;
revoke all on function app.concentrado_buscar(text, integer, boolean) from public, anon, authenticated, service_role;
grant execute on function app.concentrado_buscar(text, integer, boolean) to authenticated;
