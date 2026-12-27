-- 1431 · Piso: «Actualizar hoy» deja corregir el motivo escrito.
-- Origen: Ángel, 27-dic («Sí, poder corregirlo»); docs/especificacion/origen/estado-en-la-tarjeta.md.
--
--  · app.fn_actualizacion_diaria y app.fn_ya_en_condiciones reciben el motivo corregido y el que la persona vio. Sin
--    ellos hacen lo mismo que antes. El motivo se guarda con la opción, en la misma operación.
--  · Se corrige el porqué: «Por petición del médico de base» y los demás inicios se conservan. En manejo conjunto se
--    corrige el motivo de la marca, no el servicio.
--  · «Ya puede irse» y «Empeoró» escriben su motivo automático solo si la persona no lo corrigió.
--  · Si otra persona ya lo cambió: PT409, pista dato_cambio, con lo que dice ahora (1307, 1367).
--  · La clave repetida contesta «ya estaba» solo si se manda lo mismo y sigue como quedó (1367). Si no, se avisa.
--  · app.texto_manejo_conjunto ya no pasa a minúscula la inicial de lo escrito («TEP» quedaba «tEP»).
--  · La actualización anota el motivo de antes y el nuevo; «Deshacer» regresa el de antes.
--    Si después alguien corrigió el motivo, no deshace nada y dice cómo está ahora.
--
-- Varias unidades: cada función toma el servicio de la sesión y busca en él.

alter table public.pendiente_actualizaciones
  add column motivo_de text,
  add column motivo_antes text,
  add column motivo_despues text,
  add column motivo_enviado text,
  add constraint pendiente_actualizaciones_motivo check (
    motivo_de is null and motivo_antes is null and motivo_despues is null
    or motivo_de in ('estado', 'conjunto') and motivo_antes is distinct from motivo_despues);
comment on column public.pendiente_actualizaciones.motivo_de is
  'Qué motivo corrigió esta actualización (1431): el del estado o el del manejo conjunto. Vacío: ninguno.';

comment on column public.pendiente_actualizaciones.motivo_enviado is
  'El motivo como lo mandó la persona (1431), para reconocer la misma petición repetida. Vacío: no tocó el renglón.';

-- El motivo que ve la persona: en manejo conjunto, con quién y por qué; si no, el del estado.
create function app.motivo_a_la_vista(p_estancia uuid) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v text;
begin
  select case when mc.id is null then e.estado_motivo else mc.servicio_conjunto || ': ' || mc.motivo end into v
    from public.estancias e
    left join public.manejos_conjuntos mc
      on mc.estancia_id = e.id and mc.servicio_id = v_servicio and mc.concluido_en is null
   where e.id = p_estancia and e.servicio_id = v_servicio;
  return v;
end $$;

-- El aviso de siempre: qué dice ahora, en el texto y en el detalle (la pantalla lo toma como lo visto).
create function app.motivo_choque(p_estancia uuid, p_antes text, p_despues text) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v text := app.motivo_a_la_vista(p_estancia);
begin
  raise exception '% Ahora %. %', p_antes, coalesce('el motivo dice «' || v || '»', 'no tiene motivo'), p_despues
    using errcode = 'PT409', hint = 'dato_cambio',
          detail = jsonb_build_object('datos', jsonb_build_array(jsonb_build_object('dato', 'motivo', 'ahora', v)))::text;
end $$;

-- La actualización que ya se guardó con esa clave; vacía si no hay. Avisa si ahora se manda otra cosa o si lo que
-- guardó ya no está. Con el paciente ya apartado.
create function app.actualizacion_repetida(p_clave uuid, p_estancia uuid, p_valor public.valor_actualizacion, p_nota text,
                                           p_origen text, p_motivo text, p_en_condiciones boolean)
returns public.pendiente_actualizaciones
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  a public.pendiente_actualizaciones;
  e public.estancias;
  v_motivo text;
begin
  select * into a from public.pendiente_actualizaciones u where u.clave_idempotencia = p_clave and u.servicio_id = v_servicio;
  if a.id is null then
    return a;
  end if;
  if (a.estancia_id, a.valor, a.texto, a.origen, a.motivo_enviado)
       is distinct from (p_estancia, p_valor, p_nota, p_origen, trim(p_motivo))
     or p_en_condiciones is distinct from exists (
          select from public.pendientes h where h.estancia_id = a.estancia_id and h.servicio_id = v_servicio
             and h.tipo = 'en_condiciones' and h.datos ->> 'por_actualizacion' = a.id::text) then
    perform app.motivo_choque(p_estancia, 'Lo que tocaste antes sí se guardó y esto es distinto.', 'Revísalo antes de cambiarlo');
  end if;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if a.motivo_de = 'conjunto' then
    select mc.motivo into v_motivo from public.manejos_conjuntos mc
     where mc.estancia_id = e.id and mc.servicio_id = v_servicio and mc.concluido_en is null;
  else
    v_motivo := e.estado_motivo;
  end if;
  if a.anulada_en is not null
     or a.motivo_de is not null and v_motivo is distinct from a.motivo_despues
     or a.valor = 'puede_irse' and e.estado not in ('listo_para_alta', 'alta_demorada')
     or a.valor = 'empeoro' and e.estado in ('prealta', 'listo_para_alta', 'alta_demorada') then
    perform app.motivo_choque(p_estancia, 'Este paciente cambió mientras lo veías.', 'Revísalo antes de cambiarlo');
  end if;
  return a;
end $$;
revoke all on function app.motivo_a_la_vista(uuid) from public, anon, authenticated, service_role;
revoke all on function app.motivo_choque(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function app.actualizacion_repetida(uuid, uuid, public.valor_actualizacion, text, text, text, boolean)
  from public, anon, authenticated, service_role;

-- El motivo de la marca se corrige; el servicio y lo demás siguen fijos.
create or replace function app.manejo_conjunto_fijo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  movibles constant text[] := array['concluido_en', 'concluido_por', 'conclusion', 'motivo', 'version', 'actualizado_en'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Un manejo conjunto no se borra: se concluye' using errcode = 'P0001';
  end if;
  if (to_jsonb(new) - movibles) is distinct from (to_jsonb(old) - movibles) then
    raise exception 'Un manejo conjunto solo se concluye, se reabre o se corrige su motivo' using errcode = 'P0001';
  end if;
  if old.concluido_en is not null and new.concluido_en is not null
     and (new.concluido_en, new.conclusion) is distinct from (old.concluido_en, old.conclusion) then
    raise exception 'Ese manejo conjunto ya terminó' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Lo escrito va tal cual (0556 le ponía minúscula a la inicial).
create or replace function app.texto_manejo_conjunto(p_servicio text, p_motivo text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select left('Manejo conjunto con ' || coalesce(nullif(trim(p_servicio), ''), 'otro servicio')
              || case when nullif(trim(p_motivo), '') is null or lower(trim(p_motivo)) = 'manejo conjunto' then ''
                      else ': ' || trim(p_motivo) end, 300)
$$;

drop function app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid, text);
create function app.fn_actualizacion_diaria(p_estancia uuid, p_valor valor_actualizacion, p_nota text DEFAULT NULL::text, p_clave_idempotencia uuid DEFAULT NULL::uuid, p_origen text DEFAULT 'embudo'::text,
  p_motivo text DEFAULT NULL::text, p_motivo_visto text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_nota text := left(nullif(trim(p_nota), ''), 1000);
  v_origen text := coalesce(p_origen, 'embudo');
  -- Día de guardia (corte de las 07:00) en la zona de la unidad del servicio.
  v_hoy date := app.fecha_local(now() - interval '7 hours', app.zona_horaria_servicio(v_servicio));
  p public.pendientes;
  a public.pendiente_actualizaciones;
  m public.manejos_conjuntos;
  -- El motivo corregido: null si no se tocó el renglón; '' si se borró.
  v_texto text := trim(p_motivo);
  v_de text;
  v_quien text;
  v_antes text;
  v_despues text;
  v_visto text;
  v_cambia_estado boolean;
begin
  if p_valor is null then
    raise exception 'Indica cómo sigue el paciente' using errcode = '22023';
  end if;
  if v_origen not in ('embudo', 'un_toque') then
    raise exception 'Origen desconocido (embudo, un_toque)' using errcode = '22023';
  end if;
  if v_origen = 'un_toque' and p_valor <> 'sigue_igual' then
    raise exception 'De un toque solo se marca «Sigue igual»' using errcode = '22023';
  end if;
  if p_clave_idempotencia is not null then
    a := app.actualizacion_repetida(p_clave_idempotencia, e.id, p_valor, v_nota, v_origen, p_motivo, false);
    if a.id is not null then
      return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = 'a_cargo_otro_servicio'
     and x.estado = 'abierto' for update;
  if p.id is null and e.estado not in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada')
     and not exists (select from public.manejos_conjuntos mc
                      where mc.estancia_id = e.id and mc.servicio_id = v_servicio and mc.concluido_en is null)
     and not app.no_apto_vigente(e) then
    raise exception 'La actualización diaria es para pacientes en evolución o a cargo de otro servicio'
      using errcode = 'P0001';
  end if;
  if p_valor = 'regresa_ortopedia' then
    raise exception 'Para regresar a Ortopedia indica la cama («Regresa a Ortopedia»)' using errcode = '22023';
  end if;
  -- De un toque: si ya está actualizado hoy (y no se deshizo), no se duplica.
  if v_origen = 'un_toque' then
    select * into a from public.pendiente_actualizaciones u
     where u.estancia_id = e.id and u.servicio_id = v_servicio and u.anulada_en is null
       and u.fecha_bitacora = v_hoy
     order by u.secuencia desc limit 1;
    if found then
      return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', true);
    end if;
  end if;
  -- «Empeoró» regresa a en evolución a quien ya podía irse (0422); «Ya puede irse» lo pasa a listo para alta.
  v_cambia_estado := p_valor = 'empeoro' and e.estado in ('prealta', 'listo_para_alta', 'alta_demorada')
                  or p_valor = 'puede_irse' and e.estado not in ('listo_para_alta', 'alta_demorada');
  if v_texto is not null then
    select * into m from public.manejos_conjuntos mc
     where mc.estancia_id = e.id and mc.servicio_id = v_servicio and mc.concluido_en is null for update;
    if m.id is not null then
      v_de := 'conjunto';
      v_antes := m.motivo;
      v_visto := m.servicio_conjunto || ': ' || m.motivo;
      v_despues := nullif(v_texto, '');
    else
      v_de := 'estado';
      v_antes := e.estado_motivo;
      v_visto := e.estado_motivo;
      -- Quién lo pidió se conserva: solo se corrige el porqué (los mismos inicios que src/lib/dominio/censo/motivo-del-estado.ts).
      v_quien := substring(e.estado_motivo from
        '^((?:Por petición del médico de base|Manejo conjunto con [^:\n]+|A cargo de [^:\n]+|Complicación posquirúrgica|Cirugía cancelada):\s+)\S');
      v_despues := coalesce(v_quien, '') || nullif(v_texto, '');
    end if;
    if length(v_despues) > 300 then
      raise exception 'El motivo es muy largo: caben 300 letras' using errcode = '22023';
    end if;
    if v_despues is not distinct from v_antes then
      v_de := null;
    elsif p_motivo_visto is distinct from v_visto then
      perform app.motivo_choque(e.id, 'Este paciente cambió mientras lo veías.', 'Revísalo antes de cambiarlo');
    elsif v_despues is null and v_de = 'estado' then
      -- Borrado: las reglas de siempre (0422). Si la opción escribe su propio motivo, queda ese.
      if v_cambia_estado then
        v_de := null;
      elsif e.estado = 'en_evolucion' then
        raise exception 'En evolución requiere motivo (p. ej. manejo médico, complicación)' using errcode = '22023';
      elsif e.estado = 'alta_demorada' then
        raise exception 'El alta demorada requiere la causa (p. ej. sin ambulancia, papeleo)' using errcode = '22023';
      end if;
    end if;
  end if;
  insert into public.pendiente_actualizaciones
    (unidad_id, servicio_id, pendiente_id, estancia_id, fecha_bitacora, valor, texto, clave_idempotencia,
     creado_por, origen, motivo_de, motivo_antes, motivo_despues, motivo_enviado)
  values (e.unidad_id, e.servicio_id, p.id, e.id, v_hoy, p_valor, v_nota,
          p_clave_idempotencia, app.personal_actual(), v_origen, v_de, case when v_de is not null then v_antes end,
          case when v_de is not null then v_despues end, v_texto)
  returning * into a;
  if v_de = 'conjunto' then
    update public.manejos_conjuntos set motivo = v_despues where id = m.id and servicio_id = v_servicio;
    -- El estado que nació con el manejo conjunto dice lo mismo (0556; las de antes, con la inicial en minúscula).
    if lower(e.estado_motivo) = lower(app.texto_manejo_conjunto(m.servicio_conjunto, v_antes)) then
      update public.estancias set estado_motivo = app.texto_manejo_conjunto(m.servicio_conjunto, v_despues)
       where id = e.id and servicio_id = v_servicio returning * into e;
    end if;
  elsif v_de = 'estado' and not v_cambia_estado then
    update public.estancias set estado_motivo = v_despues
     where id = e.id and servicio_id = v_servicio returning * into e;
  end if;
  if p_valor = 'puede_irse' and p.id is not null then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Ya puede irse'
     where id = p.id and servicio_id = v_servicio;
  end if;
  -- 0422: «Empeoró» regresa a en evolución a quien ya podía irse.
  if p_valor = 'empeoro' and e.estado in ('prealta', 'listo_para_alta', 'alta_demorada') then
    update public.estancias
       set estado = 'en_evolucion', estado_manual = true,
           estado_motivo = case when v_de = 'estado' then v_despues else 'Empeoró (actualización diaria)' end
     where id = e.id and servicio_id = v_servicio returning * into e;
  end if;
  if p_valor = 'puede_irse' and e.estado not in ('listo_para_alta', 'alta_demorada') then
    update public.estancias
       set estado = 'listo_para_alta', estado_manual = true,
           estado_motivo = case when v_de = 'estado' then v_despues else 'Ya puede irse (actualización diaria)' end
     where id = e.id and servicio_id = v_servicio returning * into e;
  end if;
  return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', false);
end $function$;
revoke all on function app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid, text, text, text) to authenticated;

create or replace function app.fn_anular_actualizacion(p_actualizacion uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_hoy date := app.fecha_local(now() - interval '7 hours', app.zona_horaria_servicio(v_servicio));
  v_estancia uuid;
  e public.estancias;
  a public.pendiente_actualizaciones;
  v_actual public.estancia_estados;
  v_previo public.estancia_estados;
  m public.manejos_conjuntos;
  -- El estado de ahora lo puso esta actualización.
  v_puso_estado boolean;
  v_dejo text;
begin
  select u.estancia_id into v_estancia from public.pendiente_actualizaciones u
   where u.id = p_actualizacion and u.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Actualización no encontrada' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into a from public.pendiente_actualizaciones
   where id = p_actualizacion and servicio_id = v_servicio for update;
  if a.anulada_en is not null then
    return jsonb_build_object('actualizacion', to_jsonb(a), 'estancia_id', e.id, 'repetida', true);
  end if;
  if a.valor is null or a.valor not in ('sigue_igual', 'mejoro', 'empeoro', 'puede_irse') then
    raise exception 'Esa actualización no se deshace aquí' using errcode = 'P0001';
  end if;
  if a.creado_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien la registró (o el jefe) puede deshacerla' using errcode = '42501';
  end if;
  if a.fecha_bitacora <> v_hoy or a.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacerla' using errcode = 'P0001';
  end if;
  select * into v_actual from public.estancia_estados
   where estancia_id = e.id and servicio_id = v_servicio and hasta is null
   order by secuencia desc limit 1;
  select * into v_previo from public.estancia_estados
   where estancia_id = e.id and servicio_id = v_servicio and secuencia < v_actual.secuencia
   order by secuencia desc limit 1;
  -- Mismos casos en que fn_actualizacion_diaria lo cambia.
  v_puso_estado := coalesce(v_actual.desde = a.creado_en
    and (a.valor = 'empeoro' and v_previo.estado in ('prealta', 'listo_para_alta', 'alta_demorada')
         or a.valor = 'puede_irse' and v_previo.estado not in ('listo_para_alta', 'alta_demorada')), false);
  select * into m from public.manejos_conjuntos
   where estancia_id = e.id and servicio_id = v_servicio and concluido_en is null for update;
  v_dejo := case when a.motivo_de = 'estado' then a.motivo_despues
                 when a.valor = 'puede_irse' then 'Ya puede irse (actualización diaria)'
                 else 'Empeoró (actualización diaria)' end;
  -- Si después alguien corrigió el motivo, deshacer lo perdería: no se deshace nada y se dice. Corregir solo el motivo
  -- no abre renglón en el historial de estados; por eso se compara con lo que esta actualización dejó.
  if (v_puso_estado or a.motivo_de = 'estado' and v_actual.desde < a.creado_en) and e.estado_motivo is distinct from v_dejo
     or m.id is not null and a.motivo_de = 'conjunto' and m.motivo is distinct from a.motivo_despues
     or m.id is not null and v_puso_estado and exists (
          select from public.pendiente_actualizaciones u
           where u.estancia_id = e.id and u.servicio_id = v_servicio and u.secuencia > a.secuencia
             and u.motivo_de = 'conjunto' and u.anulada_en is null) then
    perform app.motivo_choque(e.id, 'No se deshizo: después se corrigió el motivo.', 'Si hace falta, actualízalo otra vez');
  end if;
  update public.pendiente_actualizaciones
     set anulada_en = now(), anulada_por = app.personal_actual()
   where id = a.id and servicio_id = v_servicio
  returning * into a;
  -- 0422: si esa actualización cambió el estado («Ya puede irse», «Empeoró») y sigue así, vuelve
  -- al que tenía (con su motivo).
  if v_puso_estado then
    update public.estancias
       set estado = v_previo.estado, estado_manual = v_previo.manual, estado_motivo = v_previo.motivo
     where id = e.id and servicio_id = v_servicio
    returning * into e;
  end if;
  -- El motivo que corrigió ese toque (1431) regresa al de antes. Donde cambió el estado, ya regresó con él. Si después
  -- cambió el estado o terminó el manejo conjunto, se queda como está.
  if a.motivo_de = 'conjunto' then
    update public.manejos_conjuntos set motivo = a.motivo_antes
     where estancia_id = e.id and servicio_id = v_servicio and concluido_en is null
       and motivo is not distinct from a.motivo_despues
    returning * into m;
    if m.id is not null and lower(e.estado_motivo) = lower(app.texto_manejo_conjunto(m.servicio_conjunto, a.motivo_despues)) then
      update public.estancias set estado_motivo = app.texto_manejo_conjunto(m.servicio_conjunto, a.motivo_antes)
       where id = e.id and servicio_id = v_servicio returning * into e;
    end if;
  elsif a.motivo_de = 'estado' and e.estado_motivo is not distinct from a.motivo_despues then
    update public.estancias set estado_motivo = a.motivo_antes
     where id = e.id and servicio_id = v_servicio returning * into e;
  end if;
  return jsonb_build_object('actualizacion', to_jsonb(a), 'estancia_id', e.id, 'estado', e.estado,
                            'repetida', false);
end $$;

drop function app.fn_ya_en_condiciones(uuid, text, uuid);
create function app.fn_ya_en_condiciones(p_estancia uuid, p_nota text default null, p_clave uuid default null,
                                         p_motivo text default null, p_motivo_visto text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  v_nota text := left(coalesce(nullif(trim(p_nota), ''), 'Ya está en condiciones de revalorar'), 1000);
  r jsonb;
  v_act uuid;
  n integer;
  x uuid;
begin
  perform app.exigir_quien_completa();
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(e.id);
  if p_clave is not null then
    v_act := (app.actualizacion_repetida(p_clave, e.id, 'mejoro', v_nota, 'embudo', p_motivo, true)).id;
    if v_act is not null then
      return jsonb_build_object('actualizacion_id', v_act, 'cerrados', 0, 'repetida', true);
    end if;
  end if;
  if not exists (select from public.pendientes h
                   join public.valoracion_pedidos d on d.hijo_id = h.id and d.servicio_id = v_servicio and d.retirado_en is null
                   join public.pendientes m on m.id = d.madre_id and m.servicio_id = v_servicio and m.estado = 'abierto'
                  where h.estancia_id = e.id and h.servicio_id = v_servicio and h.tipo = 'en_condiciones'
                    and h.estado = 'abierto') then
    raise exception 'No hay nada que esperar del paciente' using errcode = 'P0001';
  end if;
  r := app.fn_actualizacion_diaria(e.id, 'mejoro', v_nota, p_clave,
                                   p_motivo => p_motivo, p_motivo_visto => p_motivo_visto);
  v_act := (r #>> '{actualizacion,id}')::uuid;
  update public.pendientes h
     set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
         cierre_nota = 'Ya está en condiciones de revalorar',
         datos = h.datos || jsonb_build_object('por_actualizacion', v_act)
   where h.estancia_id = e.id and h.servicio_id = v_servicio and h.tipo = 'en_condiciones' and h.estado = 'abierto'
     and exists (select from public.valoracion_pedidos d
                   join public.pendientes m on m.id = d.madre_id and m.servicio_id = v_servicio
                  where d.hijo_id = h.id and d.servicio_id = v_servicio and d.retirado_en is null and m.estado = 'abierto');
  get diagnostics n = row_count;
  perform app.recalcular_estado(e.id);
  for x in select m.id from public.pendientes m
            where m.estancia_id = e.id and m.servicio_id = v_servicio and m.estado = 'abierto' and m.tipo in ('vpo', 'vpa') loop
    perform app.hilo_anotar_pelota(x);
  end loop;
  return jsonb_build_object('actualizacion_id', v_act, 'cerrados', n, 'repetida', false);
end $$;
revoke all on function app.fn_ya_en_condiciones(uuid, text, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_ya_en_condiciones(uuid, text, uuid, text, text) to authenticated;
