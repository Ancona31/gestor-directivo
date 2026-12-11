-- Pruebas de 0871 (Quirófano, I2: costuras entre el hospital de Q1 y los festivos de Q1F). Dos
-- unidades: A (Ortopedia A; sin anfitrión: la estrena su jefe titular) y B (Ortopedia B; su
-- anfitrión lo estrenó Acceso, sembrado aquí por operador DESPUÉS de las migraciones), la vecina.
-- 1. Estrenar el quirófano siembra la jornada electoral 2027 (la migración 0870 solo la sembró en
--    las unidades que ya tenían anfitrión); estrenar otra vez no la duplica; anulada, no revive.
-- 2. La unidad cuyo anfitrión estrenó Acceso la recibe en la primera configuración del quirófano.
-- 3. La huella cuenta los festivos de la unidad (dentro y fuera del rango visible) y no los de la
--    vecina. (La guarda 22 de 999_guardas_globales.sql cubre que ninguna tabla con el disparador
--    `quirofano` quede fuera de la huella.)
-- 4. La vecina no ve ni toca nada: ni la siembra, ni los festivos, ni anula ids de A.
begin;
set constraints all immediate;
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000871' || n)::uuid $$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
-- Festivos de una unidad, como postgres (sin RLS): «fecha nombre cambio de_fabrica(t/f) anulado(t/f)».
create or replace function pg_temp.filas(unidad text) returns text
language sql stable security definer as $$
  select coalesce(string_agg(format('%s %s %s %s %s', f.fecha, f.nombre, f.cambio, f.de_fabrica,
                                    f.anulado_en is not null), ', ' order by f.fecha, f.creado_en), '')
    from public.festivos f where f.unidad_id = pg_temp.u(unidad)
$$;
create temp table huellas (quien text primary key, v text);
create temp table ids (clave text primary key, id uuid, version integer);

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'),
  (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2'));
-- B: anfitrión estrenado por Acceso (operador), sin pasar por el quirófano ni por la migración.
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on huellas, ids to authenticated;

do $$
begin
  -- Nadie tiene festivos todavía: ni A (sin anfitrión) ni B (estrenado después de 0870).
  assert pg_temp.filas('a1') = '' and pg_temp.filas('a2') = '', pg_temp.filas('a1') || ' / ' || pg_temp.filas('a2');
end $$;

-- ── 1. Estrenar siembra la jornada electoral; idempotente; lo anulado no revive ─────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  assert pg_temp.filas('a1') = '2027-06-06 Jornada electoral federal agregado t f', pg_temp.filas('a1');
  assert (select string_agg(f.fecha || ' ' || f.nombre, ', ') from app.festivos_de('2027-06-01', '2027-06-30') f)
         = '2027-06-06 Jornada electoral federal';
  -- Es domingo: no cambia los días hábiles, pero se ve en el tablero.
  -- Estrenar otra vez no la duplica.
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  assert pg_temp.filas('a1') = '2027-06-06 Jornada electoral federal agregado t f', pg_temp.filas('a1');
  -- B no recibió nada por el estreno de A.
  assert pg_temp.filas('a2') = '', pg_temp.filas('a2');
  -- El jefe la apaga; estrenar otra vez no la revive.
  insert into ids select 'jornada_a', f.id, f.version from public.festivos f where f.fecha = '2027-06-06';
  perform app.fn_anular_festivo((select id from ids where clave = 'jornada_a'), (select version from ids where clave = 'jornada_a'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  assert pg_temp.filas('a1') = '2027-06-06 Jornada electoral federal agregado t t', pg_temp.filas('a1');
  assert not exists (select from app.festivos_de('2027-06-01', '2027-06-30'));
end $$;

-- ── 2. Anfitrión estrenado por Acceso: la recibe en la primera configuración del quirófano ───────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_guardar_sala(null, '{"nombre": "Sala B"}', null);
  assert pg_temp.filas('a2') = '2027-06-06 Jornada electoral federal agregado t f', pg_temp.filas('a2');
  -- Configurar otra vez (y estrenar) no la duplica.
  perform app.fn_guardar_sala(null, '{"nombre": "Sala B2"}', null);
  assert app.fn_estrenar_quirofano() = pg_temp.u('b2');
  assert pg_temp.filas('a2') = '2027-06-06 Jornada electoral federal agregado t f', pg_temp.filas('a2');
  -- Lo de A sigue como lo dejó su jefe.
  assert pg_temp.filas('a1') = '2027-06-06 Jornada electoral federal agregado t t', pg_temp.filas('a1');
end $$;

-- ── 3. La huella cuenta los festivos de la unidad, no los de la vecina ──────────────────────────
-- (Todo corre en una transacción: el xmin de las filas no cambia al actualizarlas, por eso cada
-- paso agrega una fila nueva.)
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  insert into huellas values ('a', app.quirofano_version('2027-01-04', '2027-02-28'));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  insert into huellas values ('b', app.quirofano_version('2027-01-04', '2027-02-28'));
  -- A agrega un festivo dentro del rango visible.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  insert into ids values ('reyes_a', app.fn_guardar_festivo('2027-01-06', 'Día de Reyes', 'agregado'), 1);
  assert app.quirofano_version('2027-01-04', '2027-02-28') <> (select v from huellas where quien = 'a'),
    'un festivo del rango mueve la huella';
  update huellas set v = app.quirofano_version('2027-01-04', '2027-02-28') where quien = 'a';
  -- Y uno fuera del rango (mueve los días hábiles de esperas que empezaron antes).
  perform app.fn_guardar_festivo('2026-12-12', 'Día de la Virgen de Guadalupe', 'agregado');
  assert app.quirofano_version('2027-01-04', '2027-02-28') <> (select v from huellas where quien = 'a'),
    'un festivo fuera del rango también mueve la huella';
  -- Nada de eso mueve la huella de B.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.quirofano_version('2027-01-04', '2027-02-28') = (select v from huellas where quien = 'b'),
    'los festivos de A no mueven la huella de B';
  -- Lo propio de B sí mueve la suya.
  perform app.fn_guardar_festivo('2027-02-15', 'Festivo local de B', 'agregado');
  assert app.quirofano_version('2027-01-04', '2027-02-28') <> (select v from huellas where quien = 'b');
end $$;

-- ── 4. La vecina no ve ni toca nada de A ─────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  -- Directo: solo las filas de B.
  assert not exists (select from public.festivos f where f.unidad_id <> pg_temp.u('a2'));
  assert (select count(*) from public.festivos) = 2;
  -- Lecturas: lo de A no aparece en B.
  assert not exists (select from app.festivos_de('2026-12-01', '2027-12-31') f
                      where f.fecha in ('2026-12-12', '2027-01-06'));
  assert exists (select from app.festivos_de('2027-06-01', '2027-06-30') f where f.fecha = '2027-06-06');
  -- Anular un festivo vigente de A con su id y su versión: para B no existe.
  assert pg_temp.error_de(format('select app.fn_anular_festivo(%L, 1)',
                                 (select id from ids where clave = 'reyes_a'))) = 'P0002';
  -- Lo que B guarda en la misma fecha va a B, no a A.
  perform app.fn_guardar_festivo('2027-01-06', 'Reyes en B', 'agregado');
  perform app.fn_anular_festivo((select f.id from public.festivos f where f.fecha = '2027-01-06'), 1);
  -- Y A no ve lo de B.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not exists (select from public.festivos f where f.unidad_id <> pg_temp.u('a1'));
  assert not exists (select from app.festivos_de('2027-02-01', '2027-02-28') f where f.fecha = '2027-02-15');
end $$;
reset role;
do $$
begin
  -- B sigue con lo suyo; lo de A, intacto (Reyes de A sigue vigente: B solo anuló el suyo).
  assert pg_temp.filas('a1') = '2026-12-12 Día de la Virgen de Guadalupe agregado f f, '
                               '2027-01-06 Día de Reyes agregado f f, '
                               '2027-06-06 Jornada electoral federal agregado t t', pg_temp.filas('a1');
  assert pg_temp.filas('a2') = '2027-01-06 Reyes en B agregado f t, '
                               '2027-02-15 Festivo local de B agregado f f, '
                               '2027-06-06 Jornada electoral federal agregado t f', pg_temp.filas('a2');
end $$;

rollback;
