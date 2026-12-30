-- 1500: «¿Quién lo operó?» también ofrece al suplente de fuera (1446) al día siguiente del último que suple.
-- app.datos_para_ingreso trae una lista aparte, `cirujanos_de_fuera`: los que suplen hoy o suplieron ayer, con el día del
-- hospital, y si ya terminaron. Solo id, nombre y eso. `medicos` no cambia: de ahí salen el tratante y las demás listas.
-- Aquí solo se ofrece. Si se guarda, lo decide el ingreso con el día de la cirugía.
do $$
declare
  f constant regprocedure := 'app.datos_para_ingreso()';
  v text := pg_get_functiondef(f);
  a constant text := E'    -- Del catálogo de camas cuando existe;';
begin
  if length(v) - length(replace(v, a, '')) <> length(a) then
    raise exception 'La función % ya no es la que se esperaba', f;
  end if;
  execute replace(v, a, $x$    'cirujanos_de_fuera', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre_completo,
                                          'termino', not app.opera_ese_dia(v_servicio, p.id, v_fecha)) order by p.nombre_completo)
        from public.personal p
       where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo and app.es_de_fuera(p.id)
         and (app.opera_ese_dia(v_servicio, p.id, v_fecha) or app.opera_ese_dia(v_servicio, p.id, v_fecha - 1))), '[]'::jsonb),
$x$ || a);
end $$;
