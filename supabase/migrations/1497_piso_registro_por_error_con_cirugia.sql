-- 1497 · Piso: «Retirar por error» y «Anular ingreso» también quitan la cirugía programada (pedido 2026-12-27-124; docs/especificacion/censo.md §10).
-- Va después de la 1475 y de la 1476 de Quirófano, que hace que app.egreso_quitar_cirugias acepte un registro
-- retirado o anulado con el motivo «registro_error». Sin ella, esta se detiene.
--
--  · fn_retirar_del_censo hace lo que hacía fn_retirar_por_error y quita la cirugía en el mismo guardado, todo o nada; contesta qué
--    se quitó. fn_retirar_por_error la llama y contesta lo de siempre. fn_anular_ingreso recibe p_cirugia y hace lo mismo.
--  · Ángel, 27-dic: la que se pidió dentro del ingreso (piso o urgencia) se cancela como «Registro por error»; la que ya venía de
--    consulta externa conserva fecha, sala y material y solo se separa. Solo aquí: todo egreso de verdad cancela las dos. Quitar,
--    separar y regresar lo hace Quirófano (1476), también con la urgencia que antes quitaba 0977: por eso ya se puede deshacer.
--  · Aunque ya haya pasado su hora y nadie la cerrara: si el registro fue un error, no se pide cerrarla. La tarjeta lo advierte.
--  · p_cirugia {vistas: [{cirugia_id, sala, fecha, hora, material}]}: lo que se veía. Si se cancelaría una que no se veía o que cambió, no se
--    guarda y se dice (hint cirugia_cambio). Así el que no tiene cirugía no lleva ni un toque más. Sin p_cirugia no compara.
--  · fn_deshacer_registro_error: el jefe, los dos casos; quien anuló, solo lo suyo y en el plazo de anular, contado desde que lo
--    anuló. La cirugía vuelve a su lugar si sigue libre; si no, queda por programar (app.egreso_regresar_cirugias). fn_restituir_estancia
--    (Jefatura) la llama.
--
-- Varias unidades: el servicio sale de la sesión en la primera línea y todo se busca dentro de él.

-- Sin la pieza de Quirófano, retirar y anular se rechazarían siempre: también la semilla y la demo. Mejor no entrar.
do $$
begin
  if position('registro_error' in pg_get_functiondef('app.egreso_quitar_cirugias(uuid, text, text)'::regprocedure)) = 0 then
    raise exception '1497: falta la migración 1476 de Quirófano, con la que app.egreso_quitar_cirugias acepta «registro_error» (retirar por error y anular el ingreso). Aplícala antes que esta';
  end if;
end $$;

-- Lo que pasaría con cada una: «cirugias», las que se cancelan (por ellas se pregunta); «separadas», las que conservan todo.
create function app.registro_error_cirugias(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  return (select jsonb_build_object('cirugias', coalesce(jsonb_agg(x order by n) filter (where c.origen <> 'externa'), '[]'),
                                    'separadas', coalesce(jsonb_agg(x order by n) filter (where c.origen = 'externa'), '[]'))
            from jsonb_array_elements(app.egreso_cirugias(p_estancia) -> 'cirugias') with ordinality z (x, n)
            join public.cirugias c on c.id = (x ->> 'cirugia_id')::uuid and c.servicio_id = v_servicio);
end $$;

create function app.cirugias_para_retirar(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  if not exists (select from public.estancias e where e.id = p_estancia and e.servicio_id = v_servicio) then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  return app.registro_error_cirugias(p_estancia);
end $$;
comment on function app.cirugias_para_retirar(uuid) is
  'Las cirugías que se cancelan al retirar por error o anular el ingreso, y las de consulta externa, que solo se separan (1497)';

create function app.registro_error_revisar(p_cirugias jsonb, p_cirugia jsonb) returns void
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if p_cirugia ? 'vistas' and (
       exists (select from jsonb_array_elements(p_cirugias) c
                where not (p_cirugia -> 'vistas') @> jsonb_build_array(jsonb_build_object(
                  'cirugia_id', c -> 'cirugia_id', 'sala', c -> 'sala', 'fecha', c -> 'fecha', 'hora', c -> 'hora')))
       or exists (select from jsonb_array_elements(p_cirugia -> 'vistas') v
                   where not p_cirugias @> jsonb_build_array(jsonb_build_object('cirugia_id', v -> 'cirugia_id')))
       -- Su material, si la pantalla dice cuál enseñaba: también se cancela. Solo antes de quitarla; después ya viene cancelado.
       or exists (select from jsonb_array_elements(p_cirugia -> 'vistas') v
                    join jsonb_array_elements(p_cirugias) c on c -> 'cirugia_id' = v -> 'cirugia_id'
                   where c ? 'por_cerrar' and v ? 'material' and v -> 'material' is distinct from c -> 'material')) then
    raise exception 'Su cirugía programada cambió. No se guardó nada: revísala y vuelve a confirmar'
      using errcode = 'P0001', hint = 'cirugia_cambio';
  end if;
end $$;

-- ── Retirar por error ────────────────────────────────────────────────────────────────────────────
create function app.fn_retirar_del_censo(p_estancia uuid, p_motivo text, p_cirugia jsonb default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  v_quirofano jsonb;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe retira a un paciente por error' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Escribe por qué se registró por error' using errcode = '22023';
  end if;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.invalidada_tipo = 'error' then
    return jsonb_build_object('estancia_id', e.id, 'repetida', true, 'registro', e.invalidada_en, 'quirofano', null);
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  perform app.registro_error_revisar(app.registro_error_cirugias(e.id) -> 'cirugias', p_cirugia);
  perform app.cerrar_prioritarios_al_salir(e, 'Registro retirado por error');
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'no_aplica', cierre_nota = 'Registro retirado por error',
         cerrado_al_egreso = coalesce(regla_clave like 'cierre\_%', false)
   where estancia_id = e.id and servicio_id = v_servicio and estado = 'abierto';
  update public.estancias
     set egreso_en = greatest(now(), ingreso_en), egreso_tipo = 'registro_invalido',
         invalidada_en = now(), invalidada_tipo = 'error',
         invalidada_motivo = left(trim(p_motivo), 300), invalidada_por = app.personal_actual()
   where id = e.id and servicio_id = v_servicio returning * into e;
  v_quirofano := app.egreso_quitar_cirugias(e.id, 'registro_error');
  perform app.registro_error_revisar(v_quirofano -> 'quitadas', p_cirugia);
  return jsonb_build_object('estancia_id', e.id, 'repetida', false, 'registro', e.invalidada_en, 'quirofano', v_quirofano);
end $$;
comment on function app.fn_retirar_del_censo(uuid, text, jsonb) is
  'guardado: compara la cirugía que se veía (p_cirugia) y, repetido, no cambia nada. Solo el jefe: retira del censo un registro hecho por error y quita su cirugía programada (1497)';

create or replace function app.fn_retirar_por_error(p_estancia uuid, p_motivo text) returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
begin
  perform app.fn_retirar_del_censo(p_estancia, p_motivo);
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  return e;
end $$;

-- ── Anular el ingreso (0094 y 0593, más la cirugía) ────────────────────────────────────────
drop function app.fn_anular_ingreso(uuid, text);
create function app.fn_anular_ingreso(p_estancia uuid, p_motivo text default null, p_cirugia jsonb default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  r public.rol_tratante;
  v_min integer;
  v_devuelto boolean := false;
  n integer;
  v_quirofano jsonb;
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.invalidada_tipo = 'anulado' then
    return jsonb_build_object('estancia_id', e.id, 'anulada', true, 'repetida', true, 'rol_devuelto', false,
                              'registro', e.invalidada_en, 'quirofano', null,
                              'se_deshace', coalesce(app.puede_deshacer_anulado(e), false));
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  if not coalesce(app.puede_anular_ingreso(e), false) then
    raise exception 'Solo quien hizo el ingreso (o el jefe) puede anularlo' using errcode = '42501';
  end if;
  v_min := coalesce((app.config_censo(v_servicio) ->> 'anular_ingreso_min')::integer, 15);
  if now() > e.creado_en + make_interval(mins => v_min) then
    raise exception 'Ya pasaron % minutos del ingreso; el jefe puede retirarlo por error', v_min
      using errcode = 'P0001';
  end if;
  perform app.registro_error_revisar(app.registro_error_cirugias(e.id) -> 'cirugias', p_cirugia);

  perform app.cerrar_prioritarios_al_salir(e, 'Ingreso anulado');
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'no_aplica', cierre_nota = 'Ingreso anulado',
         cerrado_al_egreso = coalesce(regla_clave like 'cierre\_%', false)
   where estancia_id = e.id and servicio_id = v_servicio and estado = 'abierto';
  get diagnostics n = row_count;

  if e.rol_consumido_orden is not null then
    select * into r from public.rol_tratante where servicio_id = v_servicio for update;
    if r.ultimo_personal_id = e.medico_tratante_id and r.ultimo_orden = e.rol_consumido_orden then
      update public.rol_tratante
         set ultimo_orden = e.rol_previo_orden, ultimo_personal_id = e.rol_previo_personal_id, actualizado_en = now()
       where servicio_id = v_servicio;
      v_devuelto := true;
    end if;
  end if;

  update public.estancias
     set egreso_en = greatest(now(), ingreso_en), egreso_tipo = 'registro_invalido',
         invalidada_en = now(), invalidada_tipo = 'anulado',
         invalidada_motivo = left(nullif(trim(p_motivo), ''), 300), invalidada_por = app.personal_actual()
   where id = e.id and servicio_id = v_servicio returning * into e;
  v_quirofano := app.egreso_quitar_cirugias(e.id, 'registro_error');
  perform app.registro_error_revisar(v_quirofano -> 'quitadas', p_cirugia);
  -- La ya operada también se suelta (0593), pero no hay lugar que conserve: no se dice.
  v_quirofano := v_quirofano || jsonb_build_object('separadas', (
    select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(v_quirofano -> 'separadas') x
      join public.cirugias c on c.id = (x ->> 'cirugia_id')::uuid and c.servicio_id = v_servicio where c.estado <> 'realizada'));
  return jsonb_build_object('estancia_id', e.id, 'anulada', true, 'repetida', false, 'rol_devuelto', v_devuelto,
                            'pendientes_cancelados', n, 'registro', e.invalidada_en, 'quirofano', v_quirofano,
                            'se_deshace', coalesce(app.puede_deshacer_anulado(e), false), 'deshacer_min', v_min);
end $$;
comment on function app.fn_anular_ingreso(uuid, text, jsonb) is
  'Anula el ingreso en sus primeros minutos (quien lo hizo o el jefe) y quita su cirugía programada (1497)';

-- ── Deshacer ─────────────────────────────────────────────────────────────────────────────────────
-- El jefe; o quien lo anuló, en el plazo de anular contado desde entonces.
create function app.puede_deshacer_anulado(e public.estancias) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  return e.servicio_id = v_servicio and (app.es_jefe() or (
    e.invalidada_tipo = 'anulado' and e.invalidada_por = app.personal_actual()
    and now() <= e.invalidada_en
        + make_interval(mins => coalesce((app.config_censo(v_servicio) ->> 'anular_ingreso_min')::integer, 15))));
end $$;

create function app.fn_deshacer_registro_error(p_estancia uuid, p_registro timestamptz default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  v_era public.estancias;
  v_quirofano jsonb;
  n integer;
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio for no key update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  perform from public.pacientes p where p.id = e.paciente_id and p.unidad_id = e.unidad_id for no key update;
  if e.invalidada_en is null then
    if e.egreso_en is null then
      return jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetido', true, 'quirofano', null);
    end if;
    raise exception 'Ese internamiento no fue retirado por error (para un egreso, deshacer egreso)' using errcode = 'P0001';
  end if;
  if not app.puede_deshacer_anulado(e) then
    raise exception 'Solo el jefe lo devuelve al censo, en Jefatura › Servicio' using errcode = '42501';
  end if;
  if p_registro <> e.invalidada_en then
    raise exception 'Después se volvió a retirar del censo: eso no se tocó' using errcode = 'P0001', hint = 'otro_registro';
  end if;
  if exists (select from public.estancias x where x.paciente_id = e.paciente_id and x.unidad_id = e.unidad_id and x.egreso_en is null) then
    raise exception 'El paciente ya tiene otra estancia activa' using errcode = 'P0001';
  end if;
  v_era := e;
  update public.estancias
     set egreso_en = null, egreso_tipo = null, invalidada_en = null, invalidada_tipo = null,
         invalidada_motivo = null, invalidada_por = null
   where id = e.id and servicio_id = v_servicio returning * into e;
  -- El turno del rol que se devolvió al anular, si nadie lo ha movido desde entonces.
  if v_era.invalidada_tipo = 'anulado' and v_era.rol_consumido_orden is not null then
    update public.rol_tratante r
       set ultimo_orden = v_era.rol_consumido_orden, ultimo_personal_id = v_era.medico_tratante_id, actualizado_en = now()
     where r.servicio_id = v_servicio and r.actualizado_en = v_era.invalidada_en
       and r.ultimo_orden is not distinct from v_era.rol_previo_orden
       and r.ultimo_personal_id is not distinct from v_era.rol_previo_personal_id;
  end if;
  -- «Cerrar la cirugía» no se copia: Quirófano lo pone otra vez, abajo, si sigue sin cerrarse (la marca del egreso dejó libre su clave).
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos,
                                 creado_por, del_jefe)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
         x.datos || jsonb_build_object('reabre', 'ingreso_restituido'), app.personal_actual(), x.del_jefe
    from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'cancelado' and x.cierre_nota in ('Ingreso anulado', 'Registro retirado por error')
     and (x.regla_clave is null or x.regla_clave not like 'cierre\_%')
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.servicio_id = v_servicio and s.tipo = x.tipo)
  on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    perform app.recalcular_estado(e.id);
    select * into e from public.estancias where id = e.id and servicio_id = v_servicio;
  end if;
  -- Al final, con el paciente ya en el censo: su cirugía, si su lugar sigue libre, y la externa, si nadie la cambió.
  v_quirofano := app.egreso_regresar_cirugias(e.id);
  perform app.quirofano_pendiente_sin_cierre(c.id) from public.cirugias c where c.estancia_id = e.id and c.servicio_id = v_servicio;
  return jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetido', false, 'quirofano', v_quirofano);
end $$;
comment on function app.fn_deshacer_registro_error(uuid, timestamptz) is
  'guardado: solo deshace el registro que se veía (p_registro) y no toca lo que otra persona cambió después. Devuelve al censo un registro retirado por error (jefe) o anulado (jefe, o quien lo anuló en el plazo), con su cirugía (1497)';

create or replace function app.fn_restituir_estancia(p_estancia uuid, p_motivo text default null) returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe devuelve al censo un registro retirado' using errcode = '42501';
  end if;
  perform app.fn_deshacer_registro_error(p_estancia);
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  return e;
end $$;

revoke all on function app.registro_error_cirugias(uuid), app.registro_error_revisar(jsonb, jsonb), app.puede_deshacer_anulado(public.estancias),
  app.cirugias_para_retirar(uuid), app.fn_retirar_del_censo(uuid, text, jsonb), app.fn_anular_ingreso(uuid, text, jsonb),
  app.fn_deshacer_registro_error(uuid, timestamptz) from public, anon, authenticated, service_role;
grant execute on function app.cirugias_para_retirar(uuid), app.fn_retirar_del_censo(uuid, text, jsonb),
  app.fn_anular_ingreso(uuid, text, jsonb), app.fn_deshacer_registro_error(uuid, timestamptz) to authenticated;
