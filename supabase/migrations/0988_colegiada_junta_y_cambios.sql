-- 0988 · Quirófano, etapa 4 (Q4B): el panel del moderador en la junta
-- (docs/especificacion/quirofano-colegiada.md §5, §6.3 y §6.4; origen/colegiada.md §6 y §10).
--
--  · Compromisos: el moderador los anota (quién, a qué, para cuándo y de qué cirugía), los corrige o
--    los quita mientras siguen pendientes, y al iniciar la junta siguiente revisa los de la sesión
--    pasada (cumplido / no cumplido). Nadie más los marca.
--  · Asistentes: la palomita del moderador sobre el directorio (app.colegiada_directorio, 0985).
--  · Suspendidas de otros servicios: las anota a mano el moderador (las de los servicios de Argus
--    salen solas de cirugia_suspensiones en la lectura del panel).
--  · Cerrar: app.fn_cerrar_colegiada con la MISMA firma de 0982 y su mismo cuerpo (autoriza lo
--    propuesto de sus días; si no se cierra, se congela), más el resumen en su respuesta (cuántas se
--    autorizan, cuántos compromisos y quiénes asistieron). La lectura previa del resumen está en
--    app.panel_colegiada (0989).
--
-- Todas: el moderador de la sesión en su primera línea (app.exigir_moderador()) y su unidad; todo id
-- se busca dentro de ella (uno de la vecina = no existe, P0002).

-- ── 1. Piezas internas ─────────────────────────────────────────────────────────
-- ¿Es del directorio de la junta de esa unidad? Interna.
create or replace function app.colegiada_en_directorio(p_unidad uuid, p_personal uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from app.colegiada_directorio(p_unidad) d where d.personal_id = p_personal)
$$;
revoke all on function app.colegiada_en_directorio(uuid, uuid) from public, anon, authenticated, service_role;

-- Un compromiso de la unidad, con candado y versión. Interna.
create or replace function app.colegiada_compromiso_tomar(p_unidad uuid, p_compromiso uuid, p_version integer)
returns public.colegiada_compromisos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  k public.colegiada_compromisos;
begin
  select * into k from public.colegiada_compromisos x
   where x.id = p_compromiso and x.unidad_id = p_unidad and x.anulado_en is null
     for update;
  if k.id is null then
    raise exception 'Ese compromiso ya no está' using errcode = 'P0002';
  end if;
  if p_version is not null and p_version <> k.version then
    raise exception 'Alguien más cambió el compromiso' using errcode = '40001', hint = 'conflicto_version';
  end if;
  return k;
end $$;
revoke all on function app.colegiada_compromiso_tomar(uuid, uuid, integer) from public, anon, authenticated, service_role;

-- El resumen para cerrar: cuántas se autorizan, cuántos compromisos y quiénes asistieron. Interna.
create or replace function app.colegiada_resumen_cierre(c public.colegiada_ciclos) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'autorizar', (select count(*) from public.programaciones_quirofano x
                   where x.unidad_id = c.unidad_id and x.estado = 'propuesta' and x.liberada_en is null
                     and x.fecha >= lower(c.rango) and x.fecha < upper(c.rango)),
    'compromisos', (select count(*) from public.colegiada_compromisos k
                     where k.unidad_id = c.unidad_id and k.ciclo_id = c.id and k.anulado_en is null),
    'por_revisar', (select count(*) from public.colegiada_compromisos k
                     join public.colegiada_ciclos a on a.id = k.ciclo_id and a.unidad_id = k.unidad_id
                    where k.unidad_id = c.unidad_id and k.anulado_en is null and k.estado = 'pendiente'
                      and a.semana < c.semana and a.cerrada_en is not null),
    'presentes', coalesce((select jsonb_agg(jsonb_build_object('nombre', p.nombre_completo) order by p.nombre_completo)
                             from public.colegiada_asistencias s
                             join public.personal p on p.id = s.personal_id
                            where s.unidad_id = c.unidad_id and s.ciclo_id = c.id and s.presente), '[]'::jsonb))
$$;
revoke all on function app.colegiada_resumen_cierre(public.colegiada_ciclos) from public, anon, authenticated, service_role;

-- ── 2. Compromisos ─────────────────────────────────────────────────────────────
-- Anota (p_compromiso nulo) o corrige uno pendiente. p_datos: {ciclo_id (al anotar),
-- responsable_personal_id | responsable_servicio_hospital_id, texto, para_fecha («AAAA-MM-DD»; de
-- fábrica la fecha de la cirugía), programacion_id (opcional)}. Lo que falte al corregir no cambia.
--   → {id, version}
create or replace function app.fn_guardar_compromiso(p_compromiso uuid, p_datos jsonb, p_version integer default null,
                                                     p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_anfitrion uuid := app.colegiada_exigir(m.unidad_id);
  k public.colegiada_compromisos;
  c public.colegiada_ciclos;
  p public.programaciones_quirofano;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos del compromiso no válidos' using errcode = '22023';
  end if;
  if p_compromiso is null then
    if p_clave is not null then
      select * into k from public.colegiada_compromisos x where x.unidad_id = v_unidad and x.clave_idempotencia = p_clave;
      if k.id is not null then
        return jsonb_build_object('id', k.id, 'version', k.version, 'repetido', true);
      end if;
    end if;
    begin
      c := app.colegiada_ciclo_tomar(v_unidad, (p_datos ->> 'ciclo_id')::uuid, null);
    exception when invalid_text_representation then
      raise exception 'Esa colegiada no existe' using errcode = 'P0002';
    end;
    k.ciclo_id := c.id;
  else
    k := app.colegiada_compromiso_tomar(v_unidad, p_compromiso, p_version);
    if k.estado <> 'pendiente' then
      raise exception 'Ese compromiso ya se revisó' using errcode = 'P0001';
    end if;
  end if;
  begin
    if p_datos ? 'responsable_personal_id' then
      k.responsable_personal_id := (p_datos ->> 'responsable_personal_id')::uuid;
    end if;
    if p_datos ? 'responsable_servicio_hospital_id' then
      k.responsable_servicio_hospital_id := (p_datos ->> 'responsable_servicio_hospital_id')::uuid;
    end if;
    if p_datos ? 'texto' then k.texto := nullif(btrim(p_datos ->> 'texto'), ''); end if;
    if p_datos ? 'para_fecha' then k.para_fecha := (p_datos ->> 'para_fecha')::date; end if;
    if p_datos ? 'programacion_id' then k.programacion_id := (p_datos ->> 'programacion_id')::uuid; end if;
  exception when others then
    raise exception 'Revisa los datos del compromiso' using errcode = '22023';
  end;
  if k.responsable_personal_id is null and k.responsable_servicio_hospital_id is null then
    raise exception 'Elige quién se compromete' using errcode = '22023', hint = 'responsable';
  end if;
  if k.responsable_personal_id is not null and not app.colegiada_en_directorio(v_unidad, k.responsable_personal_id) then
    raise exception 'Esa persona no está en el directorio de la colegiada' using errcode = 'P0002';
  end if;
  if k.responsable_servicio_hospital_id is not null
     and not exists (select from public.servicios_hospital h
                      where h.id = k.responsable_servicio_hospital_id and h.unidad_id = v_unidad and h.quitado_en is null) then
    raise exception 'Ese servicio no está en el hospital' using errcode = 'P0002';
  end if;
  if k.texto is null or length(k.texto) > 200 then
    raise exception 'Escribe a qué se compromete (texto corto)' using errcode = '22023', hint = 'texto';
  end if;
  if k.programacion_id is not null then
    select * into p from public.programaciones_quirofano x
     where x.id = k.programacion_id and x.unidad_id = v_unidad and x.liberada_en is null;
    if p.id is null then
      raise exception 'Esa cirugía ya no está programada' using errcode = 'P0002';
    end if;
    k.para_fecha := coalesce(k.para_fecha, p.fecha);
  end if;
  if k.para_fecha is null then
    raise exception 'Elige para cuándo' using errcode = '22023', hint = 'para_fecha';
  end if;
  if p_compromiso is null then
    insert into public.colegiada_compromisos (unidad_id, servicio_id, ciclo_id, responsable_personal_id,
                                              responsable_servicio_hospital_id, texto, para_fecha, programacion_id,
                                              anotado_por, clave_idempotencia)
    values (v_unidad, v_anfitrion, k.ciclo_id, k.responsable_personal_id, k.responsable_servicio_hospital_id,
            k.texto, k.para_fecha, k.programacion_id, m.id, p_clave)
    returning * into k;
  else
    update public.colegiada_compromisos
       set responsable_personal_id = k.responsable_personal_id,
           responsable_servicio_hospital_id = k.responsable_servicio_hospital_id,
           texto = k.texto, para_fecha = k.para_fecha, programacion_id = k.programacion_id
     where id = k.id and unidad_id = v_unidad
    returning * into k;
  end if;
  return jsonb_build_object('id', k.id, 'version', k.version, 'repetido', false);
end $$;

-- Quita un compromiso anotado por error (no se borra: se anula). Solo si sigue pendiente.
create or replace function app.fn_anular_compromiso(p_compromiso uuid, p_version integer default null) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  k public.colegiada_compromisos;
begin
  perform app.colegiada_exigir(v_unidad);
  k := app.colegiada_compromiso_tomar(v_unidad, p_compromiso, p_version);
  if k.estado <> 'pendiente' then
    raise exception 'Ese compromiso ya se revisó' using errcode = 'P0001';
  end if;
  update public.colegiada_compromisos set anulado_en = now(), anulado_por = m.id
   where id = k.id and unidad_id = v_unidad;
end $$;

-- «Revisar compromisos de la sesión pasada»: cumplido, no cumplido o de vuelta a pendiente. Solo
-- los de una junta ya cerrada, en la junta siguiente (un ciclo posterior sin cerrar). → {id, version, estado}
create or replace function app.fn_revisar_compromiso(p_compromiso uuid, p_estado text, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  k public.colegiada_compromisos;
  c public.colegiada_ciclos;
  v_ahora public.colegiada_ciclos;
begin
  perform app.colegiada_exigir(v_unidad);
  if p_estado is null or p_estado not in ('cumplido', 'no_cumplido', 'pendiente') then
    raise exception 'Marca cumplido o no cumplido' using errcode = '22023';
  end if;
  k := app.colegiada_compromiso_tomar(v_unidad, p_compromiso, p_version);
  select * into c from public.colegiada_ciclos x where x.id = k.ciclo_id and x.unidad_id = v_unidad;
  if c.cerrada_en is null then
    raise exception 'Los compromisos se revisan al iniciar la junta siguiente' using errcode = 'P0001';
  end if;
  -- La junta en que se revisa: la primera abierta (sin cerrar) después de aquella.
  select * into v_ahora from public.colegiada_ciclos x
   where x.unidad_id = v_unidad and x.semana > c.semana and x.cerrada_en is null
   order by x.semana, x.junta_en, x.id
   limit 1;
  if v_ahora.id is null then
    raise exception 'Los compromisos se revisan al iniciar la junta siguiente' using errcode = 'P0001';
  end if;
  update public.colegiada_compromisos
     set estado = p_estado,
         revisado_en_ciclo_id = case when p_estado = 'pendiente' then null else v_ahora.id end,
         revisado_por = case when p_estado = 'pendiente' then null else m.id end,
         revisado_en = case when p_estado = 'pendiente' then null else now() end
   where id = k.id and unidad_id = v_unidad
  returning * into k;
  return jsonb_build_object('id', k.id, 'version', k.version, 'estado', k.estado);
end $$;

-- ── 3. Asistentes ──────────────────────────────────────────────────────────────
-- Palomea (o quita) a una persona del directorio en esa junta. Idempotente. → {personal_id, presente}
create or replace function app.fn_marcar_asistencia(p_ciclo uuid, p_personal uuid, p_presente boolean)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_anfitrion uuid := app.colegiada_exigir(m.unidad_id);
  c public.colegiada_ciclos;
begin
  if p_presente is null then
    raise exception 'Falta decir si estuvo' using errcode = '22023';
  end if;
  c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, null);
  if not app.colegiada_en_directorio(v_unidad, p_personal) then
    raise exception 'Esa persona no está en el directorio de la colegiada' using errcode = 'P0002';
  end if;
  insert into public.colegiada_asistencias (unidad_id, servicio_id, ciclo_id, personal_id, presente, marcada_por)
  values (v_unidad, v_anfitrion, c.id, p_personal, p_presente, m.id)
  on conflict (unidad_id, ciclo_id, personal_id) do update
     set presente = excluded.presente, marcada_por = excluded.marcada_por, marcada_en = now()
   where public.colegiada_asistencias.presente is distinct from excluded.presente;
  return jsonb_build_object('personal_id', p_personal, 'presente', p_presente);
end $$;

-- ── 4. Suspendidas de otros servicios (a mano) ─────────────────────────────────
-- p_datos: {servicio_hospital_id (uno que no usa la app), paciente, operacion, causa}. → id
create or replace function app.fn_anotar_suspendida(p_ciclo uuid, p_datos jsonb, p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_anfitrion uuid := app.colegiada_exigir(m.unidad_id);
  c public.colegiada_ciclos;
  v_sh uuid;
  v_id uuid;
  v_paciente text := nullif(btrim(coalesce(p_datos ->> 'paciente', '')), '');
  v_operacion text := nullif(btrim(coalesce(p_datos ->> 'operacion', '')), '');
  v_causa text := nullif(btrim(coalesce(p_datos ->> 'causa', '')), '');
begin
  if p_clave is not null then
    select x.id into v_id from public.colegiada_suspendidas_mano x
     where x.unidad_id = v_unidad and x.clave_idempotencia = p_clave;
    if v_id is not null then
      return v_id;
    end if;
  end if;
  c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, null);
  begin
    v_sh := (p_datos ->> 'servicio_hospital_id')::uuid;
  exception when others then
    raise exception 'Elige el servicio' using errcode = '22023';
  end;
  if v_sh is null or not exists (select from public.servicios_hospital h
                                  where h.id = v_sh and h.unidad_id = v_unidad and h.quitado_en is null and h.opera) then
    raise exception 'Elige el servicio' using errcode = '22023', hint = 'servicio';
  end if;
  if exists (select from public.servicios_hospital h where h.id = v_sh and h.servicio_argus_id is not null) then
    raise exception 'Las suspendidas de ese servicio salen solas: las registra en la app' using errcode = 'P0001';
  end if;
  if v_paciente is null or length(v_paciente) not between 3 and 120 then
    raise exception 'Escribe el nombre del paciente' using errcode = '22023', hint = 'paciente';
  end if;
  if length(coalesce(v_operacion, '')) > 200 then
    raise exception 'La operación es demasiado larga' using errcode = '22023';
  end if;
  if v_causa is null or length(v_causa) > 120 then
    raise exception 'Elige la causa' using errcode = '22023', hint = 'causa';
  end if;
  insert into public.colegiada_suspendidas_mano (unidad_id, servicio_id, ciclo_id, servicio_hospital_id, paciente_texto,
                                                 operacion_texto, causa, anotada_por, clave_idempotencia)
  values (v_unidad, v_anfitrion, c.id, v_sh, v_paciente, v_operacion, v_causa, m.id, p_clave)
  returning id into v_id;
  return v_id;
end $$;

create or replace function app.fn_anular_suspendida(p_suspendida uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
begin
  perform app.colegiada_exigir(v_unidad);
  update public.colegiada_suspendidas_mano set anulada_en = now(), anulada_por = m.id
   where id = p_suspendida and unidad_id = v_unidad and anulada_en is null;
  if not found then
    raise exception 'Esa suspendida ya no está' using errcode = 'P0002';
  end if;
end $$;

-- ── 5. Cerrar (misma firma que 0982, con el resumen) ───────────────────────────
-- Solo en sesión o congelada (sin pausa). Lo propuesto en los días que reparte queda AUTORIZADO
-- (programada, con su ciclo y su cambio «autorizada» en un lote). Si la junta abre «al cerrar la
-- junta anterior», abre su ciclo siguiente.
--   → {ciclo_id, cerrada_en, autorizadas, lote, siguiente_ciclo_id, compromisos, presentes [{nombre}]}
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
  v_resumen jsonb;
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
  v_resumen := app.colegiada_resumen_cierre(c);
  return jsonb_build_object('ciclo_id', c.id, 'cerrada_en', c.cerrada_en, 'autorizadas', n,
                            'lote', case when n > 0 then v_lote end, 'siguiente_ciclo_id', s.id,
                            'compromisos', (v_resumen ->> 'compromisos')::integer,
                            'presentes', v_resumen -> 'presentes');
end $$;

-- ── 6. Permisos ────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.fn_guardar_compromiso(uuid, jsonb, integer, uuid)',
                           'app.fn_anular_compromiso(uuid, integer)',
                           'app.fn_revisar_compromiso(uuid, text, integer)',
                           'app.fn_marcar_asistencia(uuid, uuid, boolean)',
                           'app.fn_anotar_suspendida(uuid, jsonb, uuid)',
                           'app.fn_anular_suspendida(uuid)',
                           'app.fn_cerrar_colegiada(uuid, integer)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
-- 0988 · Quirófano, etapa 4 (Q4B): cambios después del cierre de la colegiada
-- (docs/especificacion/quirofano-colegiada.md §5.1; origen/colegiada.md §10 «Cambios después del
-- cierre»).
--
--  · app.fn_solicitar_cambio: en una sala colegiada ya autorizada, el servicio pide «mover»,
--    «cancelar» o «agregar en un hueco libre», con motivo. Lo piden el jefe o su suplente (de su
--    servicio de Argus) y el médico de la colegiada (de su servicio del hospital); el moderador no
--    pide: cambia directo, con motivo (0987). La sala propia no pasa por aquí (§3).
--  · app.fn_resolver_cambio: al moderador le llega para aprobar o rechazar con un toque; el rechazo
--    lleva motivo de un toque (sin hueco, afecta a otro servicio, falta material, otro). Aprobar hace
--    el cambio con las mismas reglas del tablero (nada se encima: si ya no cabe, no se aprueba y se
--    dice por qué); todo queda «cambio posterior» y se avisa a quien lo pidió. El anexo al acta lo
--    arma Q4C con programacion_cambios.tras_cierre_colegiada y estas solicitudes.
--
-- «Agregar» trae la cirugía del formulario corto (servicios sin Piso) o, para un servicio de Argus,
-- la cirugía de su cola de consulta externa (cirugia_id) con su duración.
--
-- Varias unidades: la unidad, el servicio y la persona salen de la sesión en la primera línea; todo
-- id se busca dentro de esa unidad (uno de la vecina = no existe).

-- Programa una cirugía de Argus de consulta externa en un lugar ya revisado, a nombre del moderador
-- (aprobar «agregar»). Interna.
create or replace function app.colegiada_programar_cirugia(p_unidad uuid, p_cirugia uuid, p_sala uuid,
                                                           p_inicio timestamptz, p_duracion_min integer,
                                                           p_quien uuid, p_motivo text)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
  v_sh uuid;
  v_lugar jsonb;
  v_fin timestamptz := p_inicio + make_interval(mins => p_duracion_min);
  p public.programaciones_quirofano;
begin
  select * into c from public.cirugias x where x.id = p_cirugia and x.unidad_id = p_unidad for update;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if c.estado <> 'en_cola' or c.estancia_id is not null then
    raise exception 'Esa cirugía ya tiene fecha o ya no está en la cola' using errcode = 'P0001', hint = 'estado';
  end if;
  select h.id into v_sh from public.servicios_hospital h
   where h.unidad_id = p_unidad and h.servicio_argus_id = c.servicio_id and h.quitado_en is null and h.opera;
  if v_sh is null then
    raise exception 'Ese servicio no está en el quirófano del hospital' using errcode = 'P0001';
  end if;
  v_lugar := app.colegiada_lugar(p_unidad, p_sala, p_inicio, v_sh, false, true, p_motivo);
  perform app.quirofano_candados(array[p_sala || '/' || (v_lugar ->> 'fecha')]);
  if not app.quirofano_libre(p_sala, p_inicio, v_fin, null) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  begin
    insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                 inicio, fin, cirugia_id, estado, ciclo_id, programada_por)
    values (p_unidad, c.servicio_id, v_sh, p_sala, (v_lugar ->> 'fecha')::date,
            (v_lugar ->> 'turno')::public.turno_quirurgico, p_inicio, v_fin, c.id,
            (v_lugar ->> 'estado')::public.estado_programacion, (v_lugar ->> 'ciclo_id')::uuid, p_quien)
    returning * into p;
  exception when exclusion_violation then
    raise exception 'Ese horario se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  update public.cirugias set estado = 'programada', programacion_actual_id = p.id where id = c.id;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                           tras_cierre_colegiada, motivo, lote, por)
  values (p_unidad, c.servicio_id, p.id, 'programada', null, app.programacion_foto(p),
          coalesce((v_lugar ->> 'tras_cierre')::boolean, false), left(p_motivo, 300), gen_random_uuid(), p_quien);
  return p;
end $$;
revoke all on function app.colegiada_programar_cirugia(uuid, uuid, uuid, timestamptz, integer, uuid, text)
  from public, anon, authenticated, service_role;

-- Aviso a quien pidió el cambio (su bandeja). Interna.
create or replace function app.colegiada_avisar_solicitante(s public.colegiada_solicitudes_cambio, p_titulo text,
                                                            p_cuerpo text)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo,
                                     recurso_tipo, recurso_id, clave_dedupe)
  select s.unidad_id, x.servicio_id, x.id, 'colegiada_solicitud', 'info', left(p_titulo, 200), left(p_cuerpo, 2000),
         'colegiada_solicitud', s.id, 'colegiada_solicitud:' || s.id || ':' || s.estado
    from public.personal x where x.id = s.solicitada_por and x.unidad_id = s.unidad_id
  on conflict (servicio_id, clave_dedupe) do nothing;
end $$;
revoke all on function app.colegiada_avisar_solicitante(public.colegiada_solicitudes_cambio, text, text)
  from public, anon, authenticated, service_role;

-- ── 1. Solicitar ───────────────────────────────────────────────────────────────
-- p_tipo: 'mover' (p_programacion; p_propuesta {sala_id, inicio}), 'cancelar' (p_programacion) o
-- 'agregar' (p_propuesta {sala_id, inicio, cirugia {formulario corto}} o {sala_id, inicio,
-- cirugia_id, duracion_min} para un servicio de Argus).   → {id, version, repetido}
create or replace function app.fn_solicitar_cambio(p_tipo text, p_programacion uuid, p_propuesta jsonb, p_motivo text,
                                                   p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ses record;
  s public.colegiada_solicitudes_cambio;
  p public.programaciones_quirofano;
  v_regla jsonb;
  v_fecha date;
  v_sala uuid;
  v_inicio timestamptz;
  v_prop jsonb := coalesce(p_propuesta, '{}'::jsonb);
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_ciclo uuid;
  c public.cirugias;
  v_duracion integer;
  u record;
begin
  select * into ses from app.colegiada_sesion();
  perform app.colegiada_exigir(ses.unidad);
  if ses.moderador then
    raise exception 'Como moderador, haz el cambio directo (con su motivo)' using errcode = 'P0001', hint = 'moderador';
  end if;
  if ses.servicio_hospital is null then
    raise exception 'Solo los servicios que operan piden cambios' using errcode = '42501';
  end if;
  if p_clave is not null then
    select * into s from public.colegiada_solicitudes_cambio x where x.unidad_id = ses.unidad and x.clave_idempotencia = p_clave;
    if s.id is not null then
      return jsonb_build_object('id', s.id, 'version', s.version, 'repetido', true);
    end if;
  end if;
  if p_tipo is null or p_tipo not in ('mover', 'cancelar', 'agregar') then
    raise exception 'Elige qué cambio pides' using errcode = '22023';
  end if;
  if v_motivo is null or length(v_motivo) > 300 then
    raise exception 'Escribe el motivo del cambio' using errcode = '22023', hint = 'motivo';
  end if;
  if jsonb_typeof(v_prop) <> 'object' then
    raise exception 'Revisa los datos del cambio' using errcode = '22023';
  end if;
  if p_tipo in ('mover', 'agregar') then
    begin
      v_sala := (v_prop ->> 'sala_id')::uuid;
      v_inicio := (v_prop ->> 'inicio')::timestamptz;
    exception when others then
      raise exception 'Elige el lugar' using errcode = '22023';
    end;
    if v_sala is null or v_inicio is null
       or not exists (select from public.salas x where x.id = v_sala and x.unidad_id = ses.unidad and x.quitada_en is null) then
      raise exception 'Elige el lugar' using errcode = '22023';
    end if;
    select * into u from app.quirofano_ubicar(ses.unidad, v_inicio);
    if u.fecha <= app.hoy_de_la_unidad(ses.unidad) then
      raise exception 'Elige un lugar de mañana en adelante' using errcode = '22023';
    end if;
  end if;
  if p_tipo in ('mover', 'cancelar') then
    p := app.colegiada_tomar(ses.unidad, p_programacion, null, false, ses.servicio_hospital, ses.servicio_argus);
    if not app.colegiada_tras_cierre(p) then
      raise exception 'Esa cirugía no está en una colegiada cerrada: muévela tú en la carga o pídelo en la junta'
        using errcode = 'P0001', hint = 'fase';
    end if;
    if p.fecha <= app.hoy_de_la_unidad(ses.unidad) then
      raise exception 'Solo se piden cambios de mañana en adelante' using errcode = 'P0001', hint = 'hoy';
    end if;
    v_fecha := p.fecha;
    if p_tipo = 'mover' then
      v_prop := jsonb_build_object('sala_id', v_sala, 'inicio', v_inicio, 'fin', v_inicio + (p.fin - p.inicio));
    else
      v_prop := '{}'::jsonb;
    end if;
  else
    v_fecha := u.fecha;
    if v_prop ? 'cirugia_id' then
      -- Un servicio de Argus: una cirugía de su cola de consulta externa.
      begin
        v_duracion := (v_prop ->> 'duracion_min')::integer;
        select * into c from public.cirugias x
         where x.id = (v_prop ->> 'cirugia_id')::uuid and x.unidad_id = ses.unidad and x.servicio_id = ses.servicio_argus;
      exception when others then
        raise exception 'Revisa los datos del cambio' using errcode = '22023';
      end;
      if c.id is null or c.estado <> 'en_cola' or c.estancia_id is not null then
        raise exception 'Cirugía no encontrada' using errcode = 'P0002';
      end if;
      if v_duracion is null or v_duracion < 10 or v_duracion > 960 then
        raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
      end if;
      v_prop := jsonb_build_object('sala_id', v_sala, 'inicio', v_inicio, 'cirugia_id', c.id, 'duracion_min', v_duracion,
                                   'fin', v_inicio + make_interval(mins => v_duracion));
    else
      if ses.servicio_argus is not null then
        raise exception 'Agrega a un paciente de tu cola de consulta externa' using errcode = '22023';
      end if;
      v_prop := jsonb_build_object('sala_id', v_sala, 'inicio', v_inicio,
                                   'cirugia', app.colegiada_cirugia_corta(v_prop -> 'cirugia'));
      v_prop := v_prop || jsonb_build_object('fin', v_inicio + make_interval(mins => (v_prop -> 'cirugia' ->> 'duracion_min')::integer));
    end if;
  end if;
  -- El ciclo cerrado que reparte esa fecha.
  v_regla := app.colegiada_regla_carga(ses.unidad, v_fecha, false);
  v_ciclo := (v_regla ->> 'ciclo_id')::uuid;
  if v_regla ->> 'fase' <> 'cerrada' or v_ciclo is null then
    raise exception 'Ese día no está en una colegiada cerrada: cárgalo en la carga o pídelo en la junta'
      using errcode = 'P0001', hint = 'fase';
  end if;
  begin
    insert into public.colegiada_solicitudes_cambio (unidad_id, servicio_id, ciclo_id, tipo, programacion_id,
                                                     servicio_hospital_id, propuesta, motivo, solicitada_por,
                                                     clave_idempotencia)
    values (ses.unidad, ses.anfitrion, v_ciclo, p_tipo, p.id, ses.servicio_hospital, v_prop, v_motivo,
            ses.personal_id, p_clave)
    returning * into s;
  exception when unique_violation then
    raise exception 'Esa cirugía ya tiene una solicitud por resolver' using errcode = 'P0001', hint = 'repetida';
  end;
  return jsonb_build_object('id', s.id, 'version', s.version, 'repetido', false);
end $$;
revoke all on function app.fn_solicitar_cambio(text, uuid, jsonb, text, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_solicitar_cambio(text, uuid, jsonb, text, uuid) to authenticated;

-- ── 2. Resolver (el moderador) ─────────────────────────────────────────────────
-- p_aprobar true: hace el cambio (si ya no cabe, falla y la solicitud sigue por resolver). false:
-- p_rechazo en ('sin_hueco', 'afecta_otro_servicio', 'falta_material', 'otro') y, opcional, texto.
--   → {id, estado, programacion_id}
create or replace function app.fn_resolver_cambio(p_solicitud uuid, p_aprobar boolean, p_rechazo text default null,
                                                  p_rechazo_texto text default null, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  s public.colegiada_solicitudes_cambio;
  r jsonb;
  p public.programaciones_quirofano;
  v_resultado uuid;
  v_motivo text;
  v_texto text := nullif(btrim(coalesce(p_rechazo_texto, '')), '');
begin
  perform app.colegiada_exigir(v_unidad);
  if p_aprobar is null then
    raise exception 'Elige aprobar o rechazar' using errcode = '22023';
  end if;
  select * into s from public.colegiada_solicitudes_cambio x
   where x.id = p_solicitud and x.unidad_id = v_unidad
     for update;
  if s.id is null then
    raise exception 'Esa solicitud ya no está' using errcode = 'P0002';
  end if;
  if p_version is not null and p_version <> s.version then
    raise exception 'Alguien más resolvió la solicitud' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if s.estado <> 'pendiente' then
    raise exception 'Esa solicitud ya se resolvió' using errcode = 'P0001';
  end if;
  v_motivo := 'Solicitud aprobada: ' || s.motivo;
  if p_aprobar then
    if s.tipo = 'mover' then
      r := app.fn_mover_colegiada(s.programacion_id, (s.propuesta ->> 'sala_id')::uuid,
                                  (s.propuesta ->> 'inicio')::timestamptz, null, v_motivo);
      v_resultado := s.programacion_id;
    elsif s.tipo = 'cancelar' then
      r := app.fn_cancelar_colegiada(s.programacion_id, v_motivo, null);
      v_resultado := null;
    elsif s.propuesta ? 'cirugia_id' then
      p := app.colegiada_programar_cirugia(v_unidad, (s.propuesta ->> 'cirugia_id')::uuid,
                                           (s.propuesta ->> 'sala_id')::uuid, (s.propuesta ->> 'inicio')::timestamptz,
                                           (s.propuesta ->> 'duracion_min')::integer, m.id, v_motivo);
      v_resultado := p.id;
    else
      r := app.fn_cargar_colegiada((s.propuesta -> 'cirugia') || jsonb_build_object('servicio_hospital_id', s.servicio_hospital_id),
                                   (s.propuesta ->> 'sala_id')::uuid, (s.propuesta ->> 'inicio')::timestamptz, v_motivo, null);
      v_resultado := (r ->> 'programacion_id')::uuid;
    end if;
    update public.colegiada_solicitudes_cambio
       set estado = 'aprobada', resuelta_por = m.id, resuelta_en = now(), resultado_programacion_id = v_resultado
     where id = s.id and unidad_id = v_unidad
    returning * into s;
    perform app.colegiada_avisar_solicitante(s, 'El moderador aprobó tu cambio en la colegiada',
      'Quedó hecho y marcado como cambio posterior. Motivo: ' || s.motivo || '.');
  else
    if p_rechazo is null or p_rechazo not in ('sin_hueco', 'afecta_otro_servicio', 'falta_material', 'otro') then
      raise exception 'Elige el motivo del rechazo' using errcode = '22023', hint = 'rechazo';
    end if;
    if length(coalesce(v_texto, '')) > 300 then
      raise exception 'El motivo cabe en 300 letras' using errcode = '22023';
    end if;
    update public.colegiada_solicitudes_cambio
       set estado = 'rechazada', rechazo = p_rechazo, rechazo_texto = v_texto, resuelta_por = m.id, resuelta_en = now()
     where id = s.id and unidad_id = v_unidad
    returning * into s;
    perform app.colegiada_avisar_solicitante(s, 'El moderador rechazó tu cambio en la colegiada',
      case p_rechazo when 'sin_hueco' then 'No hay hueco' when 'afecta_otro_servicio' then 'Afecta a otro servicio'
                     when 'falta_material' then 'Falta material' else 'Otro motivo' end
      || coalesce(': ' || v_texto, '') || '.');
  end if;
  return jsonb_build_object('id', s.id, 'estado', s.estado, 'programacion_id', v_resultado);
end $$;
revoke all on function app.fn_resolver_cambio(uuid, boolean, text, text, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_resolver_cambio(uuid, boolean, text, text, integer) to authenticated;
