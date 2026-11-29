-- Pantallas del censo (f1-censo-pantallas): "Deshacer" tras resolver un pendiente con un toque.
--
-- Un pendiente cerrado no se reabre (app.censo_fila_fija, 0040): lo cerrado es historia. Deshacer
-- es entonces abrir uno NUEVO igual, encadenado al que se cerró (origen 'cadena', anterior_id =
-- el cerrado), y cancelar el "¿ya se tomaron?" que ese cierre haya abierto si sigue abierto. Así
-- la bitácora conserva las dos cosas: que se marcó y que se deshizo.
--
-- Límites (supuesto conservador): solo quien lo cerró (misma persona declarada o el jefe que lo
-- cerró) y dentro de los 10 minutos siguientes; después se usa "Agregar pendiente". Repetir el
-- deshacer devuelve el mismo pendiente (idempotente): el índice "uno abierto por tipo" lo impide
-- duplicar.

create or replace function app.fn_deshacer_pendiente(p_pendiente uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  n public.pendientes;
  c public.pendientes;
begin
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  -- Mismo orden de candados que las demás operaciones: estancia y luego sus filas hijas.
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.estado = 'abierto' then
    -- Nada que deshacer: sigue abierto.
    return jsonb_build_object('pendiente', to_jsonb(p), 'cancelado', null);
  end if;

  -- ¿Ya se deshizo? Devuelve el que se abrió entonces.
  select * into n from public.pendientes x
   where x.anterior_id = p.id and x.tipo = p.tipo and x.estado = 'abierto';
  if n.id is not null then
    return jsonb_build_object('pendiente', to_jsonb(n), 'cancelado', null);
  end if;

  if p.cerrado_por is distinct from app.personal_actual() then
    raise exception 'Solo quien lo marcó puede deshacerlo' using errcode = '42501';
  end if;
  if p.cerrado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; agrega el pendiente de nuevo' using errcode = 'P0001';
  end if;
  if p.tipo in ('a_cargo_otro_servicio', 'envio_tercer_nivel') then
    raise exception 'Ese pendiente se registra con su propia operación' using errcode = '22023';
  end if;

  -- El "¿ya se tomaron?" que abrió este cierre (cadena), si nadie lo ha tocado.
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'no_aplica', cierre_nota = 'Se deshizo el pendiente anterior'
   where anterior_id = p.id and estado = 'abierto' and tipo = 'labs_tomados'
  returning * into c;

  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen,
                                 anterior_id, datos, creado_por)
  values (p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
          p.datos || jsonb_build_object('deshace', p.id), app.personal_actual())
  on conflict do nothing
  returning * into n;
  if n.id is null then
    -- Ya hay otro abierto del mismo tipo (lo agregó alguien más): ese es el vigente.
    select * into n from public.pendientes x
     where x.estancia_id = p.estancia_id and x.tipo = p.tipo and x.estado = 'abierto'
       and (p.tipo not in ('otro', 'lab_especial')
            or lower(trim(x.descripcion)) = lower(trim(p.descripcion)));
  end if;
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('pendiente', to_jsonb(n),
                            'cancelado', case when c.id is not null then to_jsonb(c) end);
end $$;

grant execute on function app.fn_deshacer_pendiente(uuid) to authenticated;
