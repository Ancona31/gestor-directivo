-- 1557 · Con qué se pinta una pantalla de Quirófano, y que oiga todo lo que lee. Dos hospitales.
begin;
\ir lib/dos_hospitales.sql
create function pg_temp.pinta() returns text language plpgsql as $$
declare v text; d date := current_date;
begin
  v := app.huella_de_quirofano(d, d + 6);
  -- El sello y no el cursor entero: otra prueba puede confirmar algo entre las dos consultas.
  return case when split_part(v, '.', 1) = split_part(app.cambios_desde(null) ->> 'cursor', '.', 1) then 'cursor' when v = app.quirofano_version(d, d + 6) then 'huella' else 'otra cosa: ' || v end;
exception when insufficient_privilege then return 'no entra';
end $$;
grant execute on all functions in schema pg_temp to authenticated;
-- «quirofano» se enciende para todo el hospital; «piso», por servicio. El «a» queda con los dos; el «e», del mismo hospital, y el «b», del otro, solo con Quirófano.
-- Nacen encendidos (1574): aquí se parte de apagado.
delete from privado.lectura_por_cambios;
do $$ begin perform app.leer_por_cambios(pg_temp.id_de('a'), 'quirofano', true), app.leer_por_cambios(pg_temp.id_de('a'), 'piso', true), app.leer_por_cambios(pg_temp.id_de('b'), 'quirofano', true); end $$;
-- Las dos cosas a la vez, en cada servicio de los dos hospitales: se mueve un paciente con cirugía abierta y se asigna un pendiente.
do $$
declare h text; v text; de uuid; a uuid;
begin
  foreach h in array array['a', 'b', 'e'] loop
    de := pg_temp.id_de(h); a := pg_temp.id_de(h, 5);
    assert exists (select from public.cirugias where servicio_id = de and estancia_id = de and cerrada_en is null and estado <> 'cancelada'), h || ': la siembra tiene una cirugía abierta';
    delete from privado.registro_cambios;
    update public.estancias set cama = 'Z-9' where id = de;
    update public.pendiente_asignaciones set retirada_en = now(), retirada_por = a where servicio_id = de and retirada_en is null;
    perform pg_temp.agregar(h, 'pendiente_asignaciones', jsonb_build_object('id', 71, 'clave_idempotencia', gen_random_uuid(), 'asignada_a', a, 'retirada_en', null, 'retirada_por', null));
    select string_agg(distinct clase, ' ' order by clase) into v from privado.registro_cambios where servicio_id = de and clase in ('paciente', 'operado', 'asignado');
    assert v = 'asignado operado paciente', format('%s: las dos a la vez: %s', h, v);
    select string_agg(distinct servicio_id::text, ' ') into v from privado.registro_cambios where servicio_id <> de;
    assert v is null, format('%s: no se anota en otro servicio: %s', h, v);
  end loop;
end $$;

set local role authenticated;
do $$
declare h text; q text; d date := current_date;
begin
  foreach q in array array['jefe', 'suplente', 'residente', 'medico_base', 'colegiada'] loop
    foreach h in array array['a', 'b', 'e'] loop
      perform pg_temp.entrar(h, q);
      -- La colegiada entra por su servicio anfitrión; el «e» no lo es.
      assert pg_temp.pinta() = case when h = 'a' then 'cursor' when h = 'e' and q = 'colegiada' then 'no entra' else 'huella' end, format('%s de %s: %s', q, h, pg_temp.pinta());
    end loop;
  end loop;
  -- Un rango que no vale se rechaza igual que antes, no se contesta con el cursor.
  perform pg_temp.entrar('a', 'jefe');
  begin perform app.huella_de_quirofano(d, d - 1); assert false, 'rango al revés'; exception when assert_failure then raise; when others then null; end;
  begin perform app.huella_de_quirofano(d, d + 400); assert false, 'rango de más'; exception when assert_failure then raise; when others then null; end;
  perform pg_temp.entrar('a', 'proveedor');
  assert pg_temp.pinta() = 'no entra', 'proveedor: ' || pg_temp.pinta();
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true);
  assert pg_temp.pinta() = 'no entra', 'sin sesión';
end $$;
reset role;
do $$
begin
  -- Solo «piso»: la de siempre. Con los dos y en pausa, también.
  perform app.leer_por_cambios(pg_temp.id_de('b'), 'quirofano', false), app.leer_por_cambios(pg_temp.id_de('b'), 'piso', true), pg_temp.entrar('b', 'jefe');
  assert pg_temp.pinta() = 'huella', 'solo piso: ' || pg_temp.pinta();
  perform app.pausar_registro(pg_temp.id_de('a')), pg_temp.entrar('a', 'jefe');
  assert pg_temp.pinta() = 'huella', 'en pausa: ' || pg_temp.pinta();
  assert not has_function_privilege('anon', 'app.huella_de_quirofano(date, date)', 'execute') and not has_function_privilege('service_role', 'app.huella_de_quirofano(date, date)', 'execute');
end $$;

-- Lo que lee cada pantalla contra lo que oye. `clases`: las mismas de CLASES_DE en src/lib/en-vivo/por-cambios.ts (lo compara por-cambios.test.ts).
create temp table pantallas(pantalla text, clases text[], funciones text[], tablas text[]);
insert into pantallas values
  ('miServicio+cirujanos', '{cirugia,sala,junta,paciente,pendiente,estudio,material,guardia,ajuste,atencion,persona}', '{tablero_servicio,ms_semana,ms_mes,ms_cola,ms_renglones,cola_suspendidas,urgencias_de_la_guardia,sin_cierre_registrado,publicaciones_rango,cola_piso,fechas_vistas,material_usado_pendiente,cirugias_sin_codigo,estados_material}', '{cirugias,estancias,programaciones_quirofano,salidas_operado,impresos_quirofano}'),
  -- La franja de quien modera: pacientes de todos los servicios. `cirugia`, `sala` y `junta` releen la pantalla entera; `operado`, solo la franja.
  -- Solo clases de todo el hospital: `paciente` no basta, porque nada más llega del propio servicio.
  ('franja de Mi servicio', '{cirugia,operado,sala,junta}', '{mesa_oficial}', '{}'),
  ('mesa', '{cirugia,operado,sala,junta,paciente,pendiente,estudio,material,persona,guardia,tratante,ajuste,aviso}', '{mesa_semana,mesa_mes,mesa_cirugias,mesa_cola,mesa_bandeja,mesa_compromisos,mesa_presentes,mesa_avisos,mesa_oficial,estado_colegiada}', '{programaciones_quirofano}'),
  -- La persona de la colegiada solo oye lo de todo el hospital y lo suyo.
  ('mesa de la colegiada', '{cirugia,operado,sala,junta,aviso}', '{mesa_semana,mesa_mes,mesa_cirugias,mesa_cola,mesa_bandeja,mesa_compromisos,mesa_presentes,mesa_avisos,mesa_oficial,estado_colegiada}', '{programaciones_quirofano}'),
  ('oficial', '{cirugia,operado,sala,junta,paciente}', '{mesa_oficial}', '{}'),
  ('configuracionQuirofano', '{sala,junta,cirugia,operado,ajuste}', '{configuracion_quirofano,uso_servicio_hospital,mesa_configuracion,mesa_configuracion_salas,festivos_de,directorio_colegiada,actas_colegiada,estado_colegiada}', '{festivos}'),
  ('ciclo', '{junta,cirugia,sala}', '{estado_colegiada}', '{}');
-- Sin clase propia, a propósito: en Mi servicio, las iniciales y la edad del paciente de otro servicio en un espacio prestado (app.ms_prestamo_json).
-- Solo quedan de antes si corrigen su nombre o su edad con la pantalla abierta; releerla entera por cada paciente del hospital cuesta más.
-- Lo que ninguna tiene que oír, con su razón.
create temp table aparte(tabla text, razon text);
insert into aparte values
  ('servicios', 'su nombre y su encendido no cambian con la pantalla abierta'), ('servicio_de_tarea', 'solo la usan las tareas programadas'),
  ('actividad_sesiones', 'quién eres'), ('colegiada_anfitrion', 'quién eres'),
  ('cat_cie9', 'catálogo nacional, fijo'), ('cat_diagnosticos', 'catálogo nacional, fijo'),
  ('programacion_cambios', 'historia: se escribe junto con programaciones_quirofano, que sí se anota'),
  ('codigos_acceso', 'los accesos se releen al tocarlos; hoy tampoco avisan'), ('envios_codigo', 'los accesos se releen al tocarlos; hoy tampoco avisan'), ('pines', 'los accesos se releen al tocarlos; hoy tampoco avisan'), ('telefonos_personal', 'los accesos se releen al tocarlos; hoy tampoco avisan');
-- Las que no enseñan personas ni guardias solo pasan por estas para saber quién es el que mira: eso lo vigila la sesión, no la pantalla.
create temp table de_la_sesion(tabla text);
insert into de_la_sesion select unnest('{ausentismos,medicos_base,residentes,rotaciones_residente,proveedores_miembros,segundo_factor_sesiones,sesiones_dispositivo,suplencias_jefatura,guardias,guardia_asignaciones,guardia_rotaciones,suplencias_guardia,configuracion_servicio,unidades}'::text[]);

create temp table fn as
select p.oid, n.nspname || '.' || p.proname as nombre, lower(regexp_replace(regexp_replace(pg_get_functiondef(p.oid), '--[^\n]*', '', 'g'), '/\*.*?\*/', '', 'g')) as texto
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('app', 'privado', 'public') and p.prokind = 'f';
create temp table llama as
select distinct a.oid as de, b.oid as a from fn a cross join lateral (select distinct m[1] as q from regexp_matches(a.texto, '((?:app|privado|public)\.[a-z_0-9]+)\s*\(', 'g') m) x join fn b on b.nombre = x.q and b.oid <> a.oid;
create index on llama(de);
-- El cursor mira todo el registro, pero no enseña nada de ahí (lo trae app.ms_renglones con lo que lee).
delete from llama where a = 'app.huella_de_quirofano(date, date)'::regprocedure;
-- Las tablas que lee cada pantalla, siguiendo sus funciones hasta el fondo.
create temp table leidas as
with recursive r as (
  select s.pantalla, f.oid from pantallas s cross join lateral unnest(s.funciones) q join fn f on f.nombre = 'app.' || q
  union select r.pantalla, l.a from r join llama l on l.de = r.oid)
select distinct r.pantalla, c.relname::text as tabla from r join fn f on f.oid = r.oid
  cross join lateral regexp_matches(f.texto, '(?:public|privado)\.([a-z_0-9]+)', 'g') m
  join pg_class c on c.relname = m[1] and c.relkind in ('r', 'p') and c.relnamespace in ('public'::regnamespace, 'privado'::regnamespace)
union select s.pantalla, t from pantallas s cross join lateral unnest(s.tablas) t;
-- Las clases que puede anotar cada tabla: las que nombran sus disparadores, o las funciones a las que llaman.
create temp table anota as
with recursive r as (
  select g.tgrelid as t, g.tgfoid as f, encode(g.tgargs, 'escape') as args from pg_trigger g where g.tgname like 'anotar\_%'
  union select r.t, l.a, r.args from r join llama l on l.de = r.f)
select c.relname::text as tabla, array_agg(distinct k) as clases from r join pg_class c on c.oid = r.t join fn f on f.oid = r.f
  cross join unnest('{paciente,pendiente,tarea,pase,estudio,cirugia,operado,sala,junta,guardia,tratante,material,catalogo_material,persona,acceso,ajuste,atencion,aviso,asignado,serie}'::text[]) k
 -- Si el disparador dice su clase, es esa. La de un internamiento («paciente»), además, lo de sus cirugías.
 where case when r.args ~ '^(pendiente|tarea|pase|estudio)\\000' then r.args ~ ('^' || k || '\\000')
            else f.texto like '%''' || k || '''%' or r.args ~ ('(^|\\000)' || k || '(\\000|$)') end group by 1;
do $$
declare v text;
begin
  select string_agg(s.pantalla || ': ' || q, ', ') into v from pantallas s cross join lateral unnest(s.funciones) q where not exists (select from fn where nombre = 'app.' || q);
  assert v is null, 'Lecturas que ya no existen: ' || v;
  assert (select min(n) from (select count(*) n from leidas group by pantalla) x) > 10, 'no siguió las funciones';
  select string_agg(format('%s lee %s, que anota %s', l.pantalla, l.tabla, coalesce(a.clases::text, 'nada')), e'\n') into v
    from leidas l join pantallas s using (pantalla) left join anota a using (tabla)
   where not coalesce(a.clases && s.clases, false) and l.tabla not in (select tabla from aparte)
     and not (l.pantalla in ('franja de Mi servicio', 'oficial', 'configuracionQuirofano', 'ciclo', 'mesa de la colegiada') and l.tabla in (select tabla from de_la_sesion))
     -- El catálogo de cada servicio: la mesa solo toma de ahí la duración sugerida.
     and not (l.pantalla = 'mesa de la colegiada' and l.tabla = 'cat_procedimientos')
     -- Las actas traen la cirugía con sus laboratorios, pero no los enseñan.
     and not (l.pantalla = 'configuracionQuirofano' and l.tabla = 'laboratorios')
     -- Lo que le falta al paciente de otro servicio llega a la mesa con la siguiente lectura, igual que sin el registro: a todo el
     -- hospital solo se le anotan la cirugía y los datos del paciente. A su propio servicio, al momento.
     and not (l.pantalla = 'mesa de la colegiada' and a.clases <@ '{pendiente,tarea,asignado,persona,estudio}'::text[]
              and l.tabla in ('pendientes', 'pendiente_donadores', 'pendiente_solicitudes', 'valoraciones', 'valoracion_decisiones', 'laboratorios', 'labs_alterados_excepciones'));
  assert v is null, e'Cambios que la pantalla no oiría:\n' || v;
  -- Las excepciones no se quedan de más.
  select string_agg(tabla, ', ') into v from (select tabla from aparte union select tabla from de_la_sesion) x where tabla not in (select tabla from leidas);
  assert v is null, 'Excepciones que ya nadie lee: ' || v;
  select string_agg(tabla, ', ') into v from aparte join anota using (tabla);
  assert v is null, 'Ya se anotan; quítalas de las excepciones: ' || v;
end $$;
rollback;
