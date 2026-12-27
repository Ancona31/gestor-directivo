-- Las tareas que recorren los servicios (o las unidades) y la función que cada una llama por cada uno. Sale de su código.
-- La usan 1488_tareas_en_un_servicio.sql, que corre esas funciones, y 1488_tareas_por_servicio.sh, que cuenta las que quedan fuera.
create temp table tareas on commit drop as
  select distinct t.proname::text as tarea, m[1] as funcion, m[3] as por
    from pg_proc t, regexp_matches(regexp_replace(t.prosrc, '--[^\n]*', '', 'g'), '\mapp\.(\w+)\((\w+)\.(id|unidad_id)\M', 'g') m
   where t.pronamespace = 'app'::regnamespace and t.prosrc ~* 'exception when others then\s+raise warning' and t.prosrc ~* 'for \w+ in select [^;]* from public\.(servicios|unidades|quirofano_unidad)';
