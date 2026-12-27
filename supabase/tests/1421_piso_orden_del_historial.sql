-- 1421 · El historial del paciente contesta lo mismo en cada carga: los laboratorios de una toma, quién la capturó, las
-- fotos, las valoraciones y la solicitud de un pendiente salen en un orden fijo aunque tengan la misma hora, sin importar
-- cómo los busque la base. Dos hospitales: cada uno ve lo suyo y el vecino no lo puede abrir.
begin;
\ir lib/dos_hospitales.sql

set local session_replication_role = replica;
do $$
declare
  h text;
  n int;
  t text;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.agregar(h, 'pendientes', '{"id": 2, "tipo": "vpo", "origen": "manual", "anterior_id": null, "estado": "resuelto", "cerrado_en": "now",
      "cerrado_por": 5, "cierre_decision": "hecho", "cierre_nota": null}');
    -- La toma 1 ya tiene un renglón de cada tabla, sin decir quién lo capturó.
    for n in 2..3 loop
      perform pg_temp.agregar(h, 'laboratorios', jsonb_build_object('id', n, 'clave_idempotencia', n, 'creatinina', n, 'capturado_por', n + 2));
      perform pg_temp.agregar(h, 'laboratorios_personalizados', jsonb_build_object('id', n, 'clave_idempotencia', n, 'nombre', 'Estudio ' || n, 'valor', n::text, 'capturado_por', n + 2));
      perform pg_temp.agregar(h, 'archivos', jsonb_build_object('id', n, 'tipo', 'estudio', 'bucket', 'evidencia', 'mime', 'image/jpeg', 'ruta', pg_temp.id_de(h) || '/estudio/2026/12/' || pg_temp.id_de(h, n) || '.jpg', 'subido_en', now(),
        'sha256', sha256((h || n)::bytea), 'recurso_tipo', 'estancia', 'anulado_en', null));
      perform pg_temp.agregar(h, 'adjuntos', jsonb_build_object('id', n, 'archivo_id', n, 'pendiente_id', 2, 'tipo', 'estudio', 'modalidad', 'rx', 'bateria_id', null));
      perform pg_temp.agregar(h, 'valoraciones', jsonb_build_object('id', n, 'clave_idempotencia', n, 'resultado', 'no_apto', 'nota', 'Nota ' || n));
      perform pg_temp.agregar(h, 'pendiente_resultados', jsonb_build_object('id', n, 'pendiente_id', 2, 'bateria_id', null, 'valoracion_id', n));
      perform pg_temp.agregar(h, 'pendiente_solicitudes', jsonb_build_object('id', n, 'pendiente_id', 2, 'folio', 90 + n, 'clave_idempotencia', n, 'deshecha_en', null,
        'contestada_en', case when n = 2 then now() end, 'contestada_por', case when n = 2 then 5 end));
    end loop;
  end loop;
end $$;
do $$
declare
  t text;
  r record;
begin
  -- Una misma hora para todo.
  foreach t in array array['laboratorios', 'laboratorios_personalizados'] loop
    execute format('update public.%I set tomado_en = now(), creado_en = now() where bateria_id::text ~ ''^[ab]{8}-''', t);
  end loop;
  -- Se reescriben del último al primero: quedan guardados al revés de como se capturaron.
  foreach t in array array['laboratorios', 'laboratorios_personalizados', 'adjuntos', 'archivos', 'valoraciones', 'pendiente_resultados', 'pendiente_solicitudes'] loop
    for r in execute format('select id from public.%I where id::text ~ ''^[ab]{8}-'' order by id desc', t) loop
      execute format('update public.%I set unidad_id = unidad_id where id = $1', t) using r.id;
    end loop;
  end loop;
end $$;
set local session_replication_role = origin;

-- Lo que llega de una estancia, en su orden: el número de cada id.
create function pg_temp.orden(h text) returns jsonb language plpgsql as $$
declare
  r jsonb := app.historial_de_estancia(pg_temp.id_de(h));
  toma jsonb := jsonb_path_query_first(r, '$.entradas[*] ? (@.clase == "toma")');
  p jsonb := jsonb_path_query_first(r, '$.entradas[*].renglon ? (@.tipo == "vpo")');
begin
  assert not r::text ~ case h when 'a' then 'b{8}-0000' else 'a{8}-0000' end, 'Trae algo del otro hospital';
  return jsonb_build_object(
    'fijos', (select jsonb_agg(right(x ->> 'id', 1)::int order by n) from jsonb_array_elements(toma -> 'fijos') with ordinality y (x, n)),
    'otros', (select jsonb_agg(right(x ->> 'id', 1)::int order by n) from jsonb_array_elements(toma -> 'otros') with ordinality y (x, n)),
    'por', toma -> 'por',
    'fotos', (select jsonb_agg(right(x ->> 'id', 1)::int order by n) from jsonb_array_elements(p -> 'fotos') with ordinality y (x, n)),
    'valoraciones', jsonb_path_query_array(p, '$.resultado.valoraciones[*].nota'),
    'folio', p #> '{resultado,solicitud,folio}');
end $$;
grant execute on function pg_temp.orden(text) to authenticated;

do $$
declare
  h text;
  plan text;
  v jsonb;
  debe jsonb;
  mal text := '';
begin
  foreach h in array array['a', 'b'] loop
    debe := jsonb_build_object('fijos', '[1, 2, 3]'::jsonb, 'otros', '[1, 2, 3]'::jsonb, 'fotos', '[2, 3]'::jsonb,
      'valoraciones', '["Nota 2", "Nota 3"]'::jsonb, 'folio', 92,
      'por', (select to_jsonb(p.nombre_completo) from public.personal p where p.id = pg_temp.id_de(h, 4)));
    perform pg_temp.entrar(h, 'residente');
    set local role authenticated;
    -- Con cada forma en que la base puede buscarlos; sin guardar el plan, para que cada cambio cuente.
    perform set_config('plan_cache_mode', 'force_custom_plan', true);
    foreach plan in array array['', 'enable_nestloop', 'enable_nestloop enable_indexscan enable_bitmapscan', 'enable_seqscan enable_bitmapscan', 'enable_seqscan enable_indexscan',
                                 'enable_nestloop enable_hashjoin', 'enable_hashjoin enable_mergejoin'] loop
      perform set_config(z, 'off', true) from regexp_split_to_table(plan, ' ') z where z <> '';
      v := pg_temp.orden(h);
      if v <> debe then
        mal := mal || format(E'\n  %s sin (%s): %s', h, plan, (select string_agg(k || ' ' || x::text, ', ') from jsonb_each(v) e (k, x) where x is distinct from debe -> k));
      end if;
      perform set_config(z, 'on', true) from regexp_split_to_table(plan, ' ') z where z <> '';
    end loop;
    reset role;
  end loop;
  assert mal = '', 'El orden cambia entre una carga y otra:' || mal;
end $$;

-- El vecino no lo abre.
do $$
declare v text;
begin
  perform pg_temp.entrar('b', 'residente');
  set local role authenticated;
  begin
    perform app.historial_de_estancia(pg_temp.id_de('a'));
    v := 'lo abrió';
  exception when no_data_found then v := null;
  end;
  reset role;
  assert v is null, 'El otro hospital ' || v;
end $$;
rollback;
