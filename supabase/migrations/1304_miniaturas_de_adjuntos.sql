-- 1304 · Miniaturas de las fotos adjuntas: se ven al momento, sin bajar la imagen completa.
-- Origen: decisión del 23-dic-2026 (docs/decisiones/2026-11-30-entrevista-2.md): la lista de estudios enseña
-- miniaturas, y ver una se registra como acción propia, «miniatura». «ver» sigue siendo abrir la imagen completa.
--
--  · public.miniaturas_de_adjuntos: una por foto (320 px, WebP de 14 KB a lo mucho), hecha por el servidor al
--    confirmar la subida. Sin `contenido`: se intentó y la foto no se deja leer; no se vuelve a intentar. Va aparte
--    de los adjuntos y no cuenta para su tope de archivos.
--  · app.fn_ver_miniaturas(ids): las que la sesión puede ver, cada una con su lectura en la bitácora. Es el único
--    camino: la tabla no se lee directo, para que nadie vea una sin dejar registro. `falta` dice cuáles son de
--    fotos de antes, para hacérselas.
--  · app.fn_guardar_miniatura(…): solo el servidor (clave de servicio). La unidad y el servicio salen del adjunto.
--
-- Sin disparador «en vivo»: hacer la miniatura de una foto vieja no es un cambio del paciente y no debe mover la
-- huella de las pantallas (0701). La de una foto nueva se guarda antes de confirmarla, que es lo que avisa.

alter type auditoria.accion_lectura add value if not exists 'miniatura';

-- Llave compuesta para que la miniatura sea siempre del mismo servicio que su adjunto.
alter table public.adjuntos add constraint adjuntos_archivo_servicio_unico unique (archivo_id, servicio_id);

create table public.miniaturas_de_adjuntos (
  archivo_id uuid primary key,
  unidad_id uuid not null,
  servicio_id uuid not null,
  contenido bytea,
  mime text not null default 'image/webp' check (mime = 'image/webp'),
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (archivo_id, servicio_id) references public.adjuntos (archivo_id, servicio_id),
  constraint miniatura_ligera check (length(contenido) between 1 and 14336)
);
create index miniaturas_servicio on public.miniaturas_de_adjuntos (servicio_id);

alter table public.miniaturas_de_adjuntos enable row level security;
alter table public.miniaturas_de_adjuntos force row level security;
revoke all on public.miniaturas_de_adjuntos from public, anon, authenticated, service_role;
-- La visibilidad del adjunto, por si algún día se diera permiso de leerla: mismo servicio, jefe o personal, y con
-- su archivo vivo.
create policy miniaturas_leer on public.miniaturas_de_adjuntos for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal')
         and exists (select from public.archivos a
                      where a.id = archivo_id and a.servicio_id = (select app.servicio_id())
                        and a.subido_en is not null and a.anulado_en is null));
-- La imagen no va a la bitácora: solo que se hizo.
call auditoria.activar('public.miniaturas_de_adjuntos', '{contenido}', '{archivo_id}');

create function app.fn_ver_miniaturas(p_archivos uuid[])
returns table (archivo_id uuid, mime text, contenido text, falta boolean)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  r record;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if cardinality(p_archivos) > 24 then
    raise exception 'Demasiadas miniaturas en una petición' using errcode = '22023';
  end if;
  for r in
    select a.id, m.mime, m.contenido, m.archivo_id is null as falta
      from public.adjuntos j
      join public.archivos a on a.id = j.archivo_id and a.servicio_id = v_servicio
      left join public.miniaturas_de_adjuntos m on m.archivo_id = a.id and m.servicio_id = v_servicio
     where j.servicio_id = v_servicio and j.archivo_id = any (p_archivos)
       and a.mime like 'image/%' and a.subido_en is not null and a.anulado_en is null
       and app.puede_leer_objeto(a.bucket, a.ruta)
  loop
    if r.contenido is not null then
      perform app.registrar_lectura('archivo', r.id, 'miniatura');
    end if;
    archivo_id := r.id;
    mime := r.mime;
    contenido := translate(encode(r.contenido, 'base64'), E'\n', '');
    falta := r.falta;
    return next;
  end loop;
end $$;

create function app.fn_guardar_miniatura(p_archivo uuid, p_contenido bytea)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into public.miniaturas_de_adjuntos (archivo_id, unidad_id, servicio_id, contenido)
  select j.archivo_id, j.unidad_id, j.servicio_id, p_contenido
    from public.adjuntos j
    join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
   where j.archivo_id = p_archivo and a.mime like 'image/%' and a.anulado_en is null
  on conflict (archivo_id) do nothing;
end $$;

revoke all on function app.fn_ver_miniaturas(uuid[]) from public, anon, authenticated, service_role;
revoke all on function app.fn_guardar_miniatura(uuid, bytea) from public, anon, authenticated, service_role;
grant execute on function app.fn_ver_miniaturas(uuid[]) to authenticated;
grant execute on function app.fn_guardar_miniatura(uuid, bytea) to service_role;
