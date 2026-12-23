-- 1294 · Material: las palabras de Ángel, iguales en toda la app: «elegir material», «guardar material»
-- (23-dic). Lo que la base contesta cuando falta decía «Falta pedir el material»; ahora, «Falta elegir el
-- material». Solo cambia el texto: mismas funciones, mismas firmas, mismos códigos y pistas ('material').
-- «Solicitado» no cambia (es palabra suya) ni el estado interno 'falta_pedir'. Piso no usa este texto.
do $$
declare
  f regprocedure;
  n integer := 0;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace e on e.oid = p.pronamespace
     where e.nspname = 'app' and p.prokind = 'f'
       and (p.prosrc like '%Falta pedir el material%' or p.prosrc like '%Pide el material en su ficha (vale de material)%')
     order by 1
  loop
    execute replace(replace(pg_get_functiondef(f), 'Falta pedir el material', 'Falta elegir el material'),
                    'Pide el material en su ficha (vale de material)', 'Elige el material en su ficha');
    n := n + 1;
  end loop;
  if n = 0 then
    raise exception 'Ninguna función dice «Falta pedir el material»: revisa 1294';
  end if;
end $$;
