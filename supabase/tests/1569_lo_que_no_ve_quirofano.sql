-- 1569 · Los pendientes que Quirófano no enseña se anotan como «tarea», y de verdad no cambian ninguna de sus lecturas. Dos hospitales.
begin;
\ir lib/dos_hospitales.sql
-- Todo lo que lee Quirófano, de una vez. Lo que no le toca a quien mira queda como «no».
create function pg_temp.quirofano() returns jsonb language plpgsql as $$
declare
  v jsonb := '{}';
  q text;
  x jsonb;
  d date := current_date;
  l date := date_trunc('week', current_date)::date;
begin
  foreach q in array array[
    'app.cola_piso()', 'app.ms_cola()', 'app.cola_suspendidas()', 'app.sin_cierre_registrado()', 'app.urgencias_de_la_guardia()', 'app.estado_colegiada()',
    'app.mesa_bandeja()', 'app.mesa_avisos()', 'app.mesa_cola()', 'app.mesa_compromisos()',
    format('app.tablero_servicio(%L, %L)', d - 7, d + 14), format('app.publicaciones_rango(%L, %L)', d - 7, d + 14),
    format('app.ms_semana(%L)', l), format('app.ms_mes(%L)', d), format('app.mesa_semana(%L)', l), format('app.mesa_mes(%L)', d),
    format('app.mesa_cirugias(%L)', l), format('app.mesa_oficial(%L)', d)] loop
    begin
      execute 'select to_jsonb(' || q || ')' into x;
    exception when others then x := to_jsonb('no: ' || sqlerrm);
    end;
    v := v || jsonb_build_object(q, x);
  end loop;
  -- Y lo que lee directo de las tablas (src/lib/datos/quirofano/alergias.ts): si falta confirmar sus alergias.
  select jsonb_agg(jsonb_build_array(e.id, p.alergias, x.estado, x.cerrado_en) order by e.id, x.id) into x
    from public.estancias e join public.pacientes p on p.id = e.paciente_id left join public.pendientes x on x.estancia_id = e.id and x.tipo = 'preguntar_alergias';
  return v || jsonb_build_object('alergias', coalesce(x, '[]'));
end $$;
grant execute on all functions in schema pg_temp to authenticated;

-- Cada tipo, con su clase. Un tipo nuevo despierta a Quirófano mientras nadie lo ponga en la lista.
do $$
declare v text;
begin
  select string_agg(t::text, ' ' order by t::text) into v from unnest(enum_range(null::public.tipo_pendiente)) t where app.clase_del_pendiente(t) = 'tarea';
  assert v = 'anotar_cama codigo_cie10 complemento_diagnostico curacion estudio_gabinete hb_posquirurgica lab_especial otro preguntar_anticoagulante preguntar_cirugia preguntar_cronicas rx_control solicitar_ambulancia transfundir',
    'los que no enseña: ' || v;
  -- Las lecturas de Quirófano que miran pendientes nombran los tipos que les importan. Ninguna nombra uno de los de arriba.
  with recursive fn as materialized (
    select p.oid, 'app.' || p.proname as nombre, lower(regexp_replace(pg_get_functiondef(p.oid), '--[^\n]*', '', 'g')) as texto
      from pg_proc p where p.pronamespace = 'app'::regnamespace and p.prokind = 'f'),
  llama as materialized (
    select distinct a.oid as de, b.oid as a from fn a cross join lateral (select distinct m[1] as q from regexp_matches(a.texto, '(app\.[a-z_0-9]+)\s*\(', 'g') m) x join fn b on b.nombre = x.q),
  r as (
    select oid from fn where nombre = any ('{app.cola_piso,app.ms_cola,app.cola_suspendidas,app.sin_cierre_registrado,app.urgencias_de_la_guardia,app.estado_colegiada,app.mesa_bandeja,app.mesa_avisos,app.mesa_cola,app.mesa_compromisos,app.mesa_presentes,app.tablero_servicio,app.publicaciones_rango,app.fechas_vistas,app.material_uso,app.ms_semana,app.ms_mes,app.mesa_semana,app.mesa_mes,app.mesa_cirugias,app.mesa_oficial}')
    union select l.a from r join llama l on l.de = r.oid)
  select string_agg(substr(f.nombre, 5), ' ' order by f.nombre) into v from r join fn f using (oid) where f.texto ~ 'public\.pendientes\M';
  assert v = 'donadores_cuenta material_de_estancia material_solicitado_de material_va_a_otra material_ya_es_de_otra pendiente_con_lo_deshecho protocolo_detenciones_fila protocolo_labs_abiertos semaforo_prequirurgico valoraciones_que_faltan_fila',
    'Otra lectura de Quirófano mira pendientes. Revisa que sus tipos no estén en app.clase_del_pendiente y agrégala aquí: ' || v;
end $$;

-- Lo que se anota al agregar, cambiar y borrar, y al pasar de un tipo a otro.
do $$
declare t record;
begin
  for t in select c.oid::regclass as tabla, array_agg(g.tgname) as anota from pg_class c join pg_trigger g on g.tgrelid = c.oid and g.tgname ~ '^anotar_'
            where c.relnamespace = 'public'::regnamespace group by c.oid loop
    execute format('alter table %s disable trigger all', t.tabla);
    execute (select string_agg(format('alter table %s enable trigger %I', t.tabla, a), '; ') from unnest(t.anota) a);
  end loop;
end $$;
create function pg_temp.anotado(h text) returns text language plpgsql as $$
declare v text;
begin
  select string_agg(distinct case when servicio_id = pg_temp.id_de(h) and sujeto = pg_temp.id_de(h) then clase else 'de otro' end, ' ') into v
    from privado.registro_cambios where clase in ('pendiente', 'tarea');
  delete from privado.registro_cambios;
  return coalesce(v, 'nada');
end $$;
do $$
declare h text; v text;
begin
  delete from privado.registro_cambios;
  foreach h in array array['a', 'b', 'e'] loop
    perform pg_temp.agregar(h, 'pendientes', '{"id": 80, "tipo": "curacion", "origen": "manual", "anterior_id": null}');
    v := pg_temp.anotado(h);
    assert v = 'tarea', format('%s: una curación: %s', h, v);
    update public.pendientes set descripcion = 'otra' where id = pg_temp.id_de(h, 80);
    v := pg_temp.anotado(h);
    assert v = 'tarea', format('%s: cambiarla: %s', h, v);
    update public.pendientes set tipo = 'vpo' where id = pg_temp.id_de(h, 80);
    v := pg_temp.anotado(h);
    assert v = 'pendiente tarea', format('%s: pasa a ser valoración: %s', h, v);
    update public.pendientes set tipo = 'curacion' where id = pg_temp.id_de(h, 80);
    v := pg_temp.anotado(h);
    assert v = 'pendiente tarea', format('%s: deja de ser valoración: %s', h, v);
    delete from public.pendientes where id = pg_temp.id_de(h, 80);
    v := pg_temp.anotado(h);
    assert v = 'tarea', format('%s: borrarla: %s', h, v);
    foreach v in array array['preguntar_alergias', 'actualizar_labs', 'vpo', 'ecg', 'interconsulta', 'donadores', 'material_osteosintesis', 'programar_cirugia'] loop
      perform pg_temp.agregar(h, 'pendientes', jsonb_build_object('id', 81, 'tipo', v, 'origen', 'manual', 'anterior_id', null));
      assert pg_temp.anotado(h) = 'pendiente', format('%s: %s despierta a Quirófano', h, v);
      delete from public.pendientes where id = pg_temp.id_de(h, 81);
      assert pg_temp.anotado(h) = 'pendiente', format('%s: quitar %s, también', h, v);
    end loop;
  end loop;
end $$;

-- Ninguna lectura de Quirófano cambia con ellos: abiertos, cerrados o cancelados, en un paciente en cola y en uno programado.
do $$
declare
  h text;
  q text;
  antes jsonb;
  ahora jsonb;
  v text;
  leidas int;
begin
  foreach h in array array['a', 'b', 'e'] loop
    for i in 1..2 loop
      update public.estancias set estado = 'listo_para_programar', requiere_protocolo = true, egreso_en = null, invalidada_en = null where id = pg_temp.id_de(h);
      update public.cirugias set estado = (array['programada', 'en_cola'])[i]::public.estado_cirugia, programacion_actual_id = case when i = 1 then programacion_actual_id end where id = pg_temp.id_de(h);
      foreach q in array array['jefe', 'residente', 'moderador'] loop
        continue when h = 'e' and q = 'moderador';  -- La colegiada no la lleva ese servicio.
        perform pg_temp.entrar(h, q);
        antes := pg_temp.quirofano();
        select count(*) into leidas from jsonb_each(antes) x where jsonb_typeof(x.value) <> 'string';
        assert leidas >= case q when 'jefe' then 12 when 'moderador' then 8 else 6 end, format('%s de %s: solo contestaron %s: %s', q, h, leidas, (select string_agg(x.key || ' ' || x.value::text, e'\n') from jsonb_each(antes) x where jsonb_typeof(x.value) = 'string'));
        perform pg_temp.agregar(h, 'pendientes', jsonb_build_object('id', 100 + x.n, 'tipo', x.t, 'origen', 'manual', 'anterior_id', null, 'estado', 'abierto', 'descripcion', 'Algo ficticio'))
           from unnest(enum_range(null::public.tipo_pendiente)) with ordinality x (t, n) where app.clase_del_pendiente(x.t) = 'tarea';
        ahora := pg_temp.quirofano();
        assert ahora = antes, format('%s de %s: con los que no enseña cambia %s', q, h, (select string_agg(x.key, ', ') from jsonb_each(antes) x where ahora -> x.key is distinct from x.value));
        update public.pendientes set estado = 'resuelto', cerrado_en = now() where servicio_id = pg_temp.id_de(h) and app.clase_del_pendiente(tipo) = 'tarea';
        ahora := pg_temp.quirofano();
        assert ahora = antes, format('%s de %s: al cerrarlos cambia %s', q, h, (select string_agg(x.key, ', ') from jsonb_each(antes) x where ahora -> x.key is distinct from x.value));
        delete from public.pendientes where servicio_id = pg_temp.id_de(h) and app.clase_del_pendiente(tipo) = 'tarea';
      end loop;
    end loop;
    -- Y la comparación sí nota uno que le importa.
    perform pg_temp.entrar(h, 'jefe');
    antes := pg_temp.quirofano();
    perform pg_temp.agregar(h, 'pendientes', '{"id": 90, "tipo": "interconsulta", "origen": "manual", "anterior_id": null, "estado": "abierto", "datos": {"servicio": "Cardiología"}}');
    assert pg_temp.quirofano() <> antes, h || ': una interconsulta sí se ve';
    delete from public.pendientes where id = pg_temp.id_de(h, 90);
    perform pg_temp.agregar(h, 'pendientes', '{"id": 91, "tipo": "preguntar_alergias", "origen": "manual", "anterior_id": null, "estado": "abierto"}');
    assert pg_temp.quirofano() <> antes, h || ': la pregunta de sus alergias sí se ve';
    delete from public.pendientes where id = pg_temp.id_de(h, 91);
  end loop;
end $$;

-- «Mi vista» del censo: al guardarla lo sabe su dueño, y nadie más, ni de su servicio ni del hospital vecino.
do $$
declare h text; q record; v text;
begin
  foreach h in array array['a', 'b'] loop
    delete from public.vistas_de_censo where servicio_id = pg_temp.id_de(h);
    for q in select d.quien, x.h from unnest(array['a', 'b', 'e']) x (h), unnest(array['residente', 'jefe']) d (quien) loop
      perform pg_temp.entrar(q.h, q.quien);
          delete from privado.registro_cambios;
      insert into public.vistas_de_censo (unidad_id, servicio_id, personal_id) select p.unidad_id, p.servicio_id, p.id from public.personal p where p.id = pg_temp.id_de(h, 5);
      select string_agg(r.alcance || ' ' || r.clase, ', ') into v from privado.registro_cambios r
       where r.sujeto = pg_temp.id_de(h, 5) and r.servicio_id = pg_temp.id_de(h);
      assert v = 'persona ajuste' and (select count(*) from privado.registro_cambios) = 1, format('%s: se anotó %s', h, v);
      -- Lo oye solo quien es él.
      assert exists (select from privado.registro_cambios r join app.temas_de_la_sesion() t on t.alcance = r.alcance and t.persona_id = r.sujeto and t.unidad_id = r.unidad_id)
             = (q.h = h and q.quien = 'residente'), format('%s de %s, con la vista de alguien de %s', q.quien, q.h, h);
      delete from public.vistas_de_censo where servicio_id = pg_temp.id_de(h);
    end loop;
  end loop;
end $$;
rollback;
