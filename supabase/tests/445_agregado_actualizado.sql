-- Pruebas de 0445: cambio deliberado del agregado de un paciente guardado (cambio de régimen).
--  · app.fn_actualizar_agregado cambia el agregado del paciente del servicio, deja registro (quién,
--    cuándo, de qué a qué) y el ingreso siguiente con el agregado nuevo es REINGRESO de la misma
--    persona (no otra). Repetir la clave no repite nada.
--  · Nunca pisa a otro familiar (mismo NSS, el agregado nuevo ya es de otra persona); valida el
--    agregado nuevo; sin delete ni update del registro.
--  · Dos unidades: la vecina no ve el registro de A ni puede cambiar el agregado de los pacientes
--    de A (aunque tenga el mismo NSS y agregado: el suyo es otra persona).
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.ingresar(nombre text, nss text, agregado text) returns jsonb
language sql as $$
  select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => agregado, p_diagnostico_texto => 'Fractura',
    p_requiere_protocolo => false, p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false)
$$;
create or replace function pg_temp.egresar(r jsonb) returns void
language sql as $$
  select app.fn_egresar_censo((r ->> 'estancia_id')::uuid, 'alta', 'propios_medios'::public.medio_egreso);
  select null::void
$$;
-- Corre f y devuelve el código de error (null si no falló).
create or replace function pg_temp.codigo(f text) returns text
language plpgsql as $$
begin
  execute f;
  return null;
exception when others then
  return sqlstate;
end $$;
grant execute on all functions in schema pg_temp to public;
create temp table k (nombre text primary key, id uuid not null);
grant select, insert, update on k to authenticated;

-- ── Datos: dos unidades, un residente en cada una ───────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000445a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000445a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000445b1', '00000000-0000-0000-0000-0000000445a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000445b2', '00000000-0000-0000-0000-0000000445a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 6, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000445b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000445d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000445c1', '00000000-0000-0000-0000-0000000445a1', '00000000-0000-0000-0000-0000000445b1', 'residente', 'Res Prueba A'),
  ('00000000-0000-0000-0000-0000000445c9', '00000000-0000-0000-0000-0000000445a2', '00000000-0000-0000-0000-0000000445b2', 'residente', 'Res Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000445c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000445b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000445b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000445d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000445d9', null, null)).id;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000445d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000445c9');
-- B tiene su propio paciente con el mismo NSS y agregado (otra persona, otra unidad).
select pg_temp.egresar(pg_temp.ingresar('Paciente Prueba Vecino', '4450000001', '1M1960OR'));
select pg_temp.como('00000000-0000-0000-0000-0000000445d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000445c1');

-- ── 1. Familia en A: titular y beneficiaria con el mismo NSS; los dos egresan ─────
do $$
declare r jsonb;
begin
  r := pg_temp.ingresar('Paciente Prueba Titular', '4450000001', '1M1960OR');
  insert into k values ('titular', (r ->> 'paciente_id')::uuid), ('estancia1', (r ->> 'estancia_id')::uuid);
  perform pg_temp.egresar(r);
  r := pg_temp.ingresar('Paciente Prueba Esposa', '4450000001', '2F1965OR');
  insert into k values ('esposa', (r ->> 'paciente_id')::uuid);
  perform pg_temp.egresar(r);
end $$;

-- ── 2. Lo que no se permite ─────────────────────────────────────────────────────
do $$
begin
  assert pg_temp.codigo($q$select app.fn_actualizar_agregado(null, '4450000001', '1M1960OR', '1M1960PE')$q$) = '22023',
    'sin clave';
  assert pg_temp.codigo($q$select app.fn_actualizar_agregado(gen_random_uuid(), '4450000001', '1M1960OR', '1X1960PE')$q$) = '22023',
    'agregado nuevo inválido';
  assert pg_temp.codigo($q$select app.fn_actualizar_agregado(gen_random_uuid(), '4450000001', '1M1960OR', '1M2999PE')$q$) = '22023',
    'año futuro';
  assert pg_temp.codigo($q$select app.fn_actualizar_agregado(gen_random_uuid(), '4450000001', '1M1960OR', '1M1960OR')$q$) = '22023',
    'igual al guardado';
  assert pg_temp.codigo($q$select app.fn_actualizar_agregado(gen_random_uuid(), '4450000001', '3M2000OR', '3M2000PE')$q$) = '42501',
    'agregado que nadie tiene';
  -- Nunca pisa a otro familiar.
  assert pg_temp.codigo($q$select app.fn_actualizar_agregado(gen_random_uuid(), '4450000001', '1M1960OR', '2F1965OR')$q$) = '23505',
    'el agregado nuevo ya es de la esposa';
  assert (select agregado from public.pacientes where id = (select id from k where nombre = 'titular')) = '1M1960OR';
end $$;

-- ── 3. Cambio de régimen: OR → PE, con registro; repetir la clave no repite ──────
do $$
declare
  clave uuid := gen_random_uuid();
  r jsonb;
  c public.pacientes_agregados_cambiados;
begin
  r := app.fn_actualizar_agregado(clave, app.nss_completo('4450000001'), '1m1960or', ' 1M1960PE ');
  assert r ->> 'resultado' = 'actualizado' and (r ->> 'paciente_id')::uuid = (select id from k where nombre = 'titular'), r::text;
  assert (select agregado from public.pacientes where id = (select id from k where nombre = 'titular')) = '1M1960PE';
  select * into c from public.pacientes_agregados_cambiados where clave_idempotencia = clave;
  assert c.agregado_anterior = '1M1960OR' and c.agregado_nuevo = '1M1960PE' and c.nss = '4450000001';
  assert c.cambiado_por = '00000000-0000-0000-0000-0000000445c1' and c.cambiado_en is not null, 'quién y cuándo';
  assert c.servicio_id = '00000000-0000-0000-0000-0000000445b1' and c.unidad_id = '00000000-0000-0000-0000-0000000445a1';
  r := app.fn_actualizar_agregado(clave, '4450000001', '1M1960OR', '1M1960PE');
  assert r ->> 'resultado' = 'repetida', r::text;
  assert (select count(*) from public.pacientes_agregados_cambiados where clave_idempotencia = clave) = 1;
  -- La familia sigue siendo de dos (no se creó otro paciente).
  assert jsonb_array_length(app.paciente_por_nss('4450000001') -> 'pacientes') = 2;
  assert exists (select from jsonb_array_elements(app.paciente_por_nss('4450000001') -> 'pacientes') p
                  where p ->> 'agregado' = '1M1960PE' and p ->> 'nombre' = 'Paciente Prueba Titular');
  -- El ingreso con el agregado nuevo es reingreso de la misma persona.
  r := pg_temp.ingresar('Paciente Prueba Otro Nombre', '4450000001', '1M1960PE');
  assert (r ->> 'paciente_id')::uuid = (select id from k where nombre = 'titular'), 'la misma persona';
  assert (r ->> 'reingreso_de_id')::uuid = (select id from k where nombre = 'estancia1'), 'es reingreso';
  assert (select count(*) from public.pacientes where nss = '4450000001'
           and unidad_id = '00000000-0000-0000-0000-0000000445a1') = 2;
end $$;

-- ── 4. El registro es inmutable y no se escribe directo ─────────────────────────
do $$
begin
  assert pg_temp.codigo($q$update public.pacientes_agregados_cambiados set agregado_nuevo = '1M1960ES'$q$) = '42501';
  assert pg_temp.codigo($q$delete from public.pacientes_agregados_cambiados$q$) = '42501';
  assert pg_temp.codigo($q$insert into public.pacientes_agregados_cambiados (unidad_id, servicio_id, paciente_id, nss,
      agregado_anterior, agregado_nuevo, clave_idempotencia, cambiado_por)
    values ('00000000-0000-0000-0000-0000000445a1', '00000000-0000-0000-0000-0000000445b1', gen_random_uuid(),
      '4450000001', '1M1960OR', '1M1960ES', gen_random_uuid(), '00000000-0000-0000-0000-0000000445c1')$q$) = '42501';
end $$;

-- ── 5. La vecina no ve ni toca nada ─────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000445d9');
do $$
begin
  assert (select count(*) from public.pacientes_agregados_cambiados) = 0, 'B no ve el registro de A';
  -- El agregado nuevo de A no existe en B: nada que cambiar.
  assert pg_temp.codigo($q$select app.fn_actualizar_agregado(gen_random_uuid(), '4450000001', '1M1960PE', '1M1960ES')$q$) = '42501';
  -- La esposa de A tampoco.
  assert pg_temp.codigo($q$select app.fn_actualizar_agregado(gen_random_uuid(), '4450000001', '2F1965OR', '2F1965PE')$q$) = '42501';
end $$;
-- Su propio paciente (mismo NSS y agregado que tenía el titular de A) sí lo puede cambiar, y solo el suyo.
select app.fn_actualizar_agregado(gen_random_uuid(), '4450000001', '1M1960OR', '1M1960ES');
reset role;
do $$
begin
  assert (select agregado from public.pacientes where unidad_id = '00000000-0000-0000-0000-0000000445a2'
           and nss = '4450000001') = '1M1960ES';
  assert (select array_agg(agregado order by agregado) from public.pacientes
           where unidad_id = '00000000-0000-0000-0000-0000000445a1' and nss = '4450000001')
         = array['1M1960PE', '2F1965OR'], 'A sigue igual';
  -- El cambio de A queda también en la auditoría de pacientes.
  assert exists (select from auditoria.cambios a
                  where a.tabla = 'public.pacientes' and a.registro_id = (select id from k where nombre = 'titular')
                    and a.servicio_id = '00000000-0000-0000-0000-0000000445b1'
                    and a.despues ->> 'agregado' = '1M1960PE');
  assert (select count(*) from public.pacientes_agregados_cambiados
           where servicio_id = '00000000-0000-0000-0000-0000000445b2') = 1;
end $$;

-- ── 6. Sin sesión: nada ─────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.codigo($q$select app.fn_actualizar_agregado(gen_random_uuid(), '4450000001', '2F1965OR', '2F1965PE')$q$) = '42501';
  assert pg_temp.codigo($q$select count(*) from public.pacientes_agregados_cambiados$q$) is null;
  assert (select count(*) from public.pacientes_agregados_cambiados) = 0;
end $$;
reset role;

rollback;
