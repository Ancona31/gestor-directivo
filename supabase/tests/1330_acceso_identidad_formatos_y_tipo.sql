-- 1330 · Identidad, catálogos de los formatos y tipo de hospital con la regla común: apagada, el formulario entero, como
-- antes; encendida, solo lo que cambió la persona, y «Deshacer» respeta lo de otra. El tipo devuelve la espera que retira.
-- Dos titulares en A (Ana y Luz), el suplente Beto; la vecina no ve ni toca.
begin;
\ir lib/acceso_dos_hospitales.sql
insert into auth.users (id, is_anonymous) values (pg_temp.k('c-luz'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('luz'), pg_temp.k('ua'), pg_temp.k('sa'), 'jefe', 'Luz Ficticia', pg_temp.k('c-luz'));
-- El formulario de identidad: renglones separados por «/», unidad, delegación y ciudad.
create function pg_temp.i(inst text, unidad text, delegacion text, ciudad text) returns jsonb language sql as $$
  select jsonb_build_object('instituciones', coalesce(to_jsonb(string_to_array(nullif(inst, ''), '/')), '[]'),
    'unidad', nullif(unidad, ''), 'delegacion', nullif(delegacion, ''), 'ciudad', nullif(ciudad, '')) $$;
create function pg_temp.queda() returns jsonb language sql as $$
  select r - 'unidad_registrada' - 'servicio' - 'logo' - 'logo_secundario' - 'version' - 'editable' from app.fn_identidad() r $$;
create function pg_temp.conf(s text) returns jsonb language sql as $$
  select pg_temp.fila('public.configuracion_servicio', format('x.servicio_id = %L', pg_temp.k(s))) -> 0 $$;
grant execute on all functions in schema pg_temp to public;

-- ── Juntar renglones, sin base ───────────────────────────────────────────────
do $$
declare t record;
begin
  for t in select * from (values
    -- visto, ahora, nuevo, queda
    ('A,B', 'A,B', 'B,A', 'B,A'),          -- nadie más lo tocó
    ('A', 'A,X', 'A,Y', 'A,X,Y'),          -- los dos agregan
    ('A,B', 'A,X', 'C,B', 'C,X'),          -- cada quien cambia el suyo
    ('A,B,C', 'B,C', 'A,B,D', 'B,D'),      -- otro quitó uno; el mío se cambia en su lugar
    ('A,B', 'A,B,X', 'B', 'B,X'),          -- quito uno y otro agregó
    ('A,B', 'B', 'B', 'B'),                -- los dos quitan el mismo
    ('A', 'X', 'X', 'X'),                  -- los dos ponen lo mismo
    ('A', 'X', 'Y', null),                 -- los dos cambian el mismo
    ('A,B', 'A,B,X', 'A,B,Y,Z', null),     -- no caben
    ('A,B', 'A,B,X', 'B,A', null)) v(visto, ahora, nuevo, queda)
  loop
    assert app.mezclar_renglones(string_to_array(t.visto, ','), string_to_array(t.ahora, ','), string_to_array(t.nuevo, ','), 3)
           is not distinct from string_to_array(t.queda, ','), t::text;
  end loop;
end $$;
set local role authenticated;

-- ── Identidad ────────────────────────────────────────────────────────────────
do $$
declare f jsonb; r jsonb; v integer; c constant uuid := gen_random_uuid();
begin
  -- Apagada: el formulario entero, con o sin lo visto.
  perform pg_temp.soy('ana');
  perform app.fn_configurar_identidad('{"instituciones": [" Instituto "], "unidad": "Hospital Uno", "ciudad": "Ciudad A"}');
  assert pg_temp.queda() = pg_temp.i('Instituto', 'Hospital Uno', '', 'Ciudad A'), pg_temp.queda()::text;
  perform pg_temp.soy('luz');
  perform app.fn_configurar_identidad(pg_temp.i('Instituto', 'Hospital Uno', 'Delegación L', ''), pg_temp.i('Instituto', 'Hospital Uno', '', ''));
  assert pg_temp.queda() = pg_temp.i('Instituto', 'Hospital Uno', 'Delegación L', ''), 'apagada: queda el último formulario';
  assert pg_temp.falla($q$select app.fn_configurar_identidad('{"ciudad": "X"}', '{"ciudad": null}')$q$) ->> 'pista' = 'falta_visto';

  perform pg_temp.proteger(true);
  -- Cada quien un dato y un renglón: quedan los cuatro. «Deshacer» de Ana solo quita lo suyo.
  perform pg_temp.soy('ana');
  perform app.fn_configurar_identidad(pg_temp.i('Instituto/Renglón A', 'Hospital Uno', 'Delegación L', 'Ciudad A'),
                                      pg_temp.i('Instituto', 'Hospital Uno', 'Delegación L', ''));
  perform pg_temp.soy('luz');
  r := app.fn_configurar_identidad(pg_temp.i('Instituto/Renglón L', 'Hospital Uno', 'Delegación Z', ''),
                                   pg_temp.i('Instituto', 'Hospital Uno', 'Delegación L', ''));
  assert pg_temp.queda() = pg_temp.i('Instituto/Renglón A/Renglón L', 'Hospital Uno', 'Delegación Z', 'Ciudad A'), r::text;
  assert r ->> 'ciudad' = 'Ciudad A', 'contesta como quedó';
  perform pg_temp.soy('ana');
  perform app.fn_configurar_identidad(pg_temp.i('Instituto', 'Hospital Uno', 'Delegación L', ''),
                                      pg_temp.i('Instituto/Renglón A', 'Hospital Uno', 'Delegación L', 'Ciudad A'));
  assert pg_temp.queda() = pg_temp.i('Instituto/Renglón L', 'Hospital Uno', 'Delegación Z', ''), pg_temp.queda()::text;
  -- El mismo dato choca con quién y cuándo, y no se guarda nada de lo suyo.
  f := pg_temp.falla(format('select app.fn_configurar_identidad(%L, %L)', pg_temp.i('Otro/Renglón L', 'Hospital Dos', 'Delegación A', ''),
                                                                         pg_temp.i('Instituto/Renglón L', 'Hospital Uno', 'Delegación L', '')));
  assert f ->> 'codigo' = 'PT409' and jsonb_array_length(f #> '{detalle,datos}') = 1 and f #>> '{detalle,datos,0,dato}' = 'delegacion'
     and f #>> '{detalle,datos,0,ahora}' = 'Delegación Z' and f #>> '{detalle,datos,0,por,nombre}' = 'Luz Ficticia'
     and f #>> '{detalle,datos,0,en}' is not null, f::text;
  f := pg_temp.falla(format('select app.fn_configurar_identidad(%L, %L)', pg_temp.i('Mío', '', '', ''), pg_temp.i('De antes', '', '', '')));
  assert f #> '{detalle,datos,0,ahora}' = '["Instituto", "Renglón L"]', f::text;
  assert pg_temp.queda() = pg_temp.i('Instituto/Renglón L', 'Hospital Uno', 'Delegación Z', '');
  -- Lo mismo que ya está no escribe. Vaciar un dato también se compara.
  v := (pg_temp.conf('sa') ->> 'version')::integer;
  perform app.fn_configurar_identidad(pg_temp.i('', '', 'Delegación Z', ''), pg_temp.i('', '', 'Delegación L', ''));
  assert (pg_temp.conf('sa') ->> 'version')::integer = v;
  assert pg_temp.falla(format('select app.fn_configurar_identidad(%L, %L)', pg_temp.i('', '', '', ''), pg_temp.i('', '', 'Delegación L', '')))
         ->> 'pista' = 'dato_cambio';
  -- Lo demás del membrete (los logos) no se toca.
  assert pg_temp.conf('sa') -> 'membrete' ? 'delegacion' and not pg_temp.conf('sa') -> 'membrete' ? 'ciudad';
  -- La clave: si ya no está lo suyo, choca (1385).
  perform app.fn_configurar_identidad(pg_temp.i('', 'Uno', '', ''), pg_temp.i('', 'Hospital Uno', '', ''), c);
  perform app.fn_configurar_identidad(pg_temp.i('', 'Dos', '', ''), pg_temp.i('', 'Uno', '', ''));
  f := pg_temp.falla(format('select app.fn_configurar_identidad(%L, %L, %L)', pg_temp.i('', 'Uno', '', ''), pg_temp.i('', 'Hospital Uno', '', ''), c));
  assert f #>> '{detalle,datos,0,ahora}' = 'Dos' and pg_temp.queda() ->> 'unidad' = 'Dos', f::text;
  -- El suplente, no.
  perform pg_temp.soy('beto');
  assert pg_temp.falla(format('select app.fn_configurar_identidad(%L, %L)', pg_temp.i('', 'X', '', ''), pg_temp.i('', 'Dos', '', '')))
         ->> 'codigo' = '42501';
end $$;

-- ── Catálogos de los formatos ────────────────────────────────────────────────
do $$
declare
  f jsonb; r jsonb; v integer; c constant uuid := gen_random_uuid();
  t0 constant jsonb := app.formatos_config_fabrica();
  ana jsonb; beto jsonb;
begin
  perform pg_temp.proteger(false);
  -- Apagada: el formulario entero. Lo que no viene, de fábrica.
  perform pg_temp.soy('ana');
  perform app.fn_configurar_formatos('{"riesgos": " Riesgos de Ana ", "prequirurgicos": []}');
  assert pg_temp.conf('sa') #> '{banderas,formatos}' = '{"riesgos": "Riesgos de Ana", "prequirurgicos": []}', pg_temp.conf('sa')::text;
  perform pg_temp.soy('beto');
  perform app.fn_configurar_formatos(t0 || '{"beneficios": "De Beto"}', t0);
  assert pg_temp.conf('sa') #> '{banderas,formatos}' = '{"beneficios": "De Beto"}', 'apagada: queda el último formulario';
  assert pg_temp.falla($q$select app.fn_configurar_formatos(null, '{"riesgos": "X"}')$q$) ->> 'pista' = 'falta_visto';
  perform app.fn_configurar_formatos(null);
  assert not pg_temp.conf('sa') -> 'banderas' ? 'formatos', 'nulo: de fábrica';

  perform pg_temp.proteger(true);
  -- Ana cambia los riesgos y agrega un estudio; Beto quita otro y agrega el suyo: queda todo.
  ana := t0 || jsonb_build_object('riesgos', 'Riesgos de Ana', 'laboratorio', (t0 -> 'laboratorio') || '["Estudio A"]');
  beto := t0 || jsonb_build_object('laboratorio', ((t0 -> 'laboratorio') - 'Grupo y Rh') || '["Estudio B"]',
                                   'prequirurgicos', (t0 -> 'prequirurgicos') - 'Grupo y Rh');
  perform pg_temp.soy('ana');
  perform app.fn_configurar_formatos(ana, t0);
  perform pg_temp.soy('beto');
  r := app.fn_configurar_formatos(beto, t0);
  assert r ->> 'riesgos' = 'Riesgos de Ana' and r -> 'laboratorio' = ((t0 -> 'laboratorio') - 'Grupo y Rh') || '["Estudio A", "Estudio B"]'
     and r -> 'prequirurgicos' = (t0 -> 'prequirurgicos') - 'Grupo y Rh', r::text;
  -- «Deshacer» de Ana: solo lo suyo.
  perform pg_temp.soy('ana');
  r := app.fn_configurar_formatos(t0, ana);
  assert r -> 'riesgos' = t0 -> 'riesgos' and r -> 'laboratorio' = ((t0 -> 'laboratorio') - 'Grupo y Rh') || '["Estudio B"]', r::text;
  -- El de Beto, sin nadie en medio, regresa cada estudio a su lugar.
  perform pg_temp.soy('beto');
  r := app.fn_configurar_formatos(t0, beto);
  assert r - 'editable' - 'de_fabrica' = t0 and (r ->> 'de_fabrica')::boolean, r::text;
  -- El mismo texto choca y no guarda nada de lo suyo.
  perform pg_temp.soy('ana');
  perform app.fn_configurar_formatos(t0 || '{"riesgos": "Riesgos de Ana"}', t0);
  perform pg_temp.soy('beto');
  f := pg_temp.falla(format('select app.fn_configurar_formatos(%L, %L)', t0 || '{"riesgos": "De Beto", "beneficios": "De Beto"}', t0));
  assert f ->> 'codigo' = 'PT409' and f #>> '{detalle,datos,0,dato}' = 'riesgos' and f #>> '{detalle,datos,0,ahora}' = 'Riesgos de Ana'
     and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia' and jsonb_array_length(f #> '{detalle,datos}') = 1, f::text;
  assert pg_temp.conf('sa') #> '{banderas,formatos}' = '{"riesgos": "Riesgos de Ana"}';
  -- Lo que se marca de un estudio que otra persona quitó no se queda suelto.
  perform app.fn_configurar_formatos(t0 || jsonb_build_object('laboratorio', (t0 -> 'laboratorio') - 'Pruebas cruzadas'), t0);
  perform pg_temp.soy('ana');
  r := app.fn_configurar_formatos(t0 || jsonb_build_object('prequirurgicos', (t0 -> 'prequirurgicos') || '["Pruebas cruzadas"]'), t0);
  assert not r -> 'laboratorio' ? 'Pruebas cruzadas' and r -> 'prequirurgicos' = t0 -> 'prequirurgicos', r::text;
  -- Si juntas no caben o se vacían, la lista es un solo dato.
  perform app.fn_configurar_formatos('{"laboratorio": ["Uno", "Dos"]}');
  perform app.fn_configurar_formatos(t0 || '{"laboratorio": ["Uno"], "prequirurgicos": []}', t0 || '{"laboratorio": ["Uno", "Dos"], "prequirurgicos": []}');
  perform pg_temp.soy('beto');
  f := pg_temp.falla(format('select app.fn_configurar_formatos(%L, %L)', t0 || '{"laboratorio": ["Dos"]}', t0 || '{"laboratorio": ["Uno", "Dos"]}'));
  assert f #>> '{detalle,datos,0,dato}' = 'laboratorio' and f #> '{detalle,datos,0,ahora}' = '["Uno"]', f::text;
  -- Igual, no escribe; y la clave.
  v := (pg_temp.conf('sa') ->> 'version')::integer;
  perform app.fn_configurar_formatos(t0 || '{"laboratorio": ["Uno"]}', t0 || '{"laboratorio": ["Uno", "Dos"]}');
  assert (pg_temp.conf('sa') ->> 'version')::integer = v;
  perform app.fn_configurar_formatos(t0 || '{"beneficios": "B1"}', t0, c);
  perform app.fn_configurar_formatos(t0 || '{"beneficios": "B2"}', t0 || '{"beneficios": "B1"}');
  f := pg_temp.falla(format('select app.fn_configurar_formatos(%L, %L, %L)', t0 || '{"beneficios": "B1"}', t0, c));
  assert f #>> '{detalle,datos,0,ahora}' = 'B2', f::text;
  perform pg_temp.soy('caro');
  assert pg_temp.falla(format('select app.fn_configurar_formatos(null, %L)', t0)) ->> 'codigo' = '42501';
end $$;

-- ── Tipo de hospital ─────────────────────────────────────────────────────────
do $$
declare f jsonb; r jsonb; c constant uuid := gen_random_uuid(); s constant uuid := pg_temp.k('sa'); q text;
begin
  perform pg_temp.proteger(false);
  perform pg_temp.soy('ana');
  perform app.fn_configurar_alerta_espera_cama(7);
  -- Apagada: elegir retira el ajuste, como siempre, y dice cuál era; con él, «Deshacer» lo regresa.
  r := app.fn_elegir_tipo_hospital('hgz', '{"tipo": "hgr", "espera": 3}');
  assert r ->> 'tipo' = 'hgz' and r -> 'espera_antes' = '7' and app.umbral_espera_cama(s) = 12, r::text;
  r := app.fn_elegir_tipo_hospital(null, null, null, 7);
  assert r -> 'tipo' = 'null' and app.umbral_espera_cama(s) = 7, r::text;
  assert app.fn_elegir_tipo_hospital(null) = app.tipo_hospital_servicio(s) and app.umbral_espera_cama(s) = 7,
    'el mismo tipo no toca la espera; sin lo visto contesta lo de siempre';
  assert pg_temp.falla($q$select app.fn_elegir_tipo_hospital('hgr', null, null, 90)$q$) ->> 'codigo' = '22023';

  perform pg_temp.proteger(true);
  -- Lo visto incluye el ajuste a mano. Elegir y deshacer: todo como estaba.
  r := app.fn_elegir_tipo_hospital('hgz', '{"tipo": null, "espera": 7}');
  assert r -> 'espera_antes' = '7';
  r := app.fn_elegir_tipo_hospital(null, '{"tipo": "hgz", "espera": null}', null, 7);
  assert r -> 'tipo' = 'null' and app.umbral_espera_cama(s) = 7;
  -- Beto ajusta la espera y Ana, que no lo vio, elige el tipo: se le dice antes de quitarla.
  perform pg_temp.soy('beto');
  perform app.fn_configurar_alerta_espera_cama(5);
  perform pg_temp.soy('ana');
  f := pg_temp.falla($q$select app.fn_elegir_tipo_hospital('hgr', '{"tipo": null, "espera": 7}')$q$);
  assert f ->> 'codigo' = 'PT409' and f #>> '{detalle,datos,0,dato}' = 'espera' and f #> '{detalle,datos,0,ahora}' = '5'
     and f #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticio', f::text;
  assert app.umbral_espera_cama(s) = 5 and app.tipo_hospital_servicio(s) -> 'tipo' = 'null', 'nada a medias';
  -- Las dos titulares eligen: la segunda se entera; lo mismo que ya está, no choca ni toca la espera.
  perform app.fn_elegir_tipo_hospital('hgr', '{"tipo": null, "espera": 5}');
  perform pg_temp.soy('luz');
  f := pg_temp.falla($q$select app.fn_elegir_tipo_hospital('hgz', '{"tipo": null, "espera": 5}')$q$);
  assert f #>> '{detalle,datos,0,dato}' = 'tipo' and f #>> '{detalle,datos,0,ahora}' = 'hgr'
     and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia' and f #>> '{detalle,datos,0,en}' is not null, f::text;
  perform app.fn_configurar_alerta_espera_cama(6);
  assert app.fn_elegir_tipo_hospital('hgr', '{"tipo": null, "espera": 5}') ->> 'tipo' = 'hgr' and app.umbral_espera_cama(s) = 6;
  -- «Deshacer» de Ana ya no puede quitar la espera que puso Luz.
  perform pg_temp.soy('ana');
  f := pg_temp.falla($q$select app.fn_elegir_tipo_hospital(null, '{"tipo": "hgr", "espera": null}', null, 5)$q$);
  assert f #>> '{detalle,datos,0,por,nombre}' = 'Luz Ficticia' and app.umbral_espera_cama(s) = 6, f::text;
  -- La clave contesta lo mismo.
  r := app.fn_elegir_tipo_hospital('hgz', '{"tipo": "hgr", "espera": 6}', c);
  assert r -> 'espera_antes' = '6' and app.fn_elegir_tipo_hospital('hgz', '{"tipo": "hgr", "espera": 6}', c) = r;
  assert pg_temp.falla(format('select app.fn_elegir_tipo_hospital(%L, null, %L)', 'hgs', c)) ->> 'pista' = 'clave_usada';
  foreach q in array array['beto', 'caro'] loop
    perform pg_temp.soy(q);
    assert pg_temp.falla($q$select app.fn_elegir_tipo_hospital('hgs', '{"tipo": "hgz"}')$q$) ->> 'codigo' = '42501', q;
  end loop;
end $$;

-- ── La vecina ────────────────────────────────────────────────────────────────
do $$
declare a jsonb := pg_temp.conf('sa'); r jsonb;
begin
  perform pg_temp.soy('vera');
  r := app.fn_configurar_identidad(pg_temp.i('', 'Hospital B', '', ''), pg_temp.i('', '', '', ''));
  assert r ->> 'unidad' = 'Hospital B' and r -> 'delegacion' = 'null';
  r := app.fn_configurar_formatos(app.formatos_config_fabrica() || '{"riesgos": "De B"}', app.formatos_config_fabrica());
  assert r ->> 'riesgos' = 'De B';
  r := app.fn_elegir_tipo_hospital('hgs', '{"tipo": null, "espera": null}');
  assert r ->> 'tipo' = 'hgs';
  assert pg_temp.conf('sa') = a and pg_temp.fila('public.unidades', format('x.id = %L', pg_temp.k('ua'))) #>> '{0,tipo_hospital}' = 'hgz',
    'A sigue igual';
end $$;
rollback;
