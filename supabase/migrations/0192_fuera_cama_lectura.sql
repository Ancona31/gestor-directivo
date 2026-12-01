-- Lectura de "se guarda o se libera su cama" (0191).
--
-- · app.salida_unidad_json: la salida trae la cama liberada (cuál, cuándo y quién) y la cama que
--   tomó al regresar. Con eso lo leen el censo, la ficha, Hoy en el piso, la entrega, el tablero y
--   el historial sin lecturas nuevas (censo_fila ya la incluye desde 0167).
-- · app.ocupacion_servicio: quien está fuera sin cama no ocupa cama: no cuenta en la ocupación ni
--   en "en espera de cama" mientras está fuera. Misma forma de la tabla que devuelve.
-- · app.camas_libres: sin catálogo de camas, la lista sale de las camas usadas en 120 días; una cama
--   liberada por una salida también cuenta como usada (la estancia ya no la tiene).
-- · app.hoy_en_el_piso: "ingresos sin cama" no cuenta a quien ingresó y salió sin cama.
-- · app.camas_apartadas + app.datos_para_ingreso: el ingreso ve las camas apartadas ("Apartada ·
--   Nombre · fuera desde …") para ofrecer "Liberar y usar".
-- Las que ya existen se modifican SOBRE la definición vigente (reemplazo con comprobación) cuando
-- otras migraciones les agregaron cosas.

create or replace function app.salida_unidad_json(s public.salidas_de_unidad) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', s.id, 'destino', s.destino, 'motivo', s.motivo, 'motivo_texto', s.motivo_texto,
    'salio_en', s.salio_en, 'creado_en', s.creado_en,
    'cierre', s.cierre, 'cerrada_en', s.cerrada_en, 'cierre_registrado_en', s.cierre_registrado_en,
    'creado_por', case when s.creado_por is not null then jsonb_build_object(
      'id', s.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = s.creado_por)) end,
    'cerrada_por', case when s.cerrada_por is not null then jsonb_build_object(
      'id', s.cerrada_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = s.cerrada_por)) end,
    'cama_liberada', s.cama_liberada, 'cama_liberada_en', s.cama_liberada_en,
    'cama_liberada_por', case when s.cama_liberada_por is not null then jsonb_build_object(
      'id', s.cama_liberada_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = s.cama_liberada_por)) end,
    'cama_al_regresar', s.cama_al_regresar)
$$;

create or replace function app.ocupacion_servicio(servicio uuid)
returns table (estancias_activas integer, en_cama_ajena integer, camas_censables integer, porcentaje numeric,
               en_espera_cama integer, camas_fuente text, sobreocupacion numeric)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select o.ocupan, o.ajenas, c.camas,
         case when c.camas is not null then round(100.0 * o.ocupan / c.camas, 1) end,
         o.espera, c.fuente,
         case when c.camas is not null then greatest(round(100.0 * o.ocupan / c.camas, 1) - 100, 0) end
    from (select count(*) filter (where not e.cama_ajena and not app.fuera_sin_cama(e))::integer as ocupan,
                 count(*) filter (where e.cama_ajena)::integer as ajenas,
                 count(*) filter (where not e.cama_ajena and e.cama is null and not app.fuera_sin_cama(e))::integer
                   as espera
            from public.estancias e
           where e.servicio_id = ocupacion_servicio.servicio and e.egreso_en is null) o
    cross join lateral app.camas_censables_servicio(ocupacion_servicio.servicio) c
$$;

do $$
declare
  def text := pg_get_functiondef('app.camas_libres(uuid)'::regprocedure);
  viejo text := $v$                           and e.ingreso_en > now() - interval '120 days'
                        except$v$;
  nuevo text := $v$                           and e.ingreso_en > now() - interval '120 days'
                        union
                        -- Liberada por una salida de la unidad (0191): la estancia ya no la tiene.
                        select s.cama_liberada from public.salidas_de_unidad s
                         where s.servicio_id = camas_libres.servicio and s.cama_liberada is not null
                           and s.cama_liberada_en > now() - interval '120 days'
                        except$v$;
begin
  if position('cama_liberada' in def) > 0 then
    return;
  end if;
  if position(viejo in def) = 0 then
    raise exception 'app.camas_libres cambió: revisa dónde agregar las camas liberadas';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

do $$
declare
  def text := pg_get_functiondef('app.hoy_en_el_piso()'::regprocedure);
  viejo text := $v$'sin_cama', (select count(*) from ingresos where cama is null and not cama_ajena and egreso_en is null),$v$;
  nuevo text := $v$'sin_cama', (select count(*) from ingresos i where i.cama is null and not i.cama_ajena and i.egreso_en is null
                                  and not exists (select from public.salidas_de_unidad x
                                                   where x.estancia_id = i.id and x.cierre is null)),$v$;
begin
  if position('salidas_de_unidad x' in def) > 0 then
    return;
  end if;
  if position(viejo in def) = 0 then
    raise exception 'app.hoy_en_el_piso cambió: revisa el conteo de ingresos sin cama';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

-- Camas apartadas: de quien está fuera de la unidad y conserva su cama.
create or replace function app.camas_apartadas(servicio uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('cama', e.cama, 'estancia_id', e.id, 'nombre', pa.nombre_completo,
                                               'salio_en', s.salio_en, 'destino', s.destino, 'motivo', s.motivo,
                                               'motivo_texto', s.motivo_texto)
                            order by length(e.cama), e.cama), '[]'::jsonb)
    from public.estancias e
    join public.pacientes pa on pa.id = e.paciente_id
    join public.salidas_de_unidad s
      on s.estancia_id = e.id and s.servicio_id = e.servicio_id and s.cierre is null
   where e.servicio_id = camas_apartadas.servicio and e.egreso_en is null and not e.cama_ajena
     and e.cama is not null
$$;
revoke all on function app.camas_apartadas(uuid) from public, anon, authenticated, service_role;

do $$
declare
  def text := pg_get_functiondef('app.datos_para_ingreso()'::regprocedure);
  viejo text := $v$    'tratante_modo', app.tratante_modo(v_servicio),$v$;
  nuevo text := $v$    'tratante_modo', app.tratante_modo(v_servicio),
    -- Apartadas por una salida de la unidad (0191): se ven y se pueden liberar para usarlas.
    'camas_apartadas', app.camas_apartadas(v_servicio),$v$;
begin
  if position('camas_apartadas' in def) > 0 then
    return;
  end if;
  if position(viejo in def) = 0 then
    raise exception 'app.datos_para_ingreso cambió: revisa dónde agregar camas_apartadas';
  end if;
  execute replace(def, viejo, nuevo);
end $$;
