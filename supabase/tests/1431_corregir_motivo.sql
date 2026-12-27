-- 1431 · «Actualizar hoy» corrige el motivo escrito: junto con la opción, sin perder quién lo pidió, con «Deshacer» y
-- sin pisar lo que otra persona cambió. Dos hospitales y otro servicio del mismo hospital: la vecina no ve ni toca
-- nada. Todo inventado.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1431-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true) $$;
create function pg_temp.falla(q text) returns jsonb language plpgsql as $$
declare s text; h text; m text; d text;
begin
  execute q;
  return '{}';
exception when others then
  get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, m = message_text, d = pg_exception_detail;
  return jsonb_build_object('codigo', s, 'pista', h, 'mensaje', m, 'detalle', d);
end $$;

-- ua: Ortopedia (Ana y Beto) y Cirugía (Dora). ub: Ortopedia (Carla).
insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Ortopedia', 'm1431-a'), (pg_temp.k('sd'), pg_temp.k('ua'), 'Cirugía', 'm1431-d'),
  (pg_temp.k('sb'), pg_temp.k('ub'), 'Ortopedia', 'm1431-b');
insert into public.configuracion_servicio (servicio_id, unidad_id)
  select id, unidad_id from public.servicios where clave like 'm1431-%';
create temp table gente (n text, u text, s text, t text default 'residente');
insert into gente values ('ana', 'ua', 'sa'), ('beto', 'ua', 'sa'), ('dora', 'ua', 'sd'), ('carla', 'ub', 'sb');
insert into gente values ('dina', 'ua', 'sd', 'medico_base'), ('ciro', 'ub', 'sb', 'medico_base');
insert into auth.users (id, is_anonymous) select pg_temp.k(n), true from gente;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.k('p-' || n), pg_temp.k(u), pg_temp.k(s), t::public.tipo_personal, initcap(n) || ' Ficticia' from gente;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select pg_temp.k('p-' || n), pg_temp.k(u), pg_temp.k(s), 'R2' from gente where t = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
  select pg_temp.k('p-' || n), pg_temp.k(u), pg_temp.k(s), '9914420' || row_number() over (order by n), 'matutino', 1
    from gente where t = 'medico_base';
do $$
declare x record; v text; s text := '';
begin
  for x in select g.* from gente g order by g.s, g.n loop
    if s <> x.s then  -- un enlace por servicio: hacer otro cierra las sesiones del primero
      v := app.crear_enlace(pg_temp.k(x.s), 'personal');
      s := x.s;
    end if;
    perform app.canjear_enlace(v, pg_temp.k(x.n), 'prueba', null);
    update public.sesiones_dispositivo set personal_declarado_id = pg_temp.k('p-' || x.n) where id = pg_temp.k(x.n);
  end loop;
end $$;
create temp table e (n text primary key, id uuid);
create function pg_temp.e(p text) returns uuid language sql as $$ select id from e where n = p $$;
-- El estado es de antes: aquí todo pasa en la misma transacción, con la misma hora.
create function pg_temp.antes(p text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.estancia_estados set desde = desde - interval '1 hour', hasta = hasta - interval '1 hour' where estancia_id = pg_temp.e(p);
  update public.estancias set estado_desde = estado_desde - interval '1 hour' where id = pg_temp.e(p);
  set local session_replication_role = origin;
end $$;
create function pg_temp.ingresa(p text, i int, motivo text) returns void language plpgsql as $$
begin
  insert into e select p, (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio ' || p, 'urgencias',
    p_nss => '94420000' || to_char(i, 'FM00'), p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false) ->> 'estancia_id')::uuid;
  perform app.fn_cambiar_estado(pg_temp.e(p), 'en_evolucion', motivo);
  perform pg_temp.antes(p);
end $$;
create function pg_temp.motivo(p text) returns text language sql as
  $$ select estado_motivo from public.estancias where id = pg_temp.e(p) $$;
create function pg_temp.marca(p text) returns text language sql as
  $$ select servicio_conjunto || ': ' || coalesce(motivo, '—') from public.manejos_conjuntos
      where estancia_id = pg_temp.e(p) and concluido_en is null $$;
-- «Actualizar hoy» con el motivo nuevo y el que se veía.
create function pg_temp.hoy(p text, valor public.valor_actualizacion, motivo text default null, visto text default null, clave uuid default null)
returns uuid language sql as
  $$ select (app.fn_actualizacion_diaria(pg_temp.e(p), valor, null, clave, 'embudo', motivo, visto) #>> '{actualizacion,id}')::uuid $$;
create function pg_temp.niega(p text, valor text, motivo text, visto text) returns jsonb language sql as
  $$ select pg_temp.falla(format('select pg_temp.hoy(%L, %L, %L, %L)', p, valor, motivo, visto)) $$;

do $$
declare
  v uuid;
  otro uuid;
  r jsonb;
  largo text := 'Por petición del médico de base: para impregnación antibiótica';
begin
  perform pg_temp.soy('ana');

  -- Sin tocar el renglón, todo queda como hoy.
  perform pg_temp.ingresa('igual', 1, 'Manejo médico');
  v := pg_temp.hoy('igual', 'sigue_igual');
  assert pg_temp.motivo('igual') = 'Manejo médico', pg_temp.motivo('igual');
  assert (select motivo_de is null and motivo_antes is null from public.pendiente_actualizaciones where id = v), 'sin corrección, nada anotado';
  perform pg_temp.hoy('igual', 'sigue_igual', 'Manejo médico', 'Manejo médico');
  assert pg_temp.motivo('igual') = 'Manejo médico', 'el mismo texto no es una corrección';
  v := pg_temp.hoy('igual', 'puede_irse');
  assert pg_temp.motivo('igual') = 'Ya puede irse (actualización diaria)', pg_temp.motivo('igual');
  perform pg_temp.hoy('igual', 'empeoro');
  assert pg_temp.motivo('igual') = 'Empeoró (actualización diaria)', pg_temp.motivo('igual');

  -- Corregido: quién lo pidió se conserva; queda anotado y «Deshacer» lo regresa exacto.
  perform pg_temp.ingresa('base', 2, largo);
  v := pg_temp.hoy('base', 'mejoro', '  en espera del cultivo ', largo, pg_temp.k('clave'));
  assert pg_temp.motivo('base') = 'Por petición del médico de base: en espera del cultivo', pg_temp.motivo('base');
  assert (select (motivo_de, motivo_antes, motivo_despues, texto) is not distinct from
                 ('estado'::text, largo, 'Por petición del médico de base: en espera del cultivo'::text, null::text)
            from public.pendiente_actualizaciones where id = v), 'la actualización anota antes y después; la nota va aparte';
  assert (select motivo = pg_temp.motivo('base') from public.estancia_estados where estancia_id = pg_temp.e('base') and hasta is null), 'el historial dice lo mismo';
  -- La respuesta se perdió y se repite con su clave: no se vuelve a escribir ni avisa de un cambio.
  assert pg_temp.hoy('base', 'mejoro', 'en espera del cultivo', largo, pg_temp.k('clave')) = v, 'repetida';
  perform app.fn_anular_actualizacion(v);
  assert pg_temp.motivo('base') = largo, pg_temp.motivo('base');

  -- «Ya puede irse» y «Empeoró»: manda lo escrito; deshacer regresa estado y motivo.
  v := pg_temp.hoy('base', 'puede_irse', 'terminó antibiótico', largo);
  assert (select estado = 'listo_para_alta' and estado_motivo = 'Por petición del médico de base: terminó antibiótico'
            from public.estancias where id = pg_temp.e('base')), pg_temp.motivo('base');
  perform app.fn_anular_actualizacion(v);
  assert (select estado = 'en_evolucion' and estado_motivo = largo from public.estancias where id = pg_temp.e('base')), pg_temp.motivo('base');
  perform pg_temp.ingresa('peor', 3, 'Manejo médico');
  perform pg_temp.hoy('peor', 'puede_irse');
  v := pg_temp.hoy('peor', 'empeoro', 'Fiebre de 39', 'Ya puede irse (actualización diaria)');
  assert (select estado = 'en_evolucion' and estado_motivo = 'Fiebre de 39' from public.estancias where id = pg_temp.e('peor')), pg_temp.motivo('peor');
  perform app.fn_anular_actualizacion(v);
  assert (select estado = 'listo_para_alta' and estado_motivo = 'Ya puede irse (actualización diaria)'
            from public.estancias where id = pg_temp.e('peor')), pg_temp.motivo('peor');

  -- Borrado: en evolución exige motivo; no se guarda nada. Donde la opción escribe el suyo, queda ese.
  r := pg_temp.niega('base', 'sigue_igual', ' ', largo);
  assert r ->> 'codigo' = '22023' and r ->> 'mensaje' like 'En evolución requiere motivo%', r::text;
  assert not exists (select from public.pendiente_actualizaciones where estancia_id = pg_temp.e('base') and anulada_en is null), 'a medias';
  v := pg_temp.hoy('base', 'puede_irse', '', largo);
  assert pg_temp.motivo('base') = 'Ya puede irse (actualización diaria)', pg_temp.motivo('base');
  perform app.fn_anular_actualizacion(v);
  r := pg_temp.niega('base', 'sigue_igual', repeat('a', 290), largo);
  assert r ->> 'codigo' = '22023' and pg_temp.motivo('base') = largo, r::text;

  perform pg_temp.antes('base');
  -- Beto lo cambia antes: a Ana se le avisa cómo quedó, y nada suyo se guarda.
  perform pg_temp.soy('beto');
  otro := pg_temp.hoy('base', 'sigue_igual', 'lo cambió Beto', largo);
  perform pg_temp.soy('ana');
  r := pg_temp.niega('base', 'mejoro', 'lo de Ana', largo);
  assert r ->> 'codigo' = 'PT409' and r ->> 'pista' = 'dato_cambio' and r ->> 'mensaje' like '%lo cambió Beto%', r::text;
  assert (select count(*) = 1 from public.pendiente_actualizaciones where estancia_id = pg_temp.e('base') and anulada_en is null), 'nada a medias';
  -- Ana ya lo vio y lo cambia; Beto quiere deshacer lo suyo: el de Ana se queda y a Beto se le dice.
  perform pg_temp.hoy('base', 'mejoro', 'lo de Ana', 'Por petición del médico de base: lo cambió Beto');
  perform pg_temp.soy('beto');
  r := pg_temp.falla(format('select app.fn_anular_actualizacion(%L)', otro));
  assert r ->> 'codigo' = 'PT409' and r ->> 'mensaje' like 'No se deshizo%lo de Ana%', r::text;
  assert pg_temp.motivo('base') = 'Por petición del médico de base: lo de Ana', pg_temp.motivo('base');
end $$;

-- Manejo conjunto: se corrige el motivo de la marca y la frase del estado; el servicio no cambia.
do $$
declare
  v uuid;
  r jsonb;
begin
  perform pg_temp.soy('ana');
  perform pg_temp.ingresa('conjunto', 4, 'Manejo médico');
  perform app.fn_manejo_conjunto(pg_temp.e('conjunto'), 'Medicina Interna', 'Descontrol de azúcar');
  v := pg_temp.hoy('conjunto', 'sigue_igual', 'Ajuste de insulina', 'Medicina Interna: Descontrol de azúcar');
  assert pg_temp.marca('conjunto') = 'Medicina Interna: Ajuste de insulina', pg_temp.marca('conjunto');
  assert pg_temp.motivo('conjunto') = 'Manejo conjunto con Medicina Interna: Ajuste de insulina', pg_temp.motivo('conjunto');
  r := pg_temp.niega('conjunto', 'mejoro', 'Otro', 'Medicina Interna: Descontrol de azúcar');
  assert r ->> 'codigo' = 'PT409', r::text;
  perform app.fn_anular_actualizacion(v);
  assert pg_temp.marca('conjunto') = 'Medicina Interna: Descontrol de azúcar', pg_temp.marca('conjunto');
  assert pg_temp.motivo('conjunto') = 'Manejo conjunto con Medicina Interna: Descontrol de azúcar', pg_temp.motivo('conjunto');
  -- «Ya puede irse»: el estado lleva su motivo de siempre y la marca, el corregido.
  v := pg_temp.hoy('conjunto', 'puede_irse', 'Ya controlado', 'Medicina Interna: Descontrol de azúcar');
  assert pg_temp.marca('conjunto') = 'Medicina Interna: Ya controlado' and pg_temp.motivo('conjunto') = 'Ya puede irse (actualización diaria)', pg_temp.motivo('conjunto');
  perform app.fn_anular_actualizacion(v);
  assert pg_temp.marca('conjunto') = 'Medicina Interna: Descontrol de azúcar'
     and pg_temp.motivo('conjunto') = 'Manejo conjunto con Medicina Interna: Descontrol de azúcar', pg_temp.motivo('conjunto');
  -- Lo escrito se guarda tal cual, con sus mayúsculas; también donde la frase se guardó con la inicial en minúscula (0556).
  update public.estancias set estado_motivo = 'Manejo conjunto con Medicina Interna: descontrol de azúcar' where id = pg_temp.e('conjunto');
  v := pg_temp.hoy('conjunto', 'sigue_igual', 'TEP; pH bajo', 'Medicina Interna: Descontrol de azúcar');
  assert pg_temp.marca('conjunto') = 'Medicina Interna: TEP; pH bajo' and pg_temp.motivo('conjunto') = 'Manejo conjunto con Medicina Interna: TEP; pH bajo', pg_temp.motivo('conjunto');
  perform app.fn_anular_actualizacion(v);
  -- La marca puede ir sin motivo.
  perform pg_temp.hoy('conjunto', 'sigue_igual', '', 'Medicina Interna: Descontrol de azúcar');
  assert pg_temp.marca('conjunto') = 'Medicina Interna: —' and pg_temp.motivo('conjunto') = 'Manejo conjunto con Medicina Interna', pg_temp.motivo('conjunto');
  -- Lo demás de la marca sigue fijo.
  assert pg_temp.falla(format('update public.manejos_conjuntos set servicio_conjunto = ''Otro'' where estancia_id = %L', pg_temp.e('conjunto')))
    ->> 'codigo' = 'P0001';
end $$;

-- La misma clave (se perdió la respuesta y se vuelve a tocar): «ya estaba» solo si se manda lo mismo y sigue como quedó.
do $$
declare
  v uuid;
  r jsonb;
  c uuid := pg_temp.k('clave-repite');
  otro text;
begin
  perform pg_temp.soy('ana');
  perform pg_temp.ingresa('repite', 5, 'Manejo médico');
  v := pg_temp.hoy('repite', 'sigue_igual', 'primero', 'Manejo médico', c);
  assert pg_temp.hoy('repite', 'sigue_igual', 'primero', 'Manejo médico', c) = v, 'lo mismo: ya estaba';
  foreach otro in array array[
    $q$select pg_temp.hoy('repite', 'sigue_igual', 'segundo', 'Manejo médico', %L)$q$,
    $q$select pg_temp.hoy('repite', 'sigue_igual', null, null, %L)$q$,
    $q$select pg_temp.hoy('repite', 'mejoro', 'primero', 'Manejo médico', %L)$q$,
    $q$select app.fn_actualizacion_diaria(pg_temp.e('repite'), 'sigue_igual', 'afebril', %L, 'embudo', 'primero', 'Manejo médico')$q$,
    $q$select app.fn_actualizacion_diaria(pg_temp.e('igual'), 'sigue_igual', null, %L, 'embudo', 'primero', 'Manejo médico')$q$] loop
    r := pg_temp.falla(format(otro, c));
    assert r ->> 'codigo' = 'PT409' and r ->> 'pista' = 'dato_cambio' and r ->> 'mensaje' like 'Lo que tocaste antes sí se guardó%', otro || r::text;
  end loop;
  r := pg_temp.falla(format($q$select pg_temp.hoy('repite', 'sigue_igual', 'segundo', 'Manejo médico', %L)$q$, c));
  assert (r ->> 'detalle')::jsonb = '{"datos": [{"dato": "motivo", "ahora": "primero"}]}', r::text;
  assert pg_temp.motivo('repite') = 'primero', 'nada a medias';
  -- Con lo que el aviso enseñó y otra clave, entra.
  perform pg_temp.hoy('repite', 'sigue_igual', 'segundo', 'primero', pg_temp.k('clave-otra'));
  assert pg_temp.motivo('repite') = 'segundo', pg_temp.motivo('repite');
  -- Lo mismo, pero lo suyo ya no está: se dice.
  r := pg_temp.falla(format($q$select pg_temp.hoy('repite', 'sigue_igual', 'primero', 'Manejo médico', %L)$q$, c));
  assert r ->> 'codigo' = 'PT409' and r ->> 'mensaje' like 'Este paciente cambió%segundo%', r::text;
  -- También si se deshizo.
  v := pg_temp.hoy('repite', 'mejoro', null, null, pg_temp.k('clave-anulada'));
  perform app.fn_anular_actualizacion(v);
  r := pg_temp.falla(format($q$select pg_temp.hoy('repite', 'mejoro', null, null, %L)$q$, pg_temp.k('clave-anulada')));
  assert r ->> 'codigo' = 'PT409', r::text;
end $$;

-- «Deshacer» no pierde el motivo que otra persona corrigió después.
do $$
declare
  v uuid;
  r jsonb;
begin
  perform pg_temp.soy('ana');
  perform pg_temp.ingresa('deshace', 6, 'Manejo médico');
  v := pg_temp.hoy('deshace', 'puede_irse');
  perform pg_temp.soy('beto');
  perform pg_temp.hoy('deshace', 'sigue_igual', 'lo de Beto', 'Ya puede irse (actualización diaria)');
  perform pg_temp.soy('ana');
  r := pg_temp.falla(format('select app.fn_anular_actualizacion(%L)', v));
  assert r ->> 'codigo' = 'PT409' and r ->> 'mensaje' like 'No se deshizo%lo de Beto%', r::text;
  assert (select estado = 'listo_para_alta' and estado_motivo = 'lo de Beto' from public.estancias where id = pg_temp.e('deshace')), pg_temp.motivo('deshace');
  assert (select anulada_en is null from public.pendiente_actualizaciones where id = v), 'nada a medias';
  -- En manejo conjunto, el motivo de la marca.
  perform pg_temp.ingresa('deshace2', 7, 'Manejo médico');
  perform app.fn_manejo_conjunto(pg_temp.e('deshace2'), 'Medicina Interna', 'Descontrol de azúcar');
  v := pg_temp.hoy('deshace2', 'puede_irse');
  perform pg_temp.soy('beto');
  perform pg_temp.hoy('deshace2', 'sigue_igual', 'lo de Beto', 'Medicina Interna: Descontrol de azúcar');
  perform pg_temp.soy('ana');
  r := pg_temp.falla(format('select app.fn_anular_actualizacion(%L)', v));
  assert r ->> 'codigo' = 'PT409' and r ->> 'mensaje' like 'No se deshizo%Medicina Interna: lo de Beto%', r::text;
  assert pg_temp.marca('deshace2') = 'Medicina Interna: lo de Beto', pg_temp.marca('deshace2');
end $$;

-- La vecina (el otro servicio del hospital y el otro hospital) no lo ve ni lo toca, con la misma clave o sin ella.
do $$
declare
  n text;
  antes text := pg_temp.motivo('base');
  a uuid := (select id from public.pendiente_actualizaciones where estancia_id = pg_temp.e('base') order by secuencia desc limit 1);
begin
  foreach n in array array['dora', 'carla'] loop
    perform pg_temp.soy(n);
    assert pg_temp.niega('base', 'sigue_igual', 'de la vecina', antes) ->> 'codigo' = 'P0002', n;
    assert pg_temp.falla(format('select app.fn_ya_en_condiciones(%L, null, null, ''x'', %L)', pg_temp.e('base'), antes)) ->> 'codigo' = 'P0002', n;
    assert pg_temp.falla(format('select app.fn_anular_actualizacion(%L)', a)) ->> 'codigo' = 'P0002', n;
    perform pg_temp.ingresa(n, 10 + length(n), 'Manejo médico');
    perform pg_temp.hoy(n, 'sigue_igual', 'El de ' || n, 'Manejo médico', pg_temp.k('clave'));
    assert pg_temp.motivo(n) = 'El de ' || n, pg_temp.motivo(n);
    set local role authenticated;
    assert (select count(*) = 1 from public.pendiente_actualizaciones where motivo_de is not null), 'solo ve la suya: ' || n;
    reset role;
  end loop;
  assert pg_temp.motivo('base') = antes, 'lo de Ana no cambió';
end $$;

-- «Ya está en condiciones de revalorar» en los dos hospitales y en el otro servicio, con la misma clave: cada quien cierra
-- solo la espera de su paciente, sin motivo o con el motivo corregido, y se deshace igual.
create temp table hilo (n text primary key, m uuid);
create function pg_temp.espera(p text) returns boolean language sql as
  $$ select count(*) = 1 from public.pendientes where estancia_id = pg_temp.e(p) and tipo = 'en_condiciones' and estado = 'abierto' $$;
create function pg_temp.fase(p text) returns text language sql as
  $$ select x ->> 'fase' from jsonb_array_elements(app.hilos_de_valoracion() -> 'nodos') x
      where x ->> 'pendiente_id' = (select m::text from hilo where n = p) $$;
do $$
declare
  quienes text[] := array['ana', 'dora', 'carla'];
  q text;
  otra text;
  r jsonb;
  hechas text[] := '{}';
begin
  foreach q in array quienes loop
    perform pg_temp.soy(q);
    perform pg_temp.ingresa('v-' || q, 30 + array_position(quienes, q), 'Manejo médico');
    insert into hilo select 'v-' || q, (app.crear_pendiente_manual(pg_temp.e('v-' || q), 'vpo', null, '{}'::jsonb)).id;
    perform app.fn_pendiente_solicitar((select m from hilo where n = 'v-' || q));
    perform app.fn_valoracion_no_apta((select m from hilo where n = 'v-' || q), 'Descontrol de azúcar', 'revalora',
      p_pedidos => '[{"que":"esperar"}]');
    assert pg_temp.espera('v-' || q) and pg_temp.fase('v-' || q) = 'espera', q || ': ' || pg_temp.fase('v-' || q);
  end loop;
  foreach q in array quienes loop
    perform pg_temp.soy(q);
    r := app.fn_ya_en_condiciones(pg_temp.e('v-' || q), null, pg_temp.k('condiciones'));
    assert r ->> 'cerrados' = '1' and r ->> 'repetida' = 'false' and pg_temp.fase('v-' || q) = 'revalorar', q || ': ' || r::text;
    assert pg_temp.motivo('v-' || q) = 'Manejo médico', pg_temp.motivo('v-' || q);
    assert app.fn_ya_en_condiciones(pg_temp.e('v-' || q), null, pg_temp.k('condiciones')) ->> 'actualizacion_id' = r ->> 'actualizacion_id', 'repetida: ' || q;
    -- Con la misma clave, otro motivo, otra nota u otra opción no contestan «ya estaba».
    assert pg_temp.falla(format('select app.fn_ya_en_condiciones(%L, null, %L, ''otro'', ''Manejo médico'')', pg_temp.e('v-' || q), pg_temp.k('condiciones')))
      ->> 'codigo' = 'PT409', 'otro motivo: ' || q;
    assert pg_temp.falla(format('select app.fn_ya_en_condiciones(%L, ''afebril'', %L)', pg_temp.e('v-' || q), pg_temp.k('condiciones')))
      ->> 'codigo' = 'PT409', 'otra nota: ' || q;
    assert pg_temp.falla(format('select app.fn_actualizacion_diaria(%L, ''mejoro'', ''Ya está en condiciones de revalorar'', %L)',
      pg_temp.e('v-' || q), pg_temp.k('condiciones'))) ->> 'codigo' = 'PT409', 'otra opción: ' || q;
    assert pg_temp.falla(format('select app.fn_ya_en_condiciones(%L)', pg_temp.e('v-' || q))) ->> 'codigo' = 'P0001', 'ya no espera: ' || q;
    hechas := hechas || q;
    foreach otra in array quienes loop
      assert pg_temp.espera('v-' || otra) = (otra <> all (hechas)), q || ' movió lo de ' || otra;
    end loop;
    assert app.fn_deshacer_en_condiciones((r ->> 'actualizacion_id')::uuid) ->> 'reabiertos' = '1' and pg_temp.fase('v-' || q) = 'espera', q;
    r := app.fn_ya_en_condiciones(pg_temp.e('v-' || q), p_motivo => 'Compensado ' || q, p_motivo_visto => 'Manejo médico');
    assert r ->> 'cerrados' = '1' and pg_temp.fase('v-' || q) = 'revalorar' and pg_temp.motivo('v-' || q) = 'Compensado ' || q, q || ': ' || r::text;
  end loop;
end $$;
rollback;
