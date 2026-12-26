-- 1318 · Material: a un operado no se le pide elegir material (Ángel, 25-dic).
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
-- Lo de una y otra se separa por la salida de quirófano, no por cuándo se cerró la nota: la nota puede cerrarse
-- horas después (o anularse y volverse a cerrar), y lo que se agregó en ese rato ya es de la siguiente.
--
-- Con la nota todavía abierta la base no sabe si ya entró ni a qué hora salió: la hora programada sola no lo
-- dice (puede ir retrasada) y la entrada de una urgencia es, si nadie dice otra, la hora en que se registró. Por
-- eso se pregunta si esa cirugía ya tiene su pedido (Project Manager, 26-dic):
--  a) No lo tiene: lo que se conteste y se elija es de ella. Al cerrar ya se sabe la salida: si se eligió para
--     cumplir un pendiente que se agregó después de salir, el pedido pasa a la siguiente.
--  b) Ya lo tiene, pasó su hora y se agrega otro pendiente de material: se abre vacío y es un pedido aparte, por
--     programar. El primero nunca se cambia. Límite conocido: si la cirugía iba retrasada y el pendiente era para
--     ella, quedan los dos a la vista y el proveedor no ve el segundo para hoy.
--
-- También: al que pidió como consulta externa y luego se internó, app.material_de_estancia le reconoce su
-- pedido (antes contestaba «Falta elegir el material» y no dejaba programarlo desde Piso).
--
-- Internas nuevas: app.material_salida, app.material_desde, app.material_va_a_otra y app.material_al_operar.
-- Esta última la llama el cierre de la cirugía (app.fn_cerrar_cirugia, de Quirófano; aquí solo se le agrega esa
-- línea): liga el pedido que esperaba y cierra el pendiente de material de esa cirugía.
-- Varias unidades: todo se busca con el servicio de la fila que se procesa, que sale de la sesión.

-- ── 1. Desde cuándo cuenta lo de la siguiente cirugía ───────────────────────────────────────────
-- Cuándo salió de quirófano una cirugía hecha.
create or replace function app.material_salida(c public.cirugias) returns timestamptz
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en, c.creado_en)
$$;
revoke all on function app.material_salida(public.cirugias) from public, anon, authenticated, service_role;

-- La salida de la última cirugía hecha; '-infinity' si no se ha operado o si la que está por hacer ya existía
-- desde antes: lo pedido antes puede ser suyo.
create or replace function app.material_desde(e public.estancias) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with hechas as (
    select max(app.material_salida(c)) as corte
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

-- Ya operado y sin otra cirugía creada: ¿va a otra? Volvió al protocolo o tiene abierto un pendiente de
-- material (el de la cirugía hecha lo cerró su cierre).
create or replace function app.material_va_a_otra(e public.estancias, p_desde timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (e.requiere_protocolo
          and exists (select from public.protocolo_inicios i
                       where i.estancia_id = e.id and i.servicio_id = e.servicio_id and i.deshecho_en is null
                         and i.iniciado_en > p_desde))
      or exists (select from public.pendientes p
                  where p.estancia_id = e.id and p.servicio_id = e.servicio_id
                    and p.tipo = 'material_osteosintesis' and p.estado = 'abierto')
$$;
revoke all on function app.material_va_a_otra(public.estancias, timestamptz) from public, anon, authenticated, service_role;

-- El pedido de Piso que espera a la siguiente cirugía. No cuenta el que era para una ya hecha: se pidió antes de
-- que saliera de quirófano y ella no tenía otro.
create or replace function app.material_espera(e public.estancias) returns public.solicitudes_material
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.* from public.solicitudes_material x
   where x.servicio_id = e.servicio_id and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
     and (app.material_desde(e) = '-infinity'
          or not exists (select from public.cirugias c
                          where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada'
                            and app.material_salida(c) >= x.creado_en
                            and not exists (select from public.solicitudes_material y
                                             where y.servicio_id = c.servicio_id and y.cirugia_id = c.id and y.anulada_en is null)))
   order by x.creado_en desc, x.id limit 1
$$;
revoke all on function app.material_espera(public.estancias) from public, anon, authenticated, service_role;

-- La hora a la que le tocaba, si ya pasó y su nota sigue abierta. No dice que ya haya entrado.
create or replace function app.material_ya_le_tocaba(c public.cirugias) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select i.en from (select coalesce((app.programacion_viva_de(c)).inicio,
                                    case when c.origen = 'urgencia'
                                         then coalesce((app.cirugia_urgencia_de(c)).entrada_en, c.solicitada_en) end) as en) i
   where app.cirugia_abierta(c) and i.en <= now()
$$;
revoke all on function app.material_ya_le_tocaba(public.cirugias) from public, anon, authenticated, service_role;

-- b) Con la nota abierta: la cirugía ya tiene su pedido (o el que la esperaba en Piso), pasó su hora y después se
-- agregó otro pendiente de material, o ya se pidió por él.
create or replace function app.material_ya_es_de_otra(c public.cirugias, e public.estancias) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select i.en is not null
     and exists (select from public.solicitudes_material x
                  where x.servicio_id = e.servicio_id and x.anulada_en is null
                    and (x.cirugia_id = c.id or (x.estancia_id = e.id and x.cirugia_id is null and x.creado_en <= i.en)))
     and (exists (select from public.pendientes p
                   where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.tipo = 'material_osteosintesis'
                     and p.estado = 'abierto' and p.creado_en > i.en)
          or exists (select from public.solicitudes_material x
                      where x.servicio_id = e.servicio_id and x.estancia_id = e.id and x.cirugia_id is null
                        and x.anulada_en is null and x.creado_en > i.en))
    from (select app.material_ya_le_tocaba(c) as en) i
$$;
revoke all on function app.material_ya_es_de_otra(public.cirugias, public.estancias) from public, anon, authenticated, service_role;

-- El pedido de Piso que espera a esta cirugía por hacer: el último; en el caso b, el de antes de su hora.
create or replace function app.material_espera_a(c public.cirugias, e public.estancias) returns public.solicitudes_material
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.solicitudes_material;
begin
  if not app.material_ya_es_de_otra(c, e) then
    return app.material_espera(e);
  end if;
  select * into m from public.solicitudes_material x
   where x.servicio_id = e.servicio_id and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
     and x.creado_en <= app.material_ya_le_tocaba(c)
   order by x.creado_en desc, x.id limit 1;
  return m;
end $$;
revoke all on function app.material_espera_a(public.cirugias, public.estancias) from public, anon, authenticated, service_role;

-- ── 2. A quién corresponde lo que se lee o se cambia (1284) ─────────────────────────────────────
create or replace function app.material_destino(p_servicio uuid, p_unidad uuid, p_cirugia uuid, p_estancia uuid, OUT c cirugias, OUT e estancias, OUT m solicitudes_material)
 RETURNS record
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_desde timestamptz := '-infinity';
  v_espera public.solicitudes_material;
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
    v_espera := app.material_espera(e);
  end if;
  if p_estancia is not null then
    -- 1318: ya tiene su pedido y se agregó material para otra: la que está por venir, que aún no tiene cirugía.
    if c.id is not null and app.material_ya_es_de_otra(c, e) then
      select * into v_espera from public.solicitudes_material x
       where x.servicio_id = p_servicio and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
         and x.creado_en > app.material_ya_le_tocaba(c)
       order by x.creado_en desc, x.id limit 1;
      c := null;
      e.requiere_material := null;
    -- Ya operado y sin otra por hacer, la que se le hizo (de solo lectura).
    elsif c.id is null and v_desde > '-infinity' and v_espera.id is null and not app.material_va_a_otra(e, v_desde) then
      select * into c from public.cirugias x
       where x.estancia_id = e.id and x.servicio_id = p_servicio and x.estado = 'realizada'
       order by app.material_salida(x) desc, x.cerrada_en desc, x.id limit 1;
    end if;
  end if;
  if c.id is not null then
    select * into m from public.solicitudes_material x
     where x.servicio_id = p_servicio and x.cirugia_id = c.id and x.anulada_en is null;
  end if;
  -- La que se pidió en Piso y espera cirugía: la de la siguiente; o la de la hecha (una urgencia), si se pidió
  -- antes de que saliera.
  if m.id is null and e.id is not null then
    if c.id is null then
      m := v_espera;
    elsif c.estado in ('en_cola', 'programada', 'suspendida') then
      m := app.material_espera_a(c, e);
    elsif c.estado = 'realizada' and v_desde > '-infinity' then
      select * into m from public.solicitudes_material x
       where x.servicio_id = p_servicio and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
         and x.creado_en <= app.material_salida(c)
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
  -- 1318: ya se operó, no hay nada que elegir.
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
       and s.creado_en > app.material_desde(e)  -- 1318: no lo de la cirugía ya hecha
       -- Ni el papel que ya se volvió el pedido de una cirugía hecha, o de la que se está haciendo si se agregó
       -- otro para la siguiente (a la hora que se haya elegido).
       and not exists (select from public.cirugias c
                         join public.solicitudes_material y
                           on y.cirugia_id = c.id and y.servicio_id = c.servicio_id and y.anulada_en is null
                         left join public.solicitud_material_pedidos v
                           on v.solicitud_id = y.id and v.servicio_id = y.servicio_id and v.anulado_en is null
                        where c.estancia_id = e.id and c.servicio_id = e.servicio_id
                          and (y.pendiente_id = p.id
                               or p.cierre_nota in (app.material_nota_de_vale(v.folio), app.material_nota_de_vale(v.folio) || ', impreso'))
                          and (c.estado = 'realizada' or app.material_ya_es_de_otra(c, e)))
       and not exists (select from public.cirugias c
                        where c.estancia_id = e.id and c.servicio_id = e.servicio_id
                          and c.estado in ('en_cola', 'programada') and s.creado_en <= app.material_ya_le_tocaba(c)
                          and app.material_ya_es_de_otra(c, e))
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
  -- 1318: la de su cirugía por hacer o la que la espera; nunca la de una ya hecha.
  if e.invalidada_en is null then
    d := app.material_destino(e.servicio_id, e.unidad_id, null, e.id);
    if (d.c).estado is distinct from 'realizada' then
      m := d.m;
    end if;
  end if;
  v_abierto := exists (select from public.pendientes p
                        where p.estancia_id = e.id and p.servicio_id = e.servicio_id
                          and p.tipo = 'material_osteosintesis' and p.estado = 'abierto');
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
  -- 1318: no la de una urgencia ya hecha, ni la que se agregó para otra.
  select * into m from public.solicitudes_material x where x.id = (app.material_espera_a(c, e)).id for update;
  if m.id is null and app.material_ya_es_de_otra(c, e) then
    return m;
  end if;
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
    raise exception 'app.pedido_material cambió: revisa 1318';
  end if;
  execute replace(def, viejo, viejo || $v$ 'operada', coalesce((d.c).estado = 'realizada', false),$v$);
end $$;

-- «No requiere» para la siguiente no le quita su «sí» a la cirugía que ya empezó.
do $$
declare
  f regprocedure := 'app.fn_material_no_requiere(uuid)'::regprocedure;
  def text := pg_get_functiondef(f);
  viejo constant text := $v$ and estado in ('en_cola', 'programada', 'suspendida')
     and requiere_material;$v$;
begin
  if (length(def) - length(replace(def, viejo, ''))) / length(viejo) <> 1 then
    raise exception 'app.fn_material_no_requiere cambió: revisa 1318';
  end if;
  execute replace(def, viejo, $v$ and estado in ('en_cola', 'programada', 'suspendida')
     and (d.c).id is not null and requiere_material;$v$);
end $$;

-- Un pedido no cambia de cirugía, salvo este caso: al cerrarla se supo que se eligió para la siguiente.
do $$
declare
  f regprocedure := 'app.solicitud_material_fija()'::regprocedure;
  def text := pg_get_functiondef(f);
  viejo constant text := $v$or (old.cirugia_id is not null and new.cirugia_id is distinct from old.cirugia_id)$v$;
begin
  if (length(def) - length(replace(def, viejo, ''))) / length(viejo) <> 1 then
    raise exception 'app.solicitud_material_fija cambió: revisa 1318';
  end if;
  execute replace(def, viejo, $v$or (old.cirugia_id is not null and new.cirugia_id is distinct from old.cirugia_id
         and not (new.cirugia_id is null and new.estancia_id is not null
                  and exists (select from public.cirugias c join public.pendientes p on p.servicio_id = c.servicio_id
                               where c.id = old.cirugia_id and c.servicio_id = old.servicio_id and c.estado = 'realizada'
                                 and p.id = old.pendiente_id and p.creado_en > app.material_salida(c))))$v$);
end $$;

-- Cerrar la nota y cambiar el material en el mismo instante: el cierre toma la cirugía y luego al paciente; el
-- material, al revés. Cada uno se quedaba con lo que el otro pedía y Postgres cortaba uno de los dos. Ahora el
-- material no espera con el paciente tomado: lo suelta y lo vuelve a tomar cuando la cirugía queda libre. Así
-- encuentra la nota ya cerrada y dice «Esta cirugía ya no admite cambios de material».
create or replace function app.material_tomar_paciente(p_servicio uuid, p_unidad uuid, p_estancia uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  for i in 1..100 loop
    begin
      perform 1 from public.estancias x
        where x.id = p_estancia and x.servicio_id = p_servicio and x.unidad_id = p_unidad for update;
      perform 1 from public.cirugias x
        where x.estancia_id = p_estancia and x.servicio_id = p_servicio and x.unidad_id = p_unidad
          and x.estado in ('en_cola', 'programada', 'suspendida')
        order by x.creado_en, x.id for update nowait;
      return;
    exception when lock_not_available then
      -- Al salir de aquí se suelta el paciente.
      perform pg_sleep(0.05);
    end;
  end loop;
  raise exception 'Alguien está guardando esta cirugía; vuelve a intentarlo' using errcode = 'PT409', hint = 'conflicto_version';
end $$;
revoke all on function app.material_tomar_paciente(uuid, uuid, uuid) from public, anon, authenticated, service_role;

do $$
declare
  x record;
  def text;
begin
  for x in select * from (values
    ('app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid)',
     $v$  perform 1 from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  perform 1 from public.cirugias x
    where p_estancia is not null and x.estancia_id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad
      and x.estado in ('en_cola', 'programada', 'suspendida')
    order by x.creado_en, x.id for update;$v$,
     $v$  if p_estancia is not null then
    perform app.material_tomar_paciente(v_servicio, v_unidad, p_estancia);
  end if;$v$),
    ('app.fn_material_no_requiere(uuid)',
     $v$  perform 1 from public.estancias x
    where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;$v$,
     $v$  perform app.material_tomar_paciente(v_servicio, v_unidad, p_estancia);$v$)) t (funcion, viejo, nuevo)
  loop
    def := pg_get_functiondef(x.funcion::regprocedure);
    if (length(def) - length(replace(def, x.viejo, ''))) / length(x.viejo) <> 1 then
      raise exception '% cambió: revisa 1318', x.funcion;
    end if;
    execute replace(def, x.viejo, x.nuevo);
  end loop;
end $$;

-- ── 5. Lo que el cierre le pide a Material ──────────────────────────────────────────────────────
-- Con la cirugía ya «realizada» y dentro de su misma transacción. Solo lo de antes de su salida de quirófano. Si al paciente le queda otra por hacer, no
-- toca nada: lo que espera es de esa. Devuelve cuántos pendientes cerró; repetirlo no hace nada.
create or replace function app.material_al_operar(c public.cirugias, p_quien uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n integer;
  v_salida timestamptz := app.material_salida(c);
begin
  -- a) Se eligió para un pendiente agregado después de salir: es de la siguiente.
  if c.estado = 'realizada' and c.estancia_id is not null then
    update public.solicitudes_material m set cirugia_id = null
      from public.pendientes p
     where m.servicio_id = c.servicio_id and m.cirugia_id = c.id and m.anulada_en is null and m.estancia_id = c.estancia_id
       and p.id = m.pendiente_id and p.servicio_id = m.servicio_id
       and p.creado_en > v_salida and p.creado_en < m.creado_en;
    if found then
      update public.cirugias x set requiere_material = false
       where x.id = c.id and x.servicio_id = c.servicio_id and x.requiere_material
         and not exists (select from public.pendientes p
                          where p.estancia_id = c.estancia_id and p.servicio_id = c.servicio_id
                            and p.tipo = 'material_osteosintesis' and p.creado_en <= v_salida);
    end if;
  end if;
  if c.estado is distinct from 'realizada' or c.estancia_id is null
     or exists (select from public.cirugias x
                 where x.estancia_id = c.estancia_id and x.servicio_id = c.servicio_id
                   and x.estado in ('en_cola', 'programada', 'suspendida')) then
    return 0;
  end if;
  -- El que esperaba en Piso era para esta (urgencia): así su material usado también lo encuentra.
  if not exists (select from public.solicitudes_material x
                  where x.servicio_id = c.servicio_id and x.cirugia_id = c.id and x.anulada_en is null) then
    update public.solicitudes_material set cirugia_id = c.id
     where id = (select x.id from public.solicitudes_material x
                  where x.servicio_id = c.servicio_id and x.estancia_id = c.estancia_id and x.cirugia_id is null
                    and x.anulada_en is null and x.creado_en <= v_salida
                    and not exists (select from public.pendientes p
                                     where p.id = x.pendiente_id and p.servicio_id = x.servicio_id and p.creado_en > v_salida)
                  order by x.creado_en, x.id limit 1 for update);
    if found then
      update public.cirugias set requiere_material = true
       where id = c.id and servicio_id = c.servicio_id and requiere_material is distinct from true;
    end if;
  end if;
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = p_quien, cierre_decision = 'no_aplica',
         cierre_nota = 'Ya se operó'
   where servicio_id = c.servicio_id and estancia_id = c.estancia_id and tipo = 'material_osteosintesis'
     and estado = 'abierto' and creado_en <= v_salida;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function app.material_al_operar(public.cirugias, uuid) from public, anon, authenticated, service_role;

do $$
declare
  f regprocedure := 'app.fn_cerrar_cirugia(uuid, jsonb, text, uuid)'::regprocedure;
  def text := pg_get_functiondef(f);
  viejo constant text := $v$  perform app.quirofano_cumplir_pendiente_cierre(c, v_quien, 'Cirugía cerrada en Quirófano');$v$;
begin
  if (length(def) - length(replace(def, viejo, ''))) / length(viejo) <> 1 then
    raise exception 'app.fn_cerrar_cirugia cambió: revisa 1318';
  end if;
  execute replace(def, viejo, viejo || $v$
  -- 1318: su pendiente de material ya no se pide.
  perform app.material_al_operar(c, v_quien);$v$);
end $$;
