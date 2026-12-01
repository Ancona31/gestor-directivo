-- Pruebas de mensajería: dedupe, idempotencia, catálogo cerrado de plantillas,
-- reintentos con espera creciente, tope de intentos, rescate de atorados,
-- vinculación de Telegram y permisos del rol del worker.
-- La concurrencia real (dos conexiones) está en concurrencia_mensajes.sh.
begin;

create or replace function pg_temp.debe_fallar(consulta text, motivo text) returns void
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return;
  end;
  raise exception 'Debió fallar: %', motivo;
end $$;

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a1', 'Cirugía', 'cirugia');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'medico_base', 'Dr. Prueba Uno'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'medico_base', 'Dra. Prueba Dos');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '99000001', null, null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '99000002', null, null);

-- ── Notificaciones: la misma clave_dedupe no duplica ──
do $$
declare a uuid; b uuid; c uuid;
begin
  a := app.fn_notificar('00000000-0000-0000-0000-0000000000b1', 'estancia_prolongada', 'atencion',
                        'Estancia prolongada', 'estancia:123:2026-11-28');
  b := app.fn_notificar('00000000-0000-0000-0000-0000000000b1', 'estancia_prolongada', 'atencion',
                        'Estancia prolongada (repetida)', 'estancia:123:2026-11-28');
  assert a = b, 'la misma clave devuelve la misma notificación';
  assert (select count(*) from public.notificaciones where servicio_id = '00000000-0000-0000-0000-0000000000b1') = 1, 'no se duplica';
  assert (select titulo from public.notificaciones where servicio_id = '00000000-0000-0000-0000-0000000000b1') = 'Estancia prolongada', 'no se sobrescribe';
  -- La misma clave en otro servicio es otra notificación.
  c := app.fn_notificar('00000000-0000-0000-0000-0000000000b2', 'estancia_prolongada', 'atencion',
                        'Estancia prolongada', 'estancia:123:2026-11-28');
  assert c <> a, 'dedupe por servicio';
  assert (select unidad_id from public.notificaciones where id = c) = '00000000-0000-0000-0000-0000000000a1',
    'la unidad se deriva del servicio';
end $$;

select pg_temp.debe_fallar(
  $q$select app.fn_notificar('00000000-0000-0000-0000-00000000ffff', 'x', 'info', 'X', 'k')$q$,
  'servicio inexistente');

-- ── Outbox: la misma clave_idempotencia no reencola ──
do $$
declare a uuid; b uuid;
begin
  a := app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'telegram', 'personal',
        '00000000-0000-0000-0000-0000000000c1', 'recordatorio_cierre_cirugia',
        '{"cantidad": 2, "enlace": "https://gestor.example.org/cierres"}', 'cierre:c1:2026-11-28');
  b := app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'telegram', 'personal',
        '00000000-0000-0000-0000-0000000000c1', 'recordatorio_cierre_cirugia',
        '{"cantidad": 3, "enlace": "https://gestor.example.org/cierres"}', 'cierre:c1:2026-11-28');
  assert a = b, 'la misma clave devuelve el mismo mensaje';
  assert (select count(*) from public.mensajes_salientes) = 1, 'no se reencola';
  assert (select variables ->> 'cantidad' from public.mensajes_salientes) = '2', 'no se sobrescribe';
  assert (select estado from public.mensajes_salientes) = 'pendiente';
end $$;

-- ── Catálogo cerrado de plantillas ──
select pg_temp.debe_fallar(
  $q$select app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'telegram', 'paciente',
     gen_random_uuid(), 'aviso_cirugia_paciente',
     '{"fecha": "2026-12-01", "turno": "matutino", "ayuno_desde": "22:00", "diagnostico": "S72.0"}', 'p1')$q$,
  'variable fuera de la lista (diagnóstico)');
select pg_temp.debe_fallar(
  $q$select app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'telegram', 'paciente',
     gen_random_uuid(), 'aviso_cirugia_paciente',
     '{"fecha": "2026-12-01", "turno": "matutino"}', 'p2')$q$,
  'falta una variable');
select pg_temp.debe_fallar(
  $q$select app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'telegram', 'paciente',
     gen_random_uuid(), 'aviso_cirugia_paciente',
     '{"fecha": "Fractura de cadera", "turno": "matutino", "ayuno_desde": "22:00"}', 'p3')$q$,
  'texto libre en una variable de tipo fecha');
select pg_temp.debe_fallar(
  $q$select app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'telegram', 'paciente',
     gen_random_uuid(), 'aviso_cirugia_paciente',
     '{"fecha": "2026-12-01", "turno": {"x": "y"}, "ayuno_desde": "22:00"}', 'p4')$q$,
  'objeto anidado como valor');
select pg_temp.debe_fallar(
  $q$select app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'telegram', 'personal',
     gen_random_uuid(), 'plantilla_inventada', '{}', 'p5')$q$,
  'plantilla fuera del catálogo');
select pg_temp.debe_fallar(
  $q$select app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'telegram', 'proveedor',
     gen_random_uuid(), 'confirmacion_material_proveedor',
     '{"folio": "M-1", "fecha": "2026-12-01", "turno": "matutino", "enlace": "https://gestor.example.org/p/x"}', 'p6')$q$,
  'plantilla de correo por telegram');
select pg_temp.debe_fallar(
  $q$select app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'correo', 'proveedor',
     gen_random_uuid(), 'confirmacion_material_proveedor',
     '{"folio": "M-1", "fecha": "2026-12-01", "turno": "matutino", "enlace": "http://otro.example.org"}',
     'p7', 'ventas@proveedor.example.org')$q$,
  'enlace sin https');
select pg_temp.debe_fallar(
  $q$select app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'correo', 'proveedor',
     gen_random_uuid(), 'confirmacion_material_proveedor',
     '{"folio": "M-1", "fecha": "2026-12-01", "turno": "matutino", "enlace": "https://gestor.example.org/p/x"}',
     'p8')$q$,
  'correo sin dirección');
-- Tampoco por actualización directa se cuela una variable.
select pg_temp.debe_fallar(
  $q$update public.mensajes_salientes set variables = variables || '{"nota": "x"}'$q$,
  'variable agregada por update');

-- Plantillas iniciales y armado del texto
do $$
declare t record;
begin
  assert (select count(*) from app.plantillas_mensaje()) = 5;
  assert (select array_agg(clave order by clave) from app.plantillas_mensaje()) =
    array['aviso_cirugia_paciente', 'aviso_jefe_generico', 'confirmacion_material_proveedor',
          'prueba', 'recordatorio_cierre_cirugia'];
  select * into t from app.renderizar_mensaje('aviso_cirugia_paciente',
    '{"fecha": "2026-12-01", "turno": "matutino", "ayuno_desde": "22:00"}');
  assert t.texto like 'Tu cirugía quedó programada para el 01/12/2026, turno matutino.%22:00%', t.texto;
  assert t.texto not like '%{{%', 'sin marcadores sin reemplazar';
end $$;

-- ── Toma, envío feliz y destino ──
-- Sin chat vinculado el mensaje no se entrega al worker: cuenta como intento 'sin_destino'.
do $$
begin
  assert (select count(*) from app.tomar_mensajes(10)) = 0, 'sin vínculo no se toma';
  assert (select intentos from public.mensajes_salientes) = 1;
  assert (select error from public.mensajes_salientes) = 'sin_destino';
  assert (select estado from public.mensajes_salientes) = 'pendiente';
  assert (select proximo_intento_en from public.mensajes_salientes) = now() + interval '1 minute';
end $$;

-- Vinculación de Telegram por código de un solo uso
create temp table codigos (codigo text);
insert into codigos select app.generar_codigo_vinculo_telegram('00000000-0000-0000-0000-0000000000c1');
do $$
declare cod text := (select codigo from codigos);
begin
  assert cod ~ '^[A-HJ-NP-Z2-9]{10}$', 'formato del código: ' || cod;
  assert not exists (select from privado.codigos_vinculo_telegram
                      where codigo_hash = convert_to(cod, 'UTF8')), 'no se guarda en claro';
  assert app.vincular_telegram_personal(5550001, 'NOEXISTE00') = 'codigo_invalido';
  assert app.vincular_telegram_personal(5550001, lower(cod)) = 'vinculado', 'acepta minúsculas';
  assert app.vincular_telegram_personal(5550001, cod) = 'ya_vinculado', 'reentrega del mismo /start';
  assert app.vincular_telegram_personal(5550002, cod) = 'codigo_invalido', 'un solo uso';
  assert (select personal_id from public.telegram_vinculos where chat_id = 5550001)
         = '00000000-0000-0000-0000-0000000000c1';
  assert (select servicio_id from public.telegram_vinculos where chat_id = 5550001)
         = '00000000-0000-0000-0000-0000000000b1';
  assert (select count(*) from public.telegram_entrantes where chat_id = 5550001) = 3;
end $$;

-- Un código nuevo invalida el anterior; vincular otro chat revoca el primero.
do $$
declare viejo text := app.generar_codigo_vinculo_telegram('00000000-0000-0000-0000-0000000000c2');
        nuevo text := app.generar_codigo_vinculo_telegram('00000000-0000-0000-0000-0000000000c2');
        otro text;
begin
  assert app.vincular_telegram_personal(5550003, viejo) = 'codigo_invalido', 'código reemplazado';
  assert app.vincular_telegram_personal(5550003, nuevo) = 'vinculado';
  otro := app.generar_codigo_vinculo_telegram('00000000-0000-0000-0000-0000000000c2');
  assert app.vincular_telegram_personal(5550004, otro) = 'vinculado';
  assert (select revocado_en from public.telegram_vinculos where chat_id = 5550003) is not null,
    'el chat anterior queda revocado';
  assert (select count(*) from public.telegram_vinculos
           where personal_id = '00000000-0000-0000-0000-0000000000c2' and revocado_en is null) = 1;
end $$;

-- Código caducado
do $$
declare cod text := app.generar_codigo_vinculo_telegram('00000000-0000-0000-0000-0000000000c1');
begin
  update privado.codigos_vinculo_telegram set expira_en = now() - interval '1 second'
   where codigo_hash = sha256(convert_to(cod, 'UTF8'));
  assert app.vincular_telegram_personal(5550005, cod) = 'codigo_invalido', 'caducado';
end $$;

-- Límite de intentos por chat: al sexto ni siquiera se revisa el código.
do $$
declare cod text := app.generar_codigo_vinculo_telegram('00000000-0000-0000-0000-0000000000c1');
begin
  for i in 1..4 loop
    assert app.vincular_telegram_personal(5550005, 'MALO' || i) = 'codigo_invalido';
  end loop;
  assert app.vincular_telegram_personal(5550005, cod) = 'demasiados_intentos';
  assert not exists (select from public.telegram_vinculos where chat_id = 5550005);
end $$;

-- Ya vinculado, el mensaje se toma con su chat y su texto armado.
do $$
declare t record;
begin
  update public.mensajes_salientes set proximo_intento_en = now();
  select * into t from app.tomar_mensajes(10);
  assert t.id is not null, 'se toma';
  assert t.destino = '5550001', 'destino = chat vinculado';
  assert t.texto = 'Tienes 2 cirugía(s) sin cierre. Puedes cerrarlas aquí: https://gestor.example.org/cierres', t.texto;
  assert t.intentos = 2;
  assert (select estado from public.mensajes_salientes where id = t.id) = 'enviando';
  assert (select count(*) from app.tomar_mensajes(10)) = 0, 'enviando no se vuelve a tomar';
  assert not app.marcar_enviado(t.id, gen_random_uuid()), 'otra toma no puede marcarlo';
  assert app.marcar_enviado(t.id, t.toma_id), 'envío feliz';
  assert (select estado from public.mensajes_salientes where id = t.id) = 'enviado';
  assert (select enviado_en from public.mensajes_salientes where id = t.id) is not null;
  assert not app.marcar_enviado(t.id, t.toma_id), 'no se marca dos veces';
end $$;

-- ── Reintentos con espera creciente y tope de intentos ──
do $$
declare
  m uuid := app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'correo', 'proveedor',
    gen_random_uuid(), 'confirmacion_material_proveedor',
    '{"folio": "M-7", "fecha": "2026-12-01", "turno": "vespertino", "enlace": "https://gestor.example.org/p/abc"}',
    'material:M-7', 'ventas@proveedor.example.org');
  t record;
  e public.estado_mensaje;
  esperas interval[] := array['1 minute', '2 minutes', '4 minutes', '8 minutes']::interval[];
begin
  for i in 1..4 loop
    select * into t from app.tomar_mensajes(10);
    assert t.id = m and t.intentos = i, format('intento %s', i);
    assert t.destino = 'ventas@proveedor.example.org';
    assert t.asunto = 'Confirmación de material quirúrgico';
    e := app.marcar_fallido(t.id, 'http_503', t.toma_id);
    assert e = 'pendiente', format('reintenta tras el intento %s', i);
    assert (select proximo_intento_en from public.mensajes_salientes where id = m) = now() + esperas[i],
      format('espera creciente en el intento %s', i);
    assert (select count(*) from app.tomar_mensajes(10)) = 0, 'no se toma antes de su espera';
    update public.mensajes_salientes set proximo_intento_en = now() where id = m;
  end loop;
  select * into t from app.tomar_mensajes(10);
  assert t.intentos = app.mensajes_max_intentos();
  e := app.marcar_fallido(t.id, 'http_503', t.toma_id);
  assert e = 'fallido', 'fallido definitivo al llegar al tope';
  update public.mensajes_salientes set proximo_intento_en = now() where id = m;
  assert (select count(*) from app.tomar_mensajes(10)) = 0, 'fallido no se vuelve a tomar';
  assert (select error from public.mensajes_salientes where id = m) = 'http_503';
end $$;

-- Fallo definitivo explícito (p. ej. el usuario bloqueó al bot)
do $$
declare m uuid := app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'telegram', 'personal',
    '00000000-0000-0000-0000-0000000000c1', 'prueba', '{"folio": "T-1"}', 'prueba:T-1');
  t record;
begin
  select * into t from app.tomar_mensajes(10);
  assert t.id = m;
  assert app.marcar_fallido(t.id, 'telegram_403', t.toma_id, true) = 'fallido';
end $$;

-- Rescate de atorados en 'enviando' (> 5 min) y tope también para ellos
do $$
declare m uuid := app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'telegram', 'personal',
    '00000000-0000-0000-0000-0000000000c1', 'prueba', '{"folio": "T-2"}', 'prueba:T-2');
  t record;
  vieja uuid;
begin
  select * into t from app.tomar_mensajes(10);
  vieja := t.toma_id;
  update public.mensajes_salientes set tomado_en = now() - interval '4 minutes' where id = m;
  assert (select count(*) from app.tomar_mensajes(10)) = 0, 'a los 4 min todavía no se rescata';
  update public.mensajes_salientes set tomado_en = now() - interval '6 minutes' where id = m;
  select * into t from app.tomar_mensajes(10);
  assert t.id = m and t.intentos = 2, 'rescatado a los 6 min';
  assert t.toma_id <> vieja;
  assert app.marcar_fallido(m, 'tarde', vieja) is null, 'la toma vieja ya no puede marcarlo';
  -- Agotado y atorado: no se reenvía, se marca fallido.
  update public.mensajes_salientes
     set intentos = app.mensajes_max_intentos(), tomado_en = now() - interval '6 minutes' where id = m;
  assert (select count(*) from app.tomar_mensajes(10)) = 0;
  assert (select estado from public.mensajes_salientes where id = m) = 'fallido';
end $$;

-- ── RLS y permisos ──
do $$
declare faltantes text;
begin
  select string_agg(c.relname, ', ') into faltantes
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and not (c.relrowsecurity and c.relforcerowsecurity);
  assert faltantes is null, 'Tablas sin RLS forzado: ' || faltantes;
  assert not has_function_privilege('anon', 'app.tomar_mensajes(integer)', 'execute');
  assert not has_function_privilege('authenticated', 'app.fn_encolar_mensaje(uuid, public.canal_mensaje, public.destinatario_mensaje, uuid, text, jsonb, text, text, uuid, timestamptz)', 'execute');
  assert not has_function_privilege('authenticated', 'app.generar_codigo_vinculo_telegram(uuid)', 'execute');
  assert not has_function_privilege('trabajador_mensajes', 'app.fn_encolar_mensaje(uuid, public.canal_mensaje, public.destinatario_mensaje, uuid, text, jsonb, text, text, uuid, timestamptz)', 'execute'),
    'el worker no encola';
  assert not has_function_privilege('trabajador_mensajes', 'app.generar_codigo_vinculo_telegram(uuid)', 'execute'),
    'el worker no genera códigos';
end $$;

-- El rol del worker no lee ninguna tabla directo, pero sí opera por sus funciones.
select app.fn_encolar_mensaje('00000000-0000-0000-0000-0000000000b1', 'telegram', 'personal',
  '00000000-0000-0000-0000-0000000000c1', 'prueba', '{"folio": "W-1"}', 'prueba:W-1');
-- En Supabase postgres no es superusuario: al crear el rol solo recibe ADMIN, no SET
-- (PG 16+). Se concede SET dentro de esta transacción, que termina en rollback.
grant trabajador_mensajes to current_user with set true, inherit false;
-- Desde 0015 las funciones nuevas nacen sin EXECUTE para PUBLIC (también las de pg_temp):
-- las ayudas de esta prueba se abren a los roles que la prueba suplanta.
grant execute on all functions in schema pg_temp to public;
set local role trabajador_mensajes;
select pg_temp.debe_fallar($q$select count(*) from public.mensajes_salientes$q$, 'worker lee outbox directo');
select pg_temp.debe_fallar($q$select count(*) from public.personal$q$, 'worker lee personal');
select pg_temp.debe_fallar($q$select count(*) from public.notificaciones$q$, 'worker lee notificaciones');
select pg_temp.debe_fallar($q$select count(*) from privado.codigos_vinculo_telegram$q$, 'worker lee códigos');
do $$
declare t record;
begin
  select * into t from app.tomar_mensajes(10);
  assert t.id is not null, 'el worker toma por la función';
  assert app.marcar_enviado(t.id, t.toma_id);
  perform app.registrar_entrante_telegram(5550001, 'otro', 'ignorado');
end $$;
reset role;

-- authenticated no ve nada sin políticas
grant select on public.mensajes_salientes, public.notificaciones, public.telegram_vinculos to authenticated;
set local role authenticated;
do $$
begin
  assert (select count(*) from public.mensajes_salientes) = 0;
  assert (select count(*) from public.notificaciones) = 0;
  assert (select count(*) from public.telegram_vinculos) = 0;
end $$;
reset role;

rollback;
