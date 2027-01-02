-- Cada tarea programada recorre los servicios y, por cada uno, llama a una función (1488_tareas_por_servicio.sh). Aquí esa función
-- corre solo para el hospital «a»: tiene que cambiar algo suyo y nada de «e», su otro servicio, ni del hospital vecino («b» y «f»).
-- Las funciones salen del código de las tareas, así que una tarea nueva entra sola; si no la reconoce, falla 1488_tareas_por_servicio.sh.
begin;
\ir lib/dos_hospitales.sql

-- Lo que cada tarea busca, ya vencido, igual en los cuatro: si una olvida su servicio, encuentra también lo de los demás.
set local session_replication_role = replica;
update public.sesiones_dispositivo set creado_en = now() - interval '400 days', ultimo_uso_en = now() - interval '400 days';
update privado.actividad_sesiones set actividad_en = now() - interval '400 days', desbloqueada_en = null;
update privado.solicitudes_acceso set estado = 'pendiente', resuelta_en = null, creada_en = now() - interval '20 days';
-- La foto y el censo se toman una vez al día: el último es de hace cinco.
update public.fotos_ocupacion set fecha = fecha - 5;
update public.censos_diarios set fecha = fecha - 5;
update public.programaciones_guardadas set fecha = fecha - 5;
-- La colegiada que ya terminó y todavía no tiene su copia.
delete from public.colegiadas_guardadas;
update public.servicios_hospital set quitado_en = null;
update public.pendiente_serie_vueltas set periodo_desde = now() - interval '3 days', periodo_hasta = now() - interval '2 days';
update public.programaciones_quirofano set estado = 'propuesta', inicio = now() - interval '3 days', fin = now() - interval '70 hours', fecha = (now() - interval '3 days')::date;
update public.colegiada_ciclos set semana = app.lunes_de(current_date - 2), rango = daterange(current_date - 8, current_date - 1),
       carga_desde = now() - interval '10 days', junta_en = now() - interval '9 days', limite_en = now() - interval '9 days' + interval '1 hour';
update public.estancias set estado = 'prealta', estado_manual = true, prealta_hasta = now() - interval '1 hour', requiere_protocolo = true;
update privado.registro_cambios set creado_en = now() - interval '2 days';
update public.residentes set rotante = true, inicio_rotacion = null, fin_rotacion = current_date - 30;
set local session_replication_role = origin;

create temp table cambios (tabla text, de text) on commit drop;
create function pg_temp.anotar() returns trigger language plpgsql as $$
begin
  -- De quién es el renglón, antes y después, y a quién apunta.
  insert into cambios select tg_table_name, m[1] from unnest(array[to_jsonb(old)::text, to_jsonb(new)::text]) x, regexp_matches(x, '([abef])\1{7}-0000-4000-8000-', 'g') m;
  return null;
end $$;
do $$
declare t regclass;
begin
  for t in select c.oid from pg_class c where c.relkind = 'r' and c.relnamespace in ('public'::regnamespace, 'privado'::regnamespace) loop
    execute format('create trigger zz_anotar after insert or update or delete on %s for each row execute function pg_temp.anotar()', t);
  end loop;
end $$;

-- Una que olvida su servicio, para saber que se nota.
create function app.zz_de_todos(p_servicio uuid) returns int language plpgsql as $$ begin update public.pacientes set nombre_completo = nombre_completo || ' 2'; return 1; end $$;
create function app.zz_tarea() returns int language plpgsql as $$
declare s record;
begin
  for s in select x.id from public.servicios x loop
    begin perform app.zz_de_todos(s.id); exception when others then raise warning '%', sqlerrm; end;
  end loop;
  return 1;
end $$;

\ir lib/tareas_por_servicio.sql

create temp table hallazgos (funcion text, de text, tablas text) on commit drop;
do $$
declare
  t record;
  v text;
begin
  for t in select f.funcion, min(f.por) as por, pg_get_function_identity_arguments(p.oid) as args
             from tareas f join pg_proc p on p.proname = f.funcion and p.pronamespace = 'app'::regnamespace group by 1, 3 order by 1 loop
    delete from cambios;
    -- La que va por unidad recibe el hospital; las demás, el servicio (o su cirugía): en la siembra llevan el mismo id.
    execute format('select app.%I(%L%s)', t.funcion, pg_temp.id_de('a'), case when t.args ~ 'timestamp' then ', now()' else '' end);
    if not exists (select from cambios where de = 'a') then
      insert into hallazgos values (t.funcion, 'nada', 'no cambió nada suyo');
    end if;
    insert into hallazgos select t.funcion, 'ajeno', string_agg(distinct c.tabla, ', ') from cambios c
                           where c.de in ('b', 'f') or (c.de = 'e' and t.por <> 'unidad_id') having count(*) > 0;
  end loop;

  delete from hallazgos where funcion = 'zz_de_todos' and de = 'ajeno';
  assert found, 'La prueba dejó de detectar la que cambia lo de todos';
  assert (select count(distinct funcion) from tareas) > 5, 'Ya no encuentra las tareas en el código';
  select string_agg(format('%s: %s', funcion, tablas), E'\n  ') into v from hallazgos where de = 'ajeno';
  assert v is null, E'Corrió para un servicio y cambió lo de otro; filtra por el que recibe:\n  ' || v;
  select string_agg(funcion, ', ') into v from hallazgos where de = 'nada';
  assert v is null, 'No cambió nada, así que no prueba nada. Deja vencido en este archivo lo que busca: ' || v;
end $$;
rollback;
