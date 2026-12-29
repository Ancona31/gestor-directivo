-- Pruebas de 0340: «Sigue igual» de un toque, «Deshacer» de la actualización diaria (anular, sin
-- borrar) y la medición de uso. Dos unidades: la vecina no ve ni toca nada. Independiente de la
-- hora: todo es relativo a now() y a la fecha de bitácora que calcula la base.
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
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', case when usuario is null then '' else
           jsonb_build_object('sub', usuario)::text end, true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
-- Ingreso sin protocolo y en manejo conjunto con otro servicio (0556): pide la actualización diaria desde ya (no
-- depende de la hora de la guardia).
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language plpgsql as $$
declare e uuid;
begin
  e := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false,
    p_sin_alergias_conocidas => true) ->> 'estancia_id')::uuid;
  perform app.fn_a_cargo_otro_servicio(e, 'Manejo conjunto de prueba', 'Medicina Interna');
  return e;
end $$;
-- ¿Sale en «Sin actualizar hoy» de Hoy en el piso?
create or replace function pg_temp.sin_actualizar(n text) returns boolean
language sql as $$
  select exists (select from jsonb_array_elements(app.hoy_en_el_piso() -> 'pendientes_por_tipo') g,
                             jsonb_array_elements(g -> 'pacientes') x
                  where g ->> 'grupo' = 'sin_actualizar_hoy' and (x ->> 'estancia_id')::uuid = pg_temp.k(n))
$$;
-- ¿El censo lo da por actualizado hoy?
create or replace function pg_temp.actualizado_hoy(n text) returns boolean
language sql as $$
  select coalesce((f -> 'actualizacion' ->> 'hoy')::boolean, false)
    from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') f
   where (f ->> 'estancia_id')::uuid = pg_temp.k(n)
$$;

-- ── Datos: dos unidades, un jefe y dos residentes en A, un residente en B ──────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000340a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000340a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000340b1', '00000000-0000-0000-0000-0000000340a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000340b2', '00000000-0000-0000-0000-0000000340a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000340b1', '00000000-0000-0000-0000-0000000340a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000340b2', '00000000-0000-0000-0000-0000000340a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000340d' || n)::uuid, true from generate_series(1, 2) n;
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000340f1', false), ('00000000-0000-0000-0000-0000000340f2', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, requiere_segundo_factor) values
  ('00000000-0000-0000-0000-0000000340e1', '00000000-0000-0000-0000-0000000340a1', '00000000-0000-0000-0000-0000000340b1',
   'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000340f1', false),
  ('00000000-0000-0000-0000-0000000340e2', '00000000-0000-0000-0000-0000000340a2', '00000000-0000-0000-0000-0000000340b2',
   'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000340f2', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000340c1', '00000000-0000-0000-0000-0000000340a1', '00000000-0000-0000-0000-0000000340b1', 'residente', 'Residente Uno A'),
  ('00000000-0000-0000-0000-0000000340c3', '00000000-0000-0000-0000-0000000340a1', '00000000-0000-0000-0000-0000000340b1', 'residente', 'Residente Dos A'),
  ('00000000-0000-0000-0000-0000000340c2', '00000000-0000-0000-0000-0000000340a2', '00000000-0000-0000-0000-0000000340b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000340c1', '00000000-0000-0000-0000-0000000340a1', '00000000-0000-0000-0000-0000000340b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000340c3', '00000000-0000-0000-0000-0000000340a1', '00000000-0000-0000-0000-0000000340b1', null, 'R1'),
  ('00000000-0000-0000-0000-0000000340c2', '00000000-0000-0000-0000-0000000340a2', '00000000-0000-0000-0000-0000000340b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000340b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000340b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000340d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000340d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid, text, text, text, jsonb)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_anular_actualizacion(uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.uso_actualizaciones(date, date)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_anular_actualizacion(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.uso_actualizaciones(date, date)', 'EXECUTE');
  assert not has_table_privilege('authenticated', 'public.pendiente_actualizaciones', 'UPDATE, DELETE, INSERT');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000340d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000340c2');
select pg_temp.como('00000000-0000-0000-0000-0000000340d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000340c1');

-- ── «Sigue igual» de un toque y su «Deshacer» ──────────────────────────────────
do $$
declare r jsonb; id1 uuid;
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Uno', '3400000001'));
  perform pg_temp.guardar('b', pg_temp.ingresar('Dos', '3400000002'));
  assert pg_temp.sin_actualizar('a') and pg_temp.sin_actualizar('b'), 'los dos piden la actualización';
  assert not pg_temp.actualizado_hoy('a');

  -- De un toque solo «Sigue igual»; origen válido.
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'mejoro', p_origen => 'un_toque')$q$,
                                 pg_temp.k('a'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'sigue_igual', p_origen => 'lista')$q$,
                                 pg_temp.k('a'))) like '22023:%';

  r := app.fn_actualizacion_diaria(pg_temp.k('a'), 'sigue_igual', p_origen => 'un_toque');
  id1 := (r -> 'actualizacion' ->> 'id')::uuid;
  assert not (r ->> 'repetida')::boolean;
  assert r -> 'actualizacion' ->> 'origen' = 'un_toque', r::text;
  assert (r -> 'actualizacion' ->> 'creado_por')::uuid = '00000000-0000-0000-0000-0000000340c1', 'queda quién';
  assert not pg_temp.sin_actualizar('a') and pg_temp.actualizado_hoy('a'), 'sale de la lista y cuenta hoy';
  assert pg_temp.sin_actualizar('b'), 'el otro sigue en la lista';
  perform pg_temp.guardar('act_a', id1);

  -- Doble toque (u otra persona se adelantó): no se duplica.
  r := app.fn_actualizacion_diaria(pg_temp.k('a'), 'sigue_igual', p_origen => 'un_toque');
  assert (r ->> 'repetida')::boolean and (r -> 'actualizacion' ->> 'id')::uuid = id1;
  assert (select count(*) from public.pendiente_actualizaciones where estancia_id = pg_temp.k('a')) = 1;

  -- Deshacer: queda anulada (no se borra), con quién y cuándo, y vuelve a pedirse.
  r := app.fn_anular_actualizacion(id1);
  assert not (r ->> 'repetida')::boolean;
  assert (select anulada_en is not null and anulada_por = '00000000-0000-0000-0000-0000000340c1'
            from public.pendiente_actualizaciones where id = id1);
  assert pg_temp.sin_actualizar('a') and not pg_temp.actualizado_hoy('a'), 'vuelve a la lista';
  -- Deshacer dos veces: igual.
  assert (app.fn_anular_actualizacion(id1) ->> 'repetida')::boolean;

  -- Después del deshacer se puede volver a marcar (lo anulado no cuenta como «ya está»).
  r := app.fn_actualizacion_diaria(pg_temp.k('a'), 'sigue_igual', p_origen => 'un_toque');
  assert not (r ->> 'repetida')::boolean and (r -> 'actualizacion' ->> 'id')::uuid <> id1;
  assert not pg_temp.sin_actualizar('a');

  -- Desde el embudo (origen por omisión) sí se registran varias el mismo día.
  r := app.fn_actualizacion_diaria(pg_temp.k('b'), 'mejoro', 'Afebril');
  assert r -> 'actualizacion' ->> 'origen' = 'embudo';
  perform pg_temp.guardar('act_b', (r -> 'actualizacion' ->> 'id')::uuid);
  r := app.fn_actualizacion_diaria(pg_temp.k('b'), 'empeoro');
  assert (select count(*) from public.pendiente_actualizaciones where estancia_id = pg_temp.k('b')) = 2;
  -- Deshacer la última deja vigente la anterior.
  perform app.fn_anular_actualizacion((r -> 'actualizacion' ->> 'id')::uuid);
  assert (select f -> 'actualizacion' ->> 'valor' from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') f
           where (f ->> 'estancia_id')::uuid = pg_temp.k('b')) = 'mejoro';
  assert not pg_temp.sin_actualizar('b');

  -- La base no deja cambiar ni borrar nada más que anular (ni siquiera el dueño).
  reset role;
  assert pg_temp.error_de(format($q$update public.pendiente_actualizaciones set texto = 'x' where id = %L$q$, id1)) like 'P0001:%';
  assert pg_temp.error_de(format($q$update public.pendiente_actualizaciones set anulada_en = null, anulada_por = null where id = %L$q$, id1)) like 'P0001:%';
  assert pg_temp.error_de(format($q$delete from public.pendiente_actualizaciones where id = %L$q$, id1)) like 'P0001:%';
  set local role authenticated;
  -- Y queda en la bitácora de auditoría.
end $$;
reset role;
do $$
begin
  assert exists (select from auditoria.cambios c where c.tabla = 'public.pendiente_actualizaciones' and c.operacion = 'U'
                    and c.registro_id = pg_temp.k('act_a')), 'el deshacer queda en la auditoría';
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000340d1');

-- ── Quién deshace y cuál ───────────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  -- Otro residente (en el mismo aparato del piso, con su nombre) no deshace la de otro.
  perform pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000340c3');
  r := app.fn_actualizacion_diaria(pg_temp.k('b'), 'sigue_igual');
  perform pg_temp.guardar('act_c3', (r -> 'actualizacion' ->> 'id')::uuid);
  assert (r -> 'actualizacion' ->> 'creado_por')::uuid = '00000000-0000-0000-0000-0000000340c3';
  assert pg_temp.error_de(format($q$select app.fn_anular_actualizacion(%L)$q$, pg_temp.k('act_b'))) like '42501:%';
  perform pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000340c1');
  -- 0422: «Ya puede irse» también se deshace aquí y devuelve el estado que tenía.
  perform pg_temp.guardar('c', pg_temp.ingresar('Tres', '3400000003'));
  r := app.fn_actualizacion_diaria(pg_temp.k('c'), 'puede_irse');
  assert r ->> 'estado' = 'listo_para_alta';
  r := app.fn_anular_actualizacion((r -> 'actualizacion' ->> 'id')::uuid);
  assert r ->> 'estado' = 'en_evolucion', r::text;
end $$;

-- El jefe sí deshace la de otro (con su cuenta).
select pg_temp.como('00000000-0000-0000-0000-0000000340f1');
do $$
begin
  assert not (app.fn_anular_actualizacion(pg_temp.k('act_c3')) ->> 'repetida')::boolean;
  assert (select anulada_por = '00000000-0000-0000-0000-0000000340e1'
            from public.pendiente_actualizaciones where id = pg_temp.k('act_c3'));
end $$;

-- ── Medición (solo el jefe, solo su servicio) ──────────────────────────────────
do $$
declare m jsonb; fila jsonb; hoy date := current_date;
begin
  -- Ventana amplia alrededor de hoy: no depende de la hora (corte de las 07:00).
  m := app.uso_actualizaciones(hoy - 2, hoy + 1);
  select x into fila from jsonb_array_elements(m) x
   where (x ->> 'personal_id')::uuid = '00000000-0000-0000-0000-0000000340c1';
  -- Residente Uno A: vigentes = sigue igual de un toque (a) + mejoró (b); deshechas = el primer
  -- «sigue igual», el «empeoró» y (0422) el «ya puede irse» (c).
  assert (fila ->> 'total')::int = 2, fila::text;
  assert (fila ->> 'sigue_igual')::int = 1 and (fila ->> 'un_toque')::int = 1, fila::text;
  assert (fila ->> 'deshechas')::int = 3, fila::text;
  assert (fila ->> 'max_un_toque_2_min')::int = 1, fila::text;
  assert fila ->> 'nombre' = 'Residente Uno A';
  select x into fila from jsonb_array_elements(m) x
   where (x ->> 'personal_id')::uuid = '00000000-0000-0000-0000-0000000340c3';
  assert (fila ->> 'total')::int = 0 and (fila ->> 'deshechas')::int = 1, fila::text;
  assert pg_temp.error_de($q$select app.uso_actualizaciones(current_date, current_date - 1)$q$) like '22023:%';
  assert pg_temp.error_de($q$select app.uso_actualizaciones(current_date - 200, current_date)$q$) like '22023:%';
end $$;

-- Un residente no ve la medición.
select pg_temp.como('00000000-0000-0000-0000-0000000340d1');
do $$
begin
  assert pg_temp.error_de($q$select app.uso_actualizaciones(current_date - 1, current_date)$q$) like '42501:%';
end $$;

-- ── La unidad vecina no ve ni toca nada ────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000340d2');
do $$
begin
  assert (select count(*) from public.pendiente_actualizaciones
           where estancia_id in (pg_temp.k('a'), pg_temp.k('b'), pg_temp.k('c'))) = 0;
  assert pg_temp.error_de(format($q$select app.fn_anular_actualizacion(%L)$q$, pg_temp.k('act_b'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'sigue_igual', p_origen => 'un_toque')$q$,
                                 pg_temp.k('b'))) like 'P0002:%';
  assert not pg_temp.sin_actualizar('a') and not pg_temp.sin_actualizar('b'), 'no ve la lista de la vecina';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000340f2');
do $$
begin
  assert app.uso_actualizaciones(current_date - 2, current_date + 1) = '[]'::jsonb,
         'el jefe vecino no ve el uso de A';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000340d1');
do $$
begin
  assert (select anulada_en is null from public.pendiente_actualizaciones where id = pg_temp.k('act_b')),
         'la vecina no anuló nada';
end $$;

-- Sin sesión de captura, nada.
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_anular_actualizacion(%L)$q$, pg_temp.k('act_b'))) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'sigue_igual', p_origen => 'un_toque')$q$,
                                 pg_temp.k('b'))) like '42501:%';
end $$;
reset role;

rollback;
