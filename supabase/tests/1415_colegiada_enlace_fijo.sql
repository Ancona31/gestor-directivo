-- Prueba de 1415 (el enlace público de la colegiada es siempre el mismo): existe desde antes del cierre y no enseña nada; al
-- cerrar nace si nunca hubo, y apagado sigue apagado; enseña las semanas autorizadas que no han terminado, en la hora de la
-- unidad; apagar y encender lo conserva; solo cambia al «cambiar» o al quitar a alguien, y el de antes no vuelve; los de una
-- semana repartidos antes; dos moderadores y repetir sin respuesta; no abre lo de la programación (1394) ni al revés; freno y
-- registro. Dos unidades en zonas distintas: la vecina no ve ni toca nada. El reloj es app.oficial_ahora, que aquí lee un
-- ajuste de la prueba (se deshace con ella). Lo que lleva cada cirugía lo prueba 990.
begin;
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001489' || n)::uuid $$;
create or replace function pg_temp.hash(t text) returns bytea language sql immutable as $$ select sha256(t::bytea) $$;
create or replace function pg_temp.cuenta(usuario text) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(pg_temp.u(usuario)::text, ''), true),
         set_config('request.jwt.claims', case when usuario is null then '' else format('{"session_id": "%s"}', gen_random_uuid()) end, true)
$$;
-- El reloj.
create or replace function app.oficial_ahora(p_unidad uuid) returns timestamptz
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(nullif(current_setting('pruebas.ahora', true), '')::timestamptz, now())
$$;
create temp table dias (lunes date);
insert into dias select app.lunes_de(current_date);
-- Día n contado desde el lunes de esta semana, y la «hora» de ese día en la unidad A.
create or replace function pg_temp.d(n integer) returns date language sql stable security definer as $$ select lunes + n from dias $$;
create or replace function pg_temp.son(n integer, hora text) returns void
language sql security definer as $$
  select set_config('pruebas.ahora', ((pg_temp.d(n) + hora::time) at time zone 'America/Mexico_City')::text, true)
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1415', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1415', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía general A', 'cirugia-general'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 20, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f5']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', pg_temp.u('f5'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '98148905');
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
-- El segundo moderador del hospital A: un médico de base con su cuenta.
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c5'), pg_temp.u('b1'));
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
begin
  perform pg_temp.cuenta('f1');
  perform app.fn_estrenar_quirofano();
  perform pg_temp.cuenta('f2');
  perform app.fn_estrenar_quirofano();
end $$;
reset role;
-- La semana s (0: esta) de una unidad: de lunes a viernes, autorizada o todavía no.
create or replace function pg_temp.semana(id text, unidad text, s integer, autorizada boolean) returns void
language sql security definer as $$
  insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en,
                                       cerrada_en, cerrada_por)
  select pg_temp.u(semana.id), j.unidad_id, j.servicio_id, j.id, pg_temp.d(7 * s), daterange(pg_temp.d(7 * s), pg_temp.d(7 * s + 5)),
         now() - interval '3 hours', now() - interval '2 hours', now() + interval '1 hour',
         case when autorizada then now() end, case when autorizada then pg_temp.u(case unidad when 'a1' then 'e1' else 'e2' end) end
    from public.colegiada_juntas j where j.unidad_id = pg_temp.u(unidad) and j.quitada_en is null
$$;
create or replace function pg_temp.autorizar(id text) returns void
language sql security definer as $$
  update public.colegiada_ciclos c set cerrada_en = now(), cerrada_por = pg_temp.u('e1') where c.id = pg_temp.u(autorizar.id)
$$;
-- Lo que ve quien abre, como el servidor.
create or replace function pg_temp.abrir(t text, ip text default '198.51.100.7') returns jsonb
language sql security definer as $$ select app.programacion_publica(pg_temp.hash(t), ip) $$;
create or replace function pg_temp.huella(t text, ip text default '198.51.100.7') returns text
language sql security definer as $$ select app.programacion_publica_huella(pg_temp.hash(t), ip) $$;
-- Las semanas que se ven: «0», «0 1»… o el estado.
create or replace function pg_temp.ve(t text, ip text default '198.51.100.7') returns text
language sql security definer as $$
  select coalesce((select string_agg((((x ->> 'desde')::date - pg_temp.d(0)) / 7)::text, ' ' order by n)
                     from jsonb_array_elements(z.r -> 'semanas') with ordinality s (x, n)), z.r ->> 'estado')
    from (select app.programacion_publica(pg_temp.hash(t), ip) as r) z
$$;
-- Con lo que esa pantalla tenía a la vista.
create or replace function pg_temp.con(accion text, visto text default null, mov integer default null, id text default null) returns jsonb
language sql as $$
  select app.fn_programacion_enlace(accion, pg_temp.u(id), pg_temp.hash(id), 7, pg_temp.u(visto), mov, 'colegiada')
$$;
-- Cómo queda: enlace, apagado, movimiento y, si chocó, quién.
create or replace function pg_temp.corto(r jsonb) returns text
language sql immutable as $$
  select concat_ws(' ', right(r #>> '{enlace,id}', 2), case when (r #>> '{enlace,apagado}')::boolean then 'apagado' else 'encendido' end,
                   r #>> '{enlace,movimiento}', r #>> '{choque,por,nombre}')
$$;
create or replace function pg_temp.enlaces(unidad text default 'a1') returns integer
language sql stable security definer as $$
  select count(*)::integer from privado.programacion_enlaces e where e.que = 'colegiada' and e.unidad_id = pg_temp.u(unidad)
$$;
create or replace function pg_temp.activa(p uuid) returns boolean
language sql stable security definer as $$ select activo from public.personal where id = p $$;
create or replace function pg_temp.persona(nombre text) returns uuid
language plpgsql as $$
begin
  return (app.fn_agregar_personas_colegiada(jsonb_build_array(jsonb_build_object('referencia', gen_random_uuid(), 'nombre', nombre,
            'papel', 'asistente', 'huella', encode(sha256(nombre::bytea), 'hex'),
            'servicio_hospital_id', (select x ->> 'id' from jsonb_array_elements(app.directorio_colegiada() -> 'servicios') x limit 1))))
          -> 0 ->> 'personal_id')::uuid;
end $$;
create or replace function pg_temp.quitar(p uuid, visto text default null, mov integer default null, id text default null) returns jsonb
language sql as $$ select app.fn_quitar_persona_colegiada(p, pg_temp.u(id), pg_temp.hash(id), 7, pg_temp.u(visto), mov) $$;
create or replace function pg_temp.moderador(nombre text) returns uuid
language sql stable security definer as $$
  select k.id from public.moderadores_colegiada k join public.personal p on p.id = k.personal_id
   where p.nombre_completo = nombre and k.anulado_en is null
$$;
create or replace function pg_temp.modera(nombre text) returns boolean
language sql as $$ select pg_temp.moderador(nombre) is not null $$;
create or replace function pg_temp.quitar_mod(nombre text, visto text, mov integer default null, id text default null) returns jsonb
language sql as $$
  select app.fn_quitar_moderador(pg_temp.moderador(nombre), pg_temp.u(id), pg_temp.hash(id), 7, pg_temp.u(visto), mov)
$$;
create or replace function pg_temp.nombrar(nombre text) returns void
language plpgsql security definer as $$
begin
  perform app.fn_nombrar_moderador(p.id, p.servicio_id) from public.personal p where p.nombre_completo = nombre;
end $$;
grant execute on all functions in schema pg_temp to public;

-- ── 1. Permisos y forma ─────────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['privado.programacion_enlaces', 'privado.colegiada_enlaces'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
    assert not has_table_privilege('authenticated', t, 'SELECT') and not has_table_privilege('service_role', t, 'SELECT'), t;
  end loop;
end $$;
set local role authenticated;
do $$
declare
  x text;
begin
  foreach x in array array['f3', null] loop
    perform pg_temp.cuenta(x);
    assert pg_temp.error_de('select pg_temp.con(''compartir'', null, null, ''91'')') like '42501:%', coalesce(x, 'sin sesión');
    assert pg_temp.error_de('select pg_temp.con(''leer'')') like '42501:%', coalesce(x, 'sin sesión');
    assert pg_temp.error_de('select pg_temp.quitar(gen_random_uuid())') like '42501:%', coalesce(x, 'sin sesión');
  end loop;
  perform pg_temp.cuenta('f1');
  assert pg_temp.error_de('select app.programacion_publica(pg_temp.hash(''91''), null)') like '42501:%';
  assert pg_temp.error_de('select app.programacion_publica_huella(pg_temp.hash(''91''), null)') like '42501:%';
  assert pg_temp.error_de('select app.fn_programacion_enlace(''compartir'', p_que => ''otra'')') = '22023: Acción inválida';
  assert pg_temp.error_de('select pg_temp.con(''renovar'')') = '22023: Acción inválida', 'renovar siempre es sobre uno que se veía';
  assert pg_temp.error_de('select pg_temp.con(''compartir'')') = '22023: Enlace inválido';
end $$;
reset role;

-- ── 2. Antes del cierre abre y no enseña nada; al autorizarse, sola ─────────────────────────────
select pg_temp.son(0, '09:00');
select pg_temp.semana('10', 'a1', 0, false);
set local role authenticated;
do $$
declare
  r jsonb;
  h text;
begin
  perform pg_temp.cuenta('f1');
  assert pg_temp.con('leer') = '{"enlace": null, "envio_automatico": true, "de_semana": false}', 'leer no lo crea';
  r := pg_temp.con('compartir', null, null, '91');
  assert pg_temp.corto(r) = '91 encendido 0' and pg_temp.con('compartir', null, null, '92') = r and pg_temp.con('leer') = r
         and pg_temp.enlaces() = 1, r::text;
  r := pg_temp.abrir('91');
  assert r - 'huella' = '{"estado": "sin_autorizar"}' and r ->> 'huella' = pg_temp.huella('91'), r::text;
  h := r ->> 'huella';
  perform pg_temp.autorizar('10');
  assert pg_temp.huella('91') <> h, 'la página abierta se entera de que ya se autorizó';
  r := pg_temp.abrir('91');
  assert pg_temp.ve('91') = '0' and r ->> 'unidad' = 'Hospital de prueba A 1415' and r ->> 'zona' = 'America/Mexico_City'
         and r ->> 'huella' = pg_temp.huella('91') and r -> 'semanas' -> 0 ->> 'autorizada_por' = 'Jefe Ortopedia A', r::text;
  assert r::text !~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'sin ids: ' || r::text;
end $$;
reset role;

-- ── 3. Las semanas: la que toca primero; termina a la medianoche de la unidad; siempre la misma dirección ─────
select pg_temp.semana('11', 'a1', 1, false);
select pg_temp.semana('12', 'a1', -1, true);
do $$
begin
  assert pg_temp.ve('91') = '0', 'ni la que terminó ni la que no se autoriza';
  perform pg_temp.autorizar('11');
  assert pg_temp.ve('91') = '0 1', 'primero la que toca';
  perform pg_temp.son(4, '23:59');
  assert pg_temp.ve('91') = '0 1' and (pg_temp.abrir('91') ->> 'faltan_ms')::bigint = 60000, 'un minuto para que termine';
  perform pg_temp.son(5, '00:00');
  assert pg_temp.ve('91') = '1', 'el sábado ya es la siguiente';
  perform pg_temp.son(12, '00:00');
  assert pg_temp.ve('91') = 'sin_autorizar', 'terminadas las dos, nada; y sigue abriendo';
  perform pg_temp.son(2, '10:00');
end $$;

-- ── 4. Apagar y encender lo conserva; cerrar no lo enciende; cambiar da otro ─────────────────────
set local role authenticated;
do $$
declare
  no constant jsonb := '{"estado": "no_disponible"}';
begin
  perform pg_temp.cuenta('f1');
  assert pg_temp.corto(pg_temp.con('al_cerrar', null, null, '92')) = '91 encendido 0', 'con uno vigente se queda ese';
  assert pg_temp.corto(pg_temp.con('apagar', '91', 0)) = '91 apagado 1';
  assert pg_temp.abrir('91') = no and pg_temp.huella('91') is null and pg_temp.abrir('no existe') = no, 'apagado y sin existir, igual';
  assert pg_temp.corto(pg_temp.con('al_cerrar', null, null, '92')) = '91 apagado 1', 'cerrar no lo enciende';
  assert pg_temp.corto(pg_temp.con('compartir', null, null, '92')) = '91 apagado 1', 'compartir tampoco';
  assert pg_temp.corto(pg_temp.con('encender', '91', 1)) = '91 encendido 2' and pg_temp.ve('91') = '0 1' and pg_temp.enlaces() = 1;
  assert pg_temp.corto(pg_temp.con('cambiar', '91', 2, '92')) = '92 encendido 0';
  assert pg_temp.abrir('91') = no and pg_temp.huella('91') is null and pg_temp.ve('92') = '0 1' and pg_temp.enlaces() = 2;
end $$;

-- ── 5. Dos moderadores y respuestas perdidas. A: el jefe (f1); B: el médico de base que modera (f5) ─────────
do $$
declare
  r jsonb;
begin
 begin
  -- B lo apaga; A, con la pantalla de antes, lo cambia o lo apaga: no se toca y se le dice quién.
  perform pg_temp.cuenta('f5');
  assert pg_temp.corto(pg_temp.con('apagar', '92', 0)) = '92 apagado 1';
  assert pg_temp.corto(pg_temp.con('apagar', '92', 0)) = '92 apagado 1', 'repetir contesta igual';
  perform pg_temp.cuenta('f1');
  r := pg_temp.con('cambiar', '92', 0, '93');
  assert pg_temp.corto(r) = '92 apagado 1 Base Cinco' and r #>> '{choque,en}' is not null and pg_temp.enlaces() = 2, r::text;
  assert pg_temp.corto(pg_temp.con('apagar', '92', 0)) = '92 apagado 1 Base Cinco';
  -- A lo cambia viéndolo como está y pierde la respuesta: repetir contesta el mismo nuevo. Para B, lo cambió A.
  r := pg_temp.con('cambiar', '92', 1, '93');
  assert pg_temp.corto(r) = '93 encendido 0' and pg_temp.con('cambiar', '92', 1, '94') = r and pg_temp.enlaces() = 3, r::text;
  perform pg_temp.cuenta('f5');
  assert pg_temp.corto(pg_temp.con('encender', '92', 1)) = '93 encendido 0 Jefe Ortopedia A';
  assert pg_temp.corto(pg_temp.con('cambiar', '92', 1, '94')) = '93 encendido 0 Jefe Ortopedia A' and pg_temp.enlaces() = 3;
  raise exception using errcode = 'ZZ148', message = 'se deshace';
 exception when sqlstate 'ZZ148' then null;
 end;
 assert pg_temp.enlaces() = 2 and pg_temp.ve('92') = '0 1';
end $$;

-- ── 6. Quitar a alguien y cambiar también el enlace: las dos cosas o ninguna ─────────────────────
do $$
declare
  no constant jsonb := '{"estado": "no_disponible"}';
  p uuid;
  q uuid;
  r jsonb;
begin
 begin
  perform pg_temp.cuenta('f1');
  -- Desmarcada la casilla: sale la persona y el enlace no se mueve.
  p := pg_temp.persona('Asistente Uno');
  r := pg_temp.quitar(p);
  assert r = '{"ya_quitada": null}' and not pg_temp.activa(p) and pg_temp.ve('92') = '0 1', r::text;
  -- Marcada: sale y el de antes deja de abrir. Repetir contesta igual, sin otro enlace.
  p := pg_temp.persona('Asistente Dos');
  r := pg_temp.quitar(p, '92', 0, '95');
  assert pg_temp.corto(r) = '95 encendido 0' and r -> 'ya_quitada' = 'null' and not r ? 'choque' and not pg_temp.activa(p), r::text;
  assert pg_temp.abrir('92') = no and pg_temp.ve('95') = '0 1';
  assert pg_temp.quitar(p, '92', 0, '96') = r and pg_temp.enlaces() = 3 and pg_temp.abrir('96') = no;
  -- Otra persona que la quita después: no toca nada y sabe quién fue.
  perform pg_temp.cuenta('f5');
  r := pg_temp.quitar(p, '95', 0, '96');
  assert r #>> '{ya_quitada,por,nombre}' = 'Jefe Ortopedia A' and not (r #>> '{ya_quitada,por,tu}')::boolean
         and r #>> '{ya_quitada,en}' is not null and not r ? 'enlace' and pg_temp.ve('95') = '0 1', r::text;
  -- Quita a alguien viendo un enlace que ya se cambió: la persona sale, el enlace de ahora se queda y se dice quién lo cambió.
  p := pg_temp.persona('Asistente Tres');
  r := pg_temp.quitar(p, '92', 0, '96');
  assert pg_temp.corto(r) = '95 encendido 0 Jefe Ortopedia A' and not pg_temp.activa(p) and pg_temp.ve('95') = '0 1', r::text;
  -- Apagado: el nuevo nace apagado, y repetir no dice que fue otra persona.
  perform pg_temp.con('apagar', '95', 0);
  p := pg_temp.persona('Asistente Cuatro');
  r := pg_temp.quitar(p, '95', 1, '97');
  assert pg_temp.corto(r) = '97 apagado 0' and pg_temp.quitar(p, '95', 1, '98') = r, r::text;
  assert pg_temp.abrir('97') = no and pg_temp.abrir('95') = no;
  assert pg_temp.corto(pg_temp.con('encender', '97', 0)) = '97 encendido 1' and pg_temp.ve('97') = '0 1' and pg_temp.abrir('95') = no;
  -- Si el enlace no se puede cambiar, tampoco sale la persona.
  p := pg_temp.persona('Asistente Cinco');
  assert pg_temp.error_de(format('select app.fn_quitar_persona_colegiada(%L, p_visto => %L, p_movimiento => 1)', p, pg_temp.u('97')))
         = '22023: Enlace inválido' and pg_temp.activa(p);
  -- A un moderador, igual. Quien se quita a sí mismo también deja el enlace cambiado.
  perform pg_temp.cuenta('f1');
  r := pg_temp.quitar_mod('Base Cinco', null);
  assert r = '{}' and not pg_temp.modera('Base Cinco') and pg_temp.ve('97') = '0 1', r::text;
  perform pg_temp.nombrar('Base Cinco');
  assert pg_temp.error_de('select pg_temp.quitar_mod(''Base Cinco'', ''97'', 1)') = '22023: Enlace inválido'
         and pg_temp.modera('Base Cinco'), 'las dos cosas o ninguna';
  r := pg_temp.quitar_mod('Base Cinco', '97', 0, '98');
  assert pg_temp.corto(r) = '97 encendido 1 Base Cinco' and not pg_temp.modera('Base Cinco') and pg_temp.ve('97') = '0 1',
         'el enlace ya no era el que se veía: sale y se dice. ' || r::text;
  perform pg_temp.nombrar('Base Cinco');
  perform pg_temp.cuenta('f5');
  r := pg_temp.quitar_mod('Base Cinco', '97', 1, '98');
  assert pg_temp.corto(r) = '98 encendido 0' and not r ? 'choque' and not pg_temp.modera('Base Cinco')
         and pg_temp.abrir('97') = no and pg_temp.ve('98') = '0 1', r::text;
  perform pg_temp.cuenta('f1');
  perform pg_temp.nombrar('Base Cinco');
  -- La vecina no quita ni sabe quién quitó.
  q := pg_temp.persona('Asistente Seis');
  perform pg_temp.quitar(q);
  perform pg_temp.cuenta('f2');
  assert pg_temp.error_de('select pg_temp.quitar_mod(''Base Cinco'', null)') = '42501: Moderador no encontrado en tu colegiada'
         and pg_temp.modera('Base Cinco');
  assert pg_temp.error_de(format('select pg_temp.quitar(%L)', p)) = 'P0002: Persona no disponible en tu colegiada' and pg_temp.activa(p);
  assert pg_temp.error_de(format('select pg_temp.quitar(%L)', q)) = 'P0002: Persona no disponible en tu colegiada';
  raise exception using errcode = 'ZZ148', message = 'se deshace';
 exception when sqlstate 'ZZ148' then null;
 end;
end $$;
reset role;

-- ── 7. Los enlaces de una semana que ya se repartieron (0993) ────────────────────────────────────
-- Creados en su semana: la de esta puede haber terminado ya, según el día en que corre la prueba.
insert into privado.colegiada_enlaces (id, unidad_id, servicio_id, ciclo_id, token_hash, version_clave, creado_por, creado_en, caduca_en)
select pg_temp.u(x.id), pg_temp.u('a1'), pg_temp.u('b1'), c.id, pg_temp.hash(x.id), 7, pg_temp.u('e1'),
       app.colegiada_enlace_caduca(c) - interval '3 days', app.colegiada_enlace_caduca(c)
  from (values ('d0', '10'), ('d1', '11')) x (id, ciclo) join public.colegiada_ciclos c on c.id = pg_temp.u(x.ciclo);
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta('f1');
  assert pg_temp.ve('d0') = '0' and pg_temp.ve('d1') = '1' and pg_temp.huella('d0') = pg_temp.abrir('d0') ->> 'huella', 'cada uno lo suyo';
  perform pg_temp.son(5, '00:00');
  assert pg_temp.ve('d0') = 'no_disponible' and pg_temp.huella('d0') is null and pg_temp.ve('d1') = '1', 'hasta que termina su semana';
  perform pg_temp.son(2, '10:00');
  -- Apagado el de siempre, no se entra por ninguno; al encender vuelven, y al cambiarlo dejan de servir.
  perform pg_temp.con('apagar', '92', 0);
  assert pg_temp.ve('d0') = 'no_disponible' and pg_temp.huella('d1') is null;
  perform pg_temp.con('encender', '92', 1);
  assert pg_temp.ve('d0') = '0';
  perform pg_temp.con('cambiar', '92', 2, '9a');
  assert pg_temp.ve('d0') = 'no_disponible' and pg_temp.ve('d1') = 'no_disponible' and pg_temp.ve('9a') = '0 1';
end $$;

-- ── 8. La vecina: su enlace, sus semanas, su hora ────────────────────────────────────────────────
do $$
begin
  perform pg_temp.cuenta('f2');
  assert pg_temp.con('leer') -> 'enlace' = 'null', 'no ve el de aquí';
  assert pg_temp.con('apagar', '9a', 0) = '{"enlace": null, "envio_automatico": true, "de_semana": false, "choque": {"en": null, "por": null}}';
  assert pg_temp.con('cambiar', '9a', 0, 'b9') -> 'enlace' = 'null' and pg_temp.ve('9a') = '0 1' and pg_temp.enlaces('a2') = 0;
end $$;
reset role;
select pg_temp.semana('20', 'a2', 0, true);
-- La vecina había apagado el enlace de esta semana: al cerrar no nace otro. Con uno encendido, o sin ninguno, sí.
insert into privado.colegiada_enlaces (id, unidad_id, servicio_id, ciclo_id, token_hash, version_clave, creado_por, caduca_en, apagado_en, apagado_por)
values (pg_temp.u('d2'), pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.u('20'), pg_temp.hash('d2'), 7, pg_temp.u('e2'), now() + interval '9 days',
        now(), pg_temp.u('e2'));
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta('f2');
  assert pg_temp.con('al_cerrar', null, null, 'b1') -> 'enlace' = 'null' and pg_temp.enlaces('a2') = 0;
end $$;
reset role;
update privado.colegiada_enlaces set apagado_en = null, apagado_por = null where id = pg_temp.u('d2');
set local role authenticated;
do $$
begin
 begin
  perform pg_temp.cuenta('f2');
  assert pg_temp.corto(pg_temp.con('al_cerrar', null, null, 'b1')) = 'b1 encendido 0', 'con el de la semana encendido';
  raise exception using errcode = 'ZZ148', message = 'se deshace';
 exception when sqlstate 'ZZ148' then null;
 end;
end $$;
reset role;
update privado.colegiada_enlaces set caduca_en = now() - interval '1 hour', apagado_en = now(), apagado_por = pg_temp.u('e2') where id = pg_temp.u('d2');
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta('f2');
  assert pg_temp.corto(pg_temp.con('al_cerrar', null, null, 'b1')) = 'b1 encendido 0', 'el que se apagó era de una semana que ya terminó';
  assert pg_temp.abrir('b1') ->> 'unidad' = 'Hospital de prueba B 1415' and pg_temp.ve('b1') = '0';
  -- La medianoche es la de cada hospital: a las 00:30 de aquí, allá sigue siendo viernes.
  perform pg_temp.son(5, '00:30');
  assert pg_temp.ve('b1') = '0' and pg_temp.ve('9a') = '1';
  perform pg_temp.son(2, '10:00');
  perform pg_temp.con('apagar', 'b1', 0);
  assert pg_temp.ve('b1') = 'no_disponible' and pg_temp.ve('9a') = '0 1', 'apagar el de allá no apaga el de aquí';
end $$;
reset role;

-- ── 9. El de la programación (1394) y este no se mezclan ──────────────────────────────────────────
do $$
begin
  insert into public.mesa_liberaciones (unidad_id, servicio_id, fecha, version, contenido, liberada_por, liberada_en)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.d(2), 1, '{"filas": [], "festivo": null}', pg_temp.u('e1'), now());
end $$;
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta('f1');
  r := app.fn_programacion_enlace('compartir', pg_temp.u('c1'), pg_temp.hash('c1'), 7);
  assert pg_temp.corto(r) = 'c1 encendido 0' and not r ? 'envio_automatico', r::text;
  assert pg_temp.ve('c1') = 'no_disponible' and pg_temp.huella('c1') is null;
  assert app.fn_programacion_enlace('apagar', p_visto => pg_temp.u('9a'), p_movimiento => 0) ? 'choque', 'el visto de uno no mueve el otro';
  perform app.fn_programacion_enlace('apagar', p_visto => pg_temp.u('c1'), p_movimiento => 0);
  assert pg_temp.ve('9a') = '0 1' and pg_temp.corto(pg_temp.con('leer')) = '9a encendido 0';
end $$;
reset role;
do $$
begin
  assert app.programacion_del_dia(pg_temp.hash('9a'), '198.51.100.30') = '{"estado": "no_disponible"}';
  assert app.programacion_del_dia_huella(pg_temp.hash('9a'), '198.51.100.30') is null;
end $$;

-- ── 10. El freno y el registro ───────────────────────────────
do $$
declare
  i integer;
begin
  for i in 1..20 loop
    assert pg_temp.ve('inventado ' || i, '203.0.113.5') = 'no_disponible', i::text;
  end loop;
  assert pg_temp.ve('uno más', '203.0.113.5') = 'espera', 'quien prueba enlaces espera';
  for i in 1..130 loop
    perform pg_temp.huella('9a', '203.0.113.5');
  end loop;
  assert pg_temp.ve('9a', '203.0.113.5') = '0 1', 'el vigente pasa siempre';
  for i in 1..25 loop
    assert pg_temp.ve('91', '203.0.113.9') = 'no_disponible';
  end loop;
  assert pg_temp.ve('inventado', '203.0.113.9') = 'no_disponible', 'uno que existió no cuenta';
  assert pg_temp.ve('9a', 'basura') = '0 1' and pg_temp.ve('9a', null) = '0 1';
  assert exists (select from auditoria.lecturas l where l.objeto_tipo = 'colegiada_enlace' and l.objeto_id = pg_temp.u('9a')
                   and l.unidad_id = pg_temp.u('a1') and l.servicio_id = pg_temp.u('b1') and l.ip = '203.0.113.5');
end $$;
rollback;
