-- 1054 · Quirófano Q5A: pedir el material (opciones 1–3), estados, proveedor solo y conexiones.
-- Origen: docs/especificacion/material-de-osteosintesis.md §7–§8; origen/proveedor-de-material.md;
-- origen/programacion-del-servicio.md §10 («vamos con A1 y B1»: sin material al menos solicitado
-- no se programa por el camino normal); quirofano-servicio.md §6 bis; plan técnico §1.7 y §7.5.
--
-- Internas (sin EXECUTE para la app; reciben el servicio que ya sacó de la sesión quien las llama):
--  · app.material_opciones_validas(p_servicio, p_unidad, p_opciones jsonb) → jsonb normalizado.
--    p_opciones: 1 a 3 elementos, en orden (la primera obligatoria):
--      {sistema_id uuid | null, renglones: [{tipo:'pieza', clave, cantidad 1–99 | null,
--        complemento ≤ 120 | null} | {tipo:'juego', juego_id}]}
--    Sistema del servicio y activo; «a medida» = sistema nulo; claves del catálogo nacional con o
--    sin puntos (sin repetir dentro de la opción); juegos del servicio; 1–60 renglones. 22023 en
--    llano con hint 'material'. Sin proveedor: nadie lo elige.
--  · app.material_observaciones_validas(text) → text (≤ 300, espacios juntados; vacío = nulo).
--  · app.material_poner_opciones(m solicitudes_material, p_opciones jsonb, p_quien uuid): anula las
--    opciones vivas y escribe las nuevas con sus renglones y claves (un juego = sus claves visibles,
--    app.claves_de_juego); resuelve el proveedor y recalcula.
--  · app.material_fecha_de(m) → date: el día de su programación viva (nulo sin fecha).
--  · app.material_resolver(p_solicitud, p_fecha): quién trae cada clave en esa fecha
--    (app.proveedores_de_claves; nula = hoy del servicio). Si una clave cambia de proveedor, su
--    respuesta se borra (vuelve a pendiente). Luego recalcula.
--  · app.material_recalcular(p_solicitud): estado de cada opción (todas sus claves confirmadas →
--    confirmada; alguna sin existencia → sin_existencia; si no, pendiente) y de la solicitud: manda
--    la primera opción, en orden, que no esté sin existencia: confirmada → «Confirmado · opción N»;
--    pendiente → «Solicitado»; todas sin existencia → «Sin existencia» (la cirugía sigue
--    programada). Siempre toca la solicitud (versión): así avisa al tablero y mueve la huella.
--  · Disparadores: `material_regresa` (la solicitud vuelve a «Solicitado» por cambio de fecha,
--    desprogramar o suspender → sus respuestas se borran: el proveedor reconfirma);
--    `material_fecha` en programaciones_quirofano (nueva, cambia de día o se libera → se vuelve a
--    resolver el proveedor con la fecha nueva); `material_cirugia` (la solicitud de Piso se ata a su
--    cirugía al programar → se resuelve con su fecha); `material_pedidos` en
--    material_cambios_proveedor (1051): pedidos abiertos del servicio con alguna de esas claves y
--    fecha dentro del periodo (sin fecha: con greatest(hoy, vigente_desde)) se vuelven a resolver;
--    si cambia el proveedor de una clave, vuelve a «Solicitado».
--
-- Para la app (security definer; servicio y unidad de la sesión en la primera línea):
--  · app.fn_pedir_material(p_cirugia uuid, p_estancia uuid, p_opciones jsonb, p_observaciones text,
--      p_version integer default null, p_clave uuid default null) → jsonb
--      {solicitud_id, version, estado, nombre, repetido}. Jefe, suplente, médico de base y
--      residente del servicio (app.exigir_captura). Una de las dos: la cirugía (en cola, programada o
--      suspendida) o el paciente de Piso (sin cirugía viva; si ya la tiene, el pedido va a ella).
--      Cambiar el pedido lo deja «Solicitado» (las opciones anteriores se anulan). p_version: la de
--      la solicitud que se tenía a la vista (40001 si cambió). La misma p_clave = el mismo pedido.
--      Marca la cirugía «requiere material» y, en Piso, cumple el pendiente «Material de
--      osteosíntesis» abierto como lo hace el vale («Material solicitado», 0642).
--  · app.pedido_material(p_cirugia uuid, p_estancia uuid) → jsonb | null. El pedido vivo:
--      {solicitud_id, version, estado, nombre, opcion_confirmada, observaciones, solicitada_en,
--       solicitada_por, fecha, legado, opciones:[{id, orden, sistema_id, nombre, estado,
--       renglones:[{tipo, clave, juego_id, nombre, cantidad, complemento}],
--       proveedores:[{empresa, estado}] y sin_proveedor (SOLO jefatura)}]}. Jefe y personal del
--      servicio. Nunca precios.
--  · app.fn_marcar_opcion_material(p_opcion uuid, p_estado text, p_version integer) → jsonb. Jefe o
--      suplente: confirma a mano una opción (sobre todo «sin proveedor»), la marca sin existencia o
--      la regresa a pendiente; queda quién y cuándo (vía 'jefe').
--  · app.fn_marcar_material (0902, misma firma): con opciones, «Confirmado» confirma a mano la
--      primera opción que no esté sin existencia, «Sin existencia» todas, «Solicitado» las regresa.
--  · app.cierre_de_cirugia (0941, misma firma): `material` precarga los renglones de la opción
--      confirmada (o de la primera) para palomear lo usado.
--  · app.fn_solicitar_externa (0890, misma firma): p_material acepta además {requiere, opciones,
--      observaciones}: la solicitud de consulta externa pide con el mismo panel.
--
-- Varias unidades: toda función obtiene servicio y unidad de la sesión en su primera línea (o los
-- recibe de quien ya los sacó de ahí) y busca cada id dentro de ellos; ningún «limit 1» sobre
-- servicios; «hoy» con app.hoy_del_servicio / app.hoy_de_la_unidad.

-- ── 1. Validar y normalizar ─────────────────────────────────────────────────────────────────────
create or replace function app.material_observaciones_validas(p_texto text) returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v text := nullif(regexp_replace(btrim(coalesce(p_texto, '')), '\s+', ' ', 'g'), '');
begin
  if length(v) > 300 then
    raise exception 'Las observaciones caben en 300 letras' using errcode = '22023', hint = 'material';
  end if;
  return v;
end $$;
revoke all on function app.material_observaciones_validas(text) from public, anon, authenticated, service_role;

create or replace function app.material_opciones_validas(p_servicio uuid, p_unidad uuid, p_opciones jsonb)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  o jsonb;
  r jsonb;
  n integer := 0;
  i integer;
  s public.sistemas_material;
  v_nombre text;
  v_clave text;
  v_juego public.juegos_material;
  v_cant integer;
  v_comp text;
  v_vistas text[];
  v_juegos uuid[];
  v_renglones jsonb;
  v_salida jsonb := '[]'::jsonb;
begin
  if p_servicio is null or p_unidad is null then
    raise exception 'Falta el servicio' using errcode = '22023';
  end if;
  if jsonb_typeof(p_opciones) is distinct from 'array' or jsonb_array_length(p_opciones) not between 1 and 3 then
    raise exception 'Pide de una a tres opciones de material' using errcode = '22023', hint = 'material';
  end if;
  for o in select x from jsonb_array_elements(p_opciones) x loop
    n := n + 1;
    if jsonb_typeof(o) <> 'object' then
      raise exception 'Revisa la opción %', n using errcode = '22023', hint = 'material';
    end if;
    s := null;
    if coalesce(jsonb_typeof(o -> 'sistema_id'), 'null') <> 'null' then
      if (o ->> 'sistema_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'Revisa la opción %', n using errcode = '22023', hint = 'material';
      end if;
      select * into s from public.sistemas_material x
       where x.id = (o ->> 'sistema_id')::uuid and x.servicio_id = p_servicio and x.unidad_id = p_unidad;
      if s.id is null or not s.activo then
        raise exception 'Ese sistema ya no se puede pedir (opción %)', n using errcode = '22023', hint = 'material';
      end if;
      v_nombre := s.nombre;
    else
      v_nombre := 'Material a medida';
    end if;
    if jsonb_typeof(o -> 'renglones') is distinct from 'array' or jsonb_array_length(o -> 'renglones') = 0 then
      raise exception 'La opción % no tiene piezas', n using errcode = '22023', hint = 'material';
    end if;
    if jsonb_array_length(o -> 'renglones') > 60 then
      raise exception 'La opción % tiene demasiadas piezas (60)', n using errcode = '22023', hint = 'material';
    end if;
    v_vistas := '{}';
    v_juegos := '{}';
    v_renglones := '[]'::jsonb;
    i := 0;
    for r in select x from jsonb_array_elements(o -> 'renglones') x loop
      i := i + 1;
      if jsonb_typeof(r) <> 'object' or coalesce(r ->> 'tipo', '') not in ('pieza', 'juego') then
        raise exception 'Revisa las piezas de la opción %', n using errcode = '22023', hint = 'material';
      end if;
      if r ->> 'tipo' = 'pieza' then
        v_clave := app.clave_material_canonica(r ->> 'clave');
        if v_clave is null or not exists (select from public.claves_material_nacional c where c.clave = v_clave) then
          raise exception 'Esa clave no está en el catálogo (opción %)', n using errcode = '22023', hint = 'material';
        end if;
        if v_clave = any (v_vistas) then
          raise exception 'Una pieza va dos veces en la opción %', n using errcode = '22023', hint = 'material';
        end if;
        v_vistas := v_vistas || v_clave;
        v_cant := null;
        if coalesce(jsonb_typeof(r -> 'cantidad'), 'null') <> 'null' then
          if jsonb_typeof(r -> 'cantidad') <> 'number' or (r ->> 'cantidad') !~ '^[0-9]{1,2}$'
             or (r ->> 'cantidad')::integer not between 1 and 99 then
            raise exception '«¿Cuántas vas a ocupar?» va de 1 a 99 (opción %)', n using errcode = '22023', hint = 'material';
          end if;
          v_cant := (r ->> 'cantidad')::integer;
        end if;
        v_comp := nullif(regexp_replace(btrim(coalesce(r ->> 'complemento', '')), '\s+', ' ', 'g'), '');
        if length(v_comp) > 120 then
          raise exception 'El complemento cabe en 120 letras (opción %)', n using errcode = '22023', hint = 'material';
        end if;
        v_renglones := v_renglones || jsonb_build_object(
          'orden', i, 'tipo', 'pieza', 'clave', v_clave,
          'nombre', (select coalesce(m.nombre_corto, c.nombre_corto, c.descripcion)
                       from public.claves_material_nacional c
                       left join public.claves_material m on m.clave = c.clave and m.servicio_id = p_servicio
                      where c.clave = v_clave),
          'cantidad', v_cant, 'complemento', v_comp);
      else
        if coalesce(r ->> 'juego_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
          raise exception 'Revisa los juegos de la opción %', n using errcode = '22023', hint = 'material';
        end if;
        select * into v_juego from public.juegos_material j
         where j.id = (r ->> 'juego_id')::uuid and j.servicio_id = p_servicio and j.unidad_id = p_unidad;
        if v_juego.id is null then
          raise exception 'Ese juego completo no existe (opción %)', n using errcode = '22023', hint = 'material';
        end if;
        if v_juego.id = any (v_juegos) then
          raise exception 'Un juego va dos veces en la opción %', n using errcode = '22023', hint = 'material';
        end if;
        v_juegos := v_juegos || v_juego.id;
        v_renglones := v_renglones || jsonb_build_object('orden', i, 'tipo', 'juego', 'juego_id', v_juego.id,
                                                         'nombre', v_juego.nombre);
      end if;
    end loop;
    v_salida := v_salida || jsonb_build_object('orden', n, 'sistema_id', s.id, 'nombre', v_nombre,
                                               'renglones', v_renglones);
  end loop;
  return v_salida;
end $$;
revoke all on function app.material_opciones_validas(uuid, uuid, jsonb) from public, anon, authenticated, service_role;

-- ── 2. Fecha, resolver y recalcular ─────────────────────────────────────────────────────────────
create or replace function app.material_fecha_de(m public.solicitudes_material) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.fecha from public.programaciones_quirofano p
   where m.cirugia_id is not null and p.cirugia_id = m.cirugia_id and p.servicio_id = m.servicio_id
     and p.liberada_en is null
$$;
revoke all on function app.material_fecha_de(public.solicitudes_material) from public, anon, authenticated, service_role;

create or replace function app.material_recalcular(p_solicitud uuid) returns public.solicitudes_material
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.solicitudes_material;
  v_op record;
  v_estado public.estado_material;
  v_orden smallint;
  v_via text;
  v_por uuid;
  v_en timestamptz;
begin
  select * into m from public.solicitudes_material x where x.id = p_solicitud for update;
  if m.id is null or m.anulada_en is not null
     or not exists (select from public.solicitud_material_opciones x
                     where x.solicitud_id = m.id and x.servicio_id = m.servicio_id and x.anulada_en is null) then
    return m;
  end if;
  update public.solicitud_material_opciones o
     set estado = x.e
    from (select op.id,
                 case when count(k.id) = 0 then 'pendiente'
                      when bool_and(k.estado = 'confirmada') then 'confirmada'
                      when bool_or(k.estado = 'sin_existencia') then 'sin_existencia'
                      else 'pendiente' end as e
            from public.solicitud_material_opciones op
            left join public.solicitud_material_claves k on k.opcion_id = op.id and k.servicio_id = op.servicio_id
           where op.solicitud_id = m.id and op.servicio_id = m.servicio_id and op.anulada_en is null
           group by op.id) x
   where o.id = x.id and o.estado <> x.e;
  -- Manda la primera opción, en orden, que no esté sin existencia.
  select op.* into v_op from public.solicitud_material_opciones op
   where op.solicitud_id = m.id and op.servicio_id = m.servicio_id and op.anulada_en is null
     and op.estado <> 'sin_existencia'
   order by op.orden limit 1;
  if v_op.id is null then
    v_estado := 'sin_existencia';
  elsif v_op.estado = 'confirmada' then
    v_estado := 'confirmado';
    v_orden := v_op.orden;
    select case when bool_and(k.respondida_via = 'proveedor') then 'proveedor' else 'jefe' end, max(k.respondida_en)
      into v_via, v_en
      from public.solicitud_material_claves k where k.opcion_id = v_op.id and k.servicio_id = m.servicio_id;
    select k.respondida_por into v_por from public.solicitud_material_claves k
     where k.opcion_id = v_op.id and k.servicio_id = m.servicio_id order by k.respondida_en desc, k.id limit 1;
  else
    v_estado := 'solicitado';
  end if;
  perform set_config('app.material_recalculando', 'on', true);
  update public.solicitudes_material
     set estado = v_estado, opcion_confirmada = v_orden,
         confirmada_via = case when v_estado = 'confirmado' then v_via end,
         confirmada_en = case when v_estado = 'confirmado' then coalesce(v_en, now()) end,
         confirmada_por = case when v_estado = 'confirmado' then v_por end
   where id = m.id returning * into m;
  perform set_config('app.material_recalculando', '', true);
  return m;
end $$;
revoke all on function app.material_recalcular(uuid) from public, anon, authenticated, service_role;

create or replace function app.material_resolver(p_solicitud uuid, p_fecha date) returns public.solicitudes_material
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.solicitudes_material;
  v_claves text[];
begin
  select * into m from public.solicitudes_material x where x.id = p_solicitud;
  if m.id is null or m.anulada_en is not null then
    return m;
  end if;
  select array_agg(distinct k.clave) into v_claves
    from public.solicitud_material_claves k
    join public.solicitud_material_opciones o on o.id = k.opcion_id and o.servicio_id = k.servicio_id
   where k.solicitud_id = m.id and k.servicio_id = m.servicio_id and o.anulada_en is null;
  if v_claves is null then
    return m;
  end if;
  update public.solicitud_material_claves k
     set empresa_id = r.empresa_id, contrato_id = r.contrato_id,
         estado = case when k.empresa_id is distinct from r.empresa_id then 'pendiente' else k.estado end,
         respondida_por = case when k.empresa_id is distinct from r.empresa_id then null else k.respondida_por end,
         respondida_en = case when k.empresa_id is distinct from r.empresa_id then null else k.respondida_en end,
         respondida_via = case when k.empresa_id is distinct from r.empresa_id then null else k.respondida_via end,
         nota = case when k.empresa_id is distinct from r.empresa_id then null else k.nota end
    from app.proveedores_de_claves(m.servicio_id, v_claves, p_fecha) r,
         public.solicitud_material_opciones o
   where r.clave = k.clave and k.solicitud_id = m.id and k.servicio_id = m.servicio_id
     and o.id = k.opcion_id and o.servicio_id = k.servicio_id and o.anulada_en is null
     and (k.empresa_id is distinct from r.empresa_id or k.contrato_id is distinct from r.contrato_id);
  return app.material_recalcular(m.id);
end $$;
revoke all on function app.material_resolver(uuid, date) from public, anon, authenticated, service_role;

-- ── 3. Escribir las opciones ────────────────────────────────────────────────────────────────────
create or replace function app.material_poner_opciones(m public.solicitudes_material, p_opciones jsonb, p_quien uuid)
returns public.solicitudes_material
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  o jsonb;
  r jsonb;
  v_opcion uuid;
  v_renglon uuid;
begin
  update public.solicitud_material_opciones set anulada_en = now()
   where solicitud_id = m.id and servicio_id = m.servicio_id and anulada_en is null;
  for o in select x from jsonb_array_elements(p_opciones) x loop
    insert into public.solicitud_material_opciones (unidad_id, servicio_id, solicitud_id, orden, sistema_id, nombre, creado_por)
    values (m.unidad_id, m.servicio_id, m.id, (o ->> 'orden')::smallint, (o ->> 'sistema_id')::uuid, o ->> 'nombre',
            (select x.id from public.personal x where x.id = p_quien and x.servicio_id = m.servicio_id))
    returning id into v_opcion;
    for r in select x from jsonb_array_elements(o -> 'renglones') x loop
      insert into public.solicitud_material_renglones (unidad_id, servicio_id, opcion_id, orden, tipo, clave, juego_id,
                                                      nombre, cantidad, complemento)
      values (m.unidad_id, m.servicio_id, v_opcion, (r ->> 'orden')::smallint, r ->> 'tipo', r ->> 'clave',
              (r ->> 'juego_id')::uuid, left(r ->> 'nombre', 200), (r ->> 'cantidad')::smallint, r ->> 'complemento')
      returning id into v_renglon;
      if r ->> 'tipo' = 'pieza' then
        insert into public.solicitud_material_claves (unidad_id, servicio_id, solicitud_id, opcion_id, renglon_id, clave)
        values (m.unidad_id, m.servicio_id, m.id, v_opcion, v_renglon, r ->> 'clave');
      else
        insert into public.solicitud_material_claves (unidad_id, servicio_id, solicitud_id, opcion_id, renglon_id, clave)
        select m.unidad_id, m.servicio_id, m.id, v_opcion, v_renglon, j.clave
          from app.claves_de_juego(m.servicio_id, (r ->> 'juego_id')::uuid) j
        on conflict (servicio_id, renglon_id, clave) do nothing;
      end if;
    end loop;
  end loop;
  return app.material_resolver(m.id, app.material_fecha_de(m));
end $$;
revoke all on function app.material_poner_opciones(public.solicitudes_material, jsonb, uuid) from public, anon, authenticated, service_role;

-- ── 4. Disparadores ─────────────────────────────────────────────────────────────────────────────
-- La solicitud vuelve a «Solicitado» desde fuera (cambio de día, desprogramar, suspender, el jefe):
-- se borran las respuestas para que el proveedor reconfirme.
create or replace function app.material_regresa() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(current_setting('app.material_recalculando', true), '') = 'on' then
    return null;
  end if;
  update public.solicitud_material_claves
     set estado = 'pendiente', respondida_por = null, respondida_en = null, respondida_via = null, nota = null
   where solicitud_id = new.id and servicio_id = new.servicio_id and estado <> 'pendiente';
  update public.solicitud_material_opciones set estado = 'pendiente'
   where solicitud_id = new.id and servicio_id = new.servicio_id and anulada_en is null and estado <> 'pendiente';
  return null;
end $$;
revoke all on function app.material_regresa() from public, anon, authenticated, service_role;
create trigger material_regresa after update of estado on public.solicitudes_material
  for each row when (new.estado = 'solicitado' and old.estado <> 'solicitado' and new.anulada_en is null)
  execute function app.material_regresa();

-- La solicitud de Piso se ata a su cirugía (al programar): proveedor con la fecha de la cirugía.
create or replace function app.material_cirugia_atada() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.material_resolver(new.id, app.material_fecha_de(new));
  return null;
end $$;
revoke all on function app.material_cirugia_atada() from public, anon, authenticated, service_role;
create trigger material_cirugia after update of cirugia_id on public.solicitudes_material
  for each row when (old.cirugia_id is null and new.cirugia_id is not null and new.anulada_en is null)
  execute function app.material_cirugia_atada();

-- La programación nace, cambia de día o se libera: manda la fecha de la cirugía.
create or replace function app.material_fecha_cambia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.solicitudes_material;
begin
  if new.cirugia_id is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.fecha = old.fecha and (new.liberada_en is null) = (old.liberada_en is null) then
    return null;
  end if;
  select * into m from public.solicitudes_material x
   where x.servicio_id = new.servicio_id and x.cirugia_id = new.cirugia_id and x.anulada_en is null;
  if m.id is not null then
    perform app.material_resolver(m.id, app.material_fecha_de(m));
  end if;
  return null;
end $$;
revoke all on function app.material_fecha_cambia() from public, anon, authenticated, service_role;
create trigger material_fecha after insert or update of fecha, liberada_en on public.programaciones_quirofano
  for each row execute function app.material_fecha_cambia();

-- Cambió quién trae unas claves (contrato nuevo, «Pasarlo a este proveedor», vigencia…): los pedidos
-- abiertos con esas claves cuya cirugía cae en el periodo (o no tiene fecha) se vuelven a resolver;
-- la clave que cambia de proveedor vuelve a pendiente y su pedido a «Solicitado».
create or replace function app.material_cambio_de_proveedor() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.solicitudes_material;
  v_fecha date;
  v_hoy date := app.hoy_del_servicio(new.servicio_id);
begin
  for m in
    select distinct s.* from public.solicitudes_material s
      join public.solicitud_material_claves k on k.solicitud_id = s.id and k.servicio_id = s.servicio_id
      join public.solicitud_material_opciones o on o.id = k.opcion_id and o.servicio_id = k.servicio_id
      left join public.cirugias c on c.id = s.cirugia_id and c.servicio_id = s.servicio_id
     where s.servicio_id = new.servicio_id and s.unidad_id = new.unidad_id and s.anulada_en is null
       and o.anulada_en is null and k.clave = any (new.claves)
       and (c.id is null or c.estado in ('en_cola', 'programada', 'suspendida'))
  loop
    v_fecha := app.material_fecha_de(m);
    if v_fecha is null then
      v_fecha := greatest(v_hoy, new.vigente_desde);
    elsif v_fecha < new.vigente_desde or (new.vigente_hasta is not null and v_fecha >= new.vigente_hasta) then
      continue;
    end if;
    perform app.material_resolver(m.id, v_fecha);
  end loop;
  return null;
end $$;
revoke all on function app.material_cambio_de_proveedor() from public, anon, authenticated, service_role;
create trigger material_pedidos after insert on public.material_cambios_proveedor
  for each row execute function app.material_cambio_de_proveedor();

-- ── 5. Pedir (médico de base, residente, jefe o suplente) ───────────────────────────────────────
create or replace function app.fn_pedir_material(p_cirugia uuid, p_estancia uuid, p_opciones jsonb,
                                                 p_observaciones text, p_version integer default null,
                                                 p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_quien uuid := app.personal_actual();
  c public.cirugias;
  e public.estancias;
  m public.solicitudes_material;
  v_opciones jsonb;
  v_obs text;
  v_pendiente uuid;
begin
  if num_nonnulls(p_cirugia, p_estancia) <> 1 then
    raise exception 'Elige la cirugía o el paciente' using errcode = '22023';
  end if;
  if p_clave is not null then
    select * into m from public.solicitudes_material x
     where x.servicio_id = v_servicio and x.clave_pedido = p_clave;
    if m.id is not null then
      return jsonb_build_object('solicitud_id', m.id, 'version', m.version, 'estado', m.estado, 'nombre', m.nombre,
                                'repetido', true);
    end if;
  end if;
  if p_cirugia is not null then
    select * into c from public.cirugias x
     where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
    if c.id is null then
      raise exception 'Cirugía no encontrada' using errcode = 'P0002';
    end if;
  else
    select * into e from public.estancias x
     where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad
       and x.egreso_en is null and x.invalidada_en is null for update;
    if e.id is null then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    -- Si ya tiene cirugía viva, el pedido va a ella.
    select * into c from public.cirugias x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado in ('en_cola', 'programada', 'suspendida')
     order by (x.estado = 'programada') desc, x.creado_en desc limit 1 for update;
  end if;
  if c.id is not null then
    if c.estado not in ('en_cola', 'programada', 'suspendida') then
      raise exception 'Esta cirugía ya no admite cambios de material' using errcode = 'P0001', hint = 'estado';
    end if;
    if e.id is null and c.estancia_id is not null then
      select * into e from public.estancias x where x.id = c.estancia_id and x.servicio_id = v_servicio;
    end if;
    select * into m from public.solicitudes_material x
     where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null for update;
  end if;
  if m.id is null and e.id is not null then
    select * into m from public.solicitudes_material x
     where x.servicio_id = v_servicio and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
     order by x.creado_en desc, x.id limit 1 for update;
  end if;
  if m.id is not null and p_version is not null and m.version <> p_version then
    raise exception 'Alguien cambió este pedido; vuelve a abrirlo' using errcode = '40001', hint = 'conflicto_version';
  end if;
  v_opciones := app.material_opciones_validas(v_servicio, v_unidad, p_opciones);
  v_obs := app.material_observaciones_validas(p_observaciones);
  if e.id is not null then
    select p.id into v_pendiente from public.pendientes p
     where p.estancia_id = e.id and p.servicio_id = v_servicio and p.tipo = 'material_osteosintesis' and p.estado = 'abierto'
     order by p.creado_en desc limit 1;
  end if;
  if m.id is null then
    insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, pendiente_id, nombre,
                                             estado, solicitada_por, observaciones, clave_pedido)
    values (v_unidad, v_servicio,
            case when c.id is null then 'piso'
                 when c.origen = 'urgencia' then 'urgencia'
                 when c.origen = 'externa' and c.estancia_id is null then 'externa'
                 else 'piso' end::public.origen_material,
            c.id, e.id, v_pendiente, v_opciones -> 0 ->> 'nombre', 'solicitado', v_quien, v_obs, p_clave)
    returning * into m;
  else
    update public.solicitudes_material
       set nombre = v_opciones -> 0 ->> 'nombre', observaciones = v_obs, clave_pedido = p_clave,
           solicitada_por = v_quien, solicitada_en = now(), pendiente_id = coalesce(pendiente_id, v_pendiente),
           estado = 'solicitado', opcion_confirmada = null, confirmada_por = null, confirmada_en = null,
           confirmada_via = null
     where id = m.id returning * into m;
  end if;
  m := app.material_poner_opciones(m, v_opciones, v_quien);
  if c.id is not null and not coalesce(c.requiere_material, false) then
    update public.cirugias set requiere_material = true where id = c.id;
  end if;
  -- Piso: el pedido cumple su pendiente «Material de osteosíntesis», como el vale (0642).
  if v_pendiente is not null then
    update public.pendientes p
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = v_quien, cierre_decision = 'hecho',
           cierre_nota = 'Material solicitado'
     where p.id = v_pendiente and p.servicio_id = v_servicio and p.estado = 'abierto';
  end if;
  return jsonb_build_object('solicitud_id', m.id, 'version', m.version, 'estado', m.estado, 'nombre', m.nombre,
                            'repetido', false);
end $$;
revoke all on function app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid) to authenticated;

-- ── 6. Leer el pedido (jefe y personal del servicio) ────────────────────────────────────────────
create or replace function app.pedido_material(p_cirugia uuid, p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  v_jefe boolean := coalesce(app.es_jefe(), false);
  c public.cirugias;
  m public.solicitudes_material;
begin
  if num_nonnulls(p_cirugia, p_estancia) <> 1 then
    raise exception 'Elige la cirugía o el paciente' using errcode = '22023';
  end if;
  if p_cirugia is not null then
    select * into c from public.cirugias x
     where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
    if c.id is null then
      raise exception 'Cirugía no encontrada' using errcode = 'P0002';
    end if;
  else
    if not exists (select from public.estancias x
                    where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad) then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    select * into c from public.cirugias x
     where x.estancia_id = p_estancia and x.servicio_id = v_servicio and x.estado in ('en_cola', 'programada', 'suspendida')
     order by (x.estado = 'programada') desc, x.creado_en desc limit 1;
  end if;
  if c.id is not null then
    select * into m from public.solicitudes_material x
     where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null;
  end if;
  if m.id is null and p_estancia is not null then
    select * into m from public.solicitudes_material x
     where x.servicio_id = v_servicio and x.estancia_id = p_estancia and x.cirugia_id is null and x.anulada_en is null
     order by x.creado_en desc, x.id limit 1;
  end if;
  if m.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'solicitud_id', m.id, 'version', m.version, 'estado', m.estado, 'nombre', m.nombre,
    'opcion_confirmada', m.opcion_confirmada, 'observaciones', m.observaciones,
    'solicitada_en', m.solicitada_en,
    'solicitada_por', (select x.nombre_completo from public.personal x where x.id = m.solicitada_por),
    'fecha', app.material_fecha_de(m),
    'legado', not exists (select from public.solicitud_material_opciones o
                           where o.solicitud_id = m.id and o.servicio_id = v_servicio and o.anulada_en is null),
    'opciones', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id', o.id, 'orden', o.orden, 'sistema_id', o.sistema_id, 'nombre', o.nombre, 'estado', o.estado,
                 'renglones', (select coalesce(jsonb_agg(jsonb_build_object(
                                 'tipo', r.tipo, 'clave', r.clave, 'juego_id', r.juego_id, 'nombre', r.nombre,
                                 'cantidad', r.cantidad, 'complemento', r.complemento) order by r.orden), '[]')
                                 from public.solicitud_material_renglones r
                                where r.opcion_id = o.id and r.servicio_id = v_servicio))
               || case when v_jefe then jsonb_build_object(
                    'proveedores', (select coalesce(jsonb_agg(jsonb_build_object('empresa', x.empresa, 'estado', x.estado)
                                                              order by x.empresa), '[]')
                                      from (select ep.nombre as empresa,
                                                   case when bool_and(k.estado = 'confirmada') then 'confirmada'
                                                        when bool_or(k.estado = 'sin_existencia') then 'sin_existencia'
                                                        else 'pendiente' end as estado
                                              from public.solicitud_material_claves k
                                              join public.empresas_proveedoras ep
                                                on ep.id = k.empresa_id and ep.servicio_id = k.servicio_id
                                             where k.opcion_id = o.id and k.servicio_id = v_servicio
                                             group by ep.nombre) x),
                    'sin_proveedor', exists (select from public.solicitud_material_claves k
                                              where k.opcion_id = o.id and k.servicio_id = v_servicio
                                                and k.empresa_id is null))
                  else '{}'::jsonb end
               order by o.orden)
        from public.solicitud_material_opciones o
       where o.solicitud_id = m.id and o.servicio_id = v_servicio and o.anulada_en is null), '[]'::jsonb));
end $$;
revoke all on function app.pedido_material(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.pedido_material(uuid, uuid) to authenticated;

-- ── 7. Jefatura: confirmar a mano ───────────────────────────────────────────────────────────────
create or replace function app.material_marcar_claves(p_opcion uuid, p_servicio uuid, p_estado text, p_quien uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_estado = 'pendiente' then
    update public.solicitud_material_claves
       set estado = 'pendiente', respondida_por = null, respondida_en = null, respondida_via = null, nota = null
     where opcion_id = p_opcion and servicio_id = p_servicio and estado <> 'pendiente';
  else
    -- Confirmar a mano no pisa lo que el proveedor ya confirmó (queda su nombre).
    update public.solicitud_material_claves
       set estado = p_estado, respondida_por = p_quien, respondida_en = now(), respondida_via = 'jefe', nota = null
     where opcion_id = p_opcion and servicio_id = p_servicio and estado is distinct from p_estado;
  end if;
end $$;
revoke all on function app.material_marcar_claves(uuid, uuid, text, uuid) from public, anon, authenticated, service_role;

create or replace function app.fn_marcar_opcion_material(p_opcion uuid, p_estado text, p_version integer)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_quien uuid := app.personal_actual();
  o public.solicitud_material_opciones;
  m public.solicitudes_material;
begin
  if not coalesce(app.es_jefe(), false) then
    raise exception 'Solo el jefe del servicio o su suplente confirman a mano' using errcode = '42501';
  end if;
  if coalesce(p_estado, '') not in ('confirmada', 'sin_existencia', 'pendiente') then
    raise exception 'Elige cómo queda la opción' using errcode = '22023';
  end if;
  select * into o from public.solicitud_material_opciones x
   where x.id = p_opcion and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.anulada_en is null;
  if o.id is null then
    raise exception 'Opción de material no encontrada' using errcode = 'P0002';
  end if;
  select * into m from public.solicitudes_material x
   where x.id = o.solicitud_id and x.servicio_id = v_servicio and x.anulada_en is null for update;
  if m.id is null then
    raise exception 'Opción de material no encontrada' using errcode = 'P0002';
  end if;
  if p_version is not null and m.version <> p_version then
    raise exception 'Alguien cambió este pedido; vuelve a abrirlo' using errcode = '40001', hint = 'conflicto_version';
  end if;
  perform app.material_marcar_claves(o.id, v_servicio, p_estado, v_quien);
  m := app.material_recalcular(m.id);
  return jsonb_build_object('solicitud_id', m.id, 'version', m.version, 'estado', m.estado,
                            'opcion_confirmada', m.opcion_confirmada);
end $$;
revoke all on function app.fn_marcar_opcion_material(uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_marcar_opcion_material(uuid, text, integer) to authenticated;

-- ── 8. Lo pedido, para palomear al cerrar ───────────────────────────────────────────────────────
create or replace function app.material_para_cierre(m public.solicitudes_material) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when m.id is null then '[]'::jsonb
    when o.id is null then jsonb_build_array(jsonb_build_object(
           'clave', null, 'descripcion', m.nombre, 'cantidad', 1, 'estado', m.estado))
    else (select coalesce(jsonb_agg(jsonb_build_object(
                   'clave', r.clave,
                   'descripcion', r.nombre || coalesce(' · ' || r.complemento, ''),
                   'cantidad', coalesce(r.cantidad, 1), 'estado', m.estado, 'opcion', o.orden)
                 order by r.orden), '[]'::jsonb)
            from public.solicitud_material_renglones r
           where r.opcion_id = o.id and r.servicio_id = m.servicio_id) end
    from (select 1) uno
    left join lateral (
      select x.id, x.orden from public.solicitud_material_opciones x
       where x.solicitud_id = m.id and x.servicio_id = m.servicio_id and x.anulada_en is null
       order by (x.orden = m.opcion_confirmada) desc, x.orden limit 1) o on true
$$;
revoke all on function app.material_para_cierre(public.solicitudes_material) from public, anon, authenticated, service_role;

-- ── 9. Lo que ya existía, con el pedido nuevo ───────────────────────────────────────────────────
-- fn_marcar_material (0902): igual, salvo el bloque «Q5A».
create or replace function app.fn_marcar_material(p_cirugia uuid, p_estancia uuid, p_estado public.estado_material)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  c public.cirugias;
  e public.estancias;
  m public.solicitudes_material;
  j jsonb;
begin
  perform app.quirofano_exigir_programar(v_unidad);
  if num_nonnulls(p_cirugia, p_estancia) <> 1 or p_estado is null then
    raise exception 'Elige la cirugía y el estado del material' using errcode = '22023';
  end if;
  if p_cirugia is not null then
    select * into c from public.cirugias x
     where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
    if c.id is null then
      raise exception 'Cirugía no encontrada' using errcode = 'P0002';
    end if;
    m := app.quirofano_material_de_cirugia(c, true);
  else
    select * into e from public.estancias x
     where x.id = p_estancia and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null;
    if e.id is null then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    select * into c from public.cirugias x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado in ('en_cola', 'programada')
     order by (x.estado = 'programada') desc, x.creado_en limit 1;
    if c.id is not null then
      m := app.quirofano_material_de_cirugia(c, true);
    else
      select * into m from public.solicitudes_material x
       where x.servicio_id = v_servicio and x.estancia_id = e.id and x.anulada_en is null
       order by x.creado_en desc, x.id limit 1;
      if m.id is null then
        j := app.material_de_estancia(e);
        if (j ->> 'solicitado')::boolean then
          insert into public.solicitudes_material (unidad_id, servicio_id, origen, estancia_id, pendiente_id, nombre,
                                                   estado, solicitada_por, solicitada_en)
          values (e.unidad_id, v_servicio, 'piso', e.id, (j ->> 'pendiente_id')::uuid, left(j ->> 'nombre', 200),
                  'solicitado',
                  (select s.registrada_por from public.pendiente_solicitudes s
                    where s.pendiente_id = (j ->> 'pendiente_id')::uuid and s.servicio_id = v_servicio
                      and s.deshecha_en is null order by s.creado_en desc limit 1),
                  coalesce((j ->> 'en')::timestamptz, now()))
          returning * into m;
        end if;
      end if;
    end if;
  end if;
  if m.id is null then
    raise exception 'Falta pedir el material' using errcode = 'P0001', hint = 'material';
  end if;
  -- Q5A: con opciones, el estado sale de ellas (confirmar a mano = la primera que no esté sin existencia).
  if exists (select from public.solicitud_material_opciones x
              where x.solicitud_id = m.id and x.servicio_id = v_servicio and x.anulada_en is null) then
    if p_estado = 'confirmado' then
      perform app.material_marcar_claves(coalesce(
        (select x.id from public.solicitud_material_opciones x
          where x.solicitud_id = m.id and x.servicio_id = v_servicio and x.anulada_en is null
            and x.estado <> 'sin_existencia' order by x.orden limit 1),
        (select x.id from public.solicitud_material_opciones x
          where x.solicitud_id = m.id and x.servicio_id = v_servicio and x.anulada_en is null
          order by x.orden limit 1)), v_servicio, 'confirmada', v_quien);
    else
      perform app.material_marcar_claves(x.id, v_servicio,
                                         case p_estado when 'sin_existencia' then 'sin_existencia' else 'pendiente' end,
                                         v_quien)
         from public.solicitud_material_opciones x
        where x.solicitud_id = m.id and x.servicio_id = v_servicio and x.anulada_en is null;
    end if;
    m := app.material_recalcular(m.id);
    return jsonb_build_object('solicitud_id', m.id, 'estado', m.estado, 'nombre', m.nombre, 'version', m.version);
  end if;
  update public.solicitudes_material
     set estado = p_estado,
         confirmada_por = case when p_estado = 'confirmado' then v_quien end,
         confirmada_en = case when p_estado = 'confirmado' then now() end,
         confirmada_via = case when p_estado = 'confirmado' then 'jefe' end,
         opcion_confirmada = null
   where id = m.id returning * into m;
  return jsonb_build_object('solicitud_id', m.id, 'estado', m.estado, 'nombre', m.nombre, 'version', m.version);
end $$;
revoke all on function app.fn_marcar_material(uuid, uuid, public.estado_material) from public, anon, authenticated, service_role;
grant execute on function app.fn_marcar_material(uuid, uuid, public.estado_material) to authenticated;

-- cierre_de_cirugia (0941): igual, salvo `material`.
create or replace function app.cierre_de_cirugia(p_cirugia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  c public.cirugias;
  p public.programaciones_quirofano;
  e public.estancias;
  pa public.pacientes;
  m public.solicitudes_material;
  s public.cirugia_suspensiones;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
  v_tope timestamptz;
begin
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  p := app.programacion_viva_de(c);
  if p.id is null and c.estado in ('suspendida', 'cancelada') then
    select x.* into p from public.programaciones_quirofano x
     where x.cirugia_id = c.id and x.servicio_id = v_servicio
     order by x.liberada_en desc nulls first, x.inicio desc limit 1;
  end if;
  select * into e from public.estancias x where x.id = c.estancia_id and x.servicio_id = v_servicio;
  select * into pa from public.pacientes x where x.id = c.paciente_id;
  select * into m from public.solicitudes_material x
   where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null;
  select * into s from public.cirugia_suspensiones x
   where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null
   order by x.registrada_en desc limit 1;
  v_tope := app.cirugia_tope_cierre(c);
  return jsonb_build_object(
    'cirugia_id', c.id, 'version', c.version, 'estado', c.estado,
    'origen', case when c.estancia_id is not null and c.origen <> 'urgencia' then 'piso' else c.origen::text end,
    'zona', app.zona_horaria_unidad(v_unidad), 'hoy', v_hoy, 'ahora', now(),
    'paciente', pa.nombre_completo,
    'edad', app.quirofano_edad(pa.id, coalesce(p.fecha, v_hoy), e.edad_al_ingreso),
    'cama', e.cama,
    'sala', (select x.nombre from public.salas x where x.id = p.sala_id),
    'fecha', p.fecha, 'inicio', p.inicio, 'fin', p.fin,
    'diagnostico', coalesce(nullif(btrim(c.diagnostico_texto), ''),
                            (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10), ''),
    'diagnostico_cie10', coalesce(c.diagnostico_cie10, ''),
    'procedimiento', coalesce(nullif(btrim(c.procedimiento_planeado_texto), ''),
                              (select x.nombre from public.cat_procedimientos x where x.id = c.procedimiento_planeado_id),
                              (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_planeado_cie9), ''),
    'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, ''),
    'cirujano_id', c.cirujano_id,
    'cirujanos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre_completo)
                                            order by (x.tipo = 'jefe') desc, x.nombre_completo), '[]')
                    from public.personal x
                   where x.servicio_id = v_servicio and x.activo and x.tipo in ('jefe', 'medico_base')),
    -- Precarga de «cirugía mayor»: la marca del médico o la regla de Piso (procedimiento o diagnóstico).
    'mayor', app.cirugia_hb_control(c),
    -- Lo que se pidió (Q5A): los renglones de la opción confirmada (o de la primera); sin opciones,
    -- un renglón con el nombre de la solicitud.
    'material', app.material_para_cierre(m),
    -- Se cierra o se registra hoy o después de su día; suspender o cancelar, cuando sea.
    'cerrable', app.cirugia_abierta(c) and (p.id is null or p.fecha <= v_hoy),
    'suspendible', app.cirugia_abierta(c),
    'sin_cierre', app.cirugia_abierta(c) and v_tope is not null and v_tope < now(),
    'tope', v_tope,
    'cierre', case when c.estado = 'realizada' then jsonb_build_object(
                'fue_la_planeada', c.fue_la_planeada,
                'procedimiento_realizado', coalesce(c.procedimiento_realizado_texto,
                  (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_realizado_cie9)),
                'procedimiento_realizado_cie9', c.procedimiento_realizado_cie9,
                'complicaciones', c.complicaciones, 'complicaciones_texto', c.complicaciones_texto,
                'sangrado_ml', c.sangrado_ml, 'entrada', c.entrada_quirofano, 'salida', c.salida_quirofano,
                'herida', c.herida, 'mayor', c.mayor_medico, 'via', c.cerrada_via, 'tardio', coalesce(c.cierre_tardio, false),
                'en', c.cerrada_en,
                'por', (select x.nombre_completo from public.personal x where x.id = c.cerrada_por),
                'material', (select coalesce(jsonb_agg(jsonb_build_object('clave', u.clave, 'descripcion', u.descripcion,
                                                                          'cantidad', u.cantidad) order by u.creado_en, u.id), '[]')
                               from public.cirugia_material_usado u
                              where u.servicio_id = v_servicio and u.cirugia_id = c.id and u.anulado_en is null)) end,
    'suspension', case when s.id is not null then jsonb_build_object(
                    'id', s.id, 'tipo', s.tipo, 'grupo', s.grupo, 'causa', s.causa,
                    'causa_texto', app.causa_con_grupo(s.causa), 'detalle', s.detalle, 'que_falta', s.que_falta,
                    'en', s.registrada_en, 'via', s.via, 'resuelta', s.resuelta_en is not null,
                    'por', (select x.nombre_completo from public.personal x where x.id = s.registrada_por)) end);
end $$;
revoke all on function app.cierre_de_cirugia(uuid) from public, anon, authenticated, service_role;
grant execute on function app.cierre_de_cirugia(uuid) to authenticated;

-- fn_solicitar_externa (0890): igual, salvo el material (bloques «Q5A»). p_material: {requiere (bool),
-- texto} o {requiere, opciones (como app.fn_pedir_material), observaciones}.
create or replace function app.fn_solicitar_externa(
  p_paciente jsonb, p_cirugia jsonb, p_protocolo jsonb, p_incapacidad jsonb, p_material jsonb, p_clave uuid
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid;
  v_hoy date;
  v_cfg record;
  v_nss text;
  v_agregado text;
  v_nombre text;
  v_edad integer;
  v_cie10 text;
  v_dx_texto text;
  v_cie9 text;
  v_op_texto text;
  v_proc uuid;
  v_prioritaria boolean;
  v_ruta text;
  v_paquetes integer;
  v_tipo_sangre text;
  v_tiene_inc boolean;
  v_tipo_inc public.tipo_incapacidad;
  v_inicio_inc date;
  v_requiere boolean;
  v_material text;
  v_pedido jsonb;
  v_observaciones text;
  m public.solicitudes_material;
  v_fechas date[] := array[null, null, null]::date[];
  v_faltas text[] := '{}';
  v_punto record;
  v_ok boolean;
  v_fecha date;
  v_vence date;
  v_paciente uuid;
  v_cirugia uuid;
  v_id uuid;
begin
  if p_clave is null then
    raise exception 'Falta la clave del envío' using errcode = '22023';
  end if;
  v_yo := app.externa_solicitante(v_servicio);
  perform pg_advisory_xact_lock(hashtextextended('fn_solicitar_externa:' || v_servicio || ':' || p_clave, 0));
  select s.id into v_id from public.solicitudes_externa s
   where s.servicio_id = v_servicio and s.clave_idempotencia = p_clave;
  if v_id is not null then
    return v_id;
  end if;

  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into v_cfg from app.config_externa(v_servicio);

  -- Paciente: NSS y agregado obligatorios, nombre y edad.
  if nullif(btrim(coalesce(p_paciente ->> 'nss', '')), '') is null then
    raise exception 'Falta el NSS' using errcode = '22023';
  end if;
  v_nss := app.nss_canonico(p_paciente ->> 'nss');
  if v_nss is null then
    raise exception 'El NSS no es válido: 10 dígitos, o 11 con el dígito verificador correcto' using errcode = '22023';
  end if;
  v_agregado := app.normalizar_agregado(p_paciente ->> 'agregado');
  if v_agregado is null then
    raise exception 'Falta el agregado' using errcode = '22023';
  end if;
  if not app.agregado_valido(v_agregado) then
    raise exception 'El agregado no es válido: 8 caracteres, como 1M1985OR' using errcode = '22023';
  end if;
  if app.agregado_anio(v_agregado) > extract(year from v_hoy) then
    raise exception 'El año de nacimiento del agregado no es posible' using errcode = '22023';
  end if;
  v_nombre := regexp_replace(btrim(coalesce(p_paciente ->> 'nombre', '')), '\s+', ' ', 'g');
  if length(v_nombre) < 3 then
    raise exception 'Falta el nombre del paciente' using errcode = '22023';
  end if;
  if length(v_nombre) > 120 then
    raise exception 'El nombre es demasiado largo' using errcode = '22023';
  end if;
  if coalesce(p_paciente ->> 'edad', '') !~ '^[0-9]{1,3}$' or (p_paciente ->> 'edad')::integer > 120 then
    raise exception 'Falta la edad (de 0 a 120 años)' using errcode = '22023';
  end if;
  v_edad := (p_paciente ->> 'edad')::integer;

  -- Diagnóstico (CIE-10) y operación (CIE-9): se elige el código y luego se escribe el texto.
  v_cie10 := app.normalizar_cie10(p_cirugia ->> 'diagnostico_cie10');
  if v_cie10 is null or not exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10) then
    raise exception 'Falta el diagnóstico: búscalo y elígelo del catálogo' using errcode = '22023';
  end if;
  v_dx_texto := nullif(regexp_replace(btrim(coalesce(p_cirugia ->> 'diagnostico_texto', '')), '\s+', ' ', 'g'), '');
  v_dx_texto := coalesce(v_dx_texto, (select d.descripcion from public.cat_diagnosticos d where d.cie10 = v_cie10));
  if length(v_dx_texto) > 500 then
    raise exception 'El diagnóstico es demasiado largo (500 letras)' using errcode = '22023';
  end if;
  v_cie9 := app.normalizar_cie9(p_cirugia ->> 'procedimiento_cie9');
  if v_cie9 is null or not exists (select from public.cat_cie9 c where c.codigo = v_cie9) then
    raise exception 'Falta la operación planeada: búscala y elígela del catálogo' using errcode = '22023';
  end if;
  v_op_texto := nullif(regexp_replace(btrim(coalesce(p_cirugia ->> 'procedimiento_texto', '')), '\s+', ' ', 'g'), '');
  v_op_texto := coalesce(v_op_texto, (select c.descripcion from public.cat_cie9 c where c.codigo = v_cie9));
  if length(v_op_texto) > 300 then
    raise exception 'La operación es demasiado larga (300 letras)' using errcode = '22023';
  end if;
  if nullif(p_cirugia ->> 'procedimiento_id', '') is not null then
    -- Solo uno del servicio de la sesión con ese mismo código; si no, se ignora.
    select cp.id into v_proc from public.cat_procedimientos cp
     where cp.id = (case when (p_cirugia ->> 'procedimiento_id') ~ '^[0-9a-fA-F-]{36}$'
                         then (p_cirugia ->> 'procedimiento_id')::uuid end)
       and cp.servicio_id = v_servicio and app.normalizar_cie9(cp.cie9mc) = v_cie9;
  end if;

  if jsonb_typeof(p_cirugia -> 'prioritaria') is distinct from 'boolean' then
    raise exception 'Falta la prioridad: prioritario o puede esperar' using errcode = '22023';
  end if;
  v_prioritaria := (p_cirugia ->> 'prioritaria')::boolean;
  v_ruta := p_cirugia ->> 'ruta';
  if v_ruta is null or v_ruta not in ('ambulatoria', 'con_ingreso') then
    raise exception 'Falta la ruta: ambulatoria o con ingreso' using errcode = '22023';
  end if;
  if nullif(p_cirugia ->> 'sangre_paquetes', '') is not null then
    if (p_cirugia ->> 'sangre_paquetes') !~ '^[0-9]{1,2}$' or (p_cirugia ->> 'sangre_paquetes')::integer not between 1 and 10 then
      raise exception 'Los paquetes de sangre van de 1 a 10' using errcode = '22023';
    end if;
    v_paquetes := (p_cirugia ->> 'sangre_paquetes')::integer;
    v_tipo_sangre := p_cirugia ->> 'sangre_tipo';
    if v_tipo_sangre is null or v_tipo_sangre not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar') then
      raise exception 'Falta el tipo de sangre (si no se sabe, «Sin tipificar»)' using errcode = '22023';
    end if;
  end if;

  -- Material: sí o no; si sí, qué (el pedido completo con sistemas llega en la etapa 5).
  if jsonb_typeof(p_material -> 'requiere') is distinct from 'boolean' then
    raise exception 'Falta decir si requiere material de osteosíntesis' using errcode = '22023';
  end if;
  v_requiere := (p_material ->> 'requiere')::boolean;
  if v_requiere and jsonb_typeof(p_material -> 'opciones') = 'array' then
    -- Q5A: el mismo panel de pedido (sistemas y piezas del catálogo, hasta tres opciones).
    v_pedido := app.material_opciones_validas(v_servicio, v_unidad, p_material -> 'opciones');
    v_material := v_pedido -> 0 ->> 'nombre';
    v_observaciones := app.material_observaciones_validas(p_material ->> 'observaciones');
  elsif v_requiere then
    v_material := nullif(regexp_replace(btrim(coalesce(p_material ->> 'texto', '')), '\s+', ' ', 'g'), '');
    if v_material is null then
      raise exception 'Falta qué material de osteosíntesis' using errcode = '22023';
    end if;
    if length(v_material) > 200 then
      raise exception 'El material es demasiado largo (200 letras)' using errcode = '22023';
    end if;
  end if;

  -- Incapacidad: sí o no; si sí, tipo y fecha de inicio. «Prolongada» la calcula la app.
  if jsonb_typeof(p_incapacidad -> 'tiene') is distinct from 'boolean' then
    raise exception 'Falta decir si tiene incapacidad' using errcode = '22023';
  end if;
  v_tiene_inc := (p_incapacidad ->> 'tiene')::boolean;
  if v_tiene_inc then
    if coalesce(p_incapacidad ->> 'tipo', '') not in ('riesgo_trabajo', 'enfermedad_general') then
      raise exception 'Falta el tipo de incapacidad: riesgo de trabajo o enfermedad general' using errcode = '22023';
    end if;
    v_tipo_inc := (p_incapacidad ->> 'tipo')::public.tipo_incapacidad;
    if coalesce(p_incapacidad ->> 'inicio', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Falta la fecha de inicio de la incapacidad' using errcode = '22023';
    end if;
    begin
      v_inicio_inc := (p_incapacidad ->> 'inicio')::date;
    exception when others then
      raise exception 'La fecha de inicio de la incapacidad no es válida' using errcode = '22023';
    end;
    if v_inicio_inc > v_hoy then
      raise exception 'La fecha de inicio de la incapacidad no puede ser después de hoy' using errcode = '22023';
    end if;
    if v_inicio_inc < date '2000-01-01' then
      raise exception 'La fecha de inicio de la incapacidad no es válida' using errcode = '22023';
    end if;
  end if;

  -- Protocolo: los tres puntos con palomita y fecha, y vigentes hoy. Todo lo que falte, junto.
  for v_punto in
    select * from (values (1, 'laboratorios', 'Laboratorios', v_cfg.laboratorios),
                          (2, 'vpo', 'Valoración preoperatoria', v_cfg.vpo),
                          (3, 'vpa', 'Valoración preanestésica', v_cfg.vpa)) x (n, k, nombre, meses)
     order by n
  loop
    v_ok := coalesce(jsonb_typeof(p_protocolo #> array[v_punto.k, 'ok']) = 'boolean'
                     and (p_protocolo #>> array[v_punto.k, 'ok'])::boolean, false);
    v_fecha := null;
    if coalesce(p_protocolo #>> array[v_punto.k, 'fecha'], '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      begin
        v_fecha := (p_protocolo #>> array[v_punto.k, 'fecha'])::date;
      exception when others then
        v_fecha := null;
      end;
    end if;
    if not v_ok and v_fecha is null then
      v_faltas := v_faltas || (v_punto.nombre || ': palomita y fecha');
    elsif not v_ok then
      v_faltas := v_faltas || (v_punto.nombre || ': falta la palomita');
    elsif v_fecha is null then
      v_faltas := v_faltas || (v_punto.nombre || ': falta la fecha');
    elsif v_fecha > v_hoy then
      v_faltas := v_faltas || (v_punto.nombre || ': la fecha no puede ser después de hoy');
    elsif v_fecha < date '2000-01-01' then
      v_faltas := v_faltas || (v_punto.nombre || ': la fecha no es válida');
    else
      v_vence := app.vence_protocolo(v_fecha, v_punto.meses);
      if v_vence <= v_hoy then
        v_faltas := v_faltas || (v_punto.nombre || ': venció el ' || app.fecha_en_llano(v_vence)
                                 || '; hace falta una nueva');
      end if;
    end if;
    v_fechas[v_punto.n] := v_fecha;
  end loop;
  if cardinality(v_faltas) > 0 then
    raise exception 'Todavía no se puede enviar. %', array_to_string(v_faltas, '. ') || '.'
      using errcode = '22023', hint = 'protocolo';
  end if;

  -- Paciente de la unidad por NSS + agregado (nunca de otra unidad); si no existe, se crea.
  insert into public.pacientes as p (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo, provisional)
  values (v_unidad, v_servicio, v_nss, v_agregado, v_nombre, app.agregado_sexo(v_agregado), false)
  on conflict (unidad_id, nss, (coalesce(agregado, '')))
    where nss is not null and fusionado_en_id is null
    do nothing
  returning p.id into v_paciente;
  if v_paciente is null then
    select p.id into v_paciente from public.pacientes p
     where p.unidad_id = v_unidad and p.nss = v_nss and p.agregado = v_agregado and p.fusionado_en_id is null
       for update;
  end if;
  if v_paciente is null then
    raise exception 'No se pudo registrar al paciente' using errcode = 'P0001';
  end if;
  if exists (select from public.estancias e
              where e.paciente_id = v_paciente and e.servicio_id = v_servicio and e.egreso_en is null
                and e.invalidada_en is null) then
    raise exception 'Este paciente está internado en el servicio: su cirugía va por la cola de piso'
      using errcode = 'P0001';
  end if;
  if exists (select from public.cirugias c
              where c.paciente_id = v_paciente and c.servicio_id = v_servicio and c.origen = 'externa'
                and c.estado in ('en_cola', 'programada', 'suspendida')) then
    raise exception 'Este paciente ya está en la cola de consulta externa del servicio' using errcode = 'P0001';
  end if;

  insert into public.cirugias
    (unidad_id, servicio_id, paciente_id, origen, solicitante_id, diagnostico_cie10, diagnostico_texto,
     procedimiento_planeado_id, procedimiento_planeado_cie9, procedimiento_planeado_texto, requiere_material,
     prioridad_solicitada, modalidad, sangre_paquetes, sangre_tipo, estado)
  values
    (v_unidad, v_servicio, v_paciente, 'externa', v_yo, v_cie10, v_dx_texto, v_proc, v_cie9, v_op_texto,
     v_requiere, v_prioritaria,
     case v_ruta when 'ambulatoria' then 'ambulatoria' else 'hospitalizacion' end::public.modalidad_cirugia,
     v_paquetes, v_tipo_sangre, 'en_cola')
  returning id into v_cirugia;

  if v_tiene_inc then
    insert into public.incapacidades (unidad_id, servicio_id, paciente_id, cirugia_id, tipo, inicio, capturada_por)
    values (v_unidad, v_servicio, v_paciente, v_cirugia, v_tipo_inc, v_inicio_inc, v_yo);
  end if;

  if v_requiere then
    insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado, solicitada_por,
                                             observaciones)
    values (v_unidad, v_servicio, 'externa', v_cirugia, v_material, 'solicitado', v_yo, v_observaciones)
    returning * into m;
    if v_pedido is not null then
      perform app.material_poner_opciones(m, v_pedido, v_yo);
    end if;
  end if;

  insert into public.solicitudes_externa
    (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha, declarado_por, enviada_el,
     clave_idempotencia)
  values (v_unidad, v_servicio, v_cirugia, v_edad, v_fechas[1], v_fechas[2], v_fechas[3], v_yo, v_hoy, p_clave)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function app.fn_solicitar_externa(jsonb, jsonb, jsonb, jsonb, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_solicitar_externa(jsonb, jsonb, jsonb, jsonb, jsonb, uuid) to authenticated;
