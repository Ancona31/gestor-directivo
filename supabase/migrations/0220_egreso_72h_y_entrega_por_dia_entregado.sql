-- Cierre de Piso, segunda tanda de decisiones del dueño (1 dic):
--
-- 1. Hora real del egreso: «hasta 72 h hacia atrás» (nunca antes del ingreso ni futura, como 0215).
--    app.fn_egresar_censo lo rechaza con 22023. Y la marca «registrado después» (columna generada
--    de 0215) viaja en los egresos del día de app.censo_del_dia ('registrado_despues').
-- 2. Entrega: «quien cambia de guardia "desde hoy" puede cerrar la entrega de su guardia anterior
--    si le tocó esa guardia»: la pertenencia a la guardia que entrega se mide en el día de guardia
--    que se entrega (el anterior al corte de las 07:00), no en el día del cierre. Mismo cambio en
--    app.fn_entregar_guardia y en app.estado_entrega (dicen lo mismo). La guardia que recibe (0219)
--    se sigue midiendo en el día del corte.
--
-- Sobre las definiciones vigentes (como 0167): si cambiaron, la migración falla y lo dice.

do $$
declare
  def text := pg_get_functiondef(
    'app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz)'::regprocedure);
  viejo text := $v$  if p_egreso_en is not null and p_egreso_en < e.ingreso_en then$v$;
  nuevo text := $v$  if p_egreso_en is not null and p_egreso_en < now() - interval '72 hours' then
    raise exception 'La hora del egreso no puede ser de hace más de 72 horas' using errcode = '22023';
  end if;
  if p_egreso_en is not null and p_egreso_en < e.ingreso_en then$v$;
begin
  if position('72 hours' in def) > 0 then
    return;
  end if;
  if position(viejo in def) = 0 then
    raise exception 'app.fn_egresar_censo cambió: revisa dónde poner el límite de 72 h';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

do $$
declare
  f regprocedure;
  def text;
  viejo text := $v$'egreso_medio', e.egreso_medio)$v$;
  nuevo text := $v$'egreso_medio', e.egreso_medio,
                                        'registrado_despues', e.egreso_registrado_despues)$v$;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'app' and p.proname = 'censo_del_dia' loop
    def := pg_get_functiondef(f);
    if position('registrado_despues' in def) > 0 then
      continue;
    end if;
    if position(viejo in def) = 0 then
      raise exception 'app.censo_del_dia cambió: revisa dónde agregar registrado_despues';
    end if;
    execute replace(def, viejo, nuevo);
  end loop;
end $$;

do $$
declare
  f text;
  def text;
  viejo text := $v$app.es_de_la_guardia(v_servicio, v_yo, v_relevo.entrega, app.dia_de_guardia(v_ahora))$v$;
  nuevo text := $v$app.es_de_la_guardia(v_servicio, v_yo, v_relevo.entrega, v_relevo.corte - 1)$v$;
begin
  foreach f in array array['app.fn_entregar_guardia(uuid, integer, jsonb, uuid, uuid)', 'app.estado_entrega()'] loop
    def := pg_get_functiondef(f::regprocedure);
    if position(nuevo in def) > 0 then
      continue;
    end if;
    if position(viejo in def) = 0 then
      raise exception '% cambió: revisa la pertenencia a la guardia que entrega', f;
    end if;
    execute replace(def, viejo, nuevo);
  end loop;
end $$;
