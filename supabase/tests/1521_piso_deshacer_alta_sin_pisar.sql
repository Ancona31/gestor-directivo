-- 1521 · «Deshacer» de «Diferir alta» no regresa lo que alguien cambió después. Todo en dos unidades, con Ana, que difiere, y Beto.
-- 1. Sin cambios: todo vuelve. 2. Grave marcado después. 3. Grave quitado después. 4. Quitado y vuelto a marcar, igual.
-- 5. Motivo del grave corregido. 6. Estado y motivo del estado. 7. Permisos, y la vecina.
begin;
\ir lib/computadora_del_piso.sql

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1521-' || n)::uuid $$;
create function pg_temp.soy(quien text, h text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.k(quien || h)::text, true);
  if quien <> 'jefa' then perform pg_temp.entrar_al_piso(pg_temp.k('p-' || quien || h)); end if;
end $$;
create function pg_temp.error_de(consulta text) returns text language plpgsql as $$
begin
  execute consulta;
  return 'no falló';
exception when others then return sqlstate || ': ' || sqlerrm;
end $$;
create function pg_temp.sembrar(h text) returns void language plpgsql as $$
declare u uuid := pg_temp.k('u' || h); s uuid := pg_temp.k('s' || h); t text; x text;
begin
  insert into public.unidades (id, nombre) values (u, 'Hospital 1521 ' || h);
  insert into public.servicios (id, unidad_id, nombre, clave) values (s, u, 'Ortopedia', 'p1521-' || h);
  insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values (s, u, 40);
  insert into auth.users (id, is_anonymous) values (pg_temp.k('jefa' || h), false), (pg_temp.k('ana' || h), true), (pg_temp.k('beto' || h), true);
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
    (pg_temp.k('p-jefa' || h), u, s, 'jefe', 'Jefa ' || h, pg_temp.k('jefa' || h)),
    (pg_temp.k('p-ana' || h), u, s, 'residente', 'Ana ' || h, null), (pg_temp.k('p-beto' || h), u, s, 'residente', 'Beto ' || h, null);
  insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values (pg_temp.k('p-ana' || h), u, s, 'R2'), (pg_temp.k('p-beto' || h), u, s, 'R1');
  t := app.crear_enlace_piso(s);
  foreach x in array array['ana', 'beto'] loop
    perform app.canjear_enlace(t, pg_temp.k(x || h), null, null);
  end loop;
end $$;
select pg_temp.sembrar('a'), pg_temp.sembrar('b');

create temp table nums (n serial);
-- Un paciente de alta para mañana. `p_grave`: con ese motivo, desde antes.
create function pg_temp.de_alta(h text, p_grave text default null) returns uuid language plpgsql as $$
declare e uuid; i integer;
begin
  insert into nums default values returning n into i;
  perform pg_temp.soy('ana', h);
  e := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Prueba ' || i, p_via_ingreso => 'urgencias',
    p_nss => (1521000000 + i)::text, p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura ficticia', p_diagnostico_cie10 => 'S12.2',
    p_cama => (100 + i)::text, p_ingreso_en => now() - interval '3 days', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => false) ->> 'estancia_id')::uuid;
  if p_grave is not null then perform app.fn_marcar_grave(e, true, p_grave); end if;
  perform app.fn_dar_de_alta(e, 1);
  return e;
end $$;
-- Ana difiere, y pasan dos minutos: lo que siga lleva otra hora.
create function pg_temp.diferir(h text, e uuid, p_grave boolean, p_motivo text default null) returns uuid language plpgsql as $$
declare d uuid;
begin
  perform pg_temp.soy('ana', h);
  d := (app.fn_diferir_alta(e, p_grave, p_motivo) ->> 'diferida_id')::uuid;
  set local session_replication_role = replica;
  update public.altas_diferidas set diferida_en = diferida_en - interval '2 minutes' where id = d;
  update public.estancias set estado_desde = estado_desde - interval '2 minutes', grave_desde = grave_desde - interval '2 minutes' where id = e;
  set local session_replication_role = origin;
  return d;
end $$;
create function pg_temp.esta(e uuid) returns text language sql as $$
  select concat_ws(' | ', x.estado, x.estado_motivo, coalesce('grave: ' || case when x.grave then x.grave_motivo end, 'no grave'),
           (select count(*) from public.altas_iniciadas i where i.estancia_id = x.id and i.cancelada_en is null and i.terminada_en is null) || ' alta')
    from public.estancias x where x.id = e $$;
-- Ana deshace: «lo del grave quedó como lo dejó alguien más», y cómo queda el paciente.
create function pg_temp.deshacer(h text, d uuid) returns text language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.soy('ana', h);
  r := app.fn_deshacer_diferir_alta(d);
  -- El reintento contesta lo mismo.
  assert app.fn_deshacer_diferir_alta(d) = r || '{"repetido": true}' and not (r ->> 'repetido')::boolean, r::text;
  return concat_ws(' · ', r ->> 'grave_de_otro', pg_temp.esta((select estancia_id from public.altas_diferidas where id = d)));
end $$;

create function pg_temp.probar(h text) returns void language plpgsql as $$
declare e uuid; d uuid; d2 uuid; antes text; r text;
begin
  -- 1. Sin cambios: vuelve el estado, el grave de antes y el alta con su día.
  e := pg_temp.de_alta(h);
  antes := pg_temp.esta(e);
  assert antes like 'prealta |%| no grave | 1 alta', antes;
  d := pg_temp.diferir(h, e, false);
  assert pg_temp.esta(e) = 'en_evolucion | Se difirió el alta | no grave | 0 alta', pg_temp.esta(e);
  assert pg_temp.deshacer(h, d) = 'false · ' || antes, pg_temp.esta(e);
  d := pg_temp.diferir(h, e, true, 'Sangrado');
  assert pg_temp.deshacer(h, d) = 'false · ' || antes, 'lo que marcó al diferir se quita: ' || pg_temp.esta(e);
  e := pg_temp.de_alta(h, 'Posinfartado');
  antes := pg_temp.esta(e);
  d := pg_temp.diferir(h, e, true, 'Sangrado');
  assert pg_temp.esta(e) like '%grave: Sangrado%';
  assert pg_temp.deshacer(h, d) = 'false · ' || antes, 'vuelve su motivo de antes: ' || pg_temp.esta(e);

  -- 2. Beto lo marca grave después: sigue grave, y lo demás se deshace.
  e := pg_temp.de_alta(h);
  antes := pg_temp.esta(e);
  d := pg_temp.diferir(h, e, false);
  perform pg_temp.soy('beto', h);
  perform app.fn_marcar_grave(e, true, 'Choque');
  assert pg_temp.deshacer(h, d) = 'true · ' || replace(antes, 'no grave', 'grave: Choque'), pg_temp.esta(e);

  -- 3. Beto lo quita después: no vuelve, ni el que puso Ana al diferir ni el de antes.
  e := pg_temp.de_alta(h, 'Posinfartado');
  antes := pg_temp.esta(e);
  d := pg_temp.diferir(h, e, false);
  perform pg_temp.soy('beto', h);
  perform app.fn_marcar_grave(e, false);
  assert pg_temp.deshacer(h, d) = 'true · ' || replace(antes, 'grave: Posinfartado', 'no grave'), pg_temp.esta(e);
  e := pg_temp.de_alta(h, 'Posinfartado');
  d := pg_temp.diferir(h, e, true, 'Sangrado');
  perform pg_temp.soy('beto', h);
  perform app.fn_marcar_grave(e, false);
  assert pg_temp.deshacer(h, d) like 'true · prealta |%| no grave | 1 alta', pg_temp.esta(e);

  -- 4. Quitado y vuelto a marcar con el mismo motivo: ya es el de Beto.
  e := pg_temp.de_alta(h);
  d := pg_temp.diferir(h, e, true, 'Sangrado');
  perform pg_temp.soy('beto', h);
  perform app.fn_marcar_grave(e, false);
  perform app.fn_marcar_grave(e, true, 'Sangrado');
  assert pg_temp.deshacer(h, d) like 'true · prealta |%| grave: Sangrado | 1 alta', pg_temp.esta(e);
  -- También si ya estaba grave: no regresa el motivo de antes.
  e := pg_temp.de_alta(h, 'Posinfartado');
  d := pg_temp.diferir(h, e, true, 'Sangrado');
  perform pg_temp.soy('beto', h);
  perform app.fn_marcar_grave(e, false);
  perform app.fn_marcar_grave(e, true, 'Sangrado');
  assert pg_temp.deshacer(h, d) like 'true · prealta |%| grave: Sangrado | 1 alta', 'el motivo es el de Beto: ' || pg_temp.esta(e);

  -- 5. Beto corrige el motivo del grave.
  e := pg_temp.de_alta(h);
  d := pg_temp.diferir(h, e, true, 'Sangrado');
  perform pg_temp.soy('beto', h);
  perform app.fn_marcar_grave(e, true, 'Choque');
  assert pg_temp.deshacer(h, d) like 'true · prealta |%| grave: Choque | 1 alta', pg_temp.esta(e);

  -- 6. Beto corrige el motivo del estado, o lo pasa a manejo conjunto: no se deshace nada y se dice cuál es.
  e := pg_temp.de_alta(h);
  d := pg_temp.diferir(h, e, true, 'Sangrado');
  perform pg_temp.soy('beto', h);
  perform app.fn_cambiar_estado(e, 'en_evolucion', 'Fiebre');
  antes := pg_temp.esta(e);
  perform pg_temp.soy('ana', h);
  r := pg_temp.error_de(format('select app.fn_deshacer_diferir_alta(%L)', d));
  assert r like 'PT409: No se deshizo%«Fiebre»%' and pg_temp.esta(e) = antes, r;
  e := pg_temp.de_alta(h);
  d := pg_temp.diferir(h, e, false);
  perform pg_temp.soy('beto', h);
  perform app.fn_pasa_a_otro_servicio(e, 'Cardiología', 'Arritmia');
  antes := pg_temp.esta(e);
  perform pg_temp.soy('ana', h);
  r := pg_temp.error_de(format('select app.fn_deshacer_diferir_alta(%L)', d));
  assert r like 'PT409: No se deshizo%' and pg_temp.esta(e) = antes and antes like '%Cardiología%', r;
  -- Beto le vuelve a dar el alta y la difiere: el «Deshacer» de Ana es de la anterior.
  e := pg_temp.de_alta(h);
  d := pg_temp.diferir(h, e, false);
  perform pg_temp.soy('beto', h);
  perform app.fn_dar_de_alta(e, 0);
  r := pg_temp.error_de(format('select app.fn_deshacer_diferir_alta(%L)', d));
  assert r like '42501:%', r;
  perform pg_temp.soy('ana', h);
  assert pg_temp.error_de(format('select app.fn_deshacer_diferir_alta(%L)', d)) like 'P0001: El paciente ya cambió de estado%';
  perform pg_temp.soy('beto', h);
  perform app.fn_diferir_alta(e, true, 'Choque');
  antes := pg_temp.esta(e);
  perform pg_temp.soy('ana', h);
  assert pg_temp.error_de(format('select app.fn_deshacer_diferir_alta(%L)', d)) like 'P0001: El paciente ya cambió de estado%' and pg_temp.esta(e) = antes, pg_temp.esta(e);

  -- 7. La jefa también deshace, y tampoco pisa.
  e := pg_temp.de_alta(h);
  d := pg_temp.diferir(h, e, false);
  perform pg_temp.soy('beto', h);
  perform app.fn_marcar_grave(e, true, 'Choque');
  perform pg_temp.soy('jefa', h);
  assert (app.fn_deshacer_diferir_alta(d) ->> 'grave_de_otro')::boolean and pg_temp.esta(e) like 'prealta |%| grave: Choque | 1 alta', pg_temp.esta(e);
end $$;
select pg_temp.probar('a');
select pg_temp.probar('b');

-- La vecina no la encuentra ni la cambia.
do $$
declare e uuid := pg_temp.de_alta('a'); d uuid; antes text;
begin
  d := pg_temp.diferir('a', e, true, 'Sangrado');
  antes := pg_temp.esta(e);
  perform pg_temp.soy('jefa', 'b');
  assert pg_temp.error_de(format('select app.fn_deshacer_diferir_alta(%L)', d)) like 'P0002:%' and pg_temp.esta(e) = antes;
end $$;
rollback;
