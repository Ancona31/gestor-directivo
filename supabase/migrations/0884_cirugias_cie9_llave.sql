-- Quirófano · Q2C: llave de las cirugías al catálogo CIE-9 (plan técnico §1.2).
--
-- Q0 (0850–0859) agrega a public.cirugias procedimiento_planeado_cie9 y
-- procedimiento_realizado_cie9 como texto sin llave; Q2C, que crea public.cat_cie9, les pone la
-- llave. Los dos paquetes se construyen en paralelo: si las columnas todavía no existen (rama de
-- Q2C sola), esta migración no hace nada; integradas, Q0 corre antes (0850 < 0884) y la llave
-- se crea. La prueba 880 comprueba que, si existe la columna, existe su llave.
do $$
declare
  v_columna text;
begin
  foreach v_columna in array array['procedimiento_planeado_cie9', 'procedimiento_realizado_cie9'] loop
    if exists (select from pg_attribute
                where attrelid = 'public.cirugias'::regclass and attname = v_columna
                  and not attisdropped)
       and not exists (select from pg_constraint
                        where conrelid = 'public.cirugias'::regclass
                          and conname = 'cirugias_' || v_columna || '_fkey') then
      execute format(
        'alter table public.cirugias add constraint %I foreign key (%I) references public.cat_cie9 (codigo)',
        'cirugias_' || v_columna || '_fkey', v_columna);
    end if;
  end loop;
end $$;
