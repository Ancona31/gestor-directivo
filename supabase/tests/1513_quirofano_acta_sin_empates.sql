-- 1513 · El acta sale siempre en el mismo orden: lo que empata lo decide su id, sin importar cómo se guardó.
-- Con dos hospitales (lib/quirofano_dos_personas.sql). Todo ficticio.
begin;
\ir lib/quirofano_dos_personas.sql
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ciclo-' || h), pg_temp.k('u' || h), pg_temp.k('s' || h),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('u' || h) and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from unnest(array['a', 'b']) h cross join lateral (select app.lunes_de(pg_temp.dia('u' || h)) l) x;

-- Siete subidas en el mismo instante, guardadas del id mayor al menor, en cada hospital.
insert into public.colegiada_pendientes (id, unidad_id, servicio_id, servicio_hospital_id, anotada_por, paciente_nombre, nss, agregado, edad,
                                         diagnostico_cie10, procedimiento_cie9, procedimiento_texto, cirujano_nombre, duracion_min)
  select ('00000000-0000-0000-0000-' || lpad((151300 + case h when 'a' then n else n + 100 end)::text, 12, '0'))::uuid, u.unidad_id, u.id, s.id,
         pg_temp.k(case h when 'a' then 'p-ana' else 'p-carla' end), 'Empate Ficticio', '980151300' || n, '1M1990OR', 40, 'S72.0', '79.35',
         h || n, 'Alguien', 60
    from unnest(array['a', 'b']) h join public.servicios u on u.id = pg_temp.k('s' || h)
    join public.servicios_hospital s on s.unidad_id = u.unidad_id and s.servicio_argus_id = u.id
   cross join generate_series(7, 1, -1) n;
create function pg_temp.fuera(h text) returns text language sql security definer as $$
  select string_agg(x ->> 'complemento', ' ' order by a, o)
    from jsonb_array_elements(app.mesa_acta_contenido(pg_temp.k('u' || h), pg_temp.k('ciclo-' || h), '1') -> 'fuera') with ordinality s (j, a)
   cross join jsonb_array_elements(j -> 'lista') with ordinality y (x, o) $$;
do $$
declare v text;
begin
  assert pg_temp.fuera('a') = 'a1 a2 a3 a4 a5 a6 a7', pg_temp.fuera('a');
  -- Cambiados de lugar en la tabla, el acta no cambia; y cada hospital lee solo lo suyo.
  update public.colegiada_pendientes set cirujano_nombre = 'Otra' where unidad_id = pg_temp.k('ua') and procedimiento_texto in ('a1', 'a4');
  assert pg_temp.fuera('a') = 'a1 a2 a3 a4 a5 a6 a7', pg_temp.fuera('a');
  assert pg_temp.fuera('b') = 'b1 b2 b3 b4 b5 b6 b7', pg_temp.fuera('b');
  -- Ninguna lista del acta se queda sin desempate.
  select string_agg(p.proname || ': ' || m[1], ' / ') into v
    from pg_proc p cross join lateral regexp_matches(p.prosrc, 'order by ([^;]*?)\)', 'g') m
   where p.oid in ('app.mesa_acta_contenido'::regproc, 'app.mesa_acta_contenido_1175'::regproc)
     and m[1] !~ '(\mid|,id\}''|personal_id|servicio_hospital_id|\.sh|t\.turno)\s*$' and m[1] !~ 'coalesce\([^)]*$';
  assert v is null, v;
end $$;
rollback;
