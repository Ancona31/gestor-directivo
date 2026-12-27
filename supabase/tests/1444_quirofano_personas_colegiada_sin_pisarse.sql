-- 1444 · Personas de la colegiada sin pisarse, con dos hospitales (lib/quirofano_dos_personas.sql). El mismo dato choca y
-- dice qué hay y quién, aunque viva en dos tablas; lo distinto se queda de los dos; si uno choca no se guarda ninguno;
-- apagado o sin lo visto, como antes; la vecina no la encuentra; quien modera sin ser jefe, la misma regla.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/quirofano_repetir.sql

insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.k('per-' || h), pg_temp.k('u' || h), pg_temp.k('s' || h), 'colegiada_medico', 'Uróloga Ficticia' from unnest(array['a', 'b']) h;
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  select pg_temp.k('per-' || h), pg_temp.k('u' || h), pg_temp.k('s' || h), 'colegiada_medico', 'Urología' from unnest(array['a', 'b']) h;
insert into t select a || h, s.id from unnest(array['a', 'b']) h cross join unnest(array['uro', 'cg']) a
  join public.servicios_hospital s on s.unidad_id = pg_temp.k('u' || h) and lower(s.abreviatura) = a and s.quitado_en is null;
create function pg_temp.p(h text default 'a') returns text language sql security definer as $$
  select concat_ws('|', p.nombre_completo, p.tipo, coalesce(f.cargo, '-'), lower(s.abreviatura), coalesce(f.correo, '-'),
                   coalesce(f.telegram_usuario, '-'), f.envio_enlace)
    from public.personal p left join public.colegiada_personas f on f.personal_id = p.id
    left join public.servicios_hospital s on s.id = f.servicio_hospital_id where p.id = pg_temp.k('per-' || h) $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
-- Repetir, cuando se perdió la respuesta.
do $$
declare
  g constant text := format('select app.fn_guardar_persona_colegiada(%L, %%L, %%s, %%L, %%s) - ''version''', pg_temp.k('per-a'));
  cargo constant text := format(g, '{"cargo": "Jefa"}', 'null', '{"cargo": null}', 'null');
  v text;
begin
  foreach v in array array['null', '{V}'] loop
    perform pg_temp.repite('nombre ' || v, 'ana', 'beto', format(g, '{"nombre": "De Ana"}', v, '{"nombre": "Uróloga Ficticia"}', '{K}'), cargo,
      format(g, '{"nombre": "De Beto"}', 'null', '{"nombre": "De Ana"}', 'null'),
      format(g, '{"nombre": "De Ana"}', 'null', '{"nombre": "De Beto"}', 'null'), 'nombre|De Beto|Beto');
    perform pg_temp.repite('correo ' || v, 'ana', 'beto', format(g, '{"correo": "ana@ejemplo.mx"}', v, '{"correo": null}', '{K}'), cargo,
      format(g, '{"correo": "beto@ejemplo.mx"}', 'null', '{"correo": "ana@ejemplo.mx"}', 'null'),
      format(g, '{"correo": "ana@ejemplo.mx"}', 'null', '{"correo": "beto@ejemplo.mx"}', 'null'), 'correo|beto@ejemplo.mx|-');
    -- Por dónde recibe el enlace: que Beto encienda el otro no choca; que apague el suyo, sí.
    perform pg_temp.repite('envío ' || v, 'ana', 'beto', format(g, '{"envio": "correo"}', v, '{"envio": "ninguno"}', '{K}'),
      format(g, '{"envio": "telegram"}', 'null', '{"envio": "ninguno"}', 'null'),
      format(g, '{"envio": "telegram"}', 'null', '{"envio": "ambos"}', 'null'),
      format(g, '{"envio": "ambos"}', 'null', '{"envio": "telegram"}', 'null'), 'envio|telegram|%');
  end loop;
end $$;

set local role authenticated;
do $$
declare
  q constant text := format('select app.fn_guardar_persona_colegiada(%L, %%L, %%L, %%L, %%L)', pg_temp.k('per-a'));
  uro constant uuid := pg_temp.t('uroa');
  cg constant uuid := pg_temp.t('cga');
  r jsonb;
begin
  perform pg_temp.soy('ana');
  assert app.directorio_colegiada() ->> 'zona' is not null;
  -- La primera vez aún no tiene ficha: se ve su servicio adivinado y lo demás, vacío.
  execute format(q, '{"cargo": "Adscrita"}', null, '{"cargo": null}', null);
  assert pg_temp.p() = 'Uróloga Ficticia|colegiada_medico|Adscrita|uro|-|-|ninguno', pg_temp.p();
  -- Nombre (personal): Beto, con la ficha abierta desde antes, se entera.
  execute format(q, '{"nombre": "De Ana"}', 1, '{"nombre": "Uróloga Ficticia"}', pg_temp.k('n1')) into r;
  assert r ->> 'nombre' = 'De Ana', r::text;
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(q, '{"nombre": "De Beto"}', 1, '{"nombre": "Uróloga Ficticia"}', null)) = 'nombre|De Ana|Ana';
  assert pg_temp.choque(format(q, '{"nombre": "De Ana"}', 1, '{"nombre": "Uróloga Ficticia"}', null)) = 'guardó';
  -- Cargo y correo: los dos, aunque la versión ya no sea la que vio.
  execute format(q, '{"cargo": "Jefa"}', 1, '{"cargo": "Adscrita"}', null);
  perform pg_temp.soy('ana');
  execute format(q, '{"correo": "ana@ejemplo.mx"}', 1, '{"correo": null}', null);
  assert pg_temp.p() = 'De Ana|colegiada_medico|Jefa|uro|ana@ejemplo.mx|-|ninguno', pg_temp.p();
  assert pg_temp.choque(format(q, '{"cargo": "Otra"}', 1, '{"cargo": "Adscrita"}', null)) = 'cargo|Jefa|Beto';
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(q, '{"correo": "beto@ejemplo.mx"}', null, '{"correo": null}', null)) = 'correo|ana@ejemplo.mx|-', 'la bitácora no guarda de quién es';
  -- Dos datos en un guardado: si uno choca, no queda ninguno.
  assert pg_temp.choque(format(q, '{"nombre": "Nueva de Beto", "cargo": "Otra"}', null, '{"nombre": "De Ana", "cargo": "Adscrita"}', null)) = 'cargo|Jefa|Beto';
  assert pg_temp.p() like 'De Ana|%|Jefa|%', pg_temp.p();
  -- Papel y servicio, que también van a Acceso.
  execute format(q, jsonb_build_object('servicio_hospital_id', cg), null, jsonb_build_object('servicio_hospital_id', uro), null);
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, jsonb_build_object('servicio_hospital_id', uro), null, jsonb_build_object('servicio_hospital_id', uro), null))
         = format('servicio_hospital_id|%s|Beto', cg);
  execute format(q, '{"papel": "asistente"}', null, '{"papel": "medico"}', null);
  assert pg_temp.p() like 'De Ana|colegiada_asistente|Jefa|cg|%', pg_temp.p();
  -- Por dónde recibe el enlace: Ana enciende correo y Beto, Telegram.
  execute format(q, '{"envio": "correo"}', null, '{"envio": "ninguno"}', null);
  perform pg_temp.soy('beto');
  execute format(q, '{"telegram": "@ficticia", "envio": "telegram"}', null, '{"telegram": null, "envio": "ninguno"}', null);
  assert pg_temp.p() like '%|@ficticia|ambos', pg_temp.p();
  perform pg_temp.soy('ana');
  execute format(q, '{"envio": "ninguno"}', null, '{"envio": "correo"}', null);
  assert pg_temp.p() like '%|telegram', pg_temp.p();
  -- «Poner lo mío»; y el primer guardado de Ana, repetido, no lo pisa.
  perform pg_temp.soy('beto');
  execute format(q, '{"nombre": "De Beto"}', null, '{"nombre": "De Ana"}', null);
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, '{"nombre": "De Ana"}', 1, '{"nombre": "Uróloga Ficticia"}', pg_temp.k('n1'))) = 'nombre|De Beto|Beto'
    and pg_temp.p() like 'De Beto|%', 'repetida';
  assert pg_temp.falla(format(q, '{"cargo": "x"}', null, '{"cama": 1}', null)) ->> 'pista' = 'visto';
  assert pg_temp.falla(format(q, '{"cargo": "x"}', null, '{}', null)) ->> 'pista' = 'falta_visto';
  assert pg_temp.falla(format(q, '{"envio": "ambos"}', null, '{}', null)) ->> 'pista' = 'falta_visto';
  -- Sin lo visto, como antes: la versión vieja se rechaza; sin versión, queda el último.
  assert pg_temp.falla(format(q, '{"cargo": "x"}', 1, null, null)) ->> 'pista' = 'conflicto_version';
  execute format(q, '{"cargo": "Última", "nombre": "Último Nombre"}', null, null, null);
  assert pg_temp.p() like 'Último Nombre|%|Última|%', pg_temp.p();
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(q, '{"nombre": "De Carla"}', null, '{"nombre": "Uróloga Ficticia"}', null));
end $$;

-- En B, apagado: queda el último, aunque se mande lo visto. A sigue igual.
do $$
declare
  a constant text := pg_temp.p();
begin
  perform pg_temp.soy('carla');
  perform app.fn_guardar_persona_colegiada(pg_temp.k('per-b'), '{"nombre": "Uno", "cargo": "Uno"}', null, '{"nombre": "x", "cargo": "x"}');
  perform app.fn_guardar_persona_colegiada(pg_temp.k('per-b'), '{"nombre": "Dos", "envio": "correo"}', null, '{"nombre": "x", "envio": "telegram"}');
  assert pg_temp.p('b') = 'Dos|colegiada_medico|Uno|uro|-|-|correo' and pg_temp.p() = a, pg_temp.p('b');
end $$;
reset role;

-- Dora modera con su cuenta, sin ser jefa ni suplente: apagado, como antes; encendido, la misma regla (1339).
\ir lib/quirofano_dora.sql
create function pg_temp.guarda_dora() returns void language plpgsql as $$
begin
  perform pg_temp.soy('dora');
  perform app.fn_guardar_persona_colegiada(pg_temp.k('per-a'), '{"nombre": "De Dora", "cargo": "Uno"}', null,
    '{"nombre": "x", "cargo": "x"}', pg_temp.k('dora-p'));
  assert pg_temp.p() like 'De Dora|%|Uno|%', pg_temp.p();
end $$;
grant execute on all functions in schema pg_temp to public;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', false);
set local role authenticated;
select pg_temp.guarda_dora();
reset role;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', true);
set local role authenticated;
do $$
declare
  q constant text := format('select app.fn_guardar_persona_colegiada(%L, %%L, null, %%L)', pg_temp.k('per-a'));
begin
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, '{"nombre": "De Ana"}', '{"nombre": "Último Nombre"}')) = 'nombre|De Dora|Dora';
  perform pg_temp.soy('dora');
  assert pg_temp.choque(format(q, '{"cargo": "Dos"}', '{"cargo": "Última"}')) = 'cargo|Uno|Dora';
  execute format(q, '{"cargo": "Dos"}', '{"cargo": "Uno"}');
  assert pg_temp.p() like 'De Dora|%|Dos|%', pg_temp.p();
end $$;
reset role;

rollback;
