-- Entrega «No se entregó»: la cuenta por guardia en el mes (decisión del dueño, 1 dic, cierre de
-- Piso 3). Sobre 0219 (un relevo pasa su hora de corte sin cerrarse = «No se entregó»).
--
--   «Se lleva la cuenta por guardia en el mes (corte de mes = calendario por ahora), visible para
--   el jefe, calculada al leer a partir de los relevos transcurridos y las entregas registradas.
--   Los relevos anteriores al ancla de la rotación o a la primera entrega registrada no cuentan
--   como "no hechas".»
--
-- Sin tabla nueva: se calcula al leer con las mismas piezas que la pantalla del día
-- (app.relevo_de_entrega / app.guardia_del_dia, app.limite_entrega, app.entrega_del_relevo y
-- app.guardia_que_cierra).
--
-- 1. app.entregas_no_hechas(servicio, desde, hasta): por cada relevo (día del corte de las 07:00)
--    entre desde y hasta cuyo límite ya pasó, sin entrega registrada, con las dos guardias en la
--    rotación, y no anterior al ancla de la rotación ni al relevo de la primera entrega registrada
--    del servicio. Se le anota a la guardia a la que le tocaba cerrarla (la que entregaba o, si
--    nadie de ella estuvo su día de guardia, la que recibía: la misma regla que «le tocaba a la
--    Guardia …» del día). Sin entregas registradas nunca, no cuenta ninguna (el servicio aún no
--    usa la entrega). Interna: nadie la ejecuta directo.
-- 2. app.entregas_no_hechas_mes(): la del jefe. El servicio sale de la sesión en su primera línea;
--    el mes es el calendario de hoy en la zona de la unidad del servicio (nunca escrita).

create or replace function app.entregas_no_hechas(p_servicio uuid, p_desde date, p_hasta date)
returns table (guardia_id uuid, nombre text, no_hechas integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ancla date;
  v_primera date;
  v_inicio date;
  v_dia date;
  v_entrega uuid;
  v_recibe uuid;
  v_le_toca uuid;
  v_cuenta jsonb := '{}'::jsonb;
begin
  select min(coalesce(r.ancla, r.desde)) into v_ancla
    from public.guardia_rotaciones r
   where r.servicio_id = p_servicio and r.anulado_en is null;
  select min(coalesce(e.relevo, app.dia_de_guardia(e.entregada_en + interval '12 hours'))) into v_primera
    from public.entregas_guardia e
   where e.servicio_id = p_servicio;
  if v_ancla is null or v_primera is null or p_desde is null or p_hasta is null then
    return;
  end if;
  v_inicio := greatest(p_desde, v_ancla, v_primera);
  v_dia := v_inicio;
  while v_dia <= p_hasta loop
    if now() > app.limite_entrega(p_servicio, v_dia)
       and (app.entrega_del_relevo(p_servicio, v_dia)).id is null then
      select g.guardia_id into v_entrega from app.guardia_del_dia(p_servicio, v_dia - 1) g;
      select g.guardia_id into v_recibe from app.guardia_del_dia(p_servicio, v_dia) g;
      if v_entrega is not null and v_recibe is not null then
        v_le_toca := case app.guardia_que_cierra(p_servicio, v_entrega, v_dia)
                       when 'recibe' then v_recibe else v_entrega end;
        v_cuenta := jsonb_set(v_cuenta, array[v_le_toca::text],
                              to_jsonb(coalesce((v_cuenta ->> v_le_toca::text)::integer, 0) + 1));
      end if;
    end if;
    v_entrega := null;
    v_recibe := null;
    v_dia := v_dia + 1;
  end loop;
  return query
    select g.id, g.nombre, (c.value #>> '{}')::integer
      from jsonb_each(v_cuenta) c
      join public.guardias g on g.id = c.key::uuid and g.servicio_id = p_servicio
     order by g.nombre, g.id;
end $$;
revoke all on function app.entregas_no_hechas(uuid, date, date) from public, anon, authenticated, service_role;

create or replace function app.entregas_no_hechas_mes() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_zona text;
  v_hoy date;
  v_mes date;
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe ve la cuenta de entregas no hechas' using errcode = '42501';
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(v_servicio), 'UTC');
  v_hoy := (now() at time zone v_zona)::date;
  v_mes := date_trunc('month', v_hoy)::date;
  return (
    with x as (select * from app.entregas_no_hechas(v_servicio, v_mes, v_hoy))
    select jsonb_build_object(
             'mes', to_char(v_mes, 'YYYY-MM'),
             'desde', v_mes,
             'hasta', v_hoy,
             'guardias', coalesce(jsonb_agg(jsonb_build_object('id', x.guardia_id, 'nombre', x.nombre,
                                                               'no_hechas', x.no_hechas)
                                            order by x.nombre, x.guardia_id), '[]'::jsonb),
             'total', coalesce(sum(x.no_hechas), 0))
      from x);
end $$;
revoke all on function app.entregas_no_hechas_mes() from public, anon, authenticated, service_role;
grant execute on function app.entregas_no_hechas_mes() to authenticated;
