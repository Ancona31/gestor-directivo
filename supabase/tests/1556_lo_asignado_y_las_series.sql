-- 1556 · Lo asignado a quien mira y las series: qué se anota cuando algo entra, sale o vuelve a esas listas, y qué guardados no las tocan. Dos hospitales.
begin;
\ir lib/dos_hospitales.sql
-- Lo anotado desde la última vez, sin lo de siempre (paciente, pendiente…).
create function pg_temp.nuevo() returns text language plpgsql as $$
declare v text;
begin
  select string_agg(distinct format('%s:%s:%s:%s', r.alcance, r.clase, r.servicio_id, r.sujeto), ' ') into v
    from privado.registro_cambios r where r.clase in ('asignado', 'serie');
  delete from privado.registro_cambios;
  return coalesce(v, 'nada');
end $$;
create function pg_temp.toca(h text, clase text, sujeto uuid) returns text language sql immutable as $$
  select format('%s:%s:%s:%s', case clase when 'asignado' then 'persona' else 'servicio' end, clase, pg_temp.id_de(h), sujeto) $$;
-- Solo lo de anotar: las demás reglas de esas tablas no importan aquí.
do $$
declare t record;
begin
  for t in select c.oid::regclass as tabla, array_agg(g.tgname) as anota from pg_class c join pg_trigger g on g.tgrelid = c.oid and g.tgname ~ '^anotar_'
            where c.relnamespace = 'public'::regnamespace group by c.oid loop
    execute format('alter table %s disable trigger all', t.tabla);
    execute (select string_agg(format('alter table %s enable trigger %I', t.tabla, a), '; ') from unnest(t.anota) a);
  end loop;
end $$;

do $$
declare
  h text;
  yo uuid;
  paciente uuid;
  v text;
begin
  foreach h in array array['a', 'b', 'e'] loop
    yo := pg_temp.id_de(h, 5);
    paciente := pg_temp.id_de(h);
    delete from privado.registro_cambios;
    update public.pendiente_asignaciones set asignada_a = pg_temp.id_de(h, 4), retirada_en = null, retirada_por = null where servicio_id = pg_temp.id_de(h);
    perform pg_temp.nuevo();

    -- Lo de todos los días: un pendiente de quien sea, sin asignar y sin repetirse.
    perform pg_temp.agregar(h, 'pendientes', '{"id": 60, "tipo": "ecg", "origen": "manual", "anterior_id": null}');
    update public.pendientes set descripcion = 'otra cosa' where id = pg_temp.id_de(h, 60);
    update public.estancias set cama = 'Z-9' where id = paciente;
    assert exists (select from privado.registro_cambios where clase = 'pendiente' and sujeto = paciente), h || ': el pendiente sí se anota';
    v := pg_temp.nuevo();
    assert v = 'nada', format('%s: lo que no es de la lista no la toca: %s', h, v);

    -- Se lo asignan a otra persona: lo saben las dos, y nadie más.
    update public.pendiente_asignaciones set asignada_a = yo where servicio_id = pg_temp.id_de(h);
    v := pg_temp.nuevo();
    assert v = pg_temp.toca(h, 'asignado', pg_temp.id_de(h, 4)) || ' ' || pg_temp.toca(h, 'asignado', yo), format('%s: al asignar: %s', h, v);

    -- Se cierra y se reabre: sale de su lista y vuelve.
    update public.pendientes p set estado = case p.estado when 'abierto' then 'cancelado' else 'abierto' end::public.estado_pendiente, cerrado_en = case p.estado when 'abierto' then now() end
      from public.pendiente_asignaciones a where a.pendiente_id = p.id and a.servicio_id = pg_temp.id_de(h);
    v := pg_temp.nuevo();
    assert v = pg_temp.toca(h, 'asignado', yo), format('%s: al cerrar o reabrir: %s', h, v);

    -- El paciente sale o vuelve: las dos listas.
    update public.estancias set egreso_en = now(), egreso_capturado_en = now(), egreso_tipo = 'alta', egreso_registrado_por = yo where id = paciente and egreso_en is null;
    v := pg_temp.nuevo();
    assert v = pg_temp.toca(h, 'asignado', yo) || ' ' || pg_temp.toca(h, 'serie', paciente), format('%s: al salir: %s', h, v);
    update public.estancias set egreso_en = null, egreso_capturado_en = null, egreso_tipo = null, egreso_registrado_por = null where id = paciente;
    v := pg_temp.nuevo();
    assert v = pg_temp.toca(h, 'asignado', yo) || ' ' || pg_temp.toca(h, 'serie', paciente), format('%s: al volver: %s', h, v);

    -- Una serie cambia, o una de sus vueltas: todo el servicio, con su paciente.
    update public.pendiente_series set estado = estado where servicio_id = pg_temp.id_de(h);
    v := pg_temp.nuevo();
    assert v = pg_temp.toca(h, 'serie', paciente), format('%s: la serie: %s', h, v);
    update public.pendiente_serie_vueltas set motivo = motivo where servicio_id = pg_temp.id_de(h);
    v := pg_temp.nuevo();
    assert v = pg_temp.toca(h, 'serie', paciente), format('%s: su vuelta: %s', h, v);

    -- Ya no se le asigna: vuelve a cambiar su lista.
    delete from public.pendiente_asignaciones where servicio_id = pg_temp.id_de(h);
    v := pg_temp.nuevo();
    assert v = pg_temp.toca(h, 'asignado', yo), format('%s: al quitárselo: %s', h, v);
  end loop;
end $$;

-- «asignado» le llega solo a esa persona; ni a otra de su servicio ni al hospital vecino.
do $$
declare q record; v text;
begin
  for q in select h, quien from unnest(array['a', 'b', 'e']) h, unnest(array['residente', 'medico_base', 'jefe']) quien loop
    perform pg_temp.entrar(q.h, q.quien);
    select string_agg(t.alcance, ',') into v from app.temas_de_la_sesion() t where t.alcance = 'persona' and t.persona_id = pg_temp.id_de('a', 5);
    assert (v is not null) = (q.h = 'a' and q.quien = 'residente'), format('%s de %s: %s', q.quien, q.h, v);
  end loop;
  assert not has_function_privilege('authenticated', 'app.anotar_asignado()', 'execute') and not has_function_privilege('anon', 'app.anotar_serie()', 'execute');
end $$;
rollback;
