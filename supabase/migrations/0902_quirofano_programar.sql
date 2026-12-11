-- 0902 · Quirófano (Q2A): programar, mover, intercambiar, recorrer, desprogramar, deshacer, acomodar
-- la cola y marcar el material (docs/propuestas/quirofano-plan-tecnico.md §2.3 y §5;
-- docs/especificacion/quirofano-servicio.md §6 y §6 bis; origen/fallas-de-fondo-6-dic.md).
--
-- Reglas (cada una con su prueba en supabase/tests/900_quirofano_programacion.sql):
--  · Solo el jefe y su suplente dan fecha y mueven (app.es_jefe() del servicio de la sesión).
--  · NADA SE ENCIMA: lo impone la restricción de exclusión de 0900. Antes de escribir se revisa con lo
--    que hay (de cualquier servicio) y se dice «No alcanza el tiempo quirúrgico para esta cirugía»; si
--    otra conexión ganó el lugar en el mismo instante, la base rechaza (23P01) y se dice «Ese horario
--    se acaba de ocupar». Nunca se deja salir el DETAIL de Postgres: trae la sala y el horario de
--    otro servicio. Candados por (sala, fecha) en orden fijo: sin interbloqueos.
--  · Piso (reglas del 6-dic): solo «Listo para programar» (protocolo completo y vigente, sin «no
--    apto» ni grave, sin detenciones); «Sin protocolo completo» (camino 2) se programa confirmándolo
--    (p_sin_protocolo); lo que solo avisa (analíticas fuera de rango) no detiene. Sin material al
--    menos solicitado, si la cirugía lo requiere, no se programa («Falta pedir el material»).
--    Al programar el paciente pasa a «Programado» (app.preparar_cirugia_interna); al desprogramar
--    vuelve a su estado (app.soltar_programado). «Programado» no retrocede por nada más.
--  · Tramo: el del servicio → programada; colegiada u ofrecido por otro → propuesta (los
--    hospitalizados, programada directo). Sin turno, cerrada o de otro servicio: no.
--  · Festivo, fuera de turno, pasarse del turno, poca preparación, cirujano ausente, material sin
--    confirmar y laboratorios que vencen antes de la cirugía: solo AVISAN (vienen en `avisos`, cada uno {clave, texto}).
--  · Mover: misma duración; hoy solo cambia sala u hora (no de día); lo pasado no se toca; material
--    confirmado vuelve a «Solicitado» si cambia la fecha. Desprogramar: solo de mañana en adelante.
--  · Deshacer (por lote): quien lo hizo, dentro de 10 minutos; después, solo el jefe titular. Si la
--    cirugía cambió después, no se deshace.
--
-- Varias unidades: cada función toma el servicio de la sesión en su primera línea (app.exigir_captura)
-- y la unidad de Quirófano de la sesión; los ids que recibe se buscan dentro de ellos (uno de otro
-- servicio o de la vecina = no existe). Ningún parámetro trae unidad ni servicio.

-- ── Piezas internas ────────────────────────────────────────────────────────────────────────────
-- Candados de (sala, fecha), en orden fijo.
create or replace function app.quirofano_candados(p_claves text[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  k text;
begin
  for k in select distinct x from unnest(p_claves) x where x is not null order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended('quirofano:' || k, 0));
  end loop;
end $$;
revoke all on function app.quirofano_candados(text[]) from public, anon, authenticated, service_role;

-- ¿Está libre ese rango en la sala? (todas las vivas, de cualquier servicio, salvo las excluidas).
create or replace function app.quirofano_libre(p_sala uuid, p_inicio timestamptz, p_fin timestamptz,
                                               p_excluir uuid[]) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select not exists (select from public.programaciones_quirofano x
                      where x.sala_id = p_sala and x.liberada_en is null
                        and tstzrange(x.inicio, x.fin, '[)') && tstzrange(p_inicio, p_fin, '[)')
                        and not (x.id = any (coalesce(p_excluir, '{}'))))
$$;
revoke all on function app.quirofano_libre(uuid, timestamptz, timestamptz, uuid[]) from public, anon, authenticated, service_role;

-- Quién programa: el jefe o su suplente del servicio de la sesión, con su servicio en el catálogo del
-- hospital. Devuelve el renglón propio de servicios_hospital.
create or replace function app.quirofano_exigir_programar(p_unidad uuid) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_propio uuid;
begin
  if p_unidad is null or p_unidad is distinct from app.unidad_quirofano() or not coalesce(app.es_jefe(), false) then
    raise exception 'Solo el jefe del servicio y su suplente programan' using errcode = '42501';
  end if;
  v_propio := app.servicio_hospital_propio();
  if v_propio is null then
    raise exception 'Tu servicio todavía no está en el quirófano del hospital: pídelo en Configuración'
      using errcode = 'P0001', hint = 'sin_servicio_hospital';
  end if;
  return v_propio;
end $$;
revoke all on function app.quirofano_exigir_programar(uuid) from public, anon, authenticated, service_role;

-- Dónde cae un instante: sala de la unidad, día quirúrgico, turno, turno dueño y su reparto; y el
-- estado que le toca (programada / propuesta) o un error en llano.
create or replace function app.quirofano_lugar(p_unidad uuid, p_sala uuid, p_inicio timestamptz,
                                               p_propio uuid, p_piso boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  u record;
  v_dueno public.turno_quirurgico;
  t record;
  v_estado public.estado_programacion;
begin
  if p_inicio is null then
    raise exception 'Falta la hora de inicio' using errcode = '22023';
  end if;
  if not exists (select from public.salas s where s.id = p_sala and s.unidad_id = p_unidad and s.quitada_en is null) then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  select * into u from app.quirofano_ubicar(p_unidad, p_inicio);
  if u.fecha < app.hoy_de_la_unidad(p_unidad) then
    raise exception 'Esa fecha ya pasó' using errcode = '22023', hint = 'pasado';
  end if;
  v_dueno := app.quirofano_turno_dueno(p_unidad, u.turno, u.minuto);
  if v_dueno is null then
    raise exception 'A esa hora la sala no tiene turno' using errcode = 'P0001', hint = 'sin_turno';
  end if;
  select * into t from app.tramos_de_la_unidad(p_unidad, u.fecha, u.fecha, p_sala) x where x.turno = v_dueno;
  v_estado := case
    when t.asignacion = 'servicio' and t.servicio_hospital_id = p_propio then 'programada'
    when t.asignacion = 'colegiada' or (t.asignacion = 'servicio' and t.ofrecido) then
      case when p_piso then 'programada' else 'propuesta' end
  end;
  if v_estado is null then
    raise exception '%', case t.asignacion
        when 'cerrada' then 'La sala está cerrada ese día'
        when 'sin_turno' then 'La sala no opera en ese turno'
        else 'Ese turno es de otro servicio' end
      using errcode = 'P0001', hint = 'tramo';
  end if;
  return jsonb_build_object('fecha', u.fecha, 'turno', u.turno, 'minuto', u.minuto, 'dueno', v_dueno,
                            'estado', v_estado);
end $$;
revoke all on function app.quirofano_lugar(uuid, uuid, timestamptz, uuid, boolean) from public, anon, authenticated, service_role;

-- Avisos que no impiden (espejo de revisarLugar y textoAviso, tiempo.ts): fuera de turno, fin de
-- turno, preparación antes y después, festivo.
create or replace function app.quirofano_avisos(p_unidad uuid, p_sala uuid, p_lugar jsonb, p_inicio timestamptz,
                                                p_fin timestamptz, p_excluir uuid[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_zona text := app.zona_horaria_unidad(p_unidad);
  v_fecha date := (p_lugar ->> 'fecha')::date;
  v_turno public.turno_quirurgico := (p_lugar ->> 'turno')::public.turno_quirurgico;
  v_prep integer := coalesce((select q.preparacion_min from public.quirofano_unidad q where q.unidad_id = p_unidad), 45);
  v_fin_turno timestamptz;
  v_previa timestamptz;
  v_siguiente timestamptz;
  a jsonb := '[]'::jsonb;
  f text;
begin
  if v_turno is null then
    a := a || jsonb_build_object('clave', 'fuera_de_turno', 'texto',
      'Empieza a las ' || to_char(p_inicio at time zone v_zona, 'HH24:MI')
      || ', fuera de turno: a esa hora no hay turno quirúrgico.');
  else
    select app.instante_en_unidad(p_unidad, v_fecha, t.fin) into v_fin_turno
      from app.quirofano_turnos_minutos(p_unidad) t where t.turno = v_turno;
    if p_fin > v_fin_turno then
      a := a || jsonb_build_object('clave', 'fin_de_turno', 'texto',
        'Termina a las ' || to_char(p_fin at time zone v_zona, 'HH24:MI') || ', después del fin del turno '
        || v_turno || ' (' || to_char(v_fin_turno at time zone v_zona, 'HH24:MI') || ').');
    end if;
  end if;
  select max(x.fin) into v_previa from public.programaciones_quirofano x
   where x.sala_id = p_sala and x.liberada_en is null and x.fin <= p_inicio and x.fin > p_inicio - interval '1 day'
     and not (x.id = any (coalesce(p_excluir, '{}')));
  if v_previa is not null and p_inicio - v_previa < make_interval(mins => v_prep) then
    a := a || jsonb_build_object('clave', 'preparacion_antes', 'texto',
      'Quedan ' || (extract(epoch from p_inicio - v_previa) / 60)::integer
      || ' min de preparación de sala después de la cirugía que termina a las '
      || to_char(v_previa at time zone v_zona, 'HH24:MI') || '. Lo configurado son ' || v_prep || ' min.');
  end if;
  select min(x.inicio) into v_siguiente from public.programaciones_quirofano x
   where x.sala_id = p_sala and x.liberada_en is null and x.inicio >= p_fin and x.inicio < p_fin + interval '1 day'
     and not (x.id = any (coalesce(p_excluir, '{}')));
  if v_siguiente is not null and v_siguiente - p_fin < make_interval(mins => v_prep) then
    a := a || jsonb_build_object('clave', 'preparacion_despues', 'texto',
      'Quedan ' || (extract(epoch from v_siguiente - p_fin) / 60)::integer
      || ' min de preparación de sala antes de la cirugía de las '
      || to_char(v_siguiente at time zone v_zona, 'HH24:MI') || '. Lo configurado son ' || v_prep || ' min.');
  end if;
  select x.nombre into f from app.festivos_de_unidad(p_unidad, v_fecha, v_fecha) x;
  if f is not null then
    a := a || jsonb_build_object('clave', 'festivo', 'texto', 'Es día festivo: ' || f || '.');
  end if;
  return a;
end $$;
revoke all on function app.quirofano_avisos(uuid, uuid, jsonb, timestamptz, timestamptz, uuid[])
  from public, anon, authenticated, service_role;

-- Aviso del cirujano ausente ese día (ausentismos de su servicio).
create or replace function app.quirofano_aviso_cirujano(p_servicio uuid, p_cirujano uuid, p_fecha date) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((
    select jsonb_build_array(jsonb_build_object('clave', 'cirujano_ausente', 'texto',
             p.nombre_completo || ' tiene ' || case a.tipo when 'vacaciones' then 'vacaciones'
               when 'incapacidad' then 'incapacidad' when 'permiso' then 'permiso'
               when 'comision' then 'comisión' else 'una ausencia' end || ' ese día.'))
      from public.ausentismos a
      join public.personal p on p.id = a.personal_id and p.servicio_id = a.servicio_id
     where a.servicio_id = p_servicio and a.personal_id = p_cirujano and a.anulado_en is null
       and p_fecha between a.desde and a.hasta
     order by a.desde
     limit 1), '[]'::jsonb)
$$;
revoke all on function app.quirofano_aviso_cirujano(uuid, uuid, date) from public, anon, authenticated, service_role;

-- «Los laboratorios vencen el …, antes de la cirugía» (Piso; avisa, no impide). Vigencia del
-- servicio (banderas.censo.vigencia_labs_dias, 30 de fábrica) sobre el más viejo de Hb, TP y plaquetas.
create or replace function app.quirofano_aviso_vigencia(p_cirugia uuid, p_fecha date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  v_dias integer;
  v_viejo timestamptz;
  v_vence date;
  l jsonb;
begin
  select x.* into e from public.cirugias c join public.estancias x on x.id = c.estancia_id and x.servicio_id = c.servicio_id
   where c.id = p_cirugia;
  if e.id is null or not e.requiere_protocolo or p_fecha is null then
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
end $$;
revoke all on function app.quirofano_aviso_vigencia(uuid, date) from public, anon, authenticated, service_role;

-- El material de una estancia de Piso: ¿lo requiere? ¿está al menos solicitado? Nombre y estado.
create or replace function app.material_de_estancia(e public.estancias) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.material_solicitado_de(e);
  m public.solicitudes_material;
  v_abierto boolean;
  v_en_cirugia boolean;
begin
  select * into m from public.solicitudes_material x
   where x.servicio_id = e.servicio_id and x.estancia_id = e.id and x.anulada_en is null
   order by x.creado_en desc, x.id limit 1;
  v_abierto := exists (select from public.pendientes p
                        where p.estancia_id = e.id and p.servicio_id = e.servicio_id
                          and p.tipo = 'material_osteosintesis' and p.estado = 'abierto');
  v_en_cirugia := exists (select from public.cirugias c
                           where c.estancia_id = e.id and c.servicio_id = e.servicio_id
                             and c.estado in ('en_cola', 'programada') and c.requiere_material);
  return jsonb_build_object(
    'requiere', v_abierto or v_en_cirugia or (s ->> 'solicitado')::boolean or m.id is not null,
    'solicitado', (s ->> 'solicitado')::boolean or m.id is not null,
    'nombre', coalesce(m.nombre, nullif(btrim(s ->> 'material'), ''), 'Material a medida'),
    'estado', coalesce(m.estado::text, 'solicitado'),
    'solicitud_id', m.id,
    'pendiente_id', coalesce(m.pendiente_id, (s ->> 'pendiente_id')::uuid),
    'en', coalesce(m.solicitada_en, (s ->> 'en')::timestamptz),
    'por', s ->> 'por');
end $$;
revoke all on function app.material_de_estancia(public.estancias) from public, anon, authenticated, service_role;

-- La solicitud viva de material de una cirugía (creándola al programar con lo que trae Piso).
create or replace function app.quirofano_material_de_cirugia(c public.cirugias, p_crear boolean)
returns public.solicitudes_material
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.solicitudes_material;
  e public.estancias;
  j jsonb;
begin
  select * into m from public.solicitudes_material x
   where x.servicio_id = c.servicio_id and x.cirugia_id = c.id and x.anulada_en is null;
  if m.id is not null or not p_crear then
    return m;
  end if;
  if c.estancia_id is null then
    return m;
  end if;
  select * into e from public.estancias where id = c.estancia_id and servicio_id = c.servicio_id;
  -- La que el jefe ya había marcado antes de programar (sin cirugía todavía).
  select * into m from public.solicitudes_material x
   where x.servicio_id = c.servicio_id and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
   order by x.creado_en desc, x.id limit 1 for update;
  if m.id is not null then
    update public.solicitudes_material set cirugia_id = c.id where id = m.id returning * into m;
    return m;
  end if;
  j := app.material_de_estancia(e);
  if not (j ->> 'solicitado')::boolean then
    return m;
  end if;
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, pendiente_id,
                                           nombre, estado, solicitada_por, solicitada_en)
  values (c.unidad_id, c.servicio_id, 'piso', c.id, e.id, (j ->> 'pendiente_id')::uuid, left(j ->> 'nombre', 200),
          'solicitado',
          (select s.registrada_por from public.pendiente_solicitudes s
            where s.pendiente_id = (j ->> 'pendiente_id')::uuid and s.servicio_id = c.servicio_id and s.deshecha_en is null
            order by s.creado_en desc limit 1),
          coalesce((j ->> 'en')::timestamptz, now()))
  returning * into m;
  return m;
end $$;
revoke all on function app.quirofano_material_de_cirugia(public.cirugias, boolean) from public, anon, authenticated, service_role;

-- La foto de una programación para el historial.
create or replace function app.programacion_foto(p public.programaciones_quirofano) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('sala_id', p.sala_id, 'fecha', p.fecha, 'turno', p.turno, 'inicio', p.inicio,
                            'fin', p.fin, 'estado', p.estado,
                            'material', (select m.estado from public.solicitudes_material m
                                          where m.servicio_id = p.servicio_id and m.cirugia_id = p.cirugia_id
                                            and m.anulada_en is null))
$$;
revoke all on function app.programacion_foto(public.programaciones_quirofano) from public, anon, authenticated, service_role;

-- Cambió el día: material confirmado vuelve a «Solicitado» (el proveedor reconfirma) y Piso mueve su
-- preparación. Devuelve los avisos.
create or replace function app.quirofano_cambio_de_dia(p public.programaciones_quirofano, p_fecha_antes date)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a jsonb := '[]'::jsonb;
  n integer;
  c public.cirugias;
begin
  if p.fecha = p_fecha_antes or p.cirugia_id is null then
    return a;
  end if;
  update public.solicitudes_material
     set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null,
         opcion_confirmada = null
   where servicio_id = p.servicio_id and cirugia_id = p.cirugia_id and anulada_en is null and estado = 'confirmado';
  get diagnostics n = row_count;
  if n > 0 then
    a := a || jsonb_build_object('clave', 'material_regresa', 'texto',
                                 'El material vuelve a «Solicitado»: hay que confirmarlo para la nueva fecha.');
  end if;
  select * into c from public.cirugias where id = p.cirugia_id;
  if c.estancia_id is not null and c.estado = 'programada' then
    perform app.preparar_cirugia_interna(c.id, p.fecha);
  end if;
  return a;
end $$;
revoke all on function app.quirofano_cambio_de_dia(public.programaciones_quirofano, date) from public, anon, authenticated, service_role;

-- Reglas de fecha al mover (hoy solo sala u hora; lo pasado no se toca).
create or replace function app.quirofano_puede_mover(p_unidad uuid, p_fecha_antes date, p_fecha_nueva date)
returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_hoy date := app.hoy_de_la_unidad(p_unidad);
begin
  if p_fecha_antes < v_hoy then
    raise exception 'Esa cirugía ya pasó: no se mueve' using errcode = 'P0001', hint = 'pasado';
  end if;
  if p_fecha_antes = v_hoy and p_fecha_nueva <> v_hoy then
    raise exception 'Hoy solo se cambia la sala, la hora o el orden' using errcode = 'P0001', hint = 'hoy';
  end if;
end $$;
revoke all on function app.quirofano_puede_mover(uuid, date, date) from public, anon, authenticated, service_role;

-- ── Programar (primera vez) ────────────────────────────────────────────────────────────────────
create or replace function app.fn_programar(p_cirugia uuid, p_estancia uuid, p_sala uuid, p_inicio timestamptz,
                                            p_duracion_min integer, p_cirujano uuid default null,
                                            p_sangre jsonb default null, p_notas text default null,
                                            p_sin_protocolo boolean default false, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  e public.estancias;
  c public.cirugias;
  p public.programaciones_quirofano;
  m public.solicitudes_material;
  j jsonb;
  v_mat jsonb;
  v_lugar jsonb;
  v_fin timestamptz;
  v_cirujano uuid;
  v_paquetes smallint;
  v_tipo text;
  v_notas text := nullif(btrim(coalesce(p_notas, '')), '');
  v_avisos jsonb;
  v_lote uuid := gen_random_uuid();
begin
  v_propio := app.quirofano_exigir_programar(v_unidad);
  if p_clave is not null then
    select * into p from public.programaciones_quirofano x where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if p.id is not null then
      return jsonb_build_object('programacion_id', p.id, 'cirugia_id', p.cirugia_id, 'repetido', true,
                                'estado', p.estado, 'fecha', p.fecha, 'version', p.version, 'avisos', '[]'::jsonb,
                                'nombre', app.nombre_de_programacion(p));
    end if;
  end if;
  if num_nonnulls(p_cirugia, p_estancia) <> 1 then
    raise exception 'Elige al paciente' using errcode = '22023';
  end if;
  if p_duracion_min is null or p_duracion_min < 10 or p_duracion_min > 960 then
    raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
  end if;
  if length(coalesce(v_notas, '')) > 500 then
    raise exception 'Las notas caben en 500 letras' using errcode = '22023';
  end if;
  v_fin := p_inicio + make_interval(mins => p_duracion_min);

  -- El paciente: de Piso (estancia) o una cirugía en cola (consulta externa, o de Piso ya creada).
  if p_cirugia is not null then
    select * into c from public.cirugias x
     where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
    if c.id is null then
      raise exception 'Cirugía no encontrada' using errcode = 'P0002';
    end if;
    if c.estado <> 'en_cola' then
      raise exception 'Esa cirugía ya tiene fecha o ya no está en la cola' using errcode = 'P0001', hint = 'estado';
    end if;
    if c.estancia_id is not null then
      p_estancia := c.estancia_id;
    end if;
  end if;
  if p_estancia is not null then
    select * into e from public.estancias x
     where x.id = p_estancia and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null
     for update;
    if e.id is null then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    if exists (select from public.cirugias x where x.estancia_id = e.id and x.servicio_id = v_servicio
                                               and x.estado = 'programada') then
      raise exception 'Ya está programado' using errcode = 'P0001', hint = 'estado';
    end if;
    -- Reglas del 6-dic: bloquea lo que falta o vence, «no apto», grave y las detenciones; los
    -- avisos no. La única salida es el camino 2 (Programar sin protocolo / de urgencia, en Piso).
    j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
    if e.estado <> 'listo_para_programar' or not coalesce((j ->> 'listo')::boolean, false) then
      raise exception 'Todavía no está listo para programar: %',
        coalesce((select string_agg(m2 ->> 'texto', '; ' order by o)
                    from jsonb_array_elements(j -> 'motivos') with ordinality x (m2, o)), 'revisa su protocolo')
        using errcode = 'P0001', hint = 'protocolo';
    end if;
    if j ? 'sin_protocolo_completo' and not coalesce(p_sin_protocolo, false) then
      raise exception 'Está marcado «Sin protocolo completo»: confirma que lo programas así'
        using errcode = 'P0001', hint = 'sin_protocolo';
    end if;
    v_mat := app.material_de_estancia(e);
    if (v_mat ->> 'requiere')::boolean and not (v_mat ->> 'solicitado')::boolean then
      raise exception 'Falta pedir el material' using errcode = 'P0001', hint = 'material';
    end if;
    if c.id is null then
      select * into c from public.cirugias x
       where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'en_cola'
       order by x.creado_en, x.id limit 1 for update;
    end if;
    if c.id is null then
      insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id,
                                   diagnostico_cie10, diagnostico_texto, procedimiento_planeado_texto,
                                   requiere_material, modalidad)
      values (e.unidad_id, v_servicio, e.paciente_id, e.id, 'piso', v_quien, e.diagnostico_cie10,
              left(e.diagnostico_texto, 500), left(nullif(btrim(e.tratamiento_requerido), ''), 300),
              (v_mat ->> 'requiere')::boolean, 'hospitalizacion')
      returning * into c;
    end if;
  else
    -- Consulta externa: el material al menos solicitado si lo requiere.
    if c.requiere_material and not exists (select from public.solicitudes_material x
                                            where x.servicio_id = v_servicio and x.cirugia_id = c.id
                                              and x.anulada_en is null) then
      raise exception 'Falta pedir el material' using errcode = 'P0001', hint = 'material';
    end if;
  end if;

  -- Cirujano (de fábrica, el tratante), del servicio.
  v_cirujano := coalesce(p_cirujano, c.cirujano_id, e.medico_tratante_id);
  if v_cirujano is not null and not exists (select from public.personal x
                                             where x.id = v_cirujano and x.servicio_id = v_servicio and x.activo) then
    raise exception 'Ese cirujano no es del servicio' using errcode = '22023';
  end if;
  -- Sangre: paquetes y tipo (precargado del expediente; si no hay, «sin tipificar»).
  if p_sangre is not null and jsonb_typeof(p_sangre) = 'object' and coalesce(p_sangre ->> 'paquetes', '') <> '' then
    v_paquetes := (p_sangre ->> 'paquetes')::smallint;
    v_tipo := coalesce(nullif(p_sangre ->> 'tipo', ''),
                       (select pa.tipo_sangre from public.pacientes pa where pa.id = c.paciente_id), 'sin_tipificar');
    if v_paquetes not between 1 and 10
       or v_tipo not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar') then
      raise exception 'Revisa los paquetes de sangre (1 a 10) y el tipo' using errcode = '22023', hint = 'sangre';
    end if;
  end if;

  -- El lugar y la regla de oro.
  v_lugar := app.quirofano_lugar(v_unidad, p_sala, p_inicio, v_propio, e.id is not null);
  perform app.quirofano_candados(array[p_sala || '/' || (v_lugar ->> 'fecha')]);
  if not app.quirofano_libre(p_sala, p_inicio, v_fin, null) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  begin
    insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                 inicio, fin, cirugia_id, estado, programada_por, clave_idempotencia)
    values (v_unidad, v_servicio, v_propio, p_sala, (v_lugar ->> 'fecha')::date,
            (v_lugar ->> 'turno')::public.turno_quirurgico, p_inicio, v_fin, c.id,
            (v_lugar ->> 'estado')::public.estado_programacion, v_quien, p_clave)
    returning * into p;
  exception when exclusion_violation then
    raise exception 'Ese horario se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  update public.cirugias
     set estado = 'programada', programacion_actual_id = p.id, cirujano_id = v_cirujano,
         sangre_paquetes = v_paquetes, sangre_tipo = v_tipo, notas = coalesce(v_notas, notas)
   where id = c.id
  returning * into c;
  m := app.quirofano_material_de_cirugia(c, true);
  if e.id is not null then
    perform app.preparar_cirugia_interna(c.id, p.fecha);
  end if;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
  values (v_unidad, v_servicio, p.id, 'programada', null, app.programacion_foto(p), v_lote, v_quien);

  v_avisos := app.quirofano_avisos(v_unidad, p_sala, v_lugar, p_inicio, v_fin, array[p.id])
              || app.quirofano_aviso_cirujano(v_servicio, v_cirujano, p.fecha)
              || app.quirofano_aviso_vigencia(c.id, p.fecha)
              || case when m.id is not null and m.estado <> 'confirmado'
                      then jsonb_build_array(jsonb_build_object('clave', 'material_sin_confirmar', 'texto',
                             'El material (' || m.nombre || ') aún no está confirmado.'))
                      else '[]'::jsonb end;
  return jsonb_build_object('programacion_id', p.id, 'cirugia_id', c.id, 'repetido', false, 'estado', p.estado,
                            'fecha', p.fecha, 'turno', p.turno, 'version', p.version, 'lote', v_lote,
                            'avisos', v_avisos, 'nombre', app.nombre_de_programacion(p),
                            'estado_paciente', (select x.estado from public.estancias x where x.id = e.id));
end $$;
revoke all on function app.fn_programar(uuid, uuid, uuid, timestamptz, integer, uuid, jsonb, text, boolean, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_programar(uuid, uuid, uuid, timestamptz, integer, uuid, jsonb, text, boolean, uuid)
  to authenticated;

-- ── Mover al instante ──────────────────────────────────────────────────────────────────────────
-- Toma y comprueba una programación propia, viva, de una cirugía aún programada (interna).
create or replace function app.quirofano_tomar_propia(p_programacion uuid, p_version integer, p_servicio uuid)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano := app.programacion_tomar(p_programacion, p_version);
begin
  if p.servicio_id is distinct from p_servicio then
    raise exception 'Cirugía programada no encontrada' using errcode = 'P0002';
  end if;
  if p.liberada_en is not null then
    raise exception 'Esa cirugía ya no está programada' using errcode = 'P0001', hint = 'liberada';
  end if;
  if p.cirugia_id is not null and not exists (select from public.cirugias c
                                               where c.id = p.cirugia_id and c.estado = 'programada') then
    raise exception 'Esa cirugía ya no se mueve' using errcode = 'P0001', hint = 'estado';
  end if;
  return p;
end $$;
revoke all on function app.quirofano_tomar_propia(uuid, integer, uuid) from public, anon, authenticated, service_role;

create or replace function app.quirofano_es_piso(p public.programaciones_quirofano) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select c.estancia_id is not null from public.cirugias c where c.id = p.cirugia_id), false)
$$;
revoke all on function app.quirofano_es_piso(public.programaciones_quirofano) from public, anon, authenticated, service_role;

create or replace function app.fn_mover_programacion(p_programacion uuid, p_sala uuid, p_inicio timestamptz,
                                                     p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  p public.programaciones_quirofano;
  antes public.programaciones_quirofano;
  v_lugar jsonb;
  v_fin timestamptz;
  v_lote uuid := gen_random_uuid();
  v_avisos jsonb;
begin
  v_propio := app.quirofano_exigir_programar(v_unidad);
  antes := app.quirofano_tomar_propia(p_programacion, p_version, v_servicio);
  v_lugar := app.quirofano_lugar(v_unidad, p_sala, p_inicio, v_propio, app.quirofano_es_piso(antes));
  perform app.quirofano_puede_mover(v_unidad, antes.fecha, (v_lugar ->> 'fecha')::date);
  v_fin := p_inicio + (antes.fin - antes.inicio);
  if antes.sala_id = p_sala and antes.inicio = p_inicio then
    return jsonb_build_object('programacion_id', antes.id, 'lote', null, 'version', antes.version, 'avisos', '[]'::jsonb,
                              'fecha', antes.fecha, 'nombre', app.nombre_de_programacion(antes));
  end if;
  perform app.quirofano_candados(array[antes.sala_id || '/' || antes.fecha, p_sala || '/' || (v_lugar ->> 'fecha')]);
  if not app.quirofano_libre(p_sala, p_inicio, v_fin, array[antes.id]) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  begin
    update public.programaciones_quirofano
       set sala_id = p_sala, fecha = (v_lugar ->> 'fecha')::date, turno = (v_lugar ->> 'turno')::public.turno_quirurgico,
           inicio = p_inicio, fin = v_fin, estado = (v_lugar ->> 'estado')::public.estado_programacion
     where id = antes.id
    returning * into p;
  exception when exclusion_violation then
    raise exception 'Ese horario se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  v_avisos := app.quirofano_cambio_de_dia(p, antes.fecha);
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
  values (v_unidad, v_servicio, p.id, 'movida', app.programacion_foto(antes), app.programacion_foto(p), v_lote, v_quien);
  v_avisos := app.quirofano_avisos(v_unidad, p_sala, v_lugar, p_inicio, v_fin, array[p.id]) || v_avisos
              || app.quirofano_aviso_cirujano(v_servicio, (select c.cirujano_id from public.cirugias c where c.id = p.cirugia_id), p.fecha)
              || app.quirofano_aviso_vigencia(p.cirugia_id, p.fecha);
  return jsonb_build_object('programacion_id', p.id, 'lote', v_lote, 'version', p.version, 'fecha', p.fecha,
                            'turno', p.turno, 'estado', p.estado, 'avisos', v_avisos,
                            'nombre', app.nombre_de_programacion(p));
end $$;
revoke all on function app.fn_mover_programacion(uuid, uuid, timestamptz, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_mover_programacion(uuid, uuid, timestamptz, integer) to authenticated;

-- ── Intercambiar dos cirugías (atómico) ────────────────────────────────────────────────────────
-- Cada una toma el lugar (sala e inicio) de la otra con su propia duración.
create or replace function app.fn_intercambiar(p_a uuid, p_b uuid, p_version_a integer default null,
                                               p_version_b integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  a0 public.programaciones_quirofano;
  b0 public.programaciones_quirofano;
  a1 public.programaciones_quirofano;
  b1 public.programaciones_quirofano;
  la jsonb;
  lb jsonb;
  v_lote uuid := gen_random_uuid();
  v_avisos jsonb := '[]'::jsonb;
begin
  v_propio := app.quirofano_exigir_programar(v_unidad);
  if p_a is null or p_b is null or p_a = p_b then
    raise exception 'Elige dos cirugías distintas' using errcode = '22023';
  end if;
  -- En orden de id: dos intercambios cruzados no se interbloquean.
  if p_a < p_b then
    a0 := app.quirofano_tomar_propia(p_a, p_version_a, v_servicio);
    b0 := app.quirofano_tomar_propia(p_b, p_version_b, v_servicio);
  else
    b0 := app.quirofano_tomar_propia(p_b, p_version_b, v_servicio);
    a0 := app.quirofano_tomar_propia(p_a, p_version_a, v_servicio);
  end if;
  la := app.quirofano_lugar(v_unidad, b0.sala_id, b0.inicio, v_propio, app.quirofano_es_piso(a0));
  lb := app.quirofano_lugar(v_unidad, a0.sala_id, a0.inicio, v_propio, app.quirofano_es_piso(b0));
  perform app.quirofano_puede_mover(v_unidad, a0.fecha, (la ->> 'fecha')::date);
  perform app.quirofano_puede_mover(v_unidad, b0.fecha, (lb ->> 'fecha')::date);
  perform app.quirofano_candados(array[a0.sala_id || '/' || a0.fecha, b0.sala_id || '/' || b0.fecha]);
  begin
    set constraints public.programaciones_sin_traslape deferred;
    update public.programaciones_quirofano
       set sala_id = b0.sala_id, fecha = (la ->> 'fecha')::date, turno = (la ->> 'turno')::public.turno_quirurgico,
           inicio = b0.inicio, fin = b0.inicio + (a0.fin - a0.inicio),
           estado = (la ->> 'estado')::public.estado_programacion
     where id = a0.id returning * into a1;
    update public.programaciones_quirofano
       set sala_id = a0.sala_id, fecha = (lb ->> 'fecha')::date, turno = (lb ->> 'turno')::public.turno_quirurgico,
           inicio = a0.inicio, fin = a0.inicio + (b0.fin - b0.inicio),
           estado = (lb ->> 'estado')::public.estado_programacion
     where id = b0.id returning * into b1;
    set constraints public.programaciones_sin_traslape immediate;
  exception when exclusion_violation then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end;
  v_avisos := app.quirofano_cambio_de_dia(a1, a0.fecha) || app.quirofano_cambio_de_dia(b1, b0.fecha);
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
  values (v_unidad, v_servicio, a1.id, 'intercambiada', app.programacion_foto(a0), app.programacion_foto(a1), v_lote, v_quien),
         (v_unidad, v_servicio, b1.id, 'intercambiada', app.programacion_foto(b0), app.programacion_foto(b1), v_lote, v_quien);
  return jsonb_build_object('lote', v_lote, 'avisos', v_avisos,
                            'programaciones', jsonb_build_array(
                              jsonb_build_object('programacion_id', a1.id, 'version', a1.version, 'fecha', a1.fecha),
                              jsonb_build_object('programacion_id', b1.id, 'version', b1.version, 'fecha', b1.fecha)));
end $$;
revoke all on function app.fn_intercambiar(uuid, uuid, integer, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_intercambiar(uuid, uuid, integer, integer) to authenticated;

-- ── Recorrer (atómico) ─────────────────────────────────────────────────────────────────────────
-- Pone la cirugía en (sala, inicio) y recorre hacia adelante, con su misma duración y orden, las del
-- servicio que empiezan desde ahí ese día y se encimarían. Si lo recorrido choca con otra (de
-- cualquier servicio), no se hace nada.
create or replace function app.fn_recorrer(p_programacion uuid, p_sala uuid, p_inicio timestamptz,
                                           p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  antes public.programaciones_quirofano;
  p public.programaciones_quirofano;
  x public.programaciones_quirofano;
  v_lugar jsonb;
  lx jsonb;
  v_fin timestamptz;
  v_cursor timestamptz;
  v_lote uuid := gen_random_uuid();
  v_avisos jsonb := '[]'::jsonb;
  v_movidas jsonb := '[]'::jsonb;
  v_antes jsonb := '{}'::jsonb;
begin
  v_propio := app.quirofano_exigir_programar(v_unidad);
  antes := app.quirofano_tomar_propia(p_programacion, p_version, v_servicio);
  v_lugar := app.quirofano_lugar(v_unidad, p_sala, p_inicio, v_propio, app.quirofano_es_piso(antes));
  perform app.quirofano_puede_mover(v_unidad, antes.fecha, (v_lugar ->> 'fecha')::date);
  v_fin := p_inicio + (antes.fin - antes.inicio);
  perform app.quirofano_candados(array[antes.sala_id || '/' || antes.fecha, p_sala || '/' || (v_lugar ->> 'fecha')]);
  -- Una que empieza antes y se encimaría no se recorre hacia atrás.
  if exists (select from public.programaciones_quirofano y
              where y.sala_id = p_sala and y.liberada_en is null and y.id <> antes.id
                and y.inicio < p_inicio and y.fin > p_inicio) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  begin
    set constraints public.programaciones_sin_traslape deferred;
    update public.programaciones_quirofano
       set sala_id = p_sala, fecha = (v_lugar ->> 'fecha')::date, turno = (v_lugar ->> 'turno')::public.turno_quirurgico,
           inicio = p_inicio, fin = v_fin, estado = (v_lugar ->> 'estado')::public.estado_programacion
     where id = antes.id returning * into p;
    v_movidas := v_movidas || jsonb_build_object('id', p.id, 'fecha_antes', antes.fecha);
    v_antes := v_antes || jsonb_build_object(p.id::text, app.programacion_foto(antes));
    v_cursor := v_fin;
    for x in select * from public.programaciones_quirofano y
              where y.sala_id = p_sala and y.liberada_en is null and y.id <> antes.id
                and y.servicio_id = v_servicio and y.fecha = p.fecha and y.inicio >= p_inicio
              order by y.inicio, y.id
              for update loop
      exit when x.inicio >= v_cursor;
      v_antes := v_antes || jsonb_build_object(x.id::text, app.programacion_foto(x));
      lx := app.quirofano_lugar(v_unidad, p_sala, v_cursor, v_propio, app.quirofano_es_piso(x));
      perform app.quirofano_puede_mover(v_unidad, x.fecha, (lx ->> 'fecha')::date);
      perform app.quirofano_candados(array[p_sala || '/' || (lx ->> 'fecha')]);
      update public.programaciones_quirofano
         set fecha = (lx ->> 'fecha')::date, turno = (lx ->> 'turno')::public.turno_quirurgico,
             inicio = v_cursor, fin = v_cursor + (x.fin - x.inicio),
             estado = (lx ->> 'estado')::public.estado_programacion
       where id = x.id;
      v_movidas := v_movidas || jsonb_build_object('id', x.id, 'fecha_antes', x.fecha);
      v_cursor := v_cursor + (x.fin - x.inicio);
    end loop;
    set constraints public.programaciones_sin_traslape immediate;
  exception when exclusion_violation then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end;
  for x in select y.* from public.programaciones_quirofano y
            join jsonb_array_elements(v_movidas) mv on (mv ->> 'id')::uuid = y.id loop
    v_avisos := v_avisos || app.quirofano_cambio_de_dia(x, (select (mv ->> 'fecha_antes')::date
                                                           from jsonb_array_elements(v_movidas) mv
                                                          where (mv ->> 'id')::uuid = x.id));
    insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
    values (v_unidad, v_servicio, x.id, 'recorrida', v_antes -> x.id::text, app.programacion_foto(x), v_lote, v_quien);
  end loop;
  return jsonb_build_object('lote', v_lote, 'avisos', v_avisos, 'recorridas', jsonb_array_length(v_movidas) - 1,
                            'programacion_id', p.id, 'version', p.version);
end $$;
revoke all on function app.fn_recorrer(uuid, uuid, timestamptz, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_recorrer(uuid, uuid, timestamptz, integer) to authenticated;

-- ── Desprogramar ───────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_desprogramar(p_programacion uuid, p_motivo text default null,
                                               p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  antes public.programaciones_quirofano;
  p public.programaciones_quirofano;
  c public.cirugias;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_lote uuid := gen_random_uuid();
  v_estado public.estado_estancia;
begin
  perform app.quirofano_exigir_programar(v_unidad);
  antes := app.quirofano_tomar_propia(p_programacion, p_version, v_servicio);
  if antes.fecha <= app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Solo se desprograma de mañana en adelante' using errcode = 'P0001', hint = 'hoy';
  end if;
  if length(coalesce(v_motivo, '')) > 300 then
    raise exception 'El motivo cabe en 300 letras' using errcode = '22023';
  end if;
  update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'desprogramada'
   where id = antes.id returning * into p;
  update public.cirugias set estado = 'en_cola', programacion_actual_id = null
   where id = antes.cirugia_id returning * into c;
  update public.solicitudes_material
     set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null, opcion_confirmada = null
   where servicio_id = v_servicio and cirugia_id = c.id and anulada_en is null and estado = 'confirmado';
  if c.estancia_id is not null then
    v_estado := app.soltar_programado(c.estancia_id);
  end if;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, motivo, lote, por)
  values (v_unidad, v_servicio, p.id, 'desprogramada', app.programacion_foto(antes), null, v_motivo, v_lote, v_quien);
  return jsonb_build_object('programacion_id', p.id, 'cirugia_id', c.id, 'lote', v_lote, 'estado_paciente', v_estado);
end $$;
revoke all on function app.fn_desprogramar(uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_desprogramar(uuid, text, integer) to authenticated;

-- ── Deshacer (por lote) ────────────────────────────────────────────────────────────────────────
create or replace function app.fn_deshacer_cambio(p_lote uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  v_titular boolean;
  r public.programacion_cambios;
  p public.programaciones_quirofano;
  q public.programaciones_quirofano;
  v_antes jsonb;
  v_lugar jsonb;
  v_lote uuid := gen_random_uuid();
  v_avisos jsonb := '[]'::jsonb;
  v_claves text[] := '{}';
  n integer := 0;
begin
  v_propio := app.quirofano_exigir_programar(v_unidad);
  v_titular := exists (select from public.personal x where x.id = (app.jefe()).id and x.tipo = 'jefe'
                                                    and x.servicio_id = v_servicio);
  if not exists (select from public.programacion_cambios c where c.servicio_id = v_servicio and c.lote = p_lote) then
    raise exception 'No hay nada que deshacer' using errcode = 'P0002';
  end if;
  if exists (select from public.programacion_cambios c
              where c.servicio_id = v_servicio and c.lote = p_lote
                and c.tipo not in ('movida', 'intercambiada', 'recorrida')) then
    raise exception 'Eso no se deshace aquí' using errcode = 'P0001', hint = 'tipo';
  end if;
  if exists (select from public.programacion_cambios c where c.servicio_id = v_servicio and c.deshace_lote = p_lote) then
    raise exception 'Ya se deshizo' using errcode = 'P0001', hint = 'deshecho';
  end if;
  -- Quien lo hizo, en sus primeros 10 minutos; después (o de otro), solo el jefe titular.
  if not v_titular and exists (select from public.programacion_cambios c
                                where c.servicio_id = v_servicio and c.lote = p_lote
                                  and (c.por is distinct from v_quien or now() > c.en + interval '10 minutes')) then
    raise exception 'Pasaron más de 10 minutos: pídele al jefe que la regrese' using errcode = '42501', hint = 'deshacer_vencido';
  end if;
  -- Tomar todas (en orden de id) y comprobar que siguen donde las dejó ese cambio.
  for r in select * from public.programacion_cambios c
            where c.servicio_id = v_servicio and c.lote = p_lote order by c.programacion_id loop
    p := app.quirofano_tomar_propia(r.programacion_id, null, v_servicio);
    if p.sala_id is distinct from (r.despues ->> 'sala_id')::uuid or p.inicio <> (r.despues ->> 'inicio')::timestamptz
       or p.fin <> (r.despues ->> 'fin')::timestamptz
       or exists (select from public.programacion_cambios c2
                   where c2.programacion_id = p.id and c2.servicio_id = v_servicio and c2.orden > r.orden and c2.lote <> p_lote) then
      raise exception 'Esa cirugía cambió después; muévela de nuevo' using errcode = 'P0001', hint = 'cambio_posterior';
    end if;
    perform app.quirofano_puede_mover(v_unidad, p.fecha, (r.antes ->> 'fecha')::date);
    v_claves := v_claves || (p.sala_id || '/' || p.fecha) || ((r.antes ->> 'sala_id') || '/' || (r.antes ->> 'fecha'));
  end loop;
  perform app.quirofano_candados(v_claves);
  begin
    set constraints public.programaciones_sin_traslape deferred;
    for r in select * from public.programacion_cambios c
              where c.servicio_id = v_servicio and c.lote = p_lote order by c.programacion_id loop
      v_lugar := app.quirofano_lugar(v_unidad, (r.antes ->> 'sala_id')::uuid, (r.antes ->> 'inicio')::timestamptz,
                                     v_propio, (select app.quirofano_es_piso(x) from public.programaciones_quirofano x
                                                 where x.id = r.programacion_id));
      update public.programaciones_quirofano
         set sala_id = (r.antes ->> 'sala_id')::uuid, fecha = (v_lugar ->> 'fecha')::date,
             turno = (v_lugar ->> 'turno')::public.turno_quirurgico,
             inicio = (r.antes ->> 'inicio')::timestamptz, fin = (r.antes ->> 'fin')::timestamptz,
             estado = (v_lugar ->> 'estado')::public.estado_programacion
       where id = r.programacion_id;
    end loop;
    set constraints public.programaciones_sin_traslape immediate;
  exception when exclusion_violation then
    raise exception 'Ese lugar ya se ocupó; no se puede regresar' using errcode = 'P0001', hint = 'no_alcanza';
  end;
  for r in select * from public.programacion_cambios c
            where c.servicio_id = v_servicio and c.lote = p_lote order by c.programacion_id loop
    select * into q from public.programaciones_quirofano where id = r.programacion_id;
    v_avisos := v_avisos || app.quirofano_cambio_de_dia(q, (r.despues ->> 'fecha')::date);
    insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote,
                                             deshace_lote, por)
    values (v_unidad, v_servicio, q.id, 'deshecha', r.despues, app.programacion_foto(q), v_lote, p_lote, v_quien);
    n := n + 1;
  end loop;
  return jsonb_build_object('lote', v_lote, 'deshechas', n, 'avisos', v_avisos);
end $$;
revoke all on function app.fn_deshacer_cambio(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_deshacer_cambio(uuid) to authenticated;

-- ── Acomodar la cola a mano ────────────────────────────────────────────────────────────────────
-- p_ids en el orden nuevo (estancias en «piso», cirugías en «externa»); vacío = volver al sugerido.
create or replace function app.fn_ordenar_cola(p_cola text, p_ids uuid[]) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  n integer := coalesce(cardinality(p_ids), 0);
begin
  perform app.quirofano_exigir_programar(v_unidad);
  if p_cola is null or p_cola not in ('piso', 'externa') then
    raise exception 'Cola no válida' using errcode = '22023';
  end if;
  if n > 500 or (select count(distinct x) from unnest(coalesce(p_ids, '{}')) x) <> n
     or array_position(coalesce(p_ids, '{}'), null) is not null then
    raise exception 'Lista no válida' using errcode = '22023';
  end if;
  if p_cola = 'piso' and exists (select from unnest(coalesce(p_ids, '{}')) x
                                  where not exists (select from public.estancias e
                                                     where e.id = x and e.servicio_id = v_servicio
                                                       and e.egreso_en is null and e.invalidada_en is null)) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  if p_cola = 'externa' and exists (select from unnest(coalesce(p_ids, '{}')) x
                                     where not exists (select from public.cirugias c
                                                        where c.id = x and c.servicio_id = v_servicio
                                                          and c.origen = 'externa' and c.estado = 'en_cola')) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  update public.cola_orden set anulado_en = now()
   where servicio_id = v_servicio and cola = p_cola and anulado_en is null;
  insert into public.cola_orden (unidad_id, servicio_id, cola, estancia_id, cirugia_id, posicion, por)
  select v_unidad, v_servicio, p_cola, case when p_cola = 'piso' then x end, case when p_cola = 'externa' then x end,
         o, v_quien
    from unnest(coalesce(p_ids, '{}')) with ordinality u (x, o);
  return n;
end $$;
revoke all on function app.fn_ordenar_cola(text, uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.fn_ordenar_cola(text, uuid[]) to authenticated;

-- ── Marcar el material (jefe o suplente) ───────────────────────────────────────────────────────
-- Una cirugía (con fecha o de externa) o un paciente de Piso sin fecha. Solo lo ya pedido.
create or replace function app.fn_marcar_material(p_cirugia uuid, p_estancia uuid, p_estado public.estado_material)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  c public.cirugias;
  e public.estancias;
  m public.solicitudes_material;
  j jsonb;
begin
  perform app.quirofano_exigir_programar(v_unidad);
  if num_nonnulls(p_cirugia, p_estancia) <> 1 or p_estado is null then
    raise exception 'Elige la cirugía y el estado del material' using errcode = '22023';
  end if;
  if p_cirugia is not null then
    select * into c from public.cirugias x
     where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
    if c.id is null then
      raise exception 'Cirugía no encontrada' using errcode = 'P0002';
    end if;
    m := app.quirofano_material_de_cirugia(c, true);
  else
    select * into e from public.estancias x
     where x.id = p_estancia and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null;
    if e.id is null then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    select * into c from public.cirugias x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado in ('en_cola', 'programada')
     order by (x.estado = 'programada') desc, x.creado_en limit 1;
    if c.id is not null then
      m := app.quirofano_material_de_cirugia(c, true);
    else
      select * into m from public.solicitudes_material x
       where x.servicio_id = v_servicio and x.estancia_id = e.id and x.anulada_en is null
       order by x.creado_en desc, x.id limit 1;
      if m.id is null then
        j := app.material_de_estancia(e);
        if (j ->> 'solicitado')::boolean then
          insert into public.solicitudes_material (unidad_id, servicio_id, origen, estancia_id, pendiente_id, nombre,
                                                   estado, solicitada_por, solicitada_en)
          values (e.unidad_id, v_servicio, 'piso', e.id, (j ->> 'pendiente_id')::uuid, left(j ->> 'nombre', 200),
                  'solicitado',
                  (select s.registrada_por from public.pendiente_solicitudes s
                    where s.pendiente_id = (j ->> 'pendiente_id')::uuid and s.servicio_id = v_servicio
                      and s.deshecha_en is null order by s.creado_en desc limit 1),
                  coalesce((j ->> 'en')::timestamptz, now()))
          returning * into m;
        end if;
      end if;
    end if;
  end if;
  if m.id is null then
    raise exception 'Falta pedir el material' using errcode = 'P0001', hint = 'material';
  end if;
  update public.solicitudes_material
     set estado = p_estado,
         confirmada_por = case when p_estado = 'confirmado' then v_quien end,
         confirmada_en = case when p_estado = 'confirmado' then now() end,
         confirmada_via = case when p_estado = 'confirmado' then 'jefe' end,
         opcion_confirmada = null
   where id = m.id returning * into m;
  return jsonb_build_object('solicitud_id', m.id, 'estado', m.estado, 'nombre', m.nombre, 'version', m.version);
end $$;
revoke all on function app.fn_marcar_material(uuid, uuid, public.estado_material) from public, anon, authenticated, service_role;
grant execute on function app.fn_marcar_material(uuid, uuid, public.estado_material) to authenticated;
