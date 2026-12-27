-- Pruebas de 0270: de las ausencias de OTRAS personas, el personal solo ve «ausente» y las fechas;
-- el motivo (tipo) y la nota los ve el jefe (y su suplente vigente) y la propia persona.
-- Adversaria: cada papel intenta obtener el motivo ajeno por la tabla, por app.guardia_en, por
-- app.calendario_guardias, por app.ausentes, por app.tablero_servicio (1399) y llamando directo a las funciones internas.
-- Dos unidades: la vecina no ve ni toca nada.
--
-- Sin depender de la hora: H = app.dia_de_guardia(now()); las ausencias cubren de H−2 a H+3, así
-- que abarcan la guardia actual y las dos del relevo (corte − 1 y corte, con corte H o H+1) a
-- cualquier hora en que se corra. La suplencia de jefatura cubre de H−1 a H+2 (hoy en Mérida es H
-- o H+1).
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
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
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.h() returns date language sql as $$ select app.dia_de_guardia(now()) $$;
create or replace function pg_temp.id(nombre text) returns uuid
language sql as $$ select id from public.personal where nombre_completo = nombre $$;
-- Motivos que deja ver app.guardia_en (actual y las dos guardias del relevo), como
-- {"nombre": motivo|null}. Si algún renglón trae una llave «motivo» con valor, aparece.
create or replace function pg_temp.motivos_guardia() returns jsonb
language sql as $$
  select coalesce(jsonb_object_agg(f ->> 'nombre', f -> 'motivo'), '{}')
    from (select app.guardia_en(now()) g) x,
         jsonb_array_elements((x.g #> '{actual,faltan}') || (x.g #> '{relevo,entrega,faltan}')
                              || (x.g #> '{relevo,recibe,faltan}')) f
$$;
-- Lo que deja ver la tabla: {"personal_id": "tipo · nota"}.
create or replace function pg_temp.filas_tabla() returns jsonb
language sql as $$
  select coalesce(jsonb_object_agg(a.personal_id::text, a.tipo::text || coalesce(' · ' || a.nota, '')), '{}')
    from public.ausentismos a
$$;
-- Lo que deja ver app.ausentes: {"nombre": motivo|null}.
create or replace function pg_temp.ausentes() returns jsonb
language sql as $$
  select coalesce(jsonb_object_agg(x.nombre, x.motivo), '{}')
    from app.ausentes(pg_temp.h() - 5, pg_temp.h() + 5) x
$$;
-- Lo que deja ver el tablero del servicio: {"personal_id": tipo|null}, solo de ausencias con sus fechas.
create or replace function pg_temp.tablero() returns jsonb
language sql as $$
  select coalesce(jsonb_object_agg(x ->> 'personal_id', x -> 'tipo'), '{}')
    from jsonb_array_elements(app.tablero_servicio(pg_temp.h() - 5, pg_temp.h() + 5) -> 'ausencias') x
   where (x ->> 'desde')::date = pg_temp.h() - 2 and (x ->> 'hasta')::date = pg_temp.h() + 3
$$;
create or replace function pg_temp.en_tablero(uno text, dos text, base text) returns jsonb
language sql as $$
  select jsonb_build_object('00000000-0000-0000-0000-0000000270e1', uno, '00000000-0000-0000-0000-0000000270e2', dos,
                            '00000000-0000-0000-0000-0000000270c4', base)
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (servicio b1): jefe, Dra. Base Suplente (suplente de jefatura vigente), Dr. Base Ausente
-- (incapacidad), Dr. Base Mira (sin ausencia), guardia única «A» con Res Uno (permiso), Res Dos
-- (vacaciones) y Res Tres (presente).
-- Unidad B (servicio b2): jefe, guardia «A» con Res Vecino (comisión).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000270a1', 'Hospital ausencias A'),
  ('00000000-0000-0000-0000-0000000270a2', 'Hospital ausencias B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000270b1', '00000000-0000-0000-0000-0000000270a1', 'Ortopedia ausencias A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000270b2', '00000000-0000-0000-0000-0000000270a2', 'Ortopedia ausencias B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
select id, unidad_id from public.servicios where id::text like '00000000-0000-0000-0000-0000000270b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000270f1', false), ('00000000-0000-0000-0000-0000000270f2', false),
  ('00000000-0000-0000-0000-0000000270f3', false), ('00000000-0000-0000-0000-0000000270f4', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000270d' || i)::uuid, true from generate_series(1, 7) i;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000270c1', '00000000-0000-0000-0000-0000000270a1',
   '00000000-0000-0000-0000-0000000270b1', 'jefe', 'Jefe Ausencias A', '00000000-0000-0000-0000-0000000270f1'),
  ('00000000-0000-0000-0000-0000000270c2', '00000000-0000-0000-0000-0000000270a2',
   '00000000-0000-0000-0000-0000000270b2', 'jefe', 'Jefe Ausencias B', '00000000-0000-0000-0000-0000000270f2'),
  ('00000000-0000-0000-0000-0000000270c3', '00000000-0000-0000-0000-0000000270a1',
   '00000000-0000-0000-0000-0000000270b1', 'medico_base', 'Dra. Base Suplente', '00000000-0000-0000-0000-0000000270f3'),
  ('00000000-0000-0000-0000-0000000270c4', '00000000-0000-0000-0000-0000000270a1',
   '00000000-0000-0000-0000-0000000270b1', 'medico_base', 'Dr. Base Ausente', '00000000-0000-0000-0000-0000000270f4'),
  ('00000000-0000-0000-0000-0000000270c5', '00000000-0000-0000-0000-0000000270a1',
   '00000000-0000-0000-0000-0000000270b1', 'medico_base', 'Dr. Base Mira', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
select p.id, p.unidad_id, p.servicio_id, '9927000' || right(p.id::text, 1) from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000270c%' and p.tipo = 'medico_base';
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000270e1', '00000000-0000-0000-0000-0000000270a1',
   '00000000-0000-0000-0000-0000000270b1', 'residente', 'Res Uno'),
  ('00000000-0000-0000-0000-0000000270e2', '00000000-0000-0000-0000-0000000270a1',
   '00000000-0000-0000-0000-0000000270b1', 'residente', 'Res Dos'),
  ('00000000-0000-0000-0000-0000000270e3', '00000000-0000-0000-0000-0000000270a1',
   '00000000-0000-0000-0000-0000000270b1', 'residente', 'Res Tres'),
  ('00000000-0000-0000-0000-0000000270e9', '00000000-0000-0000-0000-0000000270a2',
   '00000000-0000-0000-0000-0000000270b2', 'residente', 'Res Vecino');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000270e%';
insert into public.guardias (unidad_id, servicio_id, nombre)
select unidad_id, id, 'A' from public.servicios where id::text like '00000000-0000-0000-0000-0000000270b%';
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, orden)
select g.unidad_id, g.servicio_id, pg_temp.h() - 30, array[g.id]
  from public.guardias g where g.servicio_id::text like '00000000-0000-0000-0000-0000000270b%';
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select p.unidad_id, p.servicio_id, p.id, g.id, pg_temp.h() - 40
  from public.personal p join public.guardias g on g.servicio_id = p.servicio_id
 where p.id::text like '00000000-0000-0000-0000-0000000270e%';
insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, nota)
select p.unidad_id, p.servicio_id, p.id, x.tipo::public.tipo_ausentismo, pg_temp.h() - 2, pg_temp.h() + 3, x.nota
  from (values ('Res Uno', 'permiso', 'Trámite personal'),
               ('Res Dos', 'vacaciones', 'Primer periodo'),
               ('Dr. Base Ausente', 'incapacidad', 'Reposo indicado'),
               ('Res Vecino', 'comision', null)) x (nombre, tipo, nota)
  join public.personal p on p.nombre_completo = x.nombre;
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
values ('00000000-0000-0000-0000-0000000270a1', '00000000-0000-0000-0000-0000000270b1',
        '00000000-0000-0000-0000-0000000270c3', pg_temp.h() - 1, pg_temp.h() + 2);

-- Dispositivos: teléfonos de Dr. Base Mira (d1), Res Uno (d2), Res Dos (d3) y Dr. Base Ausente
-- (d6); computadora del piso de A (d4); quirófano de A (d5); teléfono de Res Vecino en B (d7).
create temp table enl as select
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000270c5') as base_mira,
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000270e1') as res_uno,
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000270e2') as res_dos,
  app.crear_enlace_piso('00000000-0000-0000-0000-0000000270b1') as piso,
  pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000270b1', 'quirofano') as quirofano,
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000270c4') as base_ausente,
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000270e9') as vecino;
select (app.canjear_enlace((select base_mira from enl), '00000000-0000-0000-0000-0000000270d1', null, null)).id;
select (app.canjear_enlace((select res_uno from enl), '00000000-0000-0000-0000-0000000270d2', null, null)).id;
select (app.canjear_enlace((select res_dos from enl), '00000000-0000-0000-0000-0000000270d3', null, null)).id;
select (app.canjear_enlace((select piso from enl), '00000000-0000-0000-0000-0000000270d4', null, null)).id;
select (pg_temp.abrir_sin_persona((select quirofano from enl), '00000000-0000-0000-0000-0000000270d5', null, null)).id;
select (app.canjear_enlace((select base_ausente from enl), '00000000-0000-0000-0000-0000000270d6', null, null)).id;
select (app.canjear_enlace((select vecino from enl), '00000000-0000-0000-0000-0000000270d7', null, null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios y política ──────────────────────────────────────────────────
do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.ausentismos'::regclass);
  assert has_function_privilege('authenticated', 'app.ausentes(date, date)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.ausentes(date, date)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.motivo_ausencia_visible(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.cobertura_personas(uuid, date, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.cobertura_guardia(uuid, date)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.personal_ausente(uuid, date)', 'EXECUTE');
  assert (select count(*) from pg_policies
           where schemaname = 'public' and tablename = 'ausentismos' and cmd in ('SELECT', 'ALL')) = 1,
    'una sola política de lectura (si hubiera otra permisiva, se sumaría)';
  assert not exists (select from pg_views where schemaname = 'public' and definition ilike '%ausentismos%'),
    'ninguna vista expone ausentismos';
  -- El dato existe (para que lo de abajo no pase en vacío).
  assert (select count(*) from public.ausentismos where servicio_id = '00000000-0000-0000-0000-0000000270b1') = 3;
end $$;

-- ── 1. Jefe de A: todo, con motivo y nota ──────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000270f1');
set local role authenticated;
do $$
declare
  g jsonb := pg_temp.motivos_guardia();
  v_id uuid;
begin
  assert g = '{"Res Uno": "permiso", "Res Dos": "vacaciones"}', 'jefe guardia: ' || g::text;
  assert pg_temp.filas_tabla() = jsonb_build_object(
    '00000000-0000-0000-0000-0000000270e1', 'permiso · Trámite personal',
    '00000000-0000-0000-0000-0000000270e2', 'vacaciones · Primer periodo',
    '00000000-0000-0000-0000-0000000270c4', 'incapacidad · Reposo indicado'), 'jefe tabla: ' || pg_temp.filas_tabla()::text;
  assert pg_temp.ausentes() = '{"Res Uno": "permiso", "Res Dos": "vacaciones", "Dr. Base Ausente": "incapacidad"}',
    'jefe ausentes: ' || pg_temp.ausentes()::text;
  assert pg_temp.tablero() = pg_temp.en_tablero('permiso', 'vacaciones', 'incapacidad'), 'jefe tablero: ' || pg_temp.tablero()::text;
  assert (select bool_and(d -> 'faltan' -> 0 ->> 'motivo' is not null)
            from jsonb_array_elements(app.calendario_guardias(pg_temp.h() - 1, pg_temp.h() + 1)) d),
    'jefe calendario con motivo';
  -- Sigue capturando y anulando como antes (la lectura de la fila recién creada no cambia).
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
  values ('00000000-0000-0000-0000-0000000270a1', '00000000-0000-0000-0000-0000000270b1',
          '00000000-0000-0000-0000-0000000270e3', 'otro', pg_temp.h() + 10, pg_temp.h() + 11)
  returning id into v_id;
  assert v_id is not null, 'el jefe da de alta y lee lo que dio de alta';
  update public.ausentismos set anulado_en = now()
   where personal_id = '00000000-0000-0000-0000-0000000270e3' and anulado_en is null;
  assert found, 'el jefe anula';
end $$;
reset role;

-- ── 2. Suplente de jefatura vigente: como el jefe ──────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000270f3');
set local role authenticated;
do $$
begin
  assert app.es_jefe(), 'la suplencia rige';
  assert pg_temp.motivos_guardia() = '{"Res Uno": "permiso", "Res Dos": "vacaciones"}', 'suplente guardia';
  assert (select count(*) from public.ausentismos where anulado_en is null) = 3, 'suplente tabla';
  assert pg_temp.ausentes() ->> 'Dr. Base Ausente' = 'incapacidad', 'suplente ausentes';
  assert pg_temp.tablero() = pg_temp.en_tablero('permiso', 'vacaciones', 'incapacidad'), 'suplente tablero: ' || pg_temp.tablero()::text;
end $$;
reset role;
-- Sin suplencia vigente, esa misma cuenta ya no ve nada (ni es jefe).
update public.suplencias_jefatura set anulado_en = now() where personal_id = '00000000-0000-0000-0000-0000000270c3';
set local role authenticated;
do $$
begin
  assert not app.es_jefe();
  assert not exists (select from public.ausentismos), 'sin suplencia no lee la tabla';
end $$;
select pg_temp.debe_fallar($q$select app.ausentes(current_date, current_date)$q$, 'sin suplencia ni sesión');
reset role;

-- ── 3. Médico de base en su teléfono (sin ausencia propia): «ausente» sin motivo ─
select pg_temp.como('00000000-0000-0000-0000-0000000270d1');
set local role authenticated;
do $$
declare
  g jsonb := pg_temp.motivos_guardia();
begin
  assert g = '{"Res Uno": null, "Res Dos": null}', 'base guardia: ' || g::text;
  -- Siguen sabiendo quién falta y hasta cuándo.
  assert (select (f ->> 'hasta')::date from jsonb_array_elements(app.guardia_en(now()) #> '{actual,faltan}') f
           where f ->> 'nombre' = 'Res Dos') = pg_temp.h() + 3, 'el hasta sí se ve';
  assert not exists (select from public.ausentismos), 'base tabla: nada ajeno';
  assert pg_temp.ausentes() = '{"Res Uno": null, "Res Dos": null, "Dr. Base Ausente": null}',
    'base ausentes: ' || pg_temp.ausentes()::text;
  assert pg_temp.tablero() = pg_temp.en_tablero(null, null, null), 'base tablero: ' || pg_temp.tablero()::text;
  assert (select count(*) from app.ausentes(pg_temp.h(), pg_temp.h()) x
           where x.desde = pg_temp.h() - 2 and x.hasta = pg_temp.h() + 3) = 3, 'fechas completas';
  assert (select count(*) from public.ausentismos where tipo = 'vacaciones') = 0, 'ni filtrando por tipo';
end $$;
select pg_temp.debe_fallar($q$select app.calendario_guardias(current_date, current_date)$q$, 'calendario solo jefe');
select pg_temp.debe_fallar($q$select * from app.cobertura_personas('00000000-0000-0000-0000-0000000270b1', current_date, null)$q$,
                           'cobertura_personas interna');
select pg_temp.debe_fallar($q$select app.cobertura_guardia('00000000-0000-0000-0000-0000000270b1', current_date)$q$,
                           'cobertura_guardia interna');
select pg_temp.debe_fallar($q$select app.motivo_ausencia_visible('00000000-0000-0000-0000-0000000270e2')$q$,
                           'motivo_ausencia_visible interna');
select pg_temp.debe_fallar($q$select app.ausentes(current_date, current_date + 100)$q$, 'periodo de más de 93 días');
-- Tampoco por escritura: no puede «tocar» la fila ajena para leerla en el returning. Con la única
-- columna que la app escribe (anulado_en, 0250) el update no alcanza la fila; la nota ni siquiera
-- se puede escribir directo (0250 la cerró: 42501).
do $$
begin
  update public.ausentismos set anulado_en = anulado_en where personal_id = '00000000-0000-0000-0000-0000000270e2';
  assert not found, 'el update no alcanza filas ajenas';
end $$;
select pg_temp.debe_fallar($q$update public.ausentismos set nota = nota where personal_id = '00000000-0000-0000-0000-0000000270e2'$q$,
                           'la nota no se escribe directo (0250)');
reset role;

-- ── 4. Médico de base ausente en su teléfono: ve el motivo de la suya, no el de los demás ─
select pg_temp.como('00000000-0000-0000-0000-0000000270d6');
set local role authenticated;
do $$
begin
  assert pg_temp.filas_tabla() = jsonb_build_object('00000000-0000-0000-0000-0000000270c4',
                                                    'incapacidad · Reposo indicado'), 'su propia fila';
  assert pg_temp.ausentes() = '{"Res Uno": null, "Res Dos": null, "Dr. Base Ausente": "incapacidad"}',
    'ausentes propio: ' || pg_temp.ausentes()::text;
  assert pg_temp.tablero() = pg_temp.en_tablero(null, null, 'incapacidad'), 'ausente tablero: ' || pg_temp.tablero()::text;
  assert pg_temp.motivos_guardia() = '{"Res Uno": null, "Res Dos": null}';
end $$;
reset role;

-- ── 5. Residente en su teléfono: el suyo sí, el del compañero no ───────────────
select pg_temp.como('00000000-0000-0000-0000-0000000270d2');
set local role authenticated;
do $$
declare
  g jsonb := pg_temp.motivos_guardia();
begin
  assert g = '{"Res Uno": "permiso", "Res Dos": null}', 'residente guardia: ' || g::text;
  assert pg_temp.filas_tabla() = jsonb_build_object('00000000-0000-0000-0000-0000000270e1',
                                                    'permiso · Trámite personal'), 'residente tabla';
  assert not exists (select from public.ausentismos where personal_id = '00000000-0000-0000-0000-0000000270e2'),
    'ni pidiendo la fila del compañero por id';
  assert pg_temp.ausentes() = '{"Res Uno": "permiso", "Res Dos": null, "Dr. Base Ausente": null}',
    'residente ausentes: ' || pg_temp.ausentes()::text;
  assert pg_temp.tablero() = pg_temp.en_tablero('permiso', null, null), 'residente tablero: ' || pg_temp.tablero()::text;
end $$;
select pg_temp.debe_fallar($q$select app.calendario_guardias(current_date, current_date)$q$, 'calendario residente');
reset role;
-- El otro residente: al revés.
select pg_temp.como('00000000-0000-0000-0000-0000000270d3');
set local role authenticated;
do $$
begin
  assert pg_temp.motivos_guardia() = '{"Res Uno": null, "Res Dos": "vacaciones"}', 'Res Dos guardia';
  assert pg_temp.filas_tabla() = jsonb_build_object('00000000-0000-0000-0000-0000000270e2',
                                                    'vacaciones · Primer periodo');
end $$;
reset role;

-- ── 6. Computadora del piso: bloqueada nada; desbloqueada, como quien la desbloqueó ─
select pg_temp.como('00000000-0000-0000-0000-0000000270d4');
set local role authenticated;
do $$
begin
  assert app.sesion() is null, 'nace bloqueada (sin nombre)';
  assert not exists (select from public.ausentismos), 'bloqueada: tabla vacía';
end $$;
select pg_temp.debe_fallar($q$select app.guardia_en(now())$q$, 'bloqueada: sin guardia');
select pg_temp.debe_fallar($q$select app.ausentes(current_date, current_date)$q$, 'bloqueada: sin ausentes');
reset role;
-- Res Uno crea su PIN desde su teléfono y desbloquea la computadora del piso.
select pg_temp.como('00000000-0000-0000-0000-0000000270d2');
select app.fn_definir_pin(encode(sha256(convert_to('prehash-de-prueba-270', 'UTF8')), 'hex'));
select pg_temp.como('00000000-0000-0000-0000-0000000270d4');
do $$ begin assert (app.fn_desbloquear_piso('00000000-0000-0000-0000-0000000270e1', encode(sha256(convert_to('prehash-de-prueba-270', 'UTF8')), 'hex'))).resultado = 'ok'; end $$;
set local role authenticated;
do $$
begin
  assert app.personal_declarado() = '00000000-0000-0000-0000-0000000270e1';
  assert pg_temp.motivos_guardia() = '{"Res Uno": "permiso", "Res Dos": null}', 'piso desbloqueado por Res Uno';
  assert pg_temp.filas_tabla() = jsonb_build_object('00000000-0000-0000-0000-0000000270e1',
                                                    'permiso · Trámite personal');
  assert pg_temp.ausentes() ->> 'Res Dos' is null and pg_temp.ausentes() ? 'Res Dos';
  assert pg_temp.tablero() = pg_temp.en_tablero('permiso', null, null), 'piso tablero: ' || pg_temp.tablero()::text;
end $$;
-- «Terminar» (como el botón): vuelve a no ver nada.
select app.fn_bloquear_ahora();
do $$
begin
  assert app.sesion() is null, 'bloqueada otra vez';
  assert not exists (select from public.ausentismos);
end $$;
select pg_temp.debe_fallar($q$select app.guardia_en(now())$q$, 'bloqueada de nuevo: sin guardia');
reset role;

-- ── 7. Un equipo de quirófano sin persona (1611): nada ───────────────
select pg_temp.como('00000000-0000-0000-0000-0000000270d5');
set local role authenticated;
do $$
begin
  assert app.ambito() is null and app.sesion() is null;
  assert not exists (select from public.ausentismos), 'quirófano tabla';
end $$;
select pg_temp.debe_fallar('select pg_temp.motivos_guardia()', 'quirófano guardia');
select pg_temp.debe_fallar('select pg_temp.ausentes()', 'quirófano ausentes');
select pg_temp.debe_fallar($q$select app.tablero_servicio(current_date, current_date)$q$, 'quirófano compartido: sin tablero');
reset role;

-- ── 8. La unidad vecina: ni ve ni toca nada de A ───────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000270d7');
set local role authenticated;
do $$
begin
  assert pg_temp.motivos_guardia() = '{"Res Vecino": "comision"}', 'B ve solo lo suyo (y lo propio con motivo)';
  assert pg_temp.filas_tabla() = jsonb_build_object('00000000-0000-0000-0000-0000000270e9', 'comision'), 'B tabla';
  assert pg_temp.ausentes() = '{"Res Vecino": "comision"}', 'B ausentes';
  assert pg_temp.tablero() = jsonb_build_object('00000000-0000-0000-0000-0000000270e9', 'comision'), 'B tablero';
  update public.ausentismos set anulado_en = now() where servicio_id = '00000000-0000-0000-0000-0000000270b1';
  assert not found, 'B no anula ausencias de A';
end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000270f2');
set local role authenticated;
do $$
begin
  assert app.es_jefe();
  assert pg_temp.filas_tabla() = jsonb_build_object('00000000-0000-0000-0000-0000000270e9', 'comision'),
    'el jefe de B no ve las de A';
  assert pg_temp.ausentes() = '{"Res Vecino": "comision"}';
  assert pg_temp.tablero() = jsonb_build_object('00000000-0000-0000-0000-0000000270e9', 'comision'), 'el tablero del jefe de B no trae las de A';
  update public.ausentismos set anulado_en = now() where servicio_id = '00000000-0000-0000-0000-0000000270b1';
  assert not found, 'el jefe de B no anula las de A';
end $$;
select pg_temp.debe_fallar(
  $q$insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
     values ('00000000-0000-0000-0000-0000000270a1', '00000000-0000-0000-0000-0000000270b1',
             '00000000-0000-0000-0000-0000000270e3', 'otro', current_date, current_date)$q$,
  'el jefe de B no da de alta en A');
reset role;

-- ── 9. Sin sesión: nada ────────────────────────────────────────────────────────
select pg_temp.como(null);
set local role authenticated;
do $$ begin assert not exists (select from public.ausentismos); end $$;
select pg_temp.debe_fallar($q$select app.ausentes(current_date, current_date)$q$, 'sin sesión');
select pg_temp.debe_fallar($q$select app.tablero_servicio(current_date, current_date)$q$, 'sin sesión: sin tablero');
reset role;

rollback;
