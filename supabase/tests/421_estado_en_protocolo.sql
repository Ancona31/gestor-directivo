-- Pruebas de 0420 y 0421.
--  · 0420: umbral de «Recién ingresado» por servicio (banderas.censo.recien_ingresado_horas, de
--    fábrica 12, de 1 a 48); la regla misma se evalúa al leer (reglas.ts) y la base no guarda
--    ningún estado nuevo: ni el estado ni el historial cambian con el reloj.
--  · 0421: candado de alta con el protocolo abierto. Ni «listo para alta», ni «prealta», ni «alta
--    demorada» (cambio a mano, «ya puede irse», alta demorada) entran sin elegir por qué se va sin
--    operarse; app.fn_se_va_sin_operarse cierra el protocolo como «ya no aplica» con rastro y
--    app.fn_deshacer_sin_operarse lo reabre. Dos unidades: la vecina no ve ni toca nada.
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
-- Urgencias de 30 años sin comorbilidades: protocolo con laboratorios, ECG y radiografías.
create or replace function pg_temp.ingresar(nombre text, nss text, cama text,
                                            hace interval default interval '2 hours') returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1996OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_ingreso_en => now() - hace,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(estancia uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = estancia $$;
create or replace function pg_temp.tipos() returns public.tipo_pendiente[]
language sql as $$
  select array['labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa',
               'tomar_tsh']::public.tipo_pendiente[]
$$;
create or replace function pg_temp.protocolo_abierto(estancia uuid) returns bigint
language sql as $$
  select count(*) from public.pendientes
   where estancia_id = estancia and estado = 'abierto' and tipo = any (pg_temp.tipos())
$$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── Datos: dos unidades, cada una con su servicio, camas y un residente ─────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000421a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000421a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000421b1', '00000000-0000-0000-0000-0000000421a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000421b2', '00000000-0000-0000-0000-0000000421a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000421b1', '00000000-0000-0000-0000-0000000421a1', 4, '{}'),
  ('00000000-0000-0000-0000-0000000421b2', '00000000-0000-0000-0000-0000000421a2', 4, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000421a1', '00000000-0000-0000-0000-0000000421b1', (100 + n)::text, n
    from generate_series(1, 4) n;
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000421a2', '00000000-0000-0000-0000-0000000421b2', (100 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000421d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000421c1', '00000000-0000-0000-0000-0000000421a1', '00000000-0000-0000-0000-0000000421b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000421c2', '00000000-0000-0000-0000-0000000421a2', '00000000-0000-0000-0000-0000000421b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000421c1', '00000000-0000-0000-0000-0000000421a1', '00000000-0000-0000-0000-0000000421b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000421c2', '00000000-0000-0000-0000-0000000421a2', '00000000-0000-0000-0000-0000000421b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000421b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000421b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000421d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000421d2', null, null)).id;

-- ── 0. Privilegios y umbral por servicio (0420) ─────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_se_va_sin_operarse(uuid, text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_deshacer_sin_operarse(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_se_va_sin_operarse(uuid, text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_deshacer_sin_operarse(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.protocolo_pendiente(public.estancias)', 'EXECUTE');
  assert app.tipos_protocolo() = pg_temp.tipos();
  assert (app.censo_valores_de_fabrica() ->> 'recien_ingresado_horas')::integer = 12;
  assert (app.config_censo('00000000-0000-0000-0000-0000000421b1') ->> 'recien_ingresado_horas')::integer = 12;
end $$;
-- Dentro de rango vale solo para su servicio; fuera de rango o de otro tipo, el de fábrica.
update public.configuracion_servicio set banderas = '{"censo": {"recien_ingresado_horas": 24}}'
 where servicio_id = '00000000-0000-0000-0000-0000000421b1';
do $$
begin
  assert (app.config_censo('00000000-0000-0000-0000-0000000421b1') ->> 'recien_ingresado_horas')::integer = 24;
  assert (app.config_censo('00000000-0000-0000-0000-0000000421b2') ->> 'recien_ingresado_horas')::integer = 12,
    'la unidad vecina conserva el suyo';
end $$;
update public.configuracion_servicio set banderas = '{"censo": {"recien_ingresado_horas": 99}}'
 where servicio_id = '00000000-0000-0000-0000-0000000421b1';
do $$ begin
  assert (app.config_censo('00000000-0000-0000-0000-0000000421b1') ->> 'recien_ingresado_horas')::integer = 12;
end $$;
update public.configuracion_servicio set banderas = '{"censo": {"recien_ingresado_horas": "6"}}'
 where servicio_id = '00000000-0000-0000-0000-0000000421b1';
do $$ begin
  assert (app.config_censo('00000000-0000-0000-0000-0000000421b1') ->> 'recien_ingresado_horas')::integer = 12;
end $$;
update public.configuracion_servicio set banderas = '{}'
 where servicio_id = '00000000-0000-0000-0000-0000000421b1';

-- ── 1. Estado derivado: la base no guarda nada con el reloj ─────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000421d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000421c1');
do $$
declare f jsonb;
begin
  -- Ingresó hace 3 días: sigue guardado como recién ingresado, con un solo renglón de historial
  -- (la pantalla lo ve «Completar protocolo»); la fila del censo trae lo que la regla necesita.
  perform pg_temp.guardar('viejo', pg_temp.ingresar('Viejo', '4210000001', '101', interval '3 days'));
  perform pg_temp.guardar('nuevo', pg_temp.ingresar('Nuevo', '4210000002', '102', interval '1 hour'));
  assert (pg_temp.e(pg_temp.k('viejo'))).estado = 'recien_ingresado';
  assert pg_temp.protocolo_abierto(pg_temp.k('viejo')) > 0, 'protocolo abierto';
  select app.censo_fila(e) into f from public.estancias e where e.id = pg_temp.k('viejo');
  assert f ->> 'estado' = 'recien_ingresado' and (f ->> 'ingreso_en')::timestamptz < now() - interval '71 hours', f::text;
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.estancia_estados where estancia_id = pg_temp.k('viejo')) = 1,
    'sin filas de historial por el paso del tiempo';
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000421d1');

-- ── 2. Candado: ningún camino a «ya puede irse» con el protocolo abierto ────────
do $$
declare e uuid := pg_temp.k('viejo');
begin
  -- (0422: listo para alta y prealta ya no se fijan a mano en absoluto.)
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'listo_para_alta')$q$, e))
    like 'P0001:%', 'listo para alta a mano';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'prealta')$q$, e))
    like 'P0001:%', 'prealta a mano';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'alta_demorada', 'Papeleo')$q$, e))
    like 'P0001:%protocolo prequirúrgico abierto%', 'alta demorada a mano';
  -- Sin cambios: sigue igual y con el protocolo abierto.
  assert (pg_temp.e(e)).estado = 'recien_ingresado' and pg_temp.protocolo_abierto(e) > 0;
  -- En evolución (no es salida) sí se puede, con motivo.
  perform app.fn_cambiar_estado(e, 'en_evolucion', 'Manejo médico');
  assert (pg_temp.e(e)).estado = 'en_evolucion';
  -- Y de ahí tampoco a listo para alta.
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'listo_para_alta')$q$, e))
    like 'P0001:%', 'desde en evolución tampoco';
  -- Ni con la actualización diaria «ya puede irse».
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'puede_irse')$q$, e))
    like 'P0001:%protocolo prequirúrgico abierto%', '«ya puede irse»';
  -- Motivo inválido.
  assert pg_temp.error_de(format($q$select app.fn_se_va_sin_operarse(%L, 'porque si')$q$, e)) like '22023:%';
end $$;

-- ── 3. La unidad vecina no ve ni toca ───────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000421d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000421c2');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_se_va_sin_operarse(%L, 'manejo_conservador')$q$,
    pg_temp.k('viejo'))) like 'P0002:%', 'B no cierra el protocolo de A';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_sin_operarse(%L)$q$, pg_temp.k('viejo')))
    like 'P0002:%', 'B no deshace en A';
  assert not exists (select from public.estancias where id = pg_temp.k('viejo')), 'B no ve la estancia de A';
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('viejo')), 'ni sus pendientes';
  perform pg_temp.guardar('vecino', pg_temp.ingresar('Vecino', '4210000009', '101', interval '2 days'));
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000421d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000421c1');
do $$ begin
  assert pg_temp.error_de(format($q$select app.fn_se_va_sin_operarse(%L, 'manejo_conservador')$q$,
    pg_temp.k('vecino'))) like 'P0002:%', 'A no toca al de B';
end $$;

-- ── 4. Se va sin operarse: cierra el protocolo con rastro y entonces sí ─────────
do $$
declare e uuid := pg_temp.k('viejo'); r jsonb; n bigint;
begin
  n := pg_temp.protocolo_abierto(e);
  r := app.fn_se_va_sin_operarse(e, 'manejo_conservador');
  assert (r ->> 'cerrados')::bigint = n and n > 0, r::text;
  assert pg_temp.protocolo_abierto(e) = 0;
  assert not exists (select from public.pendientes p
                      where p.estancia_id = e and p.tipo = any (pg_temp.tipos())
                        and p.cerrado_en is not null
                        and not (p.estado = 'cancelado' and p.cierre_decision = 'no_aplica'
                                 and p.cierre_nota = 'Se va sin operarse: Manejo conservador (no se opera)'
                                 and p.cerrado_por = '00000000-0000-0000-0000-0000000421c1'
                                 and p.datos ->> 'sin_cirugia' = 'manejo_conservador')), 'rastro: quién, cuándo, motivo';
  assert not (pg_temp.e(e)).requiere_protocolo, 'ya no pide protocolo';
  assert (pg_temp.e(e)).estado = 'en_evolucion';
  -- Repetirlo no cambia nada.
  r := app.fn_se_va_sin_operarse(e, 'manejo_conservador');
  assert (r ->> 'cerrados')::integer = 0;
  -- Ahora sí: listo para alta («Ya puede irse» en la actualización diaria).
  perform app.fn_actualizacion_diaria(e, 'puede_irse');
  assert (pg_temp.e(e)).estado = 'listo_para_alta';
  -- Moverse entre los estados de salida no se revisa (alta demorada ↔ listo para alta).
  perform app.fn_cambiar_estado(e, 'alta_demorada', 'Sin ambulancia');
  assert (pg_temp.e(e)).estado = 'alta_demorada';
end $$;

-- ── 5. Deshacer: reabre el mismo protocolo ─────────────────────────────────────
do $$
declare e uuid := pg_temp.k('viejo'); r jsonb; t uuid;
begin
  -- Quien deshace ya regresó su estado (aquí sigue en alta demorada): solo reabre el protocolo.
  r := app.fn_deshacer_sin_operarse(e);
  assert (r ->> 'reabiertos')::integer > 0, r::text;
  assert pg_temp.protocolo_abierto(e) = (r ->> 'reabiertos')::integer;
  assert (pg_temp.e(e)).requiere_protocolo and (pg_temp.e(e)).estado = 'alta_demorada';
  -- Reapertura encadenada: cada reabierto apunta al que se cerró.
  assert not exists (select from public.pendientes p
                      where p.estancia_id = e and p.estado = 'abierto' and p.tipo = any (pg_temp.tipos())
                        and (p.anterior_id is null or p.origen <> 'cadena'));
  r := app.fn_deshacer_sin_operarse(e);
  assert (r ->> 'reabiertos')::integer = 0, 'nada más que reabrir';
  -- Si sigue en el «en evolución» que puso el cierre, vuelve a recién ingresado.
  t := pg_temp.guardar('tercero', pg_temp.ingresar('Tercero', '4210000003', '103', interval '1 hour'));
  perform app.fn_se_va_sin_operarse(t, 'manejo_conservador');
  assert (pg_temp.e(t)).estado = 'en_evolucion'
     and (pg_temp.e(t)).estado_motivo = 'Manejo conservador (no se opera)';
  r := app.fn_deshacer_sin_operarse(t);
  assert (pg_temp.e(t)).requiere_protocolo and (pg_temp.e(t)).estado = 'recien_ingresado'
     and not (pg_temp.e(t)).estado_manual, (pg_temp.e(t))::text;
  -- De nuevo con candado.
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'alta_demorada', 'Papeleo')$q$, t))
    like 'P0001:%protocolo prequirúrgico abierto%';
end $$;

-- ── 6. Alta voluntaria: cerrar y egresar ────────────────────────────────────────
do $$
declare e uuid := pg_temp.k('nuevo'); r jsonb;
begin
  r := app.fn_se_va_sin_operarse(e, 'alta_voluntaria');
  assert (r ->> 'cerrados')::integer > 0;
  r := app.fn_egresar_censo(e, 'alta_voluntaria', 'propios_medios');
  assert (r ->> 'egresado')::boolean;
  assert exists (select from public.pendientes p where p.estancia_id = e
                    and p.cierre_nota = 'Se va sin operarse: Alta voluntaria');
  -- Egresado: ya no se cierra ni se deshace por aquí.
  assert pg_temp.error_de(format($q$select app.fn_deshacer_sin_operarse(%L)$q$, e)) like 'P0001:%';
end $$;

-- ── 7. Sin escritura directa ────────────────────────────────────────────────────
do $$ begin
  assert pg_temp.error_de(format($q$update public.estancias set estado = 'listo_para_alta' where id = %L$q$,
    pg_temp.k('viejo'))) like '42501:%';
end $$;

rollback;
