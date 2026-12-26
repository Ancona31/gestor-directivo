-- 1386 · Completar con el círculo: «Deshacer» de completar, asignar, tomar una foto o capturar laboratorios regresa solo
-- lo propio. Cada cambio es una fila nueva en cadena. Con el interruptor encendido y apagado. Dos hospitales y otro
-- servicio del mismo hospital: la vecina no ve ni toca nada. Lo que pasa a la vez está en 1386_completar_a_la_vez.sh.
-- Todo inventado.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1386-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true) $$;
create function pg_temp.falla(q text) returns jsonb language plpgsql as $$
declare s text; h text; d text; m text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, d = pg_exception_detail, m = message_text;
  return jsonb_build_object('codigo', s, 'pista', h, 'mensaje', m, 'detalle', case when d like '{%' then d::jsonb end);
end $$;

-- ua: Ortopedia (Ana y Beto) y Cirugía (Dora). ub: Ortopedia (Carla).
insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Ortopedia', 'g1346-a'), (pg_temp.k('sd'), pg_temp.k('ua'), 'Cirugía', 'g1346-d'),
  (pg_temp.k('sb'), pg_temp.k('ub'), 'Ortopedia', 'g1346-b');
insert into public.configuracion_servicio (servicio_id, unidad_id)
  select id, unidad_id from public.servicios where clave like 'g1346-%';
create temp table gente (n text, u text, s text, t text default 'residente');
insert into gente values ('ana', 'ua', 'sa'), ('beto', 'ua', 'sa'), ('dora', 'ua', 'sd'), ('carla', 'ub', 'sb');
insert into gente values ('dina', 'ua', 'sd', 'medico_base'), ('ciro', 'ub', 'sb', 'medico_base');
insert into auth.users (id, is_anonymous) select pg_temp.k(n), true from gente;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.k('p-' || n), pg_temp.k(u), pg_temp.k(s), t::public.tipo_personal, initcap(n) || ' Ficticia' from gente;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select pg_temp.k('p-' || n), pg_temp.k(u), pg_temp.k(s), 'R2' from gente where t = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
  select pg_temp.k('p-' || n), pg_temp.k(u), pg_temp.k(s), '9913460' || row_number() over (order by n), 'matutino', 1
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
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', true), app.proteger_guardados(pg_temp.k('sb'), 'piso', true),
          app.proteger_guardados(pg_temp.k('sd'), 'piso', true);
end $$;
create temp table e (n text primary key, id uuid);
create temp table x (n text primary key, id uuid);
create function pg_temp.e(p text) returns uuid language sql as $$ select id from e where n = p $$;
create function pg_temp.x(p text) returns uuid language sql as $$ select id from x where n = p $$;
create function pg_temp.guarda(p text, v uuid) returns uuid language sql as
  $$ insert into x values (p, v) on conflict (n) do update set id = excluded.id returning id $$;
create function pg_temp.ingresa(p text, i int) returns void language sql as $$
  insert into e select p, (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio ' || p, 'urgencias',
    p_nss => '94110000' || to_char(i, 'FM00'), p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false) ->> 'estancia_id')::uuid $$;
create function pg_temp.pide(p text, t public.tipo_pendiente, texto text, datos jsonb default '{}') returns uuid
language sql as $$ select pg_temp.guarda(coalesce(texto, t::text), (app.fn_crear_pendiente(pg_temp.e(p), t, texto, datos)).id) $$;
-- Una foto guardada y confirmada en un pendiente; devuelve su archivo.
create function pg_temp.foto(p text, pendiente uuid) returns uuid language plpgsql as $$
declare
  v uuid := (app.fn_reservar_adjunto(pg_temp.e(p), 'documento', 'application/pdf', 50000, p_titulo => 'Evidencia',
                                     p_paginas => 1, p_pendiente => pendiente) ->> 'archivo_id')::uuid;
begin
  insert into storage.objects (bucket_id, name, metadata)
    select a.bucket, a.ruta, jsonb_build_object('size', a.bytes, 'mimetype', a.mime) from public.archivos a where a.id = v;
  perform app.fn_confirmar_archivo(v, sha256(convert_to(v::text, 'UTF8')));
  return v;
end $$;
create function pg_temp.sigue(p uuid) returns public.pendientes language sql as
  $$ select app.pendiente_siguiente(y) from public.pendientes y where y.id = p $$;
create function pg_temp.en_lista(p uuid) returns jsonb language sql as
  $$ select z from jsonb_array_elements(app.pendientes_del_servicio() -> 'pedidos') z where z ->> 'id' = p::text $$;

select pg_temp.soy('carla'), pg_temp.ingresa('vecino', 1);
select pg_temp.soy('dora'), pg_temp.ingresa('otro', 2);
select pg_temp.soy('ana'), pg_temp.ingresa('uno', 3);

-- Cada vuelta en su propia sentencia: la base reconoce lo que cierra una captura por la hora de la sentencia.
create function pg_temp.probar(protege boolean) returns void language plpgsql as $$
declare
  r jsonb;
  v uuid;
  f uuid;
  s public.pendientes;
  quien text;
begin
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', protege);
  perform pg_temp.soy('ana');

  -- ── Completar, y la cadena ──────────────────────────────────────────────────
  v := pg_temp.pide('uno', 'otro', 'Avisar al familiar ' || protege);
  perform app.fn_resolver_pendiente(v);
  assert (select estado = 'resuelto' and cerrado_por = pg_temp.k('p-ana') from public.pendientes where id = v);
  perform pg_temp.soy('beto');
  r := pg_temp.falla(format('select app.fn_resolver_pendiente(%L)', v));
  assert r ->> 'pista' = 'ya_cerrado' and r #>> '{detalle,por,nombre}' = 'Ana Ficticia', r::text;
  r := pg_temp.falla(format('select app.fn_deshacer_pendiente(%L)', v));
  assert r ->> 'codigo' = '42501', r::text;
  perform pg_temp.soy('ana');
  perform app.fn_deshacer_pendiente(v, gen_random_uuid());
  s := pg_temp.sigue(v);
  assert s.estado = 'abierto' and s.anterior_id = v, 'deshacer agrega una fila que sigue a la cerrada';
  assert (select estado = 'resuelto' from public.pendientes where id = v), 'un pendiente cerrado no se reabre';
  r := pg_temp.falla(format('update public.pendientes set estado = %L, cerrado_en = null, cerrado_por = null, cierre_decision = null, cierre_nota = null where id = %L', 'abierto', v));
  assert r ->> 'mensaje' = 'Un pendiente cerrado no se reabre', r::text;
  perform app.fn_resolver_pendiente(s.id);
  r := pg_temp.falla(format('select app.fn_deshacer_pendiente(%L, gen_random_uuid())', v));
  assert r ->> 'pista' = 'ya_cerrado', 'un «Deshacer» viejo no reabre lo que se volvió a cerrar';

  -- ── Con foto ────────────────────────────────────────────────────────────────
  v := pg_temp.pide('uno', 'otro', 'Cambiar férula ' || protege, '{"escrito": true, "exige_foto": true}');
  r := pg_temp.falla(format('select app.fn_resolver_pendiente(%L)', v));
  assert r ->> 'pista' = 'falta_foto', r::text;
  assert (pg_temp.en_lista(v) ->> 'fotos')::int = 0;
  f := pg_temp.foto('uno', v);
  assert (pg_temp.en_lista(v) ->> 'fotos')::int = 1 and jsonb_array_length(app.fotos_del_pendiente(v)) = 1;
  perform pg_temp.soy('beto');
  r := pg_temp.falla(format('select app.fn_deshacer_foto(%L)', f));
  assert r ->> 'codigo' = '42501', 'la foto de Ana no la deshace Beto';
  foreach quien in array array['dora', 'dina', 'carla', 'ciro'] loop
    perform pg_temp.soy(quien);
    assert app.fotos_del_pendiente(v) = '[]', quien || ' no ve las fotos de otro servicio';
    assert pg_temp.falla(format('select app.fn_deshacer_foto(%L)', f)) ->> 'codigo' = 'P0002', quien;
    assert pg_temp.falla(format('select app.fn_deshacer_pendiente(%L)', v)) ->> 'codigo' = 'P0002', quien;
    assert pg_temp.falla(format('select app.fn_deshacer_asignacion(%L, null)', v)) ->> 'codigo'
             = case when quien in ('dina', 'ciro') then 'P0002' else '42501' end, quien;
  end loop;
  perform pg_temp.soy('ana');
  perform app.fn_deshacer_foto(f);
  assert (select anulado_en is not null and anulado_motivo = 'Se deshizo al guardarla' from public.archivos where id = f),
    'se anula, no se borra';
  assert (select count(*) from auditoria.cambios where registro_id = f and operacion = 'U' and 'anulado_en' = any (campos)
             and personal_declarado_id = pg_temp.k('p-ana') and ocurrido_en is not null) = 1, 'queda quién la deshizo y cuándo';
  assert (app.fn_deshacer_foto(f) ->> 'repetido')::boolean, 'repetirlo contesta lo mismo';
  assert (pg_temp.en_lista(v) ->> 'fotos')::int = 0;
  f := pg_temp.foto('uno', v);
  perform pg_temp.soy('beto');
  perform app.fn_decidir_pendiente(v, 'hecho');
  perform pg_temp.soy('ana');
  assert pg_temp.falla(format('select app.fn_deshacer_foto(%L)', f)) ->> 'mensaje' like '%Beto Fictici_ ya lo completó con esta foto%',
    'tampoco si lo cerró otra persona con ella';
  perform pg_temp.soy('beto');
  perform app.fn_deshacer_pendiente(v);
  perform pg_temp.soy('ana');
  assert not (app.fn_deshacer_foto(f) ->> 'repetido')::boolean, 'reabierto, quien la tomó sí la deshace';
  v := (pg_temp.sigue(v)).id;
  assert pg_temp.falla(format('select app.fn_resolver_pendiente(%L)', v)) ->> 'pista' = 'falta_foto', 'y la vuelve a pedir';
  f := pg_temp.foto('uno', v);
  perform app.fn_decidir_pendiente(v, 'hecho');
  r := pg_temp.falla(format('select app.fn_deshacer_foto(%L)', f));
  assert r ->> 'mensaje' like '%ya quedó hecho con esta foto%', r::text;
  perform app.fn_deshacer_pendiente(v);
  s := pg_temp.sigue(v);
  assert (pg_temp.en_lista(s.id) ->> 'fotos')::int = 1 and jsonb_array_length(app.fotos_del_pendiente(s.id)) = 1,
    'al deshacer, la foto sigue y ya no se pide otra';
  perform app.fn_resolver_pendiente(s.id);

  -- ── Laboratorios ────────────────────────────────────────────────────────────
  v := pg_temp.pide('uno', 'actualizar_labs', null);
  f := pg_temp.pide('uno', 'lab_especial', 'Hb y creatinina ' || protege, '{"escrito": true, "estudios": ["hb", "tsh"]}');
  perform app.fn_pendiente_solicitar(f);
  r := app.fn_capturar_bateria(pg_temp.e('uno'), now(), gen_random_uuid(), '{"hb": 6.5}', p_pendiente => v);
  assert (select estado = 'resuelto' from public.pendientes where id = v);
  assert (select datos -> 'capturados' ? 'hb' from public.pendientes where id = f);
  assert exists (select from public.pendientes where estancia_id = pg_temp.e('uno') and estado = 'abierto' and datos ? 'lab_grave');
  perform pg_temp.soy('beto');
  assert pg_temp.falla(format('select app.fn_deshacer_bateria(%L)', r ->> 'bateria_id')) ->> 'codigo' = '42501';
  perform pg_temp.soy('dora');
  assert pg_temp.falla(format('select app.fn_deshacer_bateria(%L)', r ->> 'bateria_id')) ->> 'codigo' = 'P0002';
  perform pg_temp.soy('carla');
  assert pg_temp.falla(format('select app.fn_deshacer_bateria(%L)', r ->> 'bateria_id')) ->> 'codigo' = 'P0002';
  perform pg_temp.soy('ana');
  r := app.fn_deshacer_bateria((r ->> 'bateria_id')::uuid);
  assert jsonb_array_length(r -> 'reabiertos') = 1 and (pg_temp.sigue(v)).estado = 'abierto', r::text;
  assert (select hb_ultima is null from public.estancias where id = pg_temp.e('uno')), 'la Hb vuelve a la de antes';
  assert (select not datos ? 'capturados' from public.pendientes where id = f), 'ese número ya no cuenta';
  assert not exists (select from public.pendientes where estancia_id = pg_temp.e('uno') and estado = 'abierto' and datos ? 'lab_grave'),
    'se va el «Corregir …» que nació con él';
  perform app.fn_decidir_pendiente((pg_temp.sigue(v)).id, 'no_aplica', 'De prueba');
  perform app.fn_decidir_pendiente(f, 'no_aplica', 'De prueba');
end $$;
select pg_temp.probar(true);
select pg_temp.probar(false);

-- ── Pasados 10 minutos ──────────────────────────────────────────────────────────
do $$
declare
  v uuid;
  f uuid;
begin
  v := pg_temp.pide('uno', 'otro', 'De hace rato');
  f := pg_temp.foto('uno', v);
  set local session_replication_role = replica;
  update public.archivos set subido_en = now() - interval '11 minutes' where id = f;
  set local session_replication_role = origin;
  assert pg_temp.falla(format('select app.fn_deshacer_foto(%L)', f)) ->> 'mensaje' like 'Ya pasó el tiempo%';
end $$;

-- ── La clave de una actualización diaria vale dentro de su servicio ──────────────────────────────────────────────
do $$
declare
  r jsonb;
  n text;
  v_dia jsonb;
  v_regreso jsonb;
begin
  foreach n in array array['ana', 'dora', 'carla'] loop
    perform pg_temp.soy(n);
    perform pg_temp.ingresa('sigue ' || n, 40 + length(n));
    perform app.fn_manejo_conjunto(pg_temp.e('sigue ' || n), 'Cardiología', 'Arritmia');
    -- La misma clave en cada servicio: cada quien guarda lo suyo.
    r := app.fn_actualizacion_diaria(pg_temp.e('sigue ' || n), 'mejoro', 'De ' || n, pg_temp.k('dia'));
    assert not (r ->> 'repetida')::boolean and r #>> '{actualizacion,texto}' = 'De ' || n, n || r::text;
    -- Repetirla en el mismo servicio devuelve lo ya guardado.
    v_dia := app.fn_actualizacion_diaria(pg_temp.e('sigue ' || n), 'mejoro', 'De ' || n, pg_temp.k('dia'));
    assert (v_dia ->> 'repetida')::boolean and v_dia -> 'actualizacion' = r -> 'actualizacion', n || v_dia::text;
    r := app.fn_regresa_ortopedia(pg_temp.e('sigue ' || n), '40' || length(n), false, 'Ya estable', pg_temp.k('regreso'));
    assert not (r ->> 'repetida')::boolean, n || r::text;
    v_regreso := app.fn_regresa_ortopedia(pg_temp.e('sigue ' || n), '40' || length(n), false, 'Ya estable', pg_temp.k('regreso'));
    assert (v_regreso ->> 'repetida')::boolean and v_regreso ->> 'cambio_id' = r ->> 'cambio_id', n || v_regreso::text;
  end loop;
  assert (select count(*) = 6 and count(distinct u.servicio_id) = 3 from public.pendiente_actualizaciones u
           where u.clave_idempotencia in (pg_temp.k('dia'), pg_temp.k('regreso'))), 'una de cada una por servicio';
  -- La vecina no llega a lo de Ana con su clave.
  assert pg_temp.falla(format('select app.fn_actualizacion_diaria(%L, ''mejoro'', null, %L)', pg_temp.e('sigue ana'), pg_temp.k('dia')))
    ->> 'codigo' = 'P0002';
  assert pg_temp.falla(format('select app.fn_regresa_ortopedia(%L, null, true, null, %L)', pg_temp.e('sigue ana'), pg_temp.k('regreso')))
    ->> 'codigo' = 'P0002';
end $$;

rollback;
