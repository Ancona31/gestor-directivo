-- Radiografía de la lesión como renglón del protocolo prequirúrgico (decisión del dueño, 30 nov).
-- Entra en las MISMAS vías y condiciones que labs, ECG y tele de tórax: al ingresar, solo con
-- protocolo (urgencias siempre; consulta externa y otro servicio si se responde que sí;
-- posquirúrgico nunca: app.protocolo_sugerido). Si el ingreso dice que ya la trae (estudios de la
-- lesión: "Radiografía"), nace HECHA ("La trajo al ingresar"), para que el renglón quede a la
-- vista y se le pueda agregar la foto. Su foto es un ESTUDIO (Rx, foto completa por omisión),
-- como tele de tórax y Rx de control (0135).
--
-- Se reemplazan, con el mismo cuerpo más rx_lesion:
--   app.asegurar_pendientes_regla   la crea al ingresar con protocolo (y la cierra si ya la trae)
--   app.semaforo_prequirurgico      abierta = amarillo "Falta radiografía de la lesión"
--   app.grupo_pendiente             grupo "rayos_x" de Hoy en el piso
--   app.fn_requiere_protocolo       "Sin protocolo" también la cancela
--   app.fn_completar_ingreso        p_protocolo acepta 'rx_lesion' ("ya la tenía")
--   app.pendientes_con_foto         estudio → rx_lesion, rx_torax, rx_control
--   app.fotos_de_pendientes         la incluye
--   app.historial_pendientes        renglón del protocolo, entre ECG y tele de tórax
--
-- Estancias activas existentes: se crea el renglón SOLO a las que tienen protocolo, siguen sin
-- egresar y están "recién ingresado" (protocolo abierto) sin cirugía realizada. Así ninguna cambia
-- de estado: las "listas para programar" o "programadas" ya completaron su protocolo y no se les
-- agrega nada. Si la estancia registró la radiografía en sus estudios del ingreso, nace hecha.
-- Sin privilegios nuevos de tabla; las funciones conservan sus grants (create or replace).

create or replace function app.asegurar_pendientes_regla(e public.estancias, al_ingresar boolean)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  tipos text[] := '{}';
  n integer;
begin
  if not e.requiere_protocolo or e.egreso_en is not null then
    return 0;
  end if;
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
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave)
  select e.unidad_id, e.servicio_id, e.id, t::public.tipo_pendiente, 'regla', t
    from unnest(tipos) t
  on conflict do nothing;
  get diagnostics n = row_count;
  -- La radiografía de la lesión que el paciente YA trae (estudios del ingreso) nace hecha: el
  -- renglón queda a la vista con "Agregar foto".
  if al_ingresar and 'radiografia' = any (coalesce(e.estudios_imagen, '{}')) then
    perform app.censo_cerrar_pendientes(e.id, array['rx_lesion']::public.tipo_pendiente[], 'resuelto',
                                        'La trajo al ingresar');
  end if;
  return n;
end $$;


create or replace function app.semaforo_prequirurgico(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  labs jsonb := app.censo_labs_vigentes(e.id);
  motivos jsonb := '[]'::jsonb;
  hay_rojo boolean := false;
  v numeric;
  tsh numeric;
  abiertos text[];
  r text;
  vv jsonb;
  m record;
begin
  -- Rojo: no operable
  if e.grave then
    motivos := motivos || jsonb_build_object('clave', 'grave', 'nivel', 'rojo', 'texto',
      'Grave' || coalesce(': ' || nullif(trim(e.grave_motivo), ''), ''));
  end if;
  v := (labs #>> '{glucosa,valor}')::numeric;
  if v > (cfg ->> 'glucosa_no_operable')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'glucosa_alta', 'nivel', 'rojo',
      'texto', format('Glucosa mayor de %s mg/dL', cfg ->> 'glucosa_no_operable'));
  end if;
  tsh := (labs #>> '{tsh,valor}')::numeric;
  if tsh > (cfg ->> 'tsh_critica')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_critica', 'nivel', 'rojo',
      'texto', format('TSH mayor de %s: probable hipotiroidismo sin control', cfg ->> 'tsh_critica'));
  end if;
  for m in select * from (values ('vpo', 'VPO'), ('vpa', 'VPA')) x (tipo, etiqueta) loop
    vv := app.censo_valoracion_vigente(e.id, m.tipo::public.tipo_valoracion);
    r := vv ->> 'resultado';
    if r = 'no_apto' then
      motivos := motivos || jsonb_build_object('clave', m.tipo || '_no_apto', 'nivel', 'rojo',
        'texto', m.etiqueta || ': no apto' || coalesce(' · ' || nullif(trim(vv ->> 'nota'), ''), ''));
    end if;
  end loop;
  hay_rojo := jsonb_array_length(motivos) > 0;

  -- Amarillo: le falta algo o algo está fuera de rango. (Los "impedimentos" TCE y derrame pleural
  -- ya no existen: eran ejemplos de motivo de gravedad; un paciente grave ya es rojo.)
  v := (labs #>> '{hb,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_hb', 'nivel', 'amarillo', 'texto', 'Falta hemoglobina');
  elsif v < (cfg ->> 'hb_baja')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'hb_baja', 'nivel', 'amarillo',
      'texto', format('Hb menor de %s g/dL', cfg ->> 'hb_baja'));
  end if;
  v := (labs #>> '{tp,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_tp', 'nivel', 'amarillo', 'texto', 'Falta tiempo de protrombina');
  elsif v > (cfg ->> 'tp_prolongado_seg')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tp_prolongado', 'nivel', 'amarillo',
      'texto', format('TP mayor de %s s', cfg ->> 'tp_prolongado_seg'));
  end if;
  v := (labs #>> '{plaquetas,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_plaquetas', 'nivel', 'amarillo', 'texto', 'Faltan plaquetas');
  elsif v < (cfg ->> 'plaquetas_bajas')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'plaquetas_bajas', 'nivel', 'amarillo',
      'texto', format('Plaquetas menores de %s', to_char((cfg ->> 'plaquetas_bajas')::numeric, 'FM999,999,999')));
  end if;
  if 'diabetes' = any (e.comorbilidades) and labs -> 'glucosa' = 'null'::jsonb then
    motivos := motivos || jsonb_build_object('clave', 'falta_glucosa', 'nivel', 'amarillo', 'texto', 'Falta glucosa (diabético)');
  end if;
  if tsh is null then
    if 'tiroides' = any (e.comorbilidades) then
      motivos := motivos || jsonb_build_object('clave', 'falta_tsh', 'nivel', 'amarillo', 'texto', 'Falta TSH');
    end if;
  elsif tsh <= (cfg ->> 'tsh_critica')::numeric and tsh > (cfg ->> 'tsh_alta')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_elevada', 'nivel', 'amarillo',
      'texto', format('TSH elevada (mayor de %s)', cfg ->> 'tsh_alta'));
  elsif tsh < (cfg ->> 'tsh_baja')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_baja', 'nivel', 'amarillo',
      'texto', format('TSH baja (menor de %s)', cfg ->> 'tsh_baja'));
  end if;
  abiertos := array(select distinct p.tipo::text from public.pendientes p
                     where p.estancia_id = e.id and p.estado = 'abierto'
                       and p.tipo in ('ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa'));
  if 'ecg' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_ecg', 'nivel', 'amarillo', 'texto', 'Falta electrocardiograma');
  end if;
  if 'rx_lesion' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_rx_lesion', 'nivel', 'amarillo',
      'texto', 'Falta radiografía de la lesión');
  end if;
  if 'rx_torax' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_rx_torax', 'nivel', 'amarillo', 'texto', 'Falta tele de tórax');
  end if;
  if 'vpo' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_vpo', 'nivel', 'amarillo',
      'texto', 'Falta valoración preoperatoria (VPO)');
  end if;
  if 'vpa' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_vpa', 'nivel', 'amarillo',
      'texto', 'Falta valoración preanestésica (VPA)');
  end if;

  return jsonb_build_object(
    'color', case when hay_rojo then 'rojo' when jsonb_array_length(motivos) > 0 then 'amarillo' else 'verde' end,
    'motivos', motivos);
end $$;


create or replace function app.grupo_pendiente(tipo public.tipo_pendiente) returns text
language sql immutable parallel safe as $$
  select case tipo::text
    when 'labs_prequirurgicos' then 'laboratorios' when 'labs_tomados' then 'laboratorios'
    when 'actualizar_labs' then 'laboratorios' when 'tomar_tsh' then 'laboratorios'
    when 'lab_especial' then 'laboratorios'
    when 'hb_posquirurgica' then 'hb_posquirurgica'
    when 'rx_torax' then 'rayos_x' when 'rx_control' then 'rayos_x' when 'rx_lesion' then 'rayos_x'
    when 'ecg' then 'ecg' when 'vpo' then 'vpo' when 'vpa' then 'vpa'
    when 'envio_tercer_nivel' then 'tercer_nivel' when 'curacion' then 'curaciones'
    when 'donadores' then 'sangre' when 'transfundir' then 'sangre'
    when 'preguntar_cronicas' then 'preguntas' when 'preguntar_alergias' then 'preguntas'
    when 'preguntar_anticoagulante' then 'preguntas'
    when 'codigo_cie10' then 'preguntas' when 'complemento_diagnostico' then 'preguntas'
    when 'solicitar_ambulancia' then 'ambulancia'
    when 'a_cargo_otro_servicio' then 'otro_servicio'
    else 'otros' end
$$;


create or replace function app.fn_requiere_protocolo(p_estancia uuid, p_requiere boolean)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
begin
  if p_requiere is null then
    raise exception 'Indica si requiere protocolo' using errcode = '22023';
  end if;
  if p_requiere and e.via_ingreso = 'posquirurgico' then
    raise exception 'El posquirúrgico no lleva protocolo prequirúrgico' using errcode = '22023';
  end if;
  if e.requiere_protocolo = p_requiere then
    return e;
  end if;
  if p_requiere then
    update public.estancias
       set requiere_protocolo = true,
           estado = case when estado = 'en_evolucion' then 'recien_ingresado' else estado end,
           estado_manual = case when estado = 'en_evolucion' then false else estado_manual end,
           estado_motivo = case when estado = 'en_evolucion' then null else estado_motivo end
     where id = e.id returning * into e;
    perform app.asegurar_pendientes_regla(e, true);
  else
    perform app.censo_cerrar_pendientes(e.id,
      array['labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh']::public.tipo_pendiente[],
      'cancelado', 'Sin protocolo prequirúrgico');
    update public.estancias
       set requiere_protocolo = false,
           estado = case when estado in ('recien_ingresado', 'listo_para_programar') then 'en_evolucion' else estado end,
           estado_manual = case when estado in ('recien_ingresado', 'listo_para_programar') then true else estado_manual end,
           estado_motivo = case when estado in ('recien_ingresado', 'listo_para_programar') then 'Manejo médico'
                                else estado_motivo end
     where id = e.id;
  end if;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return e;
end $$;


create or replace function app.fn_completar_ingreso(
  p_estancia uuid,
  p_hb numeric default null,
  p_tp_seg numeric default null,
  p_plaquetas integer default null,
  p_glucosa numeric default null,
  p_tsh numeric default null,
  p_labs_tomados_en timestamptz default null,
  p_protocolo text[] default '{}',
  p_impedimentos text[] default null,
  p_pedir_hb_posquirurgica boolean default false,
  p_labs_especiales text[] default '{}'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_tipos public.tipo_pendiente[];
begin
  if not coalesce(p_protocolo, '{}') <@ array['labs', 'ecg', 'rx_lesion', 'rx_torax'] then
    raise exception 'Protocolo desconocido (labs, ecg, rx_lesion, rx_torax)' using errcode = '22023';
  end if;
  if coalesce(p_hb, p_tp_seg, p_plaquetas, p_glucosa, p_tsh) is not null then
    perform app.fn_capturar_laboratorios(
      p_estancia => e.id, p_hb => p_hb, p_tp_seg => p_tp_seg, p_plaquetas => p_plaquetas,
      p_glucosa => p_glucosa, p_tsh => p_tsh, p_tomado_en => coalesce(p_labs_tomados_en, e.ingreso_en),
      p_contexto => case when e.via_ingreso = 'posquirurgico' then 'posquirurgico' else 'prequirurgico' end
                      ::public.contexto_laboratorio,
      p_clave_idempotencia => md5('censo:ingreso:labs:' || e.id::text)::uuid);
  end if;
  v_tipos := array(select case t when 'labs' then 'labs_prequirurgicos' else t end::public.tipo_pendiente
                     from unnest(coalesce(p_protocolo, '{}')) t);
  if cardinality(v_tipos) > 0 then
    perform app.censo_cerrar_pendientes(e.id, v_tipos, 'resuelto', 'Ya lo tenía al ingresar');
  end if;
  -- p_impedimentos ya no se usa (ronda 2): se acepta y se ignora para no romper llamadas viejas.
  if coalesce(p_pedir_hb_posquirurgica, false) then
    perform app.fn_crear_pendiente(e.id, 'hb_posquirurgica');
  end if;
  perform app.fn_crear_pendiente(e.id, 'lab_especial', l)
     from unnest(coalesce(p_labs_especiales, '{}')) l where length(trim(l)) > 0;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'estado', e.estado, 'version', e.version,
                            'semaforo', app.semaforo_prequirurgico(e));
end $$;


create or replace function app.pendientes_con_foto(t public.tipo_archivo) returns public.tipo_pendiente[]
language sql immutable parallel safe as $$
  select case t
    when 'documento' then array['vpo', 'vpa', 'ecg']::public.tipo_pendiente[]
    when 'estudio' then array['rx_lesion', 'rx_torax', 'rx_control']::public.tipo_pendiente[]
    else '{}'::public.tipo_pendiente[] end
$$;


create or replace function app.fotos_de_pendientes(p_estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'pendiente_id', p.id, 'tipo', p.tipo, 'estado', p.estado, 'creado_en', p.creado_en,
      'cerrado_en', p.cerrado_en,
      'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en desc), '[]'::jsonb)
                  from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                 where j.pendiente_id = p.id and a.subido_en is not null))
    order by p.creado_en, p.id), '[]'::jsonb)
    from public.pendientes p
   where p.estancia_id = p_estancia and p.estado <> 'cancelado'
     and p.tipo in ('vpo', 'vpa', 'ecg', 'rx_lesion', 'rx_torax', 'rx_control')
$$;


create or replace function app.historial_pendientes(p_estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with vivos as (
    select p.* from public.pendientes p
     where p.estancia_id = p_estancia
       and not exists (select from public.pendientes s
                        where s.anterior_id = p.id and s.tipo = p.tipo and s.estancia_id = p.estancia_id)
  ), protocolo as (
    select v.* from vivos v
     where v.tipo in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh')
       and not (v.estado = 'cancelado' and v.cierre_nota is not distinct from 'Sin protocolo prequirúrgico')
  )
  select jsonb_build_object(
    'protocolo', (select coalesce(jsonb_agg(app.pendiente_historial_json(x)
                    order by array_position(array['labs_prequirurgicos', 'labs_tomados', 'tomar_tsh', 'ecg',
                                                  'rx_lesion', 'rx_torax', 'vpo', 'vpa']::public.tipo_pendiente[], x.tipo),
                             x.creado_en, x.id), '[]'::jsonb)
                    from protocolo x),
    'otros', (select coalesce(jsonb_agg(app.pendiente_historial_json(x) order by x.cerrado_en desc, x.id), '[]'::jsonb)
                from vivos x
               where x.estado <> 'abierto'
                 and x.tipo not in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh')))
$$;


-- ── Estancias activas con protocolo abierto ────────────────────────────────────
do $$
declare e public.estancias;
begin
  for e in
    select x.* from public.estancias x
     where x.egreso_en is null and x.requiere_protocolo and x.estado = 'recien_ingresado'
       and x.invalidada_en is null
       and not exists (select from public.cirugias c where c.estancia_id = x.id and c.estado = 'realizada')
  loop
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave)
    values (e.unidad_id, e.servicio_id, e.id, 'rx_lesion', 'regla', 'rx_lesion')
    on conflict do nothing;
    if 'radiografia' = any (coalesce(e.estudios_imagen, '{}')) then
      perform app.censo_cerrar_pendientes(e.id, array['rx_lesion']::public.tipo_pendiente[], 'resuelto',
                                          'La trajo al ingresar');
    end if;
  end loop;
end $$;
