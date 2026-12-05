-- 0590 · «En vivo»: aviso de «algo cambió» por servicio para que el pase de visita se actualice
-- solo en todos los aparatos que lo ven (Ángel, 4 dic; docs/especificacion/origen/tiempo-real-pase.md).
--
-- El canal es solo una SEÑAL. Nunca lleva datos de pacientes: el mensaje dice «cambió algo de este
-- paciente» con ids opacos (la estancia y quién lo hizo) y la pantalla vuelve a pedir su lectura por
-- el camino de siempre (el servidor sigue siendo la única fuente; RLS intacto).
--
-- Por qué broadcast privado emitido por disparador y no postgres_changes:
--  · postgres_changes manda la fila completa (nombres, diagnósticos, notas) a cada suscriptor y
--    exige publicar las tablas clínicas en `supabase_realtime`; aquí no se publica ninguna tabla.
--  · Con `realtime.send` el contenido lo decide esta migración (solo ids) y el tema es uno por
--    servicio, `en-vivo:<servicio>`, con autorización por RLS en `realtime.messages`: solo entra
--    quien tiene sesión vigente de ESE servicio (app.servicio_id() de su sesión). Un usuario de
--    otra unidad o servicio no se puede suscribir aunque adivine el tema.
--  · Nadie puede emitir desde el navegador: no hay política de insert para la app.
--
-- 1. app.en_vivo_avisar(): disparador AFTER por renglón. `realtime.send` inserta en
--    `realtime.messages`, y Realtime solo lo reparte cuando la transacción se confirma: una escritura
--    que se deshace no avisa. Una señal por transacción y paciente. No escribe en ninguna tabla propia
--    ni toma candados (un contador por servicio se probó y chocaba al confirmar con la cadena de la
--    auditoría: abrazos mortales en la ráfaga de concurrencia_censo.sh; y un disparador diferido
--    impedía el ALTER TABLE de las pruebas). Si `realtime` no existe (Postgres pelado del CI) no hace
--    nada. Un fallo al avisar nunca tumba la escritura.
-- 2. app.en_vivo_version(): respaldo del sondeo cuando el canal cae. Una huella barata (md5) de lo
--    último que cambió en el servicio, de las mismas tablas que avisan; si cambia, la pantalla
--    vuelve a leer. Solo lectura.
-- 3. app.en_vivo_canal(): el tema del servicio de la SESIÓN (primera línea, como la huella). El
--    cliente nunca elige su servicio.
-- 4. app.instalar_en_vivo(): la política de `realtime.messages` (solo si el esquema de Realtime
--    existe). Idempotente: si Realtime se activara después de esta migración (no es el caso del
--    stack local ni del proyecto de Supabase, donde el esquema ya existe al migrar), basta con
--    `select app.instalar_en_vivo();` como postgres.

-- ── 1. Disparador ─────────────────────────────────────────────────────────────
-- tg_argv[0]: la columna que dice el paciente (estancia_id, o id en estancias).
create or replace function app.en_vivo_avisar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_fila jsonb := to_jsonb(new);
  v_servicio uuid := (v_fila ->> 'servicio_id')::uuid;
  v_estancia uuid := (v_fila ->> tg_argv[0])::uuid;
  v_tx text := txid_current()::text;
  v_marca text := coalesce(current_setting('app.en_vivo', true), '');
begin
  if v_servicio is null then
    return null;
  end if;
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    return null;
  end if;
  -- Lo ya avisado en ESTA transacción: «tx|<servicio>/<estancia>|…».
  if split_part(v_marca, '|', 1) is distinct from v_tx then
    v_marca := v_tx;
  end if;
  if position(('|' || v_servicio::text || '/' || coalesce(v_estancia::text, '-')) in v_marca) > 0 then
    return null;
  end if;
  perform set_config('app.en_vivo',
    v_marca || '|' || v_servicio::text || '/' || coalesce(v_estancia::text, '-'), true);

  -- La señal: solo ids opacos del propio servicio. Nunca nombres, diagnósticos ni notas.
  begin
    execute 'select realtime.send($1, $2, $3, true)'
      using jsonb_build_object('estancia', v_estancia, 'por', app.personal_actual()),
            'cambio', 'en-vivo:' || v_servicio::text;
  exception when others then
    -- El aviso es una comodidad: la escritura ya está hecha y el sondeo la alcanza.
    raise warning 'en_vivo: no se pudo avisar (%)', sqlerrm;
  end;
  return null;
end $$;
revoke all on function app.en_vivo_avisar() from public, anon, authenticated, service_role;

-- Lo que la tarjeta del pase enseña: pendientes y su ciclo (asignación, toma, solicitud,
-- prioritario), «Visto», el paciente (estado, grave, cama, plan), alta iniciada o diferida,
-- protocolo, laboratorios, «Sigue igual», espera de cama, valoraciones y manejo conjunto.
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('pendientes', 'estancia_id'),
      ('pendiente_asignaciones', 'estancia_id'),
      ('pendiente_tomas', 'estancia_id'),
      ('pendiente_solicitudes', 'estancia_id'),
      ('pendiente_prioridades', 'estancia_id'),
      ('pendiente_actualizaciones', 'estancia_id'),
      ('pase_vistos', 'estancia_id'),
      ('estancias', 'id'),
      ('altas_iniciadas', 'estancia_id'),
      ('altas_diferidas', 'estancia_id'),
      ('protocolo_inicios', 'estancia_id'),
      ('laboratorios', 'estancia_id'),
      ('laboratorios_personalizados', 'estancia_id'),
      ('esperas_de_cama', 'estancia_id'),
      ('valoraciones', 'estancia_id'),
      ('manejos_conjuntos', 'estancia_id')
    ) as v (tabla, columna)
  loop
    execute format(
      'create trigger en_vivo after insert or update on public.%I
         for each row execute function app.en_vivo_avisar(%L)',
      t.tabla, t.columna);
  end loop;
end $$;

-- ── 2. Tema y huella del servicio de la sesión ───────────────────────────────
create or replace function app.en_vivo_canal() returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return 'en-vivo:' || v_servicio::text;
end $$;

-- Las ventanas de un día solo acotan la lectura: lo que cambia ahora siempre cae dentro.
create or replace function app.en_vivo_version() returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_desde timestamptz := now() - interval '1 day';
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return md5(concat_ws('|',
    (select count(*) || '.' || coalesce(max(x.actualizado_en)::text, '') from public.pendientes x
      where x.servicio_id = v_servicio and (x.estado = 'abierto' or x.actualizado_en > v_desde)),
    (select count(*) || '.' || coalesce(max(x.actualizado_en)::text, '') from public.estancias x
      where x.servicio_id = v_servicio and (x.egreso_en is null or x.actualizado_en > v_desde)),
    (select count(*) || '.' || coalesce(max(coalesce(x.anulado_en, x.creado_en))::text, '')
       from public.pase_vistos x
      where x.servicio_id = v_servicio and (x.creado_en > v_desde or x.anulado_en > v_desde)),
    (select max(x.creado_en)::text from public.pendiente_actualizaciones x
      where x.servicio_id = v_servicio and x.creado_en > v_desde),
    (select max(x.actualizado_en)::text from public.pendiente_asignaciones x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.pendiente_tomas x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.pendiente_solicitudes x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.pendiente_prioridades x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.altas_iniciadas x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.altas_diferidas x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.protocolo_inicios x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.laboratorios x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.laboratorios_personalizados x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.esperas_de_cama x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.valoraciones x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.manejos_conjuntos x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde)));
end $$;

revoke all on function app.en_vivo_canal() from public, anon;
grant execute on function app.en_vivo_canal() to authenticated;
revoke all on function app.en_vivo_version() from public, anon;
grant execute on function app.en_vivo_version() to authenticated;

-- ── 3. Autorización del canal en Realtime ─────────────────────────────────────
-- Recibir: solo broadcast, solo el tema del servicio de la sesión vigente. Emitir: nadie desde el
-- navegador (sin política de insert). Devuelve false si Realtime no está instalado.
create or replace function app.instalar_en_vivo() returns boolean
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then
    return false;
  end if;
  execute 'drop policy if exists en_vivo_servicio_recibe on realtime.messages';
  execute $p$
    create policy en_vivo_servicio_recibe on realtime.messages for select to authenticated
      using (
        extension = 'broadcast'
        and (select realtime.topic()) = 'en-vivo:' || (select app.servicio_id())::text
        and (select app.ambito()) in ('jefe', 'personal')
      )
  $p$;
  return true;
end $$;
revoke all on function app.instalar_en_vivo() from public, anon, authenticated, service_role;

do $$ begin perform app.instalar_en_vivo(); end $$;
