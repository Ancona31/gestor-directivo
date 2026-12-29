-- 1480 · La dirección de la entrada del paciente, para ponerla en un papel del servicio (el comprobante de cirugía solicitada).
-- Solo la mira: no la crea ni la cambia; eso sigue siendo del jefe (1439). La base no conoce el token: lo arma el servidor con el id.

create function app.fn_direccion_para_el_paciente() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not coalesce(app.ambito() in ('jefe', 'personal'), false) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  return (select jsonb_build_object('id', x.id, 'version_clave', x.version_clave) from privado.atencion_enlaces x
           where x.servicio_id = v_servicio and x.unidad_id = app.unidad_id() and x.cambiado_en is null
           order by x.creado_en desc, x.id limit 1);
end $$;
comment on function app.fn_direccion_para_el_paciente() is
  'La dirección vigente de la entrada del paciente del servicio de la sesión, o null si todavía no hay. Solo lee.';
revoke all on function app.fn_direccion_para_el_paciente() from public, anon, authenticated, service_role;
grant execute on function app.fn_direccion_para_el_paciente() to authenticated;
