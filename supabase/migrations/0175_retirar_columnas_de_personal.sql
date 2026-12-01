-- Residentes aparte, parte 3: personal se queda solo con lo común. Las columnas propias de un
-- tipo ya viven en medicos_base / residentes (0171) y ninguna función, vista ni política las lee
-- (0173; lo comprueba la suite de base de datos). Las filas no se tocan: mismos ids.
--
-- Antes de retirarlas se vuelve a archivar la foto de cada fila (por si algo cambió entre 0171 y
-- esta migración) en privado.personal_columnas_retiradas, y se comprueba que cada médico de base
-- y cada residente tiene su fila propia. Idempotente: "if exists".
do $$
begin
  if exists (select from information_schema.columns
              where table_schema = 'public' and table_name = 'personal' and column_name = 'grado') then
    insert into privado.personal_columnas_retiradas (personal_id, tipo, columnas)
    select p.id, p.tipo,
           jsonb_strip_nulls(jsonb_build_object(
             'matricula', j ->> 'matricula', 'grado', j ->> 'grado', 'turno', j ->> 'turno',
             'orden_rol', j -> 'orden_rol', 'acceso_hasta', j ->> 'acceso_hasta'))
      from public.personal p cross join lateral (select to_jsonb(p) as j) x
    on conflict (personal_id) do update set columnas = excluded.columnas, archivado_en = now();
  end if;
end $$;

do $$
declare faltan text;
begin
  select string_agg(p.nombre_completo, ', ') into faltan
    from public.personal p
   where (p.tipo = 'medico_base' and not exists (select from public.medicos_base m where m.personal_id = p.id))
      or (p.tipo = 'residente' and not exists (select from public.residentes r where r.personal_id = p.id));
  if faltan is not null then
    raise exception 'Sin datos propios (no se retiran columnas): %', faltan;
  end if;
end $$;

alter table public.personal
  drop column if exists matricula,
  drop column if exists grado,
  drop column if exists turno,
  drop column if exists orden_rol,
  drop column if exists acceso_hasta;

-- El índice de la lista (0003) llevaba solo columnas comunes; se conserva.
