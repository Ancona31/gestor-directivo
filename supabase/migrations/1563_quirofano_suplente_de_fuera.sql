-- El suplente de fuera (1562) solo opera los días que suple (pedido 117, lo de Quirófano). Número provisional.
--   1. Las tres listas de cirujanos (Mi servicio, urgencia y cierre) traen sus fechas; la pantalla lo ofrece según el día.
--   2. Al programar a su paciente en un día que no suple, la cirugía queda sin cirujano y se avisa.
--   3. Ponerlo a mano en otro día no se guarda. Lo ya programado con él no cambia.
-- El día es el del calendario de la unidad, el mismo con el que se cierra su acceso.

create function app.opera_ese_dia(p_servicio uuid, p_persona uuid, p_dia date) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select not app.es_de_fuera(p_persona)
      or exists (select from public.ausentismos a
                  where a.servicio_id = p_servicio and a.suplente_id = p_persona and a.anulado_en is null and p_dia between a.desde and a.hasta)
$$;

-- Un renglón de esas listas. `suple`: solo del de fuera, las fechas en que se ofrece.
create function app.cirujano_para_elegir(x public.personal) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', x.id, 'nombre', x.nombre_completo)
      || case when app.es_de_fuera(x.id) then jsonb_build_object('suple', (
           select coalesce(jsonb_agg(jsonb_build_object('desde', a.desde, 'hasta', a.hasta) order by a.desde, a.hasta), '[]')
             from public.ausentismos a
            where a.suplente_id = x.id and a.servicio_id = x.servicio_id and a.anulado_en is null)) else '{}' end
$$;
revoke all on function app.opera_ese_dia(uuid, uuid, date), app.cirujano_para_elegir(public.personal)
  from public, anon, authenticated, service_role;

-- Como en 0902, más el de fuera.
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
     limit 1), (
    select jsonb_build_array(jsonb_build_object('clave', 'cirujano_ausente', 'texto',
             p.nombre_completo || ' no suple ese día: elige a otro cirujano.'))
      from public.personal p
     where p.id = p_cirujano and p.servicio_id = p_servicio and not app.opera_ese_dia(p_servicio, p.id, p_fecha)), '[]'::jsonb)
$$;

-- Lo demás cambia un solo lugar de cada función, desde su versión vigente.
do $$
declare
  f record;
  v text;
begin
  for f in select * from (values
    -- 1. Las listas.
    ('app.tablero_servicio(date, date)'::regprocedure,
     $a$jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre_completo)$a$,
     $a$jsonb_agg(app.cirujano_para_elegir(x)$a$),
    ('app.cierre_de_cirugia(uuid)',
     $a$jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre_completo)$a$,
     $a$jsonb_agg(app.cirujano_para_elegir(x)$a$),
    ('app.urgencia_formulario()',
     $a$jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'tipo', p.tipo)$a$,
     $a$jsonb_agg(app.cirujano_para_elegir(p) || jsonb_build_object('tipo', p.tipo)$a$),
    -- 2. Al programar. El que la cirugía ya traía no se quita.
    ('app.programar_efectos(public.programaciones_quirofano, jsonb, text, uuid, uuid)',
     $a$cirujano_id = (p_d ->> 'cirujano')::uuid,$a$,
     $a$cirujano_id = case when cirujano_id is distinct from (p_d ->> 'cirujano')::uuid
                                                   and not app.opera_ese_dia(p.servicio_id, (p_d ->> 'cirujano')::uuid, p.fecha)
                                                 then cirujano_id else (p_d ->> 'cirujano')::uuid end,$a$),
    ('app.mesa_crear_programacion(uuid, text, uuid, uuid, uuid, date, public.turno_quirurgico, integer, boolean, timestamptz, timestamptz, public.estado_programacion, text, text, text, boolean, uuid, uuid, uuid)',
     $a$y.servicio_id = c.servicio_id and y.activo))$a$,
     $a$y.servicio_id = c.servicio_id and y.activo
                                                     and app.opera_ese_dia(c.servicio_id, y.id, p.fecha)))$a$),
    -- Si quedó sin cirujano por eso, se dice de quién se trata.
    ('app.fn_ms_programar(text, uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, uuid, jsonb, text, boolean, boolean, jsonb, uuid)',
     $a$(select x.cirujano_id from public.cirugias x where x.id = p.cirugia_id)$a$,
     $a$(select coalesce(x.cirujano_id, (select e.medico_tratante_id from public.estancias e where e.id = x.estancia_id and e.servicio_id = v_servicio)) from public.cirugias x where x.id = p.cirugia_id)$a$),
    -- 3. A mano.
    ('app.fn_ms_datos(uuid, integer, uuid, jsonb, text, jsonb, uuid)',
     $a$  if 'sangre' = any (v_toca) and p_sangre is not null$a$,
     $a$  if 'cirujano' = any (v_toca) and v_repetido is null and p_cirujano is distinct from x.cirujano_id
     and not app.opera_ese_dia(p.servicio_id, p_cirujano, p.fecha) then
    raise exception 'Ese médico no suple ese día: elige a otro' using errcode = '22023', hint = 'cirujano';
  end if;
  if 'sangre' = any (v_toca) and p_sangre is not null$a$),
    ('app.fn_solicitar_urgencia(jsonb, jsonb, uuid)',
     $a$  -- Sangre: 0 a 10 paquetes;$a$,
     $a$  if not app.opera_ese_dia(v_servicio, v_cirujano, (v_entrada at time zone app.zona_horaria_unidad(v_unidad))::date) then
    raise exception 'Ese médico no suple ese día: elige a otro' using errcode = '22023', hint = 'cirujano';
  end if;

  -- Sangre: 0 a 10 paquetes;$a$),
    ('app.fn_cerrar_cirugia(uuid, jsonb, text, uuid)',
     $a$  -- Cirugía mayor.
$a$,
     $a$  if v_cirujano is distinct from c.cirujano_id
     and not app.opera_ese_dia(v_servicio, v_cirujano, (v_entrada at time zone app.zona_horaria_unidad(v_unidad))::date) then
    raise exception 'Ese médico no suplía ese día: elige a otro' using errcode = '22023', hint = 'cirujano';
  end if;
  -- Cirugía mayor.
$a$)) z (fn, antes, ahora) loop
    v := pg_get_functiondef(f.fn);
    if (length(v) - length(replace(v, f.antes, ''))) <> length(f.antes) then
      raise exception 'La función % ya no es la que se esperaba', f.fn;
    end if;
    execute replace(v, f.antes, f.ahora);
  end loop;
end $$;
