-- 1485 · Material: claves propias del servicio.
-- Pedido 130 (Ángel, 29-dic): «en catalogo de claves se puede añadir, clave personalizada, donde se agrege la clave especial y la
-- descripcion del componente». La agrega solo la jefatura (jefe o suplente), queda marcada como propia del servicio y los demás
-- ya la pueden pedir. No puede haber dos claves para la misma pieza.
--
--  · Vive en su tabla, con su servicio: otro hospital, u otro servicio del mismo, no la ve ni la puede pedir. El catálogo nacional
--    sigue igual y común a todos.
--  · app.catalogo_material(servicio) junta las dos: el nacional y lo propio de ESE servicio. Buscar, pedir, los sistemas, los
--    juegos y lo usado leen de ahí. Los contratos siguen solo con el nacional: no se tocan.
--  · Las tablas que apuntaban al nacional con una llave revisan ahora que la clave esté en el catálogo de su servicio.
--  · «Ya no ofrecerla» es ocultarla, como cualquier otra clave (claves_material.oculta): lo ya pedido se conserva.

-- ── 1. La tabla ──────────────────────────────────────────────────────────────────────────────────
-- Cómo queda escrita una clave: diez dígitos, como la nacional; cualquier otra, en mayúsculas y sin espacios de más.
create function app.clave_de_material(t text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case when x !~ '[^0-9.\s-]' and app.clave_material_canonica(x) is not null then app.clave_material_canonica(x)
              else nullif(upper(btrim(regexp_replace(x, '\s+', ' ', 'g'))), '') end
    from (select coalesce(t, '') as x) y
$$;
-- Para comparar: «ort 001» y «ORT-001» son la misma.
create function app.clave_material_comparable(t text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select upper(regexp_replace(coalesce(t, ''), '[^A-Za-z0-9]', '', 'g'))
$$;
revoke all on function app.clave_de_material(text), app.clave_material_comparable(text)
  from public, anon, authenticated, service_role;
-- La usa una columna generada.
grant execute on function app.clave_material_comparable(text) to authenticated, service_role;

create table public.claves_material_propias (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  clave text not null check (clave ~ '^[A-Z0-9][A-Z0-9 ./-]{0,18}[A-Z0-9]$'),
  comparable text generated always as (app.clave_material_comparable(clave)) stored,
  descripcion text not null check (length(descripcion) between 4 and 200 and descripcion = btrim(descripcion)),
  texto_nombre text generated always as (app.texto_material(descripcion)) stored,
  -- Se encuentra por su clave, con guion o sin él.
  texto_otros text generated always as (app.texto_material(clave, array[app.clave_material_comparable(clave)])) stored,
  -- «Deshacer» recién agregada: solo si nadie la usó.
  retirada_en timestamptz,
  retirada_por uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid not null,
  check ((retirada_en is null) = (retirada_por is null)),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (retirada_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.claves_material_propias is
  'Material (1485): claves que agregó la jefatura de un servicio porque no están en el catálogo nacional. Solo las ve y las pide ese servicio.';
create unique index claves_material_propias_una on public.claves_material_propias (servicio_id, comparable)
  where retirada_en is null;
create trigger tocar before update on public.claves_material_propias
  for each row execute function app.tocar_fila();
alter table public.claves_material_propias enable row level security;
alter table public.claves_material_propias force row level security;
revoke all on public.claves_material_propias from public, anon, authenticated, service_role;
grant select on public.claves_material_propias to authenticated;
create policy claves_material_propias_leer on public.claves_material_propias for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
call auditoria.activar('public.claves_material_propias', '{version}');

-- ── 2. El catálogo de un servicio: el nacional y lo suyo ─────────────────────────────────────────
-- Sin `set search_path`, para que Postgres la abra dentro de cada consulta y siga usando los índices. Nadie la llama desde fuera:
-- el servicio se lo da cada función, que lo saca de la sesión. Si el nacional llega a traer una clave propia, cuenta la nacional.
create function app.catalogo_material(p_servicio uuid) returns setof public.claves_material_nacional
language sql stable as $$
  select n.* from public.claves_material_nacional n
  union all
  select (jsonb_populate_record(null::public.claves_material_nacional, jsonb_build_object(
           'clave', p.clave, 'seccion', 'Propias del servicio', 'categoria', 'Propias del servicio',
           'descripcion', p.descripcion, 'descripcion_completa', p.descripcion, 'nombre_corto', p.descripcion,
           'otros_nombres', '[]'::jsonb, 'por_revisar', false, 'texto_nombre', p.texto_nombre, 'texto_otros', p.texto_otros,
           'texto_descripcion', p.texto_nombre, 'texto_seccion', 'propias del servicio',
           'clave_digitos', regexp_replace(p.clave, '[^0-9]', '', 'g')))).*
    from public.claves_material_propias p
   where p.servicio_id = p_servicio and p.retirada_en is null
     and not exists (select from public.claves_material_nacional n where n.clave = p.clave)
$$;
revoke all on function app.catalogo_material(uuid) from public, anon, authenticated, service_role;

-- La clave tiene que estar en el catálogo de ese servicio. La propia queda apartada: no se retira mientras se usa.
create function app.clave_en_catalogo() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.clave is null or exists (select from public.claves_material_nacional n where n.clave = new.clave) then
    return new;
  end if;
  perform from public.claves_material_propias p
    where p.servicio_id = new.servicio_id and p.clave = new.clave and p.retirada_en is null for share;
  if not found then
    raise exception 'Esa clave no está en el catálogo' using errcode = '23503', hint = 'material';
  end if;
  return new;
end $$;
revoke all on function app.clave_en_catalogo() from public, anon, authenticated, service_role;

do $$
declare
  t text;
begin
  foreach t in array array['claves_material', 'juego_claves', 'sistema_renglones', 'solicitud_material_renglones',
                           'solicitud_material_claves', 'material_usado_renglones'] loop
    execute format('alter table public.%I drop constraint %I', t, t || '_clave_fkey');
    execute format('create trigger clave_en_catalogo before insert or update of clave, servicio_id on public.%I
                      for each row execute function app.clave_en_catalogo()', t);
  end loop;
end $$;

-- ── 3. Lo que leía el nacional lee el catálogo del servicio ──────────────────────────────────────
-- Se cambia solo ese renglón de cada función vigente; si alguna ya no es como se esperaba, la migración se detiene.
do $$
declare
  c record;
  v_def text;
  v_veces integer;
begin
  -- El buscador lleva «set pg_trgm.word_similarity_threshold»: sin superusuario (Supabase alojado), recrearlo exige que pg_trgm
  -- ya esté cargado en la sesión (igual que 0989 y 1267).
  execute format('select %I.word_similarity(%L, %L)',
                 (select n.nspname from pg_extension x join pg_namespace n on n.oid = x.extnamespace
                   where x.extname = 'pg_trgm'), 'a', 'a');
  for c in select * from (values
      ('app.buscar_claves_material(text,text,integer)', 'public.claves_material_nacional n', 'app.catalogo_material(l.servicio) n', 1),
      ('app.categorias_claves_material()', 'public.claves_material_nacional n', 'app.catalogo_material(l.servicio) n', 1),
      ('app.categorias_claves_material()', '''Placas'', ''Tornillos', '''Propias del servicio'', ''Placas'', ''Tornillos', 1),
      ('app.clave_material(text)', 'from public.claves_material_nacional n', 'from app.catalogo_material(l.servicio) n', 1),
      ('app.clave_material(text)', 'app.clave_material_canonica(', 'app.clave_de_material(', 1),
      ('app.material_nombre_de(uuid,text)', 'public.claves_material_nacional c', 'app.catalogo_material(p_servicio) c', 1),
      ('app.material_opciones_validas(uuid,uuid,jsonb)', 'public.claves_material_nacional c', 'app.catalogo_material(p_servicio) c', 1),
      ('app.material_opciones_validas(uuid,uuid,jsonb)', 'app.clave_material_canonica(', 'app.clave_de_material(', 1),
      ('app.sistema_material(uuid)', 'public.claves_material_nacional jn', 'app.catalogo_material(l.servicio) jn', 1),
      ('app.sistema_material(uuid)', 'public.claves_material_nacional n', 'app.catalogo_material(l.servicio) n', 1),
      ('app.sistemas_material(text,text)', 'public.claves_material_nacional n', 'app.catalogo_material(l.servicio) n', 2),
      ('app.juegos_material()', 'public.claves_material_nacional n', 'app.catalogo_material(l.servicio) n', 1),
      ('app.guardar_juego_material(uuid,text,text[],integer)', 'public.claves_material_nacional n', 'app.catalogo_material(v_servicio) n', 1),
      ('app.guardar_juego_material(uuid,text,text[],integer)', 'app.clave_material_canonica(', 'app.clave_de_material(', 1),
      ('app.guardar_sistema_material(uuid,text,text,text,jsonb,text[],integer)', 'public.claves_material_nacional n', 'app.catalogo_material(v_servicio) n', 1),
      ('app.guardar_sistema_material(uuid,text,text,text,jsonb,text[],integer)', 'app.clave_material_canonica(', 'app.clave_de_material(', 1),
      ('app.mezclar_renglones_material(jsonb,jsonb,jsonb,boolean,boolean)', 'app.clave_material_canonica(', 'app.clave_de_material(', 1),
      ('app.fn_editar_clave_material(text,text,text[],boolean,integer,jsonb,uuid)', 'from public.claves_material_nacional x', 'from app.catalogo_material(j.servicio_id) x', 1),
      ('app.fn_editar_clave_material(text,text,text[],boolean,integer,jsonb,uuid)', 'app.clave_material_canonica(', 'app.clave_de_material(', 1),
      ('app.guardar_clave_material(text,text,text[],boolean,integer)', 'from public.claves_material_nacional x', 'from app.catalogo_material(v_servicio) x', 2),
      ('app.guardar_clave_material(text,text,text[],boolean,integer)', 'app.clave_material_canonica(', 'app.clave_de_material(', 1),
      ('app.material_usado_de(uuid)', 'public.claves_material_nacional n', 'app.catalogo_material(v_servicio) n', 2),
      ('app.fn_guardar_material_usado(uuid,jsonb,integer,uuid,jsonb)', 'from public.claves_material_nacional y', 'from app.catalogo_material(v_servicio) y', 1),
      ('app.fn_guardar_material_usado(uuid,jsonb,integer,uuid,jsonb)', 'app.clave_material_canonica(', 'app.clave_de_material(', 1)
    ) x (funcion, antes, ahora, veces)
  loop
    v_def := pg_get_functiondef(c.funcion::regprocedure);
    v_veces := (length(v_def) - length(replace(v_def, c.antes, ''))) / length(c.antes);
    if v_veces <> c.veces then
      raise exception '% trae % veces «%», se esperaban %', c.funcion, v_veces, c.antes, c.veces;
    end if;
    execute replace(v_def, c.antes, c.ahora);
  end loop;
end $$;

-- ── 4. Agregar ───────────────────────────────────────────────────────────────────────────────────
-- Lo que ya hay y se parece. «clave»: esa clave ya existe. «misma»: la descripción dice lo mismo. Con cualquiera de esas dos no
-- se agrega. «parecida»: comparte casi todas sus palabras, o su clave cambia en un dígito; se enseña y se decide. Cuenta también
-- lo que el servicio dejó de ofrecer.
create function app.parecidas_a_clave_material(p_servicio uuid, p_clave text, p_descripcion text)
returns table (clave text, nombre text, propia boolean, oculta boolean, motivo text)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with nueva as materialized (
    select app.clave_material_comparable(p_clave) as clave, x.f, array(select ' ' || replace(u, '.', 'p') from unnest(x.f) u) as inicios
      from (select app.fichas_material(p_descripcion) as f) x
  ), hay as materialized (
    select c.clave, coalesce(m.nombre_corto, c.nombre_corto) as nombre, c.categoria = 'Propias del servicio' as propia,
           coalesce(m.oculta, false) as oculta, app.clave_material_comparable(c.clave) as comparable,
           x.nombres, w.clave as nueva, w.f
      from app.catalogo_material(p_servicio) c
      cross join nueva w
      left join public.claves_material m on m.servicio_id = p_servicio and m.clave = c.clave
      cross join lateral (
        select array[coalesce(m.nombre_corto, c.nombre_corto)] || coalesce(m.otros_nombres, c.otros_nombres) as nombres) x
     where app.clave_material_comparable(c.clave) = w.clave
        or c.excluida_en is null
           and (app.un_digito_material(c.clave, p_clave)
                -- Solo se comparan a fondo los que traen al menos dos de sus palabras: comparar los 548 tarda segundos.
                or (select count(*) from unnest(w.inicios) i
                     where position(i in ' ' || coalesce(m.texto_nombre, c.texto_nombre) || ' ' || coalesce(m.texto_otros, c.texto_otros)) > 0)
                   >= least(2, greatest(cardinality(w.f), 1)))
  ), puntos as (
    select h.*, h.nueva <> '' and h.comparable = h.nueva as igual,
           q.misma, q.comunes, q.puntos
      from hay h
      cross join lateral (
        select coalesce(bool_or(g.g = h.f), false) as misma, max(z.n) as comunes,
               max(0.6 * z.n / greatest(cardinality(g.g), 1) + 0.4 * z.n / greatest(cardinality(h.f), 1)) as puntos
          from (select app.fichas_material(t) as g from unnest(h.nombres) t) g
          cross join lateral (select count(*) as n from unnest(g.g) u where u = any (h.f)) z
         where cardinality(g.g) > 0) q
  ), dichas as (
    select p.*, case when p.igual then 'clave' when p.misma then 'misma'
                     when p.comunes >= 2 and p.puntos >= 0.7 or app.un_digito_material(p.comparable, p.nueva) then 'parecida' end as motivo
      from puntos p
  )
  select d.clave, d.nombre, d.propia, d.oculta, d.motivo
    from dichas d
   where d.motivo is not null
   order by array_position(array['clave', 'misma', 'parecida'], d.motivo), d.puntos desc nulls last, d.clave
   limit 3
$$;
revoke all on function app.parecidas_a_clave_material(uuid, text, text) from public, anon, authenticated, service_role;

/* Mientras se escribe. Solo la jefatura. */
create function app.claves_parecidas_material(p_clave text, p_descripcion text)
returns table (clave text, nombre text, propia boolean, oculta boolean, motivo text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
begin
  return query select * from app.parecidas_a_clave_material(j.servicio_id, left(p_clave, 40), left(p_descripcion, 300));
end $$;

/* p_vistas: las parecidas que se enseñaron y se dijo que son otra pieza. */
create function app.fn_agregar_clave_propia(p_clave text, p_descripcion text, p_vistas text[] default '{}', p_guardado uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_clave text := app.clave_de_material(p_clave);
  v_descripcion text := app.renglon_de_texto(p_descripcion);
  r jsonb;
  x record;
begin
  r := app.guardado_repetido(p_guardado, 'clave_propia', jsonb_build_object('clave', p_clave, 'descripcion', p_descripcion));
  if r is not null then
    return r;
  end if;
  if v_clave is null or v_clave !~ '^[A-Z0-9][A-Z0-9 ./-]{0,18}[A-Z0-9]$' then
    raise exception 'La clave lleva de 2 a 20 letras o números' using errcode = '22023', hint = 'clave';
  end if;
  if v_descripcion is null or length(v_descripcion) not between 4 and 200 then
    raise exception 'La descripción lleva de 4 a 200 letras' using errcode = '22023', hint = 'descripcion';
  end if;
  -- Dos agregando lo mismo a la vez: la segunda ya ve la primera.
  perform pg_advisory_xact_lock(hashtextextended('clave_propia:' || j.servicio_id::text, 0));
  for x in select * from app.parecidas_a_clave_material(j.servicio_id, v_clave, v_descripcion) loop
    if x.motivo = 'clave' then
      raise exception 'Esa clave ya existe: %, %', x.clave, x.nombre using errcode = '22023', hint = 'parecidas';
    elsif x.motivo = 'misma' then
      raise exception 'Esa pieza ya tiene clave: %, %', x.clave, x.nombre using errcode = '22023', hint = 'parecidas';
    elsif x.clave <> all (coalesce(p_vistas, '{}')) then
      raise exception 'Se parece a %, %', x.clave, x.nombre using errcode = '22023', hint = 'parecidas';
    end if;
  end loop;
  insert into public.claves_material_propias (unidad_id, servicio_id, clave, descripcion, creado_por)
  values (j.unidad_id, j.servicio_id, v_clave, v_descripcion, j.id);
  return app.guardado_listo(p_guardado, jsonb_build_object('clave', v_clave));
end $$;

/* «Deshacer» recién agregada. Si ya se usó en algo, se queda: para eso está «Ya no ofrecerla». */
create function app.fn_deshacer_clave_propia(p_clave text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  p public.claves_material_propias;
begin
  select * into p from public.claves_material_propias x
   where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.clave = app.clave_de_material(p_clave)
   order by x.retirada_en nulls first, x.creado_en desc limit 1 for update;
  if p.id is null then
    raise exception 'Esa clave no es propia del servicio' using errcode = '22023';
  end if;
  if p.retirada_en is not null then
    return;
  end if;
  if exists (select from public.solicitud_material_renglones a where a.servicio_id = j.servicio_id and a.unidad_id = j.unidad_id and a.clave = p.clave)
     or exists (select from public.solicitud_material_claves b where b.servicio_id = j.servicio_id and b.unidad_id = j.unidad_id and b.clave = p.clave)
     or exists (select from public.material_usado_renglones c where c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id and c.clave = p.clave)
     or exists (select from public.sistema_renglones d where d.servicio_id = j.servicio_id and d.unidad_id = j.unidad_id and d.clave = p.clave)
     or exists (select from public.juego_claves e where e.servicio_id = j.servicio_id and e.unidad_id = j.unidad_id and e.clave = p.clave)
     or exists (select from public.claves_material f where f.servicio_id = j.servicio_id and f.unidad_id = j.unidad_id and f.clave = p.clave) then
    raise exception 'Ya se usó: en su ficha está «Ya no ofrecerla»' using errcode = '22023';
  end if;
  update public.claves_material_propias y set retirada_en = now(), retirada_por = j.id
   where y.id = p.id and y.servicio_id = j.servicio_id and y.unidad_id = j.unidad_id;
end $$;

/* Quién la agregó y cuándo, para su ficha. Vacío si no es propia. */
create function app.clave_propia_material(p_clave text)
returns table (agregada_por text, agregada_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
begin
  return query
    select x.nombre_completo, p.creado_en
      from public.claves_material_propias p
      join public.personal x on x.id = p.creado_por and x.servicio_id = p.servicio_id
     where p.servicio_id = j.servicio_id and p.unidad_id = j.unidad_id and p.retirada_en is null
       and p.clave = app.clave_de_material(p_clave);
end $$;

comment on function app.fn_agregar_clave_propia(text, text, text[], uuid) is
  'guardado: solo agrega; con el candado del servicio, si otra persona ya agregó esa clave o esa pieza, se rechaza y se enseña cuál es';
comment on function app.fn_deshacer_clave_propia(text) is
  'guardado: quita una recién agregada solo si nadie la usó ni la cambió; quitarla dos veces es lo mismo';

revoke all on function app.claves_parecidas_material(text, text), app.fn_agregar_clave_propia(text, text, text[], uuid),
  app.fn_deshacer_clave_propia(text), app.clave_propia_material(text) from public, anon, authenticated, service_role;
grant execute on function app.claves_parecidas_material(text, text), app.fn_agregar_clave_propia(text, text, text[], uuid),
  app.fn_deshacer_clave_propia(text), app.clave_propia_material(text) to authenticated;
