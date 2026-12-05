-- 0598 · Valoración preanestésica para todo paciente con protocolo (Ángel, 5 dic 2026).
-- Origen: docs/especificacion/origen/valoraciones-preoperatorias.md («5 dic: la VPA para todos»).
--
-- Ángel: «Todos los pacientes, ya sean enfermos, no enfermos, mayores de 45 o no, van a requerir
-- valoración preanestésica. Eso siempre es parte del protocolo prequirúrgico… Todos los pacientes
-- ingresados de nuevo de cualquier lugar, su protocolo debe nacer con el pendiente de valoración
-- preanestésica, sí o sí.» Hasta hoy una sola regla (más de `edad_valoracion` años o alguna
-- crónica) decidía la VPO y la VPA a la vez: el joven sano en protocolo nacía sin VPA y podía
-- quedar «Listo para programar» sin ella.
--
--  1. app.valoraciones_del_protocolo(edad, comorbilidades, cfg): LA regla de las valoraciones,
--     espejo exacto de `valoracionesDelProtocolo` (src/lib/dominio/censo/reglas.ts):
--       VPO (medicina interna) .. más de `edad_valoracion` años o alguna enfermedad crónica (igual);
--       VPA (preanestésica) ..... siempre que hay protocolo quirúrgico.
--     Quien no está en protocolo (manejo médico, ingreso ya operado) no pide ninguna: eso ya lo
--     decide app.asegurar_pendientes_regla (requiere_protocolo).
--  2. app.protocolo_tipos_regla la usa. Por ella pasan TODOS los caminos que abren el protocolo:
--     el ingreso nuevo de cualquier vía con protocolo y el reingreso (disparador al insertar la
--     estancia), «¿Requiere protocolo?» contestado después (0144), el de otro servicio que pasa a
--     protocolo (0151/0558) y «Iniciar protocolo quirúrgico» (0510: la VPA aparece marcada como
--     «falta» para todos; ya no hay «la regla no la pide» para la VPA). El posquirúrgico sigue sin
--     protocolo y sin VPA.
--     Cambio de crónicas o edad DESPUÉS de operado (disparador, al_ingresar = false): ya no hace
--     nacer valoraciones para una cirugía que ya pasó (antes nacía la VPO).
--  3. Consecuencias, sin tocar nada más: «Listo para programar» (app.estado_derivado → semáforo) y
--     la condición «listo» de «Programar» (app.protocolo_de) ya exigen que no quede la VPA abierta,
--     y un «No apto» vigente es rojo. Con la VPA naciendo para todos, el joven sano en protocolo
--     solo queda listo con la VPA capturada apta (o apta con recomendaciones). El tablero, el
--     reporte del piso («Valoración preanestésica pendiente») y los pendientes de hoy leen los
--     mismos pendientes: no hay lista paralela.
--     NO se agrega ningún candado nuevo a la programación: ninguna función de la base impide hoy
--     programar a un paciente con VPA, VPO o laboratorios pendientes (el estado y «listo» son
--     lectura). El futuro «programar de urgencia / sin protocolo» del módulo de Quirófano (Ángel:
--     «cuando se programa una urgencia se salta todo el protocolo») podrá programar sin pasar por
--     aquí. Nada de urgencias se construye en esta migración.
--  2b. app.semaforo_de (parche en sitio, como 0464/0467): en protocolo y antes de operarse, sin VPA
--     con resultado (apta, apta con recomendaciones, condicionada o no apta) falta la VPA aunque su
--     pendiente se haya cancelado o declarado «no aplica». Antes eso dejaba al joven «listo». La
--     urgencia aceptada por el jefe (app.urgencia_de, 0467) sigue antes y fuerza verde.
--  4. Datos existentes (app.vpa_faltante_del_protocolo(servicio), corrida servicio por servicio): cada paciente activo en protocolo, antes de operarse (recién ingresado,
--     listo para programar o programado), sin ninguna VPA registrada ni pedida, recibe su pendiente
--     de regla «vpa» (idempotente: índice pendientes_regla y el «sin ninguna VPA») y se recalcula su
--     estado. Staging hoy no tiene pacientes; esto es para datos reales.
--
-- Nada recibe unidad ni servicio: la regla lee la configuración del servicio de la estancia.

-- ── 1. La regla de las valoraciones ────────────────────────────────────────────
-- Expresión pura (invoker, inmutable): no lee tablas ni sesión.
create or replace function app.valoraciones_del_protocolo(p_edad numeric, p_comorbilidades text[], p_cfg jsonb)
returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case
           when coalesce(p_edad, 0) > coalesce((p_cfg ->> 'edad_valoracion')::numeric, 45)
                or coalesce(cardinality(p_comorbilidades), 0) > 0
             then array['vpo', 'vpa']
           else array['vpa']
         end
$$;
comment on function app.valoraciones_del_protocolo(numeric, text[], jsonb) is
  'VPO si pasa de edad_valoracion o tiene alguna crónica; VPA siempre con protocolo (0598, Ángel 5 dic).';
revoke all on function app.valoraciones_del_protocolo(numeric, text[], jsonb) from public, anon, authenticated, service_role;

-- ── 2. El protocolo la usa ─────────────────────────────────────────────────────
create or replace function app.protocolo_tipos_regla(e public.estancias, al_ingresar boolean)
returns text[]
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  tipos text[] := '{}';
begin
  if al_ingresar then
    tipos := tipos || array['labs_prequirurgicos', 'ecg', 'rx_lesion', 'rx_torax'];
  end if;
  -- Ya operado y sin abrir protocolo nuevo (cambiaron crónicas o edad): no hay cirugía que valorar.
  if al_ingresar or not exists (select from public.cirugias c
                                 where c.estancia_id = e.id and c.servicio_id = e.servicio_id
                                   and c.estado = 'realizada') then
    tipos := tipos || app.valoraciones_del_protocolo(e.edad_al_ingreso, e.comorbilidades, cfg);
  end if;
  if 'tiroides' = any (e.comorbilidades)
     and not exists (select from public.laboratorios l
                      where l.estancia_id = e.id and l.anulado_en is null and l.tsh is not null) then
    tipos := tipos || array['tomar_tsh'];
  end if;
  return tipos;
end $$;
revoke all on function app.protocolo_tipos_regla(public.estancias, boolean) from public, anon, authenticated, service_role;

-- ── 2b. «Listo» exige la VPA apta, aunque su pendiente se haya cerrado a mano ──
-- Con la VPA naciendo para todos, cerrar su pendiente sin capturarla (cancelarlo, «No aplica»)
-- dejaba al paciente verde sin VPA. Ahora, en protocolo y antes de operarse, sin VPA vigente
-- apta (o apta con recomendaciones) el semáforo dice «Falta valoración preanestésica (VPA)» igual
-- que con el pendiente abierto; el «No apto» ya era rojo. Lo único que lo salta sigue siendo
-- «Se opera aceptando el riesgo» (0467, jefatura): su verde va antes de esto. Es lectura (estado
-- y «listo»), no un candado de programación. Espejo: `semaforoPrequirurgico` (enProtocolo).
do $$
declare
  d text := pg_get_functiondef('app.semaforo_de(public.estancias, jsonb, jsonb, jsonb, jsonb, jsonb, text[])'::regprocedure);
  -- Como lo dejó 0464 (con la VPA «No apto» vigente, el rojo ya lo dice).
  viejo constant text := $v$  if 'vpa' = any (abiertos) and coalesce(p_vpa ->> 'resultado', '') <> 'no_apto' then$v$;
  nuevo constant text := $v$  if ('vpa' = any (abiertos) and coalesce(p_vpa ->> 'resultado', '') <> 'no_apto')
     or (e.requiere_protocolo and e.estado in ('recien_ingresado', 'listo_para_programar', 'programado')
         and coalesce(p_vpa ->> 'resultado', '') not in ('apto', 'apto_con_recomendaciones', 'condicionada', 'no_apto')) then$v$;
begin
  if position('e.requiere_protocolo and e.estado in' in d) > 0 then
    return;
  end if;
  if position(viejo in d) = 0 or position(viejo in substr(d, position(viejo in d) + 1)) > 0 then
    raise exception '0598: app.semaforo_de cambió; revisa «Falta VPA»';
  end if;
  execute replace(d, viejo, nuevo);
end $$;

-- ── 3. Datos existentes ────────────────────────────────────────────────────────
-- Servicio por servicio (nunca «el único»). Solo la usa esta migración y sus pruebas: sin permiso
-- para nadie, invoker (corre como dueño de la migración).
create or replace function app.vpa_faltante_del_protocolo(p_servicio uuid) returns integer
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  x record;
  n integer := 0;
begin
  for x in
    with nuevos as (
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, datos)
      select e.unidad_id, e.servicio_id, e.id, 'vpa', 'regla', 'vpa', jsonb_build_object('migracion', '0598')
        from public.estancias e
       where e.servicio_id = p_servicio
         and e.egreso_en is null and e.invalidada_en is null and e.requiere_protocolo
         and e.estado in ('recien_ingresado', 'listo_para_programar', 'programado')
         and not exists (select from public.cirugias c
                          where c.estancia_id = e.id and c.servicio_id = p_servicio and c.estado = 'realizada')
         and not exists (select from public.pendientes p
                          where p.estancia_id = e.id and p.servicio_id = p_servicio and p.tipo = 'vpa')
         and not exists (select from public.valoraciones v
                          where v.estancia_id = e.id and v.servicio_id = p_servicio and v.tipo = 'vpa'
                            and v.anulado_en is null)
      on conflict do nothing
      returning estancia_id)
    select distinct estancia_id from nuevos
  loop
    perform app.recalcular_estado(x.estancia_id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app.vpa_faltante_del_protocolo(uuid) from public, anon, authenticated, service_role;

do $$
declare
  s record;
  n integer := 0;
begin
  for s in select id from public.servicios order by id loop
    n := n + app.vpa_faltante_del_protocolo(s.id);
  end loop;
  raise notice '0598: % pacientes en protocolo recibieron su VPA pendiente', n;
end $$;
