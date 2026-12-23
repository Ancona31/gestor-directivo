-- 0851 · Quirófano en vivo: el tema `quirofano:<unidad>` (docs/propuestas/quirofano-plan-tecnico.md §3).
--
-- El tablero del servicio, el modo colegiado y el panel del moderador oyen los cambios de TODA la
-- unidad (salas que comparten servicios). Mismo patrón que «en vivo» de Piso (0590/0690): el canal
-- es solo una SEÑAL; los datos frescos llegan por las lecturas de siempre, con su RLS.
--
-- 1. app.quirofano_enviar(unidad, sala, fecha, servicio del hospital): una señal por transacción y
--    clave; sin Realtime no hace nada; un fallo nunca tumba la escritura. Lleva solo ids opacos y la
--    fecha ({sala, fecha, servicio_hospital, por}); nunca paciente, diagnóstico ni notas. Interna.
-- 2. app.quirofano_avisar(): disparador genérico. Lee de la fila `unidad_id` y, si los tiene,
--    `sala_id`, `fecha` y `servicio_hospital_id` (al cambiar de sala o de fecha avisa también de la
--    anterior). Hoy lo lleva solicitudes_material; cada paquete se lo pone a sus tablas
--    (programaciones, cirugías de otros servicios, salas, excepciones, colegiada).
-- 3. app.quirofano_canal(): el tema de la sesión (lo decide la base: app.unidad_quirofano()).
-- 4. app.quirofano_version(desde, hasta): huella para el sondeo de respaldo y la puesta al día al
--    suscribirse. Hoy solo cuenta solicitudes_material del servicio de la sesión; cada paquete la
--    vuelve a crear sumando sus tablas en el rango (misma firma).
-- 5. Política de realtime.messages (app.instalar_en_vivo_quirofano): recibir solo broadcast del tema
--    de la unidad de la sesión; nadie emite desde la app. Proveedor y kiosko: nada.
--
-- Varias unidades: el tema es por unidad y lo decide la base; la señal sale de la unidad de la fila
-- ya escrita (la función que escribe ya la validó).

-- ── 1. El envío ───────────────────────────────────────────────────────────────
create or replace function app.quirofano_enviar(p_unidad uuid, p_sala uuid, p_fecha date,
                                                p_servicio_hospital uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_tx text := txid_current()::text;
  v_marca text := coalesce(current_setting('app.quirofano_aviso', true), '');
  v_clave text := '|' || coalesce(p_unidad::text, '-') || '/' || coalesce(p_sala::text, '-') || '/'
                  || coalesce(p_fecha::text, '-') || '/' || coalesce(p_servicio_hospital::text, '-');
  v_por uuid;
begin
  if p_unidad is null then
    return;
  end if;
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    return;
  end if;
  -- Lo ya avisado en ESTA transacción: «tx|<unidad>/<sala>/<fecha>/<servicio>|…».
  if split_part(v_marca, '|', 1) is distinct from v_tx then
    v_marca := v_tx;
  end if;
  if position(v_clave in v_marca) > 0 then
    return;
  end if;
  perform set_config('app.quirofano_aviso', v_marca || v_clave, true);

  begin
    -- Quién: la persona de Piso o el jefe; si no, la del contexto de Acceso (colegiada, moderador).
    v_por := coalesce(app.personal_actual(), (select c.personal_id from app.contexto_acceso() c));
    execute 'select realtime.send($1, $2, $3, true)'
      using jsonb_build_object('sala', p_sala, 'fecha', p_fecha,
                               'servicio_hospital', p_servicio_hospital, 'por', v_por),
            'cambio', 'quirofano:' || p_unidad::text;
  exception when others then
    -- El aviso es una comodidad: la escritura ya está hecha y el sondeo la alcanza.
    raise warning 'quirofano: no se pudo avisar (%)', sqlerrm;
  end;
end $$;
revoke all on function app.quirofano_enviar(uuid, uuid, date, uuid) from public, anon, authenticated, service_role;

-- ── 2. El disparador genérico ─────────────────────────────────────────────────
create or replace function app.quirofano_avisar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_fila jsonb;
begin
  foreach v_fila in array array[case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end,
                                case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end] loop
    if v_fila is not null then
      perform app.quirofano_enviar((v_fila ->> 'unidad_id')::uuid, (v_fila ->> 'sala_id')::uuid,
                                   (v_fila ->> 'fecha')::date, (v_fila ->> 'servicio_hospital_id')::uuid);
    end if;
  end loop;
  return null;
end $$;
revoke all on function app.quirofano_avisar() from public, anon, authenticated, service_role;

create trigger quirofano after insert or update on public.solicitudes_material
  for each row execute function app.quirofano_avisar();

-- ── 3. Tema y huella de la sesión ─────────────────────────────────────────────
create or replace function app.quirofano_canal() returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  return 'quirofano:' || v_unidad::text;
end $$;
revoke all on function app.quirofano_canal() from public, anon, authenticated, service_role;
grant execute on function app.quirofano_canal() to authenticated;

-- «conteo.suma del hash del xmin» por tabla (como 0701): se mueve con toda inserción o cambio sin
-- importar el orden en que confirmen las transacciones. Rango: a lo más 62 días (un mes a la vista).
create or replace function app.quirofano_version(p_desde date, p_hasta date) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_servicio uuid := case when coalesce(app.ambito(), '') in ('jefe', 'personal') then app.servicio_id() end;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  return md5(concat_ws('|',
    v_unidad::text, p_desde::text, p_hasta::text,
    -- Material: lo del servicio de la sesión (no tiene fecha propia; es una tabla chica).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.solicitudes_material x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad)));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;

-- ── 4. Autorización del canal en Realtime ─────────────────────────────────────
-- Recibir: solo broadcast, solo el tema de la unidad de Quirófano de la sesión vigente. Emitir:
-- nadie desde el navegador (sin política de insert). Devuelve false si Realtime no está instalado.
create or replace function app.instalar_en_vivo_quirofano() returns boolean
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then
    return false;
  end if;
  execute 'drop policy if exists quirofano_unidad_recibe on realtime.messages';
  execute $p$
    create policy quirofano_unidad_recibe on realtime.messages for select to authenticated
      using (
        extension = 'broadcast'
        and (select realtime.topic()) = 'quirofano:' || (select app.unidad_quirofano())::text
      )
  $p$;
  return true;
end $$;
revoke all on function app.instalar_en_vivo_quirofano() from public, anon, authenticated, service_role;

do $$ begin perform app.instalar_en_vivo_quirofano(); end $$;
