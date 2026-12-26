-- 1342 · Material: cierra los pendientes de material que quedaron abiertos en cirugías cerradas antes de la 1318.
--
-- Regla: se cierra solo si se creó antes de una salida de quirófano registrada, el paciente no tiene otra cirugía por hacer
-- y después de esa salida nadie contestó si requiere material, inició el protocolo (aunque lo haya deshecho) ni pidió
-- material. Ante la duda, sigue abierto. No borra: cancela con «Ya se operó», sin persona, porque nadie lo cerró a mano.
-- Repetirla no hace nada.
--
-- Antes se corrige app.material_al_operar: al ligar a su cirugía el pedido que esperaba en Piso, el día pasaba de
-- «sin fecha» al de la cirugía y app.material_al_dia lo tomaba como cambio de fecha: borraba lo confirmado y volvía a
-- buscar proveedor, ya operado el paciente. Ahora el pedido toma ese día antes de ligarse.
-- Cuando el pedido pasa a la siguiente cirugía (1318) sí es un cambio de día (Project Manager, 26-dic): se queda sin día,
-- vuelve a «Solicitado» desde ese momento, se borra lo confirmado a mano y el proveedor contesta otra vez
-- (app.material_reconfirmar, 1284; el que va en texto, como en 0902). El que se queda en su cirugía no cambia.
--
-- Varias unidades: la función recibe el servicio y solo recorre lo suyo; se corre servicio por servicio.

do $$
declare
  f regprocedure := 'app.material_al_operar(public.cirugias, uuid)'::regprocedure;
  def text := pg_get_functiondef(f);
  cambio text[];
begin
  foreach cambio slice 1 in array array[
    [$v$  n integer;
$v$, $v$  n integer;
  m public.solicitudes_material;
  q record;
$v$],
    [$v$    update public.solicitudes_material m set cirugia_id = null
      from public.pendientes p
     where m.servicio_id = c.servicio_id and m.cirugia_id = c.id and m.anulada_en is null and m.estancia_id = c.estancia_id
       and p.id = m.pendiente_id and p.servicio_id = m.servicio_id
       and p.creado_en > v_salida and p.creado_en < m.creado_en;
$v$, $v$    for m in
      select x.* from public.solicitudes_material x
        join public.pendientes p on p.id = x.pendiente_id and p.servicio_id = x.servicio_id
       where x.servicio_id = c.servicio_id and x.cirugia_id = c.id and x.anulada_en is null and x.estancia_id = c.estancia_id
         and p.creado_en > v_salida and p.creado_en < x.creado_en
         for update of x
    loop
      -- 1342: pasar a la siguiente es cambiar de día: sin fecha, y lo confirmado se vuelve a pedir.
      update public.solicitud_material_pedidos x
         set dia = null, inicio = null, turno = null, sala_id = null, dia_antes = coalesce(x.dia, x.dia_antes),
             inicio_antes = null, turno_antes = null, sala_antes = null, hora_cambio_en = null
       where x.id = (app.material_pedido_de(m.id, m.servicio_id)).id and x.dia is not null;
      perform app.material_reconfirmar(m.id, m.servicio_id);
      update public.solicitudes_material set cirugia_id = null where id = m.id;
      -- El que va en texto no tiene opciones que volver a calcular.
      update public.solicitudes_material
         set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null, opcion_confirmada = null
       where id = m.id and estado = 'confirmado';
      perform app.material_resolver(m.id);
    end loop;
$v$],
    [$v$    update public.solicitudes_material set cirugia_id = c.id
     where id = (select x.id from public.solicitudes_material x
                  where x.servicio_id = c.servicio_id and x.estancia_id = c.estancia_id and x.cirugia_id is null
                    and x.anulada_en is null and x.creado_en <= v_salida
                    and not exists (select from public.pendientes p
                                     where p.id = x.pendiente_id and p.servicio_id = x.servicio_id and p.creado_en > v_salida)
                  order by x.creado_en, x.id limit 1 for update);
$v$, $v$    select * into m from public.solicitudes_material x
     where x.servicio_id = c.servicio_id and x.estancia_id = c.estancia_id and x.cirugia_id is null
       and x.anulada_en is null and x.creado_en <= v_salida
       and not exists (select from public.pendientes p
                        where p.id = x.pendiente_id and p.servicio_id = x.servicio_id and p.creado_en > v_salida)
     order by x.creado_en, x.id limit 1 for update;
    if m.id is not null then
      -- 1342: ya con el día de su cirugía, para que ligarlo no cuente como cambio de fecha ni borre lo confirmado.
      m.cirugia_id := c.id;
      q := app.material_cuando(m);
      update public.solicitud_material_pedidos x
         set dia = q.dia, inicio = q.inicio, turno = q.turno, sala_id = q.sala_id
       where x.id = (app.material_pedido_de(m.id, m.servicio_id)).id and x.dia is distinct from q.dia;
      update public.solicitudes_material set cirugia_id = c.id where id = m.id;
    end if;
$v$],
    -- Qué cirugía lo canceló: si su cierre se anula y se corrige la salida, así se sabe cuál regresa (1343).
    [$v$         cierre_nota = 'Ya se operó'
$v$, $v$         cierre_nota = 'Ya se operó', datos = datos || jsonb_build_object('ya_se_opero', c.id)
$v$]
  ] loop
    if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
      raise exception 'app.material_al_operar cambió: revisa 1342';
    end if;
    def := replace(def, cambio[1], cambio[2]);
  end loop;
  execute def;
end $$;

-- Después de salir de esta cirugía, ¿nada dice que el paciente va a otra? Sin hora de salida (ni de entrada) no se sabe.
create function app.material_sin_senas_de_otra(c public.cirugias) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(c.salida_quirofano, c.entrada_quirofano) is not null
     and not exists (select from public.cirugias x
                      where x.estancia_id = c.estancia_id and x.servicio_id = c.servicio_id
                        and x.estado in ('en_cola', 'programada', 'suspendida'))
     and not exists (select from public.estancias e
                      where e.id = c.estancia_id and e.servicio_id = c.servicio_id
                        and e.requiere_material_en > app.material_salida(c))
     and not exists (select from public.protocolo_inicios i
                      where i.estancia_id = c.estancia_id and i.servicio_id = c.servicio_id
                        and i.iniciado_en > app.material_salida(c))
     and not exists (select from public.solicitudes_material m
                      where m.estancia_id = c.estancia_id and m.servicio_id = c.servicio_id
                        and greatest(m.creado_en, m.solicitada_en) > app.material_salida(c))
$$;
revoke all on function app.material_sin_senas_de_otra(public.cirugias) from public, anon, authenticated, service_role;

-- De un servicio: sus cirugías hechas, en orden de salida, de pacientes que siguen aquí y tienen abierto un pendiente
-- de material de antes de salir, sin señas de que vayan a otra. Devuelve cuántos pendientes cerró.
create function app.material_cerrar_de_operados(p_servicio uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
  n integer := 0;
begin
  for c in
    select x.* from public.cirugias x
      join public.estancias e on e.id = x.estancia_id and e.servicio_id = x.servicio_id
     where x.servicio_id = p_servicio and x.estado = 'realizada' and e.egreso_en is null and e.invalidada_en is null
       and app.material_sin_senas_de_otra(x)
       and exists (select from public.pendientes p
                    where p.estancia_id = e.id and p.servicio_id = p_servicio and p.tipo = 'material_osteosintesis'
                      and p.estado = 'abierto' and p.creado_en <= app.material_salida(x))
     order by app.material_salida(x), x.id
  loop
    perform 1 from public.estancias e where e.id = c.estancia_id and e.servicio_id = p_servicio for update;
    -- Lo pudo cerrar ya la cirugía anterior del mismo paciente, o cambiar mientras se esperaba.
    if app.material_sin_senas_de_otra(c) and exists (select from public.pendientes p
                where p.estancia_id = c.estancia_id and p.servicio_id = p_servicio and p.tipo = 'material_osteosintesis'
                  and p.estado = 'abierto' and p.creado_en <= app.material_salida(c)) then
      n := n + app.material_al_operar(c, null);
    end if;
  end loop;
  return n;
end $$;
revoke all on function app.material_cerrar_de_operados(uuid) from public, anon, authenticated, service_role;

do $$
declare
  s record;
begin
  for s in select x.id from public.servicios x order by x.id loop
    perform app.material_cerrar_de_operados(s.id);
  end loop;
end $$;
