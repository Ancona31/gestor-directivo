-- Censo, pase de visita y valoraciones de una lista de internamientos (1542 a 1544): es la lectura completa recortada a la lista.
-- Nada = todos, vacía = ninguno, y un id de otro servicio del mismo hospital («e»), de otro hospital («b») o de un egresado no sale.
begin;
\ir lib/dos_hospitales.sql

set local session_replication_role = replica;
do $$
declare h text; n int;
begin
  foreach h in array array['a', 'b', 'e'] loop
    for n in 2..4 loop  -- el 4 ya salió
      perform pg_temp.agregar(h, 'pacientes', jsonb_build_object('id', n, 'nombre_completo', 'Paciente ' || n, 'provisional', true, 'fusionado_en_id', null));
      perform pg_temp.agregar(h, 'estancias', jsonb_build_object('id', n, 'paciente_id', n, 'clave_idempotencia', n, 'cama', 'L-' || n, 'edad_al_ingreso', 30,
        'ingreso_en', now() - interval '9 days', 'reingreso_de_id', null, 'ingreso_de_cirugia_id', null, 'suplente_cirujano_id', null, 'suplente_de_id', null)
        || case when n = 4 then jsonb_build_object('egreso_en', now(), 'egreso_capturado_en', now(), 'egreso_tipo', 'alta', 'egreso_registrado_por', 5) else '{}' end);
      perform pg_temp.agregar(h, 'pendientes', jsonb_build_object('id', 10 + n, 'estancia_id', n, 'tipo', 'vpo', 'origen', 'manual', 'anterior_id', null));
      perform pg_temp.agregar(h, 'pendientes', jsonb_build_object('id', 20 + n, 'estancia_id', n, 'tipo', 'ecg', 'origen', 'manual', 'anterior_id', null,
        'estado', 'resuelto', 'cerrado_en', now(), 'cerrado_por', 5, 'cierre_decision', 'hecho'));
      perform pg_temp.agregar(h, 'pase_vistos', jsonb_build_object('id', n, 'estancia_id', n, 'clave_idempotencia', n, 'persona_id', 5, 'anulado_en', null, 'visto_en', now() - interval '1 day',
        'fecha', (now() at time zone 'America/Mexico_City')::date - 1));
      perform pg_temp.agregar(h, 'valoracion_vueltas', jsonb_build_object('id', n, 'estancia_id', n, 'madre_id', 10 + n, 'nodo_id', 20 + n, 'clave_idempotencia', n,
        'tipo', 'vpo', 'quien', 'Medicina interna', 'respuesta', 'sin_pendientes', 'motivo', 'Sin contraindicación ' || n, 'valoracion_id', null, 'siguiente', null,
        'pasa_a', null, 'anulada_en', null, 'anulada_por', null, 'anulada_motivo', null));
    end loop;
  end loop;
end $$;
set local session_replication_role = origin;

-- Lo que debe contestar: la completa, con cada lista de internamientos recortada.
create function pg_temp.recortada(completa jsonb, campos text[], lista uuid[]) returns jsonb language sql stable as $$
  select completa || (select jsonb_object_agg(k, coalesce(
           (select jsonb_agg(r order by o) from jsonb_array_elements(completa -> k) with ordinality x (r, o)
             where case when jsonb_typeof(r) = 'string' then r #>> '{}' else r ->> 'estancia_id' end = any (lista::text[])), '[]'))
    from unnest(campos) k) $$;
create function pg_temp.lectura(f text, lista text) returns jsonb language plpgsql as $$
declare r jsonb;
begin execute format('select app.%I(%s)', f, lista) into r; return r; end $$;
grant execute on function pg_temp.entrar(text, text), pg_temp.recortada(jsonb, text[], uuid[]), pg_temp.lectura(text, text) to authenticated;

set local role authenticated;
do $$
declare
  quien text; l record; d record; completa jsonb; parte jsonb; esperada jsonb;
  propios uuid[] := array[pg_temp.id_de('a', 2), pg_temp.id_de('a', 3)];
  ajenos uuid[] := array[pg_temp.id_de('e', 2), pg_temp.id_de('e', 4), pg_temp.id_de('b', 2), pg_temp.id_de('b', 4), pg_temp.id_de('a', 4),
                         '99999999-0000-4000-8000-000000000099'];
begin
  foreach quien in array array['jefe', 'medico_base', 'residente'] loop
    perform pg_temp.entrar('a', quien);
    for d in select * from (values ('censo_del_dia', '{pacientes}'::text[]), ('pase_de_visita', '{vistos,ultimos,ayer_sin_ver}'),
                                   ('hilos_de_valoracion', '{nodos,recomendaciones,decisiones_recientes,anteriores}')) v (f, campos) loop
      completa := pg_temp.lectura(d.f, '');
      assert pg_temp.lectura(d.f, 'null') = completa, format('%s, %s: nulo es lo mismo que no mandar lista', quien, d.f);
      assert position(ajenos[1]::text in completa::text) = 0 and position(ajenos[3]::text in completa::text) = 0, format('%s, %s: la completa no trae ajenos', quien, d.f);
      for l in select * from (values ('propios', propios, true), ('uno', propios[1:1], true), ('vacía', '{}'::uuid[], false), ('solo ajenos', ajenos, false),
                                     ('mezcla', ajenos[1:3] || propios || ajenos[4:6], true), ('con nulo y repetido', propios || null::uuid || propios, true)) v (nombre, ids, trae) loop
        parte := pg_temp.lectura(d.f, quote_literal(l.ids) || '::uuid[]');
        esperada := pg_temp.recortada(completa, d.campos, array(select i from unnest(l.ids) i where i is not null));
        -- Las camas libres del servicio, solo sin lista (1580).
        if d.f = 'censo_del_dia' then
          assert jsonb_typeof(completa -> 'camas_libres') = 'array', 'camas libres';
          esperada := jsonb_set(esperada, '{camas_libres}', 'null');
        end if;
        assert parte = esperada, format('%s, %s, lista %s: no es la completa recortada: %s', quien, d.f, l.nombre, parte);
        -- Con renglones sembrados: una lista que siempre sale vacía no comprueba nada.
        assert (select bool_or(jsonb_array_length(parte -> k) > 0) from unnest(d.campos) k) = l.trae, format('%s, %s, lista %s: ¿trae renglones?', quien, d.f, l.nombre);
      end loop;
    end loop;
  end loop;

  -- La vecina, con los ids del «a»: nada suyo.
  perform pg_temp.entrar('b', 'jefe');
  for d in select * from (values ('censo_del_dia'), ('pase_de_visita'), ('hilos_de_valoracion')) v (f) loop
    assert pg_temp.lectura(d.f, quote_literal(propios) || '::uuid[]') = pg_temp.lectura(d.f, '''{}''::uuid[]'), d.f || ': el otro hospital no lee nada con estos ids';
  end loop;
  assert not exists (select from app.censo_filas(propios)), 'los renglones del censo, tampoco';
  assert not exists (select from app.labs_ultimos_de(propios)), 'ni los laboratorios';
end $$;
reset role;

-- Una sola firma de cada una, y cerradas para quien no entró.
do $$
declare f text;
begin
  foreach f in array array['censo_del_dia', 'pase_de_visita', 'hilos_de_valoracion'] loop
    assert (select count(*) from pg_proc where pronamespace = 'app'::regnamespace and proname = f) = 1, f || ': una sola firma';
    assert not has_function_privilege('anon', format('app.%I(uuid[])', f), 'execute'), f || ': no para anon';
  end loop;
end $$;
rollback;
