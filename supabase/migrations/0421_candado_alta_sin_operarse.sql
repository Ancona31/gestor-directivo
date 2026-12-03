-- 0421 · Candado de alta con el protocolo abierto (Ángel, 3 dic: «es un defecto grave, no puede
-- quedar así»). Antes, «Cambiar estado a mano» (y «Ya puede irse», «Alta demorada», egresar de
-- alta) dejaban «listo para alta» a un recién ingresado que debía todo su protocolo.
--
--  · app.protocolo_pendiente(e): sin cirugía realizada y con algún pendiente del protocolo
--    prequirúrgico abierto (los mismos tipos que cierra «Sin protocolo», 0144; en cualquier fase
--    en que esté el pendiente).
--  · Disparador app.candado_alta_sin_operarse en public.estancias: entrar a «listo para alta»,
--    «prealta» o «alta demorada» (desde un estado que no sea de esos tres) con el protocolo
--    pendiente se rechaza (P0001, hint protocolo_abierto). Está en la base: vale por cualquier
--    camino (cambio de estado, actualización «ya puede irse», alta demorada, egreso sin
--    ambulancia). Moverse DENTRO de esos tres (prealta → listo para alta de la tarea programada)
--    no se revisa. El egreso mismo no lo revisa la base: ya exige decidir cada pendiente abierto
--    («Al egreso: …», con quién y cuándo), y egresos pasados se cargan directo; la pantalla de
--    egreso pide el motivo antes (src/componentes/censo/salidas).
--  · app.fn_se_va_sin_operarse(estancia, motivo): «¿Por qué se va sin operarse?» —
--    manejo_conservador · alta_voluntaria · traslado—. Cierra los pendientes del protocolo como
--    «ya no aplica» (cancelado, cierre_decision no_aplica, nota «Se va sin operarse: <motivo>»,
--    datos.sin_cirugia = motivo; quién y cuándo en cerrado_por/cerrado_en; sin delete), deja
--    requiere_protocolo en falso (nada lo vuelve a pedir) y, si estaba en el tramo prequirúrgico,
--    lo pasa a «en evolución» con ese motivo (estado coherente aunque no siga ningún otro paso).
--    Después, quien llama hace lo que pidió (cambiar a listo para alta, egresar…).
--  · app.fn_deshacer_sin_operarse(estancia): «Deshacer» — reabre (reapertura encadenada, 0141)
--    los pendientes de ese último cierre y vuelve a pedir protocolo; si el paciente sigue en el
--    «en evolución» que puso el cierre, regresa a «recién ingresado» (el semáforo lo recalcula).
-- El servicio sale de la sesión (app.exigir_captura) y la estancia se busca solo dentro de él.

-- ── ¿Tiene el protocolo pendiente? ───────────────────────────────────────────────
create or replace function app.tipos_protocolo() returns public.tipo_pendiente[]
language sql immutable parallel safe set search_path = pg_catalog, public, pg_temp as $$
  select array['labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa',
               'tomar_tsh']::public.tipo_pendiente[]
$$;

create or replace function app.protocolo_pendiente(e public.estancias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select not exists (select from public.cirugias c
                      where c.estancia_id = e.id and c.servicio_id = e.servicio_id
                        and c.estado = 'realizada')
     and exists (select from public.pendientes p
                  where p.estancia_id = e.id and p.servicio_id = e.servicio_id
                    and p.estado = 'abierto' and p.tipo = any (app.tipos_protocolo()))
$$;

-- ── Candado ───────────────────────────────────────────────────────────────────
create or replace function app.candado_alta_sin_operarse() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.estado in ('listo_para_alta', 'prealta', 'alta_demorada')
     and old.estado not in ('listo_para_alta', 'prealta', 'alta_demorada')
     and new.egreso_en is null
     -- Igual que app.protocolo_pendiente, en línea: el disparador corre con el rol de quien
     -- actualiza (las funciones de la app o service_role), sin depender de EXECUTE ajenos.
     and not exists (select from public.cirugias c
                      where c.estancia_id = new.id and c.servicio_id = new.servicio_id
                        and c.estado = 'realizada')
     and exists (select from public.pendientes p
                  where p.estancia_id = new.id and p.servicio_id = new.servicio_id
                    and p.estado = 'abierto'
                    and p.tipo in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax',
                                   'vpo', 'vpa', 'tomar_tsh')) then
    raise exception 'Tiene el protocolo prequirúrgico abierto y no se ha operado: primero elige por qué se va sin operarse (manejo conservador, alta voluntaria o traslado)'
      using errcode = 'P0001', hint = 'protocolo_abierto';
  end if;
  return new;
end $$;
create trigger candado_alta_sin_operarse before update of estado on public.estancias
  for each row execute function app.candado_alta_sin_operarse();

-- ── Se va sin operarse ────────────────────────────────────────────────────────
create or replace function app.texto_sin_cirugia(motivo text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case motivo
           when 'manejo_conservador' then 'Manejo conservador (no se opera)'
           when 'alta_voluntaria' then 'Alta voluntaria'
           when 'traslado' then 'Traslado a otra unidad'
         end
$$;

create or replace function app.fn_se_va_sin_operarse(p_estancia uuid, p_motivo text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_texto text := app.texto_sin_cirugia(p_motivo);
  e public.estancias;
  n integer := 0;
  v_prequirurgico boolean;
begin
  if v_texto is null then
    raise exception 'Elige por qué se va sin operarse: manejo conservador, alta voluntaria o traslado'
      using errcode = '22023';
  end if;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(e.id);
  -- Nada que cerrar (ya se operó, o el protocolo ya está completo o cerrado): no cambia nada.
  if not app.protocolo_pendiente(e) then
    return jsonb_build_object('estancia_id', e.id, 'cerrados', 0, 'estado', e.estado, 'motivo', p_motivo);
  end if;
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'no_aplica', cierre_nota = 'Se va sin operarse: ' || v_texto,
         datos = coalesce(datos, '{}'::jsonb) || jsonb_build_object('sin_cirugia', p_motivo)
   where estancia_id = e.id and servicio_id = v_servicio and estado = 'abierto'
     and tipo = any (app.tipos_protocolo());
  get diagnostics n = row_count;
  v_prequirurgico := e.estado in ('recien_ingresado', 'listo_para_programar');
  update public.estancias
     set requiere_protocolo = false,
         estado = case when v_prequirurgico then 'en_evolucion' else estado end,
         estado_manual = case when v_prequirurgico then true else estado_manual end,
         estado_motivo = case when v_prequirurgico then v_texto else estado_motivo end
   where id = e.id and servicio_id = v_servicio;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'cerrados', n, 'estado', e.estado, 'motivo', p_motivo);
end $$;

create or replace function app.fn_deshacer_sin_operarse(p_estancia uuid)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  v_en timestamptz;
  v_puso boolean;
  n integer := 0;
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(e.id);
  -- El último cierre «se va sin operarse» que no se ha reabierto.
  select max(x.cerrado_en) into v_en
    from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'cancelado'
     and x.datos ? 'sin_cirugia'
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo);
  if v_en is null then
    return jsonb_build_object('estancia_id', e.id, 'reabiertos', 0, 'estado', e.estado);
  end if;
  v_puso := e.estado = 'en_evolucion' and e.estado_motivo in (
    select app.texto_sin_cirugia(x.datos ->> 'sin_cirugia') from public.pendientes x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cerrado_en = v_en
       and x.datos ? 'sin_cirugia');
  -- Vuelve a pedir protocolo; el estado regresa a «recién ingresado» solo si sigue en el que puso
  -- el cierre (en evolución con ese motivo); si no, quien deshace ya regresó el suyo.
  update public.estancias
     set requiere_protocolo = true,
         estado = case when v_puso then 'recien_ingresado' else estado end,
         estado_manual = case when v_puso then false else estado_manual end,
         estado_motivo = case when v_puso then null else estado_motivo end
   where id = e.id and servicio_id = v_servicio;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                 datos, creado_por, del_jefe)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
         (x.datos - 'sin_cirugia') || jsonb_build_object('reabre', 'sin_cirugia_deshecho'),
         app.personal_actual(), x.del_jefe
    from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'cancelado'
     and x.datos ? 'sin_cirugia' and x.cerrado_en = v_en
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
  on conflict do nothing;
  get diagnostics n = row_count;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'reabiertos', n, 'estado', e.estado);
end $$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
revoke all on function app.tipos_protocolo() from public, anon, authenticated, service_role;
revoke all on function app.protocolo_pendiente(public.estancias) from public, anon, authenticated, service_role;
revoke all on function app.candado_alta_sin_operarse() from public, anon, authenticated, service_role;
revoke all on function app.texto_sin_cirugia(text) from public, anon, authenticated, service_role;
revoke all on function app.fn_se_va_sin_operarse(uuid, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_se_va_sin_operarse(uuid, text) to authenticated;
revoke all on function app.fn_deshacer_sin_operarse(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_deshacer_sin_operarse(uuid) to authenticated;
