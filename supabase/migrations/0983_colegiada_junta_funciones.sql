-- 0983 · Quirófano, etapa 4 (Q4B): el panel del moderador en la junta
-- (docs/especificacion/quirofano-colegiada.md §5, §6.3 y §6.4; origen/colegiada.md §6 y §10).
--
--  · Compromisos: el moderador los anota (quién, a qué, para cuándo y de qué cirugía), los corrige o
--    los quita mientras siguen pendientes, y al iniciar la junta siguiente revisa los de la sesión
--    pasada (cumplido / no cumplido). Nadie más los marca.
--  · Asistentes: la palomita del moderador sobre el directorio (app.colegiada_directorio, 0980).
--  · Suspendidas de otros servicios: las anota a mano el moderador (las de los servicios de Argus
--    salen solas de cirugia_suspensiones en la lectura del panel).
--  · Cerrar: app.fn_cerrar_colegiada con la MISMA firma de 0971 y su mismo cuerpo (autoriza lo
--    propuesto de sus días; si no se cierra, se congela), más el resumen en su respuesta (cuántas se
--    autorizan, cuántos compromisos y quiénes asistieron). La lectura previa del resumen está en
--    app.panel_colegiada (0985).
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

-- ── 5. Cerrar (misma firma que 0971, con el resumen) ───────────────────────────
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
