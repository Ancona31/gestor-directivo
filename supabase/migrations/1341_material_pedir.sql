-- 1341 · Material, etapa B: pedir, estados, marcar a mano y cambios de día u hora.
-- Origen: docs/especificacion/origen/material-de-osteosintesis.md (22-dic) y
-- origen/proveedor-de-material.md; especificación §7; plan técnico de Material §12.
--
-- Estados. Un proveedor contesta por clave; de ahí sale el de la opción y de ahí el del pedido:
--  · Opción: lo que marcó la jefatura a mano, si marcó; si no, con las claves que alguien trae por
--    contrato: alguna sin existencia → sin existencia; todas confirmadas (los dos proveedores, si son
--    dos) → confirmada; si no, pendiente. Una clave SIN contrato no cuenta: solo avisa a la jefatura.
--    Si ninguna tiene contrato, queda pendiente hasta que la jefatura la marque.
--  · Pedido: si la jefatura confirmó una opción a mano, «Confirmado» con esa; si no, manda la primera,
--    en orden, que no esté sin existencia: confirmada → «Confirmado · opción N»; pendiente →
--    «Solicitado». Todas sin existencia → «Sin existencia» (la cirugía sigue programada).
--  · Sin pedido: «No requiere», «Sin contestar» o «Falta pedir», de lo que ya contestó Piso (0968) o
--    dice la cirugía.
--
-- Para la app (servicio y unidad de la sesión en la primera línea):
--  · app.fn_pedir_material(p_cirugia uuid, p_estancia uuid, p_opciones jsonb, p_observaciones text,
--      p_version integer, p_clave uuid) → jsonb {solicitud_id, version, estado, nombre, folio,
--      conservadas, repetido}. Una de las dos: la cirugía abierta o el paciente de Piso. p_opciones: 1 a
--      3, en orden: {sistema_id | null, renglones: [{tipo:'pieza', clave, medida?, cantidad?,
--      complemento?} | {tipo:'juego', juego_id}]}. Jefe, suplente, médico de base y residente. p_version:
--      la de la solicitud a la vista; obligatoria si ya hay pedido del panel (40001 si cambió). La misma
--      p_clave es el mismo pedido. Las opciones que no cambiaron conservan su respuesta, aunque cambien
--      de lugar. En Piso cumple el pendiente «Material de osteosíntesis» con el mecanismo de 0642.
--  · app.pedido_material(p_cirugia uuid, p_estancia uuid) → jsonb: siempre dice el estado; con pedido,
--      sus opciones. Proveedores y «sin contrato», solo a la jefatura. Nunca precios.
--  · app.estados_material(p_cirugias uuid[], p_estancias uuid[]) → una fila por cada id del servicio:
--      la insignia de colas y bloques, en una sola consulta.
--  · app.vale_material(p_cirugia uuid, p_estancia uuid) → jsonb: lo que lleva el papel.
--  · app.fn_marcar_opcion_material(p_opcion uuid, p_estado text, p_version integer) → jsonb. Jefe o
--      suplente: 'confirmada', 'sin_existencia' o 'pendiente' (quita la marca). Queda a su nombre.
--  · app.fn_marcar_material (0902, misma firma y mismo resultado): sobre un pedido del panel marca sus
--      opciones; sobre uno en texto hace lo de siempre.
--
-- Cambios (disparadores, valen por cualquier camino que mueva la cirugía):
--  · Otro día, sin fecha o suspendida → «Solicitado»: cada respuesta pasa a `estado_anterior` y la
--    marca a mano se quita. Otra hora, turno o sala el mismo día → no cambia nada; queda señalado.
--    Se revisan al confirmar la transacción, comparando con el día que se guardó: un ir y venir dentro
--    del mismo movimiento no cuenta.
--  · app.fn_pedir_material_simple (0980) sobre un pedido del panel: con texto propio lo sustituye (las
--    opciones se anulan); sin texto («Material a medida», su valor de fábrica) lo deja como está.
--
-- Varias unidades: cada función toma servicio y unidad de la sesión (o de la fila que procesa) y busca
-- cada id dentro de ellos; «hoy» con app.hoy_del_servicio.

-- ── 1. Internas: a quién, para cuándo ───────────────────────────────────────────────────────────
-- La cirugía, la estancia y la solicitud viva que corresponden a lo que se pidió leer o cambiar.
create or replace function app.material_destino(p_servicio uuid, p_unidad uuid, p_cirugia uuid, p_estancia uuid,
                                                out c public.cirugias, out e public.estancias,
                                                out m public.solicitudes_material)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if num_nonnulls(p_cirugia, p_estancia) <> 1 then
    raise exception 'Elige la cirugía o el paciente' using errcode = '22023';
  end if;
  if p_cirugia is not null then
    select * into c from public.cirugias x
     where x.id = p_cirugia and x.servicio_id = p_servicio and x.unidad_id = p_unidad;
    if c.id is null then
      raise exception 'Cirugía no encontrada' using errcode = 'P0002';
    end if;
    if c.estancia_id is not null then
      select * into e from public.estancias x
       where x.id = c.estancia_id and x.servicio_id = p_servicio and x.unidad_id = p_unidad;
    end if;
  else
    select * into e from public.estancias x
     where x.id = p_estancia and x.servicio_id = p_servicio and x.unidad_id = p_unidad and x.invalidada_en is null;
    if e.id is null then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    -- Su cirugía viva, si ya la tiene.
    select * into c from public.cirugias x
     where x.estancia_id = e.id and x.servicio_id = p_servicio and x.estado in ('en_cola', 'programada', 'suspendida')
     order by (x.estado = 'programada') desc, x.creado_en desc, x.id limit 1;
  end if;
  if c.id is not null then
    select * into m from public.solicitudes_material x
     where x.servicio_id = p_servicio and x.cirugia_id = c.id and x.anulada_en is null;
  end if;
  -- La que se pidió en Piso y espera cirugía.
  if m.id is null and e.id is not null and (c.id is null or c.estado in ('en_cola', 'programada', 'suspendida')) then
    select * into m from public.solicitudes_material x
     where x.servicio_id = p_servicio and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
     order by x.creado_en desc, x.id limit 1;
  end if;
end $$;
revoke all on function app.material_destino(uuid, uuid, uuid, uuid) from public, anon, authenticated, service_role;

create or replace function app.material_pedido_de(p_solicitud uuid, p_servicio uuid)
returns public.solicitud_material_pedidos
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select * from public.solicitud_material_pedidos x
   where x.solicitud_id = p_solicitud and x.servicio_id = p_servicio and x.anulado_en is null
$$;
revoke all on function app.material_pedido_de(uuid, uuid) from public, anon, authenticated, service_role;

-- El día de la cirugía: el de su programación viva; en una urgencia abierta sin lugar, el de su guardia.
create or replace function app.material_cuando(m public.solicitudes_material, out dia date, out inicio timestamptz,
                                               out turno public.turno_quirurgico, out sala_id uuid)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if m.cirugia_id is null then
    return;
  end if;
  select p.fecha, p.inicio, p.turno, p.sala_id into dia, inicio, turno, sala_id
    from public.programaciones_quirofano p
   where p.cirugia_id = m.cirugia_id and p.servicio_id = m.servicio_id and p.liberada_en is null;
  if dia is null then
    select u.guardia into dia
      from public.cirugia_urgencias u
      join public.cirugias c on c.id = u.cirugia_id and c.servicio_id = u.servicio_id
     where u.cirugia_id = m.cirugia_id and u.servicio_id = m.servicio_id and u.anulada_en is null
       and app.cirugia_abierta(c);
  end if;
end $$;
revoke all on function app.material_cuando(public.solicitudes_material) from public, anon, authenticated, service_role;

-- Con qué día se busca el contrato de lo que no tiene fecha: «sin fecha, pasa solo al proveedor
-- nuevo» (§8). Es hoy o, si ya se subió el contrato siguiente, el día en que empieza.
create or replace function app.material_dia_sin_fecha(p_servicio uuid) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select greatest(app.hoy_del_servicio(p_servicio),
                  (select max(k.vigente_desde) from public.contratos_material k
                    where k.servicio_id = p_servicio and k.activo and k.desactivado_en is null))
$$;
revoke all on function app.material_dia_sin_fecha(uuid) from public, anon, authenticated, service_role;

-- ── 2. Internas: estados y proveedor ────────────────────────────────────────────────────────────
create or replace function app.material_recalcular(p_solicitud uuid) returns public.solicitudes_material
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.solicitudes_material;
  o public.solicitud_material_opciones;
  v_estado public.estado_material;
  v_via text;
  v_por uuid;
  v_en timestamptz;
begin
  select * into m from public.solicitudes_material x where x.id = p_solicitud for update;
  if m.id is null or m.anulada_en is not null or (app.material_pedido_de(m.id, m.servicio_id)).id is null then
    return m;
  end if;
  update public.solicitud_material_opciones op
     set estado = x.e
    from (select y.id,
                 coalesce(y.mano, (
                   select case when bool_or(k.estado = 'sin_existencia') then 'sin_existencia'
                               when bool_and(k.estado = 'confirmada') then 'confirmada' end
                     from public.solicitud_material_claves k
                    where k.opcion_id = y.id and k.servicio_id = y.servicio_id and k.empresa_id is not null),
                 'pendiente') as e
            from public.solicitud_material_opciones y
           where y.solicitud_id = m.id and y.servicio_id = m.servicio_id and y.anulada_en is null) x
   where op.id = x.id and op.estado <> x.e;
  -- La que confirmó la jefatura; si no, la primera en orden que no esté sin existencia.
  select op.* into o from public.solicitud_material_opciones op
   where op.solicitud_id = m.id and op.servicio_id = m.servicio_id and op.anulada_en is null
     and op.estado <> 'sin_existencia'
   order by coalesce(op.mano = 'confirmada', false) desc, op.orden limit 1;
  v_estado := case when o.id is null then 'sin_existencia'
                   when o.estado = 'confirmada' then 'confirmado' else 'solicitado' end;
  if v_estado = 'confirmado' then
    if o.mano is not null then
      v_via := 'jefe'; v_por := o.mano_por; v_en := o.mano_en;
    else
      v_via := 'proveedor';
      select k.respondida_por, k.respondida_en into v_por, v_en from public.solicitud_material_claves k
       where k.opcion_id = o.id and k.servicio_id = m.servicio_id and k.empresa_id is not null
       order by k.respondida_en desc, k.id limit 1;
    end if;
  end if;
  -- Siempre se toca la solicitud (versión): avisa a los tableros y mueve la huella.
  update public.solicitudes_material
     set estado = v_estado, opcion_confirmada = case when v_estado = 'confirmado' then o.orden end,
         confirmada_via = v_via, confirmada_por = v_por, confirmada_en = v_en
   where id = m.id returning * into m;
  return m;
end $$;
revoke all on function app.material_recalcular(uuid) from public, anon, authenticated, service_role;

-- Quién trae cada clave en ese día. La que cambia de proveedor pierde su respuesta (y la marca a mano
-- de su opción); las demás se quedan como estaban.
create or replace function app.material_resolver(p_solicitud uuid) returns public.solicitudes_material
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.solicitudes_material;
  v_opciones uuid[];
begin
  select * into m from public.solicitudes_material x where x.id = p_solicitud;
  if m.id is null or m.anulada_en is not null then
    return m;
  end if;
  with quien as (
    select r.* from app.proveedores_de_claves(
      m.servicio_id,
      array(select distinct k.clave from public.solicitud_material_claves k
              join public.solicitud_material_opciones o on o.id = k.opcion_id and o.servicio_id = k.servicio_id
             where k.solicitud_id = m.id and k.servicio_id = m.servicio_id and o.anulada_en is null),
      coalesce((app.material_cuando(m)).dia, app.material_dia_sin_fecha(m.servicio_id))) r
  ), cambian as (
    select k.id, k.opcion_id, r.empresa_id, r.contrato_id, k.empresa_id is distinct from r.empresa_id as otra
      from public.solicitud_material_claves k
      join public.solicitud_material_opciones o on o.id = k.opcion_id and o.servicio_id = k.servicio_id
      join quien r on r.clave = k.clave
     where k.solicitud_id = m.id and k.servicio_id = m.servicio_id and o.anulada_en is null
       and (k.empresa_id is distinct from r.empresa_id or k.contrato_id is distinct from r.contrato_id)
  ), hechas as (
    update public.solicitud_material_claves k
       set empresa_id = c.empresa_id, contrato_id = c.contrato_id,
           estado = case when c.otra then 'pendiente' else k.estado end,
           respondida_por = case when not c.otra then k.respondida_por end,
           respondida_en = case when not c.otra then k.respondida_en end,
           nota = case when not c.otra then k.nota end,
           estado_anterior = case when not c.otra then k.estado_anterior end,
           nota_anterior = case when not c.otra then k.nota_anterior end
      from cambian c where k.id = c.id
    returning c.opcion_id, c.otra
  )
  select array_agg(distinct h.opcion_id) into v_opciones from hechas h where h.otra;
  update public.solicitud_material_opciones
     set mano = null, mano_por = null, mano_en = null
   where id = any (v_opciones) and servicio_id = m.servicio_id and mano is not null;
  return app.material_recalcular(m.id);
end $$;
revoke all on function app.material_resolver(uuid) from public, anon, authenticated, service_role;

-- Quita las respuestas para volver a pedirlas; lo que cada proveedor marcó se le enseñará ya puesto.
create or replace function app.material_reconfirmar(p_solicitud uuid, p_servicio uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.solicitud_material_claves
     set estado = 'pendiente', estado_anterior = estado, nota_anterior = nota, nota = null,
         respondida_por = null, respondida_en = null
   where solicitud_id = p_solicitud and servicio_id = p_servicio and estado <> 'pendiente';
  update public.solicitud_material_opciones
     set mano = null, mano_por = null, mano_en = null
   where solicitud_id = p_solicitud and servicio_id = p_servicio and anulada_en is null and mano is not null;
end $$;
revoke all on function app.material_reconfirmar(uuid, uuid) from public, anon, authenticated, service_role;

-- Pone el pedido al día con su cirugía.
create or replace function app.material_al_dia(p_solicitud uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.solicitudes_material;
  p public.solicitud_material_pedidos;
  q record;
begin
  select * into m from public.solicitudes_material x where x.id = p_solicitud for update;
  if m.id is null or m.anulada_en is not null then
    return;
  end if;
  p := app.material_pedido_de(m.id, m.servicio_id);
  if p.id is null then
    return;
  end if;
  q := app.material_cuando(m);
  if q.dia is distinct from p.dia then
    update public.solicitud_material_pedidos
       set dia = q.dia, inicio = q.inicio, turno = q.turno, sala_id = q.sala_id,
           dia_antes = coalesce(p.dia, p.dia_antes), inicio_antes = null, turno_antes = null, sala_antes = null,
           hora_cambio_en = null
     where id = p.id;
    perform app.material_reconfirmar(m.id, m.servicio_id);
    perform app.material_resolver(m.id);
  elsif q.dia is not null and (q.inicio, q.turno, q.sala_id) is distinct from (p.inicio, p.turno, p.sala_id) then
    if p.inicio is null or (p.hora_cambio_en is not null
        and (q.inicio, q.turno, q.sala_id) is not distinct from (p.inicio_antes, p.turno_antes, p.sala_antes)) then
      -- Primera hora que se le conoce, o regresó a la de antes: no hay nada que señalar.
      update public.solicitud_material_pedidos
         set inicio = q.inicio, turno = q.turno, sala_id = q.sala_id,
             inicio_antes = null, turno_antes = null, sala_antes = null, hora_cambio_en = null
       where id = p.id;
    else
      update public.solicitud_material_pedidos
         set inicio = q.inicio, turno = q.turno, sala_id = q.sala_id,
             inicio_antes = p.inicio, turno_antes = p.turno, sala_antes = p.sala_id, hora_cambio_en = clock_timestamp()
       where id = p.id;
    end if;
    perform app.material_recalcular(m.id);
  end if;
end $$;
revoke all on function app.material_al_dia(uuid) from public, anon, authenticated, service_role;

-- La programación nace, se mueve o se libera; o la solicitud de Piso se ata a su cirugía.
create or replace function app.material_tras_mover() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_table_name = 'solicitudes_material' then
    perform app.material_al_dia(new.id);
  elsif new.cirugia_id is not null then
    perform app.material_al_dia(x.id) from public.solicitudes_material x
      where x.servicio_id = new.servicio_id and x.cirugia_id = new.cirugia_id and x.anulada_en is null;
  end if;
  return null;
end $$;
revoke all on function app.material_tras_mover() from public, anon, authenticated, service_role;
create constraint trigger material_al_dia_alta after insert on public.programaciones_quirofano
  deferrable initially deferred for each row execute function app.material_tras_mover();
create constraint trigger material_al_dia after update on public.programaciones_quirofano
  deferrable initially deferred for each row
  when ((new.fecha, new.inicio, new.turno, new.sala_id, new.liberada_en)
        is distinct from (old.fecha, old.inicio, old.turno, old.sala_id, old.liberada_en))
  execute function app.material_tras_mover();
create constraint trigger material_al_dia after update on public.solicitudes_material
  deferrable initially deferred for each row when (new.cirugia_id is distinct from old.cirugia_id)
  execute function app.material_tras_mover();

-- Lo que se pide en texto (0980) sobre un pedido del panel.
create or replace function app.material_pedido_en_texto() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(current_setting('app.material_pidiendo', true), '') = 'on'
     or (app.material_pedido_de(new.id, new.servicio_id)).id is null then
    return new;
  end if;
  if new.nombre = 'Material a medida' then
    new.nombre := old.nombre;
    new.estado := old.estado;
    new.opcion_confirmada := old.opcion_confirmada;
    new.confirmada_por := old.confirmada_por;
    new.confirmada_en := old.confirmada_en;
    new.confirmada_via := old.confirmada_via;
  else
    update public.solicitud_material_opciones set anulada_en = now()
     where solicitud_id = new.id and servicio_id = new.servicio_id and anulada_en is null;
    update public.solicitud_material_pedidos set anulado_en = now()
     where solicitud_id = new.id and servicio_id = new.servicio_id and anulado_en is null;
  end if;
  return new;
end $$;
revoke all on function app.material_pedido_en_texto() from public, anon, authenticated, service_role;
create trigger pedido_en_texto before update of nombre on public.solicitudes_material
  for each row when (new.nombre is distinct from old.nombre) execute function app.material_pedido_en_texto();

-- ── 3. Validar lo que se pide ───────────────────────────────────────────────────────────────────
create or replace function app.material_texto_corto(p_texto text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select nullif(regexp_replace(btrim(coalesce(p_texto, '')), '\s+', ' ', 'g'), '')
$$;
revoke all on function app.material_texto_corto(text) from public, anon, authenticated, service_role;

-- El nombre de una pieza con su medida: «Clavillo de Kirschner liso 1.0–2.5 mm» + «2.0 mm» →
-- «Clavillo de Kirschner liso 2.0 mm» (como nombreDeRenglon en src/lib/material/sistemas.ts).
create or replace function app.material_nombre_con_medida(p_nombre text, p_medida text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_medida is null then p_nombre
              else regexp_replace(p_nombre, '\s+\d+(?:\.\d+)?\s*[–-]\s*\d+(?:\.\d+)?\s*mm$', '') || ' ' || p_medida end
$$;
revoke all on function app.material_nombre_con_medida(text, text) from public, anon, authenticated, service_role;

-- Normaliza p_opciones (o dice en llano qué está mal, 22023 con pista 'material').
create or replace function app.material_opciones_validas(p_servicio uuid, p_unidad uuid, p_opciones jsonb)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  o jsonb;
  r jsonb;
  n integer := 0;
  i integer;
  s public.sistemas_material;
  g public.juegos_material;
  v_clave text;
  v_nombre text;
  v_medida text;
  v_comp text;
  v_cant integer;
  v_vista text;
  v_vistas text[];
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
      if (o ->> 'sistema_id') ~* v_uuid then
        select * into s from public.sistemas_material x
         where x.id = (o ->> 'sistema_id')::uuid and x.servicio_id = p_servicio and x.unidad_id = p_unidad;
      end if;
      -- Un sistema que la jefatura desactivó ya no se pide; el que ya estaba pedido se conserva.
      if s.id is null then
        raise exception 'Ese sistema ya no se puede pedir (opción %)', n using errcode = '22023', hint = 'material';
      end if;
    end if;
    if jsonb_typeof(o -> 'renglones') is distinct from 'array' or jsonb_array_length(o -> 'renglones') = 0 then
      raise exception 'Deja al menos una pieza en la opción %', n using errcode = '22023', hint = 'material';
    end if;
    if jsonb_array_length(o -> 'renglones') > 80 then
      raise exception 'La opción % tiene demasiadas piezas (80)', n using errcode = '22023', hint = 'material';
    end if;
    v_vistas := '{}';
    v_renglones := '[]'::jsonb;
    i := 0;
    for r in select x from jsonb_array_elements(o -> 'renglones') x loop
      i := i + 1;
      if jsonb_typeof(r) <> 'object' or coalesce(r ->> 'tipo', '') not in ('pieza', 'juego') then
        raise exception 'Revisa las piezas de la opción %', n using errcode = '22023', hint = 'material';
      end if;
      if r ->> 'tipo' = 'pieza' then
        v_clave := app.clave_material_canonica(r ->> 'clave');
        select coalesce(k.nombre_corto, c.nombre_corto, c.descripcion) into v_nombre
          from public.claves_material_nacional c
          left join public.claves_material k on k.clave = c.clave and k.servicio_id = p_servicio and k.unidad_id = p_unidad
         where c.clave = v_clave;
        if not found then
          raise exception 'Esa clave no está en el catálogo (opción %)', n using errcode = '22023', hint = 'material';
        end if;
        v_medida := app.material_texto_corto(r ->> 'medida');
        v_comp := app.material_texto_corto(r ->> 'complemento');
        if length(v_medida) > 20 then
          raise exception 'La medida cabe en 20 letras (opción %)', n using errcode = '22023', hint = 'material';
        end if;
        if length(v_comp) > 120 then
          raise exception 'Las medidas caben en 120 letras (opción %)', n using errcode = '22023', hint = 'material';
        end if;
        v_cant := null;
        if coalesce(jsonb_typeof(r -> 'cantidad'), 'null') <> 'null' then
          if jsonb_typeof(r -> 'cantidad') <> 'number' or (r ->> 'cantidad') !~ '^[1-9][0-9]?$' then
            raise exception '«¿Cuántas vas a ocupar?» va de 1 a 99 (opción %)', n using errcode = '22023', hint = 'material';
          end if;
          v_cant := (r ->> 'cantidad')::integer;
        end if;
        v_nombre := left(app.material_nombre_con_medida(v_nombre, v_medida), 200);
        v_vista := v_clave || '|' || app.medida_material_comparable(v_medida) || '|' || app.medida_material_comparable(v_comp);
        if v_vista = any (v_vistas) then
          raise exception '% está dos veces en la opción %: ponle otra medida', v_nombre, n
            using errcode = '22023', hint = 'material';
        end if;
        v_renglones := v_renglones || jsonb_build_object('orden', i, 'tipo', 'pieza', 'clave', v_clave,
          'nombre', v_nombre, 'medida', v_medida, 'cantidad', v_cant, 'complemento', v_comp);
      else
        g := null;
        if coalesce(r ->> 'juego_id', '') ~* v_uuid then
          select * into g from public.juegos_material j
           where j.id = (r ->> 'juego_id')::uuid and j.servicio_id = p_servicio and j.unidad_id = p_unidad;
        end if;
        if g.id is null or not exists (select from app.claves_de_juego(p_servicio, g.id)) then
          raise exception 'Ese juego completo ya no se puede pedir (opción %)', n using errcode = '22023', hint = 'material';
        end if;
        v_vista := g.id::text;
        if v_vista = any (v_vistas) then
          raise exception '% está dos veces en la opción %', g.nombre, n using errcode = '22023', hint = 'material';
        end if;
        v_renglones := v_renglones || jsonb_build_object('orden', i, 'tipo', 'juego', 'juego_id', g.id, 'nombre', g.nombre);
      end if;
      v_vistas := v_vistas || v_vista;
    end loop;
    v_salida := v_salida || jsonb_build_object('orden', n, 'sistema_id', s.id, 'activo', coalesce(s.activo, true),
      'nombre', coalesce(s.nombre, 'Material a medida'), 'renglones', v_renglones);
  end loop;
  return v_salida;
end $$;
revoke all on function app.material_opciones_validas(uuid, uuid, jsonb) from public, anon, authenticated, service_role;

-- Qué se pide en una opción, sin importar en qué lugar va: dos con la misma firma son la misma.
create or replace function app.material_firma_opcion(p_sistema uuid, p_renglones jsonb) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(p_sistema::text, '-') || ';' || string_agg(x.r, ';' order by x.r)
    from (select concat_ws('|', y ->> 'tipo', coalesce(y ->> 'clave', y ->> 'juego_id'),
                           app.medida_material_comparable(y ->> 'medida'), coalesce(y ->> 'cantidad', '-'),
                           app.medida_material_comparable(y ->> 'complemento')) as r
            from jsonb_array_elements(p_renglones) y) x
$$;
revoke all on function app.material_firma_opcion(uuid, jsonb) from public, anon, authenticated, service_role;

create or replace function app.material_renglones_de(p_opcion uuid, p_servicio uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('tipo', r.tipo, 'clave', r.clave, 'juego_id', r.juego_id,
                                               'nombre', r.nombre, 'medida', r.medida, 'cantidad', r.cantidad,
                                               'complemento', r.complemento) order by r.orden), '[]'::jsonb)
    from public.solicitud_material_renglones r
   where r.opcion_id = p_opcion and r.servicio_id = p_servicio
$$;
revoke all on function app.material_renglones_de(uuid, uuid) from public, anon, authenticated, service_role;

-- Deja vivas las opciones pedidas: la que no cambió se queda (con sus respuestas), las demás se
-- anulan y nacen otras. Devuelve cuántas se conservaron.
create or replace function app.material_poner_opciones(m public.solicitudes_material, p_opciones jsonb, p_quien uuid)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  o jsonb;
  r jsonb;
  v_opcion uuid;
  v_renglon uuid;
  v_quedan jsonb := '{}'::jsonb;
  v_nuevas jsonb := '[]'::jsonb;
begin
  for o in select x from jsonb_array_elements(p_opciones) x loop
    select y.id into v_opcion from public.solicitud_material_opciones y
     where y.solicitud_id = m.id and y.servicio_id = m.servicio_id and y.anulada_en is null
       and not v_quedan ? y.id::text
       and app.material_firma_opcion(y.sistema_id, app.material_renglones_de(y.id, y.servicio_id))
           = app.material_firma_opcion((o ->> 'sistema_id')::uuid, o -> 'renglones')
     order by (y.orden = (o ->> 'orden')::integer) desc, y.orden limit 1;
    if v_opcion is not null then
      v_quedan := v_quedan || jsonb_build_object(v_opcion::text, o -> 'orden');
    elsif not (o ->> 'activo')::boolean then
      raise exception 'Ese sistema ya no se puede pedir (opción %)', o ->> 'orden' using errcode = '22023', hint = 'material';
    else
      v_nuevas := v_nuevas || o;
    end if;
  end loop;
  update public.solicitud_material_opciones set anulada_en = now()
   where solicitud_id = m.id and servicio_id = m.servicio_id and anulada_en is null and not v_quedan ? id::text;
  update public.solicitud_material_opciones set orden = (v_quedan ->> id::text)::smallint
   where solicitud_id = m.id and servicio_id = m.servicio_id and anulada_en is null
     and orden <> (v_quedan ->> id::text)::smallint;
  for o in select x from jsonb_array_elements(v_nuevas) x loop
    insert into public.solicitud_material_opciones (unidad_id, servicio_id, solicitud_id, orden, sistema_id, nombre, creado_por)
    values (m.unidad_id, m.servicio_id, m.id, (o ->> 'orden')::smallint, (o ->> 'sistema_id')::uuid, o ->> 'nombre', p_quien)
    returning id into v_opcion;
    for r in select x from jsonb_array_elements(o -> 'renglones') x loop
      insert into public.solicitud_material_renglones (unidad_id, servicio_id, opcion_id, orden, tipo, clave, juego_id,
                                                      nombre, medida, cantidad, complemento)
      values (m.unidad_id, m.servicio_id, v_opcion, (r ->> 'orden')::smallint, r ->> 'tipo', r ->> 'clave',
              (r ->> 'juego_id')::uuid, r ->> 'nombre', r ->> 'medida', (r ->> 'cantidad')::smallint, r ->> 'complemento')
      returning id into v_renglon;
      insert into public.solicitud_material_claves (unidad_id, servicio_id, solicitud_id, opcion_id, renglon_id, clave)
      select m.unidad_id, m.servicio_id, m.id, v_opcion, v_renglon, x.clave
        from (select r ->> 'clave' as clave where r ->> 'tipo' = 'pieza'
              union
              select j.clave from app.claves_de_juego(m.servicio_id, (r ->> 'juego_id')::uuid) j
               where r ->> 'tipo' = 'juego') x;
    end loop;
  end loop;
  return (select count(*) from jsonb_object_keys(v_quedan));
end $$;
revoke all on function app.material_poner_opciones(public.solicitudes_material, jsonb, uuid) from public, anon, authenticated, service_role;

-- ── 4. Pedir ────────────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_pedir_material(p_cirugia uuid, p_estancia uuid, p_opciones jsonb,
                                                 p_observaciones text default null, p_version integer default null,
                                                 p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_quien uuid := app.personal_actual();
  d record;
  m public.solicitudes_material;
  p public.solicitud_material_pedidos;
  q record;
  v_pendiente public.pendientes;
  v_opciones jsonb;
  v_obs text := app.material_texto_corto(p_observaciones);
  v_conservadas integer;
begin
  -- Uno a la vez por cirugía o por paciente.
  perform 1 from public.cirugias x where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  perform 1 from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  d := app.material_destino(v_servicio, v_unidad, p_cirugia, p_estancia);
  if (d.m).id is not null then
    select * into m from public.solicitudes_material x where x.id = (d.m).id and x.servicio_id = v_servicio for update;
    p := app.material_pedido_de(m.id, v_servicio);
  end if;
  if p.id is not null and p_clave is not null and p.clave_idempotencia = p_clave then
    return jsonb_build_object('solicitud_id', m.id, 'version', m.version, 'estado', m.estado, 'nombre', m.nombre,
                              'folio', p.folio, 'conservadas', 0, 'repetido', true);
  end if;
  if (d.c).id is not null and (d.c).estado not in ('en_cola', 'programada', 'suspendida') then
    raise exception 'Esta cirugía ya no admite cambios de material' using errcode = 'P0001', hint = 'estado';
  end if;
  if (d.c).id is null and (d.e).egreso_en is not null then
    raise exception 'Este paciente ya egresó' using errcode = 'P0001', hint = 'estado';
  end if;
  if m.id is not null and m.version is distinct from p_version and (p.id is not null or p_version is not null) then
    raise exception 'Alguien cambió este pedido; vuelve a abrirlo' using errcode = '40001', hint = 'conflicto_version';
  end if;
  v_opciones := app.material_opciones_validas(v_servicio, v_unidad, p_opciones);
  if length(v_obs) > 300 then
    raise exception 'Las observaciones caben en 300 letras' using errcode = '22023', hint = 'material';
  end if;

  -- Lo que ya hacía 0980: la respuesta de Piso queda en «Sí» y su pendiente se da por solicitado (0642).
  if (d.e).id is not null and (d.e).egreso_en is null then
    if (d.e).requiere_material is distinct from true then
      update public.estancias
         set requiere_material = true, requiere_material_en = now(), requiere_material_por = v_quien
       where id = (d.e).id and servicio_id = v_servicio;
    end if;
    select * into v_pendiente from public.pendientes x
     where x.estancia_id = (d.e).id and x.servicio_id = v_servicio and x.tipo = 'material_osteosintesis' and x.estado = 'abierto'
     order by x.creado_en desc, x.id limit 1 for update;
    if v_pendiente.id is not null then
      perform app.registrar_solicitud(v_pendiente, 'sin_imprimir', null, null, null);
    end if;
  end if;
  if (d.c).id is not null and not (d.c).requiere_material then
    update public.cirugias set requiere_material = true where id = (d.c).id and servicio_id = v_servicio;
  end if;

  perform set_config('app.material_pidiendo', 'on', true);
  if m.id is null then
    -- La de Piso se ata a su cirugía al programarla (0902); la de consulta externa, desde ya.
    insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, pendiente_id,
                                             nombre, estado, solicitada_por)
    values (v_unidad, v_servicio,
            (case when (d.c).origen = 'urgencia' then 'urgencia'
                  when (d.e).id is null then 'externa' else 'piso' end)::public.origen_material,
            case when (d.e).id is null or (d.c).estado in ('programada', 'suspendida') then (d.c).id end,
            (d.e).id, v_pendiente.id, v_opciones -> 0 ->> 'nombre', 'solicitado', v_quien)
    returning * into m;
  else
    update public.solicitudes_material
       set nombre = v_opciones -> 0 ->> 'nombre', solicitada_por = v_quien, solicitada_en = now(),
           pendiente_id = coalesce(pendiente_id, v_pendiente.id)
     where id = m.id returning * into m;
  end if;
  perform set_config('app.material_pidiendo', '', true);

  if p.id is null then
    q := app.material_cuando(m);
    perform pg_advisory_xact_lock(hashtextextended('material_folio:' || v_servicio::text, 0));
    insert into public.solicitud_material_pedidos (unidad_id, servicio_id, solicitud_id, folio, observaciones,
                                                   clave_idempotencia, dia, inicio, turno, sala_id, creado_por)
    values (v_unidad, v_servicio, m.id,
            (select coalesce(max(x.folio), 0) + 1 from public.solicitud_material_pedidos x where x.servicio_id = v_servicio),
            v_obs, p_clave, q.dia, q.inicio, q.turno, q.sala_id, v_quien)
    returning * into p;
  else
    update public.solicitud_material_pedidos
       set observaciones = v_obs, clave_idempotencia = coalesce(p_clave, clave_idempotencia)
     where id = p.id returning * into p;
  end if;
  v_conservadas := app.material_poner_opciones(m, v_opciones, v_quien);
  m := app.material_resolver(m.id);
  return jsonb_build_object('solicitud_id', m.id, 'version', m.version, 'estado', m.estado, 'nombre', m.nombre,
                            'folio', p.folio, 'conservadas', v_conservadas, 'repetido', false);
end $$;
revoke all on function app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid) to authenticated;
comment on function app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid) is
  'Pide o cambia el material de una cirugía o de un paciente de Piso con hasta tres opciones (1341). Nadie elige proveedor. Las opciones que no cambian conservan su respuesta. Idempotente por clave.';

-- ── 5. Leer ─────────────────────────────────────────────────────────────────────────────────────
-- 'solicitado', 'confirmado', 'sin_existencia', 'falta_pedir', 'no_requiere' o 'sin_contestar'.
create or replace function app.material_estado_de(c public.cirugias, e public.estancias, m public.solicitudes_material)
returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j jsonb;
begin
  if m.id is not null then
    return m.estado::text;
  end if;
  if e.id is null then
    return case when coalesce(c.requiere_material, false) then 'falta_pedir' else 'no_requiere' end;
  end if;
  j := app.material_de_estancia(e);
  -- El vale de Piso en papel (0642), que todavía no tiene solicitud propia.
  if (j ->> 'solicitado')::boolean and j ->> 'solicitud_id' is null then
    return 'solicitado';
  end if;
  if coalesce(c.requiere_material, false) or e.requiere_material
     or ((j ->> 'requiere')::boolean and j ->> 'solicitud_id' is null) then
    return 'falta_pedir';
  end if;
  return case when e.requiere_material is null then 'sin_contestar' else 'no_requiere' end;
end $$;
revoke all on function app.material_estado_de(public.cirugias, public.estancias, public.solicitudes_material) from public, anon, authenticated, service_role;

-- Urgencia abierta o programada para hoy (o ya pasó): no se pide confirmación; vale el papel.
create or replace function app.material_sin_confirmar(c public.cirugias, p_dia date) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select c.id is not null and ((c.origen = 'urgencia' and app.cirugia_abierta(c))
                               or coalesce(p_dia <= app.hoy_del_servicio(c.servicio_id), false))
$$;
revoke all on function app.material_sin_confirmar(public.cirugias, date) from public, anon, authenticated, service_role;

-- El nombre corto con que el servicio conoce una clave.
create or replace function app.material_nombre_de(p_servicio uuid, p_clave text) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(k.nombre_corto, c.nombre_corto, c.descripcion)
    from public.claves_material_nacional c
    left join public.claves_material k on k.clave = c.clave and k.servicio_id = p_servicio
   where c.clave = p_clave
$$;
revoke all on function app.material_nombre_de(uuid, text) from public, anon, authenticated, service_role;

create or replace function app.pedido_material(p_cirugia uuid, p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  v_jefe boolean := coalesce(app.es_jefe(), false);
  d record;
  m public.solicitudes_material;
  p public.solicitud_material_pedidos;
  q record;
  j jsonb;
  v_estado text;
begin
  d := app.material_destino(v_servicio, v_unidad, p_cirugia, p_estancia);
  m := d.m;
  v_estado := app.material_estado_de(d.c, d.e, m);
  if m.id is null and v_estado = 'solicitado' then
    j := app.material_de_estancia(d.e);
  end if;
  if m.id is not null then
    p := app.material_pedido_de(m.id, v_servicio);
  end if;
  q := app.material_cuando(m);
  return jsonb_build_object(
    'cirugia_id', (d.c).id, 'estancia_id', (d.e).id, 'estado', v_estado, 'es_jefe', v_jefe,
    'solicitud_id', m.id, 'version', m.version,
    'nombre', coalesce(m.nombre, j ->> 'nombre'),
    'opcion_confirmada', m.opcion_confirmada,
    'solicitada_en', coalesce(m.solicitada_en, (j ->> 'en')::timestamptz),
    'solicitada_por', coalesce((select x.nombre_completo from public.personal x
                                 where x.id = m.solicitada_por and x.servicio_id = v_servicio), j ->> 'por'),
    -- Se puede cambiar mientras la cirugía siga viva.
    'abierto', case when (d.c).id is not null then (d.c).estado in ('en_cola', 'programada', 'suspendida')
                    else (d.e).egreso_en is null end,
    -- Pedido en texto (0980 o vale de Piso): solo se sabe su nombre.
    'en_texto', p.id is null and v_estado in ('solicitado', 'confirmado', 'sin_existencia'),
    'folio', p.folio, 'observaciones', p.observaciones,
    'dia', q.dia, 'inicio', q.inicio, 'turno', q.turno,
    'dia_antes', case when p.dia_antes is distinct from p.dia then p.dia_antes end,
    'turno_antes', case when p.hora_cambio_en is not null then p.turno_antes end,
    'inicio_antes', case when p.hora_cambio_en is not null then p.inicio_antes end,
    'sin_confirmar', app.material_sin_confirmar(d.c, q.dia),
    'reconfirmar', m.estado = 'solicitado' and exists (
        select from public.solicitud_material_claves k
          join public.solicitud_material_opciones o on o.id = k.opcion_id and o.servicio_id = k.servicio_id
         where k.solicitud_id = m.id and k.servicio_id = v_servicio and o.anulada_en is null
           and k.estado = 'pendiente' and k.estado_anterior is not null),
    'mas_de_un_mes', coalesce(q.dia > (app.hoy_del_servicio(v_servicio) + interval '1 month')::date, false),
    'opciones', case when p.id is null then '[]'::jsonb else (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', o.id, 'orden', o.orden, 'sistema_id', o.sistema_id, 'nombre', o.nombre, 'estado', o.estado,
                 'a_mano', (select x.nombre_completo from public.personal x
                             where x.id = o.mano_por and x.servicio_id = v_servicio),
                 'renglones', (
                   select coalesce(jsonb_agg(jsonb_build_object(
                            'tipo', r.tipo, 'clave', r.clave, 'juego_id', r.juego_id, 'nombre', r.nombre,
                            'medida', r.medida, 'cantidad', r.cantidad, 'complemento', r.complemento,
                            'claves', (select jsonb_agg(jsonb_build_object('clave', k.clave,
                                                'nombre', app.material_nombre_de(v_servicio, k.clave)) order by k.clave)
                                         from public.solicitud_material_claves k
                                        where r.tipo = 'juego' and k.renglon_id = r.id and k.servicio_id = v_servicio))
                            order by r.orden), '[]')
                     from public.solicitud_material_renglones r
                    where r.opcion_id = o.id and r.servicio_id = v_servicio),
                 -- Lo que contestó cada proveedor; su nombre, solo a la jefatura.
                 'respuestas', (
                   select coalesce(jsonb_agg(x.fila order by x.empresa), '[]')
                     from (select min(ep.nombre) as empresa,
                                  jsonb_build_object(
                                    'estado', case when bool_or(k.estado = 'sin_existencia') then 'sin_existencia'
                                                   when bool_and(k.estado = 'confirmada') then 'confirmada'
                                                   else 'pendiente' end,
                                    'nota', max(k.nota),
                                    'completa', bool_and(k.estado = 'sin_existencia'),
                                    'faltan', coalesce(to_jsonb(array_agg(distinct r.nombre)
                                                                filter (where k.estado = 'sin_existencia')), '[]'))
                                  || case when v_jefe then jsonb_build_object('empresa', min(ep.nombre)) else '{}' end as fila
                             from public.solicitud_material_claves k
                             join public.solicitud_material_renglones r on r.id = k.renglon_id and r.servicio_id = k.servicio_id
                             join public.empresas_proveedoras ep on ep.id = k.empresa_id and ep.servicio_id = k.servicio_id
                            where k.opcion_id = o.id and k.servicio_id = v_servicio
                            group by k.empresa_id) x))
               || case when v_jefe then jsonb_build_object('sin_contrato', (
                    select coalesce(jsonb_agg(jsonb_build_object('clave', k.clave,
                                                'nombre', case when r.tipo = 'pieza' then r.nombre
                                                               else app.material_nombre_de(v_servicio, k.clave) end,
                                                'juego', case when r.tipo = 'juego' then r.nombre end)
                                              order by r.orden, k.clave), '[]')
                      from public.solicitud_material_claves k
                      join public.solicitud_material_renglones r on r.id = k.renglon_id and r.servicio_id = k.servicio_id
                     where k.opcion_id = o.id and k.servicio_id = v_servicio and k.empresa_id is null))
                  else '{}'::jsonb end
               order by o.orden), '[]')
        from public.solicitud_material_opciones o
       where o.solicitud_id = m.id and o.servicio_id = v_servicio and o.anulada_en is null) end);
end $$;

revoke all on function app.pedido_material(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.pedido_material(uuid, uuid) to authenticated;

create or replace function app.estados_material(p_cirugias uuid[], p_estancias uuid[] default '{}')
returns table (cirugia_id uuid, estancia_id uuid, estado text, opcion integer, nombre text, sin_confirmar boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
begin
  if coalesce(cardinality(p_cirugias), 0) + coalesce(cardinality(p_estancias), 0) > 500 then
    raise exception 'Son demasiadas cirugías' using errcode = '22023';
  end if;
  -- Los ids de otro servicio no salen.
  return query
    select x.pedida, x.internada, app.material_estado_de(d.c, d.e, d.m), (d.m).opcion_confirmada::integer,
           coalesce((select o.nombre from public.solicitud_material_opciones o
                      where o.solicitud_id = (d.m).id and o.servicio_id = v_servicio and o.anulada_en is null
                        and o.orden = (d.m).opcion_confirmada), (d.m).nombre),
           app.material_sin_confirmar(d.c, (app.material_cuando(d.m)).dia)
      from (select c.id as pedida, null::uuid as internada from public.cirugias c
             where c.id = any (p_cirugias) and c.servicio_id = v_servicio and c.unidad_id = v_unidad
            union all
            select null, e.id from public.estancias e
             where e.id = any (p_estancias) and e.servicio_id = v_servicio and e.unidad_id = v_unidad
               and e.invalidada_en is null) x
     cross join lateral app.material_destino(v_servicio, v_unidad, x.pedida, x.internada) d;
end $$;
revoke all on function app.estados_material(uuid[], uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.estados_material(uuid[], uuid[]) to authenticated;

create or replace function app.vale_material(p_cirugia uuid, p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  d record;
  v jsonb := app.pedido_material(p_cirugia, p_estancia);
  pa public.pacientes;
begin
  if v ->> 'folio' is null then
    raise exception 'Falta pedir el material' using errcode = 'P0001', hint = 'material';
  end if;
  d := app.material_destino(v_servicio, v_unidad, p_cirugia, p_estancia);
  select * into pa from public.pacientes x
   where x.id = coalesce((d.c).paciente_id, (d.e).paciente_id) and x.unidad_id = v_unidad;
  return jsonb_build_object(
    'folio', v -> 'folio', 'solicitada_en', v -> 'solicitada_en', 'zona', app.zona_horaria_unidad(v_unidad),
    'solicita', (select jsonb_build_object('nombre', x.nombre_completo, 'tipo', x.tipo, 'grado', r.grado, 'matricula', b.matricula)
                   from public.solicitudes_material m
                   join public.personal x on x.id = m.solicitada_por and x.servicio_id = v_servicio
                   left join public.residentes r on r.personal_id = x.id and r.servicio_id = v_servicio
                   left join public.medicos_base b on b.personal_id = x.id and b.servicio_id = v_servicio
                  where m.id = (d.m).id),
    'observaciones', v -> 'observaciones', 'dia', v -> 'dia',
    'urgencia', coalesce((d.c).origen = 'urgencia' and app.cirugia_abierta(d.c), false),
    'paciente', pa.nombre_completo, 'nss', pa.nss, 'agregado', pa.agregado,
    'sexo', coalesce(pa.sexo, app.agregado_sexo(pa.agregado)),
    'edad', app.quirofano_edad(pa.id, app.hoy_del_servicio(v_servicio),
              coalesce((d.e).edad_al_ingreso,
                       (select x.edad from public.solicitudes_externa x
                         where x.cirugia_id = (d.c).id and x.servicio_id = v_servicio),
                       (select x.edad from public.cirugia_urgencias x
                         where x.cirugia_id = (d.c).id and x.servicio_id = v_servicio))::smallint),
    'cama', case when (d.e).egreso_en is null then (d.e).cama end, 'internado', (d.e).id is not null and (d.e).egreso_en is null,
    'diagnostico', coalesce(app.diagnostico_de_cirugia((d.c).diagnostico_texto, (d.c).diagnostico_cie10),
                            nullif(btrim((d.e).diagnostico_texto), ''), ''),
    'procedimiento', coalesce(nullif(btrim((d.c).procedimiento_planeado_texto), ''),
                              (select x.descripcion from public.cat_cie9 x where x.codigo = (d.c).procedimiento_planeado_cie9),
                              nullif(btrim((d.e).tratamiento_requerido), ''), ''),
    'cie9', (d.c).procedimiento_planeado_cie9,
    'opciones', (select jsonb_agg(jsonb_build_object('orden', o -> 'orden', 'nombre', o -> 'nombre',
                                                     'renglones', o -> 'renglones'))
                   from jsonb_array_elements(v -> 'opciones') o));
end $$;
revoke all on function app.vale_material(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.vale_material(uuid, uuid) to authenticated;

-- ── 6. Jefatura: marcar a mano ──────────────────────────────────────────────────────────────────
create or replace function app.fn_marcar_opcion_material(p_opcion uuid, p_estado text, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  o public.solicitud_material_opciones;
  m public.solicitudes_material;
begin
  if coalesce(p_estado, '') not in ('confirmada', 'sin_existencia', 'pendiente') then
    raise exception 'Elige cómo queda la opción' using errcode = '22023';
  end if;
  select * into o from public.solicitud_material_opciones x
   where x.id = p_opcion and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id;
  if o.id is null then
    raise exception 'Opción de material no encontrada' using errcode = 'P0002';
  end if;
  select * into m from public.solicitudes_material x
   where x.id = o.solicitud_id and x.servicio_id = j.servicio_id for update;
  select * into o from public.solicitud_material_opciones x where x.id = o.id;
  if m.anulada_en is not null or o.anulada_en is not null or (p_version is not null and m.version <> p_version) then
    raise exception 'Alguien cambió este pedido; vuelve a abrirlo' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if exists (select from public.cirugias c where c.id = m.cirugia_id and c.servicio_id = j.servicio_id
                                             and c.estado in ('realizada', 'cancelada')) then
    raise exception 'Esta cirugía ya no admite cambios de material' using errcode = 'P0001', hint = 'estado';
  end if;
  -- Solo una puede estar confirmada a mano.
  if p_estado = 'confirmada' then
    update public.solicitud_material_opciones set mano = null, mano_por = null, mano_en = null
     where solicitud_id = m.id and servicio_id = j.servicio_id and anulada_en is null and id <> o.id and mano = 'confirmada';
  end if;
  update public.solicitud_material_opciones
     set mano = nullif(p_estado, 'pendiente'),
         mano_por = case when p_estado <> 'pendiente' then j.id end,
         mano_en = case when p_estado <> 'pendiente' then now() end
   where id = o.id;
  m := app.material_recalcular(m.id);
  return jsonb_build_object('solicitud_id', m.id, 'version', m.version, 'estado', m.estado,
                            'opcion_confirmada', m.opcion_confirmada);
end $$;
revoke all on function app.fn_marcar_opcion_material(uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_marcar_opcion_material(uuid, text, integer) to authenticated;

-- «Marcar material» del tablero (0902): igual, salvo el bloque 1341.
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
  -- 1341: con pedido del panel, el estado sale de sus opciones.
  if (app.material_pedido_de(m.id, v_servicio)).id is not null then
    if p_estado = 'solicitado' then
      perform app.material_reconfirmar(m.id, v_servicio);
    else
      update public.solicitud_material_opciones o
         set mano = case when p_estado = 'sin_existencia' then 'sin_existencia'
                         when o.id = x.id then 'confirmada' end,
             mano_por = case when p_estado = 'sin_existencia' or o.id = x.id then v_quien end,
             mano_en = case when p_estado = 'sin_existencia' or o.id = x.id then now() end
        from (select y.id from public.solicitud_material_opciones y
               where y.solicitud_id = m.id and y.servicio_id = v_servicio and y.anulada_en is null
               order by (y.estado = 'sin_existencia'), y.orden limit 1) x
       where o.solicitud_id = m.id and o.servicio_id = v_servicio and o.anulada_en is null;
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
