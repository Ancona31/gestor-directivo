-- 0462 · La valoración que no se suelta: las reglas que aplica Argus, no el residente.
--
-- Todo se DEDUCE al leer (como la fase pedir/recabar de 0401): ningún estado del hilo se guarda en
-- una columna que pueda desfasarse. Lo único que se guarda son los tramos de la pelota (quién la
-- tiene y desde cuándo), para los indicadores de la entrega 6.
--
--  · Dueño de la valoración (app.hilo_dueno): VPA siempre Anestesiología; VPO Medicina interna, o
--    Cardiología si interna la pasó a cardiología (y ya no vuelve a interna). Cualquier otro servicio
--    que pida interna NO es dueño: es una interconsulta hija y la valoración regresa a su dueño.
--  · Fase de un nodo (app.hilo_fase): la madre (VPO/VPA abierta) o una interconsulta del hilo.
--      pedir      Pedir valoración a <dueño> (también tras pasar a cardiología).
--      revisar    Revisar si ya valoró <dueño> (hay solicitud vigente).
--      espera     En espera de lo que pidió (algo abierto en cualquier nivel debajo).
--      revalorar  Con todo lo pedido · solicitar revaloración a <dueño> (sola, sin toque intermedio).
--      jefatura   No es candidato a cirugía · decisión de jefatura (la decisión es la entrega 5).
--  · Pelota (app.hilo_pelota): residente (algo por pedir o la revaloración por mandar),
--    interconsultante, estudio (ya pedido), paciente (debe mejorar) o jefatura; con su «desde».
--  · Tramos (app.hilo_anotar_pelota): cada cambio de pelota cierra el tramo abierto y abre otro.
--    Lo disparan los cambios de pendientes y solicitudes del hilo, y las operaciones de 0463.
--
-- Internas (security definer, sin grant a nadie): reciben ids ya buscados en el servicio de la
-- sesión por quien las llama.

-- ── Dueño ─────────────────────────────────────────────────────────────────────
create or replace function app.hilo_dueno(p_estancia uuid, p_tipo public.tipo_valoracion) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(
    (select v.pasa_a from public.valoracion_vueltas v
      where v.estancia_id = p_estancia and v.tipo = p_tipo and v.anulada_en is null and v.pasa_a is not null
      order by v.orden desc limit 1),
    case p_tipo when 'vpa' then 'Anestesiología' else 'Medicina interna' end)
$$;

-- Quién contesta un nodo: el dueño de la valoración o el servicio de la interconsulta.
create or replace function app.hilo_quien(p public.pendientes) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when p.tipo in ('vpo', 'vpa') then app.hilo_dueno(p.estancia_id, p.tipo::text::public.tipo_valoracion)
              else coalesce(nullif(trim(p.descripcion), ''), 'Interconsulta') end
$$;

-- ── Lo que cuelga de un nodo (todos los niveles, pedidos vivos) ───────────────────
create or replace function app.hilo_descendientes(p_nodo uuid)
returns table (hijo_id uuid, padre_id uuid, nivel integer, pedido_id uuid, vuelta_id uuid, pedido_por text,
               pedido_en timestamptz)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with recursive d as (
    select p.hijo_id, p.padre_id, 1 as nivel, p.id as pedido_id, p.vuelta_id, p.pedido_por, p.creado_en,
           array[p.padre_id, p.hijo_id] as camino
      from public.valoracion_pedidos p
     where p.padre_id = p_nodo and p.retirado_en is null
    union all
    select p.hijo_id, p.padre_id, d.nivel + 1, p.id, p.vuelta_id, p.pedido_por, p.creado_en, d.camino || p.hijo_id
      from d join public.valoracion_pedidos p on p.padre_id = d.hijo_id and p.retirado_en is null
     where not p.hijo_id = any (d.camino) and d.nivel < 8
  )
  select distinct on (d.hijo_id) d.hijo_id, d.padre_id, d.nivel, d.pedido_id, d.vuelta_id, d.pedido_por, d.creado_en
    from d
   order by d.hijo_id, d.nivel, d.creado_en
$$;

-- La solicitud vigente de un pendiente (ni deshecha ni contestada).
create or replace function app.solicitud_vigente(p_pendiente uuid) returns public.pendiente_solicitudes
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select s.* from public.pendiente_solicitudes s
   where s.pendiente_id = p_pendiente and s.deshecha_en is null and s.contestada_en is null
   limit 1
$$;

-- ── Fase ──────────────────────────────────────────────────────────────────────
create or replace function app.hilo_fase(p public.pendientes) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  u public.valoracion_vueltas;
  sol boolean;
  abiertos boolean;
begin
  if p.id is null or p.estado <> 'abierto' then
    return 'cerrada';
  end if;
  select * into u from public.valoracion_vueltas v
   where v.nodo_id = p.id and v.anulada_en is null
   order by v.orden desc limit 1;
  sol := (app.solicitud_vigente(p.id)).id is not null;
  abiertos := exists (select from app.hilo_descendientes(p.id) d
                        join public.pendientes x on x.id = d.hijo_id
                       where x.estado = 'abierto');
  if p.tipo in ('vpo', 'vpa') then
    if u.siguiente = 'no_candidato' and not sol then
      return 'jefatura';
    end if;
    if sol then
      return 'revisar';
    end if;
    if abiertos then
      return 'espera';
    end if;
    if u.siguiente = 'pasa_a_otro_servicio' then
      return 'pedir';
    end if;
    if u.id is not null
       or app.censo_valoracion_vigente(p.estancia_id, p.tipo::text::public.tipo_valoracion) ->> 'resultado' = 'no_apto' then
      return 'revalorar';
    end if;
    return 'pedir';
  end if;
  if sol then
    return 'revisar';
  end if;
  if abiertos then
    return 'espera';
  end if;
  if u.respuesta = 'pidio_y_vuelve' then
    return 'revalorar';
  end if;
  return 'pedir';
end $$;

-- ── Pelota ────────────────────────────────────────────────────────────────────
-- {pelota, quien, desde}. En espera, la del hijo que más urge: lo que nos toca pedir, luego el
-- interconsultante, el estudio ya pedido y al final el paciente; con la más antigua de esa clase.
create or replace function app.hilo_pelota(p public.pendientes, p_nivel integer default 0) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  f text := app.hilo_fase(p);
  u public.valoracion_vueltas;
  s public.pendiente_solicitudes;
  x public.pendientes;
  cand jsonb;
  mejor jsonb;
  orden constant jsonb := '{"jefatura": 0, "residente": 1, "interconsultante": 2, "estudio": 3, "paciente": 4}';
begin
  if f = 'cerrada' then
    return null;
  end if;
  select * into u from public.valoracion_vueltas v
   where v.nodo_id = p.id and v.anulada_en is null
   order by v.orden desc limit 1;
  if f = 'jefatura' then
    return jsonb_build_object('pelota', 'jefatura', 'quien', 'Jefatura', 'desde', u.creado_en);
  end if;
  if f = 'revisar' then
    s := app.solicitud_vigente(p.id);
    return jsonb_build_object('pelota', 'interconsultante', 'quien', app.hilo_quien(p), 'desde', s.desde);
  end if;
  if f in ('pedir', 'revalorar') then
    return jsonb_build_object('pelota', 'residente', 'quien', null, 'desde', greatest(
      p.nacio_en, u.creado_en,
      (select max(y.cerrado_en) from app.hilo_descendientes(p.id) d join public.pendientes y on y.id = d.hijo_id),
      (select max(z.contestada_en) from public.pendiente_solicitudes z where z.pendiente_id = p.id)));
  end if;
  for x in select y.* from app.hilo_descendientes(p.id) d join public.pendientes y on y.id = d.hijo_id
            where y.estado = 'abierto' loop
    if x.tipo = 'interconsulta' and p_nivel < 6 then
      cand := app.hilo_pelota(x, p_nivel + 1);
    elsif x.tipo = 'en_condiciones' then
      cand := jsonb_build_object('pelota', 'paciente', 'quien', 'El paciente', 'desde', x.nacio_en);
    elsif app.pendiente_de_solicitud(x.tipo) then
      s := app.solicitud_vigente(x.id);
      cand := case when s.id is null
                   then jsonb_build_object('pelota', 'residente', 'quien', null, 'desde', x.nacio_en)
                   else jsonb_build_object('pelota', 'estudio', 'quien', coalesce(x.descripcion, x.tipo::text),
                                           'desde', s.desde) end;
    else
      cand := jsonb_build_object('pelota', 'residente', 'quien', null, 'desde', x.nacio_en);
    end if;
    if cand is not null
       and (mejor is null
            or (orden ->> (cand ->> 'pelota'))::int < (orden ->> (mejor ->> 'pelota'))::int
            or ((orden ->> (cand ->> 'pelota'))::int = (orden ->> (mejor ->> 'pelota'))::int
                and (cand ->> 'desde')::timestamptz < (mejor ->> 'desde')::timestamptz)) then
      mejor := cand;
    end if;
  end loop;
  return mejor;
end $$;

-- ── Tramos de la pelota ───────────────────────────────────────────────────────
create or replace function app.hilo_anotar_pelota(p_madre uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.pendientes;
  t public.valoracion_pelotas;
  n jsonb;
begin
  select * into m from public.pendientes where id = p_madre;
  if m.id is null or m.tipo not in ('vpo', 'vpa') then
    return;
  end if;
  select * into t from public.valoracion_pelotas x where x.madre_id = m.id and x.hasta is null;
  if m.estado <> 'abierto' then
    if t.id is not null then
      update public.valoracion_pelotas set hasta = greatest(coalesce(m.cerrado_en, now()), t.desde) where id = t.id;
    end if;
    return;
  end if;
  n := app.hilo_pelota(m);
  if n is null then
    return;
  end if;
  if t.id is not null and t.pelota = n ->> 'pelota' and t.quien is not distinct from n ->> 'quien' then
    return;
  end if;
  if t.id is not null then
    update public.valoracion_pelotas set hasta = greatest(now(), t.desde) where id = t.id;
  end if;
  insert into public.valoracion_pelotas (unidad_id, servicio_id, estancia_id, tipo, madre_id, pelota, quien, desde)
  values (m.unidad_id, m.servicio_id, m.estancia_id, m.tipo::text::public.tipo_valoracion, m.id, n ->> 'pelota',
          n ->> 'quien',
          case when t.id is null then least(coalesce((n ->> 'desde')::timestamptz, now()), now()) else now() end);
end $$;

-- Un pendiente o una solicitud del hilo cambió: las madres a las que sirve anotan su pelota.
create or replace function app.hilo_pelota_disparador() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id uuid := (to_jsonb(new) ->> case tg_table_name when 'pendientes' then 'id' else 'pendiente_id' end)::uuid;
  m uuid;
begin
  for m in select x.id from public.pendientes x where x.id = v_id and x.tipo in ('vpo', 'vpa')
           union
           select p.madre_id from public.valoracion_pedidos p
            where (p.hijo_id = v_id or p.padre_id = v_id) and p.retirado_en is null loop
    perform app.hilo_anotar_pelota(m);
  end loop;
  return null;
end $$;
create trigger hilo_pelota after insert or update of estado on public.pendientes
  for each row execute function app.hilo_pelota_disparador();
create trigger hilo_pelota after insert or update on public.pendiente_solicitudes
  for each row execute function app.hilo_pelota_disparador();

-- ── Privilegios: internas ──────────────────────────────────────────────────────
revoke all on function app.hilo_dueno(uuid, public.tipo_valoracion) from public, anon, authenticated, service_role;
revoke all on function app.hilo_quien(public.pendientes) from public, anon, authenticated, service_role;
revoke all on function app.hilo_descendientes(uuid) from public, anon, authenticated, service_role;
revoke all on function app.solicitud_vigente(uuid) from public, anon, authenticated, service_role;
revoke all on function app.hilo_fase(public.pendientes) from public, anon, authenticated, service_role;
revoke all on function app.hilo_pelota(public.pendientes, integer) from public, anon, authenticated, service_role;
revoke all on function app.hilo_anotar_pelota(uuid) from public, anon, authenticated, service_role;
revoke all on function app.hilo_pelota_disparador() from public, anon, authenticated, service_role;
