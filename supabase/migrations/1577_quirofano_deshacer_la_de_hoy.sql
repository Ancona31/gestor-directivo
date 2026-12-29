-- 1577 · Quirófano: una cirugía recién programada para hoy se puede deshacer, solo mientras sale el aviso.
--
--  · app.recien_puesta: es un «Deshacer» de quien la acaba de programar, nadie le cambió el lugar después y pasaron menos
--    de 30 segundos (el aviso dura 5; lo demás es para una red lenta).
--  · app.fn_ms_desprogramar y app.fn_mesa_liberar la aceptan. Lo demás de hoy sigue igual: no se desprograma, se suspende.
create function app.recien_puesta(p public.programaciones_quirofano, p_quien uuid, p_deshacer jsonb) returns boolean
language sql volatile set search_path = pg_catalog, public, pg_temp as $$
  select p_deshacer is not null and p.liberada_en is null and p.programada_por = p_quien and p.colocada_por = p_quien
     and p.colocada_en = p.creado_en and p.creado_en > clock_timestamp() - interval '30 seconds' $$;
revoke all on function app.recien_puesta(public.programaciones_quirofano, uuid, jsonb) from public;

do $$
declare
  f text;
  def text;
  v_antes constant text := 'if p.fecha <= app.hoy_de_la_unidad(v_unidad) then';
begin
  foreach f in array array['app.fn_ms_desprogramar(uuid, integer, jsonb, uuid, jsonb)', 'app.fn_mesa_liberar(uuid, integer, jsonb, uuid, jsonb)'] loop
    def := pg_get_functiondef(f::regprocedure);
    if (length(def) - length(replace(def, v_antes, ''))) / length(v_antes) <> 1 then
      raise exception '1577: % cambió', f;
    end if;
    execute replace(def, v_antes,
      'if p.fecha <= app.hoy_de_la_unidad(v_unidad) and not app.recien_puesta(p, v_quien, p_deshacer) then  -- 1577');
  end loop;
end $$;
