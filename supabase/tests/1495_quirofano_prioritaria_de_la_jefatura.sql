-- 1495 · La jefatura marca y quita la prioridad de una solicitud de consulta externa: sube sola al principio de la externa y se
-- queda donde la acomoden después. Con dos hospitales (lib/quirofano_dos_personas.sql): Ana y Beto (suplente) en A y Carla, la
-- vecina, en B; Dora, médica de base de A, no la marca. Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql

insert into auth.users (id, is_anonymous) values (pg_temp.k('dora'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Dora');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), '815930001');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  values (pg_temp.k('dora'), pg_temp.k('sa'), pg_temp.k('ua'), 'personal', pg_temp.k('p-dora'), true, false, 'pin', true);

-- Tres de A, de más a menos espera, y una de B.
select pg_temp.guardar('x' || n, pg_temp.externa('a', n, '79.35', 'RAFI ficticia')) from generate_series(1, 3) n;
select pg_temp.guardar('v', pg_temp.externa('b', 4, '79.35', 'RAFI ficticia'));
set local session_replication_role = replica;
update public.solicitudes_externa se set enviada_el = current_date - 30 + 7 * x.n
  from (values (1, 'x1'), (2, 'x2'), (3, 'x3')) x (n, c) where se.cirugia_id = pg_temp.t(x.c);
set local session_replication_role = origin;

create function pg_temp.marca(c text, si boolean) returns text language sql as
  $$ select coalesce(pg_temp.falla(format('select app.fn_prioritaria_externa(%L, %L)', pg_temp.t(c), si)) ->> 'codigo', 'guardó') $$;
create function pg_temp.sugerido() returns text language sql as
  $$ select string_agg(t.n, ' ' order by c.orden_sugerido) from app.cola_externa() c join t on t.id = c.id $$;
create function pg_temp.a_mano() returns text language sql as
  $$ select string_agg(t.n, ' ' order by c.posicion) from app.cola_externa() c join t on t.id = c.id where c.posicion is not null $$;
-- Las que Mi servicio ve marcadas, y las del concentrado.
create function pg_temp.marcadas() returns text language sql as $$
  select concat_ws('|',
    coalesce((select string_agg(t.n, ' ' order by t.n) from jsonb_array_elements(app.ms_cola() -> 'externa') i
                join t on t.id = (i #>> '{ref,id}')::uuid where (i ->> 'prioritaria')::boolean), '-'),
    coalesce((select string_agg(t.n, ' ' order by t.n) from jsonb_array_elements(app.concentrado_solicitudes() -> 'filas') f
                join t on t.id = (f ->> 'cirugia_id')::uuid where f ->> 'prioritaria_en' is not null), '-')) $$;
grant execute on all functions in schema pg_temp to public;
grant select on t to public;

set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.sugerido() = 'x1 x2 x3' and pg_temp.marcadas() = '-|-', pg_temp.sugerido();
  -- Sube sola, aunque sea la que menos espera; repetirla no cambia nada.
  assert pg_temp.marca('x3', true) = 'guardó' and pg_temp.marca('x3', true) = 'guardó';
  assert pg_temp.sugerido() = 'x3 x1 x2' and pg_temp.marcadas() = 'x3|x3', pg_temp.sugerido() || pg_temp.marcadas();
  -- Se quita igual, también el suplente.
  perform pg_temp.soy('beto');
  assert pg_temp.marca('x3', false) = 'guardó' and pg_temp.marca('x3', false) = 'guardó';
  assert pg_temp.sugerido() = 'x1 x2 x3' and pg_temp.marcadas() = '-|-';
  -- Con un orden a mano: al marcarla pierde su lugar (para subir); si la acomodan después, vale ese lugar.
  perform pg_temp.soy('ana');
  perform app.fn_ordenar_cola('externa', array[pg_temp.t('x2'), pg_temp.t('x1'), pg_temp.t('x3')]);
  assert pg_temp.a_mano() = 'x2 x1 x3';
  assert pg_temp.marca('x1', true) = 'guardó' and pg_temp.a_mano() = 'x2 x3' and pg_temp.sugerido() = 'x1 x2 x3', pg_temp.a_mano();
  perform app.fn_ordenar_cola('externa', array[pg_temp.t('x2'), pg_temp.t('x1'), pg_temp.t('x3')]);
  assert pg_temp.marca('x1', true) = 'guardó' and pg_temp.a_mano() = 'x2 x1 x3', 'repetir no mueve lo que ya acomodaron';
  -- La vecina ni la ve ni la toca, y la suya no cambia lo de A.
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format('select app.fn_prioritaria_externa(%L, false)', pg_temp.t('x1')));
  assert pg_temp.marca('v', true) = 'guardó' and pg_temp.marcadas() = 'v|v' and pg_temp.sugerido() = 'v';
  perform pg_temp.soy('ana');
  assert pg_temp.no_la_ve(format('select app.fn_prioritaria_externa(%L, false)', pg_temp.t('v')));
  assert pg_temp.marcadas() = 'x1|x1';
  assert pg_temp.falla(format('select app.fn_prioritaria_externa(%L, null)', pg_temp.t('x1'))) ->> 'codigo' = '22023';
end $$;
reset role;

-- La médica de base, con su nombre y su PIN, no la marca, ni sabe que la suya lo está.
set local session_replication_role = replica;
update public.solicitudes_externa set declarado_por = pg_temp.k('p-dora') where cirugia_id = pg_temp.t('x1');
set local session_replication_role = origin;
set local role authenticated;
do $$
declare f jsonb;
begin
  perform pg_temp.soy('dora');
  assert pg_temp.marca('x2', true) = '42501', pg_temp.marca('x2', true);
  select i into f from jsonb_array_elements(app.concentrado_solicitudes(0, true) -> 'filas') i where (i ->> 'cirugia_id')::uuid = pg_temp.t('x1');
  assert f is not null and f -> 'prioritaria_en' = 'null', coalesce(f::text, 'no está la suya');
end $$;
reset role;

-- Quién y cuándo, y la auditoría de cada cambio; cerrada, ya no se marca ni se quita.
do $$
begin
  assert (select prioritaria_por = pg_temp.k('p-ana') and prioritaria_en is not null
            from public.solicitudes_externa where cirugia_id = pg_temp.t('x1'));
  assert (select count(*) from auditoria.cambios r
           where r.tabla like '%solicitudes_externa' and 'prioritaria_en' = any (r.campos) and r.operacion = 'U'
             and r.registro_id = (select id from public.solicitudes_externa where cirugia_id = pg_temp.t('x3'))) = 2, 'auditoría';
end $$;
set local session_replication_role = replica;
update public.cirugias set estado = 'cancelada' where id in (pg_temp.t('x1'), pg_temp.t('x2'));
set local session_replication_role = origin;
set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.marca('x1', false) = 'P0001' and pg_temp.marca('x2', true) = 'P0001';
end $$;
reset role;
rollback;
