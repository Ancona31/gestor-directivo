-- 0410 · Papel del censo impreso (j1, 3 dic): carta, A4 u oficio.
--
-- El diálogo de impresión de Chromium (Chrome, Edge, Brave) no toma el tamaño del PDF: usa el de la
-- impresora o el último elegido. Con «A4» en el diálogo y carta en la bandeja la hoja salió corrida
-- y cortada (foto del jefe). El PDF se genera ahora en el papel elegido, al tamaño exacto, y el
-- modal avisa qué dejar en el diálogo. El jefe fija el papel del servicio junto con estilo, color
-- y tamaño (0360); cada quien puede cambiarlo y se recuerda como lo demás.
--
-- Solo amplía la forma válida de lo guardado: una cuarta llave OPCIONAL `papel` de una lista
-- cerrada. Sin `papel` vale carta (lo guardado antes de 0410 y lo de fábrica no cambian: la app
-- no guarda `papel` cuando es carta). Nada más cambia: mismas funciones, mismos permisos, el
-- servicio y la persona siguen saliendo de la sesión.
create or replace function app.impreso_censo_valido(p jsonb) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case
    when p is null then true
    when jsonb_typeof(p) <> 'object' then false
    else coalesce(
      not exists (select from jsonb_object_keys(p) k
                   where k not in ('estilo', 'color', 'tamano', 'papel'))
      and p ->> 'estilo' in ('banda', 'barra', 'tinta')
      and p ->> 'color' in ('color', 'grises')
      and p ->> 'tamano' in ('compacto', 'normal', 'grande')
      and (not p ? 'papel' or p ->> 'papel' in ('carta', 'a4', 'oficio')), false)
  end
$$;
revoke all on function app.impreso_censo_valido(jsonb) from public, anon;
grant execute on function app.impreso_censo_valido(jsonb) to authenticated, service_role;

comment on column public.vistas_de_censo.impreso is
  'Último estilo, color, tamaño y papel del censo impreso de la persona (0360, 0410); null = como la jefatura.';
