-- 1448 · El suplente de fuera solo se ofrece y se guarda como cirujano los días que suple. Dos hospitales, y todo se repite
-- en los dos. En cada uno: «hoy» suple alrededor de hoy; «luego», alrededor del día en que se programa.
-- 1. Las listas traen sus fechas, y las de los demás no. 2. Programar a su paciente: con él o sin cirujano, y se avisa.
-- 3. A mano en la ficha, en una urgencia y en el cierre. 4. Lo ya programado con él no cambia. 5. La vecina.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1448-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;
create function pg_temp.falla(q text) returns text language plpgsql as $$
declare h text; t text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics h = pg_exception_hint, t = message_text;
  return concat_ws('|', sqlstate, h, t);
end $$;
create temp table t (n text primary key, id uuid, dia date);
create function pg_temp.t(n text) returns uuid language sql as $$ select id from t where t.n = $1 $$;
create function pg_temp.cirujano(cx uuid) returns text language sql security definer as $$
  select coalesce((select p.nombre_completo from public.personal p where p.id = c.cirujano_id), '-') from public.cirugias c where c.id = cx $$;
create function pg_temp.cx(p jsonb) returns uuid language sql security definer as $$
  select cirugia_id from public.programaciones_quirofano where id = (p ->> 'programacion_id')::uuid $$;
create function pg_temp.version(p uuid) returns integer language sql security definer as $$
  select version from public.programaciones_quirofano where id = p $$;
create function pg_temp.avisos(p jsonb) returns text language sql as $$
  select string_agg(x ->> 'texto', '; ') from jsonb_array_elements(p -> 'avisos') x where x ->> 'clave' = 'cirujano_ausente' $$;
-- El renglón de una persona en una lista de cirujanos.
create function pg_temp.de(lista jsonb, p uuid) returns jsonb language sql as $$
  select x from jsonb_array_elements(lista) x where x ->> 'id' = p::text $$;

create function pg_temp.sembrar(h text, zona text) returns void language plpgsql as $$
declare
  u uuid := pg_temp.k('u' || h); s uuid := pg_temp.k('s' || h); v_sala uuid; v_dia date; v_hoy date; x text;
begin
  insert into public.unidades (id, nombre, zona_horaria) values (u, 'Hospital 1448 ' || h, zona);
  insert into public.servicios (id, unidad_id, nombre, clave) values (s, u, 'Ortopedia', 'q1448-' || h);
  insert into public.configuracion_servicio (servicio_id, unidad_id) values (s, u);
  insert into auth.users (id, is_anonymous) values (pg_temp.k('jefe' || h), false);
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
    (pg_temp.k('p-jefe' || h), u, s, 'jefe', 'Jefa ' || h, pg_temp.k('jefe' || h)),
    (pg_temp.k('p-base' || h), u, s, 'medico_base', 'Base ' || h, null),
    (pg_temp.k('p-hoy' || h), u, s, 'medico_base', 'Fuera Hoy ' || h, null),
    (pg_temp.k('p-luego' || h), u, s, 'medico_base', 'Fuera Luego ' || h, null);
  insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, de_fuera) values
    (pg_temp.k('p-base' || h), u, s, '81560001', false),
    (pg_temp.k('p-hoy' || h), u, s, '81560002', true),
    (pg_temp.k('p-luego' || h), u, s, '81560003', true);
  insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (u, s);
  perform pg_temp.soy('jefe' || h);
  perform app.fn_estrenar_quirofano();
  v_sala := app.fn_guardar_sala(null, '{"nombre": "Propia"}', null);
  perform app.fn_mesa_guardar_permitidos(v_sala, false, (select jsonb_build_array(z.id) from public.servicios_hospital z
                                          where z.unidad_id = u and z.servicio_argus_id = s));
  v_hoy := app.hoy_de_la_unidad(u);
  select min(d) into v_dia from (select app.lunes_de(v_hoy) + 15 + 7 * g as d from generate_series(0, 5) g) z
   where not exists (select from app.festivos_de_unidad(u, z.d, z.d));
  insert into t values ('sala' || h, v_sala, v_dia), ('hoy' || h, null, v_hoy);
  set local session_replication_role = replica;
  insert into public.ausentismos (id, unidad_id, servicio_id, personal_id, tipo, desde, hasta, suplente_id, anulado_en) values
    (pg_temp.k('a-hoy' || h), u, s, pg_temp.k('p-base' || h), 'comision', v_hoy - 2, v_hoy + 2, pg_temp.k('p-hoy' || h), null),
    (pg_temp.k('a-luego' || h), u, s, pg_temp.k('p-base' || h), 'comision', v_dia - 1, v_dia + 1, pg_temp.k('p-luego' || h), null),
    -- Una anulada no cuenta.
    (pg_temp.k('a-nula' || h), u, s, pg_temp.k('p-base' || h), 'comision', v_dia, v_dia, pg_temp.k('p-hoy' || h), now());
  foreach x in array array['hoy', 'luego', 'base'] loop
    insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
      values (pg_temp.k('pa-' || x || h), u, s, '98015600' || lpad((strpos('hlb', left(x, 1)))::text, 2, '0'), '1M1990OR', 'Paciente ' || x);
    insert into public.estancias (id, unidad_id, servicio_id, paciente_id, medico_tratante_id, cama, edad_al_ingreso, ingreso_en,
                                  diagnostico_cie10, diagnostico_texto, via_ingreso, clave_idempotencia)
      values (pg_temp.k('e-' || x || h), u, s, pg_temp.k('pa-' || x || h), pg_temp.k('p-' || x || h), x, 40, now() - interval '1 day',
              'S72.0', 'Fractura ficticia', 'urgencias', gen_random_uuid());
  end loop;
  set local session_replication_role = origin;
end $$;
select pg_temp.sembrar('a', 'America/Mexico_City'), pg_temp.sembrar('b', 'America/Tijuana');
grant select, insert on t to authenticated;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare
  h text; r jsonb; v_dia date; v_hoy date; v_sala uuid; v_cx uuid; f text; l jsonb; v_datos jsonb; v_cierre jsonb;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.soy('jefe' || h);
    select id, dia into v_sala, v_dia from t where n = 'sala' || h;
    select dia into v_hoy from t where n = 'hoy' || h;

    -- 1. Las listas.
    foreach l in array array[app.tablero_servicio(v_hoy, v_hoy) -> 'cirujanos', app.urgencia_formulario() -> 'cirujanos'] loop
      assert pg_temp.de(l, pg_temp.k('p-hoy' || h)) -> 'suple' = jsonb_build_array(jsonb_build_object('desde', v_hoy - 2, 'hasta', v_hoy + 2)),
        'sus fechas, sin la anulada: ' || l;
      assert not pg_temp.de(l, pg_temp.k('p-base' || h)) ? 'suple' and not pg_temp.de(l, pg_temp.k('p-jefe' || h)) ? 'suple', 'los del servicio, sin fechas';
      assert jsonb_array_length(l) = 4, 'solo los suyos';
      assert not exists (select from jsonb_array_elements(l) x where x ->> 'nombre' !~ (h || '$')), 'nadie de la vecina';
    end loop;
    assert pg_temp.de(app.urgencia_formulario() -> 'cirujanos', pg_temp.k('p-hoy' || h)) ->> 'tipo' = 'medico_base', 'la urgencia conserva el tipo';

    -- 2. Programar a su paciente.
    foreach f in array array['hoy', 'luego', 'base'] loop
      perform app.fn_iniciar_protocolo(pg_temp.k('e-' || f || h), '{ecg}');
      perform app.fn_programar_sin_protocolo(pg_temp.k('e-' || f || h), 'indicacion');
    end loop;
    r := app.fn_ms_programar('estancia', pg_temp.k('e-luego' || h), v_sala, v_dia, 'matutino', 1::smallint, false, 60, p_sin_protocolo => true,
           p_codigos => '{"procedimiento_cie9": "79.35", "procedimiento_texto": "Clavo ficticio"}');
    assert pg_temp.cirujano(pg_temp.cx(r)) = 'Fuera Luego ' || h and pg_temp.avisos(r) is null, 'el día que suple, opera él';
    -- 4. Si deja de suplir, lo programado sigue a su nombre y sus demás datos se pueden cambiar.
    perform app.fn_ms_datos((r ->> 'programacion_id')::uuid, pg_temp.version((r ->> 'programacion_id')::uuid), pg_temp.k('p-luego' || h), null, 'Torre');
    r := app.fn_ms_programar('estancia', pg_temp.k('e-hoy' || h), v_sala, v_dia, 'matutino', 2::smallint, false, 60, p_sin_protocolo => true,
           p_codigos => '{"procedimiento_cie9": "79.35", "procedimiento_texto": "Clavo ficticio"}');
    v_cx := pg_temp.cx(r);
    assert pg_temp.cirujano(v_cx) = '-', 'el día que no suple, queda por elegir';
    assert pg_temp.avisos(r) = 'Fuera Hoy ' || h || ' no suple ese día: elige a otro cirujano.', 'y se dice: ' || coalesce(pg_temp.avisos(r), 'nada');

    -- 3. A mano, en la ficha.
    f := pg_temp.falla(format('select app.fn_ms_datos(%L, %s, %L)', r ->> 'programacion_id', pg_temp.version((r ->> 'programacion_id')::uuid), pg_temp.k('p-hoy' || h)));
    assert f = '22023|cirujano|Ese médico no suple ese día: elige a otro', f;
    assert pg_temp.cirujano(v_cx) = '-', 'y no se guarda';
    perform app.fn_ms_datos((r ->> 'programacion_id')::uuid, pg_temp.version((r ->> 'programacion_id')::uuid), pg_temp.k('p-luego' || h));
    assert pg_temp.cirujano(v_cx) = 'Fuera Luego ' || h, 'el que sí suple ese día, sí';
    r := app.fn_ms_programar('estancia', pg_temp.k('e-base' || h), v_sala, v_dia, 'matutino', 3::smallint, false, 60, p_sin_protocolo => true,
           p_codigos => '{"procedimiento_cie9": "79.35", "procedimiento_texto": "Clavo ficticio"}');
    assert pg_temp.cirujano(pg_temp.cx(r)) = 'Base ' || h, 'el del servicio, como antes';
    assert pg_temp.avisos(r) = 'Base ' || h || ' está de comisión ese día. Su suplente es Fuera Luego ' || h || '.', 'y su ausencia se sigue avisando';

    -- 3. En una urgencia y en su cierre.
    v_datos := jsonb_build_object('diagnostico_cie10', 'S72.0', 'diagnostico_texto', 'Fractura ficticia', 'procedimiento_cie9', '79.35',
      'procedimiento_texto', 'Clavo ficticio', 'motivo', 'fractura_expuesta', 'cirujano_id', pg_temp.k('p-luego' || h));
    f := pg_temp.falla(format($q$select app.fn_solicitar_urgencia('{"nombre": "Urgente Ficticia", "edad": 30, "sexo": "F"}', %L, gen_random_uuid())$q$, v_datos));
    assert f = '22023|cirujano|Ese médico no suple ese día: elige a otro', f;
    v_cx := app.fn_solicitar_urgencia('{"nombre": "Urgente Ficticia", "edad": 30, "sexo": "F"}',
              v_datos || jsonb_build_object('cirujano_id', pg_temp.k('p-hoy' || h)), gen_random_uuid());
    l := app.cierre_de_cirugia(v_cx) -> 'cirujanos';
    assert pg_temp.de(l, pg_temp.k('p-luego' || h)) -> 'suple' = jsonb_build_array(jsonb_build_object('desde', v_dia - 1, 'hasta', v_dia + 1)), 'el cierre también trae las fechas';
    v_cierre := jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50, 'entrada', now() - interval '3 hours',
      'salida', now() - interval '1 hour', 'mayor', true, 'herida', 'limpia', 'material', '[]'::jsonb, 'destino', 'casa');
    f := pg_temp.falla(format('select app.fn_cerrar_cirugia(%L, %L)', v_cx, v_cierre || jsonb_build_object('cirujano_id', pg_temp.k('p-luego' || h))));
    assert f = '22023|cirujano|Ese médico no suplía ese día: elige a otro', f;
    -- 5. Uno de la vecina, aunque allá sí supla hoy.
    assert pg_temp.falla(format('select app.fn_cerrar_cirugia(%L, %L)', v_cx, v_cierre || jsonb_build_object('cirujano_id',
             pg_temp.k('p-hoy' || translate(h, 'ab', 'ba'))))) like '22023||Ese cirujano no es del servicio', 'la vecina no opera aquí';
    insert into t values ('urg' || h, v_cx);
  end loop;
end $$;
reset role;

-- 4. Se quita la ausencia de las dos: nadie las mueve, y la urgencia se cierra con quien ya la traía.
set local session_replication_role = replica;
update public.ausentismos set anulado_en = now() where id in (pg_temp.k('a-hoya'), pg_temp.k('a-hoyb'), pg_temp.k('a-luegoa'), pg_temp.k('a-luegob'));
set local session_replication_role = origin;
set local role authenticated;
do $$
declare h text; v_cx uuid;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.soy('jefe' || h);
    v_cx := pg_temp.t('urg' || h);
    assert pg_temp.de(app.urgencia_formulario() -> 'cirujanos', pg_temp.k('p-hoy' || h)) -> 'suple' = '[]', 'ya no suple ningún día';
    perform app.fn_cerrar_cirugia(v_cx, jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50,
      'entrada', now() - interval '3 hours', 'salida', now() - interval '1 hour', 'mayor', true, 'herida', 'limpia', 'material', '[]'::jsonb,
      'destino', 'casa'));
    assert pg_temp.cirujano(v_cx) = 'Fuera Hoy ' || h, 'quien ya la traía';
  end loop;
end $$;
reset role;

do $$
begin
  assert not has_function_privilege('authenticated', 'app.opera_ese_dia(uuid, uuid, date)', 'execute')
     and not has_function_privilege('authenticated', 'app.cirujano_para_elegir(public.personal)', 'execute'), 'son piezas internas';
end $$;
rollback;
