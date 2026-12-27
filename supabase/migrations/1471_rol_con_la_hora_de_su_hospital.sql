-- El rol de tratantes que ve la jefatura se calcula con el día de su hospital, no con el de Mérida: quién está ausente y quién
-- sigue. Es el mismo día con el que se asigna al ingresar.
do $$
declare
  v text := pg_get_functiondef('app.rol_del_servicio(date)'::regprocedure);
  c_antes constant text := 'coalesce(fecha, app.fecha_merida(now()))';
begin
  if (length(v) - length(replace(v, c_antes, ''))) / length(c_antes) <> 1 then
    raise exception 'app.rol_del_servicio ya no es la que se esperaba';
  end if;
  execute replace(v, c_antes, 'coalesce(fecha, app.hoy_del_servicio(v_servicio))');
end $$;
