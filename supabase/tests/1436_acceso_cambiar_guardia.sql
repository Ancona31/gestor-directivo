-- 1436 · Cambio de guardia desde las 07:00 siguientes: hoy sigue en la suya; volver a ella la deja como estaba; dos cambios
-- seguidos dejan solo el último; «Deshacer», choque y repetido con la regla común; con la hora de cada hospital.
begin;
\ir lib/acceso_dos_hospitales.sql
alter table public.unidades disable trigger zona_de_mexico;
alter table public.unidades disable trigger zona_fija;
create function pg_temp.son_las(h text, hora integer) returns void language sql as $$
  update public.unidades u set zona_horaria = case when o < 0 then 'Etc/GMT+' || -o else 'Etc/GMT-' || o end
    from (select (hora - extract(hour from now() at time zone 'UTC')::integer + 36) % 24 - 12 as o) x
   where u.id = pg_temp.k('u' || h) $$;
create function pg_temp.dia(h text) returns date language sql stable security definer set search_path = pg_catalog as
  $$ select app.dia_de_guardia_de(pg_temp.k('s' || h), now()) $$;
create function pg_temp.pasa(r text, g text, visto text default null, clave uuid default null) returns jsonb
language sql as $$ select app.fn_cambiar_guardia(pg_temp.k(r), case when g <> '' then pg_temp.k('g-' || g) end, p_clave => clave,
  p_visto => case when visto = '' then '{"guardia": null}' when visto is not null
                  then jsonb_build_object('guardia', pg_temp.k('g-' || visto)) end) $$;
-- Sus guardias de hoy y de mañana: «A>B».
create function pg_temp.va(r text) returns text language sql stable security definer set search_path = pg_catalog as $$
  select concat_ws('>', coalesce(app.guardia_de(pg_temp.k(r), d), '-'), coalesce(app.guardia_de(pg_temp.k(r), d + 1), '-'))
    from pg_temp.dia(substr(r, 5, 1)) d $$;
create function pg_temp.renglones(r text) returns bigint language sql stable security definer set search_path = pg_catalog as
  $$ select count(*) from public.guardia_asignaciones where residente_id = pg_temp.k(r) and anulado_en is null $$;
grant execute on all functions in schema pg_temp to public;
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('res-a1'), pg_temp.k('g-aA'), current_date - 30);
set local role authenticated;

do $$
declare
  v jsonb;
  c constant uuid := gen_random_uuid();
begin
  perform pg_temp.soy('ana');
  v := pg_temp.pasa('res-a1', 'aB', 'aA');
  assert pg_temp.va('res-a1') = 'A>B' and (v ->> 'desde')::date = pg_temp.dia('a') + 1 and not (v ->> 'vuelve')::boolean, v::text;
  -- Con un cambio por venir, otro lo sustituye; y volver a la de hoy la deja como estaba, sin renglones de más.
  perform pg_temp.pasa('res-a1', 'aC', 'aB');
  assert pg_temp.va('res-a1') = 'A>C' and pg_temp.renglones('res-a1') = 2;
  v := pg_temp.pasa('res-a1', 'aA', 'aC');
  assert pg_temp.va('res-a1') = 'A>A' and pg_temp.renglones('res-a1') = 1 and (v ->> 'vuelve')::boolean, v::text;
  -- Sin guardia: entra mañana, y deshacer la quita. A quien hoy tiene una no se le deja sin ninguna.
  perform pg_temp.pasa('res-a2', 'aA', '');
  assert pg_temp.va('res-a2') = '->A';
  perform pg_temp.pasa('res-a2', '', 'aA');
  assert pg_temp.va('res-a2') = '->-' and pg_temp.renglones('res-a2') = 0;
  assert pg_temp.falla($q$select pg_temp.pasa('res-a1', '', 'aA')$q$) ->> 'codigo' = '22023';

  -- Protegida: choca contra la que tendría mañana, no contra la de hoy.
  perform pg_temp.proteger(true);
  perform pg_temp.pasa('res-a1', 'aB', 'aA');
  perform pg_temp.soy('beto');
  v := pg_temp.falla($q$select pg_temp.pasa('res-a1', 'aC', 'aA')$q$);
  assert v ->> 'pista' = 'dato_cambio' and v #>> '{detalle,datos,0,ahora}' = pg_temp.k('g-aB')::text
     and v #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia', v::text;
  assert (pg_temp.pasa('res-a1', 'aB', 'aA') ->> 'igual')::boolean and pg_temp.va('res-a1') = 'A>B', 'la misma no choca ni se repite';
  assert pg_temp.falla($q$select app.fn_cambiar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aC'), '{}')$q$) ->> 'pista' = 'falta_visto';
  -- Quien vuelve a la de hoy también compara.
  perform pg_temp.pasa('res-a1', 'aA', 'aB');
  assert pg_temp.falla($q$select pg_temp.pasa('res-a1', 'aC', 'aB')$q$) ->> 'pista' = 'dato_cambio';
  v := pg_temp.pasa('res-a1', 'aC', 'aA', c);
  assert pg_temp.pasa('res-a1', 'aC', 'aA', c) = v and pg_temp.renglones('res-a1') = 2, 'repetida';
  perform pg_temp.soy('ana');
  perform pg_temp.pasa('res-a1', 'aB', 'aC');
  perform pg_temp.soy('beto');
  assert pg_temp.falla(format('select pg_temp.pasa(%L, %L, %L, %L)', 'res-a1', 'aC', 'aA', c)) ->> 'pista' = 'dato_cambio';

  -- «Deshacer»: mientras el cambio no empieza. Después ya no: sería otro cambio, para mañana.
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select app.fn_cambiar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aA'),
    jsonb_build_object('guardia', pg_temp.k('g-aB')), null, pg_temp.dia('a'))$q$) ->> 'codigo' = '22023', 'ya empezó';
  assert pg_temp.va('res-a1') = 'A>B', 'no cambió nada';
  perform app.fn_cambiar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aA'), jsonb_build_object('guardia', pg_temp.k('g-aB')), null,
    pg_temp.dia('a') + 1);
  assert pg_temp.va('res-a1') = 'A>A';
  perform pg_temp.pasa('res-a1', 'aB', 'aA');
end $$;
reset role;

-- La de hoy ya se desactivó y hay un cambio por venir: se puede volver a ella, y a otra desactivada no.
do $$ begin
  update public.guardias set activa = false where id in (pg_temp.k('g-aA'), pg_temp.k('g-aC'));
  set local role authenticated;
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.pasa('res-a1', 'aC', 'aB')$q$) ->> 'codigo' = '22023';
  perform pg_temp.pasa('res-a1', 'aA', 'aB');
  reset role;
  update public.guardias set activa = true where id in (pg_temp.k('g-aA'), pg_temp.k('g-aC'));
  set local role authenticated;
  assert pg_temp.va('res-a1') = 'A>A';
  perform pg_temp.pasa('res-a1', 'aB', 'aA');
  reset role;
end $$;

-- El rotante: desde su primer día, y no si termina antes.
do $$
declare
  h constant date := app.hoy_del_servicio(pg_temp.k('sa'));
begin
  update public.residentes set rotante = true, inicio_rotacion = h + 10, fin_rotacion = h + 40 where personal_id = pg_temp.k('res-a2');
  set local role authenticated;
  perform pg_temp.soy('ana');
  assert (pg_temp.pasa('res-a2', 'aA', '') ->> 'desde')::date = h + 10;
  assert (pg_temp.pasa('res-a2', 'aB', 'aA') ->> 'desde')::date = h + 10 and pg_temp.renglones('res-a2') = 1;
  -- Le mueven su primer día a más tarde: el cambio sigue sin empezar y se puede deshacer.
  reset role;
  update public.residentes set inicio_rotacion = h + 20 where personal_id = pg_temp.k('res-a2');
  update public.guardia_asignaciones set anulado_en = now() where residente_id = pg_temp.k('res-a2') and anulado_en is null;
  insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('res-a2'), pg_temp.k('g-aB'), h + 20);
  set local role authenticated;
  assert (app.fn_cambiar_guardia(pg_temp.k('res-a2'), pg_temp.k('g-aA'), jsonb_build_object('guardia', pg_temp.k('g-aB')), null,
    h + 10) ->> 'desde')::date = h + 20;
  perform pg_temp.pasa('res-a2', 'aB', 'aA');
  reset role;
  update public.residentes set inicio_rotacion = null, fin_rotacion = pg_temp.dia('a') where personal_id = pg_temp.k('res-a2');
  set local role authenticated;
  assert pg_temp.falla($q$select pg_temp.pasa('res-a2', 'aC', 'aB')$q$) ->> 'codigo' = '22023';
  reset role;
end $$;

-- A las 06:00 la guardia de hoy es la que entró ayer; en el otro hospital ya pasaron las 07:00.
do $$
declare v jsonb;
begin
  perform pg_temp.son_las('a', 6), pg_temp.son_las('b', 8);
  assert pg_temp.dia('a') = app.hoy_del_servicio(pg_temp.k('sa')) - 1 and pg_temp.dia('b') = app.hoy_del_servicio(pg_temp.k('sb'));
  set local role authenticated;
  perform pg_temp.soy('ana');
  assert (pg_temp.pasa('res-a1', 'aA', 'aB') ->> 'desde')::date = pg_temp.dia('a') + 1;
  perform pg_temp.soy('vera');
  v := pg_temp.pasa('res-b1', 'bA', '');
  assert (v ->> 'desde')::date = pg_temp.dia('b') + 1 and pg_temp.va('res-b1') = '->A';
  assert pg_temp.falla($q$select pg_temp.pasa('res-a1', 'bA', '')$q$) ->> 'codigo' = '22023', 'residente ajeno';
  assert pg_temp.falla($q$select pg_temp.pasa('res-b1', 'aA', 'bA')$q$) ->> 'codigo' = '22023', 'guardia ajena';
  perform pg_temp.soy('caro');
  assert pg_temp.falla($q$select pg_temp.pasa('res-a1', 'aB')$q$) ->> 'codigo' = '42501', 'sin jefatura';
  reset role;
  assert not has_function_privilege('anon', 'app.fn_cambiar_guardia(uuid, uuid, jsonb, uuid, date)', 'execute')
     and not has_function_privilege('service_role', 'app.fn_cambiar_guardia(uuid, uuid, jsonb, uuid, date)', 'execute');
end $$;
rollback;
