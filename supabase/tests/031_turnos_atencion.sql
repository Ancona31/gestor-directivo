-- Pruebas de 0031 (turnos de atención): configuración validada, numeración del día, cupo,
-- horario, doble envío, válvula del jefe marcada y RLS (solo el jefe lee; nadie inserta directo).
-- La concurrencia (50 tomas simultáneas) está en concurrencia_turnos.sh.
begin;
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;

-- ── Validación de la configuración ─────────────────────────────────────────────
do $$
begin
  assert app.turnos_atencion_validos('{}');
  assert app.turnos_atencion_validos('{"dias":[1,2,3,4,5],"abre":"08:00","cierra":"12:30","cupo":20}');
  assert not app.turnos_atencion_validos('{"dias":[],"abre":"08:00","cierra":"12:00","cupo":20}'), 'sin días';
  assert not app.turnos_atencion_validos('{"dias":[1,1],"abre":"08:00","cierra":"12:00","cupo":20}'), 'día repetido';
  assert not app.turnos_atencion_validos('{"dias":[0],"abre":"08:00","cierra":"12:00","cupo":20}'), 'día 0';
  assert not app.turnos_atencion_validos('{"dias":[1],"abre":"12:00","cierra":"08:00","cupo":20}'), 'cierra antes';
  assert not app.turnos_atencion_validos('{"dias":[1],"abre":"8:00","cierra":"12:00","cupo":20}'), 'hora sin cero';
  assert not app.turnos_atencion_validos('{"dias":[1],"abre":"08:00","cierra":"12:00","cupo":0}'), 'cupo 0';
  assert not app.turnos_atencion_validos('{"dias":[1],"abre":"08:00","cierra":"12:00","cupo":2.5}'), 'cupo decimal';
  assert not app.turnos_atencion_validos('{"dias":[1],"abre":"08:00","cierra":"12:00"}'), 'falta cupo';
  assert not app.turnos_atencion_validos('{"dias":[1],"abre":"08:00","cierra":"12:00","cupo":5,"x":1}'), 'clave extra';
  -- "24:00" como cierre: hasta el fin del día (0176, entrevista 4). Cruzar la medianoche, no.
  assert app.turnos_atencion_validos('{"dias":[1],"abre":"20:00","cierra":"24:00","cupo":5}'), 'cierre 24:00';
  assert app.turnos_atencion_validos('{"dias":[1],"abre":"00:00","cierra":"24:00","cupo":5}'), 'todo el día';
  assert not app.turnos_atencion_validos('{"dias":[1],"abre":"24:00","cierra":"24:00","cupo":5}'), 'abre 24:00';
  assert not app.turnos_atencion_validos('{"dias":[1],"abre":"08:00","cierra":"24:30","cupo":5}'), '24:30';
  assert not app.turnos_atencion_validos('{"dias":[1],"abre":"22:00","cierra":"02:00","cupo":5}'), 'cruza medianoche';
  -- Lo que compara app.tomar_turno (ahora::time < cierre::time): de 23:59:00 a 23:59:59 ya cabe
  -- con 24:00 y no con 23:59; pasada la medianoche es otro día (00:00:00 ≥ 00:00 abre).
  assert time '23:59:00' < '24:00'::time and time '23:59:59.999' < '24:00'::time;
  assert not (time '23:59:30' < '23:59'::time), 'con 23:59 ese minuto quedaba sin cubrir';
  assert time '00:00:00' >= '00:00'::time and not (time '00:00:30' >= '20:00'::time),
    'tras la medianoche un horario de 20:00 a 24:00 ya no está abierto';
end $$;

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
  ('00000000-0000-0000-0000-0000000000f1', false), ('00000000-0000-0000-0000-0000000000f2', false),
  ('00000000-0000-0000-0000-0000000000d1', true), ('00000000-0000-0000-0000-0000000000d2', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000000f2');
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, revocado_en) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-0000000000a1', 'kiosko', sha256('kiosko-031'::bytea), now()),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-0000000000a1', 'personal', sha256('personal-031'::bytea), now());
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-0000000000a1', 'kiosko', '00000000-0000-0000-0000-0000000000e1'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-0000000000a1', 'personal', '00000000-0000-0000-0000-0000000000e2');

-- La toma del turno del paciente, como la hace el servidor (app.tomar_turno, sin permiso para la app).
create function pg_temp.turno(nss text, curp text, nombre text, motivo public.motivo_turno, canal public.canal_turno)
returns public.turnos language sql security definer set search_path = pg_catalog, public as $$
  select app.tomar_turno('00000000-0000-0000-0000-0000000000b1', nss, curp, nombre, motivo, canal, false) $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

-- CURP de prueba con forma válida (app.curp_valida) y NSS de 10 dígitos
create temp table c (curp text);
insert into c select 'PEPE800101HYNRRR0' || app.digito_verificador_curp('PEPE800101HYNRRR0');
grant select on c to authenticated;

-- ── Sin configurar: el paciente no toma turno; el jefe sí (marcado) ─────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert pg_temp.error_de(format($q$select pg_temp.turno('1234567890', %L, 'Paciente Uno', 'duda', 'tablet')$q$,
           (select curp from c))) = 'GT001', 'sin configuración = fuera de horario';
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":2}'
 where servicio_id = '00000000-0000-0000-0000-0000000000b1';
do $$
begin
  assert pg_temp.error_de($q$update public.configuracion_servicio set turnos_atencion = '{"dias":[1],"abre":"9","cierra":"10","cupo":1}'$q$) = '23514',
    'configuración inválida rechazada';
end $$;

-- ── Paciente: numeración, doble envío, cupo ──────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare
  n1 integer; n2 integer; n3 integer;
begin
  select numero into n1 from pg_temp.turno('1234567890', (select curp from c), 'Paciente Uno', 'fecha_cirugia', 'qr');
  select numero into n2 from pg_temp.turno('12345678903', (select curp from c), 'Paciente Uno', 'fecha_cirugia', 'qr');
  assert n1 = 1 and n2 = 1, format('doble envío devuelve el mismo número (%s, %s)', n1, n2);
  select numero into n3 from pg_temp.turno('2234567890', (select curp from c), 'Paciente Dos', 'conflicto', 'tablet');
  assert n3 = 2, 'segundo turno: 2';
  assert pg_temp.error_de(format($q$select pg_temp.turno('3234567890', %L, 'Paciente Tres', 'otro', 'qr')$q$,
           (select curp from c))) = 'GT002', 'cupo lleno';
  assert pg_temp.error_de($q$select pg_temp.turno('4234567890', 'NO-ES-CURP', 'Curp Mala', 'otro', 'qr')$q$) = '22023',
    'CURP inválida';
  -- Un equipo sin persona (1460) no toma turnos por su cuenta, ni los ve ni puede insertarlos
  assert pg_temp.error_de(format($q$select app.fn_tomar_turno('4234567890', %L, 'Sin Persona', 'otro', 'tablet')$q$,
           (select curp from c))) = '42501', 'equipo sin persona';
  assert (select count(*) from public.turnos) = 0, 'kiosko no lee turnos';
  assert pg_temp.error_de($q$insert into public.turnos (unidad_id, servicio_id, jornada_id, numero, nombre, motivo, canal)
           values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
                   gen_random_uuid(), 99, 'Directo', 'otro', 'qr')$q$) = '42501', 'insert directo';
end $$;

-- Un dispositivo de personal tampoco
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_tomar_turno('5234567890', %L, 'Paciente', 'otro', 'qr')$q$,
           (select curp from c))) = '42501';
  assert pg_temp.error_de($q$select app.fn_turno_jefe('Paciente', 'otro')$q$) = '42501';
end $$;

-- ── Válvula del jefe: entra fuera de cupo y queda marcado ──────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
declare t public.turnos;
begin
  t := app.fn_turno_jefe('Paciente Urgente', 'conflicto');
  assert t.numero = 3 and t.fuera_de_cupo and t.canal = 'jefe', 'válvula: número 3, marcado';
  assert (select count(*) from public.turnos) = 3, 'el jefe ve los turnos';
  assert (select string_agg(numero::text, ',' order by numero) from public.turnos) = '1,2,3';
  -- 0250: los turnos no se cierran ni se llaman por la tabla (la app aún no tiene esa pantalla;
  -- cuando la tenga, irá por función).
  assert pg_temp.error_de($q$update public.turnos set cerrado_en = now() where numero = 1$q$) = '42501',
    'cerrar directo';
  assert pg_temp.error_de($q$delete from public.turnos$q$) = '42501', 'sin delete';
end $$;

-- Fuera de horario (hoy no es día de atención): el paciente no, el jefe sí y marcado
update public.configuracion_servicio
   set turnos_atencion = jsonb_build_object('dias', jsonb_build_array(
         case extract(isodow from app.fecha_merida(now()))::integer when 1 then 2 else 1 end),
         'abre', '08:00', 'cierra', '12:00', 'cupo', 50)
 where servicio_id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert pg_temp.error_de(format($q$select pg_temp.turno('6234567890', %L, 'Paciente Seis', 'duda', 'qr')$q$,
           (select curp from c))) = 'GT001', 'día sin atención';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
declare t public.turnos;
begin
  t := app.fn_turno_jefe('Paciente Siete', 'duda', '7234567890');
  assert t.numero = 4 and t.fuera_de_cupo, 'fuera de horario por la válvula';
end $$;

-- Otro servicio no ve nada
select pg_temp.como('00000000-0000-0000-0000-0000000000f2');
do $$
begin
  assert (select count(*) from public.turnos) = 0 and (select count(*) from public.turnos_jornadas) = 0;
end $$;

reset role;
do $$
begin
  assert exists (select from auditoria.cambios where tabla = 'public.turnos' and operacion = 'I' and ambito = 'jefe');
  assert exists (select from auditoria.cambios where tabla = 'public.turnos' and operacion = 'I' and ambito = 'sistema');
  -- Mover el contador no deja fila de bitácora
  assert not exists (select from auditoria.cambios where tabla = 'public.turnos_jornadas' and operacion = 'U');
end $$;

rollback;
