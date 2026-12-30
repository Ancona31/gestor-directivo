-- Pruebas de 1501: cuántos paquetes llegaron de los donadores. Con 0 sigue abierto; con 1 o más se cierra; lo que se pide
-- después de completar cubre lo que faltó y, con otro abierto, se suma; lo de antes queda «sin número». Dos hospitales («a» y «b»). Todo inventado.
begin;
\ir lib/dos_hospitales.sql

create temp table memoria (clave text primary key, id uuid) on commit drop;
grant all on memoria to authenticated;
create function pg_temp.m(c text) returns uuid language sql as $$ select id from memoria where clave = c $$;
create function pg_temp.guardar(c text, i uuid) returns uuid language sql as $$
  insert into memoria values (c, i) on conflict (clave) do update set id = excluded.id returning id $$;
create function pg_temp.error_de(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'ok';
exception when others then
  return sqlstate || ': ' || sqlerrm;
end $$;
create function pg_temp.ingresar(nss text) returns uuid language sql as $$
  select (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente de Prueba 1501', 'urgencias', nss, '1M1985OR', 'S52.3',
    'Fractura en tres partes', p_lado => 'derecho', p_requiere_protocolo => false) ->> 'estancia_id')::uuid $$;
-- Todo corre en una transacción, con una sola hora: cada pedido y cada cierre llevan la suya, para que se sepa cuál fue primero.
create function pg_temp.su_hora() returns timestamptz language sql volatile as $$
  select now() - interval '5 minutes' + (clock_timestamp() - now()) $$;
create function pg_temp.con_su_hora(p uuid) returns uuid language plpgsql security definer as $$
declare h timestamptz := pg_temp.su_hora();
begin
  set local session_replication_role = replica;
  update public.pendientes x set creado_en = h, nacio_en = least(x.nacio_en, h), proceso_desde = least(x.proceso_desde, h) where x.id = p;
  set local session_replication_role = origin;
  return p;
end $$;
create function pg_temp.cierra_a_su_hora() returns trigger language plpgsql as $$
begin
  new.cerrado_en := pg_temp.su_hora();
  return new;
end $$;
create trigger zz_a_su_hora before update on public.pendientes for each row
  when (old.estado = 'abierto' and new.estado = 'resuelto') execute function pg_temp.cierra_a_su_hora();
create function pg_temp.pedir(e uuid, n int, texto text default 'Donadores') returns uuid language sql as $$
  select pg_temp.con_su_hora((app.fn_crear_pendiente(e, 'donadores', texto, jsonb_build_object('escrito', true, 'paquetes', n))).id) $$;
-- «llegaron de pedidos», o lo que se sepa.
create function pg_temp.van(e uuid) returns text language sql as $$
  select coalesce((select case when x ->> 'sin_numero' = 'true' then 'sin número' when x ->> 'contestado' = 'false' then 'sin contestar'
                               else (x ->> 'llegaron') || ' de ' || (x ->> 'pedidos') end
                     from jsonb_array_elements(app.donadores_de_pacientes(array[e])) x), 'nada') $$;
create function pg_temp.estado(p uuid) returns text language sql as $$ select estado::text from public.pendientes where id = p $$;
grant execute on all functions in schema pg_temp to authenticated;

-- Lo que quedó cerrado antes de esto, y la foto que pide otro: se siembra.
select pg_temp.entrar('a', 'residente');
set local role authenticated;
select pg_temp.guardar('e' || n, pg_temp.ingresar('159600000' || n)) from generate_series(1, 9) n;
select pg_temp.guardar('viejo', pg_temp.pedir(pg_temp.m('e4'), 2));
reset role;
set local session_replication_role = replica;
update public.pendientes set estado = 'resuelto', cerrado_en = now() - interval '1 day', cerrado_por = pg_temp.id_de('a', 5),
       cierre_decision = 'hecho', cierre_nota = 'Ya están los donadores' where id = pg_temp.m('viejo');
set local session_replication_role = origin;
set local role authenticated;

-- ── 1. 0 de 2, 1 de 2 y el que faltaba ──────────────────────────────────────────
do $$
declare
  e uuid := pg_temp.m('e1');
  p uuid := pg_temp.guardar('p1', pg_temp.pedir(e, 2));
  k uuid := gen_random_uuid();
  r jsonb; r2 jsonb;
begin
  assert pg_temp.van(e) = 'sin contestar', pg_temp.van(e);
  -- Lo de siempre ya no lo cierra; «No aplica» sí.
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L)', p, 'hecho')) = 'P0001: Di cuántos paquetes llegaron';
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', p)) = 'P0001: Di cuántos paquetes llegaron';
  assert pg_temp.error_de(format('select app.fn_registrar_donadores(%L, null)', p)) like '22023:%';
  assert pg_temp.error_de(format('select app.fn_registrar_donadores(%L, -1)', p)) like '22023:%';
  assert pg_temp.error_de(format('select app.fn_registrar_donadores(%L, 21)', p)) like '22023:%';
  assert pg_temp.error_de(format('select app.fn_registrar_donadores(%L, 1, repeat(%L, 301))', p, 'x')) like '22023:%';
  assert pg_temp.error_de(format('select app.fn_registrar_donadores((app.fn_crear_pendiente(%L, %L, %L)).id, 1)', e, 'otro', 'x')) like '22023:%';

  r := app.fn_registrar_donadores(p, 0, '  El familiar   viene mañana ', null, k);
  assert not (r ->> 'cerrado')::boolean and pg_temp.estado(p) = 'abierto', r::text;
  assert pg_temp.van(e) = '0 de 2', pg_temp.van(e);
  assert (select x #>> array['abiertos', p::text, '0', 'comentario'] from jsonb_array_elements(app.donadores_de_pacientes()) x
           where x ->> 'estancia_id' = e::text) = 'El familiar viene mañana';
  -- El reintento contesta lo mismo y no lo anota otra vez; la misma clave con otra cosa, no.
  r2 := app.fn_registrar_donadores(p, 0, 'El familiar viene mañana', null, k);
  assert r2 ->> 'registro_id' = r ->> 'registro_id' and (r2 ->> 'repetido')::boolean, r2::text;
  assert (select count(*) from public.pendiente_donadores where pendiente_id = p) = 1;
  assert pg_temp.error_de(format('select app.fn_registrar_donadores(%L, 1, null, null, %L)', p, k)) like '22023:%';
  -- «Deshacer» el 0: vuelve a no estar contestado. El segundo toque no falla, y repetir el guardado lo dice.
  perform app.fn_deshacer_donadores((r ->> 'registro_id')::uuid);
  perform app.fn_deshacer_donadores((r ->> 'registro_id')::uuid);
  assert pg_temp.van(e) = 'sin contestar';
  assert pg_temp.error_de(format('select app.fn_registrar_donadores(%L, 0, %L, null, %L)', p, 'El familiar viene mañana', k)) like 'P0001: Eso se deshizo%';

  perform app.fn_registrar_donadores(p, 0, 'Viene mañana');
  r := app.fn_registrar_donadores(p, 1, 'Solo trajo uno');
  assert (r ->> 'cerrado')::boolean and pg_temp.estado(p) = 'resuelto' and pg_temp.van(e) = '1 de 2', r::text;
  assert (select cierre_nota = 'Solo trajo uno' and cierre_decision = 'hecho' from public.pendientes where id = p);
  -- Desde otro equipo suyo: lo mismo contesta igual; otra cuenta no la pisa.
  assert (app.fn_registrar_donadores(p, 1, 'Solo trajo uno') ->> 'repetido')::boolean;
  assert pg_temp.error_de(format('select app.fn_registrar_donadores(%L, 2)', p)) = 'P0001: Ya lo habías completado con 1: deshazlo para cambiarlo';
  assert pg_temp.error_de(format('select app.fn_deshacer_donadores(%L)', r ->> 'registro_id')) = 'P0001: Se deshace desde su pendiente';
  -- En completados: con cuántos iba, su comentario y los de antes.
  r2 := app.resultado_de_pendiente((select x from public.pendientes x where x.id = p)) -> 'donadores';
  assert r2 ->> 'llegaron' = '1' and r2 ->> 'pedidos' = '2' and r2 #>> '{cuentas,0,comentario}' = 'Viene mañana'
     and jsonb_array_length(r2 -> 'cuentas') = 2, r2::text;

  -- Se pide el que faltaba: mientras no llegue sigue «1 de 2»; al llegar, «2 de 2».
  p := pg_temp.guardar('p2', pg_temp.pedir(e, 1));
  assert pg_temp.van(e) = '1 de 2', pg_temp.van(e);
  perform app.fn_registrar_donadores(p, 1);
  assert pg_temp.van(e) = '2 de 2', pg_temp.van(e);
  -- Cada completado conserva con cuántos iba entonces.
  assert (app.resultado_de_pendiente((select x from public.pendientes x where x.id = pg_temp.m('p1'))) #>> '{donadores,llegaron}') = '1';
  assert (app.resultado_de_pendiente((select x from public.pendientes x where x.id = p)) #>> '{donadores,llegaron}') = '2';
  -- Ya completos, lo que se pida después sí suma.
  p := pg_temp.pedir(e, 2);
  assert pg_temp.van(e) = '2 de 4', pg_temp.van(e);
  perform app.fn_decidir_pendiente(p, 'no_aplica', 'Ya no hacen falta');
  assert pg_temp.van(e) = '2 de 2', 'lo que ya no aplica no se cuenta como pedido: ' || pg_temp.van(e);
end $$;

-- ── 2. «Deshacer» lo que se cerró: la cuenta ya no vale y se vuelve a preguntar ──
do $$
declare
  e uuid := pg_temp.m('e2');
  p uuid := pg_temp.pedir(e, 2);
  k uuid := gen_random_uuid();
  n uuid;
begin
  perform app.fn_registrar_donadores(p, 0, 'No contestan');
  perform app.fn_registrar_donadores(p, 2, null, null, k);
  assert pg_temp.van(e) = '2 de 2';
  n := (app.fn_deshacer_hecho(p, gen_random_uuid()) #>> '{pendiente,id}')::uuid;
  assert pg_temp.estado(n) = 'abierto' and pg_temp.van(e) = '0 de 2', pg_temp.van(e);
  assert (select x #>> array['abiertos', n::text, '0', 'comentario'] from jsonb_array_elements(app.donadores_de_pacientes(array[e])) x) = 'No contestan';
  assert pg_temp.error_de(format('select app.fn_registrar_donadores(%L, 2, null, null, %L)', p, k)) like 'P0001: Eso se deshizo%';
  -- Con el id de antes de deshacer se guarda en el que sigue abierto.
  perform app.fn_registrar_donadores(p, 1);
  assert pg_temp.estado(n) = 'resuelto' and pg_temp.van(e) = '1 de 2', pg_temp.van(e);
end $$;

-- ── 3. De más, sin saber cuántos se pidieron y lo de antes ──────────────────────
do $$
declare
  e uuid := pg_temp.m('e3');
  p uuid := pg_temp.pedir(e, 2);
begin
  perform app.fn_registrar_donadores(p, 3);
  assert pg_temp.van(e) = '3 de 2', pg_temp.van(e);
  -- El de una regla no dice cuántos: cuenta lo que llegó.
  p := (app.fn_crear_pendiente(pg_temp.m('e5'), 'donadores')).id;
  perform app.fn_registrar_donadores(p, 1);
  assert pg_temp.van(pg_temp.m('e5')) = '1 de 0', pg_temp.van(pg_temp.m('e5'));

  assert pg_temp.van(pg_temp.m('e4')) = 'sin número', pg_temp.van(pg_temp.m('e4'));
  assert (app.resultado_de_pendiente((select x from public.pendientes x where x.id = pg_temp.m('viejo'))) #>> '{donadores,sin_numero}') = 'true';
  p := pg_temp.pedir(pg_temp.m('e4'), 2);
  assert pg_temp.van(pg_temp.m('e4')) = 'sin número', 'pedir más no le pone número a lo de antes';
  perform app.fn_registrar_donadores(p, 1);
  assert pg_temp.van(pg_temp.m('e4')) = '1 de 2', pg_temp.van(pg_temp.m('e4'));
end $$;

-- ── Dos abiertos a la vez: son aparte, y lo completado conserva lo que iba ──────
create function pg_temp.dice(p uuid) returns text language sql as $$
  select concat_ws(' de ', d ->> 'llegaron', d ->> 'pedidos')
    from (select app.resultado_de_pendiente(x) -> 'donadores' as d from public.pendientes x where x.id = p) q $$;
do $$
declare
  e uuid := pg_temp.m('e6');
  a uuid := pg_temp.pedir(e, 2);
  b uuid := pg_temp.pedir(e, 2, 'Donadores para la revisión');
  c uuid;
begin
  perform app.fn_registrar_donadores(a, 0, 'Vienen mañana');
  assert pg_temp.van(e) = '0 de 4', pg_temp.van(e);
  perform app.fn_registrar_donadores(b, 2);
  assert pg_temp.van(e) = '2 de 4', 'el primero sigue sin nadie: ' || pg_temp.van(e);
  assert pg_temp.dice(b) = '2 de 4', pg_temp.dice(b);
  perform app.fn_registrar_donadores(a, 2);
  assert pg_temp.van(e) = '4 de 4', pg_temp.van(e);
  assert pg_temp.dice(a) = '4 de 4' and pg_temp.dice(b) = '2 de 4', 'lo ya completado no cambia: ' || pg_temp.dice(b);

  -- Al primero le falta uno con el otro abierto: siguen siendo 4. Lo que se pida ya completado sí cubre ese.
  e := pg_temp.m('e7');
  a := pg_temp.pedir(e, 2);
  b := pg_temp.pedir(e, 2, 'Donadores para la revisión');
  perform app.fn_registrar_donadores(a, 1);
  assert pg_temp.van(e) = '1 de 4', pg_temp.van(e);
  c := pg_temp.pedir(e, 1, 'El que faltó');
  assert pg_temp.van(e) = '1 de 4', pg_temp.van(e);
  perform app.fn_registrar_donadores(b, 2);
  assert pg_temp.van(e) = '3 de 4', pg_temp.van(e);
  perform app.fn_registrar_donadores(c, 1);
  assert pg_temp.van(e) = '4 de 4' and pg_temp.dice(a) = '1 de 4', pg_temp.van(e) || ' · ' || pg_temp.dice(a);
end $$;

-- ── Al egresar no se pregunta cuántos: sin cuenta, «sin número»; con un 0, nunca completo ──
do $$
declare
  a uuid := pg_temp.pedir(pg_temp.m('e8'), 2);
  b uuid := pg_temp.pedir(pg_temp.m('e9'), 2);
begin
  perform app.fn_registrar_donadores(b, 0, 'No vinieron');
  perform app.fn_egresar_censo(p_estancia => pg_temp.m('e' || n), p_tipo => 'alta', p_medio => 'propios_medios', p_pendientes => 'resueltos')
     from generate_series(8, 9) n;
  assert pg_temp.estado(a) = 'resuelto' and pg_temp.van(pg_temp.m('e8')) = 'sin número', pg_temp.van(pg_temp.m('e8'));
  assert pg_temp.estado(b) = 'resuelto' and pg_temp.van(pg_temp.m('e9')) = '0 de 2' and pg_temp.dice(b) = '0 de 2', pg_temp.van(pg_temp.m('e9'));
end $$;

-- ── 4. Otra persona del mismo servicio ──────────────────────────────────────────
select pg_temp.guardar('p5', pg_temp.pedir(pg_temp.m('e5'), 2));
select pg_temp.guardar('d5', (app.fn_registrar_donadores(pg_temp.m('p5'), 0, 'Viene en la tarde') ->> 'registro_id')::uuid);
select pg_temp.entrar('a', 'medico_base');
do $$
declare p uuid := pg_temp.m('p5');
begin
  assert pg_temp.error_de(format('select app.fn_deshacer_donadores(%L)', pg_temp.m('d5'))) like '42501:%';
  assert pg_temp.error_de(format('select app.fn_registrar_donadores(%L, 0)', p)) ~ '^P0001: .* ya anotó que llegaron 0 · Viene en la tarde · hace un momento$',
    pg_temp.error_de(format('select app.fn_registrar_donadores(%L, 0)', p));
  assert (select count(*) from public.pendiente_donadores where pendiente_id = p) = 1, 'no se guardó';
  perform app.fn_registrar_donadores(p, 2, null, pg_temp.m('d5'));
  assert pg_temp.estado(p) = 'resuelto', 'viendo lo que anotó, sí';
end $$;
select pg_temp.entrar('a', 'residente');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_registrar_donadores(%L, 1)', pg_temp.m('p5'))) like 'P0001: Ya lo cerró %';
end $$;

-- ── 5. El hospital de junto no ve ni toca nada ──────────────────────────────────
select pg_temp.entrar('b', 'residente');
do $$
declare q text;
begin
  assert (select count(*) from public.pendiente_donadores where servicio_id <> pg_temp.id_de('b')) = 0;
  assert pg_temp.van(pg_temp.m('e1')) = 'nada', pg_temp.van(pg_temp.m('e1'));
  assert not exists (select from jsonb_array_elements(app.donadores_de_pacientes()) x where x ->> 'estancia_id' = any (select id::text from memoria));
  assert not exists (select from app.donadores_cuenta(pg_temp.id_de('a'), pg_temp.m('e1')));
  assert pg_temp.error_de(format('select app.fn_registrar_donadores(%L, 1)', pg_temp.m('p1'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_deshacer_donadores(%L)', pg_temp.m('d5'))) like 'P0002:%';
  -- La misma clave en los dos hospitales no choca.
  perform pg_temp.guardar('eb', pg_temp.ingresar('1596000001'));
  perform pg_temp.guardar('clave', gen_random_uuid());
  perform app.fn_registrar_donadores(pg_temp.pedir(pg_temp.m('eb'), 2), 1, null, null, pg_temp.m('clave'));
  assert pg_temp.van(pg_temp.m('eb')) = '1 de 2';
end $$;
select pg_temp.entrar('a', 'residente');
do $$
begin
  perform app.fn_registrar_donadores(pg_temp.pedir(pg_temp.m('e1'), 1), 1, null, null, pg_temp.m('clave'));
  assert pg_temp.van(pg_temp.m('eb')) = 'nada';
  -- Desde la app no se escribe directo.
  assert pg_temp.error_de('update public.pendiente_donadores set llegaron = 5') like '42501:%';
  assert pg_temp.error_de('delete from public.pendiente_donadores') like '42501:%';
end $$;
reset role;
do $$
begin
  assert pg_temp.error_de('update public.pendiente_donadores set llegaron = 5') like '42501:%', 'nadie cambia una cuenta';
  assert pg_temp.error_de('delete from public.pendiente_donadores') like '42501:%';
end $$;
rollback;
