-- Pruebas de 1005: buscador de diagnósticos CIE-10 por raíces, orden nuevo, «Frecuentes» para
-- Corregir diagnóstico y el empujón de lo más usado por el servicio (solo en Piso), con dos unidades.
--  1. Raíces: «apéndice» trae apendicitis; «fracturas» = «fractura»; «luxaciones hombro» y
--     «no especificada» encuentran; lo de siempre sigue igual (gonartrosis, vértebra, cadera, fémur,
--     S72, colles).
--  2. Orden: «hernia» no abre con congénitas ni «con gangrena»; sin relleno de «solo se parece»
--     cuando hay coincidencias (colles, fx cadera); tope de tiempo.
--  3. Piso: lo más usado por el servicio de la sesión sube; la unidad vecina no lo ve ni cambia su
--     orden; «Frecuentes» del servicio sin escribir; sin sesión, nada.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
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
create or replace function pg_temp.codigos(texto text) returns text[] language sql as $$
  select array_agg(b.cie10) from app.buscar_diagnosticos(texto, 8) b
$$;
create or replace function pg_temp.codigos_piso(texto text) returns text[] language sql as $$
  select array_agg(b.cie10) from app.buscar_diagnosticos_ingreso(texto, 8) b
$$;
-- El mínimo de siete corridas, en ms (como 880).
create or replace function pg_temp.ms(texto text) returns numeric language plpgsql as $$
declare
  mejor numeric := null;
  t0 timestamptz;
  n integer;
begin
  for i in 1..7 loop
    t0 := clock_timestamp();
    select count(*) into n from app.buscar_diagnosticos(texto, 8);
    mejor := least(coalesce(mejor, 1e9), extract(epoch from clock_timestamp() - t0) * 1000);
  end loop;
  return mejor;
end $$;
grant execute on all functions in schema pg_temp to public;

-- ── 1. Raíces ──────────────────────────────────────────────────────────────────
do $$
declare
  a text[];
  b text[];
begin
  assert exists (select from unnest(pg_temp.codigos('apendice')) c where c like 'K35%'),
    'apendice sin apendicitis: ' || pg_temp.codigos('apendice')::text;
  assert exists (select from unnest(pg_temp.codigos('apéndice')) c where c like 'K35%'), 'apéndice';
  assert pg_temp.codigos('apendice') = pg_temp.codigos('Apéndice'), 'acentos y mayúsculas no cambian nada';
  -- «fracturas» encuentra lo mismo que «fractura» en lo esencial (al menos 6 de 8 y el primero).
  a := pg_temp.codigos('fractura');
  b := pg_temp.codigos('fracturas');
  assert a[1] = b[1], format('fractura %s / fracturas %s', a, b);
  assert (select count(*) from unnest(a) x where x = any (b)) >= 6, format('fractura %s / fracturas %s', a, b);
  assert 'S43.0' = any (pg_temp.codigos('luxaciones hombro')), 'luxaciones hombro';
  assert 'S43.0' = (pg_temp.codigos('luxaciones del hombro'))[1];
  assert exists (select from app.buscar_diagnosticos('no especificada', 8) d where d.descripcion ilike '%no especificado%'),
    'no especificada no encuentra «no especificado»';
  assert exists (select from app.buscar_diagnosticos('lumbares', 8) d where d.descripcion ilike '%lumbar%'), 'plural';
  -- Lo de siempre.
  assert (select bool_and(c like 'M17%') from unnest(pg_temp.codigos('gonartrosis')) c), 'gonartrosis';
  assert (pg_temp.codigos('gonartrosis'))[1] = 'M17.1';
  assert (select count(*) from app.buscar_diagnosticos('vertebra', 8) d where d.descripcion ilike '%vértebra%') >= 6, 'vertebra';
  assert (pg_temp.codigos('cadera'))[1] = 'S73.0', 'cadera';
  assert 'S72.0' = any (pg_temp.codigos('cadera'));
  assert (pg_temp.codigos('femur'))[1] = 'S72.0', 'femur';
  assert (select bool_and(c like 'S72%') from unnest(pg_temp.codigos('S72')) c) and (pg_temp.codigos('S72'))[1] = 'S72.0', 'S72';
  assert (pg_temp.codigos('colles'))[1] = 'S52.5', 'colles';
  -- Palabras de una o dos letras en medio: enteras, no como inicio.
  assert app.tsquery_diagnosticos('no especificada', false) = $q$'no' & ( 'especificada':* | 'especific' )$q$::tsquery;
  assert app.tsquery_diagnosticos('apendice', true) = $q$'apendic':*$q$::tsquery;
  -- Raíces cortas no se usan como inicio («mano» → «man» traería mandíbula).
  assert app.tsquery_diagnosticos('mano', true) = app.tsquery_diagnosticos('mano', false);
  assert not exists (select from app.buscar_diagnosticos('mano', 8) d where d.descripcion ilike '%mand%');
  -- Lo que no es texto ni rompe ni trae algo.
  assert (select count(*) from app.buscar_diagnosticos('%_''\:*&|!()', 8)) = 0;
  assert (select count(*) from app.buscar_diagnosticos('', 8)) = 0;
end $$;

-- ── 2. Orden ───────────────────────────────────────────────────────────────────
do $$
declare
  r record;
  ms numeric;
begin
  -- «hernia»: no abre con congénitas ni con gangrena; en los ocho, ninguna congénita.
  assert (select d.descripcion from app.buscar_diagnosticos('hernia', 8) d limit 1) !~* 'congénit|con gangrena',
    'hernia abre con ' || (select d.descripcion from app.buscar_diagnosticos('hernia', 8) d limit 1);
  assert not exists (select from app.buscar_diagnosticos('hernia', 8) d where d.descripcion ~* 'congénit'), 'hernia congénita';
  -- Lo que empieza con «Otros/Otras» baja (fuera de ortopedia, que conserva su orden curado).
  assert (select d.descripcion from app.buscar_diagnosticos('apendice', 8) d limit 1) !~* '^otr[oa]s';
  -- Con coincidencias no se rellena con «solo se parece».
  assert pg_temp.codigos('colles') = array['S52.5'], 'colles: ' || pg_temp.codigos('colles')::text;
  assert not exists (select from unnest(pg_temp.codigos('fx cadera')) c where c !~ '^S72'),
    'fx cadera: ' || pg_temp.codigos('fx cadera')::text;
  -- Sin coincidencias, el parecido sigue rescatando errores de tecleo.
  assert (pg_temp.codigos('fractrua cadera'))[1] like 'S72%', 'fractrua cadera';
  assert (pg_temp.codigos('gonatrosis'))[1] like 'M17%', 'gonatrosis';
  -- Tope de tiempo (el de 880: 100 ms, mínimo de siete corridas).
  for r in select * from unnest(array['apendice', 'hernia', 'fracturas', 'luxaciones hombro', 'colles',
                                      'fx cadera', 'vesicula', 'fractrua cadera']) t loop
    ms := pg_temp.ms(r.t);
    assert ms < 100, format('«%s» tardó %s ms', r.t, round(ms, 1));
  end loop;
end $$;

-- ── 3. Piso: dos unidades ──────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000001005a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000001005a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000001005b1', '00000000-0000-0000-0000-0000001005a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000001005b2', '00000000-0000-0000-0000-0000001005a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values
  ('00000000-0000-0000-0000-0000001005b1', '00000000-0000-0000-0000-0000001005a1', 20),
  ('00000000-0000-0000-0000-0000001005b2', '00000000-0000-0000-0000-0000001005a2', 20);
select app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000001005b1');
select app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000001005b2');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000001005d1', true), ('00000000-0000-0000-0000-0000001005d2', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000001005c1', '00000000-0000-0000-0000-0000001005a1', '00000000-0000-0000-0000-0000001005b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000001005c2', '00000000-0000-0000-0000-0000001005a2', '00000000-0000-0000-0000-0000001005b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000001005c1', '00000000-0000-0000-0000-0000001005a1', '00000000-0000-0000-0000-0000001005b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000001005c2', '00000000-0000-0000-0000-0000001005a2', '00000000-0000-0000-0000-0000001005b2', null, 'R2');
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000001005b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000001005b2', 'personal') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000001005d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000001005d2', null, null)).id;
update public.sesiones_dispositivo set personal_declarado_id = '00000000-0000-0000-0000-0000001005c1'
 where id = '00000000-0000-0000-0000-0000001005d1';
update public.sesiones_dispositivo set personal_declarado_id = '00000000-0000-0000-0000-0000001005c2'
 where id = '00000000-0000-0000-0000-0000001005d2';
grant select on tok to authenticated;

-- Orden de B antes de que A use nada: igual al de la búsqueda general.
create temp table antes_b (texto text primary key, codigos text[]);
grant select, insert on antes_b to authenticated;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000001005d2');
insert into antes_b
  select t, pg_temp.codigos_piso(t) from unnest(array['fractura', 'humero', 'cadera', 'S42']) t;
do $$
begin
  assert (select bool_and(a.codigos = pg_temp.codigos(a.texto)) from antes_b a),
    'Piso sin uso ordena como la búsqueda general';
end $$;

-- A ingresa tres pacientes con S42.2 (fractura del húmero proximal) y uno con S42.3.
select pg_temp.como('00000000-0000-0000-0000-0000001005d1');
do $$
begin
  for i in 1..3 loop
    perform app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
      p_nombre_completo => 'Paciente Prueba 1005 ' || i, p_via_ingreso => 'urgencias',
      p_nss => '100500000' || i, p_agregado => '1M1970OR',
      p_diagnostico_cie10 => 'S42.2', p_lado => 'derecho', p_diagnostico_texto => 'Fractura de húmero proximal');
  end loop;
  perform app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Prueba 1005 4', p_via_ingreso => 'urgencias',
    p_nss => '1005000004', p_agregado => '2F1960OR',
    p_diagnostico_cie10 => 'S42.3', p_lado => 'izquierdo', p_diagnostico_texto => 'Fractura de diáfisis humeral');
end $$;

do $$
declare
  f text[];
begin
  -- En A, lo más usado sube dentro de su grupo...
  assert (pg_temp.codigos_piso('fractura'))[1] = 'S42.2', 'A fractura: ' || pg_temp.codigos_piso('fractura')::text;
  assert (pg_temp.codigos_piso('humero'))[1:2] = array['S42.2', 'S42.3'], 'A humero: ' || pg_temp.codigos_piso('humero')::text;
  -- ...también con el código tecleado, sin traer nada que no empiece con él...
  assert (pg_temp.codigos_piso('S42'))[1:2] = array['S42.2', 'S42.3'], 'A S42: ' || pg_temp.codigos_piso('S42')::text;
  assert (select bool_and(c like 'S42%') from unnest(pg_temp.codigos_piso('S42')) c);
  -- ...pero no salta grupos: lo que no trae las palabras no sube por usado.
  assert (pg_temp.codigos_piso('cadera'))[1] = 'S73.0';
  assert not ('S42.2' = any (pg_temp.codigos_piso('cadera')));
  -- La búsqueda general (Quirófano) no cambia con el uso de ningún servicio.
  assert (pg_temp.codigos('fractura'))[1] <> 'S42.2';
  -- Orden explícito: dos lecturas iguales; y las columnas de siempre.
  assert pg_temp.codigos_piso('fractura') = pg_temp.codigos_piso('fractura');
  -- «Frecuentes» del servicio sin escribir: S42.2, S42.3 y luego los de fábrica; igual que el embudo.
  select array_agg(x.cie10) into f from app.diagnosticos_frecuentes_ingreso() x;
  assert f[1:2] = array['S42.2', 'S42.3'] and cardinality(f) = 7, 'frecuentes A: ' || f::text;
  assert f = (select array_agg(j ->> 'cie10' order by o)
                from jsonb_array_elements(app.datos_para_ingreso() -> 'diagnosticos_frecuentes')
                     with ordinality x (j, o)), 'datos_para_ingreso trae los mismos frecuentes';
  assert (select bool_and(x.descripcion is not null) from app.diagnosticos_frecuentes_ingreso() x);
end $$;

-- B: su orden no cambió y sus frecuentes son los de fábrica.
select pg_temp.como('00000000-0000-0000-0000-0000001005d2');
do $$
declare f text[];
begin
  assert (select bool_and(a.codigos = pg_temp.codigos_piso(a.texto)) from antes_b a),
    'el uso de A cambió el orden de B';
  select array_agg(x.cie10) into f from app.diagnosticos_frecuentes_ingreso() x;
  assert f = array['S72.0', 'S72.1', 'S52.5', 'S82.8', 'S72.3', 'S82.2', 'S42.2'], 'frecuentes B: ' || f::text;
end $$;

-- Sin sesión o de fuera, nada; las internas no se pueden llamar.
select pg_temp.como(null);
select pg_temp.debe_fallar('select * from app.diagnosticos_frecuentes_ingreso()', 'sin sesión');
select pg_temp.debe_fallar($q$select * from app.buscar_diagnosticos_ingreso('fractura')$q$, 'sin sesión');
select pg_temp.como('00000000-0000-0000-0000-0000001005d1');
select pg_temp.debe_fallar($q$select * from app.buscar_diagnosticos_orden('fractura', 8, '00000000-0000-0000-0000-0000001005b2')$q$,
                           'la interna no recibe un servicio del cliente');
select pg_temp.debe_fallar($q$select * from app.uso_diagnosticos_servicio('00000000-0000-0000-0000-0000001005b2')$q$, 'interna');
select pg_temp.debe_fallar($q$select * from app.lista_diagnosticos_frecuentes('00000000-0000-0000-0000-0000001005b2')$q$, 'interna');
reset role;
set local role anon;
select pg_temp.debe_fallar('select * from app.diagnosticos_frecuentes_ingreso()', 'anónimo');
reset role;

rollback;
