-- 1343 · Material: al anular un cierre, o corregir la hora de salida, regresa el pendiente que ese cierre canceló.
--
-- El cierre cancela con «Ya se operó» los pendientes de material de antes de la salida de quirófano (1318). Con una
-- salida mal capturada (más tarde que la real) se lleva también lo que se agregó para la siguiente cirugía.
--
-- Al anular el cierre (app.fn_anular_cierre, de Quirófano; aquí solo se le agrega esa línea) ahora regresan los que canceló
-- ese cierre, y solo esos, aunque no se vuelva a cerrar: la cirugía ya no está hecha. Al cerrar otra vez se cancelan de nuevo
-- los de antes de la salida; los de después se quedan.
--
-- También al volver a cerrar (app.material_revivir), para lo que al anular no pudo regresar.
--
-- Un pendiente cerrado no se reabre (app.censo_fila_fija): nace otro encadenado con `anterior_id`, como en
-- app.fn_deshacer_pendiente, con su texto, su autor, su prioridad y la hora original, para que siga siendo de la misma
-- cirugía si la salida se vuelve a corregir. Solo los que canceló esta cirugía (`datos.ya_se_opero`, 1342) y una vez.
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
$v$, $v$    -- 1343: aunque le quede otra cirugía, lo que regresó al anular este mismo cierre se cancela otra vez.
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = p_quien, cierre_decision = 'no_aplica',
           cierre_nota = 'Ya se operó', datos = datos || jsonb_build_object('ya_se_opero', c.id)
     where c.estado = 'realizada' and servicio_id = c.servicio_id and estancia_id = c.estancia_id
       and tipo = 'material_osteosintesis' and estado = 'abierto' and creado_en <= v_salida
       and datos ->> 'regreso_al_anular' = c.id::text;
    perform app.material_revivir(c);  -- 1343
    return 0;
$v$],
    [$v$  get diagnostics n = row_count;
$v$, $v$  get diagnostics n = row_count;
  perform app.material_revivir(c);  -- 1343
$v$]
  ] loop
    if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
      raise exception 'app.material_al_operar cambió: revisa 1343';
    end if;
    def := replace(def, cambio[1], cambio[2]);
  end loop;
  execute def;
end $$;

-- Los que canceló el cierre que se anula; `datos.regreso_al_anular` dice de cuál cirugía. Cada uno vuelve una vez: si se cierra y se anula de nuevo, vuelve el último.
create function app.material_al_anular_cierre(p_servicio uuid, p_estancia uuid, p_cirugia uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n integer;
begin
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos,
                                 creado_por, del_jefe, creado_en)
  select p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
         (p.datos - 'ya_se_opero') || jsonb_build_object('deshace', p.id, 'regreso_al_anular', p_cirugia),
         p.creado_por, p.del_jefe, p.creado_en
    from public.pendientes p
   where p.servicio_id = p_servicio and p.estancia_id = p_estancia and p.tipo = 'material_osteosintesis'
     and p.estado = 'cancelado' and p.datos ->> 'ya_se_opero' = p_cirugia::text
     and not exists (select from public.pendientes x where x.anterior_id = p.id and x.servicio_id = p.servicio_id)
   order by p.cerrado_en desc, p.creado_en, p.id
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function app.material_al_anular_cierre(uuid, uuid, uuid) from public, anon, authenticated, service_role;

do $$
declare
  f regprocedure := 'app.fn_anular_cierre(uuid, text)'::regprocedure;
  def text := pg_get_functiondef(f);
  viejo constant text := $v$    -- El estado de antes, solo si el vigente es el que puso la salida de esta cirugía.
$v$;
begin
  if (length(def) - length(replace(def, viejo, ''))) / length(viejo) <> 1 then
    raise exception 'app.fn_anular_cierre cambió: revisa 1343';
  end if;
  execute replace(def, viejo, $v$    -- 1343: su pendiente de material, que canceló el cierre.
    perform app.material_al_anular_cierre(v_servicio, e.id, c.id);
$v$ || viejo);
end $$;
