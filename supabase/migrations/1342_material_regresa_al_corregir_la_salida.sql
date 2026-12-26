-- 1342 · Material: si se corrige la hora de salida, regresa el pendiente que el cierre canceló de más.
--
-- El cierre cancela con «Ya se operó» los pendientes de material de antes de la salida de quirófano (1318). Con una
-- salida mal capturada (más tarde que la real) se lleva también lo que se agregó para la siguiente cirugía. Al anular
-- ese cierre y volver a cerrar con la hora correcta, ahora regresa.
--
-- Un pendiente cerrado no se reabre (app.censo_fila_fija): nace otro encadenado con `anterior_id`, como en
-- app.fn_deshacer_pendiente, con su texto, su autor, su prioridad y la hora original, para que siga siendo de la misma
-- cirugía si la salida se vuelve a corregir. Solo los que canceló esta cirugía (`datos.ya_se_opero`, 1341) y una vez.
-- Si entretanto ya se volvió a agregar o a pedir material para la siguiente, no regresa nada: ya está.
--
-- Interna, sin permisos. Varias unidades: todo se busca con el servicio de la cirugía que se cierra.
create function app.material_revivir(c public.cirugias) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_salida timestamptz := app.material_salida(c);
  n integer;
begin
  if c.estado is distinct from 'realizada' or c.estancia_id is null
     or exists (select from public.pendientes p
                 where p.servicio_id = c.servicio_id and p.estancia_id = c.estancia_id and p.tipo = 'material_osteosintesis'
                   and p.estado = 'abierto' and p.creado_en > v_salida)
     or exists (select from public.solicitudes_material m
                  left join public.cirugias o on o.id = m.cirugia_id and o.servicio_id = m.servicio_id
                 where m.servicio_id = c.servicio_id and m.estancia_id = c.estancia_id and m.anulada_en is null
                   and m.cirugia_id is distinct from c.id
                   and (m.creado_en > v_salida or o.estado in ('en_cola', 'programada', 'suspendida'))) then
    return 0;
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos,
                                 creado_por, del_jefe, creado_en)
  select p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
         (p.datos - 'ya_se_opero') || jsonb_build_object('deshace', p.id),
         p.creado_por, p.del_jefe, p.creado_en
    from public.pendientes p
   where p.servicio_id = c.servicio_id and p.estancia_id = c.estancia_id and p.tipo = 'material_osteosintesis'
     and p.estado = 'cancelado' and p.datos ->> 'ya_se_opero' = c.id::text and p.creado_en > v_salida
     and not exists (select from public.pendientes x where x.anterior_id = p.id and x.servicio_id = p.servicio_id)
   order by p.creado_en, p.id
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function app.material_revivir(public.cirugias) from public, anon, authenticated, service_role;

do $$
declare
  f regprocedure := 'app.material_al_operar(public.cirugias, uuid)'::regprocedure;
  def text := pg_get_functiondef(f);
  cambio text[];
begin
  foreach cambio slice 1 in array array[
    [$v$    return 0;
$v$, $v$    perform app.material_revivir(c);  -- 1342
    return 0;
$v$],
    [$v$  get diagnostics n = row_count;
$v$, $v$  get diagnostics n = row_count;
  perform app.material_revivir(c);  -- 1342
$v$]
  ] loop
    if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
      raise exception 'app.material_al_operar cambió: revisa 1342';
    end if;
    def := replace(def, cambio[1], cambio[2]);
  end loop;
  execute def;
end $$;
