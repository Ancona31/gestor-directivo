-- 1435 · El detalle de una guardia que ya pasó dice quién entró después (pedido 120): «Entró a la guardia el 26 dic».
--
-- El calendario enseña a quienes estaban ese día; quien llegó después parecía faltar. app.agenda_guardia (1409) agrega
-- `entraron`: [{id, nombre, grado, desde}], los de hoy en esa guardia que ese día todavía no estaban. No cuentan como
-- integrantes de ese día ni para saber si quedó corta. En la guardia en curso (de 07:00 a 07:00) y lo que viene, vacío. Quien
-- suplió ese día ya sale como suplente y no se repite.
do $$
declare
  v text := pg_get_functiondef('app.agenda_guardia(uuid, date, jsonb, boolean)'::regprocedure);
  v_antes constant text := '  v := v || jsonb_build_object(''suplente'', v_suplente);';
begin
  if position(v_antes in v) = 0 then
    raise exception 'app.agenda_guardia ya no es la que se esperaba';
  end if;
  execute replace(v, v_antes, '  v := v || jsonb_build_object(''suplente'', v_suplente, ''entraron'', app.agenda_entraron_despues(p_servicio, p_dia, v || jsonb_build_object(''suplente'', v_suplente)));');
end $$;

create function app.agenda_entraron_despues(p_servicio uuid, p_dia date, p_guardia jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'grado', x.grado, 'desde', x.desde) order by x.desde, x.nombre), '[]')
    from (
      select p.id, p.nombre_completo as nombre, r.grado, min(a.desde) as desde
        -- `offset 0`: el día se calcula una vez, no en cada renglón.
        from (select app.dia_de_guardia_de(p_servicio, now()) as dia offset 0) hoy
        join public.guardia_asignaciones a on a.servicio_id = p_servicio and a.guardia_id = (p_guardia #>> '{guardia,id}')::uuid
             and a.anulado_en is null and a.desde > p_dia and a.desde <= hoy.dia
        join public.personal p on p.id = a.residente_id and p.servicio_id = a.servicio_id and p.activo
        join public.residentes r on r.personal_id = p.id and r.servicio_id = a.servicio_id and (r.fin_rotacion is null or r.fin_rotacion >= hoy.dia)
       where p_dia < hoy.dia
         and not ((p_guardia -> 'cubren') || (p_guardia -> 'faltan') || jsonb_build_array(p_guardia -> 'suplente')) @> jsonb_build_array(jsonb_build_object('id', p.id))
       group by p.id, p.nombre_completo, r.grado, hoy.dia
      having bool_or(a.hasta is null or a.hasta >= hoy.dia)) x
$$;
revoke all on function app.agenda_entraron_despues(uuid, date, jsonb) from public, anon, authenticated, service_role;
