-- Pruebas de 0550: «Diferir alta».
--   · Solo a un paciente de alta (prealta, listo para alta, alta demorada): la base no confía en el
--     cliente. Pasa a «en evolución» (no al estado de antes) con «Se difirió el alta».
--   · ¿Está grave? Sí → grave con su motivo (obligatorio si no lo tenía); No → no toca la marca.
--   · El alta iniciada (0530) se cancela a nombre de quien difiere; la prealta del operado y el
--     «Ya puede irse» también se difieren.
--   · Agregar un pendiente a un paciente de alta no cambia nada por sí solo (el «No, sigue de alta»).
--   · Idempotente por clave; auditada (quién y cuándo); «Deshacer» 10 minutos, quien la difirió o el
--     jefe: regresa el estado, el reloj de la prealta, la gravedad y el alta iniciada con su día.
-- Dos unidades: la vecina no ve ni toca nada. Sin depender de la hora.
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
-- Ingresa sin protocolo (manejo médico: «en evolución»), sin pendientes.
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura de C6 estable',
    p_diagnostico_cie10 => 'S12.2', p_cama => cama, p_ingreso_en => now() - interval '3 days',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(id uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = $1 $$;
create or replace function pg_temp.vigente(estancia uuid) returns integer
language sql as $$
  select count(*)::integer from public.altas_iniciadas
   where estancia_id = estancia and cancelada_en is null and terminada_en is null
$$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000550a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000550a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000550b1', '00000000-0000-0000-0000-0000000550a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000550b2', '00000000-0000-0000-0000-0000000550a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000550b1', '00000000-0000-0000-0000-0000000550a1', 16, '{}'),
  ('00000000-0000-0000-0000-0000000550b2', '00000000-0000-0000-0000-0000000550a2', 10, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000550a1'::uuid, '00000000-0000-0000-0000-0000000550b1'::uuid, (100 + n)::text, n
    from generate_series(1, 16) n
  union all
  select '00000000-0000-0000-0000-0000000550a2'::uuid, '00000000-0000-0000-0000-0000000550b2'::uuid, (200 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000550f1', false), ('00000000-0000-0000-0000-0000000550f2', false),
  ('00000000-0000-0000-0000-0000000550d1', true), ('00000000-0000-0000-0000-0000000550d2', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000550e1', '00000000-0000-0000-0000-0000000550a1',
   '00000000-0000-0000-0000-0000000550b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000550f1'),
  ('00000000-0000-0000-0000-0000000550e2', '00000000-0000-0000-0000-0000000550a2',
   '00000000-0000-0000-0000-0000000550b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000550f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000550c1', '00000000-0000-0000-0000-0000000550a1', '00000000-0000-0000-0000-0000000550b1', 'residente', 'Residente Prueba Uno'),
  ('00000000-0000-0000-0000-0000000550c2', '00000000-0000-0000-0000-0000000550a1', '00000000-0000-0000-0000-0000000550b1', 'residente', 'Residente Prueba Dos');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000550c1', '00000000-0000-0000-0000-0000000550a1', '00000000-0000-0000-0000-0000000550b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000550c2', '00000000-0000-0000-0000-0000000550a1', '00000000-0000-0000-0000-0000000550b1', null, 'R1');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000550b1') as a;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000550d1', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000550d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
declare t text := 'public.altas_diferidas'; f text;
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
  assert has_table_privilege('authenticated', t, 'SELECT'), t;
  assert not has_table_privilege('authenticated', t, 'INSERT') and not has_table_privilege('authenticated', t, 'UPDATE')
     and not has_table_privilege('authenticated', t, 'DELETE') and not has_table_privilege('anon', t, 'SELECT'), t;
  assert (select count(*) from information_schema.columns c
           where c.table_schema = 'public' and c.table_name = 'altas_diferidas'
             and c.column_name in ('unidad_id', 'servicio_id') and c.is_nullable = 'NO') = 2;
  foreach f in array array['app.fn_diferir_alta(uuid, boolean, text, uuid, uuid)',
                           'app.fn_deshacer_diferir_alta(uuid)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  assert not has_function_privilege('authenticated', 'app.alta_diferida_fija()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.estados_de_alta()', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000550d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000550c1');

-- ── 1. Solo a un paciente de alta ──────────────────────────────────────────────
do $$
declare e uuid;
begin
  e := pg_temp.guardar('a', pg_temp.ingresar('Diferida', '5500000001', '101'));
  assert (pg_temp.e(e)).estado = 'en_evolucion';
  assert pg_temp.error_de(format($q$select app.fn_diferir_alta(%L, false)$q$, e)) like 'P0001:%no está de alta%';
  assert pg_temp.error_de(format($q$select app.fn_diferir_alta(%L, false)$q$, gen_random_uuid())) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_diferir_alta(%L, null)$q$, e)) like '22023:%'
      or pg_temp.error_de(format($q$select app.fn_diferir_alta(%L, null)$q$, e)) like 'P0001:%';
end $$;

-- ── 2. Alta iniciada para mañana + pendiente → «Sí, diferir» · no grave ─────────
do $$
declare e uuid := pg_temp.k('a'); r jsonb; alta uuid; p uuid; d public.altas_diferidas; x public.estancias;
begin
  r := app.fn_dar_de_alta(e, 1);
  alta := pg_temp.guardar('a_alta', (r ->> 'alta_id')::uuid);
  assert (pg_temp.e(e)).estado = 'prealta';
  -- Se complica: se le agrega un pendiente. Solo con eso sigue de alta («No, sigue de alta»).
  p := pg_temp.guardar('a_p', (app.fn_crear_pendiente(e, 'interconsulta', 'Medicina Interna')).id);
  assert (pg_temp.e(e)).estado = 'prealta' and pg_temp.vigente(e) = 1;
  -- Sin motivo y no grave: va.
  x := pg_temp.e(e);
  r := app.fn_diferir_alta(e, false, null, p, '00000000-0000-0000-0000-0000000550aa');
  assert not (r ->> 'repetido')::boolean and r ->> 'estado' = 'en_evolucion' and not (r ->> 'grave')::boolean, r;
  perform pg_temp.guardar('a_dif', (r ->> 'diferida_id')::uuid);
  assert (pg_temp.e(e)).estado = 'en_evolucion' and (pg_temp.e(e)).estado_motivo = 'Se difirió el alta'
     and (pg_temp.e(e)).prealta_hasta is null and not (pg_temp.e(e)).grave, (pg_temp.e(e))::text;
  -- El alta iniciada quedó cancelada por quien difirió (no «terminada por estado»).
  assert pg_temp.vigente(e) = 0;
  assert (select cancelada_por = '00000000-0000-0000-0000-0000000550c1' and terminada_en is null
            from public.altas_iniciadas where id = alta);
  -- Quién y cuándo, desde qué estado y el pendiente que lo motivó.
  select * into d from public.altas_diferidas where id = (r ->> 'diferida_id')::uuid;
  assert d.diferida_por = '00000000-0000-0000-0000-0000000550c1' and d.estado_previo = 'prealta'
     and d.prealta_hasta_previo = x.prealta_hasta and d.alta_iniciada_id = alta and d.pendiente_id = p
     and not d.grave and d.diferida_en <= now(), d::text;
  -- En la auditoría.
  reset role;
  assert exists (select from auditoria.cambios c where c.tabla = 'public.altas_diferidas'
                   and c.registro_id = d.id), 'Sin auditoría';
  set local role authenticated;
  -- Doble toque: lo mismo. Otra vez sin clave: ya no está de alta.
  assert (app.fn_diferir_alta(e, false, null, p, '00000000-0000-0000-0000-0000000550aa') ->> 'repetido')::boolean;
  assert pg_temp.error_de(format($q$select app.fn_diferir_alta(%L, false)$q$, e)) like 'P0001:%no está de alta%';
  -- Sin escritura directa.
  assert pg_temp.error_de(format($q$update public.altas_diferidas set grave = true where id = %L$q$, d.id))
    like '42501:%';
  -- Ya en evolución con un pendiente: «Dar de alta» no (todavía tiene pendientes).
  assert pg_temp.error_de(format($q$select app.fn_dar_de_alta(%L, 0)$q$, e)) like 'P0001:%pendientes%';
end $$;

-- ── 3. Deshacer: vuelve la prealta con su reloj y el alta iniciada con su día ───
do $$
declare e uuid := pg_temp.k('a'); r jsonb; d public.altas_diferidas; a public.altas_iniciadas;
begin
  select * into d from public.altas_diferidas where id = pg_temp.k('a_dif');
  -- Otro residente no lo deshace.
  perform pg_temp.como('00000000-0000-0000-0000-0000000550d2');
  perform pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000550c2');
  assert pg_temp.error_de(format($q$select app.fn_deshacer_diferir_alta(%L)$q$, d.id)) like '42501:%';
  perform pg_temp.como('00000000-0000-0000-0000-0000000550d1');
  perform pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000550c1');
  r := app.fn_deshacer_diferir_alta(d.id);
  assert r ->> 'estado' = 'prealta' and not (r ->> 'repetido')::boolean, r;
  assert (pg_temp.e(e)).prealta_hasta = d.prealta_hasta_previo and (pg_temp.e(e)).estado_motivo = d.estado_motivo_previo,
    (pg_temp.e(e))::text;
  select * into a from public.altas_iniciadas
   where estancia_id = e and cancelada_en is null and terminada_en is null;
  assert a.id is not null and a.id <> pg_temp.k('a_alta')
     and a.fecha = (select fecha from public.altas_iniciadas where id = pg_temp.k('a_alta'))
     and a.iniciada_por = '00000000-0000-0000-0000-0000000550c1', a::text;
  assert (app.fn_deshacer_diferir_alta(d.id) ->> 'repetido')::boolean;
  -- El pendiente se queda.
  assert (select estado = 'abierto' from public.pendientes where id = pg_temp.k('a_p'));
end $$;

-- ── 4. «Sí, está grave»: motivo obligatorio; queda grave; deshacer lo quita ──────
do $$
declare e uuid := pg_temp.k('a'); r jsonb;
begin
  assert pg_temp.error_de(format($q$select app.fn_diferir_alta(%L, true)$q$, e)) like '22023:%requiere motivo%';
  assert pg_temp.error_de(format($q$select app.fn_diferir_alta(%L, true, '   ')$q$, e)) like '22023:%requiere motivo%';
  r := app.fn_diferir_alta(e, true, '  Sangrado   activo ');
  assert r ->> 'estado' = 'en_evolucion' and (r ->> 'grave')::boolean, r;
  assert (pg_temp.e(e)).grave and (pg_temp.e(e)).grave_motivo = 'Sangrado activo' and (pg_temp.e(e)).grave_desde is not null;
  assert (select grave and grave_motivo = 'Sangrado activo' and not grave_previo
            from public.altas_diferidas where id = (r ->> 'diferida_id')::uuid);
  -- El jefe también puede deshacerlo.
  perform pg_temp.como('00000000-0000-0000-0000-0000000550f1');
  r := app.fn_deshacer_diferir_alta((r ->> 'diferida_id')::uuid);
  assert r ->> 'estado' = 'prealta' and not (pg_temp.e(e)).grave and (pg_temp.e(e)).grave_motivo is null,
    (pg_temp.e(e))::text;
  perform pg_temp.como('00000000-0000-0000-0000-0000000550d1');
  perform pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000550c1');
end $$;

-- ── 5. Ya grave: «Sí» sin motivo conserva el suyo; «No» no le quita la marca ─────
do $$
declare e uuid; r jsonb;
begin
  e := pg_temp.guardar('b', pg_temp.ingresar('Grave', '5500000002', '102'));
  perform app.fn_marcar_grave(e, true, 'Posinfartado');
  perform app.fn_dar_de_alta(e, 0);
  assert (pg_temp.e(e)).estado = 'listo_para_alta';
  r := app.fn_diferir_alta(e, true);
  assert (pg_temp.e(e)).grave and (pg_temp.e(e)).grave_motivo = 'Posinfartado' and r ->> 'estado' = 'en_evolucion', r;
  perform app.fn_deshacer_diferir_alta((r ->> 'diferida_id')::uuid);
  assert (pg_temp.e(e)).estado = 'listo_para_alta' and (pg_temp.e(e)).grave;
  r := app.fn_diferir_alta(e, false);
  assert (pg_temp.e(e)).grave and (pg_temp.e(e)).grave_motivo = 'Posinfartado';
end $$;

-- ── 6. «Ya puede irse» (sin alta iniciada) y la prealta del operado también ──────
do $$
declare e uuid; r jsonb;
begin
  e := pg_temp.guardar('c', pg_temp.ingresar('Puede irse', '5500000003', '103'));
  perform app.fn_actualizacion_diaria(e, 'puede_irse', null);
  assert (pg_temp.e(e)).estado = 'listo_para_alta' and pg_temp.vigente(e) = 0, (pg_temp.e(e))::text;
  r := app.fn_diferir_alta(e, false);
  assert r ->> 'estado' = 'en_evolucion' and r -> 'alta_iniciada_id' = 'null'::jsonb, r;
  assert (select estado_previo = 'listo_para_alta' and alta_iniciada_id is null
            from public.altas_diferidas where id = (r ->> 'diferida_id')::uuid);
end $$;
reset role;
-- La prealta del operado (salida del quirófano: reloj de 24 h), puesta como dueño.
set local session_replication_role = replica;
update public.estancias set estado = 'prealta', estado_manual = true, estado_motivo = 'Prealta (salida del operado)',
       prealta_hasta = now() + interval '20 hours'
 where id = pg_temp.k('c');
set local session_replication_role = origin;
set local role authenticated;
do $$
declare e uuid := pg_temp.k('c'); r jsonb; reloj timestamptz := (pg_temp.e(pg_temp.k('c'))).prealta_hasta;
begin
  r := app.fn_diferir_alta(e, false);
  assert (pg_temp.e(e)).estado = 'en_evolucion' and (pg_temp.e(e)).prealta_hasta is null;
  perform app.fn_deshacer_diferir_alta((r ->> 'diferida_id')::uuid);
  assert (pg_temp.e(e)).estado = 'prealta' and (pg_temp.e(e)).prealta_hasta = reloj
     and (pg_temp.e(e)).estado_motivo = 'Prealta (salida del operado)', (pg_temp.e(e))::text;
end $$;

-- ── 7. Deshacer: después de 10 minutos, o si ya cambió el estado, no ─────────────
do $$
declare e uuid := pg_temp.k('c'); r jsonb;
begin
  r := app.fn_diferir_alta(e, false);
  perform pg_temp.guardar('c_dif', (r ->> 'diferida_id')::uuid);
end $$;
reset role;
set local session_replication_role = replica;
update public.altas_diferidas set diferida_en = now() - interval '11 minutes' where id = pg_temp.k('c_dif');
set local session_replication_role = origin;
set local role authenticated;
do $$ begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_diferir_alta(%L)$q$, pg_temp.k('c_dif')))
    like 'P0001:%10 minutos%';
end $$;

-- ── 8. La vecina no ve ni toca nada ──────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000550f2');
do $$
declare b uuid; r jsonb;
begin
  assert not exists (select from public.altas_diferidas);
  assert pg_temp.error_de(format($q$select app.fn_diferir_alta(%L, false)$q$, pg_temp.k('b'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_diferir_alta(%L)$q$, pg_temp.k('a_dif'))) like 'P0002:%';
  -- Un pendiente ajeno no se liga a su paciente.
  b := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Vecina',
         p_via_ingreso => 'urgencias', p_nss => '5500000009', p_agregado => '1M1960OR',
         p_diagnostico_texto => 'Fractura de C6 estable', p_cama => '201', p_comorbilidades => '{}',
         p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => false) ->> 'estancia_id')::uuid;
  perform app.fn_dar_de_alta(b, 0);
  assert pg_temp.error_de(format($q$select app.fn_diferir_alta(%L, false, null, %L)$q$, b, pg_temp.k('a_p')))
    like 'P0002:%';
  -- Su propia diferida, con la misma clave que usó A: la clave es por servicio.
  r := app.fn_diferir_alta(b, false, null, null, '00000000-0000-0000-0000-0000000550aa');
  assert not (r ->> 'repetido')::boolean, r;
  assert (select count(*) from public.altas_diferidas) = 1;
end $$;

rollback;
