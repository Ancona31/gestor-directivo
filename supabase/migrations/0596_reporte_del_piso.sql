-- 0596 · Reporte del piso (Ángel, 5 dic; docs/especificacion/origen/reporte-del-piso.md).
--
-- «Necesito un reporte para entregar cuando llegue el director a hacer la gestión de camas […] Es un
-- reporte para imprimirlo y llevarlo a las juntas de gobierno. Debe ser accesible desde el tablero
-- del servicio, porque eso solamente lo ve el jefe.»
--
-- La hoja sale casi entera de las MISMAS lecturas que el tablero (app.hoy_en_el_piso y
-- app.censo_del_dia, con sus reglas puras en src/lib/dominio): así papel y pantalla dan los mismos
-- números. Aquí solo va lo que esas lecturas no traen y la puerta:
--
--  · app.reporte_del_piso(): SOLO el jefe o su suplente vigente (app.es_jefe, la misma regla que
--    el tablero); a cualquier otro, 42501. Lo que no está en el censo de hoy: el movimiento del día
--    de guardia ANTERIOR (altas, defunciones, traslados y pases a otro servicio de ayer: los
--    egresos ya no salen en el censo) y el del día en curso, con el día de guardia del SERVICIO
--    (07:00 a 07:00 en la zona de su unidad, app.dia_de_guardia_de / app.inicio_de_guardia, 0580).
--    También quién lo genera (para la firma) y si es suplente.
--  · app.reporte_del_piso_en(instante): el mismo cálculo a un instante dado (para las pruebas de
--    los cortes). No se concede a nadie de la app: nadie elige qué hora es.
--
-- El servicio sale de la sesión en la primera línea; ningún id llega del cliente. Solo lee: no hay
-- tabla nueva. La impresión queda en la bitácora de lecturas (app.registrar_lectura, la llama el
-- servidor antes de entregar el PDF), como el censo impreso.

create or replace function app.reporte_del_piso_en(p_ahora timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_jefe public.personal;
  v_hoy date;
  v_ayer_desde timestamptz;
  v_hoy_desde timestamptz;
  v_manana_desde timestamptz;
  v jsonb;
begin
  v_jefe := app.jefe();
  if v_servicio is null or v_jefe.id is null or v_jefe.servicio_id is distinct from v_servicio then
    raise exception 'Solo el jefe del servicio (o su suplente) genera el reporte del piso'
      using errcode = '42501';
  end if;
  v_hoy := app.dia_de_guardia_de(v_servicio, p_ahora);
  v_ayer_desde := app.inicio_de_guardia(v_servicio, v_hoy - 1);
  v_hoy_desde := app.inicio_de_guardia(v_servicio, v_hoy);
  v_manana_desde := app.inicio_de_guardia(v_servicio, v_hoy + 1);
  with egresos as (
    select e.egreso_tipo,
           case when e.egreso_en < v_hoy_desde then 'ayer' else 'hoy' end as dia
      from public.estancias e
     where e.servicio_id = v_servicio and e.unidad_id = v_jefe.unidad_id
       and e.invalidada_en is null
       and e.egreso_en >= v_ayer_desde and e.egreso_en < v_manana_desde
       and e.egreso_tipo is distinct from 'registro_invalido'
  ), conteo as (
    select d.dia,
           jsonb_build_object(
             'altas', (select count(*) from egresos x where x.dia = d.dia and x.egreso_tipo in ('alta', 'alta_voluntaria')),
             'altas_voluntarias', (select count(*) from egresos x where x.dia = d.dia and x.egreso_tipo = 'alta_voluntaria'),
             'defunciones', (select count(*) from egresos x where x.dia = d.dia and x.egreso_tipo = 'defuncion'),
             'traslados', (select count(*) from egresos x where x.dia = d.dia and x.egreso_tipo = 'traslado'),
             'cambio_servicio', (select count(*) from egresos x where x.dia = d.dia and x.egreso_tipo = 'cambio_servicio')
           ) as c
      from (values ('ayer'), ('hoy')) d(dia)
  )
  select jsonb_build_object(
    'dia', v_hoy,
    'zona_horaria', coalesce(app.zona_horaria_servicio(v_servicio), app.zona_horaria_de_fabrica()),
    'generado_en', p_ahora,
    'ayer', jsonb_build_object('fecha', v_hoy - 1, 'desde', v_ayer_desde, 'hasta', v_hoy_desde)
              || (select c from conteo where dia = 'ayer'),
    'hoy', jsonb_build_object('fecha', v_hoy, 'desde', v_hoy_desde, 'hasta', v_manana_desde)
              || (select c from conteo where dia = 'hoy'),
    'firma', jsonb_build_object('nombre', v_jefe.nombre_completo, 'suplente', v_jefe.tipo <> 'jefe'))
    into v;
  return v;
end $$;
revoke all on function app.reporte_del_piso_en(timestamptz) from public, anon, authenticated, service_role;
comment on function app.reporte_del_piso_en(timestamptz) is
  'Reporte del piso a un instante (0596): solo para pruebas y para app.reporte_del_piso(); nadie de la app elige la hora.';

create or replace function app.reporte_del_piso() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio (o su suplente) genera el reporte del piso'
      using errcode = '42501';
  end if;
  return app.reporte_del_piso_en(now());
end $$;
revoke all on function app.reporte_del_piso() from public, anon, service_role;
grant execute on function app.reporte_del_piso() to authenticated;
comment on function app.reporte_del_piso() is
  'Lo que el reporte del piso no saca del tablero: el movimiento de ayer y de hoy por día de guardia del servicio y la firma. Solo el jefe o su suplente vigente (0596).';
