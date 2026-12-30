-- Pedido 141 (Ángel): una valoración o interconsulta de otra especialidad, abierta, detiene el protocolo. El paciente
-- no está «Listo para programar» hasta que se contesta, se cancela o se anula; con «Deshacer» regresa solo.
-- Cuenta toda interconsulta abierta, también la que pidió una VPO o una VPA y la que no es para la cirugía. No cuentan
-- las de seguimiento que se repiten (`datos ? 'serie'`) ni el pendiente escrito a mano (tipo «otro»).
-- Solo antes de programar: un programado, un operado y el que está en manejo conservador no cambian. «Se opera
-- aceptando el riesgo» (0467) y «Sin protocolo completo» (0641) siguen dejando pasar.
-- Un solo juez: `app.protocolo_detalle`; de ahí lo leen el estado, «Programar», la ficha, Mi servicio y Quirófano.

do $$
begin
  assert (select md5(prosrc) from pg_proc where oid = 'app.protocolo_detalle(public.estancias, jsonb, text[])'::regprocedure)
         = '0affe67cdccae83a51a4650f152280b9', 'app.protocolo_detalle cambió: 1507 parte de la 0960';
end $$;

create function app.valoraciones_que_faltan(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  -- Una por servicio (la más antigua): dos a Cardiología son un solo dato.
  select coalesce(jsonb_agg(jsonb_build_object('clave', 'falta_valoracion', 'nivel', 'amarillo', 'texto', u.texto,
                                               'pendiente_id', u.id) order by u.nacio_en, u.id), '[]'::jsonb)
    from (select distinct on (lower(t.texto)) t.texto, t.id, t.nacio_en
            from (select p.id, p.nacio_en,
                         coalesce('Falta valoración de ' || nullif(trim(regexp_replace(
                                    coalesce(nullif(trim(p.datos ->> 'servicio'), ''), p.descripcion),
                                    '^\s*(solicitar\s+)?(interconsulta|valoraci[oó]n)\s+(a|de|por|con)\s+', '', 'i')), ''),
                                  'Falta la valoración de otro servicio') as texto
                    from public.pendientes p
                   where p.estancia_id = e.id and p.servicio_id = e.servicio_id
                     and p.tipo = 'interconsulta' and p.estado = 'abierto' and not p.datos ? 'serie') t
           order by lower(t.texto), t.nacio_en, t.id) u
$$;
comment on function app.valoraciones_que_faltan(public.estancias) is
  'Las interconsultas abiertas que detienen el protocolo, una por servicio: «Falta valoración de Cardiología»';
revoke all on function app.valoraciones_que_faltan(public.estancias) from public, anon;
grant execute on function app.valoraciones_que_faltan(public.estancias) to authenticated, service_role;

create or replace function app.protocolo_detalle(e public.estancias, p_semaforo jsonb, p_labs_abiertos text[]) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  d jsonb := '[]'::jsonb;
  m jsonb;
  t text;
  vencidos boolean := false;
begin
  if not e.requiere_protocolo then
    return jsonb_build_array(jsonb_build_object('clave', 'sin_protocolo', 'nivel', 'rojo',
                                                'texto', 'No requiere protocolo prequirúrgico'));
  end if;
  if e.estado not in ('recien_ingresado', 'listo_para_programar') then
    d := d || jsonb_build_object('clave', 'estado', 'nivel', 'rojo', 'texto', case e.estado
      when 'en_evolucion' then 'En evolución' || coalesce(': ' || nullif(trim(e.estado_motivo), ''), '')
      when 'programado' then 'Ya está programado'
      else 'Ya no está en protocolo (' || replace(e.estado::text, '_', ' ') || ')' end);
  end if;
  for m in select * from jsonb_array_elements(p_semaforo -> 'motivos') loop
    -- Una analítica presente pero fuera de rango avisa, no falta (Ángel, 6 dic).
    continue when app.protocolo_es_aviso(m ->> 'clave');
    -- 0960: los graves (Hb para transfundir, glucosa no operable) van aparte en el juicio.
    continue when app.protocolo_es_grave(m ->> 'clave');
    d := d || jsonb_build_object('clave', m ->> 'clave', 'nivel', m ->> 'nivel', 'texto', m ->> 'texto');
    vencidos := vencidos or m ->> 'clave' = 'labs_vencidos';
  end loop;
  -- «Se opera aceptando el riesgo» (0467): sin valoración ni laboratorios. Antes el semáforo quedaba
  -- verde (estado listo) y «Programar» decía «le falta» por los laboratorios por recabar.
  if p_semaforo ? 'urgencia' then
    return d;
  end if;
  foreach t in array coalesce(p_labs_abiertos, '{}') loop
    -- El "Pedir laboratorios" que renació por vencimiento ya está dicho ("Laboratorios vencidos").
    continue when t = 'labs_prequirurgicos' and vencidos;
    d := d || jsonb_build_object('clave', t, 'nivel', 'amarillo', 'texto', case t
      when 'labs_prequirurgicos' then 'Faltan laboratorios prequirúrgicos'
      when 'labs_tomados' then 'Falta el resultado de laboratorios'
      when 'actualizar_labs' then 'Faltan laboratorios actualizados'
      else 'Falta TSH' end);
  end loop;
  -- 1507: la valoración de otra especialidad que sigue abierta. Ya programado no estorba.
  if e.estado in ('recien_ingresado', 'listo_para_programar') then
    d := d || app.valoraciones_que_faltan(e);
  end if;
  return d;
end $$;

-- Los pacientes de hoy, servicio por servicio: solo los que tienen una interconsulta abierta.
do $$
declare
  s record;
  x record;
begin
  for s in select id from public.servicios order by id loop
    for x in select e.id from public.estancias e
              where e.servicio_id = s.id and e.egreso_en is null and e.invalidada_en is null and e.requiere_protocolo
                and e.estado in ('recien_ingresado', 'listo_para_programar')
                and app.valoraciones_que_faltan(e) <> '[]'::jsonb
              order by e.id loop
      perform app.recalcular_estado(x.id);
    end loop;
  end loop;
end $$;
