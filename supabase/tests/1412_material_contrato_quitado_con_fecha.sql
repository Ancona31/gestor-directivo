-- 1412 · Repetir «agregar contrato» o «agregar grupos» (se perdió la respuesta) cuando otra persona ya quitó lo suyo con fecha: se
-- rechaza y dice quién. Con fecha futura sigue vigente y no choca; hoy y pasada, sí. Sin cambios contesta lo mismo y no escribe.
-- Con la protección encendida y apagada, y con un hospital vecino que usa las mismas claves de guardado. Todo inventado.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('contrato-quitado-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', pg_temp.k('sesion-' || n)), true) $$;
-- «ok» o el error: su código, su pista y quién lo cambió.
create function pg_temp.falla(q text) returns text language plpgsql as $$
declare s text; h text; d text;
begin
  execute q;
  return 'ok';
exception when others then
  get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, d = pg_exception_detail;
  if s = 'PT409' and d <> '' then
    assert (d::jsonb ->> 'en') is not null, 'dice cuándo';
    d := d::jsonb #>> '{por,nombre}';
  end if;
  return concat_ws(':', s, nullif(h, ''), nullif(d, ''));
end $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.k('ua'), 'Hospital A', 'America/Mexico_City'), (pg_temp.k('ub'), 'Hospital B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave)
  select pg_temp.k('s' || h), pg_temp.k('u' || h), 'Servicio ' || h, 'ortopedia' from unnest(array['a', 'b']) h;
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select pg_temp.k('s' || h), pg_temp.k('u' || h), 40, '{}' from unnest(array['a', 'b']) h;
create temp table gente on commit drop as
  select p || '-' || h as quien, h from unnest(array['ana', 'beto']) p, unnest(array['a', 'b']) h;
insert into auth.users (id, is_anonymous) select pg_temp.k(quien), false from gente;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  select pg_temp.k('p-' || quien), pg_temp.k('u' || h), pg_temp.k('s' || h), 'jefe', 'Ficticia ' || quien, pg_temp.k(quien) from gente;

-- ── Lo que se guarda y se repite, y lo que hay ─────────────────────────────────────────────────
create function pg_temp.alta(x text) returns text language sql as $$
  select format('select r.contrato_id::text from app.fn_agregar_contrato_material(null, %L, %L, %L, %L) r',
    '{"nombre": "Empresa Uno"}', jsonb_build_object('numero', 'LP-1', 'anio', 2026, 'vigente_desde', hoy - 100, 'vigente_hasta', hoy + 100),
    '[{"nombre": "Grupo uno", "claves": ["060.725.1642"]}]', pg_temp.k('clave alta'))
    from app.hoy_del_servicio(pg_temp.k('s' || x)) hoy $$;
create function pg_temp.grupos(x text) returns text language sql as $$
  select format('select app.fn_agregar_grupos_contrato(%L, %L, %s, %L)::text', c.id,
    '[{"nombre": "Grupo dos", "claves": ["060.725.1741"]}]', c.version, pg_temp.k('clave grupos'))
    from public.contratos_material c where c.servicio_id = pg_temp.k('s' || x) and c.numero = 'LP-1' $$;
create function pg_temp.hay(x text) returns text language sql as $$
  select (select jsonb_agg(to_jsonb(c) order by c.id) from public.contratos_material c where c.servicio_id = pg_temp.k('s' || x))::text
      || (select jsonb_agg(to_jsonb(g) order by g.id) from public.contrato_grupos g where g.servicio_id = pg_temp.k('s' || x))::text
      || (select jsonb_agg(to_jsonb(k) order by k.id) from public.contrato_claves k where k.servicio_id = pg_temp.k('s' || x))::text $$;

-- Lo que hace Beto con la pieza o el grupo que puso Ana.
create function pg_temp.cambia(caso text, p_grupo text) returns void language plpgsql as $$
declare
  hoy date := app.hoy_del_servicio(pg_temp.k('sa'));
  g public.contrato_grupos;
  k public.contrato_claves;
  c public.contratos_material;
begin
  select * into g from public.contrato_grupos x where x.servicio_id = pg_temp.k('sa') and x.nombre = p_grupo;
  select * into k from public.contrato_claves x where x.grupo_id = g.id;
  select * into c from public.contratos_material x where x.id = g.contrato_id;
  case split_part(caso, ' ', 1)
    when 'nada' then null;
    when 'clave' then
      if caso = 'clave hoy' then
        perform app.fn_quitar_clave_contrato(k.id, c.version, jsonb_build_object('activo', true), pg_temp.k('quitar'));
        assert (select x.activo and x.pasa_en = hoy from public.contrato_claves x where x.id = k.id), 'se quitó con fecha de hoy';
      elsif caso = 'clave pasada a otro' then
        perform app.fn_agregar_contrato_material(null, '{"nombre": "Empresa Dos"}',
          jsonb_build_object('numero', 'LP-2', 'anio', 2026, 'vigente_desde', hoy - 5, 'vigente_hasta', hoy + 90),
          jsonb_build_array(jsonb_build_object('nombre', 'Grupo de Dos', 'claves', jsonb_build_array(k.clave), 'pasar', true)));
        assert (select x.activo and x.pasa_en <= hoy from public.contrato_claves x where x.id = k.id), 'Ana ya no la trae';
      else
        update public.contrato_claves x set pasa_en = hoy + (case caso when 'clave ayer' then -1 else 1 end), actualizado_por = pg_temp.k('p-beto-a')
         where x.id = k.id;
      end if;
    when 'grupo' then
      if caso = 'grupo pasado a otro' then
        -- «Pasarlo a este proveedor», con un contrato que empieza después: el de Ana lo trae hasta ese día.
        perform app.fn_agregar_contrato_material(null, '{"nombre": "Empresa Dos"}',
          jsonb_build_object('numero', 'LP-2', 'anio', 2026, 'vigente_desde', hoy + 10, 'vigente_hasta', hoy + 90),
          jsonb_build_array(jsonb_build_object('nombre', p_grupo, 'claves', jsonb_build_array(k.clave), 'pasar', true)));
        assert (select x.activo and x.pasa_en = hoy + 10 from public.contrato_grupos x where x.id = g.id), 'el de Ana sigue hasta entonces';
      else
        update public.contrato_grupos x
           set pasa_en = hoy + (case caso when 'grupo ayer' then -1 when 'grupo hoy' then 0 else 1 end), actualizado_por = pg_temp.k('p-beto-a')
         where x.id = g.id;
      end if;
    when 'baja' then
      update public.contrato_claves x set activo = false, actualizado_por = pg_temp.k('p-beto-a') where x.id = k.id;
    when 'contrato' then
      update public.contratos_material x set activo = false, actualizado_por = pg_temp.k('p-beto-a') where x.id = c.id;
  end case;
end $$;

create function pg_temp.probar(encendida boolean, que text, caso text, sigue boolean) returns void language plpgsql as $$
declare
  t constant text := format('%s, %s, %s: ', case when encendida then 'encendida' else 'apagada' end, que, caso);
  q_a text; q_b text; uno text; dos text; antes text; de_b text; b_antes text;
begin
  perform app.proteger_guardados(pg_temp.k('s' || h), 'material', encendida) from unnest(array['a', 'b']) h;
  perform pg_temp.soy('ana-b');
  execute pg_temp.alta('b') into de_b;
  q_b := pg_temp.alta('b');
  if que = 'grupos' then
    q_b := pg_temp.grupos('b');
    execute q_b into de_b;
  end if;
  b_antes := pg_temp.hay('b');
  perform pg_temp.soy('ana-a');
  q_a := pg_temp.alta('a');
  execute q_a into uno;
  if que = 'grupos' then
    q_a := pg_temp.grupos('a');
    execute q_a into uno;
  end if;

  perform pg_temp.soy('beto-a');
  perform pg_temp.cambia(caso, case que when 'grupos' then 'Grupo dos' else 'Grupo uno' end);
  antes := pg_temp.hay('a');

  perform pg_temp.soy('ana-a');
  if sigue then
    execute q_a into dos;
    assert dos = uno, t || 'lo suyo sigue y repetir contesta lo mismo';
  else
    assert pg_temp.falla(q_a) = 'PT409:conflicto_version:Ficticia beto-a', t || 'ya no está y repetir contesta ' || pg_temp.falla(q_a);
  end if;
  assert pg_temp.hay('a') = antes, t || 'repetir no escribe';

  -- La vecina: su repetición sigue bien, nada suyo cambió y lo de A no es suyo.
  perform pg_temp.soy('ana-b');
  execute q_b into dos;
  assert dos = de_b and pg_temp.hay('b') = b_antes, t || 'lo de A no toca a la vecina';
  assert pg_temp.falla(format('select app.fn_agregar_grupos_contrato(%L, %L, 1, %L)',
           (select c.id from public.contratos_material c where c.servicio_id = pg_temp.k('sa') and c.numero = 'LP-1'),
           '[{"nombre": "Grupo dos", "claves": []}]', pg_temp.k('ajena'))) like '42501%', t || 'la vecina no agrega en el contrato de A';
  assert pg_temp.hay('a') = antes, t || 'la vecina no toca lo de A';
  -- Cada caso empieza de cero.
  raise exception 'deshacer' using errcode = 'ZZ001';
exception when sqlstate 'ZZ001' then null;
end $$;

select pg_temp.probar(e, q, c.caso, c.sigue)
  from unnest(array[true, false]) e, unnest(array['contrato', 'grupos']) q,
       (values ('nada', true), ('clave mañana', true), ('grupo mañana', true), ('grupo pasado a otro', true),
               ('clave hoy', false), ('clave ayer', false), ('grupo hoy', false), ('grupo ayer', false),
               ('baja', false), ('contrato', false)) c (caso, sigue);

-- Agregar por primera vez (otra clave de guardado) la clave que ya se había quitado con fecha la regresa; el grupo, no, y lo dice.
create function pg_temp.primera(encendida boolean, caso text, sigue boolean) returns void language plpgsql as $$
declare
  t constant text := format('%s, por primera vez, %s: ', case when encendida then 'encendida' else 'apagada' end, caso);
  q text; antes text; r text;
begin
  perform app.proteger_guardados(pg_temp.k('sa'), 'material', encendida);
  perform pg_temp.soy('ana-a');
  execute pg_temp.alta('a');
  execute pg_temp.grupos('a');
  perform pg_temp.soy('beto-a');
  perform pg_temp.cambia(caso, 'Grupo dos');
  perform pg_temp.soy('ana-a');
  antes := pg_temp.hay('a');
  q := replace(pg_temp.grupos('a'), pg_temp.k('clave grupos')::text, pg_temp.k('otra')::text);
  r := pg_temp.falla(q);
  if sigue then
    assert r = 'ok', t || 'se agrega: ' || r;
    assert (select g.activo and k.activo and coalesce(k.pasa_en > app.hoy_del_servicio(pg_temp.k('sa')), true) and k.vigente_hasta > k.vigente_desde
                   and (caso not in ('clave hoy', 'clave ayer') or k.pasa_en is null and k.vigente_hasta = g.vigente_hasta) from public.contrato_grupos g join public.contrato_claves k on k.grupo_id = g.id
             where g.servicio_id = pg_temp.k('sa') and g.nombre = 'Grupo dos'), t || 'y queda puesto';
  else
    assert r = 'PT409:conflicto_version:Ficticia beto-a', t || 'contesta ' || r;
    assert pg_temp.hay('a') = antes, t || 'no escribe';
  end if;
  raise exception 'deshacer' using errcode = 'ZZ001';
exception when sqlstate 'ZZ001' then null;
end $$;
select pg_temp.primera(e, c.caso, c.sigue)
  from unnest(array[true, false]) e,
       (values ('nada', true), ('clave mañana', true), ('grupo mañana', true), ('baja', true),
               ('clave hoy', true), ('clave ayer', true), ('grupo hoy', false), ('grupo ayer', false)) c (caso, sigue);

-- La clave quitada con fecha que se pide en otro grupo queda en ese, al final, igual que la dada de baja. La que sigue vigente no
-- se mueve sola. La vecina, con el mismo contrato, no cambia.
create function pg_temp.en_otro(encendida boolean, caso text, destino text, orden integer) returns void language plpgsql as $$
declare
  t constant text := format('%s, en otro grupo, %s: ', case when encendida then 'encendida' else 'apagada' end, caso);
  r text; de_b text; k public.contrato_claves; g public.contrato_grupos;
begin
  perform app.proteger_guardados(pg_temp.k('s' || h), 'material', encendida) from unnest(array['a', 'b']) h;
  perform pg_temp.soy('ana-b');
  execute pg_temp.alta('b');
  execute pg_temp.grupos('b');
  de_b := pg_temp.hay('b');
  perform pg_temp.soy('ana-a');
  execute pg_temp.alta('a');
  execute pg_temp.grupos('a');
  perform pg_temp.cambia(caso, 'Grupo dos');
  r := pg_temp.falla(replace(replace(replace(pg_temp.grupos('a'), 'Grupo dos', 'Grupo uno'), pg_temp.k('clave grupos')::text, pg_temp.k('otra')::text),
                             '"claves"', case when caso = 'clave pasada a otro' then '"pasar": true, "claves"' else '"claves"' end));
  assert r = 'ok', t || r;
  select * into k from public.contrato_claves x where x.clave = '060.725.1741'
     and x.contrato_id = (select c.id from public.contratos_material c where c.servicio_id = pg_temp.k('sa') and c.numero = 'LP-1');
  select * into g from public.contrato_grupos x where x.id = k.grupo_id;
  assert g.nombre = destino and k.orden = en_otro.orden, t || format('quedó en %s, lugar %s', g.nombre, k.orden);
  assert k.activo and k.vigente_hasta > k.vigente_desde and (caso = 'clave mañana' or k.pasa_en is null and k.vigente_hasta = g.vigente_hasta), t || 'y vigente';
  assert (select count(*) = 2 from public.contrato_claves x where x.contrato_id = k.contrato_id), t || 'sin repetirse';
  assert pg_temp.hay('b') = de_b, t || 'la vecina no cambia';
  raise exception 'deshacer' using errcode = 'ZZ001';
exception when sqlstate 'ZZ001' then null;
end $$;
select pg_temp.en_otro(e, c.caso, c.destino, c.orden)
  from unnest(array[true, false]) e,
       (values ('clave hoy', 'Grupo uno', 1), ('clave ayer', 'Grupo uno', 1), ('baja', 'Grupo uno', 1),
               ('clave pasada a otro', 'Grupo uno', 1),
               ('clave mañana', 'Grupo dos', 0), ('nada', 'Grupo dos', 0)) c (caso, destino, orden);

-- «Ya se imprimió el vale» no lleva lo visto: su razón va en el comentario que lee el verificador.
do $$ begin
  assert obj_description('app.fn_marcar_vale_impreso(uuid, uuid, uuid, jsonb)'::regprocedure) ~ 'guardado: \S.{9,}', 'el vale dice por qué no lleva lo visto';
end $$;
rollback;
