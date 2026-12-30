-- Auditoría del núcleo clínico (0014): la autoría de quien captura sobrevive a las funciones
-- security definer; egreso y deshacer dejan rastro; un update guarda solo lo que cambió; la
-- cadena del servicio queda íntegra. Y una incapacidad abierta por paciente y tipo.
-- Como en 012, se encadena al final de cada sentencia para poder verificar dentro de la prueba.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
set constraints public.datos_propios deferred;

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

create or replace function pg_temp.ultimo(t text, r uuid) returns auditoria.cambios
language sql as $$
  select * from auditoria.cambios where tabla = t and registro_id = r order by id desc limit 1
$$;

create temp table k (nombre text primary key, id uuid not null);
grant select, insert, update on k to authenticated;
create or replace function pg_temp.k(n text) returns uuid
language sql as $$ select id from k where nombre = n $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia A', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000f1', false), ('00000000-0000-0000-0000-0000000000d1', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Prueba A');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, 'R2');
select (app.canjear_enlace(app.crear_enlace_piso('00000000-0000-0000-0000-0000000000b1'),
  '00000000-0000-0000-0000-0000000000d1', 'Celular de guardia', '10.0.0.7')).id;

-- ── Ingreso por la función security definer: la autoría es del residente ───────
-- Desde 0015 las funciones nuevas nacen sin EXECUTE para PUBLIC (también las de pg_temp):
-- las ayudas de esta prueba se abren a los roles que la prueba suplanta.
-- 0251: app.fn_egresar ya no existe; se egresa por app.fn_egresar_censo (la de la app) y se
-- devuelve la fila, como hacía la vieja.
create or replace function pg_temp.egresar(estancia uuid, tipo public.tipo_egreso) returns public.estancias
language plpgsql as $egr$
declare r public.estancias;
begin
  perform app.fn_egresar_censo(estancia, tipo,
    case when tipo <> 'defuncion' then 'propios_medios'::public.medio_egreso end,
    p_pendientes => 'no_aplican');  -- 0593: ningún egreso deja pendientes sin decidir
  select * into r from public.estancias where id = estancia;
  return r;
end $egr$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000c3');
do $$
declare
  r jsonb;
begin
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e001', p_nombre_completo => 'José Pérez',
    p_via_ingreso => 'urgencias', p_nss => '12345678903', p_agregado => '1M1956OR',
    p_diagnostico_texto => 'Fractura de cadera', p_edad_al_ingreso => 70, p_cama => '12A');
  insert into k values ('paciente', (r ->> 'paciente_id')::uuid), ('estancia', (r ->> 'estancia_id')::uuid);
end $$;
reset role;

do $$
declare p auditoria.cambios; e auditoria.cambios;
begin
  p := pg_temp.ultimo('public.pacientes', pg_temp.k('paciente'));
  e := pg_temp.ultimo('public.estancias', pg_temp.k('estancia'));
  assert p.operacion = 'I' and e.operacion = 'I', 'paciente y estancia quedan en la bitácora';
  assert p.sesion_id = '00000000-0000-0000-0000-0000000000d1' and e.sesion_id = p.sesion_id,
    'sesión del dispositivo, no la del dueño de la función';
  assert p.personal_declarado_id = '00000000-0000-0000-0000-0000000000c3'
     and e.personal_declarado_id = p.personal_declarado_id, 'personal declarado de quien ingresó';
  assert p.ambito = 'personal' and e.ambito = 'personal', 'ámbito personal, no "sistema": ' || p.ambito;
  assert p.navegador = 'Celular de guardia' and e.ip = '10.0.0.7', 'contexto de la sesión';
  assert p.servicio_id = '00000000-0000-0000-0000-0000000000b1' and e.servicio_id = p.servicio_id;
  assert p.despues ->> 'nss' = '1234567890' and e.despues ->> 'cama' = '12A', 'NSS canónico de 10 dígitos';
  assert not (p.despues ? 'nombre_busqueda') and not (p.despues ? 'version'), 'sin generada ni versión';
  assert not (e.despues ?| array['version', 'estado_desde', 'grave_desde', 'hb_ultima', 'hb_ultima_en']),
    'sin columnas de ruido: ' || (e.despues)::text;
  assert e.despues ->> 'estado' = 'recien_ingresado';
  -- El historial de estados no se audita aparte (exento): ninguna fila de esa tabla
  assert not exists (select from auditoria.cambios where tabla = 'public.estancia_estados');
end $$;

-- ── Cambio de estado: solo lo que cambió ───────────────────────────────────────
-- Desde 0250 la sesión ya no escribe la tabla directo: se escribe como dueño con la sesión del
-- dispositivo en curso (lo que importa aquí es qué guarda la bitácora y a nombre de quién).
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
update public.estancias set estado = 'listo_para_programar' where id = pg_temp.k('estancia');
update public.estancias set cama = '12A' where id = pg_temp.k('estancia');  -- sin cambio real
do $$
declare c auditoria.cambios;
begin
  c := pg_temp.ultimo('public.estancias', pg_temp.k('estancia'));
  assert c.operacion = 'U' and c.campos = array['estado'], 'solo estado: ' || c.campos::text;
  assert c.antes = jsonb_build_object('id', pg_temp.k('estancia'), 'estado', 'recien_ingresado'), c.antes::text;
  assert c.despues = jsonb_build_object('id', pg_temp.k('estancia'), 'estado', 'listo_para_programar');
  assert c.personal_declarado_id = '00000000-0000-0000-0000-0000000000c3';
  assert (select count(*) from auditoria.cambios where tabla = 'public.estancias'
            and registro_id = pg_temp.k('estancia')) = 2, 'el update sin cambios no deja fila';
end $$;

-- ── Egreso y deshacer egreso ───────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.egresar(pg_temp.k('estancia'), 'alta');
reset role;
do $$
declare c auditoria.cambios;
begin
  c := pg_temp.ultimo('public.estancias', pg_temp.k('estancia'));
  -- 0215: la hora de captura la sella el disparador en la misma escritura; 0221: también quién.
  -- 0251: se egresa por fn_egresar_censo, que guarda el medio.
  assert c.campos = array['egreso_capturado_en', 'egreso_en', 'egreso_medio', 'egreso_registrado_por', 'egreso_tipo'], 'egreso: ' || c.campos::text;
  assert c.despues ->> 'egreso_tipo' = 'alta' and c.antes -> 'egreso_tipo' = 'null'::jsonb;
  assert c.ambito = 'personal' and c.personal_declarado_id = '00000000-0000-0000-0000-0000000000c3';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select app.fn_deshacer_egreso(pg_temp.k('estancia'));
reset role;
do $$
declare c auditoria.cambios;
begin
  -- 0593: el egreso decide los pendientes y deshacerlo los reabre, lo que recalcula el estado
  -- después: se busca el cambio del egreso, no el último.
  select * into c from auditoria.cambios
   where tabla = 'public.estancias' and registro_id = pg_temp.k('estancia') and 'egreso_en' = any (campos)
   order by id desc limit 1;
  assert c.campos = array['egreso_capturado_en', 'egreso_en', 'egreso_medio', 'egreso_registrado_por', 'egreso_tipo'], 'deshacer: ' || c.campos::text;
  assert c.antes ->> 'egreso_tipo' = 'alta' and c.despues -> 'egreso_tipo' = 'null'::jsonb;
  assert c.personal_declarado_id = '00000000-0000-0000-0000-0000000000c3' and c.ambito = 'personal';
end $$;

-- Después del corte, el jefe: la bitácora lo nombra a él
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare r jsonb;
begin
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e002', p_nombre_completo => 'Ana Corte',
    p_via_ingreso => 'urgencias', p_nss => '00000000000', p_agregado => '1F1976OR',
    p_diagnostico_texto => 'Fractura', p_edad_al_ingreso => 50,
    p_ingreso_en => now() - interval '3 days');
  insert into k values ('estancia2', (r ->> 'estancia_id')::uuid);
  perform pg_temp.egresar(pg_temp.k('estancia2'), 'traslado');
end $$;
reset role;
-- Simula que el egreso fue ayer, antes del corte de hoy (como sistema, sin sesión)
select pg_temp.como(null);
alter table public.estancias disable trigger estancia_egreso_sello;
update public.estancias set egreso_en = now() - interval '1 day', egreso_capturado_en = now() - interval '1 day'
 where id = pg_temp.k('estancia2');
alter table public.estancias enable trigger estancia_egreso_sello;
update public.estancia_estados set hasta = now() - interval '1 day'
 where estancia_id = pg_temp.k('estancia2') and hasta = now();
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
-- 1376: lo registró otra persona: diciendo cuál y a propósito.
select app.fn_deshacer_egreso(pg_temp.k('estancia2'), 'Egreso capturado por error',
  (select x.egreso_capturado_en from public.estancias x where x.id = pg_temp.k('estancia2')), true);
reset role;
do $$
declare c auditoria.cambios;
begin
  c := pg_temp.ultimo('public.estancias', pg_temp.k('estancia2'));
  assert c.ambito = 'jefe' and c.personal_declarado_id = '00000000-0000-0000-0000-0000000000c1'
     and c.sesion_id = '00000000-0000-0000-0000-0000000000f1', 'el jefe deshace: ' || c.ambito;
  assert c.antes ->> 'egreso_tipo' = 'traslado';
end $$;

-- ── Cirugía e incapacidad: auditadas; una incapacidad abierta por paciente y tipo ──
-- Desde 0250 la app no las escribe directo (Quirófano aún no existe): se escriben como dueño con
-- la sesión en curso, para probar a nombre de quién quedan en la bitácora.
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare c uuid; i uuid;
begin
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
          pg_temp.k('paciente'), pg_temp.k('estancia'), 'piso') returning id into c;
  insert into k values ('cirugia', c);
  insert into public.incapacidades (unidad_id, servicio_id, paciente_id, tipo, inicio)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
          pg_temp.k('paciente'), 'riesgo_trabajo', app.fecha_merida(now()) - 10) returning id into i;
  insert into k values ('incapacidad', i);
  -- Otro tipo abierto a la vez sí se permite
  insert into public.incapacidades (unidad_id, servicio_id, paciente_id, tipo, inicio)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
          pg_temp.k('paciente'), 'enfermedad_general', app.fecha_merida(now()) - 3);
  assert pg_temp.error_de($q$insert into public.incapacidades (unidad_id, servicio_id, paciente_id, tipo, inicio)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
            pg_temp.k('paciente'), 'riesgo_trabajo', app.fecha_merida(now()))$q$) like '23505:%',
    'segunda incapacidad abierta del mismo tipo';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
update public.incapacidades set cerrada_en = now(), motivo_cierre = 'Alta laboral' where id = pg_temp.k('incapacidad');
-- Cerrada la anterior, una nueva del mismo tipo es válida (recaída o nuevo accidente)
insert into public.incapacidades (unidad_id, servicio_id, paciente_id, tipo, inicio)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
        pg_temp.k('paciente'), 'riesgo_trabajo', app.fecha_merida(now()));
do $$
declare c auditoria.cambios;
begin
  c := pg_temp.ultimo('public.cirugias', pg_temp.k('cirugia'));
  assert c.operacion = 'I' and c.personal_declarado_id = '00000000-0000-0000-0000-0000000000c3';
  assert not (c.despues ? 'version');
  c := pg_temp.ultimo('public.incapacidades', pg_temp.k('incapacidad'));
  assert c.operacion = 'U' and c.campos = array['cerrada_en', 'motivo_cierre'], c.campos::text;
  assert c.ambito = 'jefe';
  assert (select count(*) from auditoria.cambios where tabla = 'public.incapacidades') = 4;
end $$;

-- ── Nada de lo clínico quedó como "sistema", y la cadena del servicio está íntegra ──
do $$
begin
  assert not exists (select from auditoria.cambios
                      where tabla in ('public.pacientes', 'public.estancias', 'public.cirugias', 'public.incapacidades')
                        and ambito = 'sistema' and sesion_id is not null), 'autoría perdida';
  assert (select count(*) from auditoria.cambios where tabla = 'public.estancias' and ambito = 'sistema') = 1,
    'solo el movimiento de hora que hizo la prueba como superusuario';
  assert (select count(*) from auditoria.cambios where cadena_id = '00000000-0000-0000-0000-0000000000b1'
            and hash is null) = 0, 'todo encadenado';
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1') is null,
    'cadena íntegra: ' || (auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1'))::text;
end $$;

rollback;
