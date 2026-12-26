-- 1332 · Altas de residente y de médico de base con clave contra repetidos: la misma contesta la misma persona, con
-- otros datos se rechaza, con otra clave es otra alta. Fechas del servicio y permisos de siempre. Dos hospitales.
begin;
-- Una de sus unidades se muda a una zona lejana, fuera de las de México (1480).
alter table public.unidades drop constraint if exists unidades_zona_de_mexico;
\ir lib/acceso_dos_hospitales.sql
select pg_temp.telefono_de_residente();
create function pg_temp.residente(nombre text, clave uuid default null, g text default 'aA', fin date default null) returns uuid
language sql as $$ select app.fn_alta_residente(nombre, 'R1', pg_temp.k('g-' || g), p_fin_rotacion => fin, p_clave => clave) $$;
create function pg_temp.medico(nombre text, matricula text, clave uuid default null) returns uuid
language sql as $$ select app.fn_alta_medico_base(nombre, matricula, 'matutino', true, clave) $$;
create function pg_temp.cuantas(n text) returns integer language sql as
  $$ select jsonb_array_length(pg_temp.fila('public.personal', format('x.nombre_completo = %L', n))) $$;
create function pg_temp.hoy() returns date language sql security definer set search_path = pg_catalog, public as
  $$ select app.hoy_del_servicio(id) from public.servicios where clave = 'dos-a' $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare v uuid; c constant uuid := gen_random_uuid(); d constant uuid := gen_random_uuid();
  e constant uuid := gen_random_uuid(); f jsonb; quien text;
begin
  perform pg_temp.soy('ana');
  v := pg_temp.residente('Nuevo Ficticio', c);
  assert pg_temp.residente('Nuevo Ficticio', c) = v and pg_temp.cuantas('Nuevo Ficticio') = 1, 'repetida';
  assert jsonb_array_length(pg_temp.fila('public.guardia_asignaciones', format('x.residente_id = %L', v))) = 1, 'una guardia';
  f := pg_temp.falla(format('select pg_temp.residente(''Otro Ficticio'', %L)', c));
  assert f ->> 'codigo' = '22023' and f ->> 'pista' = 'clave_usada' and pg_temp.cuantas('Otro Ficticio') = 0, f::text;
  assert pg_temp.residente('Nuevo Ficticio', gen_random_uuid()) <> v and pg_temp.cuantas('Nuevo Ficticio') = 2, 'otra clave';
  assert pg_temp.residente('Nuevo Ficticio') <> v and pg_temp.cuantas('Nuevo Ficticio') = 3, 'sin clave, como antes';
  -- Un alta rechazada suelta su clave: corregida la causa, el mismo envío entra.
  assert pg_temp.falla(format('select pg_temp.residente(''Con Fin'', %L, fin => pg_temp.hoy() - 1)', d)) ->> 'codigo' = '22023', 'fin pasado';
  assert pg_temp.residente('Con Fin', d, fin => pg_temp.hoy()) is not null, 'hoy todavía sirve';

  v := pg_temp.medico('Base Ficticia', '133200001', e);
  assert pg_temp.fila('public.medicos_base', format('x.personal_id = %L', v)) #>> '{0,orden_rol}' = '1', 'al rol';
  assert pg_temp.medico('Base Ficticia', '133200001', e) = v and pg_temp.cuantas('Base Ficticia') = 1, 'repetida';
  assert pg_temp.falla(format('select pg_temp.medico(''Base Ficticia'', ''133200002'', %L)', e)) ->> 'pista' = 'clave_usada';
  assert pg_temp.falla(format('select pg_temp.residente(''Base Ficticia'', %L)', e)) ->> 'pista' = 'clave_usada', 'es de otra alta';
  assert pg_temp.falla($q$select pg_temp.medico('Base Ficticia', '133200001', gen_random_uuid())$q$) ->> 'codigo' = '23505', 'matrícula';
  assert pg_temp.falla($q$select app.fn_alta_medico_base('Sin Matrícula', null, p_clave => gen_random_uuid())$q$) ->> 'codigo' = '23502';

  -- El suplente también da de alta; la clave es de quien la mandó.
  perform pg_temp.soy('beto');
  assert pg_temp.falla(format('select pg_temp.medico(''Base Ficticia'', ''133200001'', %L)', e)) ->> 'pista' = 'clave_usada';
  assert pg_temp.medico('Base Suplente', '133200003', gen_random_uuid()) is not null, 'suplente';
  -- La vecina con la misma clave: otra persona, en su hospital.
  perform pg_temp.soy('vera');
  assert pg_temp.residente('Nuevo Vecino', c, 'bA') is not null
     and pg_temp.fila('public.personal', $q$x.nombre_completo = 'Nuevo Vecino'$q$) #>> '{0,servicio_id}' = pg_temp.k('sb')::text, 'vecina';
  assert pg_temp.falla($q$select pg_temp.residente('Nuevo Vecino', gen_random_uuid(), 'aA')$q$) ->> 'codigo' = '22023', 'guardia ajena';
  -- Sin jefatura.
  foreach quien in array array['caro', 'res', null] loop
    perform pg_temp.soy(quien);
    assert pg_temp.falla(format('select pg_temp.residente(''Nuevo Ficticio'', %L)', c)) ->> 'codigo' = '42501', quien;
    assert pg_temp.falla(format('select pg_temp.medico(''Base Ficticia'', ''133200001'', %L)', e)) ->> 'codigo' = '42501', quien;
  end loop;
end $$;
reset role;

-- Las fechas del servicio: en la zona de fábrica, las mismas de siempre; en otra, las suyas.
do $$
declare v_guardia date;
begin
  perform pg_temp.soy('ana');
  assert (select zona_horaria from public.unidades where id = pg_temp.k('ua')) = 'America/Merida';
  assert app.hoy_del_servicio(pg_temp.k('sa')) = app.fecha_merida(now())
     and app.dia_de_guardia(now()) = app.fecha_merida(app.guardia_desde()), 'igual que antes';
  select g.desde into v_guardia from public.guardia_asignaciones g join public.personal p on p.id = g.residente_id
   where p.nombre_completo = 'Con Fin';
  assert v_guardia = app.fecha_merida(app.guardia_desde()), 'entra a su guardia el día de hoy';
  update public.unidades set zona_horaria = 'Pacific/Kiritimati' where id = pg_temp.k('ua');
  assert pg_temp.falla($q$select pg_temp.residente('Allá', fin => (now() at time zone 'Pacific/Kiritimati')::date)$q$) is null;
  assert pg_temp.falla($q$select pg_temp.residente('Allá Ayer', fin => (now() at time zone 'Pacific/Kiritimati')::date - 1)$q$)
         ->> 'codigo' = '22023', 'allá ya pasó';
end $$;
do $$
declare f text;
begin
  assert to_regprocedure('app.fn_alta_residente(text, text, uuid, text, boolean, date)') is null
     and to_regprocedure('app.fn_alta_medico_base(text, text, public.turno_laboral, boolean)') is null, 'una sola versión';
  foreach f in array array['app.fn_alta_residente(text, text, uuid, text, boolean, date, uuid)',
                           'app.fn_alta_medico_base(text, text, public.turno_laboral, boolean, uuid)'] loop
    assert has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
       and not has_function_privilege('service_role', f, 'execute'), f;
  end loop;
end $$;
rollback;
