-- Pruebas de 0150–0153: cama de otro servicio (cama real, "Sin cama" y su pendiente, fuera de la
-- ocupación), "Pasa a otro servicio" y "Regresa a Ortopedia" con su cama y su deshacer, la
-- pregunta "¿Va a requerir cirugía?" y el pendiente automático "Programar cirugía" (nace, se
-- condiciona solo o a mano, vuelve a listo, se cierra al programarse).
-- Sin depender de la hora: los plazos se prueban moviendo fechas propias de la prueba hacia atrás
-- (como dueño) y la vigencia de laboratorios con una toma de hace días.
begin;
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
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
create or replace function pg_temp.ingresar(nombre text, nss text, via public.via_ingreso default 'urgencias',
                                            cama text default null, detalle text default null,
                                            protocolo boolean default null) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_via_ingreso_detalle => detalle, p_requiere_protocolo => protocolo,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.abiertos(estancia uuid, t public.tipo_pendiente) returns integer
language sql as $$ select count(*)::integer from public.pendientes where estancia_id = estancia and tipo = t and estado = 'abierto' $$;
create or replace function pg_temp.prog(estancia uuid) returns public.pendientes
language sql as $$ select * from public.pendientes where estancia_id = estancia and tipo = 'programar_cirugia' and estado = 'abierto' $$;
create or replace function pg_temp.e(estancia uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = estancia $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000150a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000150a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000150b1', '00000000-0000-0000-0000-0000000150a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000150b2', '00000000-0000-0000-0000-0000000150a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000150b1', '00000000-0000-0000-0000-0000000150a1', 10,
   '{"censo": {"vigencia_labs_dias": 2}}'),
  ('00000000-0000-0000-0000-0000000150b2', '00000000-0000-0000-0000-0000000150a2', 10, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000150a1', '00000000-0000-0000-0000-0000000150b1', (100 + n)::text, n
    from generate_series(1, 6) n;
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000150d' || n)::uuid, true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000150c1', '00000000-0000-0000-0000-0000000150a1', '00000000-0000-0000-0000-0000000150b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000150c2', '00000000-0000-0000-0000-0000000150a2', '00000000-0000-0000-0000-0000000150b2', 'residente', 'Residente Prueba B'),
  ('00000000-0000-0000-0000-0000000150c3', '00000000-0000-0000-0000-0000000150a1', '00000000-0000-0000-0000-0000000150b1', 'residente', 'Residente Prueba A2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000150c1', '00000000-0000-0000-0000-0000000150a1', '00000000-0000-0000-0000-0000000150b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000150c2', '00000000-0000-0000-0000-0000000150a2', '00000000-0000-0000-0000-0000000150b2', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000150c3', '00000000-0000-0000-0000-0000000150a1', '00000000-0000-0000-0000-0000000150b1', null, 'R1');
-- d1: residente A · d2: residente B · d3: otro residente A
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000150b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000150b2', 'personal') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000150d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000150d2', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000150d3', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

select app.fecha_merida(now()) is not null;  -- calentar

-- ── 1. Cama de otro servicio ───────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000150d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000150c1');
do $$
declare o record; f jsonb;
begin
  -- Con cama escrita: se guarda la cama real y es ajena; sin pendiente de anotarla.
  perform pg_temp.guardar('mi', pg_temp.ingresar('MI', '1500000001', 'otro_servicio', 'mi-214', 'Medicina Interna'));
  assert (pg_temp.e(pg_temp.k('mi'))).cama_ajena and (pg_temp.e(pg_temp.k('mi'))).cama = 'mi-214';
  assert pg_temp.abiertos(pg_temp.k('mi'), 'anotar_cama') = 0;
  -- Sin cama: "Sin cama" y el pendiente de anotarla, que se cierra solo al escribirla.
  perform pg_temp.guardar('sc', pg_temp.ingresar('SinCama', '1500000002', 'otro_servicio', null, 'Cardiología'));
  assert (pg_temp.e(pg_temp.k('sc'))).cama_ajena and (pg_temp.e(pg_temp.k('sc'))).cama is null;
  assert pg_temp.abiertos(pg_temp.k('sc'), 'anotar_cama') = 1;
  perform app.fn_cambiar_cama(pg_temp.k('sc'), 'MI-214');  -- misma cama de otro servicio: no choca
  assert (pg_temp.e(pg_temp.k('sc'))).cama = 'MI-214' and (pg_temp.e(pg_temp.k('sc'))).cama_ajena;
  assert pg_temp.abiertos(pg_temp.k('sc'), 'anotar_cama') = 0;
  assert (select cierre_nota from public.pendientes where estancia_id = pg_temp.k('sc') and tipo = 'anotar_cama')
         = 'Cama anotada: MI-214';
  -- Ortopedia: la cama MI-214 sigue libre para un paciente propio (no es del catálogo de Ortopedia).
  perform pg_temp.guardar('o1', pg_temp.ingresar('Orto1', '1500000003', 'urgencias', '101'));
  perform pg_temp.guardar('o2', pg_temp.ingresar('Orto2', '1500000004', 'urgencias', 'MI-214'));
  -- Ocupación: las de otro servicio no cuentan; MI-214 escrita para un paciente propio está fuera
  -- del catálogo: cuenta como prestada, no como cama propia (0243).
  select * into o from app.ocupacion_servicio('00000000-0000-0000-0000-0000000150b1');
  assert o.estancias_activas = 1 and o.en_cama_ajena = 2 and o.fuera_de_catalogo = 1 and o.carga_real = 4, o::text;
  -- La fila del censo trae la cama real y la marca de ajena.
  select app.censo_fila(e) into f from public.estancias e where e.id = pg_temp.k('mi');
  assert f ->> 'cama' = 'mi-214' and (f ->> 'cama_ajena')::boolean, f::text;
  assert app.camas_libres('00000000-0000-0000-0000-0000000150b1') ? '101' is false;
end $$;

-- ── 2. Pasa a otro servicio / Regresa a Ortopedia ──────────────────────────────
do $$
declare r jsonb; d jsonb; c uuid; o record; antes public.estancias;
begin
  antes := pg_temp.e(pg_temp.k('o1'));
  -- Validaciones.
  assert pg_temp.error_de(format($q$select app.fn_pasa_a_otro_servicio('%s', '', 'Infarto', true)$q$, pg_temp.k('o1'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_pasa_a_otro_servicio('%s', 'Cardiología', ' ', true)$q$, pg_temp.k('o1'))) like '22023:%';
  -- A una cama de Cardiología: su cama 101 se libera en ese momento.
  r := app.fn_pasa_a_otro_servicio(pg_temp.k('o1'), 'Cardiología', 'Infarto', false, 'uc-3');
  assert r ->> 'cama_liberada' = '101' and r ->> 'cama' = 'UC-3' and (r ->> 'cama_ajena')::boolean, r::text;
  assert (pg_temp.e(pg_temp.k('o1'))).estado = 'en_evolucion';
  assert pg_temp.abiertos(pg_temp.k('o1'), 'a_cargo_otro_servicio') = 1;
  select * into o from app.ocupacion_servicio('00000000-0000-0000-0000-0000000150b1');
  -- (0243) o2, en MI-214 fuera del catálogo, es prestada; o1 queda «a cargo de otro» aparte.
  assert o.estancias_activas = 0 and o.en_cama_ajena = 3 and o.a_cargo_de_otro = 1 and o.fuera_de_catalogo = 1, o::text;
  assert app.camas_libres('00000000-0000-0000-0000-0000000150b1') ? '101', 'la 101 quedó libre';
  -- La fila del censo: a cargo de otro servicio (actualización diaria).
  assert (select app.censo_fila(e) -> 'a_cargo_otro_servicio' ->> 'servicio' from public.estancias e
           where e.id = pg_temp.k('o1')) = 'Cardiología';
  -- Otro paciente toma la 101: deshacer ya no puede regresarlo a ella.
  perform pg_temp.guardar('o3', pg_temp.ingresar('Orto3', '1500000005', 'urgencias', '101'));
  c := (r ->> 'cambio_id')::uuid;
  assert pg_temp.error_de(format($q$select app.fn_deshacer_cambio_servicio('%s')$q$, c)) like '23505:%';
  -- Liberada otra vez: deshacer regresa cama, estado y cancela el pendiente que creó.
  perform app.fn_cambiar_cama(pg_temp.k('o3'), '102');
  d := app.fn_deshacer_cambio_servicio(c);
  assert d ->> 'cama' = '101' and not (d ->> 'cama_ajena')::boolean and d ->> 'estado' = antes.estado::text, d::text;
  assert pg_temp.abiertos(pg_temp.k('o1'), 'a_cargo_otro_servicio') = 0;
  assert (select cierre_nota from public.pendientes where estancia_id = pg_temp.k('o1') and tipo = 'a_cargo_otro_servicio')
         = 'Se deshizo el cambio de servicio';
  -- Repetir el deshacer no hace nada.
  assert (app.fn_deshacer_cambio_servicio(c) ->> 'repetido')::boolean;

  -- Conserva su cama: sigue en la 101 (cuenta en la ocupación), a cargo de otro servicio.
  r := app.fn_pasa_a_otro_servicio(pg_temp.k('o1'), 'Medicina interna', 'Sepsis', true);
  assert r ->> 'cama' = '101' and not (r ->> 'cama_ajena')::boolean and r ->> 'cama_liberada' is null, r::text;
  -- "Regresa a Ortopedia" ya no se registra suelto en la actualización diaria.
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria('%s', 'regresa_ortopedia')$q$, pg_temp.k('o1'))) like '22023:%';
  -- Regresa y se queda en la misma: cierra el pendiente con la actualización de siempre.
  r := app.fn_regresa_ortopedia(pg_temp.k('o1'), null, true);
  assert r ->> 'cama' = '101' and pg_temp.abiertos(pg_temp.k('o1'), 'a_cargo_otro_servicio') = 0, r::text;
  assert (pg_temp.e(pg_temp.k('o1'))).estado_motivo = 'Regresó a Ortopedia';
  assert exists (select from public.pendiente_actualizaciones u
                  where u.estancia_id = pg_temp.k('o1') and u.valor = 'regresa_ortopedia'
                    and u.id = (select actualizacion_id from public.cambios_de_servicio where id = (r ->> 'cambio_id')::uuid));
  -- Ya en Ortopedia y en su cama: no hay a dónde regresar.
  assert pg_temp.error_de(format($q$select app.fn_regresa_ortopedia('%s', null, true)$q$, pg_temp.k('o1'))) like 'P0001:%';
  -- Deshacer el regreso: vuelve a estar a cargo del otro servicio (encadenado).
  d := app.fn_deshacer_cambio_servicio((r ->> 'cambio_id')::uuid);
  assert pg_temp.abiertos(pg_temp.k('o1'), 'a_cargo_otro_servicio') = 1, d::text;
  assert (select origen from public.pendientes where estancia_id = pg_temp.k('o1') and tipo = 'a_cargo_otro_servicio'
            and estado = 'abierto') = 'cadena';

  -- Paciente de otro servicio (cama ajena, sin "a cargo"): no puede "quedarse en la misma".
  assert pg_temp.error_de(format($q$select app.fn_regresa_ortopedia('%s', null, true)$q$, pg_temp.k('mi'))) like '22023:%';
  -- A una cama de Ortopedia ocupada: no (cama única, como cualquier cambio de cama).
  assert pg_temp.error_de(format($q$select app.fn_regresa_ortopedia('%s', '101')$q$, pg_temp.k('mi'))) like '23505:%';
  -- A una libre: deja de ser cama ajena y cuenta en la ocupación.
  r := app.fn_regresa_ortopedia(pg_temp.k('mi'), '105');
  assert r ->> 'cama' = '105' and not (r ->> 'cama_ajena')::boolean, r::text;
  select * into o from app.ocupacion_servicio('00000000-0000-0000-0000-0000000150b1');
  assert o.estancias_activas = 3 and o.en_cama_ajena = 1 and o.fuera_de_catalogo = 1, o::text;  -- (MI-214: prestada, 0243)
end $$;

-- Deshacer: solo quien lo hizo (o el jefe) y solo en su plazo.
select pg_temp.como('00000000-0000-0000-0000-0000000150d3');
select app.declarar_personal('00000000-0000-0000-0000-0000000150c3');
do $$
declare c uuid := (select id from public.cambios_de_servicio where estancia_id = pg_temp.k('mi') order by secuencia desc limit 1);
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_cambio_servicio('%s')$q$, c)) like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000150d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000150c1');
reset role;
alter table public.cambios_de_servicio disable trigger fijo;
update public.cambios_de_servicio set creado_en = creado_en - interval '11 minutes' where estancia_id = pg_temp.k('mi');
alter table public.cambios_de_servicio enable trigger fijo;
set local role authenticated;
do $$
declare c uuid := (select id from public.cambios_de_servicio where estancia_id = pg_temp.k('mi') order by secuencia desc limit 1);
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_cambio_servicio('%s')$q$, c)) like 'P0001:%';
  -- El registro no se edita ni se borra.
  assert pg_temp.error_de(format($q$update public.cambios_de_servicio set motivo = 'x' where id = '%s'$q$, c)) like '42501:%';
end $$;
reset role;
do $$
begin
  assert pg_temp.error_de($q$update public.cambios_de_servicio set motivo = 'x'$q$) like 'P0001:%';
end $$;

-- Otro servicio (B) no ve ni toca nada de A.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000150d2');
select app.declarar_personal('00000000-0000-0000-0000-0000000150c2');
do $$
begin
  assert not exists (select from public.cambios_de_servicio);
  assert pg_temp.error_de(format($q$select app.fn_pasa_a_otro_servicio('%s', 'Cardiología', 'Infarto', true)$q$,
                                 pg_temp.k('o2'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_cambio_servicio('%s')$q$,
                                 (select id from k where nombre = 'o1'))) like 'P0002:%';
end $$;

-- ── 3. "¿Va a requerir cirugía?" ───────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000150d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000150c1');
do $$
declare r jsonb;
begin
  -- "No se sabe": sin protocolo, a cargo del otro servicio y la pregunta pendiente.
  perform pg_temp.guardar('ns', pg_temp.ingresar('NoSe', '1500000006', 'otro_servicio', 'CG-7', 'Cirugía general', false));
  perform app.fn_crear_pendiente(pg_temp.k('ns'), 'preguntar_cirugia');
  perform app.fn_a_cargo_otro_servicio(pg_temp.k('ns'), 'Manejo conjunto', 'Cirugía general');
  assert pg_temp.abiertos(pg_temp.k('ns'), 'preguntar_cirugia') = 1;
  assert app.grupo_pendiente('preguntar_cirugia') = 'preguntas';
  -- Sí: entra al protocolo prequirúrgico y deja la actualización diaria del otro servicio.
  r := app.fn_responder_cirugia(pg_temp.k('ns'), true);
  assert (r ->> 'requiere_protocolo')::boolean and r ->> 'estado' = 'recien_ingresado', r::text;
  assert pg_temp.abiertos(pg_temp.k('ns'), 'preguntar_cirugia') = 0;
  assert pg_temp.abiertos(pg_temp.k('ns'), 'a_cargo_otro_servicio') = 0;
  assert pg_temp.abiertos(pg_temp.k('ns'), 'ecg') = 1 and pg_temp.abiertos(pg_temp.k('ns'), 'rx_lesion') = 1;
  assert (pg_temp.e(pg_temp.k('ns'))).cama_ajena, 'sigue en la cama del otro servicio';
  -- No: seguimiento con actualización diaria, sin protocolo.
  perform pg_temp.guardar('nn', pg_temp.ingresar('NoNo', '1500000007', 'otro_servicio', 'CG-8', 'Cirugía general', false));
  perform app.fn_crear_pendiente(pg_temp.k('nn'), 'preguntar_cirugia');
  r := app.fn_responder_cirugia(pg_temp.k('nn'), false);
  assert not (r ->> 'requiere_protocolo')::boolean and r ->> 'estado' = 'en_evolucion', r::text;
  assert pg_temp.abiertos(pg_temp.k('nn'), 'preguntar_cirugia') = 0;
  assert (select cierre_nota from public.pendientes where estancia_id = pg_temp.k('nn') and tipo = 'preguntar_cirugia')
         like 'No requiere cirugía%';
end $$;

-- ── 4. "Programar cirugía" ─────────────────────────────────────────────────────
-- Protocolo completo (joven sin crónicas: sin VPO/VPA): labs, ECG, Rx de la lesión y tele.
create or replace function pg_temp.completar(estancia uuid, tomado timestamptz default now()) returns void
language plpgsql as $$
declare x record;
begin
  perform app.fn_capturar_laboratorios(estancia, 12.5, 12, 250000, null, null, tomado);
  for x in select id from public.pendientes
            where estancia_id = estancia and estado = 'abierto'
              and tipo in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax') loop
    perform app.fn_decidir_pendiente(x.id, 'hecho');
  end loop;
  for x in select id from public.pendientes
            where estancia_id = estancia and estado = 'abierto' and tipo = 'labs_tomados' loop
    perform app.fn_decidir_pendiente(x.id, 'hecho');
  end loop;
end $$;

do $$
declare p public.pendientes; p2 public.pendientes; r jsonb; f jsonb; h jsonb; v uuid; nacio timestamptz;
begin
  perform pg_temp.guardar('q1', pg_temp.ingresar('Qx1', '1500000008', 'urgencias', '103'));
  -- Aún no cumple: no nace.
  assert (pg_temp.prog(pg_temp.k('q1'))).id is null;
  assert app.protocolo_para_programar(pg_temp.e(pg_temp.k('q1'))) ->> 'cumple' = 'false';
  perform pg_temp.completar(pg_temp.k('q1'));
  -- Cumple: nace "listo" (uno solo, idempotente).
  p := pg_temp.prog(pg_temp.k('q1'));
  assert p.id is not null and p.datos ->> 'condicion' = 'listo' and p.origen = 'regla', p::text;
  assert (pg_temp.e(pg_temp.k('q1'))).estado = 'listo_para_programar';
  perform app.fn_crear_pendiente(pg_temp.k('q1'), 'curacion');  -- otra operación: no duplica
  assert pg_temp.abiertos(pg_temp.k('q1'), 'programar_cirugia') = 1;
  nacio := p.creado_en;
  -- Su grupo en Hoy en el piso y su lugar en la fila del censo.
  h := app.hoy_en_el_piso();
  assert exists (select from jsonb_array_elements(h -> 'pendientes_por_tipo') g
                  where g ->> 'grupo' = 'programar'
                    and exists (select from jsonb_array_elements(g -> 'pacientes') x
                                 where x ->> 'pendiente_id' = p.id::text)), h::text;
  select app.censo_fila(e) into f from public.estancias e where e.id = pg_temp.k('q1');
  assert f -> 'programar' ->> 'pendiente_id' = p.id::text and f -> 'programar' ->> 'condicion' = 'listo', f::text;
  -- "Hecho" a mano no existe: sigue sin cerrarse (se cierra solo al programarse).
  -- Sí: confirmado.
  r := app.fn_confirmar_programar(p.id);
  assert r ->> 'confirmado_en' is not null, r::text;
  -- No: más laboratorios y "otro"; cada faltante nace como pendiente propio; condicionado.
  assert pg_temp.error_de(format($q$select app.fn_condicionar_programar('%s', '{}')$q$, p.id)) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_condicionar_programar('%s', '{otro}')$q$, p.id)) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_condicionar_programar('%s', '{mas_laboratorios}', null, 'enfermeria')$q$, p.id)) like '22023:%';
  r := app.fn_condicionar_programar(p.id, '{mas_laboratorios,otro}', 'Ecocardiograma', 'anestesiologia');
  assert jsonb_array_length(r -> 'creados') = 2, r::text;
  p2 := pg_temp.prog(pg_temp.k('q1'));
  assert p2.id = p.id and p2.creado_en = nacio and p2.datos ->> 'condicion' = 'condicionado'
         and p2.datos ->> 'confirmado_en' is null, p2::text;
  assert pg_temp.abiertos(pg_temp.k('q1'), 'actualizar_labs') = 1;
  assert (select descripcion from public.pendientes where estancia_id = pg_temp.k('q1') and tipo = 'otro' and estado = 'abierto')
         = 'Para programar: Ecocardiograma (pidió Anestesiología)';
  assert pg_temp.error_de(format($q$select app.fn_confirmar_programar('%s')$q$, p.id)) like 'P0001:%';
  -- Llegan los laboratorios (cierran "Más laboratorios"): sigue condicionado por el otro faltante.
  perform app.fn_capturar_laboratorios(pg_temp.k('q1'), 12.8, 12, 260000, null, null, now());
  assert pg_temp.abiertos(pg_temp.k('q1'), 'actualizar_labs') = 0;
  assert (pg_temp.prog(pg_temp.k('q1'))).datos ->> 'condicion' = 'condicionado';
  -- Se resuelve el último: vuelve solo a listo y vuelve a preguntar (sin confirmación).
  perform app.fn_decidir_pendiente((select id from public.pendientes where estancia_id = pg_temp.k('q1')
                                     and tipo = 'otro' and estado = 'abierto'), 'hecho', 'Ecocardiograma normal');
  p2 := pg_temp.prog(pg_temp.k('q1'));
  assert p2.datos ->> 'condicion' = 'listo' and p2.datos ->> 'confirmado_en' is null and p2.creado_en = nacio, p2::text;
  -- Se condiciona solo: grave (y vuelve al quitarlo).
  perform app.fn_marcar_grave(pg_temp.k('q1'), true, 'Desaturación');
  p2 := pg_temp.prog(pg_temp.k('q1'));
  assert p2.datos ->> 'condicion' = 'condicionado' and p2.datos -> 'motivos' ->> 0 like 'Grave%', p2::text;
  perform app.fn_marcar_grave(pg_temp.k('q1'), false);
  assert (pg_temp.prog(pg_temp.k('q1'))).datos ->> 'condicion' = 'listo';
  -- Deshacer un condicionamiento: cancela sus faltantes y vuelve a listo.
  r := app.fn_condicionar_programar(p.id, '{material}');
  assert (pg_temp.prog(pg_temp.k('q1'))).datos ->> 'condicion' = 'condicionado';
  r := app.fn_deshacer_condicion((r ->> 'evento_id')::uuid);
  assert (pg_temp.prog(pg_temp.k('q1'))).datos ->> 'condicion' = 'listo', r::text;
  assert pg_temp.abiertos(pg_temp.k('q1'), 'otro') = 0;
  -- Historial: cuántas veces y por qué (sin contar lo deshecho).
  select app.censo_fila(e) -> 'programar' into f from public.estancias e where e.id = pg_temp.k('q1');
  assert (f ->> 'veces_condicionado')::integer = 2, f::text;
  assert exists (select from jsonb_array_elements(f -> 'historial') x
                  where x ->> 'tipo' = 'condicionado' and x -> 'faltantes' ? 'mas_laboratorios'
                    and x ->> 'pidio' = 'anestesiologia' and x ->> 'otro_texto' = 'Ecocardiograma'), f::text;
  assert exists (select from jsonb_array_elements(f -> 'historial') x where (x ->> 'deshecho')::boolean);
  -- Otra persona no lo deshace.
  r := app.fn_condicionar_programar(p.id, '{tiempo_quirurgico}');
  perform pg_temp.guardar('ev', (r ->> 'evento_id')::uuid);
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000150d3');
select app.declarar_personal('00000000-0000-0000-0000-0000000150c3');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_condicion('%s')$q$, pg_temp.k('ev'))) like '42501:%';
  assert not ((select app.censo_fila(e) -> 'programar' -> 'historial' -> -1 from public.estancias e
                where e.id = pg_temp.k('q1')) ->> 'puede_deshacer')::boolean;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000150d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000150c1');
do $$
declare p public.pendientes;
begin
  assert ((select app.censo_fila(e) -> 'programar' -> 'historial' -> -1 from public.estancias e
            where e.id = pg_temp.k('q1')) ->> 'puede_deshacer')::boolean;
  perform app.fn_deshacer_condicion(pg_temp.k('ev'));
  p := pg_temp.prog(pg_temp.k('q1'));
  assert p.datos ->> 'condicion' = 'listo', p::text;
  -- Laboratorios vencidos (vigencia de 2 días en este servicio): se condiciona solo, no se borra.
  perform pg_temp.guardar('q2', pg_temp.ingresar('Qx2', '1500000009', 'urgencias', '104'));
  perform pg_temp.completar(pg_temp.k('q2'), now() - interval '3 days');
  assert (pg_temp.prog(pg_temp.k('q2'))).id is null, 'con labs vencidos no nace';
  assert app.protocolo_para_programar(pg_temp.e(pg_temp.k('q2'))) -> 'motivos' ->> 0 like 'Laboratorios vencidos%';
  perform app.fn_capturar_laboratorios(pg_temp.k('q2'), 12.5, 12, 250000, null, null, now());
  assert (pg_temp.prog(pg_temp.k('q2'))).datos ->> 'condicion' = 'listo';
  -- Si deja de requerir protocolo: no aplica (no se borra).
  perform app.fn_requiere_protocolo(pg_temp.k('q2'), false);
  assert pg_temp.abiertos(pg_temp.k('q2'), 'programar_cirugia') = 0;
  assert (select estado::text || ':' || cierre_nota from public.pendientes
           where estancia_id = pg_temp.k('q2') and tipo = 'programar_cirugia') = 'cancelado:Ya no requiere protocolo prequirúrgico';
end $$;
reset role;

-- Vuelve a requerir protocolo: el "Programar" que renace es el mismo pendiente (se encadena al
-- cancelado y hereda su nacimiento: 0141/0143). Se envejece el cancelado para que se note.
alter table public.pendientes disable trigger user;
update public.pendientes
   set creado_en = creado_en - interval '2 days', nacio_en = nacio_en - interval '2 days',
       proceso_desde = proceso_desde - interval '2 days'
 where estancia_id = pg_temp.k('q2') and tipo = 'programar_cirugia';
alter table public.pendientes enable trigger user;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000150d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000150c1');
do $$
declare v public.pendientes; p public.pendientes; f jsonb; r jsonb;
begin
  select * into v from public.pendientes where estancia_id = pg_temp.k('q2') and tipo = 'programar_cirugia';
  assert v.nacio_en < now() - interval '1 day', v::text;
  perform app.fn_requiere_protocolo(pg_temp.k('q2'), true);
  p := pg_temp.prog(pg_temp.k('q2'));
  assert p.id is not null and p.id <> v.id and p.origen = 'cadena' and p.anterior_id = v.id
         and p.nacio_en = v.nacio_en and p.nacio_de = v.id, p::text;
  select app.censo_fila(e) -> 'programar' into f from public.estancias e where e.id = pg_temp.k('q2');
  assert (f ->> 'desde')::timestamptz = v.nacio_en, f::text;
  -- Condicionado tras renacer: su faltante se liga a la raíz y conserva el nacimiento.
  r := app.fn_condicionar_programar(p.id, '{material}');
  select app.censo_fila(e) -> 'programar' into f from public.estancias e where e.id = pg_temp.k('q2');
  assert f ->> 'condicion' = 'condicionado' and jsonb_array_length(f -> 'faltantes') = 1
         and (f ->> 'desde')::timestamptz = v.nacio_en and (f ->> 'veces_condicionado')::integer = 1, f::text;
  assert (select datos ->> 'programar_id' from public.pendientes
           where estancia_id = pg_temp.k('q2') and tipo = 'otro' and estado = 'abierto') = v.id::text;
  -- Un historial que viene del pendiente anterior también se ve.
  assert exists (select from jsonb_array_elements(f -> 'historial') x
                  where x ->> 'tipo' = 'cerrado'), f::text;
  -- Se resuelve: vuelve solo a listo, mismo nacimiento.
  perform app.fn_decidir_pendiente((select id from public.pendientes where estancia_id = pg_temp.k('q2')
                                     and tipo = 'otro' and estado = 'abierto'), 'hecho', 'Ya se hizo');
  p := pg_temp.prog(pg_temp.k('q2'));
  assert p.datos ->> 'condicion' = 'listo' and p.nacio_en = v.nacio_en, p::text;
end $$;
reset role;

-- Vencen con el reloj (la toma envejece sin que nadie toque al paciente): la sincronización de
-- cada hora lo condiciona.
alter table public.laboratorios disable trigger user;
update public.laboratorios set tomado_en = tomado_en - interval '3 days' where estancia_id = pg_temp.k('q1');
alter table public.laboratorios enable trigger user;
select app.sincronizar_programar_todos() > 0;
do $$
declare p public.pendientes := pg_temp.prog(pg_temp.k('q1'));
begin
  assert p.datos ->> 'condicion' = 'condicionado' and p.datos -> 'motivos' ->> 0 like 'Laboratorios vencidos%', p::text;
end $$;

-- Llegan laboratorios nuevos: vuelve a listo. Al programarse se cierra solo.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000150d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000150c1');
select app.fn_capturar_laboratorios(pg_temp.k('q1'), 12.5, 12, 250000, null, null, now()) is not null;
reset role;
do $$
declare c uuid;
begin
  assert (pg_temp.prog(pg_temp.k('q1'))).datos ->> 'condicion' = 'listo';
  perform pg_temp.guardar('pq1', (pg_temp.prog(pg_temp.k('q1'))).id);
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id, estado,
                               diagnostico_cie10)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', '00000000-0000-0000-0000-0000000150c1', 'programada',
         'S72.0'
    from public.estancias e where e.id = pg_temp.k('q1')
  returning id into c;
  assert pg_temp.abiertos(pg_temp.k('q1'), 'programar_cirugia') = 0;
  assert (select cierre_nota from public.pendientes where id = pg_temp.k('pq1')) = 'Cirugía programada';
  assert (select tipo from public.programar_eventos where estancia_id = pg_temp.k('q1') order by secuencia desc limit 1)
         = 'cerrado';
  -- El historial es de solo inserción.
  assert pg_temp.error_de($q$update public.programar_eventos set motivos = '{}'$q$) like 'P0001:%';
end $$;

-- Otro servicio no ve el historial de "Programar" de A.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000150d2');
select app.declarar_personal('00000000-0000-0000-0000-0000000150c2');
do $$
begin
  assert not exists (select from public.programar_eventos);
  assert pg_temp.error_de(format($q$select app.fn_confirmar_programar('%s')$q$, pg_temp.k('pq1'))) like 'P0002:%';
end $$;
reset role;

rollback;
