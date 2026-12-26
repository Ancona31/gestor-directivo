-- 1340 · Material: a un operado no se le pide elegir material (Ángel, 25-dic).
--
-- Qué pasaba: el pedido queda ligado a su cirugía. Al cerrarla, la ficha buscaba solo cirugías por hacer: no
-- encontraba ni la cirugía ni su pedido y, como el paciente seguía en «Sí requiere», contestaba «Falta
-- elegir el material».
--
-- Ahora, de un paciente:
--  · Con una cirugía por hacer (en cola, programada o suspendida): la suya, como siempre.
--  · Ya operado y sin otra por hacer: el material de esa cirugía, en solo lectura. `operada` lo dice. Si se
--    operó sin pedido, tampoco se pide.
--  · Ya operado y de regreso a otra (se inició otra vez el protocolo, se agregó un pendiente de material o ya
--    se eligió el nuevo): esa pide el suyo y no hereda ni la respuesta ni el pedido de la anterior.
-- Lo de una y otra se separa por el momento en que se cerró la cirugía hecha: la primera vez, para que anular
-- un cierre y volver a cerrarlo no se lleve lo que ya era de la siguiente.
--
-- También: al que pidió como consulta externa y luego se internó, app.material_de_estancia le reconoce su
-- pedido (antes contestaba «Falta elegir el material» y no dejaba programarlo desde Piso).
--
-- Internas nuevas: app.material_desde, app.material_va_a_otra, app.material_al_operar. Esta última la llama
-- el cierre de la cirugía (Quirófano): liga el pedido que esperaba y cierra el pendiente de material.
-- Varias unidades: todo se busca con el servicio de la fila que se procesa, que sale de la sesión.

-- ── 1. Desde cuándo cuenta lo de la siguiente cirugía ───────────────────────────────────────────
-- El cierre de la última cirugía hecha (la primera vez que se cerró); '-infinity' si no se ha operado o si
-- la que está por hacer ya existía desde antes: lo pedido antes puede ser suyo.
create or replace function app.material_desde(e public.estancias) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with hechas as (
    select max(least(coalesce(c.cerrada_en, c.salida_quirofano, c.creado_en),
                     (select min((a.cierre ->> 'cerrada_en')::timestamptz) from public.cirugia_cierres_anulados a
                       where a.cirugia_id = c.id and a.servicio_id = c.servicio_id))) as corte
      from public.cirugias c
     where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada')
  select case when h.corte is null
                or exists (select from public.cirugias c
                            where c.estancia_id = e.id and c.servicio_id = e.servicio_id
                              and c.estado in ('en_cola', 'programada', 'suspendida') and c.creado_en <= h.corte)
              then '-infinity'::timestamptz else h.corte end
    from hechas h
$$;
revoke all on function app.material_desde(public.estancias) from public, anon, authenticated, service_role;

-- Ya operado y sin otra cirugía creada: ¿va a otra? Volvió al protocolo o tiene un pendiente de material
-- abierto después de operarse.
create or replace function app.material_va_a_otra(e public.estancias, p_desde timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (e.requiere_protocolo
          and exists (select from public.protocolo_inicios i
                       where i.estancia_id = e.id and i.servicio_id = e.servicio_id and i.deshecho_en is null
                         and i.iniciado_en > p_desde))
      or exists (select from public.pendientes p
                  where p.estancia_id = e.id and p.servicio_id = e.servicio_id
                    and p.tipo = 'material_osteosintesis' and p.estado = 'abierto' and p.creado_en > p_desde)
$$;
revoke all on function app.material_va_a_otra(public.estancias, timestamptz) from public, anon, authenticated, service_role;

-- ── 2. A quién corresponde lo que se lee o se cambia (1284) ─────────────────────────────────────
create or replace function app.material_destino(p_servicio uuid, p_unidad uuid, p_cirugia uuid, p_estancia uuid, OUT c cirugias, OUT e estancias, OUT m solicitudes_material)
 RETURNS record
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_desde timestamptz := '-infinity';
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
  if e.id is not null then
    v_desde := app.material_desde(e);
  end if;
  -- 1340: ya operado y sin otra por hacer, la que se le hizo (de solo lectura).
  if c.id is null and v_desde > '-infinity' and not app.material_va_a_otra(e, v_desde)
     and not exists (select from public.solicitudes_material x
                      where x.servicio_id = p_servicio and x.estancia_id = e.id and x.cirugia_id is null
                        and x.anulada_en is null and x.creado_en > v_desde) then
    select * into c from public.cirugias x
     where x.estancia_id = e.id and x.servicio_id = p_servicio and x.estado = 'realizada'
     order by coalesce(x.salida_quirofano, x.entrada_quirofano, x.cerrada_en, x.solicitada_en) desc, x.cerrada_en desc, x.id limit 1;
  end if;
  if c.id is not null then
    select * into m from public.solicitudes_material x
     where x.servicio_id = p_servicio and x.cirugia_id = c.id and x.anulada_en is null;
  end if;
  -- La que se pidió en Piso y espera cirugía: la de la siguiente, si se pidió después de operarse; la de la
  -- hecha (una urgencia), si se pidió antes y nadie más la espera.
  if m.id is null and e.id is not null then
    if c.id is null or c.estado in ('en_cola', 'programada', 'suspendida') then
      select * into m from public.solicitudes_material x
       where x.servicio_id = p_servicio and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
         and x.creado_en > v_desde
       order by x.creado_en desc, x.id limit 1;
    elsif c.estado = 'realizada' and v_desde > '-infinity' then
      select * into m from public.solicitudes_material x
       where x.servicio_id = p_servicio and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
         and x.creado_en <= least(v_desde, c.cerrada_en)
       order by x.creado_en desc, x.id limit 1;
    end if;
  end if;
  -- «¿Requiere material?» se contestó para la cirugía ya hecha: para la siguiente está sin contestar.
  if c.estado is distinct from 'realizada' and e.requiere_material_en <= v_desde then
    e.requiere_material := null;
  end if;
end $function$;

-- ── 3. Su estado (1284) y lo que leen Piso y la programación (0902, 0980) ───────────────────────
create or replace function app.material_estado_de(c cirugias, e estancias, m solicitudes_material)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  j jsonb;
begin
  if m.id is not null then
    return m.estado::text;
  end if;
  -- 1340: ya se operó, no hay nada que elegir.
  if c.estado = 'realizada' then
    return 'no_requiere';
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
end $function$;

create or replace function app.material_solicitado_de(e estancias)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select coalesce((
    select jsonb_build_object(
             'solicitado', true, 'en', s.creado_en, 'modo', s.modo, 'folio', s.folio,
             'por', (select x.nombre_completo from public.personal x
                      where x.id = s.registrada_por and x.servicio_id = e.servicio_id),
             'material', p.descripcion, 'pendiente_id', p.id)
      from public.pendiente_solicitudes s
      join public.pendientes p on p.id = s.pendiente_id and p.servicio_id = s.servicio_id
     where s.estancia_id = e.id and s.servicio_id = e.servicio_id and s.deshecha_en is null
       and s.creado_en > app.material_desde(e)  -- 1340: no lo de la cirugía ya hecha
       and p.tipo = 'material_osteosintesis' and p.estado <> 'cancelado'
     order by s.creado_en desc, s.id
     limit 1), jsonb_build_object('solicitado', false))
$function$;

create or replace function app.material_de_estancia(e estancias)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  s jsonb := app.material_solicitado_de(e);
  d record;
  m public.solicitudes_material;
  v_desde timestamptz := app.material_desde(e);
  v_respuesta boolean := case when e.requiere_material_en <= v_desde then null else e.requiere_material end;
  v_abierto boolean;
  v_en_cirugia boolean;
begin
  -- 1340: la de su cirugía por hacer o la que la espera; nunca la de una ya hecha.
  if e.invalidada_en is null then
    d := app.material_destino(e.servicio_id, e.unidad_id, null, e.id);
    if (d.c).estado is distinct from 'realizada' then
      m := d.m;
    end if;
  end if;
  v_abierto := exists (select from public.pendientes p
                        where p.estancia_id = e.id and p.servicio_id = e.servicio_id
                          and p.tipo = 'material_osteosintesis' and p.estado = 'abierto')
                and (v_desde = '-infinity' or app.material_va_a_otra(e, v_desde));
  v_en_cirugia := exists (select from public.cirugias c
                           where c.estancia_id = e.id and c.servicio_id = e.servicio_id
                             and c.estado in ('en_cola', 'programada') and c.requiere_material);
  return jsonb_build_object(
    'requiere', v_abierto or v_en_cirugia or (s ->> 'solicitado')::boolean or m.id is not null,
    'solicitado', (s ->> 'solicitado')::boolean or m.id is not null,
    'nombre', coalesce(m.nombre, nullif(btrim(s ->> 'material'), ''), 'Material a medida'),
    'estado', coalesce(m.estado::text, 'solicitado'),
    'solicitud_id', m.id,
    'pendiente_id', coalesce(m.pendiente_id, (s ->> 'pendiente_id')::uuid),
    'en', coalesce(m.solicitada_en, (s ->> 'en')::timestamptz),
    'por', coalesce(s ->> 'por', (select x.nombre_completo from public.personal x
                                   where x.id = m.solicitada_por and x.servicio_id = e.servicio_id)),
    -- 0980: la pregunta de Piso «¿Requiere material?» (0968): contestada o no, y su respuesta.
    'contestado', v_respuesta is not null,
    'respuesta', v_respuesta);
end $function$;

create or replace function app.quirofano_material_de_cirugia(c cirugias, p_crear boolean)
 RETURNS solicitudes_material
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  m public.solicitudes_material;
  e public.estancias;
  j jsonb;
begin
  select * into m from public.solicitudes_material x
   where x.servicio_id = c.servicio_id and x.cirugia_id = c.id and x.anulada_en is null;
  if m.id is not null or not p_crear then
    return m;
  end if;
  if c.estancia_id is null then
    return m;
  end if;
  select * into e from public.estancias where id = c.estancia_id and servicio_id = c.servicio_id;
  -- La que el jefe ya había marcado antes de programar (sin cirugía todavía).
  select * into m from public.solicitudes_material x
   where x.servicio_id = c.servicio_id and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
     and x.creado_en > app.material_desde(e)  -- 1340: no la que esperaba una urgencia ya hecha
   order by x.creado_en desc, x.id limit 1 for update;
  if m.id is not null then
    update public.solicitudes_material set cirugia_id = c.id where id = m.id returning * into m;
    return m;
  end if;
  j := app.material_de_estancia(e);
  if not (j ->> 'solicitado')::boolean then
    return m;
  end if;
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, pendiente_id,
                                           nombre, estado, solicitada_por, solicitada_en)
  values (c.unidad_id, c.servicio_id, 'piso', c.id, e.id, (j ->> 'pendiente_id')::uuid, left(j ->> 'nombre', 200),
          'solicitado',
          (select s.registrada_por from public.pendiente_solicitudes s
            where s.pendiente_id = (j ->> 'pendiente_id')::uuid and s.servicio_id = c.servicio_id and s.deshecha_en is null
            order by s.creado_en desc limit 1),
          coalesce((j ->> 'en')::timestamptz, now()))
  returning * into m;
  return m;
end $function$;

-- ── 4. La ficha sabe que ya se operó ────────────────────────────────────────────────────────────
do $$
declare
  f regprocedure := 'app.pedido_material(uuid, uuid)'::regprocedure;
  def text := pg_get_functiondef(f);
  viejo constant text := $v$'estado', v_estado, 'es_jefe', v_jefe,$v$;
begin
  if (length(def) - length(replace(def, viejo, ''))) / length(viejo) <> 1 then
    raise exception 'app.pedido_material cambió: revisa 1340';
  end if;
  execute replace(def, viejo, viejo || $v$ 'operada', coalesce((d.c).estado = 'realizada', false),$v$);
end $$;

-- ── 5. Lo que el cierre le pide a Material ──────────────────────────────────────────────────────
-- Con la cirugía ya «realizada» y dentro de su misma transacción. Si al paciente le queda otra por hacer, no
-- toca nada: lo que espera es de esa. Devuelve cuántos pendientes cerró; repetirlo no hace nada.
create or replace function app.material_al_operar(c public.cirugias, p_quien uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n integer;
  v_corte timestamptz;
begin
  if c.estado is distinct from 'realizada' or c.estancia_id is null
     or exists (select from public.cirugias x
                 where x.estancia_id = c.estancia_id and x.servicio_id = c.servicio_id
                   and x.estado in ('en_cola', 'programada', 'suspendida')) then
    return 0;
  end if;
  -- La primera vez que se cerró: volver a cerrarla no se lleva lo de la siguiente.
  select app.material_desde(e) into v_corte from public.estancias e
   where e.id = c.estancia_id and e.servicio_id = c.servicio_id;
  -- El que esperaba en Piso era para esta (urgencia): así su material usado también lo encuentra.
  if not exists (select from public.solicitudes_material x
                  where x.servicio_id = c.servicio_id and x.cirugia_id = c.id and x.anulada_en is null) then
    update public.solicitudes_material set cirugia_id = c.id
     where id = (select x.id from public.solicitudes_material x
                  where x.servicio_id = c.servicio_id and x.estancia_id = c.estancia_id and x.cirugia_id is null
                    and x.anulada_en is null and x.creado_en <= v_corte
                  order by x.creado_en desc, x.id limit 1 for update);
  end if;
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = p_quien, cierre_decision = 'no_aplica',
         cierre_nota = 'Ya se operó'
   where servicio_id = c.servicio_id and estancia_id = c.estancia_id and tipo = 'material_osteosintesis'
     and estado = 'abierto' and creado_en <= v_corte;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function app.material_al_operar(public.cirugias, uuid) from public, anon, authenticated, service_role;
