-- 0961 · Avisos urgentes de los laboratorios graves (t1; Ángel, 11 dic:
-- docs/especificacion/origen/labs-por-pendiente-y-listo.md, puntos 10 y 11).
--
--  · «Valorar transfusión» antes de la cirugía: CUALQUIER Hb menor del corte de transfusión del
--    servicio (no solo la posquirúrgica, como desde 0042/0154) manda la notificación urgente al
--    médico tratante y al jefe. Una por laboratorio y destinatario (clave_dedupe con el id del
--    laboratorio): capturar dos veces la misma toma no duplica; una toma nueva sí avisa otra vez,
--    como antes.
--  · Paciente ya PROGRAMADO al que le sale una Hb menor de 10 (hb_baja del servicio) o una glucosa
--    no operable: aviso urgente al tratante y al jefe («Programado con Hb 9.9 g/dL · cama …»). No se
--    desprograma solo («Programado» es un hecho). Si la Hb es además menor del corte de transfusión,
--    el aviso de transfusión ya lo dice («· programado») y la Hb no se repite en otro aviso.
--
-- Dónde: un disparador después de insertar en public.laboratorios, el único lugar por donde pasa
-- todo valor (batería, captura suelta, ingreso, corrección = anular y capturar de nuevo). La
-- notificación del jefe va con destinatario nulo («nulo = jefe del servicio», 0010).
-- app.censo_capturar_fijos ya no inserta su propio «valorar transfusión» (lo hace el disparador, sin
-- importar el contexto); su respuesta sigue diciendo la alerta.
--
-- Varias unidades: sin tablas nuevas. El disparador toma el servicio y la unidad de la fila que se
-- inserta (ya pasó por la función que la capturó, que tomó el servicio de la sesión) y busca la
-- estancia con él; la clave de dedupe es única por servicio.

create or replace function app.labs_avisos_graves() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  cfg jsonb;
  v_nombre text;
  v_donde text;
  v_programado boolean;
  v_titulo text;
  v_cuerpo text;
  v_valores text[];
  v_detalle text[];
  d uuid;
begin
  if new.anulado_en is not null or (new.hb is null and new.glucosa is null) then
    return null;
  end if;
  select * into e from public.estancias x where x.id = new.estancia_id and x.servicio_id = new.servicio_id;
  if e.id is null or e.egreso_en is not null then
    return null;
  end if;
  cfg := app.config_censo(new.servicio_id);
  select p.nombre_completo into v_nombre from public.pacientes p where p.id = e.paciente_id;
  v_donde := coalesce('cama ' || e.cama, v_nombre);
  v_programado := e.estado = 'programado';

  if new.hb is not null and new.hb < (cfg ->> 'hb_transfusion')::numeric then
    v_titulo := left(format('Valorar transfusión · Hb %s g/dL%s · %s', app.num_corto(new.hb),
                            case when v_programado then ' · programado' else '' end, v_donde), 200);
    v_cuerpo := left(format('%s: hemoglobina%s de %s g/dL, menor de %s g/dL. Valorar transfusión.%s', v_nombre,
                            case when new.contexto = 'posquirurgico' then ' posquirúrgica' else '' end,
                            app.num_corto(new.hb), app.num_corto((cfg ->> 'hb_transfusion')::numeric),
                            case when v_programado
                                 then ' Tiene cirugía programada: no se desprogramó; decidan si se reprograma.'
                                 else '' end), 2000);
    -- Al tratante y al jefe (nulo). Sin tratante, las dos son la del jefe: la segunda no entra.
    foreach d in array array[e.medico_tratante_id, null::uuid] loop
      insert into public.notificaciones
        (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo, recurso_tipo, recurso_id, clave_dedupe)
      values (new.unidad_id, new.servicio_id, d, 'valorar_transfusion', 'urgente', v_titulo, v_cuerpo, 'estancia', e.id,
              'censo:transfusion:' || new.id::text || case when d is null then ':jefe' else '' end)
      on conflict (servicio_id, clave_dedupe) do nothing;
    end loop;
  end if;
  -- Programado con Hb menor de hb_baja (y no menor del de transfusión: ese ya avisó arriba, con
  -- «· programado») o glucosa no operable: un aviso con los valores de esta toma.
  if v_programado then
    v_valores := array[]::text[];
    v_detalle := array[]::text[];
    if new.hb is not null and new.hb < (cfg ->> 'hb_baja')::numeric
       and new.hb >= (cfg ->> 'hb_transfusion')::numeric then
      v_valores := v_valores || format('Hb %s g/dL', app.num_corto(new.hb));
      v_detalle := v_detalle || format('hemoglobina de %s g/dL, menor de %s', app.num_corto(new.hb),
                                       app.num_corto((cfg ->> 'hb_baja')::numeric));
    end if;
    if new.glucosa is not null and new.glucosa > (cfg ->> 'glucosa_no_operable')::numeric then
      v_valores := v_valores || format('glucosa %s mg/dL', app.num_corto(new.glucosa));
      v_detalle := v_detalle || format('glucosa de %s mg/dL, mayor de %s (descontrol metabólico)',
                                       app.num_corto(new.glucosa),
                                       app.num_corto((cfg ->> 'glucosa_no_operable')::numeric));
    end if;
  end if;
  if v_programado and cardinality(v_valores) > 0 then
    v_titulo := left(format('Programado con %s · %s', array_to_string(v_valores, ' · '), v_donde), 200);
    v_cuerpo := left(format('%s: %s. Tiene cirugía programada: no se desprogramó; decidan si se reprograma.',
                            v_nombre, array_to_string(v_detalle, '; ')), 2000);
    foreach d in array array[e.medico_tratante_id, null::uuid] loop
      insert into public.notificaciones
        (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo, recurso_tipo, recurso_id, clave_dedupe)
      values (new.unidad_id, new.servicio_id, d, 'labs_alterados_programado', 'urgente', v_titulo, v_cuerpo,
              'estancia', e.id, 'censo:labs_programado:' || new.id::text || case when d is null then ':jefe' else '' end)
      on conflict (servicio_id, clave_dedupe) do nothing;
    end loop;
  end if;
  return null;
end $$;
revoke all on function app.labs_avisos_graves() from public, anon, authenticated, service_role;
create trigger avisos_graves after insert on public.laboratorios
  for each row execute function app.labs_avisos_graves();
comment on function app.labs_avisos_graves() is
  '0961 (Ángel, 11 dic): Hb menor del corte de transfusión (cualquier contexto) → «Valorar transfusión» urgente al tratante y al jefe; programado con Hb menor de hb_baja o glucosa no operable → aviso urgente. Una por laboratorio y destinatario.';

-- La captura ya no inserta su «valorar transfusión» (el disparador lo manda en todo contexto); la
-- respuesta sigue diciendo la alerta, también fuera del posquirúrgico.
do $$
declare
  d text := pg_get_functiondef(
    'app.censo_capturar_fijos(public.estancias, public.baterias_laboratorio, numeric, numeric, integer, numeric, numeric, uuid, uuid)'::regprocedure);
  desde text := $v$    v_id := null;
    if p_hb < (cfg ->> 'hb_transfusion')::numeric then$v$;
  hasta text := $v$  return jsonb_build_object('laboratorio_id', l.id, 'alertas', v_alertas);$v$;
  nuevo text := $v$  end if;
  -- 0961: «Valorar transfusión» con cualquier Hb menor del corte; la notificación la manda
  -- app.labs_avisos_graves (al tratante y al jefe, una por laboratorio).
  if p_hb is not null and p_hb < (cfg ->> 'hb_transfusion')::numeric then
    v_alertas := v_alertas || jsonb_build_object('clave', 'valorar_transfusion', 'nueva', true);
  end if;
$v$;
  i integer := position(desde in d);
  j integer := position(hasta in d);
begin
  if i = 0 or j = 0 or j < i or position(desde in substr(d, i + 1)) > 0 then
    raise exception '0961: app.censo_capturar_fijos cambió; revisa el parche de valorar transfusión';
  end if;
  execute substr(d, 1, i - 1) || nuevo || substr(d, j);
end $$;
