-- 1344 · Material: ningún pedido vivo se queda sin verse, y lo elegido desde una cirugía es de ella.
--
-- Desde la 1318 un paciente puede tener más de un pedido vivo: el de su cirugía y otro aparte, o varios que esperan.
-- La ficha y la siguiente cirugía escogían uno (el último) y los demás no se veían en ningún lado: al cerrar la nota
-- con dos elegidos después de salir, o al suspender la cirugía con uno aparte.
--
--  1. app.pedido_material trae `otros`: todos los demás pedidos vivos del paciente, con sus opciones y sus piezas. No se
--     junta, cancela ni cambia ninguno.
--  2. Si esperan varios, el de la siguiente cirugía es el PRIMERO que se pidió (Project Manager, 26-dic; antes, el último),
--     en la ficha, al programar, en una urgencia y al cerrar la nota. A la misma hora, siempre el mismo (por id).
--  3. solicitudes_material.elegida_en_cirugia: se eligió o se cambió DESDE esa cirugía. Es de ella: no pasa a la siguiente
--     al cerrar, aunque se haya elegido después de salir.
--  4. Desde una cirugía con hora de quirófano ya pasada no se resuelve el pendiente que se agregó después de esa hora:
--     es de la siguiente (la misma regla del caso b de la 1318). Sin hora de quirófano (una urgencia) no se sabe de cuál
--     es: se resuelve como siempre y, si al cerrar resulta que se agregó después de salir, regresa (como en la 1343).
--  5. Con dos cirugías por hacer a la vez (la suya y una urgencia), cada una con su pedido: ninguna toma, cambia ni cuenta
--     como suyo el de la otra (app.material_apartados). El de una es el ligado, el que se eligió desde ella o el que ya la
--     esperaba cuando entró la otra; la segunda, sin pedido, pide el suyo.
--  6. app.pedido_material trae `para_hoy`: si la cirugía es hoy (una urgencia, de la guardia en curso), y no un día que ya pasó.
--
-- Internas nuevas: app.material_esperan, app.material_apartados y app.material_otros. Varias unidades: todo se busca con el servicio de la fila
-- que se procesa, que sale de la sesión. Los candados de la 1318 (app.material_tomar_paciente) no cambian.

alter table public.solicitudes_material add column elegida_en_cirugia uuid;
alter table public.solicitudes_material
  add constraint solicitudes_material_elegida_en_cirugia_fkey foreign key (elegida_en_cirugia, servicio_id)
  references public.cirugias (id, servicio_id);
create index solicitudes_material_elegida_en on public.solicitudes_material (servicio_id, elegida_en_cirugia)
  where elegida_en_cirugia is not null;
comment on column public.solicitudes_material.elegida_en_cirugia is
  'La cirugía desde la que se eligió o se cambió: el pedido es de ella (1344).';

-- ── 1. Los que esperan a la siguiente cirugía ───────────────────────────────────────────────────
-- Todos. No cuenta el que era para una ya hecha: se pidió antes de que saliera de quirófano y ella no tenía otro (1318).
create function app.material_esperan(e public.estancias) returns setof public.solicitudes_material
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.* from public.solicitudes_material x
   where x.servicio_id = e.servicio_id and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
     and (app.material_desde(e) = '-infinity'
          or not exists (select from public.cirugias c
                          where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada'
                            and app.material_salida(c) >= x.creado_en
                            and not exists (select from public.solicitudes_material y
                                             where y.servicio_id = c.servicio_id and y.cirugia_id = c.id and y.anulada_en is null)))
$$;
revoke all on function app.material_esperan(public.estancias) from public, anon, authenticated, service_role;

create or replace function app.material_espera(e public.estancias) returns public.solicitudes_material
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.* from app.material_esperan(e) x order by x.creado_en, x.id limit 1
$$;

-- Los que esperan pero ya son de otra cirugía por hacer del mismo paciente: los elegidos desde ella y, si es más antigua y no
-- tiene otro, el que ya la esperaba. Vacío si no hay otra por hacer.
create function app.material_apartados(c public.cirugias, e public.estancias) returns uuid[]
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ids uuid[];
  v_otra public.cirugias;
  m public.solicitudes_material;
begin
  if not exists (select from public.cirugias x
                  where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.id is distinct from c.id
                    and x.estado in ('en_cola', 'programada', 'suspendida')) then
    return '{}';
  end if;
  v_ids := array(select x.id from public.solicitudes_material x
                   join public.cirugias o on o.id = x.elegida_en_cirugia and o.servicio_id = x.servicio_id
                  where x.servicio_id = e.servicio_id and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
                    and o.id is distinct from c.id and o.estado in ('en_cola', 'programada', 'suspendida'));
  for v_otra in
    select x.* from public.cirugias x
     where x.estancia_id = e.id and x.servicio_id = e.servicio_id and (x.creado_en, x.id) < (c.creado_en, c.id)
       and x.estado in ('en_cola', 'programada', 'suspendida')
       and not exists (select from public.solicitudes_material y
                        where y.servicio_id = x.servicio_id and y.cirugia_id = x.id and y.anulada_en is null)
     order by x.creado_en, x.id
  loop
    m := app.material_espera_a(v_otra, e);
    if m.creado_en <= c.creado_en then
      v_ids := v_ids || m.id;
    end if;
  end loop;
  return v_ids;
end $$;
revoke all on function app.material_apartados(public.cirugias, public.estancias) from public, anon, authenticated, service_role;

-- b) de la 1318. Lo elegido desde esta cirugía es suyo a cualquier hora, aunque todavía no esté ligado (urgencia en cola).
create or replace function app.material_ya_es_de_otra(c public.cirugias, e public.estancias) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select i.en is not null
     and exists (select from public.solicitudes_material x
                  where x.servicio_id = e.servicio_id and x.anulada_en is null
                    and (x.cirugia_id = c.id
                         or (x.estancia_id = e.id and x.cirugia_id is null and x.id <> all (i.apartados)
                             and (x.creado_en <= i.en or x.elegida_en_cirugia = c.id))))
     and (exists (select from public.pendientes p
                   where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.tipo = 'material_osteosintesis'
                     and p.estado = 'abierto' and p.creado_en > i.en)
          or exists (select from public.solicitudes_material x
                      where x.servicio_id = e.servicio_id and x.estancia_id = e.id and x.cirugia_id is null
                        and x.anulada_en is null and x.creado_en > i.en and x.elegida_en_cirugia is distinct from c.id
                        and x.id <> all (i.apartados)))
    from (select app.material_ya_le_tocaba(c) as en, app.material_apartados(c, e) as apartados) i
$$;

-- El que espera a esta cirugía por hacer: el que se eligió desde ella; si no, el primero que no sea ya de otra (en el caso b, de
-- antes de su hora).
create or replace function app.material_espera_a(c public.cirugias, e public.estancias) returns public.solicitudes_material
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.solicitudes_material;
begin
  select * into m from public.solicitudes_material x
   where x.servicio_id = e.servicio_id and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
     and x.elegida_en_cirugia = c.id
   order by x.creado_en, x.id limit 1;
  if m.id is not null then
    return m;
  end if;
  if app.material_ya_es_de_otra(c, e) then
    select * into m from public.solicitudes_material x
     where x.servicio_id = e.servicio_id and x.estancia_id = e.id and x.cirugia_id is null and x.anulada_en is null
       and x.creado_en <= app.material_ya_le_tocaba(c) and x.id <> all (app.material_apartados(c, e))
     order by x.creado_en, x.id limit 1;
    return m;
  end if;
  select * into m from app.material_esperan(e) x
   where x.id <> all (app.material_apartados(c, e))
   order by x.creado_en, x.id limit 1;
  return m;
end $$;

do $$
declare
  x record;
  def text;
begin
  for x in select * from (values
    ('app.material_destino(uuid, uuid, uuid, uuid)',
     $v$         and x.creado_en > app.material_ya_le_tocaba(c)
       order by x.creado_en desc, x.id limit 1;$v$,
     $v$         and x.creado_en > app.material_ya_le_tocaba(c) and x.elegida_en_cirugia is distinct from c.id  -- 1344
         and x.id <> all (app.material_apartados(c, e))
       order by x.creado_en, x.id limit 1;$v$),
    ('app.material_destino(uuid, uuid, uuid, uuid)',
     $v$         and x.creado_en <= app.material_salida(c)
       order by x.creado_en desc, x.id limit 1;$v$,
     $v$         and x.creado_en <= app.material_salida(c) and x.id <> all (app.material_apartados(c, e))
       order by x.creado_en, x.id limit 1;$v$),
    -- Al programar: si el papel o el pedido de Piso ya es de otra cirugía por hacer, no nace uno en su nombre.
    ('app.quirofano_material_de_cirugia(public.cirugias, boolean)',
     $v$  if not (j ->> 'solicitado')::boolean then$v$,
     $v$  if not (j ->> 'solicitado')::boolean or j ->> 'solicitud_id' is not null then  -- 1344$v$),
    -- El vale de Piso que ya es el pedido de otra cirugía por hacer no cuenta para esta.
    ('app.material_solicitado_de(public.estancias)',
     $v$                          and app.material_ya_es_de_otra(c, e))
     order by$v$,
     $v$                          and app.material_ya_es_de_otra(c, e))
       -- 1344: ni el que ya es el pedido de otra por hacer, si la que se ve en la ficha es una distinta.
       and not exists (select from (select x.* from public.cirugias x
                                     where x.estancia_id = e.id and x.servicio_id = e.servicio_id
                                       and x.estado in ('en_cola', 'programada', 'suspendida')
                                     order by (x.estado = 'programada') desc, x.creado_en desc, x.id limit 1) c
                         join public.solicitudes_material y
                           on y.servicio_id = e.servicio_id and y.estancia_id = e.id and y.anulada_en is null
                         left join public.solicitud_material_pedidos v
                           on v.solicitud_id = y.id and v.servicio_id = y.servicio_id and v.anulado_en is null
                        where (y.pendiente_id = p.id
                               or p.cierre_nota in (app.material_nota_de_vale(v.folio), app.material_nota_de_vale(v.folio) || ', impreso'))
                          and (y.cirugia_id <> c.id or y.id = any (app.material_apartados(c, e))))
     order by$v$),
    -- El «Sí» de otra cirugía por hacer que ya tiene su pedido no es de la que enseña la ficha.
    ('app.material_de_estancia(public.estancias)',
     $v$and c.estado in ('en_cola', 'programada') and c.requiere_material);$v$,
     $v$and c.estado in ('en_cola', 'programada') and c.requiere_material
                             and (c.id is not distinct from v_cirugia
                                  or ((app.material_destino(e.servicio_id, e.unidad_id, c.id, null)).m).id is null));$v$),
    ('app.material_de_estancia(public.estancias)',
     $v$  v_en_cirugia boolean;
$v$, $v$  v_en_cirugia boolean;
  v_cirugia uuid;
$v$),
    ('app.material_de_estancia(public.estancias)',
     $v$    d := app.material_destino(e.servicio_id, e.unidad_id, null, e.id);
$v$, $v$    d := app.material_destino(e.servicio_id, e.unidad_id, null, e.id);
    v_cirugia := (d.c).id;
$v$),
    -- Las dos que ninguna pantalla usa, con la misma regla.
    ('app.fn_marcar_material(uuid, uuid, public.estado_material)',
     $v$      select * into m from public.solicitudes_material x
       where x.servicio_id = v_servicio and x.estancia_id = e.id and x.anulada_en is null
       order by x.creado_en desc, x.id limit 1;$v$,
     $v$      m := app.material_espera(e);$v$),
    -- De dos cirugías por hacer, la misma que enseña la ficha.
    ('app.fn_marcar_material(uuid, uuid, public.estado_material)',
     $v$     order by (x.estado = 'programada') desc, x.creado_en limit 1;$v$,
     $v$     order by (x.estado = 'programada') desc, x.creado_en desc, x.id limit 1;$v$),
    ('app.fn_pedir_material_simple(uuid, text, uuid)',
     $v$   order by (x.estado = 'programada') desc, x.creado_en, x.id$v$,
     $v$   order by (x.estado = 'programada') desc, x.creado_en desc, x.id$v$),
    ('app.fn_pedir_material_simple(uuid, text, uuid)',
     $v$     and ((c.id is not null and x.cirugia_id = c.id) or (x.estancia_id = e.id and x.cirugia_id is null))
   order by (x.cirugia_id is not null) desc, x.creado_en desc, x.id$v$,
     $v$     and ((c.id is not null and x.cirugia_id = c.id) or (x.estancia_id = e.id and x.cirugia_id is null))
     and x.id <> all (case when c.id is null then '{}' else app.material_apartados(c, e) end)
   order by (x.cirugia_id is not null) desc, x.creado_en, x.id$v$)) t (funcion, viejo, nuevo)
  loop
    def := pg_get_functiondef(x.funcion::regprocedure);
    if (length(def) - length(replace(def, x.viejo, ''))) / length(x.viejo) <> 1 then
      raise exception '% cambió: revisa 1344', x.funcion;
    end if;
    execute replace(def, x.viejo, x.nuevo);
  end loop;
end $$;

-- ── 2. Los demás pedidos vivos, a la vista ──────────────────────────────────────────────────────
-- Los del paciente que no son p_principal ni de una cirugía ya hecha. Sin nombres de proveedor.
create function app.material_otros(c public.cirugias, e public.estancias, p_principal uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'solicitud_id', m.id, 'nombre', m.nombre, 'estado', m.estado, 'opcion_confirmada', m.opcion_confirmada,
           'folio', p.folio, 'impreso_en', p.impreso_en, 'observaciones', p.observaciones,
           'solicitada_en', m.solicitada_en,
           'solicitada_por', (select x.nombre_completo from public.personal x
                               where x.id = m.solicitada_por and x.servicio_id = m.servicio_id),
           'dia', (app.material_cuando(m)).dia, 'en_texto', p.id is null,
           'opciones', (select coalesce(jsonb_agg(jsonb_build_object(
                                 'id', o.id, 'orden', o.orden, 'sistema_id', o.sistema_id, 'nombre', o.nombre, 'estado', o.estado,
                                 'renglones', app.material_renglones_de(o.id, o.servicio_id)) order by o.orden), '[]')
                          from public.solicitud_material_opciones o
                         where o.solicitud_id = m.id and o.servicio_id = m.servicio_id and o.anulada_en is null and p.id is not null))
           order by m.creado_en, m.id), '[]')
    from public.solicitudes_material m
    left join public.solicitud_material_pedidos p on p.solicitud_id = m.id and p.servicio_id = m.servicio_id and p.anulado_en is null
    left join public.cirugias o on o.id = m.cirugia_id and o.servicio_id = m.servicio_id
   where m.servicio_id = e.servicio_id and m.estancia_id = e.id and m.anulada_en is null
     and m.id is distinct from p_principal and o.estado is distinct from 'realizada'
$$;
revoke all on function app.material_otros(public.cirugias, public.estancias, uuid) from public, anon, authenticated, service_role;

do $$
declare
  f regprocedure := 'app.pedido_material(uuid, uuid)'::regprocedure;
  def text := pg_get_functiondef(f);
  viejo constant text := $v$    'solicitud_id', m.id, 'version', m.version,
$v$;
begin
  if (length(def) - length(replace(def, viejo, ''))) / length(viejo) <> 1 then
    raise exception 'app.pedido_material cambió: revisa 1344';
  end if;
  execute replace(def, viejo, viejo || $v$    -- 1344: los demás pedidos vivos del paciente. Desde una cirugía ya hecha, o a la que
    -- ya le tocaba y tiene el suyo, no: son de otra y se ven en la ficha.
    'otros', case when p_cirugia is not null and ((d.c).estado = 'realizada' or app.material_ya_es_de_otra(d.c, d.e)) then '[]'::jsonb
                  else app.material_otros(d.c, d.e, m.id) end,
    -- 1344: «sin_confirmar» también vale si su día ya pasó; así la tarjeta solo dice «Es para hoy» cuando es hoy.
    -- Una urgencia es de la guardia en curso, que de madrugada empezó ayer.
    'para_hoy', coalesce((app.programacion_viva_de(d.c)).fecha = app.hoy_del_servicio(v_servicio),
                         (app.cirugia_urgencia_de(d.c)).guardia >= app.dia_de_guardia_de(v_servicio, now()), true),
$v$);
end $$;

-- ── 3. Elegir desde la cirugía ──────────────────────────────────────────────────────────────────
do $$
declare
  f regprocedure := 'app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid)'::regprocedure;
  def text := pg_get_functiondef(f);
  cambio text[];
begin
  foreach cambio slice 1 in array array[
    [$v$  v_conservadas integer;
$v$, $v$  v_conservadas integer;
  v_corte timestamptz := 'infinity';
  v_suyo uuid;
$v$],
    [$v$  -- La respuesta de Piso queda en «Sí» y su pendiente$v$,
     $v$  -- 1344: desde una cirugía a la que ya le tocaba, lo agregado después de su hora es de la siguiente.
  if p_cirugia is not null and app.material_ya_le_tocaba(d.c) is not null then
    v_corte := coalesce((app.programacion_viva_de(d.c)).inicio, v_corte);
  end if;
  -- La respuesta de Piso queda en «Sí» y su pendiente$v$],
    [$v$and x.estado = 'abierto'
     order by x.creado_en desc, x.id limit 1 for update;$v$,
     $v$and x.estado = 'abierto'
       and x.creado_en <= v_corte
     order by x.creado_en desc, x.id limit 1 for update;$v$],
    [$v$      returning * into v_pendiente;
    end if;
$v$, $v$      returning * into v_pendiente;
    end if;
    v_suyo := v_pendiente.id;
$v$],
    [$v$  perform set_config('app.material_pidiendo', '', true);
$v$, $v$  perform set_config('app.material_pidiendo', '', true);
  if p_cirugia is not null and m.elegida_en_cirugia is distinct from p_cirugia then
    update public.solicitudes_material set elegida_en_cirugia = p_cirugia
     where id = m.id and servicio_id = v_servicio returning * into m;
  end if;
$v$],
    [$v$and x.estado = 'abierto'
       order by x.creado_en desc, x.id for update$v$,
     $v$and x.estado = 'abierto'
         and (x.creado_en <= v_corte or x.id = v_suyo)
       order by x.creado_en desc, x.id for update$v$]
  ] loop
    if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
      raise exception 'app.fn_pedir_material cambió: revisa 1344 (%)', left(cambio[1], 60);
    end if;
    def := replace(def, cambio[1], cambio[2]);
  end loop;
  execute def;
end $$;

-- ── 4. Al cerrar ────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f regprocedure := 'app.material_al_operar(public.cirugias, uuid)'::regprocedure;
  def text := pg_get_functiondef(f);
  -- Ligarlo ya con el día de su cirugía (1342), para el que esperaba y para el que se eligió desde ella.
  ligar constant text := $v$      m.cirugia_id := c.id;
      q := app.material_cuando(m);
      update public.solicitud_material_pedidos x
         set dia = q.dia, inicio = q.inicio, turno = q.turno, sala_id = q.sala_id
       where x.id = (app.material_pedido_de(m.id, m.servicio_id)).id and x.dia is distinct from q.dia;
      update public.solicitudes_material set cirugia_id = c.id where id = m.id;
$v$;
  cambio text[];
begin
  foreach cambio slice 1 in array array[
    [$v$  v_salida timestamptz := app.material_salida(c);
$v$, $v$  v_salida timestamptz := app.material_salida(c);
  e public.estancias;
$v$],
    [$v$         and p.creado_en > v_salida and p.creado_en < x.creado_en
         for update of x$v$,
     $v$         and p.creado_en > v_salida and p.creado_en < x.creado_en
         and x.elegida_en_cirugia is distinct from c.id  -- 1344: el que se eligió desde ella no se mueve
         for update of x$v$],
    [$v$  if c.estado is distinct from 'realizada' or c.estancia_id is null
     or exists ($v$,
     $v$  -- 1344: el que se eligió desde esta cirugía y seguía sin ligar es suyo, a cualquier hora y aunque le quede otra. También el
  -- que ya la esperaba cuando entró la otra, si se pidió antes de que saliera.
  if c.estado = 'realizada' and c.estancia_id is not null
     and not exists (select from public.solicitudes_material x
                      where x.servicio_id = c.servicio_id and x.cirugia_id = c.id and x.anulada_en is null) then
    select * into e from public.estancias x where x.id = c.estancia_id and x.servicio_id = c.servicio_id;
    select * into m from public.solicitudes_material x
     where x.servicio_id = c.servicio_id and x.estancia_id = c.estancia_id and x.cirugia_id is null
       and x.anulada_en is null
       and (x.elegida_en_cirugia = c.id
            or (x.creado_en <= v_salida and x.id = (app.material_espera_a(c, e)).id
                and exists (select from public.cirugias o
                             where o.estancia_id = e.id and o.servicio_id = e.servicio_id
                               and o.estado in ('en_cola', 'programada', 'suspendida') and (o.creado_en, o.id) > (c.creado_en, c.id)
                               and x.creado_en <= o.creado_en)
                and not exists (select from public.pendientes p
                                 where p.id = x.pendiente_id and p.servicio_id = x.servicio_id and p.creado_en > v_salida)))
     order by (x.elegida_en_cirugia is not distinct from c.id) desc, x.creado_en, x.id limit 1 for update;
    if m.id is not null then
$v$ || ligar || $v$    end if;
  end if;
  if c.estado is distinct from 'realizada' or c.estancia_id is null
     or exists ($v$]
  ] loop
    if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
      raise exception 'app.material_al_operar cambió: revisa 1344 (%)', left(cambio[1], 60);
    end if;
    def := replace(def, cambio[1], cambio[2]);
  end loop;
  if position(ligar in pg_get_functiondef(f)) = 0 then
    raise exception 'app.material_al_operar cambió cómo liga: revisa 1344';
  end if;
  execute def;
end $$;

-- Regresa también el que resolvió un pedido elegido desde esta cirugía, si se agregó después de que saliera: era de la
-- siguiente. Va antes que lo de la 1343 y con su propia regla: aquí nadie lo canceló, así que no importa si hay otros.
do $$
declare
  f regprocedure := 'app.material_revivir(public.cirugias)'::regprocedure;
  def text := pg_get_functiondef(f);
  cambio text[];
begin
  foreach cambio slice 1 in array array[
    [$v$  n integer;
begin
$v$, $v$  n integer;
  v_regresan uuid[];
begin
  if c.estado = 'realizada' and c.estancia_id is not null then  -- 1344
    with nuevos as (
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos,
                                   creado_por, del_jefe, creado_en)
    select p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
           p.datos || jsonb_build_object('deshace', p.id), p.creado_por, p.del_jefe, p.creado_en
      from public.solicitudes_material m
      left join public.solicitud_material_pedidos v on v.solicitud_id = m.id and v.servicio_id = m.servicio_id and v.anulado_en is null
      join public.pendientes p on p.servicio_id = m.servicio_id and p.estancia_id = m.estancia_id
                              and (p.id = m.pendiente_id
                                   or p.cierre_nota in (app.material_nota_de_vale(v.folio), app.material_nota_de_vale(v.folio) || ', impreso'))
     where m.servicio_id = c.servicio_id and m.estancia_id = c.estancia_id and m.cirugia_id = c.id and m.anulada_en is null
       and m.elegida_en_cirugia = c.id and p.tipo = 'material_osteosintesis' and p.estado = 'resuelto'
       -- El que nació y se cerró al pedir (sin pendiente de Piso) no era de nadie más.
       and p.creado_en > v_salida
       and exists (select from public.pendiente_solicitudes x
                    where x.servicio_id = p.servicio_id and x.pendiente_id = p.id and x.creado_en > p.creado_en)
       and not exists (select from public.pendientes x where x.servicio_id = p.servicio_id and x.datos ->> 'deshace' = p.id::text)
     order by p.creado_en, p.id
    on conflict do nothing
    returning id)
    select array_agg(x.id) into v_regresan from nuevos x;
    -- Sin la solicitud que heredó (app.pendiente_solicitud_sigue): lo pedido fue para la cirugía hecha.
    update public.pendiente_solicitudes set deshecha_en = now(), deshecha_por = registrada_por
     where servicio_id = c.servicio_id and pendiente_id = any (v_regresan) and deshecha_en is null;
  end if;
$v$]
  ] loop
    if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
      raise exception 'app.material_revivir cambió: revisa 1344';
    end if;
    def := replace(def, cambio[1], cambio[2]);
  end loop;
  execute def;
end $$;
