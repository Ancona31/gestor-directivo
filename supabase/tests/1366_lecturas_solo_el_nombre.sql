-- 1366 · Las lecturas anotadas en un servicio, vistas por su jefe: de los suyos, todo; de una persona de otro servicio,
-- solo el nombre. Dos hospitales (A y B) con dos servicios cada uno: el anfitrión de la colegiada (sa, sb) y otro (oa, ob).
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1366-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', pg_temp.k('auth-' || n)), true) $$;
-- «n» abre el objeto de la colegiada de su hospital, o el de su propio servicio.
create function pg_temp.abre(n text, h text, objeto text) returns void language plpgsql as $$
begin
  perform pg_temp.soy(n);
  perform app.colegiada_anotar_lectura(pg_temp.k('u' || h), 'prueba', pg_temp.k(objeto), 'ver');
end $$;
create function pg_temp.abre_suyo(n text, objeto text) returns void language plpgsql as $$
begin
  perform pg_temp.soy(n);
  perform app.registrar_lectura('prueba', pg_temp.k(objeto), 'ver');
end $$;
-- Lo que el jefe «n» recibe de quien abrió ese objeto; nulo si no le llega el renglón.
create function pg_temp.ve(n text, objeto text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform pg_temp.soy(n);
  select jsonb_agg(jsonb_build_object('nombre', l.personal_nombre, 'persona', l.personal_declarado_id, 'cuenta', l.sesion_id,
                                      'ip', host(l.ip), 'navegador', l.navegador, 'ambito', l.ambito) order by l.id)
    into strict v from app.lecturas_del_servicio(limite => 1000) l where l.objeto_id = pg_temp.k(objeto);
  assert coalesce(jsonb_array_length(v), 1) = 1, format('un renglón por objeto: %s', v);
  return v -> 0;
end $$;
create function pg_temp.solo(nombre text) returns jsonb language sql as $$
  select jsonb_build_object('nombre', nombre, 'persona', null, 'cuenta', null, 'ip', null, 'navegador', null, 'ambito', null) $$;
create function pg_temp.todo(n text, ambito text) returns jsonb language sql as $$
  select jsonb_build_object('nombre', 'Persona ' || n, 'persona', pg_temp.k('p-' || n), 'cuenta', pg_temp.k(n),
                            'ip', '203.0.113.7', 'navegador', 'Navegador ficticio', 'ambito', ambito) $$;

insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave)
  select pg_temp.k(x || h), pg_temp.k('u' || h), 'Servicio ' || x || h, 'g1366-' || x || h
    from unnest(array['s', 'o']) x, unnest(array['a', 'b']) h;
insert into public.configuracion_servicio (servicio_id, unidad_id)
  select id, unidad_id from public.servicios where clave like 'g1366-%';
insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
  values (pg_temp.k('ua'), pg_temp.k('sa')), (pg_temp.k('ub'), pg_temp.k('sb'))
  on conflict (unidad_id) do update set servicio_id = excluded.servicio_id;

create temp table quien (n text primary key, tipo tipo_personal, cuenta boolean, ambito ambito_acceso, h text, servicio text);
insert into quien
  select t.n || h, t.tipo, t.cuenta, t.ambito, h, t.s || h
    from (values ('jefe-s', 'jefe'::tipo_personal, true, null::ambito_acceso, 's'),
                 ('jefe-o', 'jefe', true, null, 'o'),
                 ('modera-', 'medico_base', true, null, 'o'),
                 ('res-s', 'residente', false, 'personal', 's'),
                 ('res-o', 'residente', false, 'personal', 'o'),
                 ('coleg-', 'colegiada_medico', false, 'colegiada', 's')) t(n, tipo, cuenta, ambito, s)
   cross join unnest(array['a', 'b']) h;
-- Sin nada colgado de su ficha: los que después cambian de servicio.
insert into quien values ('llega-a', 'medico_base', true, null, 'a', 'oa'), ('sale-a', 'medico_base', true, null, 'a', 'sa');
insert into auth.users (id, is_anonymous) select pg_temp.k(n), not cuenta from quien;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  select pg_temp.k('p-' || n), pg_temp.k('u' || h), pg_temp.k(servicio), tipo, 'Persona ' || n,
         case when cuenta then pg_temp.k(n) end from quien;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  select pg_temp.k('p-' || n), pg_temp.k('u' || h), pg_temp.k(servicio), '9136600' || row_number() over (order by n)
    from quien where n like 'modera-%';
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select pg_temp.k('p-' || n), pg_temp.k('u' || h), pg_temp.k(servicio), 'R2' from quien where tipo = 'residente';
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  select pg_temp.k('p-' || n), pg_temp.k('u' || h), pg_temp.k(servicio), tipo, 'Origen' from quien where ambito = 'colegiada';
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo,
                                         compartida, origen, recordado)
  select pg_temp.k(n), pg_temp.k(servicio), pg_temp.k('u' || h), ambito, pg_temp.k('p-' || n), true, false, 'pin', true
    from quien where not cuenta;
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id, desde)
  select pg_temp.k('u' || h), pg_temp.k('s' || h), pg_temp.k('p-' || n), pg_temp.k(servicio), now() - interval '1 day'
    from quien where n like 'modera-%';

select set_config('request.headers', '{"x-forwarded-for": "203.0.113.7", "user-agent": "Navegador ficticio"}', true);

-- 1. Lo que se anota hoy, en los dos hospitales a la vez.
select pg_temp.abre(x || h, h, 'acta-' || x || h)
  from unnest(array['jefe-s', 'jefe-o', 'modera-', 'coleg-', 'res-o']) x, unnest(array['a', 'b']) h;
select pg_temp.abre_suyo(x || h, 'suyo-' || x || h) from unnest(array['res-s', 'res-o', 'jefe-o']) x, unnest(array['a', 'b']) h;

do $$
declare h text; x text; v jsonb;
begin
  foreach h in array array['a', 'b'] loop
    -- De los suyos, todo.
    v := pg_temp.ve('jefe-s' || h, 'acta-jefe-s' || h);
    assert v = pg_temp.todo('jefe-s' || h, 'jefe'), format('el propio jefe: %s', v);
    v := pg_temp.ve('jefe-s' || h, 'acta-coleg-' || h);
    assert v = pg_temp.todo('coleg-' || h, 'colegiada'), format('la colegiada: %s', v);
    v := pg_temp.ve('jefe-s' || h, 'suyo-res-s' || h);
    assert v = pg_temp.todo('res-s' || h, 'personal'), format('su residente: %s', v);
    v := pg_temp.ve('jefe-o' || h, 'suyo-res-o' || h);
    assert v = pg_temp.todo('res-o' || h, 'personal'), format('el residente del otro, para su jefe: %s', v);
    v := pg_temp.ve('jefe-o' || h, 'suyo-jefe-o' || h);
    assert v = pg_temp.todo('jefe-o' || h, 'jefe'), format('el otro jefe, en lo suyo: %s', v);
    -- De otro servicio, solo el nombre: modere o no, con cuenta o con aparato.
    foreach x in array array['jefe-o', 'modera-', 'res-o'] loop
      v := pg_temp.ve('jefe-s' || h, 'acta-' || x || h);
      assert v = pg_temp.solo('Persona ' || x || h), format('%s, de otro servicio: %s', x, v);
      assert pg_temp.ve('jefe-o' || h, 'acta-' || x || h) is null, 'lo anotado en el anfitrión no le llega al otro jefe';
    end loop;
    assert pg_temp.ve('jefe-s' || h, 'suyo-res-o' || h) is null, 'ni al revés';
  end loop;
  -- De otro hospital, nada.
  foreach x in array array['acta-jefe-s', 'acta-jefe-o', 'acta-modera-', 'acta-coleg-', 'suyo-res-s', 'suyo-res-o'] loop
    assert pg_temp.ve('jefe-sa', x || 'b') is null and pg_temp.ve('jefe-oa', x || 'b') is null
       and pg_temp.ve('jefe-sb', x || 'a') is null and pg_temp.ve('jefe-ob', x || 'a') is null, format('el otro hospital: %s', x);
  end loop;
end $$;

-- 2. Lo ya anotado, con las formas que hay guardadas: con persona; solo con la cuenta; el enlace público; un aparato sin
-- persona; una cuenta que ya no se sabe de quién es, y una persona que no es del hospital (no debe pasar: ni el nombre).
insert into auditoria.lecturas (ocurrido_en, unidad_id, servicio_id, objeto_tipo, objeto_id, accion, sesion_id,
                                personal_declarado_id, ambito, navegador, ip, contexto_origen)
  select now() - interval '90 days', pg_temp.k('ua'), pg_temp.k('sa'), 'prueba', pg_temp.k('antes-' || t.o), 'ver',
         t.cuenta, t.persona, t.ambito, t.navegador, '198.51.100.9', 'cabeceras'
    from (values ('suyo', pg_temp.k('jefe-sa'), pg_temp.k('p-jefe-sa'), 'jefe', 'Viejo'),
                 ('otro', pg_temp.k('jefe-oa'), pg_temp.k('p-jefe-oa'), 'jefe', 'Viejo'),
                 ('modera', pg_temp.k('modera-a'), pg_temp.k('p-modera-a'), 'sistema', 'Viejo'),
                 ('cuenta', pg_temp.k('jefe-oa'), null, 'colegiada', 'Viejo'),
                 ('aparato', pg_temp.k('res-oa'), null, 'colegiada', 'Viejo'),
                 ('nadie', gen_random_uuid(), null, 'colegiada', 'Viejo'),
                 ('vecino', pg_temp.k('jefe-sb'), pg_temp.k('p-jefe-sb'), 'jefe', 'Viejo'),
                 ('enlace', null, null, 'enlace_publico', null)) t(o, cuenta, persona, ambito, navegador);
do $$
declare v jsonb; r record;
begin
  v := pg_temp.ve('jefe-sa', 'antes-suyo');
  assert v = pg_temp.todo('jefe-sa', 'jefe') || '{"ip": "198.51.100.9", "navegador": "Viejo"}', v::text;
  for r in select * from (values ('otro', 'Persona jefe-oa'), ('modera', 'Persona modera-a'), ('cuenta', 'Persona jefe-oa'),
                                 ('aparato', null), ('nadie', null), ('vecino', null)) t(o, nombre) loop
    v := pg_temp.ve('jefe-sa', 'antes-' || r.o);
    assert v = pg_temp.solo(r.nombre), format('%s: %s', r.o, v);
  end loop;
  v := pg_temp.ve('jefe-sa', 'antes-enlace');
  assert v = pg_temp.solo(null) || '{"ip": "198.51.100.9", "ambito": "enlace_publico"}', format('el enlace público: %s', v);
  assert pg_temp.ve('jefe-oa', 'antes-enlace') is null and pg_temp.ve('jefe-sb', 'antes-enlace') is null;
end $$;

-- 3. Quien cambia de servicio después: manda el servicio de hoy, como en la bitácora de cambios.
insert into auditoria.lecturas (unidad_id, servicio_id, objeto_tipo, objeto_id, accion, sesion_id, personal_declarado_id,
                                ambito, navegador, ip, contexto_origen)
  select pg_temp.k('ua'), pg_temp.k('sa'), 'prueba', pg_temp.k('acta-' || x), 'ver', pg_temp.k(x || '-a'),
         pg_temp.k('p-' || x || '-a'), 'jefe', 'Navegador ficticio', '203.0.113.7', 'cabeceras'
    from unnest(array['llega', 'sale']) x;
do $$
declare v_llega jsonb := pg_temp.ve('jefe-sa', 'acta-llega'); v_sale jsonb := pg_temp.ve('jefe-sa', 'acta-sale'); v jsonb;
begin
  assert v_llega = pg_temp.solo('Persona llega-a'), v_llega::text;
  assert v_sale = pg_temp.todo('sale-a', 'jefe'), v_sale::text;
  perform pg_temp.soy('nadie');
  update public.personal set servicio_id = pg_temp.k('oa') where id = pg_temp.k('p-sale-a');
  update public.personal set servicio_id = pg_temp.k('sa') where id = pg_temp.k('p-llega-a');
  v := pg_temp.ve('jefe-sa', 'acta-sale');
  assert v = pg_temp.solo('Persona sale-a'), format('ya es de otro servicio: %s', v);
  v := pg_temp.ve('jefe-sa', 'acta-llega');
  assert v = pg_temp.todo('llega-a', 'jefe'), format('ya es de los suyos: %s', v);
end $$;

-- 4. Lo demás no cambia: orden, límite, fechas y a quién se le contesta.
do $$
declare v_ids bigint[];
begin
  perform pg_temp.soy('jefe-sa');
  select array_agg(l.id) into v_ids from app.lecturas_del_servicio(limite => 3) l;
  assert v_ids = array(select x.id from auditoria.lecturas x where x.servicio_id = pg_temp.k('sa')
                        order by x.ocurrido_en desc, x.id desc limit 3), 'las tres más recientes, en orden';
  assert (select count(*) = 8 from app.lecturas_del_servicio(hasta => now() - interval '1 day')), 'hasta';
  assert (select count(*) = 8 from app.lecturas_del_servicio(desde => now() - interval '1 day')), 'desde';
  perform pg_temp.soy('res-sa');
  begin
    perform app.lecturas_del_servicio();
    assert false, 'el residente no las ve';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;
