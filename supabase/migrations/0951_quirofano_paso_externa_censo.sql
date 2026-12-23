-- 0951 · Quirófano, Q3C: paso al censo del paciente de consulta externa (encargo E3 del plan técnico
-- §5; docs/especificacion/quirofano-dia.md §7; docs/especificacion/origen/dia-de-quirofano.md §8).
--
-- «Está bien que en el caso 1 y 2 se pueda ligar la cirugía, si ya está programada, para no capturar
-- doble.» (Ángel, 11-dic). En el ingreso «De la consulta externa» Piso preguntará para qué se ingresa:
-- (1) posoperado, (2) se interna para operarse, (3) otra razón. En 1 y 2 se liga la cirugía que el
-- paciente ya tiene en Quirófano (cerrada o programada). La PANTALLA de ingreso es de Piso y no se
-- toca aquí: esta migración entrega la base que Piso llamará.
--
-- 1. app.cirugias_ligables(nss, agregado): las cirugías del paciente (por NSS + agregado, DENTRO de
--    la unidad de la sesión y solo del servicio de la sesión) que se pueden ligar a un ingreso:
--    de consulta externa o de urgencia, sin internamiento, programadas (con su día, turno y hora) o
--    ya realizadas (posoperado; las cerradas hasta 30 días atrás).
-- 2. app.fn_ligar_cirugia(estancia, cirugía): liga una de ellas a la estancia recién ingresada del
--    mismo paciente (en el mismo servicio). Para el caso 2, porque la función de ingreso de Piso
--    solo acepta `p_cirugia_id` en la vía «posquirúrgico» (0440) y con la cirugía ya realizada.
-- 3. Disparador en public.cirugias (cambio de `estancia_id` de nulo a una estancia), sea quien sea el
--    que la ligue (esta función o la de ingreso de Piso):
--    · cirugía programada con su programación viva → app.preparar_cirugia_interna (Q2A, 0901): fecha
--      en cirugia_preparacion y el paciente queda «Programado». Si el ingreso fue «De la consulta
--      externa» y quedó en otro estado (sin protocolo), también pasa a «Programado».
--    · cirugía realizada de consulta externa ligada a un ingreso «De la consulta externa» que quedó
--      esperando protocolo → «En evolución · Vigilancia posquirúrgica» (como el ingreso
--      posquirúrgico de Piso). La Rx de control nace sola (disparador de 0139).
--    Ningún otro camino cambia: el ingreso posquirúrgico de Piso queda como lo deja Piso.

-- ── 1. Qué se puede ligar ────────────────────────────────────────────────────────────────────────
-- Una cirugía ligable tal como la verá Piso. Interna (el llamador ya la tomó de su servicio).
create or replace function app.cirugia_ligable_json(c public.cirugias) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'cirugia_id', c.id, 'version', c.version, 'origen', c.origen, 'estado', c.estado,
    -- Para qué se liga: «operarse» (caso 2) o «posoperado» (caso 1).
    'para', case when c.estado = 'realizada' then 'posoperado' else 'operarse' end,
    'paciente_id', c.paciente_id,
    'diagnostico', jsonb_build_object('cie10', c.diagnostico_cie10, 'texto', c.diagnostico_texto),
    'procedimiento', jsonb_build_object(
      'cie9', coalesce(c.procedimiento_realizado_cie9, c.procedimiento_planeado_cie9),
      'texto', coalesce(c.procedimiento_realizado_texto, c.procedimiento_planeado_texto)),
    'cirujano', (select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo)
                   from public.personal p where p.id = c.cirujano_id and p.servicio_id = c.servicio_id),
    'programada', (select app.nombre_de_programacion(pq) from public.programaciones_quirofano pq
                    where pq.cirugia_id = c.id and pq.servicio_id = c.servicio_id and pq.liberada_en is null
                    order by pq.inicio desc limit 1),
    'cerrada_en', c.cerrada_en,
    'entrada_quirofano', c.entrada_quirofano,
    'salida_quirofano', c.salida_quirofano)
$$;
revoke all on function app.cirugia_ligable_json(public.cirugias) from public, anon, authenticated, service_role;

-- ¿Se puede ligar esta cirugía a un ingreso? (consulta externa o urgencia, sin internamiento,
-- programada con programación viva o urgencia sin cerrar, o realizada hace 30 días o menos).
create or replace function app.cirugia_es_ligable(c public.cirugias) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select c.estancia_id is null and c.origen in ('externa', 'urgencia')
     and ((c.estado = 'programada'
           and (c.origen = 'urgencia'
                or exists (select from public.programaciones_quirofano pq
                            where pq.cirugia_id = c.id and pq.servicio_id = c.servicio_id and pq.liberada_en is null)))
          or (c.estado = 'realizada' and coalesce(c.cerrada_en, c.salida_quirofano, c.actualizado_en) >= now() - interval '30 days'))
$$;
revoke all on function app.cirugia_es_ligable(public.cirugias) from public, anon, authenticated, service_role;

-- Lo que Piso pregunta al teclear NSS y agregado en el ingreso «De la consulta externa». Sesión del
-- servicio (jefe, médico de base, residente o la computadora del piso). NSS inválido o paciente que
-- no existe en la unidad: lista vacía (no se distingue, para no revelar si alguien es paciente).
create or replace function app.cirugias_ligables(p_nss text, p_agregado text default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_nss text := app.nss_canonico(p_nss);
  v_agregado text := app.normalizar_agregado(p_agregado);
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if v_nss is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(app.cirugia_ligable_json(c) order by c.estado desc, c.solicitada_en desc)
      from public.pacientes p
      join public.cirugias c on c.paciente_id = p.id and c.unidad_id = p.unidad_id
     where p.unidad_id = v_unidad and p.nss = v_nss
       and coalesce(p.agregado, '') = coalesce(v_agregado, coalesce(p.agregado, ''))
       and p.fusionado_en_id is null
       and c.servicio_id = v_servicio and c.unidad_id = v_unidad
       and app.cirugia_es_ligable(c)), '[]'::jsonb);
end $$;
revoke all on function app.cirugias_ligables(text, text) from public, anon, authenticated, service_role;
grant execute on function app.cirugias_ligables(text, text) to authenticated;

-- ── 2. Ligar ─────────────────────────────────────────────────────────────────────────────────────
-- Liga una cirugía ligable a la estancia VIGENTE del mismo paciente en el servicio de la sesión.
-- Quien captura en Piso (con su nombre). Devuelve {cirugia_id, estancia_id, estado_paciente,
-- programada}. Ligar dos veces la misma es «ya está».
create or replace function app.fn_ligar_cirugia(p_estancia uuid, p_cirugia uuid, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  e public.estancias;
  c public.cirugias;
begin
  select * into e from public.estancias x
   where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad
     and x.egreso_en is null and x.invalidada_en is null
     for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad
     for update;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if c.paciente_id <> e.paciente_id then
    raise exception 'La cirugía no es de este paciente' using errcode = '22023';
  end if;
  if c.estancia_id = e.id then
    return jsonb_build_object('cirugia_id', c.id, 'estancia_id', e.id, 'repetido', true,
                              'estado_paciente', e.estado, 'programada', app.cirugia_programada_de(e.id));
  end if;
  if p_version is not null and c.version <> p_version then
    raise exception 'La cirugía cambió mientras la ligabas; vuelve a cargar' using errcode = '40001',
      hint = 'conflicto_version';
  end if;
  if not app.cirugia_es_ligable(c) then
    raise exception 'Esta cirugía ya no se puede ligar (tiene otro internamiento, se canceló o no está programada)'
      using errcode = 'P0001';
  end if;
  update public.cirugias set estancia_id = e.id where id = c.id;
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('cirugia_id', c.id, 'estancia_id', e.id, 'repetido', false,
                            'estado_paciente', e.estado, 'programada', app.cirugia_programada_de(e.id));
end $$;
revoke all on function app.fn_ligar_cirugia(uuid, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_ligar_cirugia(uuid, uuid, integer) to authenticated;

-- ── 3. Disparador: el ingresado queda «Programado» o posoperado ──────────────────────────────────
create or replace function app.cirugia_ligada_a_estancia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  v_fecha date;
begin
  if old.estancia_id is not null or new.estancia_id is null or new.origen = 'piso' then
    return null;
  end if;
  select * into e from public.estancias x
   where x.id = new.estancia_id and x.servicio_id = new.servicio_id for update;
  if e.id is null or e.egreso_en is not null or e.invalidada_en is not null then
    return null;
  end if;
  if new.estado = 'programada' then
    select pq.fecha into v_fecha from public.programaciones_quirofano pq
     where pq.cirugia_id = new.id and pq.servicio_id = new.servicio_id and pq.liberada_en is null
     order by pq.inicio desc limit 1;
    if v_fecha is null then
      return null;  -- urgencia (no ocupa sala) o sin programación viva: nada que preparar.
    end if;
    perform app.preparar_cirugia_interna(new.id, v_fecha);
    -- Caso 2 de E3: ingresó de la consulta para operarse; entra «Programado» con su día aunque Piso
    -- lo haya dejado sin protocolo.
    update public.estancias
       set estado = 'programado', estado_manual = false, estado_motivo = null
     where id = e.id and via_ingreso = 'consulta_externa' and estado in ('recien_ingresado', 'listo_para_programar',
                                                                           'en_evolucion');
  elsif new.estado = 'realizada' and new.origen = 'externa' then
    -- Caso 1 de E3: entró programado de la consulta a quirófano y sube ya operado.
    update public.estancias
       set estado = 'en_evolucion', estado_manual = true, estado_motivo = 'Vigilancia posquirúrgica'
     where id = e.id and via_ingreso = 'consulta_externa' and estado in ('recien_ingresado', 'listo_para_programar');
  end if;
  return null;
end $$;
revoke all on function app.cirugia_ligada_a_estancia() from public, anon, authenticated, service_role;
create trigger ligada_a_estancia after update of estancia_id on public.cirugias
  for each row execute function app.cirugia_ligada_a_estancia();
