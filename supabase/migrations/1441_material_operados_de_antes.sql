-- 1441 · Material: cierra los pendientes de material que quedaron abiertos en cirugías cerradas antes de la 1312.
--
-- La misma regla que usa el cierre desde la 1312 (app.material_al_operar): solo lo creado antes de la salida de
-- quirófano; si al paciente le queda otra cirugía por hacer, no se toca nada; lo agregado después sigue abierto. No
-- borra: cancela con «Ya se operó», sin persona, porque nadie lo cerró a mano. Repetirla no hace nada.
--
-- Antes se corrige app.material_al_operar: al ligar a su cirugía el pedido que esperaba en Piso, el día pasaba de
-- «sin fecha» al de la cirugía y app.material_al_dia lo tomaba como cambio de fecha: borraba lo confirmado y volvía a
-- buscar proveedor, ya operado el paciente. Ahora el pedido toma ese día antes de ligarse.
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
    [$v$    update public.solicitudes_material set cirugia_id = c.id
     where id = (select x.id from public.solicitudes_material x
                  where x.servicio_id = c.servicio_id and x.estancia_id = c.estancia_id and x.cirugia_id is null
                    and x.anulada_en is null and x.creado_en <= app.material_salida(c)
                  order by x.creado_en desc, x.id limit 1 for update);
$v$, $v$    select * into m from public.solicitudes_material x
     where x.servicio_id = c.servicio_id and x.estancia_id = c.estancia_id and x.cirugia_id is null
       and x.anulada_en is null and x.creado_en <= app.material_salida(c)
     order by x.creado_en desc, x.id limit 1 for update;
    if m.id is not null then
      -- 1441: ya con el día de su cirugía, para que ligarlo no cuente como cambio de fecha ni borre lo confirmado.
      m.cirugia_id := c.id;
      q := app.material_cuando(m);
      update public.solicitud_material_pedidos x
         set dia = q.dia, inicio = q.inicio, turno = q.turno, sala_id = q.sala_id
       where x.id = (app.material_pedido_de(m.id, m.servicio_id)).id and x.dia is distinct from q.dia;
      update public.solicitudes_material set cirugia_id = c.id where id = m.id;
    end if;
$v$],
    -- Qué cirugía lo canceló: si su cierre se anula y se corrige la salida, así se sabe cuál regresa (1442).
    [$v$         cierre_nota = 'Ya se operó'
$v$, $v$         cierre_nota = 'Ya se operó', datos = datos || jsonb_build_object('ya_se_opero', c.id)
$v$]
  ] loop
    if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
      raise exception 'app.material_al_operar cambió: revisa 1441';
    end if;
    def := replace(def, cambio[1], cambio[2]);
  end loop;
  execute def;
end $$;

-- De un servicio: sus cirugías hechas, en orden de salida, de pacientes que siguen aquí y tienen abierto un pendiente
-- de material de antes de salir. Devuelve cuántos pendientes cerró.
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
       and exists (select from public.pendientes p
                    where p.estancia_id = e.id and p.servicio_id = p_servicio and p.tipo = 'material_osteosintesis'
                      and p.estado = 'abierto' and p.creado_en <= app.material_salida(x))
     order by app.material_salida(x), x.id
  loop
    perform 1 from public.estancias e where e.id = c.estancia_id and e.servicio_id = p_servicio for update;
    -- Lo pudo cerrar ya la cirugía anterior del mismo paciente.
    if exists (select from public.pendientes p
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
