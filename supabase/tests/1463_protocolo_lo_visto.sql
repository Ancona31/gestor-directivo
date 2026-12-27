-- 1463 · «Completar protocolo» no guarda encima de lo que no se vio: un «No apto» nunca queda tapado, otra toma se dice antes de
-- agregar la suya y «Se tomaron» no cierra lo que otra persona apenas pidió. Lo propio no se pregunta, lo repetido se contesta y
-- sin lo visto se guarda como antes. Dos hospitales y otro servicio del mismo hospital. Todo inventado.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1463-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true) $$;
-- Corre algo y lo regresa: qué contestó, o por qué no; nunca deja nada guardado.
create function pg_temp.prueba(q text) returns jsonb language plpgsql as $$
declare s text; h text; m text; d text; r jsonb;
begin
  begin
    execute q into r;
    raise exception 'listo' using errcode = 'ZZ001';
  exception when others then
    get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, m = message_text, d = pg_exception_detail;
  end;
  if s = 'ZZ001' then
    return jsonb_build_object('codigo', 'guardó', 'valor', r);
  end if;
  return jsonb_build_object('codigo', s, 'pista', h, 'mensaje', m, 'detalle', d);
end $$;

-- ua: Ortopedia (Ana y Beto) y Cirugía (Dora). ub: Ortopedia (Carla).
insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Ortopedia', 'v1463-a'), (pg_temp.k('sd'), pg_temp.k('ua'), 'Cirugía', 'v1463-d'),
  (pg_temp.k('sb'), pg_temp.k('ub'), 'Ortopedia', 'v1463-b');
insert into public.configuracion_servicio (servicio_id, unidad_id)
  select id, unidad_id from public.servicios where clave like 'v1463-%';
insert into public.camas (unidad_id, servicio_id, identificador)
  select unidad_id, id, 'V' || n from public.servicios, generate_series(1, 9) n where clave like 'v1463-%';
create temp table gente (n text, u text, s text);
insert into gente values ('ana', 'ua', 'sa'), ('beto', 'ua', 'sa'), ('dora', 'ua', 'sd'), ('carla', 'ub', 'sb');
insert into auth.users (id, is_anonymous) select pg_temp.k(n), true from gente;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.k('p-' || n), pg_temp.k(u), pg_temp.k(s), 'residente', initcap(n) || ' Ficticia' from gente;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select pg_temp.k('p-' || n), pg_temp.k(u), pg_temp.k(s), 'R2' from gente;
do $$
declare x record; v text; s text := '';
begin
  for x in select g.* from gente g order by g.s, g.n loop
    if s <> x.s then
      v := app.crear_enlace(pg_temp.k(x.s), 'personal');
      s := x.s;
    end if;
    perform app.canjear_enlace(v, pg_temp.k(x.n), 'prueba', null);
    update public.sesiones_dispositivo set personal_declarado_id = pg_temp.k('p-' || x.n) where id = pg_temp.k(x.n);
  end loop;
end $$;

create temp table e (n text primary key, id uuid);
create function pg_temp.e(p text) returns uuid language sql as $$ select id from e where n = p $$;
create function pg_temp.ingresa(p text, i int, protocolo boolean, cama text) returns void language plpgsql as $$
begin
  insert into e select p, (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio ' || p, 'urgencias',
    p_nss => '94630000' || to_char(i, 'FM00'), p_agregado => '1M1960OR', p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => protocolo, p_cama => cama,
    p_ingreso_en => now() - interval '1 day') ->> 'estancia_id')::uuid;
  if not protocolo then
    perform app.fn_cambiar_estado(pg_temp.e(p), 'en_evolucion', 'Vigilancia');
  end if;
end $$;
create function pg_temp.p(p text, t text) returns uuid language sql volatile as $$
  select id from public.pendientes where estancia_id = pg_temp.e(p) and tipo::text = t and estado = 'abierto' $$;
-- Lo que enseña la pantalla en este momento (src/lib/datos/censo/vigente.ts).
create function pg_temp.visto(p text) returns jsonb language sql volatile as $$
  select jsonb_build_object(
    'vpo', (select jsonb_build_object('id', v.id) from public.valoraciones v
             where v.estancia_id = x.id and v.tipo = 'vpo' and v.anulado_en is null order by v.secuencia desc limit 1),
    'vpa', (select jsonb_build_object('id', v.id) from public.valoraciones v
             where v.estancia_id = x.id and v.tipo = 'vpa' and v.anulado_en is null order by v.secuencia desc limit 1),
    'labs', jsonb_build_object(
      'valores', (select coalesce(jsonb_object_agg(k, jsonb_build_object('id', id)), '{}') from (
         select distinct on (k) y.k, l.id from public.laboratorios l,
                lateral (values ('hb', l.hb), ('tp', l.tp_seg), ('plaquetas', l.plaquetas), ('glucosa', l.glucosa), ('tsh', l.tsh)) y (k, n)
          where l.estancia_id = x.id and l.anulado_en is null and y.n is not null
          order by k, l.tomado_en desc, l.secuencia desc) z),
      'pedido', (select case when (app.solicitud_vigente(y.id)).id is null then 'por_pedir' else 'pedidos' end from public.pendientes y
                  where y.estancia_id = x.id and y.tipo = 'labs_prequirurgicos' and y.estado = 'abierto')),
    'estudios', (select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'pedido', (app.solicitud_vigente(y.id)).id is not null)), '[]')
                   from public.pendientes y
                  where y.estancia_id = x.id and y.tipo in ('ecg', 'rx_lesion', 'rx_torax') and y.estado = 'abierto'))
    from public.estancias x where x.id = pg_temp.e(p)
$$;
create function pg_temp.foto(p text) returns text language sql volatile as $$
  select md5(concat(x, (select string_agg(y::text, '' order by y.id) from public.pendientes y where y.estancia_id = x.id),
    (select string_agg(s::text, '' order by s.id) from public.pendiente_solicitudes s where s.estancia_id = x.id),
    (select string_agg(l::text, '' order by l.id) from public.laboratorios l where l.estancia_id = x.id),
    (select string_agg(v::text, '' order by v.id) from public.valoraciones v where v.estancia_id = x.id),
    (select count(*) from public.baterias_laboratorio b where b.estancia_id = x.id))) from public.estancias x where x.id = pg_temp.e(p)
$$;

do $$
begin
  perform pg_temp.soy('ana');
  perform pg_temp.ingresa('uno', 1, true, 'V1');
  perform pg_temp.ingresa('sin', 2, true, 'V2');
  -- «sin»: la VPO no tiene pendiente abierto.
  perform app.fn_decidir_pendiente(x.id, 'no_aplica', 'No la necesita') from public.pendientes x
    where x.estancia_id = pg_temp.e('sin') and x.tipo = 'vpo' and x.estado = 'abierto';
  assert pg_temp.p('sin', 'vpo') is null and pg_temp.p('uno', 'vpo') is not null and pg_temp.p('uno', 'ecg') is not null
     and pg_temp.p('uno', 'rx_torax') is not null and pg_temp.p('uno', 'labs_prequirurgicos') is not null, 'el escenario';
  perform pg_temp.soy('carla');
  perform pg_temp.ingresa('vecino', 5, true, 'V1');
end $$;

-- Cambio de alguien y, enseguida, el guardado de Ana con lo de antes. Todo se regresa al terminar.
create function pg_temp.tras(quien text, cambios text[], guardado text, p text) returns jsonb language plpgsql as $$
declare r jsonb; v_antes text; v_texto text; c text;
begin
  begin
    perform pg_temp.soy(quien);
    foreach c in array cambios loop
      execute 'select ' || c;
    end loop;
    v_antes := pg_temp.foto(p);
    perform pg_temp.soy('ana');
    r := pg_temp.prueba('select to_jsonb(' || guardado || ')') || jsonb_build_object('intacto', pg_temp.foto(p) = v_antes);
    raise exception '%', r using errcode = 'ZZ002';
  exception when sqlstate 'ZZ002' then
    get stacked diagnostics v_texto = message_text;
  end;
  return v_texto::jsonb;
end $$;

create function pg_temp.toma(p text, hb numeric, hace interval, clave uuid default gen_random_uuid(), visto jsonb default null) returns text
language sql as $$
  select format('app.fn_capturar_bateria(%L, %L, %L, %L, p_visto => %L)', pg_temp.e(p), now() - hace, clave,
                jsonb_build_object('hb', hb), visto) $$;
create function pg_temp.valora(p text, t text, r text, clave uuid default null, visto jsonb default null, pendiente uuid default null) returns text
language sql as $$
  select format('app.fn_capturar_valoracion(%L, %L, %L, p_clave_idempotencia => %L, p_pendiente => %L, p_visto => %L)',
                pg_temp.e(p), t, r, clave, pendiente, visto) $$;
create function pg_temp.hecho(p text, t text, visto jsonb default null) returns text language sql as $$
  select format('app.fn_decidir_pendiente(%L, ''hecho'', ''Ya está'', %L)', pg_temp.p(p, t), visto) $$;

do $$
declare
  v jsonb := pg_temp.visto('uno');
  s jsonb := pg_temp.visto('sin');
  g record; c record; r jsonb; d jsonb;
  n integer := 0;
begin
  for g in select * from (values
      ('valoración', pg_temp.valora('uno', 'vpo', 'apto', null, v, pg_temp.p('uno', 'vpo')), pg_temp.valora('uno', 'vpo', 'apto', null, null, pg_temp.p('uno', 'vpo'))),
      ('valoración sin decir cuál pendiente', pg_temp.valora('uno', 'vpo', 'apto', null, v), pg_temp.valora('uno', 'vpo', 'apto')),
      ('laboratorios', pg_temp.toma('uno', 13, '1 hour', visto => v), pg_temp.toma('uno', 13, '1 hour')),
      ('se tomaron', pg_temp.hecho('uno', 'labs_prequirurgicos', v), pg_temp.hecho('uno', 'labs_prequirurgicos')),
      ('electrocardiograma', pg_temp.hecho('uno', 'ecg', v), pg_temp.hecho('uno', 'ecg'))) x (que, con, sin) loop
    perform pg_temp.soy('ana');
    r := pg_temp.prueba('select to_jsonb(' || g.con || ')');
    assert r ->> 'codigo' = 'guardó', format('%s: con lo de ahora no guarda: %s', g.que, r);
    for c in select * from (values
        ('vpo', pg_temp.valora('uno', 'vpo', 'no_apto')),
        ('vpa', pg_temp.valora('uno', 'vpa', 'no_apto')),
        ('labs', pg_temp.toma('uno', 9, '2 hours')),
        ('labs', format('app.fn_pendiente_solicitar(%L)', pg_temp.p('uno', 'labs_prequirurgicos'))),
        ('estudios', format('app.fn_pendiente_solicitar(%L)', pg_temp.p('uno', 'ecg'))),
        ('estudios', pg_temp.hecho('uno', 'rx_torax'))) y (dato, q) loop
      r := pg_temp.tras('beto', array[c.q], g.con, 'uno');
      assert r ->> 'codigo' = 'PT409' and r ->> 'pista' = 'dato_cambio', format('%s: no avisa que cambió %s (%s): %s', g.que, c.dato, c.q, r);
      d := (r ->> 'detalle')::jsonb #> '{datos,0}';
      assert d ->> 'dato' = c.dato and d #>> '{por,nombre}' = 'Beto Ficticia' and d ->> 'en' is not null and d ->> 'ahora' is not null,
        format('%s, %s: no dice qué, quién o cuándo: %s', g.que, c.dato, r);
      assert (r ->> 'intacto')::boolean, format('%s, %s: rechazó y aun así cambió algo', g.que, c.dato);
      r := pg_temp.tras('beto', array[c.q], g.sin, 'uno');
      assert r ->> 'codigo' = 'guardó', format('%s, %s: sin lo visto dejó de guardar: %s', g.que, c.dato, r);
      r := pg_temp.tras('ana', array[c.q], g.con, 'uno');
      assert r ->> 'codigo' = 'guardó', format('%s, %s: pregunta por lo propio: %s', g.que, c.dato, r);
      n := n + 1;
    end loop;
  end loop;
  assert n = 30, format('se probaron %s cambios', n);

  -- Sin pendiente abierto también avisa: antes el «No apto» quedaba tapado.
  r := pg_temp.tras('beto', array[pg_temp.valora('sin', 'vpo', 'no_apto')], pg_temp.valora('sin', 'vpo', 'apto', null, s), 'sin');
  assert (r ->> 'detalle')::jsonb #>> '{datos,0,ahora,resultado}' = 'no_apto' and (r ->> 'intacto')::boolean, 'sin pendiente abierto: ' || r;
  raise notice '1463: % cambios de otra persona: avisan y no guardan', n;
end $$;

-- Lo propio nunca esconde lo ajeno; lo que se vio y se anuló también es un cambio; dos tomas del mismo día son válidas.
do $$
declare
  v jsonb := pg_temp.visto('uno'); r jsonb; w jsonb; v_na uuid; q text;
begin
  perform pg_temp.soy('beto');
  execute 'select ' || pg_temp.valora('uno', 'vpo', 'no_apto');
  v_na := (pg_temp.visto('uno') #>> '{vpo,id}')::uuid;
  w := pg_temp.visto('uno');
  r := pg_temp.tras('ana', array[pg_temp.valora('uno', 'vpo', 'no_apto')], pg_temp.valora('uno', 'vpo', 'apto', null, v), 'uno');
  assert (r ->> 'detalle')::jsonb #>> '{datos,0,ahora,id}' = v_na::text, 'el «No apto» ajeno detrás de uno propio: ' || r;
  r := pg_temp.tras('beto', array[format('app.fn_anular_valoracion(%L, ''Era de otro paciente'')', v_na)], pg_temp.valora('uno', 'vpo', 'apto', null, w), 'uno');
  assert r ->> 'pista' = 'dato_cambio' and (r ->> 'detalle')::jsonb #>> '{datos,0,por,nombre}' = 'Beto Ficticia', 'la anularon: ' || r;
  -- Con el «No apto» a la vista, el «Apto» entra.
  r := pg_temp.tras('beto', '{}', pg_temp.valora('uno', 'vpo', 'apto', null, w), 'uno');
  assert r ->> 'codigo' = 'guardó', 'ya se vio: ' || r;

  -- Laboratorios: una más vieja que la que se ve no avisa; una más nueva sí, y con ella a la vista entran las dos.
  perform pg_temp.soy('beto');
  execute 'select ' || pg_temp.toma('uno', 10, '3 hours');
  w := pg_temp.visto('uno');
  r := pg_temp.tras('beto', array[pg_temp.toma('uno', 11, '5 hours')], pg_temp.toma('uno', 13, '1 hour', visto => w), 'uno');
  assert r ->> 'codigo' = 'guardó', 'una más vieja: ' || r;
  r := pg_temp.tras('beto', array[pg_temp.toma('uno', 9, '2 hours')], pg_temp.toma('uno', 13, '1 hour', visto => w), 'uno');
  assert (r ->> 'detalle')::jsonb #>> '{datos,0,ahora,valores,hb}' = '9.0', 'dice cuánto: ' || r;
  -- Una propia más nueva no esconde la ajena.
  r := pg_temp.tras('beto', array[pg_temp.toma('uno', 9, '2 hours'), 'pg_temp.soy(''ana'')', pg_temp.toma('uno', 12, '30 minutes')],
    pg_temp.toma('uno', 13, '1 hour', visto => w), 'uno');
  assert r ->> 'pista' = 'dato_cambio', 'la ajena detrás de la propia: ' || r;
  perform pg_temp.soy('beto');
  execute 'select ' || pg_temp.toma('uno', 9, '2 hours');
  r := pg_temp.tras('ana', '{}', pg_temp.toma('uno', 13, '1 hour', visto => pg_temp.visto('uno')), 'uno');
  assert r #>> '{valor,repetido}' = 'false', 'la segunda toma del día: ' || r;

  -- La pantalla que no dice si el estudio estaba pedido: basta que siga pendiente.
  w := pg_temp.visto('uno');
  w := jsonb_set(w, '{estudios}', (select jsonb_agg(x - 'pedido') from jsonb_array_elements(w -> 'estudios') x));
  q := format('app.fn_pendiente_solicitar(%L)', pg_temp.p('uno', 'ecg'));
  r := pg_temp.tras('beto', array[q], pg_temp.hecho('uno', 'ecg', w), 'uno');
  assert r ->> 'codigo' = 'guardó', 'sin decir si estaba pedido: ' || r;
end $$;

-- Repetir lo que ya quedó, aunque después otra persona haya cambiado algo: se contesta, no es un choque ni guarda de más.
do $$
declare
  v jsonb; r jsonb; q text;
begin
  perform pg_temp.soy('ana');
  perform pg_temp.ingresa('tres', 3, true, 'V3');
  v := pg_temp.visto('tres');
  foreach q in array array[
      pg_temp.hecho('tres', 'labs_prequirurgicos', v),
      pg_temp.hecho('tres', 'ecg', v),
      pg_temp.valora('tres', 'vpa', 'apto', pg_temp.k('c-vpa'), v, pg_temp.p('tres', 'vpa')),
      pg_temp.toma('tres', 13, '1 hour', pg_temp.k('c-lab'), v)] loop
    perform pg_temp.soy('ana');
    execute 'select ' || q;
    r := pg_temp.tras('beto', array[pg_temp.valora('tres', 'vpo', 'no_apto')], q, 'tres');
    assert r ->> 'codigo' = 'guardó' and (r ->> 'intacto')::boolean, 'repetido: ' || q || ' → ' || r;
    -- «Se tomaron» dos veces no cierra lo que dejó pedido; con lo pedido a la vista, «Hecho» sí es «Ya están».
    if q ~ 'Ya está' and pg_temp.p('tres', 'ecg') is not null then
      assert pg_temp.p('tres', 'labs_prequirurgicos') is not null, 'se cerró solo';
      r := pg_temp.tras('ana', '{}', pg_temp.hecho('tres', 'labs_prequirurgicos', pg_temp.visto('tres')), 'tres');
      assert r #>> '{valor,pendiente,estado}' = 'resuelto', 'ya están: ' || r;
    end if;
  end loop;
end $$;

-- La vecina (otro hospital y otro servicio) no ve ni toca, y lo suyo no cuenta como visto.
do $$
declare
  v jsonb := pg_temp.visto('sin'); q text; r jsonb; p text; quien text;
begin
  foreach quien in array array['carla', 'dora'] loop
    foreach q in array array[pg_temp.toma('sin', 13, '1 hour', visto => v), pg_temp.valora('sin', 'vpo', 'apto', null, v), pg_temp.hecho('sin', 'ecg', v)] loop
      p := pg_temp.foto('sin');
      perform pg_temp.soy(quien);
      r := pg_temp.prueba('select to_jsonb(' || q || ')');
      assert r ->> 'codigo' = 'P0002' and p = pg_temp.foto('sin'), format('%s llega: %s', quien, r);
    end loop;
  end loop;
  -- Ids de otro hospital: no son lo que se vio aquí, y no dicen nada de allá.
  perform pg_temp.soy('carla');
  execute 'select ' || pg_temp.valora('vecino', 'vpo', 'no_apto');
  v := pg_temp.visto('vecino');
  perform pg_temp.soy('ana');
  r := pg_temp.prueba('select to_jsonb(' || pg_temp.valora('sin', 'vpo', 'apto', null, jsonb_build_object('vpo', v -> 'vpo')) || ')');
  assert r ->> 'pista' = 'dato_cambio' and r::text !~ 'Carla|no_apto', 'dice algo del otro hospital: ' || r;
  raise notice '1463: la vecina no ve ni toca nada';
end $$;

-- Lo mal formado se dice, y las firmas de antes ya no están.
do $$
declare r jsonb; f text;
begin
  perform pg_temp.soy('ana');
  foreach f in array array['{"vpo": 3}', '{"labs": null}', '{"labs": {"valores": 1}}', '{"estudios": {}}'] loop
    r := pg_temp.prueba('select to_jsonb(' || pg_temp.valora('sin', 'vpo', 'apto', null, f::jsonb) || ')');
    assert r ->> 'pista' = 'falta_visto', f || ': ' || r;
  end loop;
  for f in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'app' and p.proname in ('fn_capturar_valoracion', 'fn_capturar_bateria', 'fn_decidir_pendiente')
            group by p.proname
           having count(*) <> 1 or not bool_and(has_function_privilege('authenticated', p.oid, 'execute'))
                  or bool_or(has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute')) loop
    raise exception '%: dos versiones, o cambiaron sus permisos', f;
  end loop;
end $$;
rollback;
