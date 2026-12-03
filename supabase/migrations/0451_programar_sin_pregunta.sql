-- 0451 · Programar sin pregunta (entrega 2 de docs/propuestas/flujo-valoraciones-preoperatorias.md
-- §10, §3.8; decisiones del 3 dic, punto 5).
--
-- Antes, el botón «Programar» preguntaba «¿completo y apto?» y «No» condicionaba al paciente con una
-- lista de faltantes. Ahora:
--   · Listo = protocolo completo (el que ya calcula app.protocolo_para_programar) y nada que lo
--     detenga. Nadie confirma: cada renglón muestra su evidencia.
--   · Lo que no está completo se llama «Le falta» (en pantalla, «Completar protocolo» con lo que
--     falta). La palabra «condicionado» desaparece.
--   · «Algo lo detiene» (opcional, para quien programa) registra una detención:
--       material no disponible → sigue en Listos con «Espera material · N d»; nace (o se liga) el
--                                pendiente «Material de osteosíntesis».
--       sin tiempo quirúrgico  → sigue en Listos con la leyenda; sin pendiente. Se quita con
--                                «Ya hay tiempo quirúrgico».
--       piel o infección       → sale de Listos; nace el pendiente «Piel o infección en el sitio: …».
--       otro                   → sale de Listos; nace el pendiente con lo escrito.
--     La detención termina sola cuando su pendiente se cierra, o cuando se programa la cirugía.
--     Se deshace en 10 min (quien la puso o el jefe), como todo «Deshacer».
--   · Los labs vencidos siguen siendo automáticos (el protocolo deja de cumplir); el aviso de que
--     vencen pronto lo calcula la app con la vigencia que ya trae el censo.
--
-- Se retiran del modelo: app.fn_confirmar_programar, app.fn_condicionar_programar,
-- app.fn_deshacer_condicion, app.programar_condicion_viva y app.programacion_servicio (sin uso en
-- la app desde que «Les falta algo» se mudó al Resumen de piso).
--
-- Datos que ya existen (staging, solo ficticios):
--   1. Faltantes abiertos (pendientes con datos.programar_id):
--        material, piel o infección, otro, valoración por otro servicio, control metabólico,
--        suspender anticoagulante → detención con su mismo pendiente (piel → piel_infeccion;
--        material → material; el resto → otro, con la descripción como texto). El pendiente
--        cambia programar_id/faltante/pidio por detencion_id.
--        sin tiempo quirúrgico → detención sin pendiente (la leyenda); el pendiente se cancela.
--        más laboratorios (actualizar_labs) → solo se le quita la liga: el protocolo ya lo cuenta.
--      La detención conserva la fecha y el autor del pendiente («Espera material · N d» no se
--      reinicia).
--   2. «Programar» guardados como 'condicionado' → 'le_falta'; se quitan confirmado_en/por (la
--      confirmación ya no existe). Para los abiertos se deja un evento 'le_falta' puente con la
--      fecha del último condicionamiento, y luego se sincroniza cada uno: el que ya cumple y no
--      tiene detención que lo bloquee vuelve a «listo».
--   3. app.programar_eventos es historia inmutable: los eventos 'condicionado', 'confirmado' y
--      'deshecho' se quedan como se escribieron. Sus restricciones se rehacen NOT VALID: ningún
--      evento nuevo puede ser de esos tipos ni llevar faltantes.

-- ── 1. Detenciones ────────────────────────────────────────────────────────────
create table public.programar_detenciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  -- Raíz del linaje del «Programar» (coalesce(nacio_de, id)): sobrevive si el pendiente se cierra
  -- sin operarse y vuelve encadenado.
  programar_id uuid not null,
  motivo text not null check (motivo in ('material', 'tiempo_quirurgico', 'piel_infeccion', 'otro')),
  texto text check (length(trim(texto)) between 1 and 300),
  pendiente_id uuid,
  pendiente_creado boolean not null default false,
  clave_idempotencia uuid,
  creado_en timestamptz not null default now(),
  creado_por uuid,
  terminada_en timestamptz,
  terminada_por uuid,
  terminada_nota text check (length(trim(terminada_nota)) between 1 and 200),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (programar_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (pendiente_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (terminada_por, servicio_id) references public.personal (id, servicio_id),
  unique (servicio_id, clave_idempotencia),
  check (motivo not in ('piel_infeccion', 'otro') or texto is not null),
  check ((motivo = 'tiempo_quirurgico') = (pendiente_id is null)),
  check (pendiente_id is not null or not pendiente_creado),
  check ((terminada_en is null) = (terminada_nota is null)),
  check (terminada_en is not null or terminada_por is null)
);
create index programar_detenciones_vivas on public.programar_detenciones (servicio_id, estancia_id)
  where terminada_en is null;
create index programar_detenciones_linaje on public.programar_detenciones (programar_id);
-- Una viva por motivo (salvo «Otro», que puede ser más de una cosa).
create unique index programar_detenciones_una_viva on public.programar_detenciones (programar_id, motivo)
  where terminada_en is null and motivo <> 'otro';

-- Lo escrito no se edita: solo se termina, una vez.
create or replace function app.detencion_solo_terminar() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las detenciones no se borran' using errcode = '42501';
  end if;
  if old.terminada_en is not null
     or (to_jsonb(new) - array['terminada_en', 'terminada_por', 'terminada_nota'])
        is distinct from (to_jsonb(old) - array['terminada_en', 'terminada_por', 'terminada_nota']) then
    raise exception 'Una detención solo se termina' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function app.detencion_solo_terminar() from public;
create trigger solo_terminar before update or delete on public.programar_detenciones
  for each row execute function app.detencion_solo_terminar();

alter table public.programar_detenciones enable row level security;
alter table public.programar_detenciones force row level security;
revoke all on public.programar_detenciones from anon, authenticated;
revoke delete, truncate on public.programar_detenciones from service_role;
grant select on public.programar_detenciones to authenticated;
create policy programar_detenciones_leer on public.programar_detenciones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.programar_detenciones');

-- ── 2. Se retira la confirmación y el condicionamiento ────────────────────────
drop trigger programar_faltante on public.pendientes;
drop function app.programar_al_cambiar_faltante();
drop function app.fn_confirmar_programar(uuid);
drop function app.fn_condicionar_programar(uuid, text[], text, text, text);
drop function app.fn_deshacer_condicion(uuid);
drop function app.programacion_servicio();
drop function app.programar_condicion_viva(public.pendientes, public.estancias);

alter table public.programar_eventos drop constraint programar_eventos_tipo_check;
alter table public.programar_eventos add constraint programar_eventos_tipo_check
  check (tipo in ('nace', 'listo', 'le_falta', 'cerrado')) not valid;
alter table public.programar_eventos drop constraint programar_eventos_check1;
alter table public.programar_eventos add constraint programar_eventos_sin_faltantes
  check (cardinality(faltantes) = 0 and pidio is null and otro_texto is null
         and cardinality(pendientes_creados) = 0) not valid;
alter table public.programar_eventos drop constraint programar_eventos_check;
alter table public.programar_eventos add constraint programar_eventos_sin_deshacer
  check (deshace_id is null) not valid;

-- ── 3. Condición: protocolo + detenciones que bloquean ────────────────────────
-- Misma firma (la usan app.pendientes_antiguos y app.sincronizar_programar). 'listo' | 'le_falta';
-- motivos = los del protocolo y lo que detiene (piel o infección, otro).
create or replace function app.programar_condicion_con(p public.pendientes, e public.estancias, p_protocolo jsonb)
returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with d as (
    select coalesce(jsonb_agg(case x.motivo when 'piel_infeccion' then 'Piel o infección en el sitio: ' || x.texto
                                            else x.texto end order by x.creado_en, x.id), '[]'::jsonb) as m
      from public.programar_detenciones x
     where x.estancia_id = e.id and x.programar_id = coalesce(p.nacio_de, p.id)
       and x.terminada_en is null and x.motivo in ('piel_infeccion', 'otro'))
  select jsonb_build_object(
    'condicion', case when (p_protocolo ->> 'cumple')::boolean and jsonb_array_length(d.m) = 0
                      then 'listo' else 'le_falta' end,
    'motivos', coalesce(p_protocolo -> 'motivos', '[]'::jsonb) || d.m)
    from d
$$;

-- ── 4. Sincronización (idempotente) ───────────────────────────────────────────
create or replace function app.sincronizar_programar(estancia uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  p public.pendientes;
  a public.pendientes;
  r jsonb;
  c jsonb;
  nueva text;
  vieja text;
  motivos text[];
begin
  select * into e from public.estancias x where x.id = sincronizar_programar.estancia;
  if e.id is null or e.egreso_en is not null or e.invalidada_en is not null then
    return;
  end if;
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.tipo = 'programar_cirugia' and x.estado = 'abierto' for update;

  if app.programar_hecho(e, coalesce(p.creado_en, now())) then
    if p.id is not null then
      update public.pendientes
         set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
             cierre_nota = 'Cirugía programada'
       where id = p.id;
      perform app.programar_evento(p, 'cerrado', 'automatico', array['Cirugía programada']);
      -- Lo que lo detenía para programar ya no aplica (sus pendientes, si quedan, siguen solos).
      update public.programar_detenciones
         set terminada_en = now(), terminada_por = app.personal_actual(), terminada_nota = 'Cirugía programada'
       where estancia_id = e.id and programar_id = coalesce(p.nacio_de, p.id) and terminada_en is null;
    end if;
    return;
  end if;
  if p.id is not null and not e.requiere_protocolo then
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'no_aplica',
           cierre_nota = 'Ya no requiere protocolo prequirúrgico'
     where id = p.id;
    perform app.programar_evento(p, 'cerrado', 'automatico', array['Ya no requiere protocolo prequirúrgico']);
    return;
  end if;

  r := app.protocolo_para_programar(e);
  if p.id is null then
    if (r ->> 'cumple')::boolean then
      -- Antigüedad sin falseo (0141/0143): el «Programar» que se cerró sin que el paciente se operara
      -- vuelve encadenado y hereda su nacimiento.
      select * into a from public.pendientes x
       where x.estancia_id = e.id and x.tipo = 'programar_cirugia' and x.estado <> 'abierto'
         and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
       order by x.cerrado_en desc, x.id
       limit 1;
      if a.id is not null and exists (select from public.cirugias c
                                       where c.estancia_id = e.id and c.estado = 'realizada'
                                         and coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) >= a.nacio_en) then
        a := null;  -- ya se operó: un «Programar» nuevo es legítimamente nuevo (otra cirugía).
      end if;
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, anterior_id, regla_clave, datos)
      values (e.unidad_id, e.servicio_id, e.id, 'programar_cirugia',
              case when a.id is null then 'regla' else 'cadena' end::public.origen_pendiente, a.id,
              case when a.id is null then 'prog_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16) end,
              jsonb_build_object('condicion', 'listo', 'motivos', '[]'::jsonb))
      on conflict do nothing
      returning * into p;
      if p.id is not null then
        perform app.programar_evento(p, 'nace', 'automatico');
        -- Si al volver aún lo detiene algo del linaje, queda «le falta» de una vez.
        c := app.programar_condicion_con(p, e, r);
        if c ->> 'condicion' <> 'listo' then
          motivos := array(select jsonb_array_elements_text(c -> 'motivos'));
          update public.pendientes set datos = datos || jsonb_build_object('condicion', 'le_falta', 'motivos', c -> 'motivos')
           where id = p.id;
          perform app.programar_evento(p, 'le_falta', 'automatico', motivos);
        end if;
      end if;
    end if;
    return;
  end if;

  c := app.programar_condicion_con(p, e, r);
  nueva := c ->> 'condicion';
  vieja := coalesce(p.datos ->> 'condicion', 'listo');
  if nueva = vieja and c -> 'motivos' = coalesce(p.datos -> 'motivos', '[]'::jsonb) then
    return;
  end if;
  motivos := array(select jsonb_array_elements_text(c -> 'motivos'));
  update public.pendientes
     set datos = datos || jsonb_build_object('condicion', nueva, 'motivos', c -> 'motivos')
   where id = p.id;
  if nueva <> vieja then
    perform app.programar_evento(p, nueva, 'automatico', motivos);
  end if;
end $$;

-- ── 5. Detenciones: poner, quitar y terminar solas ────────────────────────────
create or replace function app.fn_detener_programar(p_pendiente uuid, p_motivo text, p_texto text default null,
                                                    p_clave_idempotencia uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  p public.pendientes;
  d public.programar_detenciones;
  v_texto text := nullif(trim(p_texto), '');
  v_id uuid := gen_random_uuid();
  v_pendiente uuid;
  v_creado boolean := false;
  v_desc text;
begin
  if p_motivo is null or p_motivo not in ('material', 'tiempo_quirurgico', 'piel_infeccion', 'otro') then
    raise exception 'Qué lo detiene: material, tiempo quirúrgico, piel o infección, u otro' using errcode = '22023';
  end if;
  if p_motivo in ('piel_infeccion', 'otro') and v_texto is null then
    raise exception 'Escribe qué se va a hacer' using errcode = '22023';
  end if;
  if length(v_texto) > 200 then
    raise exception 'El texto cabe en 200 letras' using errcode = '22023';
  end if;
  if p_clave_idempotencia is not null then
    select * into d from public.programar_detenciones
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
    if found then
      return jsonb_build_object('detencion_id', d.id, 'pendiente_id', d.pendiente_id, 'repetido', true);
    end if;
  end if;
  p := app.programar_tomar(p_pendiente);
  if exists (select from public.programar_detenciones x
              where x.programar_id = coalesce(p.nacio_de, p.id) and x.motivo = p_motivo
                and x.motivo <> 'otro' and x.terminada_en is null) then
    raise exception 'Eso ya está anotado' using errcode = 'P0001';
  end if;

  if p_motivo = 'material' then
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, datos, creado_por, del_jefe)
    values (p.unidad_id, p.servicio_id, p.estancia_id, 'material_osteosintesis', 'manual',
            jsonb_build_object('detencion_id', v_id), app.personal_actual(), app.es_jefe())
    on conflict do nothing
    returning id into v_pendiente;
    v_creado := v_pendiente is not null;
    if not v_creado then
      update public.pendientes set datos = datos || jsonb_build_object('detencion_id', v_id)
       where estancia_id = p.estancia_id and tipo = 'material_osteosintesis' and estado = 'abierto'
      returning id into v_pendiente;
    end if;
  elsif p_motivo in ('piel_infeccion', 'otro') then
    v_desc := case p_motivo when 'piel_infeccion' then 'Piel o infección en el sitio: ' || v_texto else v_texto end;
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos, creado_por,
                                   del_jefe)
    values (p.unidad_id, p.servicio_id, p.estancia_id, 'otro', v_desc, 'manual',
            jsonb_build_object('detencion_id', v_id), app.personal_actual(), app.es_jefe())
    on conflict do nothing
    returning id into v_pendiente;
    v_creado := v_pendiente is not null;
    if not v_creado then
      update public.pendientes set datos = datos || jsonb_build_object('detencion_id', v_id)
       where estancia_id = p.estancia_id and tipo = 'otro' and estado = 'abierto'
         and lower(trim(descripcion)) = lower(trim(v_desc))
      returning id into v_pendiente;
    end if;
  end if;

  insert into public.programar_detenciones (id, unidad_id, servicio_id, estancia_id, programar_id, motivo, texto,
                                            pendiente_id, pendiente_creado, clave_idempotencia, creado_por)
  values (v_id, p.unidad_id, p.servicio_id, p.estancia_id, coalesce(p.nacio_de, p.id), p_motivo, v_texto,
          v_pendiente, v_creado, p_clave_idempotencia, app.personal_actual())
  returning * into d;
  perform app.sincronizar_programar(p.estancia_id);
  perform app.recalcular_estado(p.estancia_id);
  return jsonb_build_object('detencion_id', d.id, 'pendiente_id', d.pendiente_id, 'repetido', false,
                            'sigue_en_listos', d.motivo in ('material', 'tiempo_quirurgico'));
end $$;
revoke all on function app.fn_detener_programar(uuid, text, text, uuid) from public;
grant execute on function app.fn_detener_programar(uuid, text, text, uuid) to authenticated;

-- Quitar: en 10 min, quien la puso o el jefe la deshace (y cancela el pendiente que nació con ella
-- si sigue abierto). Después, solo «Sin tiempo quirúrgico» se quita a mano («Ya hay tiempo
-- quirúrgico»); las demás terminan al cerrarse su pendiente.
create or replace function app.fn_quitar_detencion(p_detencion uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  d public.programar_detenciones;
  v_nota text;
begin
  select * into d from public.programar_detenciones where id = p_detencion and servicio_id = v_servicio;
  if not found then
    raise exception 'No se encontró' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(d.estancia_id);
  select * into d from public.programar_detenciones where id = d.id for update;
  if d.terminada_en is not null then
    return jsonb_build_object('detencion_id', d.id, 'repetido', true);
  end if;
  if d.creado_en > now() - interval '10 minutes' and app.es_mio_o_jefe(d.creado_por) then
    v_nota := 'Se deshizo';
  elsif d.motivo = 'tiempo_quirurgico' then
    v_nota := 'Ya hay tiempo quirúrgico';
  else
    raise exception 'Se quita al cerrar su pendiente' using errcode = 'P0001';
  end if;
  update public.programar_detenciones
     set terminada_en = now(), terminada_por = app.personal_actual(), terminada_nota = v_nota
   where id = d.id;
  if v_nota = 'Se deshizo' and d.pendiente_creado then
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'no_aplica',
           cierre_nota = 'Se deshizo: no lo detenía'
     where id = d.pendiente_id and estado = 'abierto';
  end if;
  perform app.sincronizar_programar(d.estancia_id);
  perform app.recalcular_estado(d.estancia_id);
  return jsonb_build_object('detencion_id', d.id, 'repetido', false, 'nota', v_nota);
end $$;
revoke all on function app.fn_quitar_detencion(uuid) from public;
grant execute on function app.fn_quitar_detencion(uuid) to authenticated;

-- El pendiente de una detención se cierra → la detención termina y «Programar» se recalcula.
create or replace function app.detencion_al_cerrar_pendiente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.estado <> 'abierto' then
    update public.programar_detenciones
       set terminada_en = now(), terminada_por = app.personal_actual(),
           terminada_nota = case new.estado when 'resuelto' then 'Se resolvió su pendiente'
                                            else 'Se cerró su pendiente' end
     where id = (new.datos ->> 'detencion_id')::uuid and servicio_id = new.servicio_id
       and pendiente_id = new.id and terminada_en is null;
  end if;
  perform app.sincronizar_programar(new.estancia_id);
  return null;
end $$;
revoke all on function app.detencion_al_cerrar_pendiente() from public;
create trigger programar_detencion after update of estado on public.pendientes
  for each row when (new.datos ? 'detencion_id') execute function app.detencion_al_cerrar_pendiente();

-- ── 6. Lo que lee la app ──────────────────────────────────────────────────────
-- Sin SET ni SECURITY DEFINER (como antes): app.censo_filas la incrusta (230_censo_en_un_paso).
create or replace function app.programar_json_de(e public.estancias, p_ahora jsonb) returns setof jsonb
language sql stable as $$
  with linaje as (
    select p.*, coalesce(p.nacio_de, p.id) as raiz
      from public.pendientes p
     where p.estancia_id = e.id and p.tipo = 'programar_cirugia' and p.estado = 'abierto')
  select jsonb_build_object(
    'pendiente_id', p.id,
    -- Su nacimiento (0141): se conserva al volver tras cerrarse sin operarse.
    'desde', p.nacio_en,
    'condicion', coalesce(p.datos ->> 'condicion', 'listo'),
    'motivos', coalesce(p.datos -> 'motivos', '[]'::jsonb),
    -- En vivo (lo que vence con el reloj se ve antes de la sincronización de cada hora).
    'ahora', p_ahora,
    -- Desde cuándo está listo / le falta: el último evento de cada clase en su linaje (los
    -- 'condicionado' de antes de 0451 cuentan como «le falta»).
    'listo_desde', (
      select max(v.creado_en) from public.programar_eventos v
       where v.estancia_id = e.id and v.tipo in ('nace', 'listo')
         and v.pendiente_id in (select y.id from public.pendientes y
                                 where y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                   and coalesce(y.nacio_de, y.id) = p.raiz)),
    'le_falta_desde', (
      select max(v.creado_en) from public.programar_eventos v
       where v.estancia_id = e.id and v.tipo in ('le_falta', 'condicionado')
         and v.pendiente_id in (select y.id from public.pendientes y
                                 where y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                   and coalesce(y.nacio_de, y.id) = p.raiz)),
    'detenciones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'motivo', d.motivo, 'texto', d.texto, 'desde', d.creado_en,
               'por', (select m.nombre_completo from public.personal m where m.id = d.creado_por),
               'pendiente_id', d.pendiente_id,
               'bloquea', d.motivo in ('piel_infeccion', 'otro'),
               'puede_deshacer', d.creado_en > now() - interval '10 minutes' and app.es_mio_o_jefe(d.creado_por),
               'puede_quitar', d.motivo = 'tiempo_quirurgico')
             order by d.creado_en, d.id)
        from public.programar_detenciones d
       where d.estancia_id = e.id and d.programar_id = p.raiz and d.terminada_en is null), '[]'::jsonb))
    from linaje p
$$;

-- ── 7. Datos que ya existen ───────────────────────────────────────────────────
-- 7.1 Faltantes abiertos → detenciones.
create temporary table _faltantes_0451 as
select x.id, x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, x.creado_en, x.creado_por,
       (x.datos ->> 'programar_id')::uuid as programar_id,
       case x.datos ->> 'faltante'
         when 'material' then 'material'
         when 'tiempo_quirurgico' then 'tiempo_quirurgico'
         when 'piel_infeccion' then 'piel_infeccion'
         when 'mas_laboratorios' then null
         else 'otro' end as motivo,
       gen_random_uuid() as detencion_id
  from public.pendientes x
 where x.estado = 'abierto' and x.datos ? 'programar_id'
   and exists (select from public.pendientes r
                where r.id = (x.datos ->> 'programar_id')::uuid and r.servicio_id = x.servicio_id);

-- Uno por motivo y linaje (el índice de vivas); los «Otro» pueden ser varios.
insert into public.programar_detenciones (id, unidad_id, servicio_id, estancia_id, programar_id, motivo, texto,
                                          pendiente_id, pendiente_creado, creado_en, creado_por)
select distinct on (f.programar_id, f.motivo, case when f.motivo = 'otro' then f.id end)
       f.detencion_id, f.unidad_id, f.servicio_id, f.estancia_id, f.programar_id, f.motivo,
       case when f.motivo in ('piel_infeccion', 'otro')
            then left(coalesce(nullif(trim(regexp_replace(f.descripcion, '^Para programar:\s*', '')), ''),
                               'Lo que pidieron para programar'), 300) end,
       case when f.motivo <> 'tiempo_quirurgico' then f.id end,
       f.motivo <> 'tiempo_quirurgico',
       f.creado_en, f.creado_por
  from _faltantes_0451 f
 where f.motivo is not null
 order by f.programar_id, f.motivo, case when f.motivo = 'otro' then f.id end, f.creado_en;

update public.pendientes x
   set datos = (x.datos - array['programar_id', 'faltante', 'pidio', 'pidio_otro'])
               || case when d.id is not null and d.pendiente_id = x.id
                       then jsonb_build_object('detencion_id', d.id) else '{}'::jsonb end
  from _faltantes_0451 f
  left join public.programar_detenciones d on d.id = f.detencion_id
 where x.id = f.id;

update public.pendientes x
   set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica',
       cierre_nota = 'Pasa a la leyenda «Sin tiempo quirúrgico» de Listos para programar'
  from _faltantes_0451 f
 where x.id = f.id and f.motivo = 'tiempo_quirurgico' and x.estado = 'abierto';

-- 7.2 «Programar» guardados: sin «condicionado» ni confirmación.
update public.pendientes
   set datos = (datos - array['confirmado_en', 'confirmado_por'])
               || case when datos ->> 'condicion' = 'condicionado'
                       then jsonb_build_object('condicion', 'le_falta') else '{}'::jsonb end
 where tipo = 'programar_cirugia'
   and (datos ?| array['confirmado_en', 'confirmado_por'] or datos ->> 'condicion' = 'condicionado');

insert into public.programar_eventos (unidad_id, servicio_id, estancia_id, pendiente_id, tipo, origen, motivos,
                                      creado_en)
select p.unidad_id, p.servicio_id, p.estancia_id, p.id, 'le_falta', 'automatico',
       array(select jsonb_array_elements_text(coalesce(p.datos -> 'motivos', '[]'::jsonb))),
       coalesce((select max(v.creado_en) from public.programar_eventos v
                  where v.pendiente_id = p.id and v.tipo = 'condicionado'), now())
  from public.pendientes p
 where p.tipo = 'programar_cirugia' and p.estado = 'abierto' and p.datos ->> 'condicion' = 'le_falta';

-- 7.3 Cada «Programar» abierto, con la regla nueva.
do $$
declare
  x uuid;
begin
  for x in select distinct estancia_id from public.pendientes
            where tipo = 'programar_cirugia' and estado = 'abierto' order by 1 loop
    perform app.sincronizar_programar(x);
  end loop;
end $$;

drop table _faltantes_0451;
