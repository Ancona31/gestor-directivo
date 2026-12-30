-- Pedido 98 (Ángel, 26 dic: «Sí, propuesta 3»), lo VIEJO: lo cerrado como texto se ve en Laboratorios y lo pasa una
-- persona, estudio por estudio; pasarlo detiene igual que uno nuevo. Dos hospitales. Dos personas a la vez, en el .sh.
-- Sin hora fija. Todo inventado.
begin;
\ir lib/computadora_del_piso.sql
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
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text, tratante uuid) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '6 days', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true, p_medico_tratante_id => tratante) ->> 'estancia_id')::uuid
$$;

-- ── Datos: dos unidades; B con cortes propios (transfusión 7, glucosa no operable 300) ──
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000009800a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000009800a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000009800b1', '00000000-0000-0000-0000-0000009800a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000009800b2', '00000000-0000-0000-0000-0000009800a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000009800b1', '00000000-0000-0000-0000-0000009800a1', 40, '{}'),
  ('00000000-0000-0000-0000-0000009800b2', '00000000-0000-0000-0000-0000009800a2', 40,
   '{"censo": {"hb_transfusion": 7, "glucosa_no_operable": 300}}');
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000009800f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000009800d' || n)::uuid, true from unnest(array[1, 3, 8, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000009800e1', '00000000-0000-0000-0000-0000009800a1',
   '00000000-0000-0000-0000-0000009800b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000009800f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000009800c1', '00000000-0000-0000-0000-0000009800a1', '00000000-0000-0000-0000-0000009800b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000009800c3', '00000000-0000-0000-0000-0000009800a1', '00000000-0000-0000-0000-0000009800b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000009800c8', '00000000-0000-0000-0000-0000009800a2', '00000000-0000-0000-0000-0000009800b2', 'medico_base', 'Dr. Base Vecino'),
  ('00000000-0000-0000-0000-0000009800c9', '00000000-0000-0000-0000-0000009800a2', '00000000-0000-0000-0000-0000009800b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000009800c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9913950' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000009800c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000009800b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000009800b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000009800d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-0000009800d' || n)::uuid, null, null)).id
  from unnest(array[8, 9]) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
create or replace function pg_temp.corregir(est uuid) returns text
language sql as $$
  select coalesce(string_agg(descripcion, ', ' order by descripcion), 'nada') from public.pendientes
   where estancia_id = est and estado = 'abierto' and descripcion like 'Corregir%'
$$;
create or replace function pg_temp.motivos(est uuid) returns text[]
language sql as $$
  select array(select m ->> 'clave' from public.estancias e,
                      jsonb_array_elements(app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) -> 'motivos') m where e.id = est)
$$;
create or replace function pg_temp.entra(n int, persona int) returns void
language plpgsql as $$
begin
  perform pg_temp.como(('00000000-0000-0000-0000-0000009800d' || n)::uuid);
  perform pg_temp.entrar_al_piso(('00000000-0000-0000-0000-0000009800c' || persona)::uuid);
end $$;
grant execute on all functions in schema pg_temp to public;
-- Un «Laboratorio» como se cerraba antes del pedido 98: solo su texto. `hace` días.
create or replace function pg_temp.viejo(est uuid, que text, nota text, hace int default 2, dats jsonb default '{"escrito": true}') returns uuid
language plpgsql security definer as $$
declare p uuid;
begin
  p := (app.fn_crear_pendiente(est, 'lab_especial', que, '{"escrito": true}', gen_random_uuid())).id;
  set local session_replication_role = replica;
  update public.pendientes set datos = dats, estado = 'resuelto', cierre_decision = 'hecho', cierre_nota = nota,
         creado_en = now() - make_interval(days => hace), proceso_desde = now() - make_interval(days => hace), nacio_en = now() - make_interval(days => hace),
         cerrado_en = now() - make_interval(days => hace), cerrado_por = creado_por where id = p;
  set local session_replication_role = origin;
  return p;
end $$;
-- Lo que se ve sin pasar: «parte, parte | parte».
create or replace function pg_temp.texto(est uuid) returns text
language sql as $$
  select coalesce(string_agg((select string_agg(t, ', ' order by o) from jsonb_array_elements_text(j -> 'partes') with ordinality y (t, o))
                             || case when (j ->> 'solo_foto')::boolean then ' (foto)' else '' end, ' | ' order by n), 'nada')
    from jsonb_array_elements(app.labs_en_texto(est)) with ordinality x (j, n)
$$;
-- `anotado`: cuál de las veces que se anotó; si no se dice, la del cierre.
create or replace function pg_temp.pasar(p uuid, fijos jsonb, otros jsonb default '[]', clave uuid default gen_random_uuid(),
                                         hace int default 2, anotado timestamptz default null) returns jsonb
language sql as $$
  select app.fn_pasar_a_laboratorios(p, coalesce(anotado, (select x.cerrado_en from public.pendientes x where x.id = p)),
                                     now() - make_interval(days => hace), clave, fijos, otros)
$$;
create or replace function pg_temp.falla(p uuid, fijos jsonb, otros jsonb default '[]', hace int default 2,
                                         clave uuid default gen_random_uuid(), anotado timestamptz default null) returns text
language sql as $$
  select pg_temp.error_de(format('select pg_temp.pasar(%L, %L, %L, %L, %s, %L)', p, fijos, otros, clave, hace, anotado))
$$;
create or replace function pg_temp.valen(b uuid) returns int
language sql as $$
  select ((select count(*) from public.laboratorios l where l.bateria_id = b and l.anulado_en is null)
          + (select count(*) from public.laboratorios_personalizados l where l.bateria_id = b and l.anulado_en is null))::int
$$;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Qué escribió la persona y qué puso la app ──────────────────────────────────
do $$
begin
  assert app.lab_texto_de_cierre('{}', 'Troponina 0.8 ng/mL') = 'Troponina 0.8 ng/mL';
  assert app.lab_texto_de_cierre('{}', 'Troponina 0.8 · Solo foto: no cuenta para los avisos') = 'Troponina 0.8';
  assert app.lab_texto_de_cierre('{}', 'Solo foto: no cuenta para los avisos') is null;
  assert app.lab_texto_de_cierre('{}', 'Resultados capturados') is null;
  assert app.lab_texto_de_cierre('{}', 'Al egreso: hecho') is null and app.lab_texto_de_cierre('{}', null) is null;
  assert app.lab_texto_de_cierre('{"estudios": ["hb"], "capturados": {"hb": {"valor": 8}}}',
                                 app.estudios_resumen('{"estudios": ["hb"], "capturados": {"hb": {"valor": 8}}}') || ' · CPK 300') = 'CPK 300',
         'lo que ya era laboratorio no se repite';
end $$;

set local role authenticated;
-- ── 1. Se ve lo escrito, separado; lo automático y lo deshecho, no ─────────────────────
do $$
declare e uuid; b uuid; j jsonb;
begin
  perform pg_temp.entra(1, 1);
  e := pg_temp.guardar('e', pg_temp.ingresar('Viejo', '9800000011', null));
  perform pg_temp.guardar('tropo', pg_temp.viejo(e, 'Troponina', 'Troponina 0.8 ng/mL', 2));
  perform pg_temp.guardar('varios', pg_temp.viejo(e, 'Labs de control', 'Glucosa 260 mg/dL, Hb 6.5, proBNP 1450 pg/mL', 3));
  perform pg_temp.viejo(e, 'Sodio', 'Resultados capturados', 4);
  j := app.labs_en_texto(e);
  assert pg_temp.texto(e) = 'Troponina 0.8 ng/mL | Glucosa 260 mg/dL, Hb 6.5, proBNP 1450 pg/mL', j::text;
  assert j #>> '{0,pendiente_id}' = pg_temp.k('tropo')::text and j #>> '{0,por}' = 'Res Uno Prueba'
         and (j #>> '{0,anotado_en}')::timestamptz = now() - interval '2 days', j::text;
  assert app.historico_laboratorios(e) -> 'en_texto' = j, 'la misma en el pase y el histórico';
  -- No cuenta para nada mientras no se pase.
  assert pg_temp.corregir(e) = 'nada', pg_temp.corregir(e);
  -- Lo que se agregó después, con su propia fecha.
  perform app.fn_agregar_resultado_pendiente(pg_temp.k('tropo'), 'CK-MB 12 U/L', gen_random_uuid());
  assert pg_temp.texto(e) like 'CK-MB 12 U/L | Troponina 0.8 ng/mL | Glucosa%', pg_temp.texto(e);
  -- Lo deshecho (sigue abierto como otro) no sale.
  b := (app.fn_crear_pendiente(e, 'lab_especial', 'Potasio', '{"escrito": true}', gen_random_uuid())).id;
  perform pg_temp.guardar('deshecho', b);
end $$;
reset role;
set local session_replication_role = replica;
update public.pendientes set estado = 'resuelto', cierre_decision = 'hecho', cierre_nota = 'Potasio 7', cerrado_en = now(), cerrado_por = creado_por
 where id = pg_temp.k('deshecho');
set local session_replication_role = origin;
set local role authenticated;
do $$
begin
  assert pg_temp.texto(pg_temp.k('e')) like '%Potasio 7%';
  perform app.fn_deshacer_pendiente(pg_temp.k('deshecho'), gen_random_uuid());
  assert pg_temp.texto(pg_temp.k('e')) not like '%Potasio%', pg_temp.texto(pg_temp.k('e'));
  assert pg_temp.falla(pg_temp.k('deshecho'), '{}', '[{"nombre": "Potasio", "valor": "7", "unidad": "mEq/L", "de": "Potasio 7"}]')
         like 'P0001:%se deshizo%';
end $$;

-- ── 2. Lo que no se acepta: nada a medias ───────────────────────────────────────────
do $$
declare e uuid := pg_temp.k('e'); v uuid := pg_temp.k('varios'); antes text := pg_temp.texto(pg_temp.k('e'));
begin
  assert pg_temp.falla(v, '{"glucosa": 260}', '[]', 3) like '22023:%de qué texto%';
  assert pg_temp.falla(v, '{"glucosa": 260, "hb": 6.5, "de": {"glucosa": "Glucosa 260 mg/dL"}}', '[]', 3) like '22023:%de qué texto%', 'uno sin su texto';
  assert pg_temp.falla(v, '{"glucosa": 260, "de": {"glucosa": "Glucosa 260 mg/dL", "hb": "Hb 6.5"}}', '[]', 3) like '22023: Falta el resultado de «Hb 6.5»%';
  assert pg_temp.falla(v, '{"glucosa": 260, "de": {"glucosa": "Glucosa 90"}}', '[]', 3) like '22023:%no es de este pendiente%';
  assert pg_temp.falla(v, '{"glucosa": 260, "de": {"glucosa": "Troponina 0.8 ng/mL"}}', '[]', 3) like '22023:%no es de este pendiente%', 'la de otro pendiente';
  assert pg_temp.falla(v, '{"glucosa": 260, "de": {"glucosa": "Glucosa 260 mg/dL"}}', '[]', 2) like '22023: Se anotó el %la toma no puede ser después%';
  assert pg_temp.falla(v, '{}', '[]', 3) like '22023:%';
  assert pg_temp.texto(e) = antes and not exists (select from public.laboratorios where estancia_id = e)
         and not exists (select from public.laboratorios_del_texto), 'no quedó nada a medias';
end $$;

-- ── 3. La troponina: tres toques; repetir no duplica ────────────────────────────────────
do $$
declare
  e uuid := pg_temp.k('e'); p uuid := pg_temp.k('tropo'); c uuid := gen_random_uuid(); r jsonb; r2 jsonb;
  o constant jsonb := '[{"nombre": "Troponina", "valor": "0.8", "unidad": "ng/mL", "de": "Troponina 0.8 ng/mL"}]';
  antes public.pendientes;
begin
  select * into antes from public.pendientes where id = p;
  r := pg_temp.pasar(p, '{}', o, c);
  assert pg_temp.texto(e) like 'CK-MB 12 U/L | Glucosa%', pg_temp.texto(e);
  assert (select (l.nombre, l.valor, l.unidad, l.tomado_en) = ('Troponina', '0.8', 'ng/mL', now() - interval '2 days')
            from public.laboratorios_personalizados l where l.id = (r #>> '{otros,0}')::uuid), 'como uno nuevo, con su día';
  assert (select x is not distinct from antes from public.pendientes x where x.id = p), 'el pendiente cerrado no cambia';
  r2 := pg_temp.pasar(p, '{}', o, c);
  assert (r2 ->> 'repetido')::boolean and r2 ->> 'bateria_id' = r ->> 'bateria_id', r2::text;
  assert (select count(*) from public.laboratorios_personalizados where estancia_id = e) = 1;
  assert (select count(*) from public.laboratorios_del_texto) = 1;
  assert pg_temp.falla(p, '{}', o) like 'P0001: Ya pasaste %', 'con otra clave tampoco';
  -- La clave no sirve para otro pendiente.
  assert pg_temp.falla(pg_temp.k('varios'), '{}', o, 3, c) = '22023: Esa clave ya se usó con otros datos';
  -- Ni la de otra captura, aunque sea del mismo paciente.
  c := gen_random_uuid();
  perform app.fn_capturar_bateria(e, now() - interval '3 days', c, '{"tsh": 2}');
  assert pg_temp.falla(pg_temp.k('varios'), '{"glucosa": 260, "de": {"glucosa": "Glucosa 260 mg/dL"}}', '[]', 3, c)
         = '22023: Esa clave ya se usó con otros datos';
  perform pg_temp.guardar('btropo', (r ->> 'bateria_id')::uuid);
end $$;

-- ── 4. Varios estudios: los confirmados entran y detienen; el otro se queda como texto; «Deshacer», exacto ──
do $$
declare e uuid := pg_temp.k('e'); v uuid := pg_temp.k('varios'); r jsonb; antes text;
begin
  antes := pg_temp.texto(e);
  assert not 'glucosa_alta' = any (pg_temp.motivos(e));
  r := pg_temp.pasar(v, '{"glucosa": 260, "hb": 6.5, "de": {"glucosa": "Glucosa 260 mg/dL", "hb": "Hb 6.5"}}', '[]', gen_random_uuid(), 3);
  assert pg_temp.texto(e) = 'CK-MB 12 U/L | proBNP 1450 pg/mL', pg_temp.texto(e);
  assert pg_temp.corregir(e) ~* 'glucosa 260' and pg_temp.corregir(e) ~* 'Hb 6.5', pg_temp.corregir(e);
  assert (select l.capturado_por = '00000000-0000-0000-0000-0000009800c1' and l.tomado_en = now() - interval '3 days'
            from public.laboratorios l where l.id = (r ->> 'laboratorio_id')::uuid);
  -- Lo mismo que uno nuevo: los motivos del protocolo son los de una captura igual.
  assert cardinality(pg_temp.motivos(e)) > 0, pg_temp.motivos(e)::text;
  perform app.fn_deshacer_bateria((r ->> 'bateria_id')::uuid);
  assert pg_temp.texto(e) = antes, 'deshacer regresa el texto: ' || pg_temp.texto(e);
  assert pg_temp.corregir(e) = 'nada', pg_temp.corregir(e);
  assert (select estado = 'resuelto' from public.pendientes where id = v), 'y el pendiente sigue cerrado';
  -- Y se puede volver a pasar.
  perform pg_temp.pasar(v, '{"glucosa": 260, "de": {"glucosa": "Glucosa 260 mg/dL"}}', '[]', gen_random_uuid(), 3);
  assert pg_temp.texto(e) = 'CK-MB 12 U/L | Hb 6.5, proBNP 1450 pg/mL', pg_temp.texto(e);
end $$;
-- Otra persona: ya pasada, se le dice quién. Si el laboratorio se anula, el texto vuelve a verse.
do $$
declare e uuid := pg_temp.k('e'); l uuid;
begin
  perform pg_temp.entra(3, 3);
  assert pg_temp.falla(pg_temp.k('varios'), '{"glucosa": 260, "de": {"glucosa": "Glucosa 260 mg/dL"}}', '[]', 3)
         ~ 'Res Uno Prueba.*ya pasó «Glucosa 260 mg/dL» a laboratorios', 'quién';
  assert pg_temp.error_de(format('select app.fn_deshacer_bateria(%L)', pg_temp.k('btropo'))) like '42501:%';
  perform pg_temp.entra(1, 1);
  select id into l from public.laboratorios_personalizados where estancia_id = e and nombre = 'Troponina';
  perform app.fn_anular_laboratorio_personalizado(l, 'Era de otro día');
  assert pg_temp.texto(e) like '%Troponina 0.8 ng/mL%', pg_temp.texto(e);
end $$;

-- ── 4b. Se perdió la respuesta: repetir no dice que quedó lo que no quedó ─────────────────────────
do $$
declare
  e uuid; p uuid; c uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); r jsonb; l uuid; m text;
  z text;
  de constant text := '"de": {"glucosa": "Glucosa 260", "hb": "Hb 6.5"}';
  uno constant jsonb := '{"glucosa": 260, "de": {"glucosa": "Glucosa 260"}}';
  tropo constant jsonb := '[{"nombre": "Troponina", "valor": "0.8", "unidad": "ng/mL", "de": "Troponina 0.8"}]';
begin
  perform pg_temp.entra(1, 1);
  select u.zona_horaria into z from public.unidades u where u.id = '00000000-0000-0000-0000-0000009800a1';
  e := pg_temp.guardar('e2', pg_temp.ingresar('Respuesta Perdida', '9800000013', null));
  p := pg_temp.guardar('perdida', pg_temp.viejo(e, 'Labs de control', 'Glucosa 260, Hb 6.5, Troponina 0.8', 3));
  r := pg_temp.pasar(p, uno, '[]', c, 3);
  -- Otros datos con la misma clave: se rechaza y no se guarda nada de lo nuevo.
  m := pg_temp.falla(p, ('{"glucosa": 268, "hb": 6.5, ' || de || '}')::jsonb, '[]', 3, c);
  assert m = '22023: Esa clave ya se usó con otros datos', m;
  assert pg_temp.falla(p, uno, '[]', 4, c) = m, 'otro día también son otros datos';
  -- Con otra clave, que es lo que manda la pantalla: dice cuál ya quedó y cómo seguir.
  m := pg_temp.falla(p, ('{"glucosa": 268, "hb": 6.5, ' || de || '}')::jsonb, '[]', 3);
  assert m = 'P0001: Ya pasaste «Glucosa 260» a laboratorios. Para guardar lo demás, quita su confirmación', m;
  assert pg_temp.falla(p, uno, '[]', 3) = 'P0001: Ya pasaste «Glucosa 260» a laboratorios. Revísalo ahí';
  assert pg_temp.texto(e) = 'Hb 6.5, Troponina 0.8' and pg_temp.valen((r ->> 'bateria_id')::uuid) = 1, pg_temp.texto(e);
  -- Lo mismo, a otra hora del mismo día: contesta igual.
  assert (app.fn_pasar_a_laboratorios(p, (select cerrado_en from public.pendientes where id = p),
            app.fecha_local(now() - interval '3 days', z)::timestamp at time zone z, c, uno) ->> 'repetido')::boolean;
  -- Se deshizo: la misma clave ya no contesta que está, y dice quién y cuándo.
  perform app.fn_deshacer_bateria((r ->> 'bateria_id')::uuid);
  assert pg_temp.falla(p, uno, '[]', 3, c) like 'PT409:%', pg_temp.falla(p, uno, '[]', 3, c);
  assert pg_temp.valen((r ->> 'bateria_id')::uuid) = 0 and pg_temp.texto(e) like 'Glucosa 260, %';
  -- Con otra clave entra de nuevo.
  perform pg_temp.pasar(p, uno, '[]', gen_random_uuid(), 3);
  -- Lo corrigió o lo anuló otra persona: tampoco.
  r := pg_temp.pasar(p, '{}', tropo, c2, 3);
  l := (r #>> '{otros,0}')::uuid;
  assert (pg_temp.pasar(p, '{}', tropo, c2, 3) ->> 'repetido')::boolean;
  perform pg_temp.entra(3, 3);
  perform app.fn_corregir_laboratorio_personalizado(l, 'Troponina', '0.9', 'ng/mL');
  perform pg_temp.entra(1, 1);
  assert pg_temp.falla(p, '{}', tropo, 3, c2) like 'PT409:%', 'ya no es lo que guardó';
  perform pg_temp.entra(3, 3);
  perform app.fn_anular_laboratorio_personalizado(l, 'Era de otro paciente');
  perform pg_temp.entra(1, 1);
  begin
    perform pg_temp.pasar(p, '{}', tropo, c2, 3);
    raise exception 'Debió fallar';
  exception when sqlstate 'PT409' then
    get stacked diagnostics m = pg_exception_detail;
    assert m::jsonb #>> '{por,nombre}' = 'Dra. Base Prueba' and m::jsonb ->> 'en' is not null, m;
  end;
end $$;

-- ── 4c. El mismo texto anotado dos veces son dos resultados ───────────────────────────────────
do $$
declare
  e uuid; p uuid; j jsonb; a1 timestamptz; a2 timestamptz;
  o constant jsonb := '[{"nombre": "Lactato", "valor": "2", "unidad": "mmol/L", "de": "Lactato 2"}]';
begin
  e := pg_temp.guardar('e3', pg_temp.ingresar('Dos Lactatos', '9800000014', null));
  p := pg_temp.viejo(e, 'Lactato', 'Lactato 2, lactato 2', 2);
  assert pg_temp.texto(e) = 'Lactato 2', 'dos veces en la misma nota es uno';
  perform app.fn_agregar_resultado_pendiente(p, 'Lactato 2', gen_random_uuid());
  j := app.labs_en_texto(e);
  assert pg_temp.texto(e) = 'Lactato 2 | Lactato 2', pg_temp.texto(e);
  a2 := (j #>> '{0,anotado_en}')::timestamptz; a1 := (j #>> '{1,anotado_en}')::timestamptz;
  assert a1 = now() - interval '2 days' and a2 > a1, j::text;
  -- El de hoy se pasa con su día; el de hace dos días sigue ahí y no admite una toma posterior.
  perform pg_temp.pasar(p, '{}', o, gen_random_uuid(), 0, a2);
  j := app.labs_en_texto(e);
  assert pg_temp.texto(e) = 'Lactato 2' and (j #>> '{0,anotado_en}')::timestamptz = a1, j::text;
  assert pg_temp.falla(p, '{}', o, 0, gen_random_uuid(), a1) like '22023: Se anotó el %';
  assert pg_temp.falla(p, '{}', o, 2, gen_random_uuid(), a1 - interval '1 hour') like '22023:%no es de este pendiente%';
  perform pg_temp.pasar(p, '{}', o, gen_random_uuid(), 2, a1);
  assert pg_temp.texto(e) = 'nada';
  assert (select count(*) from public.laboratorios_personalizados where estancia_id = e and anulado_en is null) = 2;
end $$;

-- ── 4d. La regla de la captura (1430): lo que tiene su renglón va ahí; lo que solo se parece se pregunta ──
do $$
declare
  e uuid := pg_temp.k('e3'); p uuid; antes int;
  otro constant text := '[{"nombre": "%s", "valor": "%s", "de": "%s"%s}]';
begin
  p := pg_temp.viejo(e, 'Labs', 'Glucemia 260, Hb pre 6.5', 2);
  select count(*) into antes from public.laboratorios_personalizados where estancia_id = e;
  assert pg_temp.falla(p, '{}', format(otro, 'Glucemia', '260', 'Glucemia 260', '')::jsonb) like '22023: Glucemia ya tiene su renglón%';
  assert pg_temp.falla(p, '{}', format(otro, 'Glucemia', '260', 'Glucemia 260', ', "confirmado": true')::jsonb)
         like '22023: Glucemia ya tiene su renglón%', 'ni confirmado';
  assert pg_temp.falla(p, '{}', format(otro, 'Hb pre', '6.5', 'Hb pre 6.5', '')::jsonb) like '22023: Di qué resultado es «Hb pre»%';
  assert pg_temp.texto(e) = 'Glucemia 260, Hb pre 6.5'
         and (select count(*) from public.laboratorios_personalizados where estancia_id = e) = antes, 'nada a medias';
  perform pg_temp.pasar(p, '{}', format(otro, 'Hb pre', '6.5', 'Hb pre 6.5', ', "confirmado": true')::jsonb);
  perform pg_temp.pasar(p, '{"glucosa": 260, "de": {"glucosa": "Glucemia 260"}}');
  assert pg_temp.texto(e) = 'nada', pg_temp.texto(e);
end $$;

-- ── 5. Solo foto: se avisa y se captura a mano ──────────────────────────────────────────
do $$
declare e uuid := pg_temp.k('e'); p uuid;
begin
  p := pg_temp.guardar('foto', (app.fn_crear_pendiente(e, 'lab_especial', 'Sodio, potasio', '{"escrito": true}', gen_random_uuid())).id);
  perform pg_temp.guardar('ffoto', (app.fn_reservar_adjunto(e, 'documento', 'application/pdf', 90000, p_titulo => 'Evidencia de prueba',
            p_paginas => 1, p_pendiente => p) ->> 'archivo_id')::uuid);
end $$;
reset role;
update public.archivos set subido_en = now(), sha256 = sha256(convert_to(id::text, 'UTF8')) where id = pg_temp.k('ffoto');
set local role authenticated;
do $$
declare e uuid := pg_temp.k('e'); p uuid := pg_temp.k('foto'); j jsonb;
begin
  perform app.fn_decidir_pendiente(p, 'hecho', null);
  -- Por su pendiente: hay otro anotado en el mismo instante y su orden no es fijo.
  select x into j from jsonb_array_elements(app.labs_en_texto(e)) x where x ->> 'pendiente_id' = p::text;
  assert (j ->> 'solo_foto')::boolean and j -> 'partes' = '["Sodio", "potasio"]' and jsonb_array_length(j -> 'fotos') = 1, j::text;
  perform pg_temp.pasar(p, '{}', '[{"nombre": "Sodio", "valor": "130", "unidad": "mEq/L", "de": "Sodio"}]', gen_random_uuid(), 0);
  select x into j from jsonb_array_elements(app.labs_en_texto(e)) x where x ->> 'pendiente_id' = p::text;
  assert j -> 'partes' = '["potasio"]', j::text;
end $$;

-- ── 6. El vecino no ve ni toca nada; sin sesión, menos ──────────────────────────────────
do $$
declare e uuid := pg_temp.k('e'); o constant jsonb := '[{"nombre": "Potasio", "valor": "5", "de": "potasio"}]'; v uuid; n int;
begin
  select count(*) into n from public.laboratorios_del_texto;
  assert n > 0;
  perform pg_temp.entra(9, 9);
  assert app.labs_en_texto(e) = '[]' and app.historico_laboratorios(e) is null;
  assert not exists (select from public.laboratorios_del_texto);
  assert pg_temp.falla(pg_temp.k('foto'), '{}', o) like 'P0002:%';
  -- Y lo suyo le funciona, sin mezclarse.
  v := pg_temp.guardar('v', pg_temp.ingresar('Vecino', '9800000012', null));
  perform pg_temp.guardar('pv', pg_temp.viejo(v, 'Glucosa', 'Glucosa 260', 1));
  perform pg_temp.pasar(pg_temp.k('pv'), '{"glucosa": 260, "de": {"glucosa": "Glucosa 260"}}', '[]', gen_random_uuid(), 1);
  assert pg_temp.texto(v) = 'nada' and (select count(*) from public.laboratorios_del_texto) = 1;
  assert (select t.servicio_id = app.servicio_id() from public.laboratorios_del_texto t);
  perform pg_temp.entra(1, 1);
  assert (select count(*) from public.laboratorios_del_texto) = n;
  assert pg_temp.error_de('insert into public.laboratorios_del_texto default values') like '42501:%';
end $$;

-- ── 7. Egresado: se ve, no se pasa ni nace nada ─────────────────────────────────────────
do $$
declare e uuid := pg_temp.k('e'); n int; antes text := pg_temp.texto(pg_temp.k('e'));
begin
  perform app.fn_egresar_censo(e, 'alta_voluntaria', 'propios_medios', null, 'no_aplican', '[]', null, now(), 'alta_voluntaria', gen_random_uuid());
  select count(*) into n from public.pendientes where estancia_id = e;
  assert pg_temp.texto(e) = antes and antes like '%Troponina%', pg_temp.texto(e);
  assert pg_temp.falla(pg_temp.k('tropo'), '{}', '[{"nombre": "Troponina", "valor": "0.8", "unidad": "ng/mL", "de": "Troponina 0.8 ng/mL"}]') ~ '^(P0|22)';
  assert (select count(*) from public.pendientes where estancia_id = e) = n;
end $$;
reset role;
do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.laboratorios_del_texto'::regclass);
  assert not has_table_privilege('anon', 'public.laboratorios_del_texto', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.laboratorios_del_texto', 'INSERT, UPDATE, DELETE');
  assert not has_function_privilege('anon', 'app.fn_pasar_a_laboratorios(uuid, timestamptz, timestamptz, uuid, jsonb, jsonb)', 'EXECUTE');
  assert pg_temp.error_de('update public.laboratorios_del_texto set parte = ''x''') like '%';
end $$;
rollback;
