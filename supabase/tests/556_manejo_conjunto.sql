-- Pruebas de 0555–0559: otro servicio (Ángel, 4 dic).
--   · Manejo conjunto: una marca, no un pendiente. Sigue en el censo con la marca; no impide «Dar
--     de alta»; se concluye «Ya no hay manejo conjunto» (con deshacer) o con el egreso por cambio de
--     servicio. La actualización diaria la sigue pidiendo.
--   · Egreso por cambio de servicio: tipo propio, sin medio, con servicio (obligatorio) y cama
--     (hasta 8). Cuenta como egreso; termina la marca; deshacer el egreso la revive.
--   · Ingreso «De otro servicio»: en su cama (prestada, por omisión) o en una de Ortopedia
--     (p_cama_propia); interconsulta con la marca (origen «ingreso»); quien egresó por cambio de
--     servicio y vuelve se reconoce como reingreso con el servicio y la cama a donde se fue.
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
create or replace function pg_temp.ingresar(nombre text, nss text, cama text, via public.via_ingreso default 'urgencias',
                                            detalle text default null, propia boolean default false,
                                            hace interval default '2 days') returns jsonb
language sql as $$
  select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura de prueba',
    p_cama => cama, p_via_ingreso_detalle => detalle, p_ingreso_en => now() - hace,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => false, p_cama_propia => propia)
$$;
create or replace function pg_temp.e(id uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = $1 $$;
create or replace function pg_temp.marca(estancia uuid) returns public.manejos_conjuntos
language sql as $$ select * from public.manejos_conjuntos where estancia_id = estancia and concluido_en is null $$;
create or replace function pg_temp.fila(estancia uuid) returns jsonb
language sql as $$
  select f from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') f where (f ->> 'estancia_id')::uuid = estancia
$$;
create or replace function pg_temp.bloqueos(id uuid) returns jsonb
language sql security definer as $$ select app.alta_bloqueos(e) from public.estancias e where e.id = $1 $$;
create or replace function pg_temp.sin_actualizar(estancia uuid) returns boolean
language sql as $$
  select exists (select from jsonb_array_elements(app.hoy_en_el_piso() -> 'pendientes_por_tipo') g,
                             jsonb_array_elements(g -> 'pacientes') x
                  where g ->> 'grupo' = 'sin_actualizar_hoy' and (x ->> 'estancia_id')::uuid = estancia)
$$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000556a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000556a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000556b1', '00000000-0000-0000-0000-0000000556a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000556b2', '00000000-0000-0000-0000-0000000556a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000556b1', '00000000-0000-0000-0000-0000000556a1', 8, '{}'),
  ('00000000-0000-0000-0000-0000000556b2', '00000000-0000-0000-0000-0000000556a2', 4, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000556a1'::uuid, '00000000-0000-0000-0000-0000000556b1'::uuid, (100 + n)::text, n
    from generate_series(1, 8) n
  union all
  select '00000000-0000-0000-0000-0000000556a2'::uuid, '00000000-0000-0000-0000-0000000556b2'::uuid, (200 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000556f1', false), ('00000000-0000-0000-0000-0000000556f2', false),
  ('00000000-0000-0000-0000-0000000556d1', true), ('00000000-0000-0000-0000-0000000556d2', true),
  ('00000000-0000-0000-0000-0000000556d3', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, requiere_segundo_factor) values
  ('00000000-0000-0000-0000-0000000556e1', '00000000-0000-0000-0000-0000000556a1',
   '00000000-0000-0000-0000-0000000556b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000556f1', false),
  ('00000000-0000-0000-0000-0000000556e2', '00000000-0000-0000-0000-0000000556a2',
   '00000000-0000-0000-0000-0000000556b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000556f2', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000556c1', '00000000-0000-0000-0000-0000000556a1', '00000000-0000-0000-0000-0000000556b1', 'residente', 'Residente Prueba Uno'),
  ('00000000-0000-0000-0000-0000000556c3', '00000000-0000-0000-0000-0000000556a1', '00000000-0000-0000-0000-0000000556b1', 'residente', 'Residente Prueba Dos'),
  ('00000000-0000-0000-0000-0000000556c2', '00000000-0000-0000-0000-0000000556a2', '00000000-0000-0000-0000-0000000556b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000556c1', '00000000-0000-0000-0000-0000000556a1', '00000000-0000-0000-0000-0000000556b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000556c3', '00000000-0000-0000-0000-0000000556a1', '00000000-0000-0000-0000-0000000556b1', null, 'R1'),
  ('00000000-0000-0000-0000-0000000556c2', '00000000-0000-0000-0000-0000000556a2', '00000000-0000-0000-0000-0000000556b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000556b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000556b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000556d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000556d2', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000556d3', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
declare t text := 'public.manejos_conjuntos'; f text;
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
  assert has_table_privilege('authenticated', t, 'SELECT');
  assert not has_table_privilege('authenticated', t, 'INSERT') and not has_table_privilege('authenticated', t, 'UPDATE')
     and not has_table_privilege('authenticated', t, 'DELETE') and not has_table_privilege('anon', t, 'SELECT');
  assert (select count(*) from information_schema.columns c
           where c.table_schema = 'public' and c.table_name = 'manejos_conjuntos'
             and c.column_name in ('unidad_id', 'servicio_id') and c.is_nullable = 'NO') = 2;
  assert not exists (select from pg_policies where tablename = 'manejos_conjuntos' and qual = 'true');
  foreach f in array array['app.fn_manejo_conjunto(uuid, text, text, text, uuid, jsonb)',
                           'app.fn_concluir_manejo_conjunto(uuid, uuid)', 'app.fn_reabrir_manejo_conjunto(uuid)',
                           'app.fn_egresar_cambio_servicio(uuid, text, text, text, jsonb, timestamptz, uuid, jsonb, jsonb)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.manejo_conjunto_iniciar(public.estancias, text, text, text, uuid)',
                           'app.manejo_conjunto_json(public.manejos_conjuntos)', 'app.texto_manejo_conjunto(text, text)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
  assert 'cambio_servicio' = any (enum_range(null::public.tipo_egreso)::text[]);
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000556d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000556c1');

-- ── 1. Manejo conjunto: la marca ───────────────────────────────────────────────
do $$
declare e uuid; r jsonb; m public.manejos_conjuntos; f jsonb; c uuid := '00000000-0000-0000-0000-00000556c1a0';
begin
  e := pg_temp.guardar('mi', (pg_temp.ingresar('Conjunto', '5560000001', '101') ->> 'estancia_id')::uuid);
  assert pg_temp.error_de(format($q$select app.fn_manejo_conjunto(%L, 'Medicina Interna', null, 'otro')$q$, e))
    like '22023:%', 'origen desconocido';
  r := app.fn_manejo_conjunto(e, '  Medicina Interna ', 'Neumonía', 'pasa', c);
  m := pg_temp.marca(e);
  assert m.servicio_conjunto = 'Medicina Interna' and m.motivo = 'Neumonía' and m.origen = 'pasa'
     and m.iniciado_por = '00000000-0000-0000-0000-0000000556c1', m::text;
  -- Idempotente por clave; el mismo servicio no duplica.
  assert app.fn_manejo_conjunto(e, 'Medicina Interna', 'Neumonía', 'pasa', c) ->> 'id' = m.id::text;
  assert app.fn_manejo_conjunto(e, 'Medicina Interna', 'Otra') ->> 'id' = m.id::text;
  assert (select count(*) from public.manejos_conjuntos where estancia_id = e) = 1;
  -- No es un pendiente: no hay pendiente «a cargo» y no impide «Dar de alta».
  assert not exists (select from public.pendientes where estancia_id = e and estado = 'abierto');
  assert pg_temp.bloqueos(e) = '[]'::jsonb, pg_temp.bloqueos(e);
  -- En el censo, con la marca; y pide su actualización de la guardia.
  f := pg_temp.fila(e);
  assert f #>> '{manejo_conjunto,servicio}' = 'Medicina Interna' and f #>> '{manejo_conjunto,por}' = 'Residente Prueba Uno', f::text;
  assert (pg_temp.e(e)).estado_motivo = 'Manejo conjunto con Medicina Interna: Neumonía';
  assert pg_temp.sin_actualizar(e);
  perform app.fn_actualizacion_diaria(e, 'sigue_igual');
  assert not pg_temp.sin_actualizar(e);
  -- Otro servicio: termina la de antes («cambio») y abre la nueva.
  r := app.fn_manejo_conjunto(e, 'Cardiología', 'Arritmia');
  assert (pg_temp.marca(e)).servicio_conjunto = 'Cardiología';
  assert (select conclusion from public.manejos_conjuntos where id = m.id) = 'cambio';
  -- La tabla solo cambia por sus funciones.
  assert pg_temp.error_de(format($q$update public.manejos_conjuntos set motivo = 'x' where id = %L$q$, m.id)) like '42501:%';
  assert pg_temp.error_de(format($q$delete from public.manejos_conjuntos where id = %L$q$, m.id)) like '42501:%';
end $$;

-- «Dar de alta» con la marca puesta: se puede (Ángel: sale de alta de Ortopedia).
do $$
declare e uuid := pg_temp.k('mi');
begin
  perform app.fn_dar_de_alta(e, 0);
  assert (pg_temp.e(e)).estado = 'listo_para_alta';
  perform app.fn_cancelar_alta((select a.id from public.altas_iniciadas a where a.estancia_id = e));
end $$;

-- ── 2. «Ya no hay manejo conjunto» y su deshacer ───────────────────────────────
do $$
declare e uuid := pg_temp.k('mi'); r jsonb; id uuid := (pg_temp.marca(pg_temp.k('mi'))).id;
begin
  r := app.fn_concluir_manejo_conjunto(e);
  assert r ->> 'conclusion' = 'sin_manejo_conjunto' and not (r ->> 'repetido')::boolean, r::text;
  assert (pg_temp.marca(e)).id is null and pg_temp.fila(e) -> 'manejo_conjunto' = 'null'::jsonb;
  assert (app.fn_concluir_manejo_conjunto(e) ->> 'repetido')::boolean, 'el segundo toque no falla';
  -- Otro residente no lo deshace; quien lo hizo sí.
  perform pg_temp.como('00000000-0000-0000-0000-0000000556d3');
  perform pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000556c3');
  assert pg_temp.error_de(format($q$select app.fn_reabrir_manejo_conjunto(%L)$q$, id)) like '42501:%';
  perform pg_temp.como('00000000-0000-0000-0000-0000000556d1');
  perform pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000556c1');
  r := app.fn_reabrir_manejo_conjunto(id);
  assert (pg_temp.marca(e)).id = id and (pg_temp.e(e)).estado_motivo = 'Manejo conjunto con Cardiología: Arritmia';
end $$;

-- ── 3. Egreso por cambio de servicio ───────────────────────────────────────────
do $$
declare e uuid := pg_temp.k('mi'); r jsonb; x public.estancias; g jsonb;
begin
  assert pg_temp.error_de(format($q$select app.fn_egresar_cambio_servicio(%L, '  ')$q$, e)) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_egresar_cambio_servicio(%L, 'Cardiología', 'CARD-1234')$q$, e))
    like '22023:%8 caracteres%';
  assert pg_temp.error_de(format($q$select app.fn_egresar_censo(%L, 'cambio_servicio', 'propios_medios', p_destino => 'Cardiología')$q$, e))
    like '22023:%no aplica%';
  assert pg_temp.error_de(format($q$select app.fn_egresar_censo(%L, 'cambio_servicio')$q$, e)) like '22023:%';
  r := app.fn_egresar_cambio_servicio(e, 'Cardiología', 'uc-4');
  assert (r ->> 'egresado')::boolean and r ->> 'cama_destino' = 'UC-4', r::text;
  x := pg_temp.e(e);
  assert x.egreso_tipo = 'cambio_servicio' and x.egreso_medio is null and x.egreso_destino = 'Cardiología'
     and x.egreso_cama_destino = 'UC-4', x::text;
  -- Termina la marca («pasa a cargo») y sale del censo.
  assert (pg_temp.marca(e)).id is null;
  assert (select conclusion from public.manejos_conjuntos where estancia_id = e and servicio_conjunto = 'Cardiología') = 'pasa_a_cargo';
  assert pg_temp.fila(e) is null;
  -- Cuenta como egreso de hoy, con su servicio y su cama.
  g := app.egresos_de_hoy();
  assert exists (select from jsonb_array_elements(g -> 'egresos') y
                  where (y ->> 'estancia_id')::uuid = e and y ->> 'egreso_tipo' = 'cambio_servicio'
                    and y ->> 'egreso_destino' = 'Cardiología' and y ->> 'egreso_cama_destino' = 'UC-4'), g::text;
  -- Y en el contador de egresos del día (barra del censo, jefatura).
  assert (app.censo_del_dia() #>> '{contadores_base,egresos}')::int >= 1;
  assert exists (select from jsonb_array_elements(app.censo_del_dia() -> 'egresos_del_dia') y
                  where y ->> 'egreso_tipo' = 'cambio_servicio');
  -- Deshacer el egreso: vuelve al censo con su marca, sin la cama de allá.
  perform app.fn_deshacer_egreso(e);
  x := pg_temp.e(e);
  assert x.egreso_en is null and x.egreso_cama_destino is null, x::text;
  assert (pg_temp.marca(e)).servicio_conjunto = 'Cardiología';
  -- Y otra vez, sin cama («No sé la cama»).
  r := app.fn_egresar_cambio_servicio(e, 'Cardiología');
  assert (pg_temp.e(e)).egreso_cama_destino is null;
end $$;

-- ── 4. Vuelve a Ortopedia: reingreso con lo de allá precargado ──────────────────
do $$
declare r jsonb; p jsonb;
begin
  r := app.paciente_por_nss('5560000001');
  p := r -> 'pacientes' -> 0;
  assert p ->> 'egreso_tipo' = 'cambio_servicio' and p ->> 'egreso_destino' = 'Cardiología'
     and p ->> 'egreso_cama_destino' is null, r::text;
  -- Ingresa «De otro servicio», en su cama de allá (por omisión: prestada).
  r := pg_temp.ingresar('Conjunto', '5560000001', 'UC-9', 'otro_servicio', 'Cardiología', hace => interval '0');
  assert r ->> 'reingreso_de_id' = pg_temp.k('mi')::text, r::text;
  assert (pg_temp.e((r ->> 'estancia_id')::uuid)).cama_ajena;
  perform pg_temp.guardar('vuelve', (r ->> 'estancia_id')::uuid);
end $$;

-- ── 5. Ingreso «De otro servicio» ──────────────────────────────────────────────
do $$
declare r jsonb; e uuid;
begin
  -- Pasa a cargo de Ortopedia en una cama nueva de Ortopedia: cama propia, validada (única).
  r := pg_temp.ingresar('Nueva', '5560000002', '102', 'otro_servicio', 'Cirugía general', true);
  e := (r ->> 'estancia_id')::uuid;
  assert not (pg_temp.e(e)).cama_ajena and (pg_temp.e(e)).cama = '102', (pg_temp.e(e))::text;
  assert pg_temp.error_de($q$select pg_temp.ingresar('Doble', '5560000003', '102', 'otro_servicio', 'Cirugía general', true)$q$)
    like '23505:%';
  -- Cama propia sin cama, o en otra vía: no.
  assert pg_temp.error_de($q$select pg_temp.ingresar('Sin', '5560000004', null, 'otro_servicio', 'Cirugía general', true)$q$)
    like '22023:%';
  assert pg_temp.error_de($q$select pg_temp.ingresar('Urg', '5560000005', '103', 'urgencias', null, true)$q$)
    like '22023:%';
  -- Se queda en su cama (de otro servicio, prestada): no ocupa una de Ortopedia aunque se llame igual.
  r := pg_temp.ingresar('Suya', '5560000006', '102', 'otro_servicio', 'Medicina Interna');
  assert (pg_temp.e((r ->> 'estancia_id')::uuid)).cama_ajena;
  -- Interconsulta: entra con la marca (origen «ingreso»).
  e := (r ->> 'estancia_id')::uuid;
  perform pg_temp.guardar('inter', e);
  perform app.fn_manejo_conjunto(e, 'Medicina Interna', 'Interconsulta', 'ingreso');
  assert (pg_temp.marca(e)).origen = 'ingreso';
  -- Al resolver, se egresa «queda a cargo de ellos», en su misma cama.
  perform app.fn_egresar_cambio_servicio(e, 'Medicina Interna', (pg_temp.e(e)).cama);
  assert (pg_temp.e(e)).egreso_cama_destino = '102';
end $$;

-- ── 6. «Regresa a Ortopedia» con la marca ──────────────────────────────────────
do $$
declare e uuid := pg_temp.k('vuelve'); r jsonb;
begin
  perform app.fn_manejo_conjunto(e, 'Cardiología', 'Arritmia');
  r := app.fn_regresa_ortopedia(e, '104', false, 'Ya estable');
  assert r ->> 'cama' = '104' and not (r ->> 'cama_ajena')::boolean, r::text;
  assert (pg_temp.marca(e)).id is null;
  assert exists (select from public.pendiente_actualizaciones u where u.estancia_id = e and u.valor = 'regresa_ortopedia'
                    and u.texto = 'Ya estable' and u.pendiente_id is null);
  -- Deshacer: vuelve la marca y la cama de allá.
  perform app.fn_deshacer_cambio_servicio((r ->> 'cambio_id')::uuid);
  assert (pg_temp.marca(e)).servicio_conjunto = 'Cardiología' and (pg_temp.e(e)).cama = 'UC-9';
end $$;

-- ── 6b. 0559: el pendiente «a cargo de…» de antes pasa a manejo conjunto ───────
-- Un pendiente de antes de 0556 (se siembra como dueño) y se corre la migración otra vez.
reset role;
select pg_temp.guardar('legado', (pg_temp.ingresar('Legado', '5560000007', '105') ->> 'estancia_id')::uuid)
  from (select pg_temp.como('00000000-0000-0000-0000-0000000556d1')) x;
insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, descripcion, datos, creado_por, creado_en)
select e.unidad_id, e.servicio_id, e.id, 'a_cargo_otro_servicio', 'manual', 'Infarto',
       '{"servicio": "Cardiología"}', '00000000-0000-0000-0000-0000000556c1', now() - interval '1 day'
  from public.estancias e where e.id = pg_temp.k('legado');
update public.estancias set estado_motivo = 'A cargo de Cardiología: Infarto' where id = pg_temp.k('legado');
\ir ../migrations/0559_a_cargo_a_manejo_conjunto.sql
do $$
declare m public.manejos_conjuntos := pg_temp.marca(pg_temp.k('legado'));
begin
  assert m.servicio_conjunto = 'Cardiología' and m.motivo = 'Infarto' and m.origen = 'migrado'
     and m.iniciado_en < now() - interval '23 hours' and m.iniciado_por = '00000000-0000-0000-0000-0000000556c1', m::text;
  assert (pg_temp.e(pg_temp.k('legado'))).estado_motivo = 'Manejo conjunto con Cardiología: Infarto';
  -- El pendiente se cierra, no se borra; ya no hay pendientes «a cargo» abiertos.
  assert (select estado = 'resuelto' and cierre_decision = 'hecho' and cerrado_por is null
            from public.pendientes where estancia_id = pg_temp.k('legado') and tipo = 'a_cargo_otro_servicio');
  assert not exists (select from public.pendientes where tipo = 'a_cargo_otro_servicio' and estado = 'abierto');
  -- La marca de otra unidad no se mezcla: la de A es de A.
  assert m.servicio_id = '00000000-0000-0000-0000-0000000556b1';
end $$;
set local role authenticated;

-- ── 7. La unidad vecina no ve ni toca nada ─────────────────────────────────────
select pg_temp.guardar('marca_vuelve', (pg_temp.marca(pg_temp.k('vuelve'))).id);
select pg_temp.como('00000000-0000-0000-0000-0000000556d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000556c2');
do $$
begin
  assert not exists (select from public.manejos_conjuntos), 'no ve las marcas de A';
  assert pg_temp.error_de(format($q$select app.fn_manejo_conjunto(%L, 'Medicina Interna', 'x')$q$, pg_temp.k('vuelve')))
    like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_concluir_manejo_conjunto(%L)$q$, pg_temp.k('vuelve'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_egresar_cambio_servicio(%L, 'Medicina Interna')$q$, pg_temp.k('vuelve')))
    like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_reabrir_manejo_conjunto(%L)$q$, pg_temp.k('marca_vuelve'))) like 'P0002:%';
  -- Su propio paciente, en su servicio: la marca es suya.
  perform app.fn_manejo_conjunto((pg_temp.ingresar('Vecino', '5560000009', '201') ->> 'estancia_id')::uuid,
                                 'Medicina Interna', 'Neumonía');
  assert (select count(*) from public.manejos_conjuntos) = 1;
end $$;
reset role;
do $$
begin
  assert (select m.servicio_id from public.manejos_conjuntos m join public.estancias e on e.id = m.estancia_id
           where e.cama = '201') = '00000000-0000-0000-0000-0000000556b2';
  assert (select count(*) from public.manejos_conjuntos where servicio_id = '00000000-0000-0000-0000-0000000556b1'
            and concluido_en is null) = 2, 'A conserva las suyas';
end $$;

rollback;
