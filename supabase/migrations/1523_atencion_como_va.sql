-- 1523 · Lo que lee la familia de quien está internado (Ángel, 30-dic; docs/especificacion/atencion-a-pacientes.md §3.3).
-- «Mi paciente está en piso» y «Mi fecha de cirugía» dicen lo mismo.
--
--  · app.atencion_en_piso decide todo. `aviso`: lo que se dice de su estancia (grave, en evolución, su alta, que espera traslado,
--    que pasó a otro servicio o que ya egresó). `estado`: en qué va su cirugía. Nunca el motivo, que es de urgencia ni que se
--    programó sin protocolo.
--  · Primero quien falleció; luego, grave. Después: otro servicio, traslado, alta y su cirugía.
--  · Siempre lleva a su médico tratante o a su suplente, si hoy está ausente.
--  · Estado nuevo, `en_programacion`: ya se programó y su lugar no está confirmado. No trae el día.
--  · Donadores, y que algo que no se nombra detiene su cirugía (`incompleto`). `completo`, solo si lo está de verdad.
--  · Cama ajena, espera de cama y fuera por un estudio: ya no callan nada.
--  · El jefe sigue viendo todo.
--  · app.especialidad_de: lo que se cuenta como antecedente («cirugía cardiaca hace 2 años») no es a quién se le pide.

-- La misma función con unos cambios; cada texto debe estar una sola vez.
create function pg_temp.cambiar_1523(f regprocedure, variadic pares text[]) returns text language plpgsql as $$
declare v text := pg_get_functiondef(f);
begin
  for i in 1 .. array_length(pares, 1) by 2 loop
    if length(v) - length(replace(v, pares[i], '')) <> length(pares[i]) then
      raise exception '1523: % ya no es la que se esperaba: %', f, pares[i];
    end if;
    v := replace(v, pares[i], pares[i + 1]);
  end loop;
  return v;
end $$;

do $$
begin
  execute pg_temp.cambiar_1523('app.especialidades_conocidas()', E'    (\'Radioterapia\', \'{}\'),\n', '');
  execute pg_temp.cambiar_1523('app.especialidad_de(uuid, text)',
    $a$and not starts_with(t.x, f.forma || ' previ')$a$,
    $b$and t.x !~ ('^' || f.forma || ' (en )?(previ|hace |anterior|recient|antigu|curso|prolongad|deficient|[12][0-9]{3}( |$))')$b$);

  execute pg_temp.cambiar_1523('app.atencion_cirugia_de(public.atencion_personas, uuid)',
    $a$and x.origen <> 'urgencia' and$a$,
    $b$and (x.origen <> 'urgencia' or (x.estado in ('programada', 'suspendida') and x.estancia_id is not distinct from (select t.id from public.estancias t
             where t.paciente_id = x.paciente_id and t.servicio_id = x.servicio_id and t.egreso_en is null and t.invalidada_en is null order by t.id = x.estancia_id desc nulls last limit 1))) and$b$,
    -- La urgencia que nadie ha cerrado, desde las 7 del día siguiente, ya pasó; con o sin lugar.
    $a$    v_puesta := (g.inicio at time zone v_zona)::date >= v_hoy;
$a$, $b$    v_puesta := (g.inicio at time zone v_zona)::date >= v_hoy;
    -- Reprogramada y sin confirmar, todavía no pasa.
    if c.origen = 'urgencia' and (g.id is not null or c.programacion_actual_id is null) then
      v_puesta := (now() at time zone v_zona) < (coalesce(g.inicio, c.solicitada_en) at time zone v_zona)::date + 1 + time '07:00';
      if g.id is null and v_puesta then
        v_puesta := null;
      end if;
    end if;
$b$,
    -- Esa, sin lugar, no tapa a la que sí espera.
    $a$y.id is not null, array_position$a$,
    $b$y.id is not null or (x.origen = 'urgencia' and x.estado = 'programada' and x.programacion_actual_id is null
              and (now() at time zone v_zona) >= (x.solicitada_en at time zone v_zona)::date + 1 + time '07:00'), array_position$b$,
    $a$from jsonb_array_elements(app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) -> 'motivos') m loop$a$,
    $b$from jsonb_array_elements(app.atencion_motivos(e, app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) -> 'motivos', c.estado = 'programada')) m loop$b$,
    -- De consulta externa: lo que se venció se le dice aparte, con su nombre. `suyo`, lo demás que le falta.
    $a$  v_faltan text[] := '{}';
$a$, $b$  v_faltan text[] := '{}';
  v_vencidos text[] := '{}';
  v_vencido_solo text[] := '{}';
$b$,
    $a$select v_faltan || coalesce(array_agg(case when t.punto = 'laboratorios' then 'lab' else 'val' end), '{}') into v_faltan$a$,
    $b$select v_faltan || coalesce(array_agg(t.grupo), '{}'), coalesce(array_agg(t.punto) filter (where t.vence <= v_hoy), '{}'),
           array(select unnest(array_agg(t.grupo) filter (where t.vence <= v_hoy)) except select unnest(array_agg(t.grupo) filter (where t.vence > v_hoy)))
      into v_faltan, v_vencidos, v_vencido_solo$b$,
    $a$(values ('laboratorios', app.vence_protocolo(se.labs_fecha, f.laboratorios)), ('vpo', app.vence_protocolo(se.vpo_fecha, f.vpo)),$a$,
    $b$(values ('laboratorios', 'lab', app.vence_protocolo(se.labs_fecha, f.laboratorios)), ('vpo', 'val', app.vence_protocolo(se.vpo_fecha, f.vpo)),$b$,
    $a$('vpa', app.vence_protocolo(se.vpa_fecha, f.vpa))) t (punto, vence)$a$, $b$('vpa', 'val', app.vence_protocolo(se.vpa_fecha, f.vpa))) t (punto, grupo, vence)$b$,
    $a$    'llamar', se.telefono_contacto is not null,$a$,
    $b$    'suyo', to_jsonb(array(select x from unnest(array['lab', 'rx', 'val', 'int', 'mat']) x where x = any (v_faltan) and x <> all (v_vencido_solo))),
    'vencidos', to_jsonb(array(select x from unnest(array['laboratorios', 'vpo', 'vpa']) x where x = any (v_vencidos))),
    'llamar', se.telefono_contacto is not null,$b$,
    $a$when c.estado = 'suspendida' then 'suspendida' else 'espera' end$a$,
    $b$when c.estado = 'suspendida' then 'suspendida' when c.estado = 'programada' then 'en_programacion' else 'espera' end$b$,
    $a$'programacion_id', case when v_puesta then g.id end,$a$, $b$'programacion_id', case when v_puesta then g.id end, 'cirugia_id', c.id, 'urgencia', coalesce(c.origen = 'urgencia', false),$b$);

  execute pg_temp.cambiar_1523('app.atencion_quiere_fecha(bytea, uuid)', $a$not in ('espera', 'pasada') then$a$,
    $b$not in ('espera', 'en_programacion', 'pasada')
     or (app.atencion_cirugia_de(p) ->> 'urgencia')::boolean or not app.atencion_dice_su_cirugia(p, app.atencion_en_piso(p)) then$b$);

  execute pg_temp.cambiar_1523('app.atencion_inicio(bytea, uuid)',
    'where x is not null and p.telefono is not null)', 'where x is not null and p.telefono is not null and app.atencion_dice_su_cirugia(p, v_piso))',
    $a$when v_piso is null then x -> 'faltan'$a$, $b$when v_piso ->> 'estado' is null then x -> 'suyo'$b$,
    $a$'llamar', x -> 'llamar',$a$, $b$'llamar', x -> 'llamar', 'pide', not (x ->> 'urgencia')::boolean, 'vencidos', case when v_piso ->> 'estado' is null then x -> 'vencidos' else '[]' end,$b$);

  -- Se encontró, y no tiene nada pendiente. A quien solo conoce otro servicio, y de quien falleció, no se le dice.
  execute pg_temp.cambiar_1523('app.atencion_inicio(bytea, uuid)', $a$    'piso', v_piso,$a$, $b$    'piso', v_piso,
    -- Su turno de hoy ya terminó y sí entró con el jefe.
    'paso', exists (select from public.turnos t join public.turnos_jornadas j on j.id = t.jornada_id and j.servicio_id = t.servicio_id
                     where t.id = p.turno_id and t.servicio_id = p.servicio_id and j.fecha = (v ->> 'hoy')::date and t.entro_en is not null and t.cerrado_en is not null),
    'conocido', p.telefono is not null and not app.atencion_fallecio(p) and exists (select from app.atencion_pacientes_de(p) x
       where exists (select from public.cirugias y where y.paciente_id = x and y.servicio_id = p.servicio_id)
          or exists (select from public.estancias y where y.paciente_id = x and y.servicio_id = p.servicio_id)),$b$);

  -- Solo cuenta como vista la fecha que sí se enseña.
  execute pg_temp.cambiar_1523('app.atencion_vio_fecha(bytea, uuid)', 'case when p.telefono is not null then', 'case when p.telefono is not null and app.atencion_dice_su_cirugia(p, app.atencion_en_piso(p)) then');

  -- El aviso, el médico y que algo lo detiene no llevan hora: no se dice desde cuándo.
  -- El turno para preguntar por su paciente en piso: solo mientras lo lleva este servicio.
  execute pg_temp.cambiar_1523('app.atencion_turno_piso(bytea, uuid)', 'app.atencion_en_piso(p) is null then',
    $b$app.atencion_en_piso(p) is null or coalesce(app.atencion_en_piso(p) ->> 'aviso' in ('egreso', 'otro_servicio'), false) then$b$);
  execute pg_temp.cambiar_1523('app.atencion_decir_piso(public.atencion_personas)',
    $a$  if v is not null and v ->> 'estado' is null then
$a$, $b$  if v is not null and v ->> 'estado' is null then
    -- Ya no está con este servicio: no se conserva lo que se le decía.
    if not v ? 'medico' then
      begin
        delete from privado.atencion_piso_dicho x where x.persona_id = p.id and x.servicio_id = p.servicio_id;
      exception when others then
        raise log 'atencion_decir_piso no se guardó: %', sqlstate;
      end;
    end if;
$b$,
    $a$array['movido', 'estancia', 'callado']$a$, $b$array['movido', 'estancia', 'callado', 'aviso', 'medico', 'completo', 'incompleto']$b$,
    'case when v_igual then a.actualizado else',
    -- Confirmar el lugar, o quitarle lo firme, no deja su hora en la programación: cuenta desde que se nota.
    $b$case when v_igual then a.actualizado
                   when a.dicho ->> 'estado' <> v ->> 'estado' and a.dicho ->> 'estado' in ('con_fecha', 'en_programacion')
                        and v ->> 'estado' in ('con_fecha', 'en_programacion') then now() else$b$,
    'return v_dicho || jsonb_build_object(', $b$return v_dicho || jsonb_build_object('aviso', v -> 'aviso', 'medico', v -> 'medico', 'completo', v -> 'completo', 'incompleto', v -> 'incompleto', $b$);
end $$;

-- Piso deja de contar la valoración de otra especialidad al programar, porque ya no estorba. A la familia se le sigue diciendo.
create function app.atencion_motivos(e public.estancias, p_motivos jsonb, p_programada boolean) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case when p_programada then (select coalesce(jsonb_agg(m order by o), '[]') from jsonb_array_elements(p_motivos) with ordinality x (m, o)
                                       where m ->> 'clave' <> 'falta_valoracion') || app.valoraciones_que_faltan(e)
              else p_motivos end
$$;
comment on function app.atencion_motivos(public.estancias, jsonb, boolean) is
  'Lo que falta según Piso y, ya programada la cirugía, también las valoraciones de otra especialidad que sigan abiertas (1523).';
revoke all on function app.atencion_motivos(public.estancias, jsonb, boolean) from public, anon, authenticated, service_role;

create or replace function app.atencion_grupo_de(p_clave text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_clave in ('falta_hb', 'falta_tp', 'falta_plaquetas', 'falta_glucosa', 'falta_tsh', 'labs_vencidos',
                               'labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'tomar_tsh') then 'lab'
              when p_clave in ('falta_rx_lesion', 'falta_rx_torax', 'rx_lesion', 'rx_torax') then 'rx'
              when p_clave in ('falta_vpo', 'falta_vpa', 'falta_ecg', 'vpo', 'vpa', 'ecg') then 'val'
              -- La clave del motivo y el tipo del pendiente.
              when p_clave in ('falta_valoracion', 'interconsulta') then 'int'
              when p_clave = 'donadores' then 'don' end
$$;

-- A quién se acude hoy: su médico tratante o, si está ausente, quien lo suple. El que ya no está en el servicio no sale.
create function app.atencion_tratante(e public.estancias) returns text
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(s.nombre_completo, m.nombre_completo)
    from public.personal m
    left join lateral (select z.nombre_completo from public.ausentismos a join public.personal z on z.id = a.suplente_id and z.servicio_id = a.servicio_id and z.activo
                        where a.servicio_id = e.servicio_id and a.personal_id = m.id and a.anulado_en is null
                          and app.hoy_del_servicio(e.servicio_id) between a.desde and a.hasta and not app.personal_ausente(z.id, app.hoy_del_servicio(e.servicio_id))
                        order by a.desde, a.id limit 1) s on true
   where m.id = e.medico_tratante_id and m.servicio_id = e.servicio_id and m.activo
$$;
comment on function app.atencion_tratante(public.estancias) is 'El médico tratante de un internado, o su suplente si hoy está ausente (1523).';

-- El mismo expediente volvió a ingresar después y sigue internado: esa defunción se registró por error y no cuenta.
create or replace function app.atencion_defuncion(p_unidad uuid, p_pacientes uuid[]) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from (select x.paciente_id, x.egreso_en as en from public.estancias x
                               where x.unidad_id = p_unidad and x.paciente_id = any (p_pacientes) and x.invalidada_en is null and x.egreso_tipo = 'defuncion'
                              union all
                              select x.paciente_id, x.defuncion_en from public.cirugias x
                               where x.unidad_id = p_unidad and x.paciente_id = any (p_pacientes) and x.defuncion_en is not null) d
                  where not exists (select from public.estancias y where y.unidad_id = p_unidad and y.paciente_id = d.paciente_id
                                       and y.egreso_en is null and y.invalidada_en is null and y.ingreso_en > d.en))
$$;

-- Su última estancia terminó en traslado o en otro servicio, o se fue estando grave. La cirugía que le pidieron o le programaron después sí se dice.
create function app.atencion_calla_su_cirugia(p public.atencion_personas) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select t.egreso_en is not null and (t.grave or t.egreso_tipo in ('traslado', 'cambio_servicio'))
                          and not exists (select from public.cirugias y where y.id = (app.atencion_cirugia_de(p) ->> 'cirugia_id')::uuid
                                             and y.servicio_id = p.servicio_id
                                             and (y.solicitada_en > t.egreso_en or exists (select from public.programaciones_quirofano g
                                                    where g.id = y.programacion_actual_id and g.servicio_id = y.servicio_id and g.liberada_en is null and g.programada_en > t.egreso_en)))
                     from (select y.* from public.estancias y
                            where y.servicio_id = p.servicio_id and y.paciente_id in (select app.atencion_pacientes_de(p)) and y.invalidada_en is null
                            order by y.egreso_en is null desc, coalesce(y.egreso_en, y.ingreso_en) desc limit 1) t), false)
$$;
comment on function app.atencion_calla_su_cirugia(public.atencion_personas) is 'Se fue trasladado, a otro servicio o estando grave: la cirugía que tenía ya no se dice (1523).';
revoke all on function app.atencion_calla_su_cirugia(public.atencion_personas) from public, anon, authenticated, service_role;

-- Con eso de su estancia, ¿se dice también su cirugía? De quien ya no está internado, la de consulta externa.
-- La que tenía quien se fue trasladado, a otro servicio o estando grave no se dice nunca, aunque ya no se diga que egresó.
create function app.atencion_dice_su_cirugia(p public.atencion_personas, p_piso jsonb) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(case when p_piso is null then not app.atencion_calla_su_cirugia(p) else p_piso ->> 'estado' is not null or p_piso -> 'solo' = 'false' end, false)
$$;
comment on function app.atencion_dice_su_cirugia(public.atencion_personas, jsonb) is 'Con lo que se dice de su estancia, ¿se dice también su cirugía? (1523).';
revoke all on function app.atencion_dice_su_cirugia(public.atencion_personas, jsonb) from public, anon, authenticated, service_role;

create or replace function app.atencion_en_piso(p public.atencion_personas) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  -- Cuántos días después de egresar se dice que ya no está.
  c_dias constant int := 30;
  v_zona text := app.zona_horaria_servicio(p.servicio_id);
  e public.estancias;
  c public.cirugias;
  d record;
  x jsonb;
  v_aviso text;
  v_estado text;
  v_base jsonb;
  v_semaforo jsonb;
  v_juicio jsonb;
  v_motivos jsonb;
  v_listo boolean;
  v_completo boolean;
  v_detenido boolean;
  v_material text;
  v_faltan text[];
  v_ya text[];
  v_grupos text[];
  v_antes jsonb;
  v_callado text[] := '{}';
  v_cirugia uuid;
begin
  if app.atencion_fallecio(p) then
    return null;
  end if;
  -- La abierta; si no hay, la última.
  select y.* into e from public.estancias y
   where y.servicio_id = p.servicio_id and y.paciente_id in (select app.atencion_pacientes_de(p)) and y.invalidada_en is null
   order by y.egreso_en is null desc, coalesce(y.egreso_en, y.ingreso_en) desc limit 1;
  if e.id is null then
    return null;
  end if;
  if e.egreso_en is not null then
    if (e.egreso_en at time zone v_zona)::date < app.hoy_del_servicio(p.servicio_id) - c_dias then
      return null;
    end if;
    -- `solo`: trasladado, o se fue estando grave. Ni a dónde ni por qué, y ninguna cirugía, salvo la que le pidieron después.
    return case when e.egreso_tipo = 'cambio_servicio' then jsonb_build_object('estado', null, 'aviso', 'otro_servicio', 'solo', app.atencion_calla_su_cirugia(p))
                when e.egreso_tipo in ('alta', 'alta_voluntaria', 'traslado')
                  then jsonb_build_object('estado', null, 'aviso', 'egreso', 'egreso', (e.egreso_en at time zone v_zona)::date,
                                          'solo', app.atencion_calla_su_cirugia(p)) end;
  end if;

  v_base := jsonb_build_object('estado', null, 'medico', app.atencion_tratante(e));
  if e.grave then
    return v_base || '{"aviso": "delicado"}';
  end if;
  if exists (select from public.manejos_conjuntos m join public.cambios_de_servicio s on s.manejo_id = m.id and s.servicio_id = m.servicio_id
              where m.estancia_id = e.id and m.servicio_id = e.servicio_id and m.concluido_en is null and s.sentido = 'pasa' and s.deshecho_en is null) then
    -- Ya no lo lleva este servicio: tampoco su médico.
    return '{"estado": null, "aviso": "otro_servicio"}';
  end if;
  -- También el que solo lo dice en la razón de su estado.
  if e.envio_tercer_nivel or (e.estado = 'en_evolucion' and lower(btrim(coalesce(e.estado_motivo, '')))
      in ('espera de traslado a otra unidad', 'traslado a otra unidad', 'espera de envío a tercer nivel')) then
    return v_base || '{"aviso": "traslado"}';
  end if;
  v_aviso := case when e.estado = 'prealta' and e.prealta_hasta > now() then 'prealta'
                  when e.estado = 'alta_demorada' and app.es_sin_ambulancia(e.estado_motivo) then 'ambulancia'
                  -- Falta algo del hospital para que se vaya; si lo que falta es el familiar, ya se puede ir.
                  when e.estado = 'alta_demorada' and lower(btrim(coalesce(e.estado_motivo, ''))) <> 'familiar no llega' then 'tramite'
                  when e.estado in ('prealta', 'listo_para_alta', 'alta_demorada') then 'alta'
                  when e.estado = 'en_evolucion' then 'evolucion' end;

  x := app.atencion_cirugia_de(p);
  v_cirugia := (x ->> 'cirugia_id')::uuid;
  v_estado := x ->> 'estado';
  select y.* into c from public.cirugias y where y.id = v_cirugia and y.servicio_id = e.servicio_id;
  -- Ya se decidió que no se opera: la que tenía no se dice.
  -- No llevar protocolo no basta: hay a quien se programa sin él.
  if e.requiere_protocolo is false and c.estancia_id = e.id and c.origen <> 'urgencia'
     and exists (select from public.pendientes q where q.estancia_id = e.id and q.servicio_id = e.servicio_id and q.estado = 'cancelado' and q.datos ? 'sin_cirugia'
                    -- La que se pidió después de decidirlo sí se dice.
                    and q.cerrado_en >= c.creado_en
                    -- Al deshacerlo, el pendiente se abre de nuevo en otro.
                    and not exists (select from public.pendientes y where y.anterior_id = q.id and y.servicio_id = q.servicio_id)) then
    v_estado := null;
  end if;
  -- De alta solo se dice la que ya tiene día; en evolución, no que espera.
  if v_aviso in ('prealta', 'alta', 'tramite', 'ambulancia') and v_estado <> 'con_fecha' or v_aviso = 'evolucion' and v_estado = 'espera' then
    v_estado := null;
  end if;
  -- En manejo conjunto siguen sus pendientes de aquí.
  if v_aviso = 'evolucion' and v_estado is null and e.requiere_protocolo
     and exists (select from public.manejos_conjuntos m where m.estancia_id = e.id and m.servicio_id = e.servicio_id and m.concluido_en is null
                    and e.estado_motivo = app.texto_manejo_conjunto(m.servicio_conjunto, m.motivo))
     and not exists (select from public.cirugias y where y.estancia_id = e.id and y.servicio_id = e.servicio_id and y.estado = 'realizada') then
    v_estado := 'espera';
  end if;
  if v_estado = 'suspendida' or v_estado = 'espera' then
    v_aviso := null;
  end if;

  -- Lo que falta y lo que ya está los dice Piso, y siempre de esta estancia, aunque la cirugía venga de consulta externa.
  v_semaforo := app.semaforo_prequirurgico(e);
  v_juicio := app.protocolo_juicio(e, v_semaforo);
  v_motivos := app.atencion_motivos(e, v_juicio -> 'motivos', v_estado is distinct from 'espera' or e.estado = 'en_evolucion');
  select coalesce(array_agg(distinct g.grupo), '{}') into v_faltan
    from jsonb_array_elements(v_motivos) m, app.atencion_grupo_de(m ->> 'clave') g(grupo)
   where g.grupo is not null;
  if exists (select from public.pendientes q where q.estancia_id = e.id and q.servicio_id = e.servicio_id and q.estado = 'abierto' and q.tipo = 'donadores') then
    v_faltan := v_faltan || 'don'::text;
  end if;
  -- Algo que no se nombra: un resultado que detiene, una valoración «no apto», la piel, la transfusión o un estudio aparte.
  v_detenido := exists (select from public.pendientes q where q.estancia_id = e.id and q.servicio_id = e.servicio_id and q.estado = 'abierto'
                           and q.tipo in ('transfundir', 'estudio_gabinete', 'rx_control'))
             or (v_estado is not null and exists (select from jsonb_array_elements(v_motivos) m
                   where app.atencion_grupo_de(m ->> 'clave') is null and m ->> 'clave' not in ('estado', 'sin_protocolo')));
  -- «Ya está» pide un resultado o una valoración de verdad en todo lo del grupo. Lo que no aplica o el jefe dejó pasar no sale en ninguna lista.
  select coalesce(array_agg(t.grupo), '{}') into v_ya
    from (select g.grupo from jsonb_array_elements(app.protocolo_propuesto_de(e) -> 'renglones') r, app.atencion_grupo_de(r ->> 'tipo') g(grupo)
           where g.grupo is not null and r ->> 'estado' <> 'no_la_pide'
           group by g.grupo having bool_and(r ->> 'estado' = 'ya_tiene')) t;
  -- Un resultado que detiene la cirugía lo dice el médico: el laboratorio no sale en ninguna lista, y una valoración «no apto» no es «ya está».
  if app.labs_graves(app.config_censo(e.servicio_id), app.censo_labs_vigentes(e.id)) <> '[]' then
    v_faltan := array_remove(v_faltan, 'lab');
    v_ya := array_remove(v_ya, 'lab');
    v_callado := v_callado || 'lab'::text;
  end if;
  if 'no_apto' in (app.censo_valoracion_vigente(e.id, 'vpo') ->> 'resultado', app.censo_valoracion_vigente(e.id, 'vpa') ->> 'resultado') then
    v_ya := array_remove(v_ya, 'val');
    v_callado := v_callado || 'val'::text;
  end if;
  select * into d from app.material_destino(e.servicio_id, e.unidad_id, null, e.id);
  -- El de la cirugía que ya se hizo no cuenta.
  if (d.c).estado is distinct from 'realizada' then
    v_material := app.material_estado_de(d.c, d.e, d.m);
    if v_material = 'confirmado' then
      v_ya := v_ya || 'mat'::text;
    elsif v_material in ('falta_pedir', 'solicitado', 'sin_existencia') then
      v_faltan := v_faltan || 'mat'::text;
    end if;
  end if;

  -- Completo de verdad: no que el jefe lo haya dejado pasar, ni con algo que no se le dice.
  v_completo := v_estado in ('espera', 'en_programacion') and e.requiere_protocolo and v_faltan = '{}' and not v_detenido and v_callado = '{}'
                and v_ya && array['lab', 'rx', 'val'] and not v_juicio ? 'sin_protocolo_completo'
                and not exists (select from jsonb_array_elements(v_motivos) m where m ->> 'clave' <> 'estado');
  -- De alta, lo de su protocolo ya no va. Sin cirugía que decir, solo la valoración y los donadores.
  if v_aviso in ('prealta', 'alta', 'tramite', 'ambulancia') or v_estado = 'pasada' then
    v_faltan := '{}';
    v_ya := '{}';
    v_detenido := false;
  elsif v_estado is null then
    v_faltan := array(select k from unnest(v_faltan) k where k in ('int', 'don'));
    v_ya := '{}';
    v_detenido := false;
  elsif v_estado = 'con_fecha' then
    -- Con fecha no se dice que se programó sin su protocolo: «Ya está» solo si no le falta nada de él.
    if v_faltan && array['lab', 'rx', 'val'] or v_detenido or v_callado <> '{}' or v_juicio ? 'sin_protocolo_completo' then
      v_ya := '{}';
    end if;
    v_faltan := array(select k from unnest(v_faltan) k where k in ('int', 'don', 'mat'));
    v_detenido := false;
  elsif v_estado = 'suspendida' then
    v_ya := '{}';
    v_detenido := false;
  end if;
  -- En evolución no va lo que ya está.
  if v_aviso = 'evolucion' then
    v_ya := '{}';
    v_completo := false;
  end if;
  v_base := v_base || jsonb_build_object('aviso', v_aviso, 'completo', coalesce(v_completo, false), 'incompleto', v_detenido or coalesce(v_estado in ('espera', 'en_programacion'), false) and v_faltan <> '{}',
    'faltan', to_jsonb(array(select k from unnest(array['lab', 'rx', 'val', 'int', 'don', 'mat']) k where k = any (v_faltan))),
    'valoraciones', case when 'int' = any (v_faltan) then app.atencion_valoraciones(e, v_motivos) else '[]' end);
  if v_estado is null then
    return v_base;
  end if;

  -- También cuenta lo que se le decía y ya no.
  select a.dicho into v_antes from privado.atencion_piso_dicho a where a.persona_id = p.id and a.servicio_id = p.servicio_id and a.estancia_id = e.id;
  v_listo := v_estado = 'espera' and v_faltan = '{}' and not v_detenido
             and (e.estado = 'listo_para_programar' and (v_juicio ->> 'listo')::boolean or v_completo and c.estado = 'en_cola');
  v_grupos := array(select k from unnest(array['lab', 'rx', 'val', 'int', 'don', 'mat']) k
                     where (k = any (v_faltan || v_ya) or v_antes -> 'faltan' ? k or v_antes -> 'ya' ? k) and k <> all (v_callado));
  return v_base || jsonb_build_object(
    -- Lo que se calla no la mueve, ni que ese resultado termine la excepción del jefe.
    'estancia', e.id, 'callado', to_jsonb(v_callado),
    'movido', greatest(e.ingreso_en,
      (select max(greatest(l.creado_en, l.anulado_en)) from public.laboratorios l
        where l.estancia_id = e.id and l.servicio_id = e.servicio_id and 'lab' = any (v_grupos)),
      (select max(greatest(v.creado_en, v.anulado_en)) from public.valoraciones v
        where v.estancia_id = e.id and v.servicio_id = e.servicio_id and 'val' = any (v_grupos)),
      (select max(greatest(q.creado_en, q.cerrado_en)) from public.pendientes q
        where q.estancia_id = e.id and q.servicio_id = e.servicio_id and app.atencion_grupo_de(q.tipo::text) = any (v_grupos)
          and not (q.tipo = 'interconsulta' and q.datos ? 'serie')),
      -- Vuelve a estar listo al terminar lo que lo detenía.
      case when v_listo then (select max(w.terminada_en) from public.programar_detenciones w where w.estancia_id = e.id and w.servicio_id = e.servicio_id) end,
      (select max(greatest(z.puesta_en, z.deshecha_en, case when v_callado = '{}' then z.terminada_en end)) from public.protocolo_excepciones z
        where z.estancia_id = e.id and z.servicio_id = e.servicio_id),
      case when 'mat' = any (v_grupos) then greatest(e.requiere_material_en, case when (d.c).estado <> 'realizada' then (d.c).solicitada_en end,
        (select max(m.actualizado_en) from public.solicitudes_material m
          where m.servicio_id = e.servicio_id and (m.id = (d.m).id or m.cirugia_id = (d.c).id or (m.estancia_id = e.id and m.cirugia_id is null)))) end,
      (select max(case when g.liberada_en is null then greatest(g.programada_en, g.colocada_en) else g.liberada_en end)
         from public.programaciones_quirofano g where g.cirugia_id = v_cirugia and g.servicio_id = e.servicio_id),
      -- Todavía sin lugar: desde cuándo se programó.
      case when v_estado = 'en_programacion' then greatest(
        (select z.creado_en from public.cirugia_preparacion z where z.cirugia_id = v_cirugia and z.servicio_id = e.servicio_id),
        (select z.solicitada_en from public.cirugia_urgencias z where z.cirugia_id = v_cirugia and z.servicio_id = e.servicio_id)) end,
      (select max(greatest(u.registrada_en, u.resuelta_en, u.anulada_en)) from public.cirugia_suspensiones u
        where u.cirugia_id = v_cirugia and u.servicio_id = e.servicio_id)),
    'estado', v_estado, 'listo', v_listo,
    'ya', to_jsonb(array(select k from unnest(array['lab', 'rx', 'val', 'mat']) k where k = any (v_ya) and k <> all (v_faltan))),
    'fecha', case when v_estado = 'con_fecha' then x -> 'fecha' end,
    'hora', case when v_estado = 'con_fecha' then to_char((x ->> 'inicio')::timestamptz at time zone v_zona, 'HH24:MI') end);
end $$;

revoke all on function app.atencion_tratante(public.estancias), app.atencion_dice_su_cirugia(public.atencion_personas, jsonb) from public, anon, authenticated, service_role;

drop function pg_temp.cambiar_1523(regprocedure, text[]);
