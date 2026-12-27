-- 1447 · Atención a pacientes, 8 de 8: los anuncios de la tele (docs/especificacion/atencion-a-pacientes.md §6).
--
--  · atencion_anuncios: los que escribe el jefe, con un dibujo o con una imagen suya. Borrar solo lo retira.
--  · configuracion_servicio.anuncio_del_dia: si sale el que se escribe solo («Quedan 6 de 20 turnos»). De fábrica, sí.
--  · Las imágenes, en el almacén privado «anuncios», carpeta de su servicio: las sube solo el servidor, ya rehechas; las lee el jefe mientras
--    un anuncio las use, y la tele, por su dirección.
--
-- Firmas:
--   app.fn_anuncio(p_id, p_nuevo jsonb, p_visto jsonb, p_clave) → jsonb [jefatura]. {contenido: {dibujo, titulo, texto, imagen}, sale,
--     retirado}, solo lo que cambia. Sin `p_visto` es nuevo, con el id que trae.
--   app.fn_anuncio_del_dia(p_sale, p_visto jsonb, p_clave) → jsonb [jefatura].
--   app.atencion_del_dia() (1432) agrega `anuncios` y `anuncio_del_dia`.
--   app.tele_de_turnos(p_hash, p_ip) (1432) agrega `anuncios`, los que salen (con `ruta`, dónde está su imagen: el servidor no la entrega), y `anuncio_del_dia`.

create table public.atencion_anuncios (
  id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  dibujo text not null check (dibujo in ('fecha', 'piso', 'reloj', 'papeles', 'aviso')),
  titulo text check (titulo = trim(titulo) and length(titulo) between 1 and 60),
  texto text check (texto = trim(texto) and length(texto) between 1 and 80),
  imagen uuid,
  sale boolean not null default true,
  retirado boolean not null default false,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  -- La imagen va sola: lo que diga ya lo trae.
  check ((imagen is null) = (titulo is not null) and (texto is null or titulo is not null))
);
create index atencion_anuncios_servicio on public.atencion_anuncios (servicio_id, creado_en desc) where not retirado;
create trigger tocar before update on public.atencion_anuncios for each row execute function app.tocar_fila();
alter table public.atencion_anuncios enable row level security;
alter table public.atencion_anuncios force row level security;
revoke all on public.atencion_anuncios from public, anon, authenticated;
grant select on public.atencion_anuncios to authenticated;
-- Para saber qué imágenes se usan antes de borrar las que sobran.
grant select (servicio_id, imagen, retirado, actualizado_en) on public.atencion_anuncios to service_role;
create policy atencion_anuncios_leer_jefe on public.atencion_anuncios for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
call auditoria.activar('public.atencion_anuncios');
comment on table public.atencion_anuncios is 'Los anuncios de la tele de turnos que escribe el jefe. Nunca llevan pacientes.';

create trigger en_vivo after insert or update on public.atencion_anuncios for each row execute function app.en_vivo_avisar('-');

alter table public.configuracion_servicio add column anuncio_del_dia boolean not null default true;
comment on column public.configuracion_servicio.anuncio_del_dia is 'Si sale en la tele el anuncio que se escribe solo: cuántos turnos quedan.';

-- ── Las imágenes ──────────────────────────────────────────────────────────────
create function app.ruta_de_anuncio(p_servicio uuid, p_imagen uuid) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select p_servicio::text || '/anuncio-' || p_imagen::text || '.jpg'
$$;

-- Para la política: es de un anuncio vigente del servicio de la sesión, y es su jefe.
create function app.puede_con_anuncio(p_ruta text) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  return coalesce(auth.uid() is not null and app.es_jefe()
    and exists (select from public.atencion_anuncios a where a.servicio_id = v_servicio and not a.retirado and p_ruta = app.ruta_de_anuncio(v_servicio, a.imagen)), false);
end $$;

create procedure app.configurar_almacenamiento_anuncios()
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then
    raise notice 'Storage no está disponible: el almacén de anuncios queda pendiente (llama a app.configurar_almacenamiento_anuncios() cuando exista)';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('anuncios', 'anuncios', false, 2097152, array['image/jpeg'])
  on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  drop policy if exists gestor_anuncios_leer on storage.objects;
  create policy gestor_anuncios_leer on storage.objects for select to authenticated
    using (bucket_id = 'anuncios' and split_part(name, '/', 1) = (select app.servicio_id())::text and app.puede_con_anuncio(name));
end $$;
call app.configurar_almacenamiento_anuncios();

-- ── El jefe ───────────────────────────────────────────────────────────────────
create function app.fn_anuncio(p_id uuid, p_nuevo jsonb, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_previo jsonb := app.guardado_repetido(p_clave, 'anuncio', jsonb_build_object('id', p_id, 'nuevo', p_nuevo, 'visto', p_visto));
  a public.atencion_anuncios;
  n public.atencion_anuncios;
  v_ahora jsonb;
  v_hay boolean;
  v_columnas constant jsonb := '{"contenido": ["dibujo", "titulo", "texto", "imagen"], "sale": ["sale"], "retirado": ["retirado"]}';
begin
  -- El dibujo, lo que dice y la imagen van juntos: uno sin los otros no es un anuncio.
  if p_id is null or jsonb_typeof(p_nuevo) is distinct from 'object' or p_nuevo = '{}'
     or exists (select from jsonb_object_keys(p_nuevo) k where not v_columnas ? k)
     or (p_nuevo ? 'contenido' and (jsonb_typeof(p_nuevo -> 'contenido') <> 'object'
         or array(select k from jsonb_object_keys(p_nuevo -> 'contenido') k order by k) <> '{dibujo,imagen,texto,titulo}')) then
    raise exception 'Falta el anuncio' using errcode = '22023';
  end if;
  -- De uno en uno por servicio: la cuenta de cuántos hay no se cruza.
  perform from public.configuracion_servicio c where c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id for update;
  select * into a from public.atencion_anuncios x where x.id = p_id and x.servicio_id = j.servicio_id for update;
  v_ahora := jsonb_build_object('contenido', jsonb_build_object('dibujo', a.dibujo, 'titulo', a.titulo, 'texto', a.texto, 'imagen', a.imagen),
                                'sale', a.sale, 'retirado', a.retirado);
  if v_previo is not null then
    perform app.revisar_repetido('public.atencion_anuncios', a.id, v_ahora, p_nuevo, v_columnas);
    return v_previo;
  end if;
  if (a.id is null) <> (p_visto is null) or (a.retirado and not p_nuevo ? 'retirado') then
    raise exception 'Ese anuncio ya no está' using errcode = 'P0002';
  end if;
  if a.id is not null and app.revisar_guardado('acceso', 'public.atencion_anuncios', a.id, p_visto, v_ahora, p_nuevo, v_columnas) = 'igual' then
    return app.guardado_listo(p_clave, jsonb_build_object('antes', v_ahora));
  end if;
  n := jsonb_populate_record(a, p_nuevo - 'contenido' || coalesce(p_nuevo -> 'contenido', '{}'));
  if n.imagen is not null and (n.imagen is distinct from a.imagen or a.retirado and not n.retirado) then
    if to_regclass('storage.objects') is null then
      raise exception 'Storage no está disponible' using errcode = '55000';
    end if;
    execute 'select exists (select from storage.objects o where o.bucket_id = ''anuncios'' and o.name = $1)' into v_hay using app.ruta_de_anuncio(j.servicio_id, n.imagen);
    if not v_hay then
      raise exception 'La imagen no se subió' using errcode = 'P0002';
    end if;
  end if;
  if (a.id is null or a.retirado and not n.retirado)
     and (select count(*) >= 20 from public.atencion_anuncios x where x.servicio_id = j.servicio_id and not x.retirado) then
    raise exception 'Ya hay 20 anuncios. Borra uno para agregar otro.' using errcode = 'P0001', hint = 'tope_anuncios';
  end if;
  begin
    if a.id is null then
      insert into public.atencion_anuncios (id, unidad_id, servicio_id, dibujo, titulo, texto, imagen, sale)
      values (p_id, j.unidad_id, j.servicio_id, n.dibujo, n.titulo, n.texto, n.imagen, coalesce(n.sale, true));
    else
      update public.atencion_anuncios x
         set dibujo = n.dibujo, titulo = n.titulo, texto = n.texto, imagen = n.imagen, sale = n.sale, retirado = n.retirado
       where x.id = a.id and x.servicio_id = j.servicio_id;
    end if;
  exception
    when check_violation or not_null_violation then
      raise exception 'Anuncio no válido' using errcode = '22023';
    when unique_violation then
      raise exception 'Ese anuncio ya no está' using errcode = 'P0002';
  end;
  return app.guardado_listo(p_clave, jsonb_build_object('antes', v_ahora));
end $$;
comment on function app.fn_anuncio(uuid, jsonb, jsonb, uuid) is
  'guardado: compara lo que se veía del anuncio (p_visto) con lo vigente; lo que dice, si sale y si se borró chocan cada uno por su lado. p_clave evita repetirlo.';

create function app.fn_anuncio_del_dia(p_sale boolean, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_nuevo jsonb := jsonb_build_object('sale', p_sale);
  v_previo jsonb := app.guardado_repetido(p_clave, 'anuncio_del_dia', jsonb_build_object('nuevo', v_nuevo, 'visto', p_visto));
  v_ahora jsonb;
  v_columnas constant jsonb := '{"sale": ["anuncio_del_dia"]}';
begin
  if p_sale is null then
    raise exception 'Falta si sale' using errcode = '22023';
  end if;
  select jsonb_build_object('sale', c.anuncio_del_dia) into v_ahora
    from public.configuracion_servicio c where c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id for update;
  if not found then
    raise exception 'El servicio no tiene configuración' using errcode = 'P0002';
  end if;
  if v_previo is not null then
    perform app.revisar_repetido('public.configuracion_servicio', j.servicio_id, v_ahora, v_nuevo, v_columnas);
    return v_previo;
  end if;
  if app.revisar_guardado('acceso', 'public.configuracion_servicio', j.servicio_id, p_visto, v_ahora, v_nuevo, v_columnas) <> 'igual' then
    update public.configuracion_servicio c set anuncio_del_dia = p_sale where c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('antes', v_ahora));
end $$;

comment on function app.fn_anuncio_del_dia(boolean, jsonb, uuid) is 'guardado: compara si salía (p_visto) con lo vigente.';

-- ── La tele ───────────────────────────────────────────────────────────────────
-- Lo que se le agrega a lo que ya leen la tele y el jefe (1432), y al aviso en vivo.
do $$
declare
  f record;
  v text;
begin
  for f in select * from (values
    ('app.tele_de_turnos(bytea, text)', $x$'estado', 'abierta',$x$, $x$'estado', 'abierta',
    'anuncio_del_dia', (select c.anuncio_del_dia from public.configuracion_servicio c where c.servicio_id = e.servicio_id),
    'anuncios', (select coalesce(jsonb_agg(jsonb_build_object('dibujo', a.dibujo, 'titulo', a.titulo, 'texto', a.texto, 'imagen', a.imagen,
                                                                    'ruta', app.ruta_de_anuncio(a.servicio_id, a.imagen)) order by a.creado_en desc, a.id), '[]')
                   from public.atencion_anuncios a where a.servicio_id = e.servicio_id and a.sale and not a.retirado),$x$),
    ('app.atencion_del_dia()', $x$    'casa', (select$x$, $x$    'anuncio_del_dia', (select c.anuncio_del_dia from public.configuracion_servicio c where c.servicio_id = j.servicio_id),
    'anuncios', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'dibujo', a.dibujo, 'titulo', a.titulo, 'texto', a.texto, 'imagen', a.imagen, 'sale', a.sale)
                                           order by a.creado_en desc, a.id), '[]')
                   from public.atencion_anuncios a where a.servicio_id = j.servicio_id and not a.retirado),
    'casa', (select$x$),
    ('app.en_vivo_version()', $x$from public.atencion_comprobantes x
      where x.servicio_id = v_servicio)$x$, $x$from public.atencion_comprobantes x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.atencion_anuncios x
      where x.servicio_id = v_servicio)$x$)) t(firma, antes, ahora)
  loop
    v := pg_get_functiondef(f.firma::regprocedure);
    if length(v) - length(replace(v, f.antes, '')) <> length(f.antes) then
      raise exception '% ya no es la que se esperaba', f.firma;
    end if;
    execute replace(v, f.antes, f.ahora);
  end loop;
end $$;

-- ── Permisos ──────────────────────────────────────────────────────────────────
revoke all on function app.ruta_de_anuncio(uuid, uuid), app.puede_con_anuncio(text), app.fn_anuncio(uuid, jsonb, jsonb, uuid),
  app.fn_anuncio_del_dia(boolean, jsonb, uuid) from public, anon, authenticated, service_role;
revoke all on procedure app.configurar_almacenamiento_anuncios() from public, anon, authenticated, service_role;
grant execute on function app.puede_con_anuncio(text), app.fn_anuncio(uuid, jsonb, jsonb, uuid), app.fn_anuncio_del_dia(boolean, jsonb, uuid) to authenticated;
