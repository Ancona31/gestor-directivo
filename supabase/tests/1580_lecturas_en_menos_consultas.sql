-- 1580 · La lectura de unos cuantos pacientes en menos consultas trae lo mismo que sus funciones sueltas y nada de otro hospital.
begin;
\ir lib/dos_hospitales.sql

set local session_replication_role = replica;
do $$
declare h text; n int;
begin
  foreach h in array array['a', 'b', 'e'] loop
    for n in 2..4 loop  -- el 4 ya salió
      perform pg_temp.agregar(h, 'pacientes', jsonb_build_object('id', n, 'nombre_completo', 'Paciente ' || n, 'provisional', true, 'fusionado_en_id', null));
      perform pg_temp.agregar(h, 'estancias', jsonb_build_object('id', n, 'paciente_id', n, 'clave_idempotencia', n, 'edad_al_ingreso', 30,
        'cama', 'c-' || n, 'ingreso_en', now() - make_interval(days => 5), 'reingreso_de_id', null, 'ingreso_de_cirugia_id', null,
        'suplente_cirujano_id', null, 'suplente_de_id', null)
        || case when n = 4 then jsonb_build_object('egreso_en', now(), 'egreso_capturado_en', now(), 'egreso_tipo', 'alta', 'egreso_registrado_por', 5) else '{}' end);
      -- Algo nuevo desde el último pase, en cada uno.
      perform pg_temp.agregar(h, 'pendientes', jsonb_build_object('id', 60 + n, 'estancia_id', n, 'tipo', 'otro', 'origen', 'manual', 'anterior_id', null,
        'descripcion', 'Prueba', 'estado', 'resuelto', 'cerrado_en', now() - interval '1 minute', 'cerrado_por', 5));
    end loop;
  end loop;
end $$;
set local session_replication_role = origin;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
do $$
declare
  h text; quien text; yo uuid[]; lista uuid[]; ajenos uuid[]; v jsonb; x jsonb;
begin
  foreach h in array array['a', 'b', 'e'] loop
    yo := array(select pg_temp.id_de(h, n) from generate_series(1, 4) n);
    ajenos := array(select pg_temp.id_de(o, n) from unnest(array['a', 'b', 'e']) o, generate_series(1, 4) n where o <> h);
    foreach quien in array array['jefe', 'medico_base', 'residente'] loop
      perform pg_temp.entrar(h, quien);
      -- Con la lista de siempre, y con la de otros hospitales dentro: es lo mismo, y de los otros no viene nadie.
      for lista in select yo[1:2] union all select yo[1:2] || ajenos loop
        v := app.piezas_del_censo(lista);
        assert v -> 'asignaciones' = app.asignaciones_de_pendientes() and v -> 'solicitudes' = app.solicitudes_de_pendientes()
           and v -> 'altas' = app.altas_iniciadas_vigentes() and v -> 'demoras' = app.demoras_de_alta()
           and v -> 'por_completar' = app.ingresos_por_completar() and v -> 'sin_contestar' = app.antecedentes_sin_contestar()
           and v -> 'prioritarios' = app.prioritarios() and v -> 'orden' = to_jsonb(app.orden_del_censo()), format('%s de %s: las del servicio', quien, h);
        assert v -> 'hilos' = app.hilos_de_valoracion(yo[1:2]) and v -> 'donadores' = app.donadores_de_pacientes(yo[1:2]), format('%s de %s: las de la lista', quien, h);
        assert (select count(*) from jsonb_object_keys(v)) = 10, 'una pieza nueva se compara aquí';
        assert not exists (select from unnest(ajenos) a where v::text like '%' || a || '%'), format('%s de %s: trae algo de otro', quien, h);
      end loop;
      -- Lo nuevo desde el último pase: el de cada uno es el mismo solo que con todos.
      x := app.novedades_del_pase();
      assert x ? yo[2]::text and x ? yo[3]::text and not x ? yo[4]::text, format('%s de %s: la siembra: %s', quien, h, x);
      assert app.novedades_del_pase(yo[2:2]) = jsonb_build_object(yo[2], x -> yo[2]::text), format('%s de %s: solo el suyo', quien, h);
      assert app.novedades_del_pase(yo[4:4] || ajenos) = '{}' and app.novedades_del_pase('{}') = '{}', format('%s de %s: ni quien salió ni los de otro', quien, h);
      -- El censo de unos cuantos no cuenta las camas libres; lo demás del servicio es igual.
      v := app.censo_del_dia(yo[2:2]);
      x := app.censo_del_dia();
      assert v -> 'camas_libres' = 'null' and jsonb_typeof(x -> 'camas_libres') = 'array', 'camas libres';
      assert v - 'pacientes' - 'camas_libres' = x - 'pacientes' - 'camas_libres', format('%s de %s: lo del servicio', quien, h);
      assert v -> 'pacientes' = (select jsonb_agg(p) from jsonb_array_elements(x -> 'pacientes') p where p ->> 'estancia_id' = yo[2]::text), 'su renglón';
    end loop;
  end loop;
  -- Sin sesión no se lee.
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true);
  foreach h in array array['app.piezas_del_censo(''{}'')', 'app.novedades_del_pase()'] loop
    begin
      execute 'select ' || h;
      raise 'sin sesión se leyó %', h;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;
reset role;
do $$
begin
  assert not exists (select from unnest(array['app.piezas_del_censo(uuid[])', 'app.novedades_del_pase(uuid[])']) f, unnest(array['anon', 'service_role']) r
                      where has_function_privilege(r, f, 'execute')), 'solo con sesión';
  assert (select count(*) from pg_proc where proname = 'novedades_del_pase') = 1, 'una sola';
end $$;
rollback;
