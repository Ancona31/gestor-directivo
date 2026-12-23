-- 1291 · Material: lo que pedir desde el panel deja en Piso, y si el vale se imprimió.
-- Origen: revisión de Piso (23-dic) y regla 0642 («al imprimir la hoja o al entregarla ahí se termina el
-- pendiente, debe salir como material solicitado»). Las funciones de Piso no cambian: se les deja el rastro
-- que ya leen.
--
--  · app.fn_pedir_material (1284; misma firma y mismo resultado):
--      – cierra TODOS los pendientes de material abiertos de la estancia, no solo el más nuevo;
--      – también el que se reabrió con «Deshacer» o quedó en «Confirmar que llegó»: ya tiene solicitud y el
--        disparador de 0642 no corre, así que se cierra aquí;
--      – sin pendiente previo, lo crea y lo cierra: app.material_solicitado_de contesta que sí;
--      – la nota de cierre lleva el folio: «Material solicitado · vale M-000005».
--  · app.fn_marcar_vale_impreso(p_cirugia uuid, p_estancia uuid) → jsonb {folio, impreso_en}: el vale salió
--    (se compartió o se abrió el diálogo de impresión, como 0540). Queda en el pedido
--    (`impreso_en`, `impreso_por`: la última vez) y la nota del pendiente termina en «, impreso».
--    La solicitud de Piso sigue «sin_imprimir»: «impresa» exige una hoja de formatos_emitidos, que lleva
--    otro folio y otro formato que el papel que se entregó.
--  · app.pedido_material: agrega `impreso_en`.
--  · app.material_folio(folio) → «M-000005»: distingue este vale del de Piso (como folioDeVale en
--    src/lib/material/pedido.ts). El número guardado no cambia.
--
-- Varias unidades: sin tablas nuevas; servicio y unidad de la sesión en la primera línea y cada id se busca
-- dentro de ellos.

alter table public.solicitud_material_pedidos
  add column impreso_en timestamptz,
  add column impreso_por uuid,
  add constraint solicitud_material_pedidos_impreso check ((impreso_en is null) = (impreso_por is null)),
  add constraint solicitud_material_pedidos_impreso_por
    foreign key (impreso_por, servicio_id) references public.personal (id, servicio_id);
comment on column public.solicitud_material_pedidos.impreso_en is
  'Última vez que se imprimió el vale (1291, app.fn_marcar_vale_impreso). Nulo = no se ha impreso.';

create or replace function app.material_folio(p_folio integer) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select 'M-' || lpad(p_folio::text, greatest(6, length(p_folio::text)), '0')
$$;
revoke all on function app.material_folio(integer) from public, anon, authenticated, service_role;

create or replace function app.material_nota_de_vale(p_folio integer) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select 'Material solicitado · vale ' || app.material_folio(p_folio)
$$;
revoke all on function app.material_nota_de_vale(integer) from public, anon, authenticated, service_role;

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

  -- La respuesta de Piso queda en «Sí» y su pendiente se da por solicitado (0642), más abajo, ya con folio.
  if (d.e).id is not null and (d.e).egreso_en is null then
    if (d.e).requiere_material is distinct from true then
      update public.estancias
         set requiere_material = true, requiere_material_en = now(), requiere_material_por = v_quien
       where id = (d.e).id and servicio_id = v_servicio;
    end if;
    perform 1 from public.estancias x where x.id = (d.e).id and x.servicio_id = v_servicio for update;
    select * into v_pendiente from public.pendientes x
     where x.estancia_id = (d.e).id and x.servicio_id = v_servicio and x.tipo = 'material_osteosintesis' and x.estado = 'abierto'
     order by x.creado_en desc, x.id limit 1 for update;
    -- Se pidió sin que Piso tuviera el pendiente: nace aquí y abajo se cierra, para que quede en su
    -- historial y app.material_solicitado_de conteste que sí.
    if v_pendiente.id is null and not (app.material_solicitado_de(d.e) ->> 'solicitado')::boolean then
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, creado_por, del_jefe)
      values (v_unidad, v_servicio, (d.e).id, 'material_osteosintesis', v_opciones -> 0 ->> 'nombre', 'manual', v_quien,
              app.es_jefe())
      returning * into v_pendiente;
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
  -- Todos los abiertos de material de esta estancia. El que se reabrió con «Deshacer» o espera «Confirmar
  -- que llegó» ya trae su solicitud: esa se queda y aquí se cierra.
  if (d.e).id is not null and (d.e).egreso_en is null then
    for v_pendiente in
      select * from public.pendientes x
       where x.estancia_id = (d.e).id and x.servicio_id = v_servicio and x.tipo = 'material_osteosintesis' and x.estado = 'abierto'
       order by x.creado_en desc, x.id for update
    loop
      perform app.registrar_solicitud(v_pendiente, 'sin_imprimir', null, null, null);
      update public.pendientes
         set estado = 'resuelto', cerrado_en = coalesce(cerrado_en, now()), cerrado_por = coalesce(cerrado_por, v_quien),
             cierre_decision = 'hecho', cierre_nota = app.material_nota_de_vale(p.folio)
       where id = v_pendiente.id and servicio_id = v_servicio;
    end loop;
  end if;
  v_conservadas := app.material_poner_opciones(m, v_opciones, v_quien);
  m := app.material_resolver(m.id);
  return jsonb_build_object('solicitud_id', m.id, 'version', m.version, 'estado', m.estado, 'nombre', m.nombre,
                            'folio', p.folio, 'conservadas', v_conservadas, 'repetido', false);
end $$;
revoke all on function app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid) to authenticated;

create or replace function app.fn_marcar_vale_impreso(p_cirugia uuid, p_estancia uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  d record;
  p public.solicitud_material_pedidos;
begin
  d := app.material_destino(v_servicio, v_unidad, p_cirugia, p_estancia);
  -- No toca la solicitud: imprimir no le quita la versión a quien la está cambiando.
  update public.solicitud_material_pedidos
     set impreso_en = now(), impreso_por = app.personal_actual()
   where solicitud_id = (d.m).id and servicio_id = v_servicio and anulado_en is null
  returning * into p;
  if p.id is null then
    raise exception 'Falta pedir el material' using errcode = 'P0001', hint = 'material';
  end if;
  update public.pendientes
     set cierre_nota = cierre_nota || ', impreso'
   where estancia_id = (d.e).id and servicio_id = v_servicio and tipo = 'material_osteosintesis' and estado = 'resuelto'
     and cierre_nota = app.material_nota_de_vale(p.folio);
  return jsonb_build_object('folio', p.folio, 'impreso_en', p.impreso_en);
end $$;
revoke all on function app.fn_marcar_vale_impreso(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_marcar_vale_impreso(uuid, uuid) to authenticated;
comment on function app.fn_marcar_vale_impreso(uuid, uuid) is
  'El vale de material salió (1291): queda cuándo y quién en su pedido, y en la nota del pendiente de Piso. Se puede repetir.';

do $$
declare
  f constant regprocedure := 'app.pedido_material(uuid, uuid)'::regprocedure;
  viejo constant text := $v$'folio', p.folio, 'observaciones', p.observaciones,$v$;
  def text := pg_get_functiondef(f);
begin
  if position(viejo in def) = 0 then
    raise exception 'app.pedido_material cambió: revisa dónde va impreso_en';
  end if;
  execute replace(def, viejo, $v$'folio', p.folio, 'impreso_en', p.impreso_en, 'observaciones', p.observaciones,$v$);
end $$;
