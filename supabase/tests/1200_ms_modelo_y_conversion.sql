-- Pruebas de 1200–1201 (Mi servicio por bloques, S0): el modelo y la conversión de salas fijas.
-- Dos unidades: A (a1): Ortopedia A (b1, TyO); B (a2): Ortopedia B (b2, TyO), la vecina.
--   A: S1 fija de TyO con chips «Todos» (lo que hizo Ángel el 19-dic); S3 sin fija con «Todos»; S4 sin
--      fija con {CG, URO, GyO}; S5 sin fija con {URO} (lista de uno).
--   B: SB fija de TyO con «Todos».
-- 1. Forma: columnas nuevas, tabla de préstamos con RLS activa y forzada, sin escritura directa.
-- 2. Conversión de A: S1 queda propia de TyO; S3 y S4 de la colegiada; S5 propia de URO. B intacta.
-- 3. app.sala_propia_de no ve salas de otra unidad; colocada_* al crear; registro con tipos nuevos.
-- Ninguna prueba depende de la hora del día.
begin;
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001200' || n)::uuid $$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.chips(sala uuid) returns uuid[]
language sql stable security definer as $$
  select coalesce(array_agg(p.servicio_hospital_id order by p.servicio_hospital_id), '{}')
    from public.sala_servicios_permitidos p where p.sala_id = sala and p.anulado_en is null
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1200', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1200', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 20, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2'));
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1', 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.guardar('s3', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 3'), null));
  perform pg_temp.guardar('s4', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 4'), null));
  perform pg_temp.guardar('s5', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 5'), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala B', 'fija', pg_temp.sh('a2', 'TyO')), null));
end $$;
reset role;
-- Chips como los dejó la configuración: S1 y SB «Todos» (la fija ya no cierra la sala, 1186), S4 de
-- tres servicios y S5 de uno solo.
update public.salas set admite = 'todos' where id in (pg_temp.k('s1'), pg_temp.k('sb'));
update public.sala_servicios_permitidos set anulado_en = now() where sala_id in (pg_temp.k('s1'), pg_temp.k('sb'));
update public.salas set admite = 'lista' where id in (pg_temp.k('s4'), pg_temp.k('s5'));
insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
select pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.k(x.s), pg_temp.sh('a1', x.a)
  from (values ('s4', 'CG'), ('s4', 'URO'), ('s4', 'GyO'), ('s5', 'URO')) x (s, a);

-- ── 1. Forma ────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  assert (select q.tiempo_sala_min from public.quirofano_unidad q where q.unidad_id = pg_temp.u('a1')) = 120;
  assert not (select s.ofrece_libres from public.salas s where s.id = pg_temp.k('s1'));
  assert exists (select from information_schema.columns
                  where table_schema = 'public' and table_name = 'programaciones_quirofano' and column_name = 'colocada_en');
  assert (select c.relrowsecurity and c.relforcerowsecurity from pg_class c where c.oid = 'public.mesa_prestamos'::regclass);
  assert not has_table_privilege('authenticated', 'public.mesa_prestamos', 'select');
  assert not has_table_privilege('authenticated', 'public.mesa_prestamos', 'insert');
  assert not has_table_privilege('authenticated', 'public.mesa_prestamos', 'update');
  assert not has_table_privilege('authenticated', 'public.mesa_prestamos', 'delete');
  -- Todo único con la unidad.
  assert (select bool_and(pg_get_indexdef(i.indexrelid) like '%unidad_id%') from pg_index i
           where i.indrelid = 'public.mesa_prestamos'::regclass and i.indisunique and not i.indisprimary);
  assert pg_get_constraintdef((select c.oid from pg_constraint c where c.conname = 'mesa_registro_tipo_check'))
         like '%prestado_tomado%programado_ms%';
  -- Lo interno no se ejecuta desde la app.
  assert not has_function_privilege('authenticated', 'app.ms_convertir_fijas(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.sala_propia_de(uuid, uuid)', 'EXECUTE');
end $$;

-- ── 2. Conversión (unidad A) ────────────────────────────────────────────────────────────────────
do $$
begin
  -- Antes: solo S5 es propia (lista de uno, regla pura).
  assert app.sala_propia_de(pg_temp.u('a1'), pg_temp.k('s1')) is null;
  assert app.sala_propia_de(pg_temp.u('a1'), pg_temp.k('s5')) = pg_temp.sh('a1', 'URO');
  assert app.ms_convertir_fijas(pg_temp.u('a1')) = 1;
  -- S1 fija de TyO con «Todos» → chips = {TyO} → sala propia de TyO; ofrece apagado.
  assert (select s.admite from public.salas s where s.id = pg_temp.k('s1')) = 'lista';
  assert pg_temp.chips(pg_temp.k('s1')) = array[pg_temp.sh('a1', 'TyO')];
  assert app.sala_propia_de(pg_temp.u('a1'), pg_temp.k('s1')) = pg_temp.sh('a1', 'TyO');
  assert not (select s.ofrece_libres from public.salas s where s.id = pg_temp.k('s1'));
  -- S3 «Todos» y S4 {CG, URO, GyO}: de la colegiada. S5 {URO}: propia de URO.
  assert app.sala_propia_de(pg_temp.u('a1'), pg_temp.k('s3')) is null;
  assert app.sala_propia_de(pg_temp.u('a1'), pg_temp.k('s4')) is null;
  assert cardinality(pg_temp.chips(pg_temp.k('s4'))) = 3;
  assert app.sala_propia_de(pg_temp.u('a1'), pg_temp.k('s5')) = pg_temp.sh('a1', 'URO');
  -- Idempotente: otra vez no cambia nada.
  assert app.ms_convertir_fijas(pg_temp.u('a1')) = 1;
  assert pg_temp.chips(pg_temp.k('s1')) = array[pg_temp.sh('a1', 'TyO')];
  -- La vecina, intacta: SB sigue con «Todos» (de la colegiada).
  assert (select s.admite from public.salas s where s.id = pg_temp.k('sb')) = 'todos';
  assert pg_temp.chips(pg_temp.k('sb')) = '{}';
  assert app.sala_propia_de(pg_temp.u('a2'), pg_temp.k('sb')) is null;
  -- Con la unidad equivocada, nada.
  assert app.sala_propia_de(pg_temp.u('a2'), pg_temp.k('s1')) is null;
  assert app.sala_propia_de(pg_temp.u('a1'), pg_temp.k('sb')) is null;
  -- Quitar un servicio de la lista hace propia la sala al instante (lectura derivada).
  update public.sala_servicios_permitidos set anulado_en = now()
   where sala_id = pg_temp.k('s4') and servicio_hospital_id <> pg_temp.sh('a1', 'GyO');
  assert app.sala_propia_de(pg_temp.u('a1'), pg_temp.k('s4')) = pg_temp.sh('a1', 'GyO');
  -- Convertir B ahora (unidad por unidad): solo B cambia.
  assert app.ms_convertir_fijas(pg_temp.u('a2')) = 1;
  assert app.sala_propia_de(pg_temp.u('a2'), pg_temp.k('sb')) = pg_temp.sh('a2', 'TyO');
end $$;

-- ── 3. Préstamos: la vecina no ve ni escribe ────────────────────────────────────────────────────
insert into public.mesa_prestamos (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio,
                                   prestado_por)
values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'TyO'), pg_temp.k('s1'),
        app.hoy_de_la_unidad(pg_temp.u('a1')) + 3, 'matutino', 2, pg_temp.u('e1'));
do $$
begin
  -- Un préstamo vivo por espacio (el primero gana).
  assert pg_temp.error_de(format($q$insert into public.mesa_prestamos (unidad_id, servicio_id, servicio_hospital_id,
           sala_id, fecha, turno, espacio, prestado_por) values (%L, %L, %L, %L, %L, 'matutino', 2, %L)$q$,
           pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.sh('a1', 'TyO'), pg_temp.k('s1'),
           app.hoy_de_la_unidad(pg_temp.u('a1')) + 3, pg_temp.u('e1'))) like '23505:%';
  -- Una sala de otra unidad: la llave compuesta lo impide.
  assert pg_temp.error_de(format($q$insert into public.mesa_prestamos (unidad_id, servicio_id, servicio_hospital_id,
           sala_id, fecha, turno, espacio, prestado_por) values (%L, %L, %L, %L, %L, 'matutino', 1, %L)$q$,
           pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.sh('a2', 'TyO'), pg_temp.k('s1'),
           app.hoy_de_la_unidad(pg_temp.u('a2')) + 3, pg_temp.u('e2'))) like '23503:%';
  -- No se cambia de lugar.
  assert pg_temp.error_de(format($q$update public.mesa_prestamos set espacio = 1 where sala_id = %L$q$, pg_temp.k('s1')))
         like 'P0001:%';
end $$;
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de('select count(*) from public.mesa_prestamos') like '42501:%';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de('select count(*) from public.mesa_prestamos') like '42501:%';
end $$;
reset role;
-- La cadena cuenta el préstamo libre como el tiempo de sala de A (120) en su espacio.
do $$
declare
  h jsonb := app.mesa_horas(pg_temp.u('a1'), pg_temp.k('s1'), app.hoy_de_la_unidad(pg_temp.u('a1')) + 3, 'matutino', null);
begin
  assert (h ->> 'suma')::int = 120 and h -> 'ocupados' = '[2]'::jsonb, h::text;
  -- Para la vecina (otra unidad), el mismo lugar no tiene nada.
  h := app.mesa_horas(pg_temp.u('a2'), pg_temp.k('s1'), app.hoy_de_la_unidad(pg_temp.u('a1')) + 3, 'matutino', null);
  assert (h ->> 'suma')::int = 0, h::text;
end $$;

rollback;
