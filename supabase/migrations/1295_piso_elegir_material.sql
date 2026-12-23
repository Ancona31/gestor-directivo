-- 1295 · Piso: el pendiente de material se cumple eligiéndolo; lo hecho dice si se imprimió el vale.
-- Origen: Ángel, 23-dic («dentro de ese pendiente, ahí se tiene que abrir directamente la petición de material
-- de osteosíntesis para elegirlo»; imprimir es opcional y no deja nada pendiente).
--
--  · app.resultado_de_pendiente(p) (0630, 0671, 0672, 0691; misma firma): un pendiente de material cumplido con
--    el panel trae «material»: {folio, impreso_en} de su pedido vivo (1283, 1291). Solo si el pendiente se cerró
--    con ese pedido o después: el que se cumplió con un vale de Piso anterior conserva su solicitud y su folio.
--    Sin impreso_en, no se ha impreso. El que era confirmar que llegó trae «llegada»: true, no el material.
--  · app.texto_breve_pendiente(p) (0593): «Elegir material de osteosíntesis», como la interfaz.
--
--  · «Algo lo detiene · Material no disponible» (0451; Ángel, 23-dic), con el material ya elegible:
--      – ya elegido: nace el pendiente en «Confirmar que llegó el material» (la fase de 0401), marcado
--        datos.confirma_llegada;
--      – con un pendiente de material abierto: se liga ese, también el escrito a mano; si no, nace «Elegir…»;
--      – al elegirlo (app.fn_pedir_material o la solicitud de 0642), ese pendiente se cierra como siempre y la
--        detención NO termina: pasa, con su fecha, a uno nuevo de confirmar que llegó, con la antigüedad del anterior;
--      – cambiar el material mientras se espera no cierra ni repite el de confirmar;
--      – solo «Ya llegó» (o «No aplica») termina la detención; no toca el pedido ni al proveedor;
--      – egresar cierra todo: antes, con una detención viva, «Programar» renacía y el egreso se detenía;
--      – si la detención termina por otra cosa (se programó), el de confirmar que ella creó se cierra con ella;
--      – «Deshacer» de «Ya llegó» regresa también la detención, con su fecha de antes.
--    Funciones de Piso que cambian: fn_detener_programar (0451, 0466, 0602), detencion_al_cerrar_pendiente,
--    detencion_solo_terminar (0451) y material_solicitado_cierra (0642). Suspender en Quirófano por falta de
--    material no crea detención (0941: solo las causas del paciente, y con motivo «otro»): ahí nada cambia.
--
-- No cambia app.material_solicitado_de (0642) ni nada de lo que lee Quirófano. Varias unidades: el pedido se busca
-- con el servicio del propio pendiente, y quien llama ya lo encontró en el de su sesión.

-- ── Qué es cada pendiente de material ───────────────────────────────────────────────────────────────────────────
-- ¿Era (o es) confirmar que llegó? Los de una detención, por su marca; los de antes, por cómo se cerraron.
create or replace function app.material_es_llegada(p public.pendientes) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p.tipo = 'material_osteosintesis'
     and (p.datos ? 'confirma_llegada' or coalesce(p.cierre_nota like 'Ya llegó el material%', false))
$$;
revoke all on function app.material_es_llegada(public.pendientes) from public, anon, authenticated, service_role;
grant execute on function app.material_es_llegada(public.pendientes) to authenticated;

-- ¿Se cerró porque se eligió el material? La nota de 0642 o la que pone app.fn_pedir_material con el folio de su
-- pedido (se compara con la función de Material, no con su texto).
create or replace function app.material_se_eligio(p public.pendientes) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.tipo = 'material_osteosintesis' and p.estado = 'resuelto' and p.cierre_decision = 'hecho'
     and (p.cierre_nota = 'Material solicitado'
          or exists (select from public.solicitud_material_pedidos x
                      where x.servicio_id = p.servicio_id and x.anulado_en is null
                        and p.cierre_nota = app.material_nota_de_vale(x.folio)))
$$;
revoke all on function app.material_se_eligio(public.pendientes) from public, anon, authenticated, service_role;

do $$
declare
  f constant regprocedure := 'app.resultado_de_pendiente(public.pendientes)'::regprocedure;
  viejo constant text := $v$    -- La nota con que se cerró (para las listas que no la traen, como «Lo último» del pase).$v$;
  def text := pg_get_functiondef(f);
begin
  if (length(def) - length(replace(def, viejo, ''))) <> length(viejo) then
    raise exception '1295: app.resultado_de_pendiente cambió; revisa el parche';
  end if;
  execute replace(def, viejo, $v$    -- El material que se eligió en su panel (1295): su folio y, si se imprimió, cuándo.
    'material', case when p.tipo = 'material_osteosintesis' and p.estado = 'resuelto' and p.cierre_decision = 'hecho'
                          and not app.material_es_llegada(p) then (
                  select jsonb_build_object('folio', x.folio, 'impreso_en', x.impreso_en)
                    from public.solicitudes_material m
                    join public.solicitud_material_pedidos x on x.solicitud_id = m.id and x.servicio_id = m.servicio_id
                   where m.servicio_id = p.servicio_id and m.anulada_en is null and x.anulado_en is null
                     and (m.estancia_id = p.estancia_id
                          or m.cirugia_id in (select c.id from public.cirugias c
                                               where c.estancia_id = p.estancia_id and c.servicio_id = p.servicio_id))
                     and p.cerrado_en >= x.creado_en
                   order by x.creado_en desc, x.id limit 1) end,
    'llegada', case when app.material_es_llegada(p) then true end,
$v$ || viejo);
end $$;

do $$
declare
  f constant regprocedure := 'app.texto_breve_pendiente(public.pendientes)'::regprocedure;
  viejo constant text := $v$then 'Pedir material de osteosíntesis'$v$;
  def text := pg_get_functiondef(f);
begin
  if position(viejo in def) = 0 then
    raise exception '1295: app.texto_breve_pendiente cambió; revisa la etiqueta del material';
  end if;
  execute replace(def, viejo, $v$then 'Elegir material de osteosíntesis'$v$);
end $$;

-- ── «Material no disponible»: elegir y luego confirmar que llegó ─────────────────────────────────────────────────
-- Lo escrito no se edita: solo se termina, una vez… y la de material pasa de «elegir» a «confirmar que llegó».
create or replace function app.detencion_solo_terminar() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  libres text[] := array['terminada_en', 'terminada_por', 'terminada_nota'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Las detenciones no se borran' using errcode = '42501';
  end if;
  if old.motivo = 'material' and new.terminada_en is null then
    libres := libres || array['pendiente_id', 'pendiente_creado'];
  end if;
  if old.terminada_en is not null or (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres) then
    raise exception 'Una detención solo se termina' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function app.detencion_solo_terminar() from public, anon, authenticated, service_role;

-- Nace un «Confirmar que llegó» con la solicitud ya cumplida `s` (0401): la misma, así quién y cuándo se pidió no
-- cambian para nadie que la lea. Nulo si ya hay otro pendiente de material abierto. No va encadenado al que se
-- cumplió: ese se queda en el historial como lo que fue, elegir.
create or replace function app.material_nace_llegada(s public.pendiente_solicitudes, p_detencion uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id uuid;
begin
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos, creado_por, del_jefe)
  select s.unidad_id, s.servicio_id, s.estancia_id, y.tipo, y.descripcion, 'manual',
         jsonb_build_object('detencion_id', p_detencion, 'confirma_llegada', true), app.personal_actual(), y.del_jefe
    from public.pendientes y where y.id = s.pendiente_id and y.servicio_id = s.servicio_id
  on conflict do nothing
  returning id into v_id;
  if v_id is not null then
    insert into public.pendiente_solicitudes (unidad_id, servicio_id, pendiente_id, estancia_id, modo, formato_emitido_id,
                                              folio, desde, heredada_de, registrada_por, creado_en)
    values (s.unidad_id, s.servicio_id, v_id, s.estancia_id, s.modo, s.formato_emitido_id, s.folio, s.desde, s.id,
            s.registrada_por, s.creado_en);
  end if;
  return v_id;
end $$;
revoke all on function app.material_nace_llegada(public.pendiente_solicitudes, uuid) from public, anon, authenticated, service_role;

create or replace function app.detencion_al_cerrar_pendiente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  d public.programar_detenciones;
  s public.pendiente_solicitudes;
  v_sigue uuid;
  v_creado boolean;
begin
  if new.estado <> 'abierto' then
    select * into d from public.programar_detenciones x
     where x.id = (new.datos ->> 'detencion_id')::uuid and x.servicio_id = new.servicio_id
       and x.pendiente_id = new.id and x.terminada_en is null
       for update;
    if d.motivo = 'material' and not new.datos ? 'confirma_llegada' and app.material_se_eligio(new) then
      -- Ya se eligió, pero no ha llegado: la misma detención espera ahora a que se confirme.
      select * into s from public.pendiente_solicitudes x
       where x.pendiente_id = new.id and x.servicio_id = new.servicio_id and x.deshecha_en is null
       order by x.creado_en desc, x.id limit 1;
      v_sigue := app.material_nace_llegada(s, d.id);
      v_creado := v_sigue is not null;
      if not v_creado then
        -- Hay otro «Elegir» abierto, que se cierra en la misma vuelta: la detención lo sigue.
        update public.pendientes set datos = datos || jsonb_build_object('detencion_id', d.id)
         where estancia_id = new.estancia_id and servicio_id = new.servicio_id and tipo = new.tipo
           and estado = 'abierto' and not (datos ? 'escrito')
        returning id into v_sigue;
      end if;
      update public.programar_detenciones set pendiente_id = v_sigue, pendiente_creado = v_creado where id = d.id;
    elsif d.id is not null then
      update public.programar_detenciones
         set terminada_en = now(), terminada_por = app.personal_actual(),
             terminada_nota = case new.estado when 'resuelto' then 'Se resolvió su pendiente'
                                              else 'Se cerró su pendiente' end
       where id = d.id;
    end if;
  end if;
  -- Al egreso se cierran todos juntos (0670): «Programar» no debe renacer mientras el paciente sale.
  if current_setting('argus.cierre_al_egreso', true) is distinct from new.estancia_id::text || '@' || statement_timestamp()::text then
    perform app.sincronizar_programar(new.estancia_id);
  end if;
  return null;
end $$;
revoke all on function app.detencion_al_cerrar_pendiente() from public, anon, authenticated, service_role;

-- app.fn_pedir_material cierra todos los pendientes de material abiertos (1291). El de confirmar que llegó, no:
-- cambiar el material no es que haya llegado.
create or replace function app.material_sigue_esperando() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app.material_se_eligio(new)
     and exists (select from public.programar_detenciones d
                  where d.servicio_id = new.servicio_id and d.pendiente_id = new.id and d.terminada_en is null) then
    return null;
  end if;
  return new;
end $$;
revoke all on function app.material_sigue_esperando() from public, anon, authenticated, service_role;
create trigger material_sigue_esperando before update of estado on public.pendientes
  for each row when (old.estado = 'abierto' and new.estado = 'resuelto' and old.datos ? 'confirma_llegada')
  execute function app.material_sigue_esperando();

-- 0642, para el que nace ya en «confirmar»: su solicitud no lo cierra.
do $$
declare
  f constant regprocedure := 'app.material_solicitado_cierra()'::regprocedure;
  viejo constant text := $v$and p.tipo = 'material_osteosintesis' and p.estado = 'abierto';$v$;
  def text := pg_get_functiondef(f);
begin
  if (length(def) - length(replace(def, viejo, ''))) <> length(viejo) then
    raise exception '1295: app.material_solicitado_cierra cambió; revisa el parche';
  end if;
  execute replace(def, viejo, $v$and p.tipo = 'material_osteosintesis' and p.estado = 'abierto'
     and not p.datos ? 'confirma_llegada';$v$);
end $$;

-- La detención terminó sin que nadie confirmara (se programó la cirugía): su «confirmar que llegó» se va con ella.
-- «Se deshizo» no entra: fn_quitar_detencion cierra el suyo.
create or replace function app.detencion_material_terminada() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = new.terminada_por, cierre_decision = 'no_aplica',
         cierre_nota = new.terminada_nota
   where id = new.pendiente_id and servicio_id = new.servicio_id and estado = 'abierto' and datos ? 'confirma_llegada';
  return null;
end $$;
revoke all on function app.detencion_material_terminada() from public, anon, authenticated, service_role;
create trigger material_terminada after update of terminada_en on public.programar_detenciones
  for each row when (old.terminada_en is null and new.terminada_en is not null and new.motivo = 'material'
                     and new.pendiente_creado and new.terminada_nota <> 'Se deshizo')
  execute function app.detencion_material_terminada();

-- «Deshacer» de «Ya llegó» (o de un «No aplica»): vuelve el pendiente y, si sigue por programar, lo que detenía,
-- con su fecha de antes («Espera material · N d» no se reinicia).
create or replace function app.detencion_material_reabierta() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  d public.programar_detenciones;
  v_id uuid := gen_random_uuid();
begin
  select * into d from public.programar_detenciones x
   where x.id = (new.datos ->> 'detencion_id')::uuid and x.servicio_id = new.servicio_id
     and x.pendiente_id = new.anterior_id and x.motivo = 'material' and x.terminada_en is not null;
  if d.id is null
     or not exists (select from public.pendientes p
                     where p.estancia_id = new.estancia_id and p.servicio_id = new.servicio_id
                       and p.tipo = 'programar_cirugia' and p.estado = 'abierto' and coalesce(p.nacio_de, p.id) = d.programar_id)
     or exists (select from public.programar_detenciones x
                 where x.programar_id = d.programar_id and x.motivo = 'material' and x.terminada_en is null) then
    return null;
  end if;
  insert into public.programar_detenciones (id, unidad_id, servicio_id, estancia_id, programar_id, motivo, texto,
                                            pendiente_id, pendiente_creado, creado_en, creado_por)
  values (v_id, d.unidad_id, d.servicio_id, d.estancia_id, d.programar_id, d.motivo, d.texto, new.id, d.pendiente_creado,
          d.creado_en, d.creado_por);
  update public.pendientes set datos = datos || jsonb_build_object('detencion_id', v_id) where id = new.id;
  return null;
end $$;
revoke all on function app.detencion_material_reabierta() from public, anon, authenticated, service_role;
create trigger detencion_material_reabierta after insert on public.pendientes
  for each row when (new.tipo = 'material_osteosintesis' and new.estado = 'abierto' and new.anterior_id is not null
                     and new.datos ? 'detencion_id' and new.datos ? 'deshace')
  execute function app.detencion_material_reabierta();

-- El pendiente de una detención por material: el abierto que haya (también el escrito a mano) o uno nuevo, de
-- elegir o, si ya se eligió, de confirmar que llegó. Devuelve {pendiente_id, creado}.
create or replace function app.material_pendiente_de_detencion(p_estancia uuid, p_servicio uuid, p_unidad uuid,
                                                               p_detencion uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  t record;
  s public.pendiente_solicitudes;
  v public.pendientes;
  v_elegido boolean;
begin
  update public.pendientes set datos = datos || jsonb_build_object('detencion_id', p_detencion)
   where id = (select x.id from public.pendientes x
                where x.estancia_id = p_estancia and x.servicio_id = p_servicio and x.tipo = 'material_osteosintesis'
                  and x.estado = 'abierto'
                order by (x.datos ? 'escrito'), x.creado_en desc, x.id limit 1 for update)
  returning * into v;
  if v.id is not null then
    return jsonb_build_object('pendiente_id', v.id, 'creado', false);
  end if;
  -- Lo mismo que dice su tarjeta: el pedido vivo o, si no, el vale de Piso de antes.
  t := app.material_destino(p_servicio, p_unidad, null, p_estancia);
  v_elegido := app.material_estado_de(t.c, t.e, t.m) in ('solicitado', 'confirmado', 'sin_existencia');
  if v_elegido then
    select x.* into s from public.pendiente_solicitudes x
      join public.pendientes y on y.id = x.pendiente_id and y.servicio_id = x.servicio_id
     where x.servicio_id = p_servicio and x.estancia_id = p_estancia and x.deshecha_en is null
       and y.tipo = 'material_osteosintesis' and y.estado <> 'cancelado'
     order by x.creado_en desc, x.id limit 1;
  end if;
  if s.id is not null then
    return jsonb_build_object('pendiente_id', app.material_nace_llegada(s, p_detencion), 'creado', true);
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, datos, creado_por, del_jefe)
  values (p_unidad, p_servicio, p_estancia, 'material_osteosintesis', 'manual',
          jsonb_build_object('detencion_id', p_detencion)
            || case when v_elegido then '{"confirma_llegada": true}'::jsonb else '{}'::jsonb end,
          app.personal_actual(), app.es_jefe())
  returning * into v;
  if v_elegido then
    -- Se eligió sin que Piso tuviera nunca su pendiente: su solicitud es esta.
    perform app.registrar_solicitud(v, 'sin_imprimir', null, null, null);
  end if;
  return jsonb_build_object('pendiente_id', v.id, 'creado', true);
end $$;
revoke all on function app.material_pendiente_de_detencion(uuid, uuid, uuid, uuid) from public, anon, authenticated, service_role;

do $$
declare
  f constant regprocedure := 'app.fn_detener_programar(uuid, text, text, uuid)'::regprocedure;
  def text := pg_get_functiondef(f);
  a integer := position($v$  if p_motivo = 'material' then$v$ in def);
  b integer := position($v$  elsif p_motivo in ('piel_infeccion', 'otro') then$v$ in def);
begin
  if a = 0 or b <= a or position($v$'material_osteosintesis', 'manual'$v$ in substr(def, a, b - a)) = 0 then
    raise exception '1295: app.fn_detener_programar cambió; revisa el parche';
  end if;
  execute substr(def, 1, a - 1) || $v$  if p_motivo = 'material' then
    select (x ->> 'pendiente_id')::uuid, (x ->> 'creado')::boolean into v_pendiente, v_creado
      from app.material_pendiente_de_detencion(p.estancia_id, p.servicio_id, p.unidad_id, v_id) x;
$v$ || substr(def, b);
end $$;
