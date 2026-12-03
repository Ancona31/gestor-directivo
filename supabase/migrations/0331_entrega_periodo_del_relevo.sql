-- 0331 · La entrega arma su periodo con el RELEVO que se entrega, no con la guardia en curso.
--
-- Defecto (reporte e2-entrega-clinica): app.entrega_de_guardia y app.egresos_de_la_guardia tomaban
-- «la guardia» de app.guardia_desde(), que desde las 07:00 ya es la guardia ENTRANTE. Dentro de la
-- ventana de cierre (05:00 → corte), de 07:00 al corte la guardia saliente veía los ingresos,
-- operados, laboratorios, regresos y egresos de la entrante (desde las 07:00) y no los suyos.
--
-- Ahora el periodo es el de la guardia que entrega en el relevo de ahora (app.relevo_de_entrega,
-- rotación y zona de la unidad del servicio): de las 07:00 del día anterior al corte a las 07:00
-- del corte. Lo de después de las 07:00 del corte (la guardia entrante) entra en la siguiente.
-- De 19:00 a 07:00 da lo mismo que antes (el relevo de ahora es el de la guardia en curso); cambia
-- solo de 07:00 a 19:00, cuando la entrega de la mañana ya terminó o se está cerrando.
--
-- · app.periodo_de_la_entrega(): {corte, desde, hasta} del relevo de ahora con el servicio de la
--   sesión (nunca del cliente). Sin sesión de servicio, el de antes (app.guardia_desde, 24 h).
-- · app.entrega_de_guardia: su CTE «g» lee ese periodo; «guardia» agrega «corte».
-- · app.egresos_de_la_guardia: el mismo periodo.
-- · app.fn_entregar_guardia: entregas_guardia.guardia_desde = inicio de la guardia que entrega.
-- · app.entrega_guardia_json: agrega «periodo» {desde, hasta} de su relevo (el historial de una
--   entrega cerrada dice su propio periodo).
-- Parche sobre las definiciones vigentes (como 0220): si cambiaron, la migración falla y lo dice.

create or replace function app.periodo_de_la_entrega() returns table (corte date, desde timestamptz, hasta timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_zona text;
  v_corte date;
begin
  if v_servicio is null then
    return query select null::date, app.guardia_desde(), app.guardia_desde() + interval '24 hours';
    return;
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(v_servicio), app.zona_horaria_de_fabrica());
  select r.corte into v_corte from app.relevo_de_entrega(v_servicio, now()) r;
  return query select v_corte,
                      ((v_corte - 1) + time '07:00') at time zone v_zona,
                      (v_corte + time '07:00') at time zone v_zona;
end $$;
revoke all on function app.periodo_de_la_entrega() from public, anon, authenticated, service_role;
grant execute on function app.periodo_de_la_entrega() to authenticated;

-- Inicio de la guardia que entrega en un relevo (las 07:00 del día anterior al corte).
create or replace function app.inicio_guardia_del_relevo(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select ((p_corte - 1) + time '07:00')
         at time zone coalesce(app.zona_horaria_servicio(p_servicio), app.zona_horaria_de_fabrica())
$$;
revoke all on function app.inicio_guardia_del_relevo(uuid, date) from public, anon, authenticated, service_role;

do $$
declare
  def text;
  viejo text;
  nuevo text;
begin
  -- entrega_de_guardia: el periodo del relevo.
  def := pg_get_functiondef('app.entrega_de_guardia()'::regprocedure);
  viejo := $v$select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta$v$;
  nuevo := $v$select p.desde, p.hasta, p.corte from app.periodo_de_la_entrega() p$v$;
  if position(nuevo in def) = 0 then
    if position(viejo in def) = 0 then
      raise exception 'app.entrega_de_guardia cambió: revisa su periodo';
    end if;
    def := replace(def, viejo, nuevo);
    viejo := $v$'desde', desde, 'hasta', hasta) from g)$v$;
    if position(viejo in def) = 0 then
      raise exception 'app.entrega_de_guardia cambió: revisa «guardia»';
    end if;
    def := replace(def, viejo, $v$'desde', desde, 'hasta', hasta, 'corte', corte) from g)$v$);
    execute def;
  end if;

  -- fn_entregar_guardia: guardia_desde de la guardia que entrega.
  def := pg_get_functiondef('app.fn_entregar_guardia(uuid, integer, jsonb, uuid, uuid)'::regprocedure);
  viejo := $v$p_clave_idempotencia, app.guardia_desde(), v_yo$v$;
  nuevo := $v$p_clave_idempotencia, app.inicio_guardia_del_relevo(v_servicio, v_relevo.corte), v_yo$v$;
  if position(nuevo in def) = 0 then
    if position(viejo in def) = 0 then
      raise exception 'app.fn_entregar_guardia cambió: revisa guardia_desde';
    end if;
    execute replace(def, viejo, nuevo);
  end if;
end $$;

create or replace function app.egresos_de_la_guardia() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  p record;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  -- La guardia que se entrega (0331), no la que está en curso.
  select * into p from app.periodo_de_la_entrega();
  return jsonb_build_object('dia', p.corte - 1, 'zona', app.zona_horaria_sesion(),
                            'desde', p.desde, 'hasta', p.hasta,
                            'generado_en', now(),
                            'egresos', app.egresos_entre(v_servicio, p.desde, p.hasta));
end $$;
revoke all on function app.egresos_de_la_guardia() from public, anon, authenticated, service_role;
grant execute on function app.egresos_de_la_guardia() to authenticated;

-- El historial de una entrega cerrada dice su propio periodo (el de su relevo).
create or replace function app.entrega_guardia_json(e public.entregas_guardia) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', e.id,
    'entregada_en', e.entregada_en,
    'pacientes', e.pacientes,
    'relevo', e.relevo,
    'periodo', case when e.relevo is not null then jsonb_build_object(
                 'desde', app.inicio_guardia_del_relevo(e.servicio_id, e.relevo),
                 'hasta', app.inicio_guardia_del_relevo(e.servicio_id, e.relevo + 1)) end,
    'guardia_entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre)
                          from public.guardias g
                         where g.id = e.guardia_entrega_id and g.servicio_id = e.servicio_id),
    'guardia_recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre)
                         from public.guardias g
                        where g.id = e.guardia_recibe_id and g.servicio_id = e.servicio_id),
    'cierre_fuera_del_relevo', e.cierre_fuera_del_relevo,
    'cerro_quien_recibe', e.cerro_quien_recibe,
    'recibida', (select jsonb_build_object('por', jsonb_build_object('id', p.id, 'nombre', p.nombre_completo),
                                           'en', a.recibido_en, 'automatico', a.automatico)
                   from public.acuses_entrega a
                   join public.personal p on p.id = a.recibio_por and p.servicio_id = a.servicio_id
                  where a.entrega_id = e.id and a.servicio_id = e.servicio_id),
    'vigilar', (select count(*) from public.entrega_vigilar v
                 where v.servicio_id = e.servicio_id and v.relevo = e.relevo
                   and (cardinality(v.etiquetas) > 0 or v.texto is not null)))
$$;
revoke all on function app.entrega_guardia_json(public.entregas_guardia)
  from public, anon, authenticated, service_role;
