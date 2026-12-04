-- 0580 · «Recién ingresado» e «Ingresos nuevos» por corte de guardia (Ángel, 4 dic; docs/
-- especificacion/origen/recien-ingresado-y-guardia.md).
--
--   «Lo que primero llega a ver uno: ¿cuántos nuevos llegaron?, ¿cuántos tenemos de alta?, ¿cuántos
--    no se han ido?» · «El censo del día 5 muestra las cirugías realizadas el día 4; con los
--    ingresos debe pasar lo mismo.»
--
-- 1. El corte de guardia con el servicio (gemelas de src/lib/dominio/corte-guardia.ts). Reciben el
--    servicio y usan la zona de SU unidad; nadie de la app las ejecuta (las llaman funciones con la
--    sesión, que toman el servicio de ella en su primera línea):
--    · app.dia_de_guardia_de(servicio, instante): de 07:00 a 07:00; lo de las 03:00 del 5 es del 4.
--    · app.inicio_de_guardia(servicio, dia): las 07:00 del día de guardia.
--    · app.recien_ingresado_hasta(servicio, ingreso): lo que resta de su día de guardia MÁS todo el
--      día de guardia siguiente («si ingresa el día 4 a las 5 de la tarde… cuando sea el día 6 ya no
--      va a ser recién ingresado»).
-- 2. app.guardia_anterior_del_piso(): el día de guardia anterior al de ahora: sus ingresos («Ingresos
--    nuevos», los que entrega la guardia anterior, con cuántos tienen pendientes y cuántos esperan
--    cama) y sus cirugías. Es también lo que muestra «Cómo va la guardia» mientras la guardia pasada
--    no se entrega (0581). app.hoy_en_el_piso() la trae en 'guardia_anterior'.
-- 3. app.censo_del_dia(): 'zona_horaria' (la de la unidad de la sesión, para la marca «Recién
--    ingresado» de cada renglón) y el contador «Ingresos» cuenta, como «Cirugías», el día de guardia
--    anterior: el día 5 se reportan los del día 4 (antes contaba la guardia en curso y se reiniciaba a
--    las 07:00, justo cuando quien recibe llega a ver cuántos llegaron).
--
-- «Recién ingresado» es una MARCA derivada (del instante de ingreso y el corte): convive con el
-- estado real. Desde aquí el estado guardado recien_ingresado se ve «Completar protocolo» siempre
-- (src/lib/dominio/censo/reglas.ts): la regla de las 12 h (0420, recien_ingresado_horas) queda sin
-- uso; la bandera se conserva por compatibilidad.

-- ── 1. El corte de guardia con el servicio ─────────────────────────────────────
create or replace function app.dia_de_guardia_de(p_servicio uuid, p_instante timestamptz) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select ((p_instante at time zone coalesce(app.zona_horaria_servicio(p_servicio), app.zona_horaria_de_fabrica()))
          - interval '7 hours')::date
$$;
comment on function app.dia_de_guardia_de(uuid, timestamptz) is
  'Día de guardia (07:00 a 07:00, zona de la unidad del servicio) de un instante (0580). Gemela de diaDeGuardiaEn.';

create or replace function app.inicio_de_guardia(p_servicio uuid, p_dia date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (p_dia + time '07:00')
         at time zone coalesce(app.zona_horaria_servicio(p_servicio), app.zona_horaria_de_fabrica())
$$;
comment on function app.inicio_de_guardia(uuid, date) is
  'Las 07:00 (zona de la unidad del servicio) con que empieza el día de guardia (0580). Gemela de inicioDeGuardia.';

create or replace function app.recien_ingresado_hasta(p_servicio uuid, p_ingreso timestamptz) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.inicio_de_guardia(p_servicio, app.dia_de_guardia_de(p_servicio, p_ingreso) + 2)
$$;
comment on function app.recien_ingresado_hasta(uuid, timestamptz) is
  'Hasta cuándo un ingreso lleva la marca «Recién ingresado»: lo que resta de su día de guardia más el siguiente (0580).';

revoke all on function app.dia_de_guardia_de(uuid, timestamptz) from public, anon, authenticated, service_role;
revoke all on function app.inicio_de_guardia(uuid, date) from public, anon, authenticated, service_role;
revoke all on function app.recien_ingresado_hasta(uuid, timestamptz) from public, anon, authenticated, service_role;

-- ── 2. La guardia anterior (Ingresos nuevos y el cuadro congelado) ─────────────
-- Mismas reglas que los ingresos y las cirugías de app.hoy_en_el_piso, sobre el día de guardia
-- anterior al de ahora. Sin sesión del servicio: null (como hoy_en_el_piso sin sesión no ve nada).
create or replace function app.guardia_anterior_del_piso() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_dia date;
  v_desde timestamptz;
  v_hasta timestamptz;
  v jsonb;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    return null;
  end if;
  v_dia := app.dia_de_guardia_de(v_servicio, now()) - 1;
  v_desde := app.inicio_de_guardia(v_servicio, v_dia);
  v_hasta := app.inicio_de_guardia(v_servicio, v_dia + 1);
  with ingresos as (
    select e.id, pa.nombre_completo as nombre, e.cama, e.cama_ajena, e.via_ingreso, e.ingreso_en, e.egreso_en,
           (select count(*) from public.pendientes x
             where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'abierto') as pendientes
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = v_servicio and e.invalidada_en is null
       and e.ingreso_en >= v_desde and e.ingreso_en < v_hasta
  ), cx as (
    select c.id, c.estancia_id, c.estado, cp.fecha_cirugia, e.cama, pa.nombre_completo as nombre,
           coalesce(c.procedimiento_realizado_texto, c.procedimiento_planeado_texto,
                    (select p.nombre from public.cat_procedimientos p
                      where p.id = coalesce(c.procedimiento_realizado_id, c.procedimiento_planeado_id))) as procedimiento
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id
      left join public.cirugia_preparacion cp on cp.cirugia_id = c.id
     where c.servicio_id = v_servicio
       and ((c.estado = 'programada' and cp.fecha_cirugia = v_dia)
            or (c.estado = 'realizada' and coalesce(c.entrada_quirofano, c.salida_quirofano) >= v_desde
                and coalesce(c.entrada_quirofano, c.salida_quirofano) < v_hasta)
            or (c.estado = 'suspendida' and c.actualizado_en >= v_desde and c.actualizado_en < v_hasta))
  )
  select jsonb_build_object(
    'fecha', v_dia,
    'desde', v_desde,
    'hasta', v_hasta,
    'ingresos', jsonb_build_object(
      'total', (select count(*) from ingresos),
      'con_pendientes', (select count(*) from ingresos where pendientes > 0),
      'sin_cama', (select count(*) from ingresos i where i.cama is null and not i.cama_ajena and i.egreso_en is null
                     and not exists (select from public.salidas_de_unidad x
                                      where x.estancia_id = i.id and x.cierre is null)),
      'lista', coalesce((select jsonb_agg(jsonb_build_object(
                                 'estancia_id', i.id, 'nombre', i.nombre, 'cama', i.cama,
                                 'via_ingreso', i.via_ingreso, 'cama_ajena', i.cama_ajena,
                                 'ingreso_en', i.ingreso_en, 'pendientes', i.pendientes,
                                 'egresado', i.egreso_en is not null)
                               order by i.ingreso_en) from ingresos i), '[]'::jsonb)),
    'cirugias', jsonb_build_object(
      'programadas', (select count(*) from cx where fecha_cirugia = v_dia),
      'realizadas', (select count(*) from cx where estado = 'realizada'),
      'suspendidas', (select count(*) from cx where estado = 'suspendida'),
      'por_operar', (select count(*) from cx where estado = 'programada'),
      'lista', coalesce((select jsonb_agg(jsonb_build_object(
                                 'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'nombre', c.nombre,
                                 'cama', c.cama, 'estado', c.estado, 'procedimiento', c.procedimiento)
                               order by c.estado, c.nombre) from cx c), '[]'::jsonb)))
    into v;
  return v;
end $$;
revoke all on function app.guardia_anterior_del_piso() from public, anon, service_role;
grant execute on function app.guardia_anterior_del_piso() to authenticated;
comment on function app.guardia_anterior_del_piso() is
  'El día de guardia anterior al de ahora: «Ingresos nuevos» y lo que muestra «Cómo va la guardia» mientras no se entrega (0580).';

-- app.hoy_en_el_piso() la trae, sobre la definición vigente (otros escritores agregan lo suyo).
do $$
declare
  def text := pg_get_functiondef('app.hoy_en_el_piso()'::regprocedure);
  nueva text;
begin
  if position('guardia_anterior_del_piso' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$'generado_en', now(),$v$,
                   $v$'generado_en', now(),
  'guardia_anterior', app.guardia_anterior_del_piso(),$v$);
  if nueva = def then
    raise exception 'app.hoy_en_el_piso cambió: revisa dónde agregar guardia_anterior';
  end if;
  execute nueva;
end $$;

-- ── 3. El censo: zona de la unidad y el contador de ingresos del día anterior ──
do $$
declare
  def text := pg_get_functiondef('app.censo_del_dia()'::regprocedure);
  nueva text;
begin
  if position('''zona_horaria''' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$'generado_en', now(),$v$,
                   $v$'generado_en', now(),
  'zona_horaria', app.zona_horaria_sesion(),$v$);
  -- «Ingresos», como «Cirugías»: el día de guardia anterior (el día 5 se reportan los del día 4).
  nueva := replace(nueva,
    $v$e.ingreso_en >= (select desde from p) and e.ingreso_en < (select hasta from p)$v$,
    $v$e.ingreso_en >= (select desde from p) - interval '24 hours' and e.ingreso_en < (select desde from p)$v$);
  if nueva = def or position('''zona_horaria''' in nueva) = 0
     or position($v$e.ingreso_en < (select desde from p)$v$ in nueva) = 0 then
    raise exception 'app.censo_del_dia cambió: revisa zona_horaria y el contador de ingresos';
  end if;
  execute nueva;
end $$;
