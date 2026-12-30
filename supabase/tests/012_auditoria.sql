-- Pruebas de la auditoría de cambios, la cadena de hashes y el registro de lecturas.
-- La cadena se encadena al confirmar; como esta prueba vive en una transacción con rollback,
-- se pide encadenar al final de cada sentencia (mismo código, otro momento).
-- La concurrencia real y el costo por escritura están en concurrencia_auditoria.sh.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
set constraints public.datos_propios deferred;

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

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;

-- Último cambio registrado de un registro
create or replace function pg_temp.ultimo(t text, r uuid) returns auditoria.cambios
language sql as $$
  select * from auditoria.cambios where tabla = t and registro_id = r order by id desc limit 1
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000000a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000f1', false), ('00000000-0000-0000-0000-0000000000f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, true from generate_series(1, 4) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, telegram_usuario) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1', 'jefe_a_tg'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000000f2', null);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, telegram_usuario) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Uno A', 'res_uno_tg'),
  ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', 'residente', 'Residente B', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', null, 'R1');

-- Dispositivos: d1 personal A · d2 personal B · d3 kiosko A
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000e7', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'medico_base', 'Base Prueba A7');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000000b1') as a;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000000d1',
  'Navegador del canje', '10.0.0.1')).id;
select (app.canjear_enlace(app.crear_enlace_piso('00000000-0000-0000-0000-0000000000b2'),
  '00000000-0000-0000-0000-0000000000d2', 'Navegador B', '10.0.0.2')).id;
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000000b1', 'kiosko'),
  '00000000-0000-0000-0000-0000000000d3', 'Tablet', '10.0.0.3')).id;

-- ── Inserciones: fila con sesión, contexto y sin columnas reservadas ───────────
do $$
declare c auditoria.cambios;
begin
  c := pg_temp.ultimo('public.personal', '00000000-0000-0000-0000-0000000000c1');
  assert c.operacion = 'I' and c.antes is null, 'inserción';
  assert c.servicio_id = '00000000-0000-0000-0000-0000000000b1' and c.unidad_id = '00000000-0000-0000-0000-0000000000a1';
  assert c.ambito = 'sistema' and c.sesion_id is null, 'hecho por la migración/superusuario';
  assert c.despues ->> 'nombre_completo' = 'Jefe Prueba A';
  assert not (c.despues ? 'telegram_usuario') and not (c.despues ? 'auth_user_id'), 'reservadas fuera';
  assert not ('telegram_usuario' = any (c.campos)) and not (c.despues ? 'actualizado_en');
  assert c.hash is not null and c.posicion is not null, 'encadenada';

  c := pg_temp.ultimo('public.servicios', '00000000-0000-0000-0000-0000000000b1');
  assert c.servicio_id = '00000000-0000-0000-0000-0000000000b1', 'servicios cuelga de su propia cadena';
  c := pg_temp.ultimo('public.unidades', '00000000-0000-0000-0000-0000000000a1');
  assert c.servicio_id is null and c.cadena_id = '00000000-0000-0000-0000-000000000000', 'unidades: cadena global';
  c := pg_temp.ultimo('public.configuracion_servicio', '00000000-0000-0000-0000-0000000000b1');
  assert c.operacion = 'I', 'configuración auditada por servicio_id';

  -- La sesión del canje: hecha por el servidor (sin usuario final)
  c := pg_temp.ultimo('public.sesiones_dispositivo', '00000000-0000-0000-0000-0000000000d1');
  assert c.operacion = 'I' and c.despues ->> 'navegador' = 'Navegador del canje';
end $$;

-- ── La computadora del piso (d1) pasa de e7 a e1: sesión, ámbito y navegador ─
-- Desde 0015 las funciones nuevas nacen sin EXECUTE para PUBLIC (también las de pg_temp):
-- las ayudas de esta prueba se abren a los roles que la prueba suplanta.
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000e7');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000e1');
reset role;
do $$
declare c auditoria.cambios;
begin
  c := pg_temp.ultimo('public.sesiones_dispositivo', '00000000-0000-0000-0000-0000000000d1');
  assert c.operacion = 'U';
  -- (ultimo_uso_en no cambia dentro de una misma transacción: now() es fijo)
  assert c.campos = array['personal_declarado_id'], c.campos::text;
  assert c.sesion_id = '00000000-0000-0000-0000-0000000000d1', 'sesión de origen';
  assert c.ambito = 'personal';
  assert c.navegador = 'Navegador del canje' and c.ip = '10.0.0.1' and c.contexto_origen = 'sesion',
    'navegador e IP del canje';
  assert c.antes ->> 'personal_declarado_id' = '00000000-0000-0000-0000-0000000000e7'
     and c.despues ->> 'personal_declarado_id' = '00000000-0000-0000-0000-0000000000e1';
  assert c.antes ? 'id' and c.despues ? 'id', 'la llave siempre va';
end $$;

-- ── Jefe A: un update guarda solo lo que cambió ────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
update public.personal set nombre_completo = 'Residente Uno A Mat' where id = '00000000-0000-0000-0000-0000000000e1';
update public.configuracion_servicio set umbrales = jsonb_set(umbrales, '{hb_minima_cirugia}', '9');
reset role;
-- Sin cambio real (servicios no lleva versión; actualizado_en no cuenta): no deja fila. Desde
-- 0250 el jefe ya no escribe servicios directo: se hace como dueño, en la misma sesión del jefe.
update public.servicios set nombre = nombre;
do $$
declare c auditoria.cambios;
begin
  c := pg_temp.ultimo('public.personal', '00000000-0000-0000-0000-0000000000e1');
  assert c.operacion = 'U' and c.campos = array['nombre_completo', 'version'], c.campos::text;
  assert (select array_agg(k order by k) from jsonb_object_keys(c.despues) k) = array['id', 'nombre_completo', 'version'],
    'solo lo cambiado más la llave: ' || c.despues::text;
  assert c.antes ->> 'nombre_completo' = 'Residente Uno A' and c.despues ->> 'nombre_completo' = 'Residente Uno A Mat';
  assert not (c.despues ? 'tipo'), 'lo que no cambió no se guarda';
  assert c.ambito = 'jefe' and c.sesion_id = '00000000-0000-0000-0000-0000000000f1';
  assert c.personal_declarado_id = '00000000-0000-0000-0000-0000000000c1', 'el jefe queda como autor';
  assert (select count(*) from auditoria.cambios
           where tabla = 'public.servicios' and registro_id = '00000000-0000-0000-0000-0000000000b1') = 1,
    'el update sin cambios no dejó fila (solo la inserción)';

  c := pg_temp.ultimo('public.configuracion_servicio', '00000000-0000-0000-0000-0000000000b1');
  assert c.campos = array['umbrales', 'version'], c.campos::text;
  assert (c.antes -> 'umbrales' ->> 'hb_minima_cirugia')::int = 10
     and (c.despues -> 'umbrales' ->> 'hb_minima_cirugia')::int = 9;
  assert c.despues ? 'servicio_id', 'llave de configuración';
end $$;

-- Cambiar solo una columna reservada: queda constancia (sube la versión) pero no su valor
update public.personal set telegram_usuario = 'otro_tg' where id = '00000000-0000-0000-0000-0000000000e1';
do $$
begin
  assert (pg_temp.ultimo('public.personal', '00000000-0000-0000-0000-0000000000e1')).campos = array['version'],
    'solo la versión';
  assert not exists (select from auditoria.cambios
                      where coalesce(antes::text, '') || coalesce(despues::text, '') ~ '(res_uno_tg|otro_tg|jefe_a_tg)'),
    'ningún usuario de Telegram en la bitácora';
end $$;

-- Columnas generadas fuera; exclusión por parámetro; activar es idempotente
insert into public.cat_procedimientos (unidad_id, servicio_id, nombre, sinonimos, region_anatomica, complejidad)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
        'Procedimiento auditado', array['sinónimo'], 'otro', 'menor');
call auditoria.activar('public.metas_tiempo', '{cie10_prefijos}');
call auditoria.activar('public.metas_tiempo', '{cie10_prefijos}');
insert into public.metas_tiempo (unidad_id, servicio_id, nombre, cie10_prefijos, horas_amarillo, horas_rojo)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
        'Meta auditada', array['S82'], 6, 12);
do $$
declare c auditoria.cambios;
begin
  select * into c from auditoria.cambios where tabla = 'public.cat_procedimientos' order by id desc limit 1;
  assert c.despues ->> 'nombre' = 'Procedimiento auditado';
  assert not (c.despues ? 'busqueda') and not (c.despues ? 'busqueda_texto'), 'sin columnas generadas';
  select * into c from auditoria.cambios where tabla = 'public.metas_tiempo' order by id desc limit 1;
  assert c.despues ->> 'nombre' = 'Meta auditada' and not (c.despues ? 'cie10_prefijos'), 'excluida por parámetro';
  assert (select count(*) from pg_trigger
           where tgrelid = 'public.metas_tiempo'::regclass and tgname = 'auditar') = 1, 'un solo disparador';
end $$;
select pg_temp.debe_fallar($q$call auditoria.activar('public.metas_tiempo', '{}', '{no_existe}')$q$,
  'llave inexistente');

-- Telegram: el vínculo se audita por persona, sin chat_id
create temp table cod as select app.generar_codigo_vinculo_telegram('00000000-0000-0000-0000-0000000000e1') as c;
select app.vincular_telegram_personal(987654321, (select c from cod));
do $$
declare c auditoria.cambios;
begin
  c := pg_temp.ultimo('public.telegram_vinculos', '00000000-0000-0000-0000-0000000000e1');
  assert c.operacion = 'I', 'vínculo auditado con la persona como registro';
  assert not (c.despues ? 'chat_id');
  assert not exists (select from auditoria.cambios
                      where coalesce(antes::text, '') || coalesce(despues::text, '') like '%987654321%'),
    'el chat_id no aparece';
  -- Ningún hash de token ni correo en la bitácora
  assert not exists (select from auditoria.cambios
                      where coalesce(antes, '{}') ?| array['token_hash', 'codigo_hash', 'correo_destino', 'variables']
                         or coalesce(despues, '{}') ?| array['token_hash', 'codigo_hash', 'correo_destino', 'variables']);
end $$;

-- Borrado (solo posible para el servidor) deja la fila completa en "antes"
insert into public.cat_servicios_interconsulta (id, unidad_id, servicio_id, nombre) values
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'Para borrar');
delete from public.cat_servicios_interconsulta where id = '00000000-0000-0000-0000-00000000aa01';
do $$
declare c auditoria.cambios;
begin
  c := pg_temp.ultimo('public.cat_servicios_interconsulta', '00000000-0000-0000-0000-00000000aa01');
  assert c.operacion = 'D' and c.antes ->> 'nombre' = 'Para borrar' and c.despues is null;
end $$;

-- ── Contrato de navegador e IP (orden de 0015) ─────────────────────────────────
-- 1) set_config del servidor · 2) cabeceras propias x-dispositivo-* que reenvía el servidor ·
-- 3) lo guardado al canjear · 4) cabeceras genéricas (en Supabase real son las del servidor de
-- Next: "node" y su IP, por eso van al final).
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select set_config('app.navegador', 'Navegador fijado por el servidor', true),
       set_config('app.ip', '203.0.113.7', true);
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000c1');
select set_config('app.navegador', '', true), set_config('app.ip', '', true),
       set_config('request.headers', '{"user-agent": "node", "x-forwarded-for": "172.18.0.1",
         "x-dispositivo-navegador": "Navegador reenviado", "x-dispositivo-ip": "198.51.100.9"}', true);
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000e1');
select set_config('request.headers', '{"user-agent": "node", "x-forwarded-for": "172.18.0.1, 10.1.1.1"}', true);
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000c1');
select set_config('request.headers', '{"x-dispositivo-navegador": "Navegador reenviado", "x-dispositivo-ip": "no es una ip"}', true);
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000e1');
select set_config('request.headers', '', true);
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000c1');
-- El jefe no tiene sesión de dispositivo: solo le quedan las cabeceras genéricas
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
select set_config('request.headers', '{"user-agent": "Navegador del jefe", "x-forwarded-for": "192.0.2.44"}', true);
-- Por la función de la ficha (1336) queda igual que directo.
select app.fn_editar_persona('00000000-0000-0000-0000-0000000000e1', 'nombre_completo', 'Residente Uno A Vesp');
select set_config('request.headers', '', true);
reset role;
do $$
declare
  r record;
  j auditoria.cambios;
begin
  select array_agg(navegador order by id) as nav, array_agg(host(ip) order by id) as ip,
         array_agg(contexto_origen order by id) as origen into r
    from (select * from auditoria.cambios
           where tabla = 'public.sesiones_dispositivo' and registro_id = '00000000-0000-0000-0000-0000000000d1'
           order by id desc limit 5) x;
  assert r.origen = array['servidor', 'cabeceras_app', 'sesion', 'cabeceras_app', 'sesion'], r.origen::text;
  assert r.nav = array['Navegador fijado por el servidor', 'Navegador reenviado', 'Navegador del canje',
                       'Navegador reenviado', 'Navegador del canje'], r.nav::text;
  assert r.ip = array['203.0.113.7', '198.51.100.9', '10.0.0.1', '10.0.0.1', '10.0.0.1'],
    'las cabeceras genéricas no tapan el canje; una IP inválida cae a la de la sesión: ' || r.ip::text;

  j := pg_temp.ultimo('public.personal', '00000000-0000-0000-0000-0000000000e1');
  assert j.ambito = 'jefe' and j.contexto_origen = 'cabeceras', j.contexto_origen;
  assert j.navegador = 'Navegador del jefe' and j.ip = '192.0.2.44';
end $$;

-- ── Lecturas sensibles ─────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select app.registrar_lectura('carpeta_legal', '00000000-0000-0000-0000-00000000bb01', 'ver');
select pg_temp.debe_fallar(
  $q$select app.registrar_lectura('carpeta_legal', '00000000-0000-0000-0000-00000000bb01', 'borrar')$q$,
  'acción fuera del catálogo');
select pg_temp.debe_fallar(
  $q$select app.registrar_lectura('Carpeta Legal!', '00000000-0000-0000-0000-00000000bb01', 'ver')$q$,
  'tipo de objeto con formato inválido');
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
select app.registrar_lectura('snapshot', '00000000-0000-0000-0000-00000000bb02', 'reimprimir');
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
select pg_temp.entrar_alguien_al_piso();
select app.registrar_lectura('snapshot', '00000000-0000-0000-0000-00000000bb03', 'exportar');
select pg_temp.como(null);
select pg_temp.debe_fallar(
  $q$select app.registrar_lectura('snapshot', '00000000-0000-0000-0000-00000000bb02', 'ver')$q$,
  'lectura sin sesión');
select pg_temp.como('00000000-0000-0000-0000-0000000000d4'); -- anónimo que nunca canjeó
select pg_temp.debe_fallar(
  $q$select app.registrar_lectura('snapshot', '00000000-0000-0000-0000-00000000bb02', 'ver')$q$,
  'lectura de anónimo sin canje');
reset role;
do $$
declare l auditoria.lecturas;
begin
  select * into l from auditoria.lecturas where objeto_id = '00000000-0000-0000-0000-00000000bb01';
  assert l.accion = 'ver' and l.ambito = 'personal' and l.sesion_id = '00000000-0000-0000-0000-0000000000d1';
  assert l.personal_declarado_id = '00000000-0000-0000-0000-0000000000c1', 'nombre declarado al leer';
  assert l.servicio_id = '00000000-0000-0000-0000-0000000000b1' and l.navegador = 'Navegador del canje';
  select * into l from auditoria.lecturas where objeto_id = '00000000-0000-0000-0000-00000000bb02';
  assert l.ambito = 'jefe' and l.personal_declarado_id = '00000000-0000-0000-0000-0000000000c1';
end $$;

-- ── Lectura de la bitácora: solo el jefe, solo su servicio ─────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  assert (select count(*) from app.historial_de('personal', '00000000-0000-0000-0000-0000000000e1')) = 4,
    'línea de tiempo de e1: alta, nombre, versión y nombre de nuevo';
  assert (select array_agg(distinct personal_nombre) from app.historial_de('public.personal', '00000000-0000-0000-0000-0000000000e1')
           where operacion = 'U' and 'nombre_completo' = any (campos)) = array['Jefe Prueba A'], 'con nombre del autor';
  assert (select count(*) from app.historial_de('personal', '00000000-0000-0000-0000-0000000000e4')) = 0,
    'historial de B: vacío';
  assert (select count(*) from app.cambios_del_servicio()) > 0;
  assert not exists (select from app.cambios_del_servicio(limite => 1000)
                      where registro_id in ('00000000-0000-0000-0000-0000000000e4',
                                            '00000000-0000-0000-0000-0000000000c2',
                                            '00000000-0000-0000-0000-0000000000d2')), 'nada de B';
  assert (select count(*) from app.lecturas_del_servicio()) = 2, 'lecturas de A';
  assert pg_temp.error_de($q$select * from auditoria.cambios$q$) like '42501:%', 'esquema auditoria cerrado';
  assert pg_temp.error_de($q$select auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1')$q$) like '42501:%';
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000f2');
do $$
begin
  assert (select count(*) from app.historial_de('personal', '00000000-0000-0000-0000-0000000000e1')) = 0,
    'jefe B no ve la línea de tiempo de A';
  assert not exists (select from app.cambios_del_servicio(limite => 1000)
                      where registro_id in ('00000000-0000-0000-0000-0000000000e1',
                                            '00000000-0000-0000-0000-0000000000c1',
                                            '00000000-0000-0000-0000-0000000000d1')), 'jefe B no ve A';
  assert (select array_agg(objeto_id) from app.lecturas_del_servicio())
       = array['00000000-0000-0000-0000-00000000bb03'::uuid], 'lecturas solo de B';
end $$;

-- Dispositivos (de A o B), kiosko y sin sesión: nada
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.debe_fallar($q$select * from app.historial_de('personal', '00000000-0000-0000-0000-0000000000e1')$q$,
  'dispositivo lee historial');
select pg_temp.debe_fallar($q$select * from app.cambios_del_servicio()$q$, 'dispositivo lee cambios');
select pg_temp.debe_fallar($q$select * from app.lecturas_del_servicio()$q$, 'dispositivo lee lecturas');
select pg_temp.como('00000000-0000-0000-0000-0000000000d3');
select pg_temp.debe_fallar($q$select * from app.cambios_del_servicio()$q$, 'kiosko lee cambios');
select pg_temp.como(null);
select pg_temp.debe_fallar($q$select * from app.cambios_del_servicio()$q$, 'sin sesión lee cambios');
reset role;
set local role anon;
select pg_temp.debe_fallar($q$select * from app.cambios_del_servicio()$q$, 'anon lee cambios');
select pg_temp.debe_fallar($q$select app.registrar_lectura('x', gen_random_uuid(), 'ver')$q$, 'anon registra');
reset role;

-- ── Inmutable: ni el servidor ni el superusuario la modifican ──────────────────
set local role service_role;
select pg_temp.debe_fallar($q$update auditoria.cambios set ambito = 'x'$q$, 'service_role edita bitácora');
select pg_temp.debe_fallar($q$delete from auditoria.cambios$q$, 'service_role borra bitácora');
select pg_temp.debe_fallar($q$insert into auditoria.cambios (cadena_id, tabla, operacion, campos, contexto_origen)
  values (gen_random_uuid(), 'x', 'I', '{}', 'x')$q$, 'service_role inserta a mano');
do $$
begin
  assert (auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1')) is null,
    'service_role sí verifica';
end $$;
reset role;
select pg_temp.debe_fallar($q$update auditoria.cambios set ambito = 'x'$q$, 'superusuario edita bitácora');
select pg_temp.debe_fallar($q$update auditoria.cambios set hash = null, posicion = null where id = (select max(id) from auditoria.cambios)$q$,
  'des-encadenar una fila');
select pg_temp.debe_fallar($q$delete from auditoria.cambios$q$, 'superusuario borra bitácora');
select pg_temp.debe_fallar($q$truncate auditoria.cambios$q$, 'truncate de la bitácora');
select pg_temp.debe_fallar($q$update auditoria.lecturas set accion = 'exportar'$q$, 'editar lecturas');
select pg_temp.debe_fallar($q$delete from auditoria.lecturas$q$, 'borrar lecturas');
select pg_temp.debe_fallar($q$truncate auditoria.lecturas$q$, 'truncate de lecturas');
select pg_temp.debe_fallar($q$update auditoria.cadenas set ultimo_hash = null$q$, 'mover la cabeza');
select pg_temp.debe_fallar($q$delete from auditoria.cadenas$q$, 'borrar la cabeza');

-- ── Cadena: íntegra, contigua, y alterarla se detecta ──────────────────────────
do $$
declare n bigint;
begin
  select count(*) into n from auditoria.cambios where cadena_id = '00000000-0000-0000-0000-0000000000b1';
  assert n > 10, 'suficientes filas en A';
  assert (select array_agg(posicion order by posicion) from auditoria.cambios
           where cadena_id = '00000000-0000-0000-0000-0000000000b1')
       = (select array_agg(g) from generate_series(1, n) g), 'posiciones 1..n sin huecos';
  assert (select posicion from auditoria.cadenas where cadena_id = '00000000-0000-0000-0000-0000000000b1') = n;
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1') is null, 'A íntegra';
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b2') is null, 'B íntegra';
  -- La global la comparten todas las pruebas y guiones: aquí solo el tramo de esta prueba
  -- (y su enlace con la fila anterior). La cadena completa la vigila 999_guardas_globales.sql.
  assert auditoria.verificar_cadena(null, now()) is null, 'global íntegra (tramo de esta prueba)';
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1',
           now() - interval '1 hour', now() + interval '1 hour') is null, 'por rango';
end $$;

create temp table blanco as
  select (select id from auditoria.cambios where cadena_id = '00000000-0000-0000-0000-0000000000b1' and posicion = 5) as medio,
         (select max(id) from auditoria.cambios where cadena_id = '00000000-0000-0000-0000-0000000000b1') as ultimo;

-- 1) Alterar el contenido de una fila sembrada (saltando disparadores, como superusuario)
savepoint alterar;
set local session_replication_role = replica;
update auditoria.cambios set despues = jsonb_build_object('nombre_completo', 'Otro')
 where id = (select medio from blanco);
set local session_replication_role = origin;
do $$
declare r auditoria.ruptura := auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1');
begin
  assert r.id = (select medio from blanco) and r.motivo = 'contenido_alterado', r::text;
  assert r.posicion = 5;
end $$;
rollback to savepoint alterar;

-- 2) Alterar y recalcular su hash: rompe el enlace con la siguiente
savepoint recalcular;
set local session_replication_role = replica;
update auditoria.cambios set despues = jsonb_build_object('x', 1) where id = (select medio from blanco);
update auditoria.cambios c set hash = auditoria.hash_fila(c) where id = (select medio from blanco);
set local session_replication_role = origin;
do $$
declare r auditoria.ruptura := auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1');
begin
  assert r.posicion = 6 and r.motivo = 'enlace_roto', r::text;
end $$;
rollback to savepoint recalcular;

-- 3) Borrar una fila de en medio
savepoint borrar_medio;
set local session_replication_role = replica;
delete from auditoria.cambios where id = (select medio from blanco);
set local session_replication_role = origin;
do $$
declare r auditoria.ruptura := auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1');
begin
  assert r.posicion = 6 and r.motivo = 'hueco', r::text;
end $$;
rollback to savepoint borrar_medio;

-- 4) Borrar la última (la cabeza la delata)
savepoint borrar_cola;
set local session_replication_role = replica;
delete from auditoria.cambios where id = (select ultimo from blanco);
set local session_replication_role = origin;
do $$
declare r auditoria.ruptura := auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1');
begin
  assert r.motivo = 'cola_alterada', r::text;
end $$;
rollback to savepoint borrar_cola;

do $$
begin
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1') is null, 'íntegra tras revertir';
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b2') is null, 'B nunca se afectó';
end $$;

rollback;
