-- 1594: en Piso, las claves de guardado, las llaves entre tablas y las tareas van por servicio.
-- Dos hospitales con dos servicios cada uno (lib/dos_hospitales.sql):
--  1. Cambiar el agregado: los dos avisos, y lo que no se pudo cambiar queda igual y se puede repetir.
--  2. La misma clave en los cuatro servicios guarda en cada uno lo suyo; repetida en el mismo, no repite nada.
--  3. Cada servicio lee solo lo suyo y no captura en un paciente de otro.
--  4. Cada llave rechaza un renglón de otro servicio; las que van al paciente, uno de otro hospital.
--  5. Las tareas van servicio por servicio: si uno falla, los demás avanzan.
begin;
\ir lib/dos_hospitales.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create function pg_temp.falla(f text) returns text language plpgsql as $$
begin
  execute f;
  return 'sin error';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;
create temp table hecho (de text primary key, id uuid) on commit drop;
grant select, insert on hecho to authenticated;

-- ── 1. Cambiar el agregado ─────────────────────────────────────────────────────
-- Un mismo NSS en el hospital «a»: dos pacientes del servicio «a» y uno del «e».
set local session_replication_role = replica;
select pg_temp.agregar(x.h, 'pacientes', jsonb_build_object('id', x.n, 'nss', '9900000777', 'agregado', x.agregado,
                                                            'nombre_completo', 'Paciente ' || x.agregado, 'fusionado_en_id', null))
  from (values ('a', 71, '1M1960OR'), ('a', 72, '2F1965OR'), ('e', 73, '1M1960PE'), ('b', 74, '1M1960PE')) x (h, n, agregado);
set local session_replication_role = origin;
create temp table antes on commit drop as select p.id, p.xmax::text as apartado, to_jsonb(p) as fila from public.pacientes p where p.nss = '9900000777';

select pg_temp.entrar('a', 'residente');
do $$
declare
  clave uuid := pg_temp.id_de('c', 700);
  r jsonb;
begin
  -- El otro paciente es del mismo servicio: el aviso de siempre.
  assert pg_temp.falla(format('select app.fn_actualizar_agregado(%L, ''9900000777'', ''1M1960OR'', ''2F1965OR'')', clave))
         = '23505 Ya hay otro paciente con ese NSS y ese agregado: si es la misma persona, elígela de la lista', 'mismo servicio';
  -- Es de otro servicio: revisar la credencial.
  assert pg_temp.falla(format('select app.fn_actualizar_agregado(%L, ''9900000777'', ''1M1960OR'', ''1M1960PE'')', clave))
         = '22023 No se pudo cambiar el agregado. Revisa el NSS y el agregado en su credencial.', 'otro servicio';
  -- El guardado de otro servicio se responde igual que uno que no existe, y su renglón no se aparta.
  assert pg_temp.falla(format('select app.fn_actualizar_agregado(%L, ''9900000777'', ''1M1960PE'', ''1M1961PE'')', clave))
         = pg_temp.falla(format('select app.fn_actualizar_agregado(%L, ''9900000777'', ''3M1990OR'', ''1M1961PE'')', clave)), 'guardado en otro servicio';
  assert not exists (select from antes x join public.pacientes p using (id) where to_jsonb(p) <> x.fila), 'nada cambió';
  assert not exists (select from antes x join public.pacientes p using (id) where x.id = pg_temp.id_de('e', 73) and p.xmax::text <> x.apartado), 'no se aparta';
  assert not exists (select from public.pacientes_agregados_cambiados where clave_idempotencia = clave), 'sin registro';
  -- Corregido, el mismo envío se guarda; en el otro hospital ese agregado no estorba.
  r := app.fn_actualizar_agregado(clave, '9900000777', '1M1960OR', '1M1960ES');
  assert r ->> 'resultado' = 'actualizado' and r ->> 'paciente_id' = pg_temp.id_de('a', 71)::text, r::text;
  assert app.fn_actualizar_agregado(clave, '9900000777', '1M1960OR', '1M1960ES') ->> 'resultado' = 'repetida';
end $$;
-- Quien ya estuvo internado en el servicio cuenta como suyo, aunque lo haya registrado otro.
set local session_replication_role = replica;
select pg_temp.agregar('a', 'estancias', jsonb_build_object('id', 73, 'cama', 'Z-1', 'edad_al_ingreso', 66, 'ingreso_en', now() - interval '9 days',
  'egreso_en', now() - interval '8 days', 'egreso_tipo', 'alta', 'egreso_medio', 'propios_medios', 'diagnostico_texto', 'Fractura', 'medico_tratante_id', 4, 'reingreso_de_id', null, 'suplente_cirujano_id', null,
  'suplente_de_id', null, 'rol_previo_personal_id', null, 'ingreso_de_cirugia_id', null, 'paciente_id', pg_temp.id_de('e', 73), 'clave_idempotencia', gen_random_uuid()));
set local session_replication_role = origin;
do $$
begin
  assert pg_temp.falla('select app.fn_actualizar_agregado(gen_random_uuid(), ''9900000777'', ''1M1960ES'', ''1M1960PE'')') ~ '^23505 Ya hay otro paciente', 'ya estuvo aquí';
end $$;

-- ── 2. La misma clave en los cuatro ────────────────────────────────────────────
do $$
declare
  h text;
  vez int;
  v uuid;
  toma timestamptz := now() - interval '1 hour';
begin
  foreach h in array array['a', 'e', 'b', 'f'] loop
    perform pg_temp.entrar(h, 'residente');
    for vez in 1..2 loop
      v := (app.fn_ingresar_paciente(p_clave_idempotencia => pg_temp.id_de('c', 801), p_nombre_completo => 'Paciente Prueba ' || h, p_via_ingreso => 'urgencias',
              p_nss => '9900000888', p_agregado => case when h in ('a', 'b') then '1M1970OR' else '2F1972OR' end, p_diagnostico_cie10 => 'T14.2',
              p_diagnostico_texto => 'Fractura', p_requiere_protocolo => false, p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
              p_anticoagulante => false, p_ingreso_en => now() - interval '3 hours') ->> 'estancia_id')::uuid;
      if vez = 1 then insert into hecho values (h, v); end if;
      assert v = (select id from hecho x where x.de = h), 'ingreso repetido en ' || h;
      perform app.fn_capturar_laboratorios(p_estancia => v, p_hb => 12, p_tomado_en => toma, p_clave_idempotencia => pg_temp.id_de('c', 802));
      perform app.fn_agregar_laboratorio(p_estancia => v, p_nombre => 'Sodio', p_valor => '140', p_tomado_en => toma, p_clave_idempotencia => pg_temp.id_de('c', 803));
      perform app.fn_capturar_bateria(p_estancia => v, p_tomado_en => toma, p_clave_idempotencia => pg_temp.id_de('c', 804), p_fijos => '{"hb": 11}');
    end loop;
    for vez in 1..2 loop
      perform app.fn_sale_de_unidad(p_estancia => v, p_destino => 'Otro hospital', p_motivo => 'estudio', p_clave_idempotencia => pg_temp.id_de('c', 805));
    end loop;
    for vez in 1..2 loop
      perform app.fn_regreso_a_unidad(p_estancia => v, p_clave_idempotencia => pg_temp.id_de('c', 806));
    end loop;
    -- La clave que la app arma sola con el ingreso también es de su servicio.
    perform app.fn_completar_ingreso(p_estancia => v, p_glucosa => 90, p_labs_tomados_en => toma);
  end loop;
end $$;

do $$
declare
  t record;
  n int;
  s int;
begin
  for t in select * from (values ('estancias', 'clave_idempotencia', 801), ('laboratorios', 'clave_idempotencia', 802),
                                 ('laboratorios_personalizados', 'clave_idempotencia', 803), ('baterias_laboratorio', 'clave_idempotencia', 804),
                                 ('salidas_de_unidad', 'clave_salida', 805), ('salidas_de_unidad', 'clave_regreso', 806)) x (tabla, columna, clave) loop
    execute format('select count(*), count(distinct servicio_id) from public.%I where %I = %L', t.tabla, t.columna, pg_temp.id_de('c', t.clave)) into n, s;
    assert n = 4 and s = 4, format('%s.%s: %s renglones en %s servicios', t.tabla, t.columna, n, s);
  end loop;
  assert not exists (select from public.laboratorios l join hecho x on x.id = l.estancia_id where l.servicio_id <> pg_temp.id_de(x.de)), 'cada laboratorio con su paciente';
  assert (select count(distinct paciente_id) from public.estancias e join hecho x on x.id = e.id) = 4;
end $$;

-- ── 3. La vecina ───────────────────────────────────────────────────────────────
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;
do $$
declare
  h text;
  o record;
begin
  foreach h in array array['a', 'e', 'b', 'f'] loop
    perform pg_temp.entrar(h, 'residente');
    assert (select count(*) from public.estancias where clave_idempotencia = pg_temp.id_de('c', 801)) = 1, 'estancias que lee ' || h;
    assert (select count(*) from public.laboratorios where clave_idempotencia = pg_temp.id_de('c', 802)) = 1, 'laboratorios que lee ' || h;
    assert (select count(*) from public.salidas_de_unidad where clave_salida = pg_temp.id_de('c', 805)) = 1, 'salidas que lee ' || h;
    for o in select * from hecho x where x.de <> h loop
      assert pg_temp.falla(format('select app.fn_capturar_laboratorios(p_estancia => %L, p_hb => 9, p_tomado_en => now(), p_clave_idempotencia => %L)', o.id, pg_temp.id_de('c', 802)))
             not like 'sin error', h || ' capturó en ' || o.de;
    end loop;
  end loop;
end $$;
reset role;

-- ── 4. Las llaves ──────────────────────────────────────────────────────────────
do $$
declare
  k record;
  r record;
  h text;
  dijo text;
  mal text := '';
  n int := 0;
begin
  for k in select distinct c.conrelid::regclass as tabla from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace loop
    execute format('alter table %s disable trigger user', k.tabla);
  end loop;
  for k in
    select c.conname, c.conrelid::regclass as tabla, c.confrelid::regclass as destino, u.columnas,
           coalesce((select x from unnest(u.columnas) with ordinality z (x, o) where x not in ('servicio_id', 'unidad_id') order by o limit 1), 'unidad_id') as columna
      from pg_constraint c
      cross join lateral (select array_agg(a.attname::text order by q.o) as columnas from unnest(c.conkey) with ordinality q (n, o)
                            join pg_attribute a on a.attrelid = c.conrelid and a.attnum = q.n) u
     where c.contype = 'f' and c.conname = any (array[
       'adjuntos_archivo_id_fkey', 'adjuntos_bateria_misma_estancia', 'adjuntos_paciente_id_fkey', 'adjuntos_pendiente_misma_estancia',
       'baterias_laboratorio_cirugia_id_fkey', 'cambios_de_servicio_actualizacion_id_fkey', 'cambios_de_servicio_manejo_id_fkey',
       'cambios_de_servicio_pendiente_id_fkey', 'estancia_egresos_deshechos_estancia_id_fkey', 'estancia_egresos_deshechos_personal_declarado_id_fkey',
       'estancia_egresos_deshechos_servicio_id_fkey', 'estancia_estados_estancia_id_fkey', 'estancia_estados_servicio_id_fkey',
       'estancias_ingreso_de_cirugia_paciente', 'estancias_reingreso_de_id_paciente_id_fkey', 'laboratorios_bateria_misma_estancia',
       'laboratorios_cirugia_id_fkey', 'laboratorios_personalizados_bateria_misma_estancia', 'manejos_conjuntos_pendiente_origen_id_fkey',
       'pacientes_fusionado_en_id_fkey', 'pendiente_actualizaciones_pendiente_id_fkey', 'pendiente_asignaciones_pendiente_id_fkey',
       'pendiente_prioridades_pendiente_id_fkey', 'pendiente_resultados_bateria_id_estancia_id_fkey', 'pendiente_resultados_pendiente_id_estancia_id_fkey',
       'pendiente_resultados_agregados_pendiente_id_estancia_id_fkey', 'pendiente_tomas_pendiente_id_fkey', 'pendientes_anterior_id_fkey',
       'pendientes_nacio_de_fkey', 'pendientes_vistos_pendiente_id_fkey', 'prioridad_avisos_vistos_prioridad_id_fkey',
       'prioridad_no_se_pudo_prioridad_id_fkey', 'programar_eventos_deshace_id_fkey', 'programar_eventos_pendiente_id_fkey', 'salidas_operado_cirugia_id_fkey'])
  loop
    n := n + 1;
    assert k.columnas && array['servicio_id', 'unidad_id'], k.conname || ' no lleva servicio ni unidad';
    foreach h in array array['e', 'b'] loop
      -- El paciente es de todo el hospital: el de «e» sí se acepta en «a». Y «a» y «e» llevan la misma unidad.
      continue when h = 'e' and not 'servicio_id' = any (k.columnas) or h = 'e' and k.columna = 'unidad_id';
      begin
        -- Sola: sin las demás reglas de su tabla, para saber que es esta la que rechaza. Se deshace al final de cada vuelta.
        for r in select x.conname, x.conrelid::regclass as tabla from pg_constraint x
                  where x.conname <> k.conname and (x.conrelid = k.tabla and x.contype in ('c', 'x', 'f') or x.confrelid = k.tabla) loop
          execute format('alter table %s drop constraint %I', r.tabla, r.conname);
        end loop;
        if k.tabla <> k.destino then
          execute format('delete from %s where servicio_id = %L', k.tabla, pg_temp.id_de(h));
        end if;
        execute format('update %1$s set %2$I = %3$L where ctid = (select min(ctid) from %1$s where servicio_id = %4$L)', k.tabla, k.columna, pg_temp.id_de(h), pg_temp.id_de('a'));
        dijo := 'lo aceptó';
        raise exception using errcode = 'P0099';
      exception
        when foreign_key_violation then get stacked diagnostics dijo = constraint_name;
        when sqlstate 'P0099' then null;
        when others then dijo := sqlerrm;
      end;
      if dijo <> k.conname then mal := mal || format(E'\n  %s con uno de «%s»: %s', k.conname, h, dijo); end if;
    end loop;
  end loop;
  assert n = 35, format('Se esperaban 35 llaves y hay %s', n);
  assert mal = '', 'Llaves que no rechazan por sí mismas:' || mal;
  -- El paciente registrado en el otro servicio del hospital sí se puede usar.
  update public.pacientes set fusionado_en_id = pg_temp.id_de('e') where id = pg_temp.id_de('a', 72);
  for k in select distinct c.conrelid::regclass as tabla from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace loop
    execute format('alter table %s enable trigger user', k.tabla);
  end loop;
end $$;

-- ── 5. Las tareas ──────────────────────────────────────────────────────────────
create function pg_temp.no_en_a() returns trigger language plpgsql as $$
begin
  if new.servicio_id = pg_temp.id_de('a') then raise exception 'Falla de prueba'; end if;
  return new;
end $$;
create trigger aa_falla_de_prueba before update on public.estancias for each row execute function pg_temp.no_en_a();

set local session_replication_role = replica;
update public.estancias set estado = 'prealta', estado_manual = true, prealta_hasta = now() - interval '1 hour'
 where id in (select pg_temp.id_de(x) from unnest(array['a', 'b', 'e', 'f']) x);
set local session_replication_role = origin;
do $$
begin
  assert app.avanzar_prealtas() = 3, 'avanzan las de los otros tres';
  assert (select array_agg(left(id::text, 1) order by id) from public.estancias where estado = 'listo_para_alta'
           and id in (select pg_temp.id_de(x) from unnest(array['a', 'b', 'e', 'f']) x)) = array['b', 'e', 'f'];
end $$;

set local session_replication_role = replica;
update public.estancias set estado = 'recien_ingresado', estado_manual = false, prealta_hasta = null, requiere_protocolo = true
 where id in (select pg_temp.id_de(x) from unnest(array['a', 'b', 'e', 'f']) x);
set local session_replication_role = origin;
do $$
begin
  assert app.sincronizar_programar_todos() >= 3;
  assert (select array_agg(left(id::text, 1) order by id) from public.estancias where estado <> 'recien_ingresado'
           and id in (select pg_temp.id_de(x) from unnest(array['a', 'b', 'e', 'f']) x)) = array['b', 'e', 'f'],
         (select string_agg(left(id::text, 1) || ' ' || estado, ', ') from public.estancias where id in (select pg_temp.id_de(x) from unnest(array['a', 'b', 'e', 'f']) x));
end $$;
rollback;
