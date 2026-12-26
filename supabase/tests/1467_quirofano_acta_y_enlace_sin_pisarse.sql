-- 1467 · Foto del acta y enlace de la semana sin pisarse, con dos hospitales (lib/quirofano_dos_personas.sql). Quitar o
-- reemplazar la foto, y cambiar o apagar el enlace, solo afecta a lo que se tenía a la vista; si ya es otro, se dice
-- quién y cuándo. Apagado o sin lo visto, como antes; la vecina no lo encuentra; quien modera sin ser jefe, la misma regla.
begin;
\ir lib/quirofano_dos_personas.sql

insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en, cerrada_en, cerrada_por)
  select pg_temp.k('ciclo-' || h), pg_temp.k('u' || h), pg_temp.k('s' || h),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('u' || h) and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '9 hours', now() - interval '8 hours', now() + interval '1 hour',
         now() - interval '5 hours', pg_temp.k('p-' || q)
    from (values ('a', 'ana'), ('b', 'carla')) x (h, q), lateral (select app.lunes_de(current_date) + 21) y (l);
insert into public.colegiada_actas (id, unidad_id, servicio_id, ciclo_id, tipo, numero, contenido, corte_en)
  select pg_temp.k('acta-' || h), pg_temp.k('u' || h), pg_temp.k('s' || h), pg_temp.k('ciclo-' || h), 'acta', '90/2026', '{}', now()
    from unnest(array['a', 'b']) h;
insert into public.archivos (id, unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes, sha256, recurso_tipo, recurso_id, subido_en)
  select pg_temp.k('f' || n || h), pg_temp.k('u' || h), pg_temp.k('s' || h), 'otro', 'evidencia',
         pg_temp.k('s' || h) || '/otro/2026/12/' || pg_temp.k('f' || n || h) || '.jpg', 'image/jpeg', 1000,
         sha256(convert_to(n || h, 'UTF8')), 'colegiada_acta', pg_temp.k('acta-' || h), now()
    from unnest(array['a', 'b']) h, generate_series(1, 4) n;
-- Las fotos se reconocen por cuándo se subieron; en una sola transacción todas llevan la misma hora, así que se mueve.
create function pg_temp.hace(p_min integer, h text default 'a') returns void language plpgsql security definer as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.colegiada_actas set foto_subida_en = now() - make_interval(mins => p_min) where id = pg_temp.k('acta-' || h) and foto_archivo_id is not null;
  perform set_config('session_replication_role', 'origin', true);
end $$;
create function pg_temp.foto(h text default 'a') returns text language sql security definer as $$
  select concat_ws('|', (select n from generate_series(1, 4) n where pg_temp.k('f' || n || h) = a.foto_archivo_id), p.nombre_completo)
    from public.colegiada_actas a left join public.personal p on p.id = a.foto_subida_por where a.id = pg_temp.k('acta-' || h) $$;
create function pg_temp.vista() returns jsonb language sql security definer as $$
  select jsonb_build_object('foto', app.colegiada_foto_vista(a)) from public.colegiada_actas a where a.id = pg_temp.k('acta-a') $$;
create function pg_temp.reservas() returns integer language sql security definer as
  $$ select count(*)::integer from public.archivos where recurso_id = pg_temp.k('acta-a') $$;
create function pg_temp.baja(a uuid) returns text language sql security definer as $$ select anulado_motivo from public.archivos where id = a $$;
create function pg_temp.enlace(h text default 'a') returns text language sql security definer as $$
  select id::text from privado.colegiada_enlaces e where e.ciclo_id = pg_temp.k('ciclo-' || h) and e.apagado_en is null $$;
create function pg_temp.e(accion text, visto text, clave text default null, h text default 'a') returns text language sql as $$
  select format('select app.fn_enlace_publico(%L, %L, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), 1, %L, %L)', accion,
    pg_temp.k('ciclo-' || h), case when visto <> 'nada' then jsonb_build_object('enlace', nullif(visto, 'apagado')) end, pg_temp.k(clave)) $$;
-- Los apagados hasta aquí, un minuto antes: en la vida real no comparten el instante.
create function pg_temp.envejecer() returns void language sql security definer as $$
  update privado.colegiada_enlaces set apagado_en = apagado_en - interval '1 minute' where apagado_en is not null $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
-- 1. La foto del acta.
do $$
declare
  pon constant text := format('select app.fn_poner_foto_acta(%L, %%L, %%L, %%L)', pg_temp.k('acta-a'));
  res constant text := format('select app.fn_reservar_foto_acta(%L, %%L, 1000, %%L)', pg_temp.k('acta-a'));
  quita constant text := format('select app.fn_quitar_foto_acta(%L, %%L, %%L)', pg_temp.k('acta-a'));
  sin constant jsonb := '{"foto": null}';
  v_de_ana jsonb;
  f jsonb;
  r jsonb;
begin
  perform pg_temp.soy('ana');
  execute format(pon, pg_temp.k('f1a'), sin, pg_temp.k('p1')) into r;
  assert r ->> 'por' = 'Ana' and pg_temp.foto() = '1|Ana', pg_temp.foto();
  perform pg_temp.hace(10);
  v_de_ana := pg_temp.vista();
  -- Beto veía el acta sin foto.
  perform pg_temp.soy('beto');
  f := pg_temp.falla(format(pon, pg_temp.k('f2a'), sin, null));
  assert f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,por,nombre}' = 'Ana' and f #> '{detalle,datos,0,en}' <> 'null', f::text;
  assert jsonb_build_object('foto', f #> '{detalle,datos,0,ahora}') = v_de_ana and pg_temp.foto() = '1|Ana', f::text;
  -- «Poner la mía», con lo que se enseñó.
  execute format(pon, pg_temp.k('f2a'), jsonb_build_object('foto', f #> '{detalle,datos,0,ahora}'), null);
  assert pg_temp.foto() = '2|Beto', pg_temp.foto();
  perform pg_temp.hace(5);
  -- Ana quita la que veía: no se va la de Beto. Y su primer guardado, repetido, no la pisa.
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(quita, v_de_ana, null)) like 'foto|%|Beto', pg_temp.choque(format(quita, v_de_ana, null));
  execute format(pon, pg_temp.k('f1a'), sin, pg_temp.k('p1')) into r;
  assert r ->> 'por' = 'Ana' and pg_temp.foto() = '2|Beto', pg_temp.foto();
  execute format(quita, pg_temp.vista(), pg_temp.k('q1'));
  assert pg_temp.foto() = '', pg_temp.foto();
  -- Quitarla cuando ya no hay: nada que decir. Quien veía una y ya no está, al poner otra se entera.
  perform pg_temp.soy('beto');
  assert pg_temp.falla(format(quita, v_de_ana, null)) is null;
  assert pg_temp.choque(format(pon, pg_temp.k('f2a'), v_de_ana, null)) = 'foto|-|Ana', pg_temp.choque(format(pon, pg_temp.k('f2a'), v_de_ana, null));
  execute format(pon, pg_temp.k('f3a'), sin, null);
  perform pg_temp.soy('ana');
  execute format(quita, v_de_ana, pg_temp.k('q1'));
  assert pg_temp.foto() = '3|Beto', 'repetida: no se lleva la nueva';
  foreach r in array array['{}', '[]', '{"foto": 1}', '{"foto": {"subida_en": "ayer"}}', '{"foto": null, "cama": 1}']::jsonb[] loop
    assert pg_temp.falla(format(quita, r, null)) ->> 'pista' = 'visto', r::text;
  end loop;
  -- Sin lo visto, como antes.
  execute format(pon, pg_temp.k('f1a'), null, null);
  assert pg_temp.foto() = '1|Ana', pg_temp.foto();
  execute format(quita, null, null);
  assert pg_temp.foto() = '', pg_temp.foto();
  execute format(pon, pg_temp.k('f1a'), null, null);
  -- Antes de subir: si el acta ya tiene otra, se dice sin reservar nada.
  r := to_jsonb(pg_temp.reservas());
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(res, 'image/jpeg', sin)) like 'foto|%|Ana', pg_temp.choque(format(res, 'image/jpeg', sin));
  assert to_jsonb(pg_temp.reservas()) = r, 'no reservó';
  execute format(res, 'image/jpeg', pg_temp.vista()) into f;
  execute format(res, 'image/jpeg', null);
  assert to_jsonb(pg_temp.reservas()) = to_jsonb((r #>> '{}')::integer + 2), pg_temp.reservas()::text;
  assert pg_temp.falla(format(res, 'text/plain', sin)) ->> 'codigo' = '22023' and pg_temp.falla(format(res, 'image/jpeg', '[]')) ->> 'pista' = 'visto';
  -- La que no se puso se da de baja: solo quien la reservó y nunca la que tiene el acta. Repetirlo deja lo mismo.
  perform pg_temp.soy('ana');
  perform app.fn_descartar_foto_acta(pg_temp.k('acta-a'), (f ->> 'archivo_id')::uuid);
  assert pg_temp.baja((f ->> 'archivo_id')::uuid) is null, 'no es suya';
  perform pg_temp.soy('beto');
  perform app.fn_descartar_foto_acta(pg_temp.k('acta-a'), pg_temp.k('f1a'));
  perform app.fn_descartar_foto_acta(pg_temp.k('acta-a'), (f ->> 'archivo_id')::uuid) from generate_series(1, 2);
  assert pg_temp.baja((f ->> 'archivo_id')::uuid) = 'No se puso en el acta' and pg_temp.baja(pg_temp.k('f1a')) is null and pg_temp.foto() = '1|Ana';
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(res, 'image/jpeg', sin));
  assert pg_temp.no_la_ve(format('select app.fn_descartar_foto_acta(%L, %L)', pg_temp.k('acta-a'), f ->> 'archivo_id'));
  assert pg_temp.no_la_ve(format(pon, pg_temp.k('f1b'), sin, null)) and pg_temp.no_la_ve(format(quita, sin, null));
  assert pg_temp.no_la_ve(format('select app.fn_poner_foto_acta(%L, %L, %L)', pg_temp.k('acta-b'), pg_temp.k('f1a'), sin)), 'ni la foto de A en su acta';
end $$;

-- 2. El enlace de la semana.
do $$
declare
  e1 text;
  e2 text;
  r jsonb;
begin
  perform pg_temp.soy('ana');
  execute pg_temp.e('crear', 'apagado');
  e1 := pg_temp.enlace();
  execute pg_temp.e('cambiar', e1, 'c1');
  e2 := pg_temp.enlace();
  assert e2 is distinct from e1;
  -- Repetir por mala señal no crea otro: contesta el que hay.
  execute pg_temp.e('cambiar', e1, 'c1') into r;
  assert r #>> '{enlace,id}' = e2 and pg_temp.enlace() = e2, r::text;
  -- Beto veía el primero: ni lo cambia ni lo apaga.
  perform pg_temp.soy('beto');
  assert pg_temp.choque(pg_temp.e('cambiar', e1)) = 'enlace|' || e2 || '|Ana', pg_temp.choque(pg_temp.e('cambiar', e1));
  assert pg_temp.choque(pg_temp.e('apagar', e1)) = 'enlace|' || e2 || '|Ana' and pg_temp.enlace() = e2;
  assert pg_temp.choque(pg_temp.e('cambiar', 'apagado')) = 'enlace|' || e2 || '|Ana', 'lo veía apagado';
  -- Encender el que ya está encendido: contesta el que hay.
  execute pg_temp.e('crear', 'apagado') into r;
  assert r #>> '{enlace,id}' = e2 and pg_temp.enlace() = e2;
  -- Tras verlo, lo apaga. Ana, que lo veía encendido, no enciende otro sin saberlo; apagarlo otra vez no dice nada.
  perform pg_temp.envejecer();
  execute pg_temp.e('apagar', e2);
  assert pg_temp.enlace() is null;
  perform pg_temp.soy('ana');
  assert pg_temp.choque(pg_temp.e('cambiar', e2)) = 'enlace|-|Beto' and pg_temp.enlace() is null;
  assert pg_temp.falla(pg_temp.e('apagar', e2)) is null;
  execute pg_temp.e('cambiar', 'apagado');
  assert pg_temp.enlace() is not null;
  -- Sin lo visto, como antes: se cambia y se apaga el que haya.
  e1 := pg_temp.enlace();
  execute pg_temp.e('cambiar', 'nada');
  assert pg_temp.enlace() is distinct from e1;
  execute pg_temp.e('apagar', 'nada');
  assert pg_temp.enlace() is null;
  assert pg_temp.falla(format('select app.fn_enlace_publico(%L, %L, p_visto => %L)', 'apagar', pg_temp.k('ciclo-a'), '{"url": 1}')) ->> 'pista' = 'visto';
  execute pg_temp.e('crear', 'apagado');
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(pg_temp.e('cambiar', 'apagado')) and pg_temp.no_la_ve(pg_temp.e('apagar', e1));
end $$;

-- 3. En B, apagado: gana el último, aunque se mande lo visto. A sigue igual.
do $$
declare
  a constant text := pg_temp.enlace();
  e1 text;
begin
  perform pg_temp.soy('carla');
  perform app.fn_poner_foto_acta(pg_temp.k('acta-b'), pg_temp.k('f1b'), '{"foto": null}');
  perform app.fn_poner_foto_acta(pg_temp.k('acta-b'), pg_temp.k('f2b'), '{"foto": null}');
  assert pg_temp.foto('b') = '2|Carla', pg_temp.foto('b');
  perform app.fn_quitar_foto_acta(pg_temp.k('acta-b'), '{"foto": {"subida_en": "2026-01-01T00:00:00Z"}}');
  assert pg_temp.foto('b') = '' and pg_temp.foto() = '1|Ana', pg_temp.foto();
  execute pg_temp.e('crear', 'apagado', null, 'b');
  e1 := pg_temp.enlace('b');
  execute pg_temp.e('cambiar', 'apagado', null, 'b');
  assert pg_temp.enlace('b') is distinct from e1;
  execute pg_temp.e('apagar', e1, null, 'b');
  assert pg_temp.enlace('b') is null and pg_temp.enlace() = a;
end $$;
reset role;

-- 4. Dora modera con su cuenta, sin ser jefa ni suplente: apagado, como antes; encendido, la misma regla (1339).
\ir lib/quirofano_dora.sql
create function pg_temp.guarda_dora() returns void language plpgsql as $$
declare
  a constant text := pg_temp.enlace();
begin
  perform pg_temp.soy('dora');
  perform app.fn_quitar_foto_acta(pg_temp.k('acta-a'), '{"foto": null}', pg_temp.k('dora-q'));
  perform app.fn_poner_foto_acta(pg_temp.k('acta-a'), pg_temp.k('f4a'), '{"foto": null}', pg_temp.k('dora-f'));
  execute pg_temp.e('cambiar', 'apagado', 'dora-e');
  assert pg_temp.foto() = '4|Dora' and pg_temp.enlace() is distinct from a, pg_temp.foto();
end $$;
grant execute on all functions in schema pg_temp to public;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', false);
set local role authenticated;
select pg_temp.guarda_dora();
reset role;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', true);
set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format('select app.fn_poner_foto_acta(%L, %L, ''{"foto": null}'')', pg_temp.k('acta-a'), pg_temp.k('f1a'))) like 'foto|%|Dora';
  assert pg_temp.choque(pg_temp.e('apagar', 'e0000000-0000-4000-8000-000000000000')) = 'enlace|' || pg_temp.enlace() || '|Dora';
  perform pg_temp.soy('dora');
  assert pg_temp.choque(pg_temp.e('cambiar', 'apagado')) like 'enlace|%|Dora';
  execute pg_temp.e('apagar', pg_temp.enlace());
  assert pg_temp.choque(format('select app.fn_reservar_foto_acta(%L, ''image/jpeg'', 1000, ''{"foto": null}'')', pg_temp.k('acta-a'))) like 'foto|%|Dora';
  perform app.fn_quitar_foto_acta(pg_temp.k('acta-a'), pg_temp.vista());
  assert pg_temp.foto() = '' and pg_temp.enlace() is null, pg_temp.foto();
end $$;
reset role;

rollback;
