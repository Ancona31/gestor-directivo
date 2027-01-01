-- 1533 · Un archivo clínico se lee solo por el servidor de la app: abre el archivo con la sesión (app.fn_abrir_archivo, que comprueba el
-- permiso y lo anota en la bitácora) y firma una dirección de pocos segundos (src/lib/servidor/privilegiado/lectura-de-archivos.ts).
-- Ninguna sesión lee de Storage en evidencia, snapshots, temporal ni respaldos. Subir sigue igual: solo la ruta que se reservó.

-- Igual que en la 0018, sin la política de lectura. Idempotente.
create or replace procedure app.configurar_almacenamiento()
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare b text;
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then
    raise notice 'Storage no está disponible: buckets y políticas de archivos pendientes (llama a app.configurar_almacenamiento() cuando exista)';
    return;
  end if;

  foreach b in array array['evidencia', 'snapshots', 'temporal', 'respaldos'] loop
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    select b, b, false, app.limite_bytes_bucket(b),
           array(select distinct m
                   from unnest(enum_range(null::public.tipo_archivo)) t,
                        unnest(app.mimes_de_tipo_archivo(t)) m
                  where app.bucket_de_tipo_archivo(t) = b order by 1)
    on conflict (id) do update
      set public = false, file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end loop;

  drop policy if exists gestor_archivos_leer on storage.objects;
  drop policy if exists gestor_archivos_subir on storage.objects;
  create policy gestor_archivos_subir on storage.objects for insert to authenticated
    with check (bucket_id in ('evidencia', 'snapshots', 'temporal', 'respaldos')
                and app.puede_subir_objeto(bucket_id, name));
end $$;

call app.configurar_almacenamiento();
