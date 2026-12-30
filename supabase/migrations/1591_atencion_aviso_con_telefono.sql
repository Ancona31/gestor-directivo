-- 1591 · «Esté atento al teléfono…» sale solo si la solicitud de su cirugía trae alguno (pedido 2026-12-29-129; número provisional,
-- después de la 1590 de Quirófano). La base dice si hay, nunca cuál: `llamar` en `cirugia` de app.atencion_inicio.
do $$
declare
  v text;
  r record;
begin
  for r in select * from (values
    ('app.atencion_cirugia_de(public.atencion_personas, uuid)', $x$    'desde', coalesce(se.enviada_el,$x$,
     $x$    'llamar', se.telefono_contacto is not null,
    'desde', coalesce(se.enviada_el,$x$),
    ('app.atencion_inicio(bytea, uuid)', $x$'fecha', x -> 'fecha', 'hora',$x$, $x$'fecha', x -> 'fecha', 'llamar', x -> 'llamar', 'hora',$x$)) t(firma, antes, ahora)
  loop
    v := pg_get_functiondef(r.firma::regprocedure);
    if length(v) - length(replace(v, r.antes, '')) <> length(r.antes) then
      raise exception '% ya no es la que se esperaba', r.firma;
    end if;
    execute replace(v, r.antes, r.ahora);
  end loop;
end $$;
