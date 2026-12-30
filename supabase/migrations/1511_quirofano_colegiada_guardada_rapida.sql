-- 1511 · Abrir la copia de una colegiada tarda lo mismo la primera vez que la décima (pedido 2026-12-30-144). Contesta igual.
--
-- «completas» se guarda comprimida. La función la leía del renglón por cada cirugía y, desde la sexta llamada de cada conexión
-- (el plan genérico), la descomprimía entera cada vez. Ahora se abre una sola vez.
do $$
declare
  f regprocedure := 'app.colegiada_guardada(uuid)';
  def text := pg_get_functiondef(f);
  x record;
begin
  if (length(def) - length(replace(def, 'g.completas ->', ''))) / length('g.completas ->') <> 2 then
    raise exception '1511: % cambió', f;
  end if;
  def := replace(def, 'g.completas ->', 'v_completas ->');
  for x in select * from (values
    (E'  l jsonb;\nbegin', E'  l jsonb;\n  v_completas jsonb;\nbegin'),
    (E'  l := g.contenido -> ''lectura'';\n',
     E'  l := g.contenido -> ''lectura'';\n  v_completas := g.completas || ''{}''::jsonb;  -- 1511: asignarla sola la deja comprimida.\n')) v (antes, despues) loop
    if (length(def) - length(replace(def, x.antes, ''))) / length(x.antes) <> 1 then
      raise exception '1511: % cambió: %', f, x.antes;
    end if;
    def := replace(def, x.antes, x.despues);
  end loop;
  execute def;
end $$;
