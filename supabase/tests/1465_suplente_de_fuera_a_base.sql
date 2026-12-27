-- Pruebas de 1465: el suplente de fuera pasa a médico de base con el turno que se le pone en su ficha, y es la misma
-- persona. Dos hospitales («a» y «b») y otro servicio del «a» («e»).
begin;
\ir lib/dos_hospitales.sql

do $$
declare h text;
begin
  foreach h in array array['a', 'b', 'e'] loop
    set local session_replication_role = replica;
    delete from public.ausentismos where servicio_id = pg_temp.id_de(h);
    set local session_replication_role = origin;
    perform app.proteger_guardados(pg_temp.id_de(h), 'acceso', true);
  end loop;
end $$;

create temp table memoria (clave text primary key, id uuid) on commit drop;
grant all on memoria to authenticated;
create function pg_temp.m(c text) returns uuid language sql as $$ select id from memoria where clave = c $$;
create function pg_temp.hoy(h text) returns date language sql security definer as $$ select app.hoy_del_servicio(pg_temp.id_de(h)) $$;
create function pg_temp.fin(p uuid) returns date language sql security definer as $$ select app.fin_de_acceso(p) $$;
create function pg_temp.fila(p uuid) returns jsonb language sql security definer as $$
  select jsonb_build_object('fuera', m.de_fuera, 'turno', m.turno, 'matricula', m.matricula, 'pin', n.hash)
    from public.medicos_base m left join privado.pines n on n.personal_id = m.personal_id where m.personal_id = p $$;
create function pg_temp.pista(q text, out hint text, out detalle text, out codigo text) language plpgsql as $$
begin
  execute q;
exception when others then
  get stacked diagnostics hint = pg_exception_hint, detalle = pg_exception_detail, codigo = returned_sqlstate;
end $$;
create function pg_temp.turno(p uuid, visto text, nuevo text, clave uuid default gen_random_uuid()) returns jsonb language sql as $$
  select app.fn_editar_persona(p, 'turno', nuevo, jsonb_build_object('turno', visto), clave) $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

-- Cada hospital tiene su suplente de fuera, con la misma matrícula, y su ausencia ya terminó.
do $$
declare h text; v jsonb;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'jefe');
    v := app.fn_guardar_ausencia(null, pg_temp.id_de(h, 4), jsonb_build_object('tipo', 'vacaciones', 'desde', pg_temp.hoy(h) - 5,
      'hasta', pg_temp.hoy(h) - 1, 'suplente', null, 'fuera', jsonb_build_object('nombre', 'Dr. Prueba Uno', 'matricula', '99001122')), '{}', null, null);
    insert into memoria values (h, (v ->> 'suplente')::uuid), (h || '_aus', (v ->> 'id')::uuid);
    assert pg_temp.fin(pg_temp.m(h)) < pg_temp.hoy(h), 'ya no entra';
  end loop;
end $$;
reset role;
insert into privado.pines (personal_id, hash) select id, 'huella ficticia' from memoria where clave in ('a', 'b');
set local role authenticated;

-- Su matrícula, al darla de alta o al ponerla en otra ficha: se dice de quién es, solo en su servicio.
do $$
declare r record; antes bigint; alta text := $q$select app.fn_alta_medico_base('Dr. Prueba Uno', '9900-1122', 'matutino')$q$;
begin
  perform pg_temp.entrar('a', 'jefe');
  select count(*) into antes from public.personal;
  r := pg_temp.pista(alta);
  assert r.codigo = '23505' and r.hint = 'matricula_de_suplente' and r.detalle = 'Dr. Prueba Uno', r::text;
  r := pg_temp.pista(format('select app.fn_editar_persona(%L, ''matricula'', ''99001122'')', pg_temp.id_de('a', 4)));
  assert r.codigo = '23505' and r.hint = 'matricula_de_suplente' and r.detalle = 'Dr. Prueba Uno', r::text;
  assert (select count(*) from public.personal) = antes, 'nada a medias';
  perform app.fn_editar_persona(pg_temp.m('a'), 'matricula', '99001122');
  perform pg_temp.entrar('e', 'jefe');
  r := pg_temp.pista(alta);
  assert r.codigo = '23505' and r.hint = '' and r.detalle !~ 'Prueba', 'al otro servicio no se le dice de quién es: ' || r;
  perform pg_temp.entrar('a', 'residente');
  assert (pg_temp.pista(alta)).codigo = '42501' and (pg_temp.pista(alta)).hint = '', 'solo el jefe';
end $$;

-- Con su turno queda como médico de base: la misma persona, con su PIN y lo que suplió.
do $$
declare s uuid := pg_temp.m('a'); k uuid := gen_random_uuid(); v jsonb; h text;
begin
  foreach h in array array['b', 'e'] loop
    perform pg_temp.entrar(h, 'jefe');
    assert (pg_temp.pista(format('select pg_temp.turno(%L, null, ''matutino'')', s))).codigo = 'P0002', 'el vecino no lo toca';
  end loop;
  perform pg_temp.entrar('a', 'residente');
  assert (pg_temp.pista(format('select pg_temp.turno(%L, null, ''matutino'')', s))).codigo = '42501', 'solo el jefe';
  perform pg_temp.entrar('a', 'jefe');
  assert (pg_temp.pista(format('update public.medicos_base set turno = ''matutino'' where personal_id = %L', s))).codigo = '23514',
    'el turno del de fuera solo se pone desde su ficha';
  v := pg_temp.turno(s, null, 'matutino', k);
  assert v = '{"igual": false, "a_base": true}', v::text;
  assert pg_temp.turno(s, null, 'matutino', k) = v, 'repetir por mala señal contesta lo mismo';
  assert pg_temp.fila(s) = '{"fuera": false, "turno": "matutino", "matricula": "99001122", "pin": "huella ficticia"}', pg_temp.fila(s)::text;
  assert pg_temp.fin(s) is null, 'su acceso ya no se cierra';
  assert (select a.suplente_id = s from public.ausentismos a where a.id = pg_temp.m('a_aus')), 'lo que suplió sigue siendo suyo';
  assert pg_temp.fila(pg_temp.m('b')) @> '{"fuera": true, "turno": null}', 'el del vecino sigue igual';
  -- Ya es del servicio: su matrícula repetida se dice como la de cualquiera.
  assert (pg_temp.pista($q$select app.fn_alta_medico_base('Otra Prueba', '99001122', 'matutino')$q$)).hint = '';
end $$;

-- Dos jefes a la vez, deshacer, y deshacer cuando ya no se puede.
do $$
declare s uuid := pg_temp.m('a'); r record; v jsonb;
begin
  perform pg_temp.entrar('a', 'jefe');
  r := pg_temp.pista(format('select pg_temp.turno(%L, null, ''vespertino'')', s));
  assert r.codigo = 'PT409' and r.hint = 'dato_cambio', 'quien lo abrió antes no le cambia el turno sin saberlo';
  assert pg_temp.turno(s, null, 'matutino') = '{"igual": true}', 'los dos lo mismo';
  perform pg_temp.turno(s, 'matutino', null);
  assert pg_temp.fila(s) @> '{"fuera": true, "turno": null}' and pg_temp.fin(s) < pg_temp.hoy('a'), 'deshacer: otra vez de fuera';
  perform pg_temp.turno(s, null, 'vespertino');
  assert pg_temp.fila(s) @> '{"fuera": false}';
  -- Ya en el rol, no regresa.
  update public.medicos_base set orden_rol = 90 where personal_id = s;
  assert (pg_temp.pista(format('select pg_temp.turno(%L, ''vespertino'', null)', s))).codigo = '22023';
  update public.medicos_base set orden_rol = null where personal_id = s;
  -- Ni con una ausencia propia.
  v := app.fn_guardar_ausencia(null, s, jsonb_build_object('tipo', 'vacaciones', 'desde', pg_temp.hoy('a') + 9, 'hasta', pg_temp.hoy('a') + 10, 'suplente', null), '{}', null, null);
  assert (pg_temp.pista(format('select pg_temp.turno(%L, ''vespertino'', null)', s))).codigo = '22023', 'con una ausencia propia se queda';
  -- Ya con otro turno, quitárselo no lo saca del servicio.
  perform pg_temp.turno(s, 'vespertino', 'matutino');
  perform pg_temp.turno(s, 'matutino', null);
  assert pg_temp.fila(s) @> '{"fuera": false, "turno": null}', 'sigue de base';
end $$;
rollback;
