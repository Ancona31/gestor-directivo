-- Pruebas de 0310: las preguntas del ingreso (alergias, crónicas, anticoagulante) se cierran con
-- su respuesta, guardada donde la guarda el ingreso (defecto D1 de la mesa de Piso).
-- Dos unidades: la vecina no ve ni toca nada. Independiente de la hora: todo es relativo a now().
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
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
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
-- Ingreso por urgencias con las tres preguntas saltadas («Después»), como lo manda el embudo.
create or replace function pg_temp.ingresar(nombre text, nss text, agregado text default '1M1990OR') returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => agregado,
    p_diagnostico_texto => 'Fractura de prueba',
    p_sin_contestar => array['cronicas', 'alergias', 'anticoagulante']) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.abierto(n text, t text) returns boolean
language sql as $$
  select exists (select from public.pendientes p
                  where p.estancia_id = pg_temp.k(n) and p.tipo::text = t and p.estado = 'abierto')
$$;

-- ── Datos: dos unidades, un residente en cada una ──────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000310a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000310a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000310b1', '00000000-0000-0000-0000-0000000310a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000310b2', '00000000-0000-0000-0000-0000000310a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000310b1', '00000000-0000-0000-0000-0000000310a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000310b2', '00000000-0000-0000-0000-0000000310a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000310d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000310c1', '00000000-0000-0000-0000-0000000310a1', '00000000-0000-0000-0000-0000000310b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000310c2', '00000000-0000-0000-0000-0000000310a2', '00000000-0000-0000-0000-0000000310b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000310c1', '00000000-0000-0000-0000-0000000310a1', '00000000-0000-0000-0000-0000000310b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000310c2', '00000000-0000-0000-0000-0000000310a2', '00000000-0000-0000-0000-0000000310b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000310b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000310b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000310d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000310d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_contestar_antecedente(uuid, text, text[], jsonb, uuid, text[], boolean)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_contestar_antecedente(uuid, text, text[], jsonb, uuid, text[], boolean)', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000310d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000310c2');
select pg_temp.como('00000000-0000-0000-0000-0000000310d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000310c1');

-- ── Alergias: «Sin alergias conocidas» y con alergia ───────────────────────────
do $$
declare r jsonb;
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Alergias', '3100000001'));
  perform pg_temp.guardar('b', pg_temp.ingresar('ConAlergia', '3100000002'));
  assert pg_temp.abierto('a', 'preguntar_alergias') and pg_temp.abierto('a', 'preguntar_cronicas')
     and pg_temp.abierto('a', 'preguntar_anticoagulante'), 'el ingreso deja las tres preguntas';
  assert (select not p.sin_alergias_conocidas and cardinality(p.alergias) = 0
            from public.pacientes p join public.estancias e on e.paciente_id = p.id where e.id = pg_temp.k('a')),
         'sin contestar: ni alergias ni «sin alergias conocidas»';

  -- Sin respuesta no se cierra.
  assert pg_temp.error_de(format($q$select app.fn_contestar_antecedente(%L, 'alergias', null)$q$, pg_temp.k('a')))
         like '22023:%Falta la respuesta%';
  assert pg_temp.abierto('a', 'preguntar_alergias');

  -- «Sin alergias conocidas» (lista vacía): se guarda en el paciente; la nota del cierre no copia la respuesta (1345).
  r := app.fn_contestar_antecedente(pg_temp.k('a'), 'alergias', '{}');
  assert r ->> 'nota' = 'Sin alergias conocidas', r::text;
  assert (select p.sin_alergias_conocidas and cardinality(p.alergias) = 0
            from public.pacientes p join public.estancias e on e.paciente_id = p.id where e.id = pg_temp.k('a'));
  assert not pg_temp.abierto('a', 'preguntar_alergias');
  assert exists (select from public.pendientes x
                  where x.estancia_id = pg_temp.k('a') and x.tipo = 'preguntar_alergias' and x.estado = 'resuelto'
                    and x.cierre_decision = 'hecho' and x.cierre_nota = 'Respuesta anotada'
                    and x.cerrado_por = '00000000-0000-0000-0000-0000000310c1'), 'resuelto con la respuesta y a su nombre';

  -- Con alergia: reemplaza y quita «sin alergias conocidas». «Otra» deja su pendiente (una vez).
  r := app.fn_contestar_antecedente(pg_temp.k('b'), 'alergias', array[' Penicilina ', 'Otra', 'Penicilina']);
  assert (select p.alergias = array['Otra', 'Penicilina'] and not p.sin_alergias_conocidas
            from public.pacientes p join public.estancias e on e.paciente_id = p.id where e.id = pg_temp.k('b')),
         'recortadas, sin repetir';
  assert (select count(*) from public.pendientes x where x.estancia_id = pg_temp.k('b') and x.tipo = 'otro'
           and x.estado = 'abierto' and x.descripcion = 'Especificar la alergia «otra»') = 1;
  -- Contestar otra vez (pregunta ya cerrada): corrige el dato, no duplica nada.
  -- Sin decir qué se veía, no quita lo que ya está (1345).
  assert pg_temp.error_de(format($q$select app.fn_contestar_antecedente(%L, 'alergias', array['Otra', 'Sulfas'])$q$,
                                 pg_temp.k('b'))) like 'PT409:%';
  r := app.fn_contestar_antecedente(pg_temp.k('b'), 'alergias', array['Otra', 'Sulfas'], '{"alergias": ["Otra", "Penicilina"]}');
  assert r ->> 'pendiente_id' is null, 'ya no había pregunta abierta';
  assert (select count(*) from public.pendientes x where x.estancia_id = pg_temp.k('b') and x.tipo = 'otro'
           and x.descripcion = 'Especificar la alergia «otra»') = 1;
  assert (select p.alergias = array['Otra', 'Sulfas']
            from public.pacientes p join public.estancias e on e.paciente_id = p.id where e.id = pg_temp.k('b'));

  -- Validación.
  assert pg_temp.error_de(format($q$select app.fn_contestar_antecedente(%L, 'tabaquismo', '{}')$q$, pg_temp.k('a')))
         like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_contestar_antecedente(%L, 'alergias', array[repeat('x', 61)])$q$,
                                 pg_temp.k('a'))) like '22023:%';
end $$;

-- ── Crónicas: guardadas en la estancia; con comorbilidad nacen VPO y VPA ───────
do $$
declare r jsonb;
begin
  -- 36 años (agregado de 1990) sin comorbilidades: sin valoraciones.
  assert not pg_temp.abierto('a', 'vpo') and not pg_temp.abierto('a', 'tomar_tsh');
  assert pg_temp.error_de(format($q$select app.fn_contestar_antecedente(%L, 'cronicas', array['gota'])$q$,
                                 pg_temp.k('a'))) like '22023:%no reconocida%';
  r := app.fn_contestar_antecedente(pg_temp.k('a'), 'cronicas', array['tiroides', 'diabetes']);
  assert (select e.comorbilidades = array['diabetes', 'tiroides'] from public.estancias e where e.id = pg_temp.k('a'));
  assert not pg_temp.abierto('a', 'preguntar_cronicas');
  assert pg_temp.abierto('a', 'vpo') and pg_temp.abierto('a', 'vpa') and pg_temp.abierto('a', 'tomar_tsh'),
         'lo mismo que habría pedido el ingreso';
  -- «No, ninguna».
  perform pg_temp.guardar('c', pg_temp.ingresar('SinCronicas', '3100000003'));
  r := app.fn_contestar_antecedente(pg_temp.k('c'), 'cronicas', '{}');
  assert r ->> 'nota' = 'Sin enfermedades crónicas';
  assert not pg_temp.abierto('c', 'preguntar_cronicas') and not pg_temp.abierto('c', 'vpo');
end $$;

-- ── Anticoagulante ─────────────────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  assert pg_temp.error_de(format($q$select app.fn_contestar_antecedente(%L, 'anticoagulante', array['Apixabán', 'Warfarina'])$q$,
                                 pg_temp.k('a'))) like '22023:%un solo%';
  r := app.fn_contestar_antecedente(pg_temp.k('a'), 'anticoagulante', array['Apixabán']);
  assert r ->> 'nota' = 'Toma Apixabán';
  assert (select e.anticoagulante and e.anticoagulante_detalle = 'Apixabán' from public.estancias e where e.id = pg_temp.k('a'));
  assert not pg_temp.abierto('a', 'preguntar_anticoagulante');
  r := app.fn_contestar_antecedente(pg_temp.k('c'), 'anticoagulante', '{}');
  assert r ->> 'nota' = 'No toma anticoagulante';
  assert (select not e.anticoagulante and e.anticoagulante_detalle is null from public.estancias e where e.id = pg_temp.k('c'));
end $$;

-- ── La unidad vecina no ve ni toca nada ────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000310d2');
do $$
begin
  assert (select count(*) from public.estancias where id in (pg_temp.k('a'), pg_temp.k('b'), pg_temp.k('c'))) = 0;
  assert (select count(*) from public.pendientes where estancia_id in (pg_temp.k('a'), pg_temp.k('b'), pg_temp.k('c'))) = 0;
  assert pg_temp.error_de(format($q$select app.fn_contestar_antecedente(%L, 'alergias', array['Látex'])$q$,
                                 pg_temp.k('b'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_contestar_antecedente(%L, 'anticoagulante', '{}')$q$,
                                 pg_temp.k('a'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_contestar_antecedente(%L, 'cronicas', '{}')$q$,
                                 pg_temp.k('c'))) like 'P0002:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000310d1');
do $$
begin
  assert (select p.alergias = array['Otra', 'Sulfas']
            from public.pacientes p join public.estancias e on e.paciente_id = p.id where e.id = pg_temp.k('b')),
         'la vecina no cambió las alergias';
  assert (select e.anticoagulante from public.estancias e where e.id = pg_temp.k('a')), 'ni el anticoagulante';
  assert (select e.comorbilidades = '{}' from public.estancias e where e.id = pg_temp.k('c')), 'ni las crónicas';
end $$;

-- Sin sesión de captura, nada.
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_contestar_antecedente(%L, 'alergias', '{}')$q$, pg_temp.k('c')))
         like '42501:%';
end $$;
reset role;

rollback;
