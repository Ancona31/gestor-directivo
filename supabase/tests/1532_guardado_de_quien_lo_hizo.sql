-- 1532 · Un guardado solo queda a nombre de quien lo hizo: si la pantalla de donde sale es de otra persona que la que está en el equipo,
-- no se guarda. Con dos hospitales y todos los tipos de cuenta.
begin;
\ir lib/dos_hospitales.sql

-- De quién dice ser la pantalla, como lo manda la app (src/lib/navegacion/persona-de-la-peticion.ts).
create function pg_temp.pantalla_de(dato text) returns void language sql as $$
  select set_config('request.headers', case when dato is null then '{"host": "x"}' else jsonb_build_object('host', 'x', 'x-persona-de-la-pestana', dato)::text end, true) $$;
create function pg_temp.resumen(h text, n int) returns text language sql security definer as $$ select app.resumen_de_persona(pg_temp.id_de(h, n)) $$;
-- 'pasa', o la pista y el código del rechazo.
create function pg_temp.pregunta(que text) returns text language plpgsql as $$
declare
  v_pista text;
begin
  execute que;
  return 'pasa';
exception when others then
  get stacked diagnostics v_pista = pg_exception_hint;
  return v_pista || ' ' || sqlstate || ' ' || sqlerrm;
end $$;
create function pg_temp.rechazo() returns text language sql immutable as $$ select 'otra_persona 42501 Tu sesión terminó. Vuelve a entrar para seguir.' $$;
grant execute on all functions in schema pg_temp to public;

do $$
begin
  assert app.resumen_de_persona('6f1a3c52-0000-4000-8000-000000000001') = 'Djg_iytkSLZzUsVzVpxzLl', 'no es el resumen que usa la app';
  assert not has_function_privilege('authenticated', 'app.resumen_de_persona(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'app.revisar_persona(uuid, boolean)', 'execute'), 'son internas';
end $$;

set local role authenticated;
do $$
declare
  h text;
  p record;
  v_otra int;
  v_nadie text[] := '{}';
  v_quien constant text := 'select app.sesion(), app.jefe(), app.es_moderador()';
begin
  foreach h in array array['a', 'b', 'e', 'f'] loop
    for p in select * from personas loop
      perform pg_temp.entrar(h, p.quien);
      -- En la computadora del piso está el residente (5).
      v_otra := case when p.n in (5, 8) then 4 else 5 end;
      perform pg_temp.pantalla_de(pg_temp.resumen(h, case p.n when 8 then 5 else p.n end));
      assert pg_temp.pregunta(v_quien) = 'pasa', format('%s %s: lo suyo debe pasar', h, p.quien);
      -- El moderador modera en un solo servicio de su hospital: en el otro no es nadie, y nada se guarda a su nombre.
      if (app.sesion()).id is null and (app.jefe()).id is null and not app.es_moderador() then
        v_nadie := v_nadie || (h || ' ' || p.quien);
        continue;
      end if;
      perform pg_temp.pantalla_de(pg_temp.resumen(h, v_otra));
      assert pg_temp.pregunta(v_quien) = pg_temp.rechazo(), format('%s %s: lo de otra persona del servicio', h, p.quien);
      -- La misma persona de prueba, en los otros servicios y en el otro hospital.
      for v_otra in 1..4 loop
        continue when substr('abef', v_otra, 1) = h;
        perform pg_temp.pantalla_de(pg_temp.resumen(substr('abef', v_otra, 1), case p.n when 8 then 5 else p.n end));
        assert pg_temp.pregunta(v_quien) = pg_temp.rechazo(), format('%s %s: lo de la vecina', h, p.quien);
      end loop;
      -- Lo que llega sin decir de quién es (leer, o una app de antes) sigue igual.
      perform pg_temp.pantalla_de(null);
      assert pg_temp.pregunta(v_quien) = 'pasa', format('%s %s: sin el dato', h, p.quien);
      -- Un guardado que no supo decirlo: solo se detiene donde varias personas usan el mismo equipo.
      perform pg_temp.pantalla_de('sin-decir');
      assert pg_temp.pregunta(v_quien) = case p.n when 8 then pg_temp.rechazo() else 'pasa' end, format('%s %s: sin decir', h, p.quien);
    end loop;
  end loop;
  assert v_nadie = array['e moderador', 'f moderador'], 'sin revisar: ' || v_nadie::text;
end $$;

-- Un guardado de verdad en la computadora del piso: lo del residente entra a su nombre; lo de quien estaba antes no entra.
do $$
declare
  h text;
  v_guardar text;
begin
  foreach h in array array['a', 'b'] loop
    v_guardar := format('select app.fn_actualizacion_diaria(p_clave_idempotencia => %L, p_estancia => %L, p_valor => ''sigue_igual'', p_nota => %L)',
      gen_random_uuid(), pg_temp.id_de(h), 'Nota ficticia');
    perform pg_temp.entrar(h, 'computadora');
    perform pg_temp.pantalla_de(pg_temp.resumen(h, 4));
    assert pg_temp.pregunta(v_guardar) = pg_temp.rechazo(), h || ': no debe guardarse';
    perform pg_temp.pantalla_de(pg_temp.resumen(h, 5));
    assert pg_temp.pregunta(v_guardar) = 'pasa', h || ': lo suyo se guarda: ' || pg_temp.pregunta(v_guardar);
  end loop;
end $$;
reset role;
do $$
begin
  assert (select count(*) = 2 and bool_and(a.creado_por = pg_temp.id_de(left(a.estancia_id::text, 1), 5))
            from public.pendiente_actualizaciones a where a.texto = 'Nota ficticia'), 'una por hospital, a nombre de quien está';
end $$;

-- Quién firma sale de una de las tres funciones que revisan. Una función nueva que lo lea directo de la sesión no lo revisaría:
-- que use app.personal_actual() o app.sesion(). Aquí, las que ya lo leían para entrar, bloquear, su PIN y sus equipos.
do $$
declare
  v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ' order by p.proname) into v
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('app', 'public', 'auditoria', 'privado') and p.prokind = 'f'
     and p.prosrc ~ 'sesiones_dispositivo' and p.prosrc ~ 'personal_declarado_id' and p.prosrc ~ 'auth\.uid\(\)'
     and p.prosrc !~ 'app\.(sesion|personal_actual|personal_declarado)\(\)'
     and p.proname <> all (array['sesion', 'declarar_personal', 'fn_bloquear_ahora', 'fn_cerrar_equipos_de', 'fn_desbloquear_con_pin', 'fn_desbloquear_piso',
       'fn_estado_sesion', 'fn_olvide_con_passkey', 'mi_primer_dia', 'persona_apariencia']);
  assert v is null, 'leen quién es sin revisarlo: ' || v;
end $$;
rollback;
