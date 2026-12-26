-- 1388 · Material: el Excel del contrato se puede cotejar desde la app.
-- La API de Supabase carga `safeupdate` en cada conexión, que rechaza todo update sin where («UPDATE requires a WHERE
-- clause»). app.cotejar_excel_material (1277) traía tres, sobre su tabla temporal: «Así está bien» contestaba «No se pudo».
-- Se les pone `where true`; tocan las mismas filas. supabase/tests/1388_*.sql cuida que no vuelva a pasar en ninguna función.
do $$
declare
  f constant regprocedure := 'app.cotejar_excel_material(public.personal, public.contratos_material, jsonb, jsonb)';
  def text := pg_get_functiondef(f);
  final text;
begin
  -- Cada final tiene que estar una sola vez.
  foreach final in array array[
    '     set fx = app.fichas_material(r.descripcion);',
    $v$                  else 'cuadra' end;$v$,
    $v$         motivo = case when r.decision ->> 'decision' = 'fuera' then 'decision' end;$v$
  ] loop
    if (length(def) - length(replace(def, final, ''))) / length(final) <> 1 then
      raise exception '% cambió: revisa 1388 (%)', f, final;
    end if;
    def := replace(def, final, left(final, -1) || E'\n   where true;');
  end loop;
  execute def;
end $$;
