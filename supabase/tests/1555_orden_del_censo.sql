-- 1555 · Quiénes están en el censo y en qué orden, para poner en su lugar el renglón de quien cambió. Dos hospitales y, en el primero, dos servicios.
begin;
\ir lib/dos_hospitales.sql

set local session_replication_role = replica;
do $$
declare h text; n int;
begin
  foreach h in array array['a', 'b', 'e'] loop
    for n in 2..7 loop  -- el 7 ya salió; 3 y 4 no tienen cama; 5 y 6, la misma
      perform pg_temp.agregar(h, 'pacientes', jsonb_build_object('id', n, 'nombre_completo', 'Paciente ' || n, 'provisional', true, 'fusionado_en_id', null));
      perform pg_temp.agregar(h, 'estancias', jsonb_build_object('id', n, 'paciente_id', n, 'clave_idempotencia', n, 'edad_al_ingreso', 30,
        'cama', case when n in (3, 4) then null when n in (5, 6) then 'B-1' else 'c-' || (9 - n) end, 'ingreso_en', now() - make_interval(days => n),
        'reingreso_de_id', null, 'ingreso_de_cirugia_id', null, 'suplente_cirujano_id', null, 'suplente_de_id', null)
        || case when n = 7 then jsonb_build_object('egreso_en', now(), 'egreso_capturado_en', now(), 'egreso_tipo', 'alta', 'egreso_registrado_por', 5) else '{}' end);
    end loop;
  end loop;
end $$;
set local session_replication_role = origin;
create function pg_temp.del_censo() returns uuid[] language sql stable as $$
  select array_agg((p ->> 'estancia_id')::uuid order by o) from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') with ordinality x (p, o) $$;
create function pg_temp.renglones() returns jsonb language sql stable as $$ select jsonb_object_agg(estancia_id, fila) from app.censo_filas() $$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
do $$
declare h text; quien text; v uuid[];
begin
  foreach h in array array['a', 'b', 'e'] loop
    foreach quien in array array['jefe', 'medico_base', 'residente'] loop
      perform pg_temp.entrar(h, quien);
      v := app.orden_del_censo();
      assert cardinality(v) >= 5 and v = pg_temp.del_censo(), format('%s de %s: no es el orden del censo: %s', quien, h, v);
      -- Sin cama, al final, del ingreso más viejo al más nuevo; en la misma cama, igual.
      assert v[cardinality(v) - 1:] = array[pg_temp.id_de(h, 4), pg_temp.id_de(h, 3)], format('%s: los que esperan cama: %s', h, v);
      assert array_position(v, pg_temp.id_de(h, 6)) = array_position(v, pg_temp.id_de(h, 5)) - 1, format('%s: los de la misma cama: %s', h, v);
      assert not pg_temp.id_de(h, 7) = any (v), h || ': quien ya salió no está';
      assert not v && (select array_agg(pg_temp.id_de(x, n)) from unnest(array['a', 'b', 'e']) x, generate_series(1, 7) n where x <> h), h || ': ni los de otro servicio';
    end loop;
  end loop;
  -- Sin sesión no hay servicio: nadie.
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true);
  assert app.orden_del_censo() = '{}', 'sin sesión';
end $$;
reset role;

-- Lo que le pasa a un paciente solo mueve su renglón, y se anota con su nombre: por eso basta con volver a leerlo a él.
do $$
declare antes jsonb; despues jsonb; dos uuid := pg_temp.id_de('a', 2); otros text; anotado text; ya text[];
begin
  perform pg_temp.entrar('a', 'jefe');
  antes := pg_temp.renglones();
  -- La siembra también anota, en esta misma transacción.
  select array_agg(format('%s/%s', r.clase, r.sujeto)) into ya from privado.registro_cambios r where r.tx = pg_current_xact_id();
  assert not format('paciente/%s', dos) = any (ya), 'la siembra no debe anotar al 2';
  update public.estancias set cama = 'A-0', grave = true, grave_motivo = 'Prueba', grave_desde = now() where id = dos;
  perform pg_temp.agregar('a', 'pendientes', jsonb_build_object('id', 52, 'estancia_id', 2, 'tipo', 'vpo', 'origen', 'manual', 'anterior_id', null));
  update public.pacientes set nombre_completo = 'Otro Nombre' where id = (select paciente_id from public.estancias where id = dos);
  despues := pg_temp.renglones();
  select string_agg(k, ', ') into otros from jsonb_object_keys(antes || despues) k where k <> dos::text and antes -> k is distinct from despues -> k;
  assert otros is null, 'cambió el renglón de otro: ' || otros;
  assert antes -> dos::text is distinct from despues -> dos::text and app.orden_del_censo() = pg_temp.del_censo(), 'el suyo sí, y su lugar';
  select string_agg(distinct format('%s/%s', r.clase, r.sujeto), ', ') into anotado from privado.registro_cambios r
   where r.tx = pg_current_xact_id() and r.clase in ('paciente', 'pendiente', 'estudio', 'persona', 'guardia', 'ajuste') and r.sujeto is distinct from dos
     and not format('%s/%s', r.clase, r.sujeto) = any (ya);
  assert anotado is null, 'se anotó también: ' || anotado;
  assert exists (select from privado.registro_cambios r where r.tx = pg_current_xact_id() and r.sujeto = dos), 'sin anotar';
  assert not has_function_privilege('anon', 'app.orden_del_censo()', 'execute') and not has_function_privilege('service_role', 'app.orden_del_censo()', 'execute');
end $$;
rollback;
