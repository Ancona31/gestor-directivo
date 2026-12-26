create table if not exists zz.corte (x timestamptz);
create or replace function zz.corre(q text) returns text language plpgsql as $$
declare r text; s text; m text; h text; d text;
begin execute q into r; return 'ok ' || coalesce(r, 'null');
exception when others then get stacked diagnostics s = returned_sqlstate, m = message_text, h = pg_exception_hint, d = pg_exception_detail;
 return concat_ws('|', 'ERR', s, m, h, d); end $$;
create or replace function zz.estado() returns setof text language sql security definer as $$
 select 'cx ' || (to_jsonb(c) - '{creado_en,actualizado_en}'::text[])::text from public.cirugias c where unidad_id = zz.k('ua') and version >= 0
 union all select 'dat ' || (to_jsonb(c) - '{id,creado_en,actualizado_en}'::text[])::text from public.mesa_cirugia_datos c
 union all select 'an ' || (to_jsonb(c) - '{id,creado_en,actualizado_en}'::text[])::text from public.mesa_anestesiologos c
 union all select 'cola ' || (to_jsonb(c) - '{id,creado_en,actualizado_en}'::text[])::text from public.cola_orden c
 union all select 'otro ' || (to_jsonb(c) - '{creado_en,actualizado_en}'::text[])::text from public.cirugias_otros_servicios c
 union all select 'pr ' || (to_jsonb(c) - '{creado_en,actualizado_en}'::text[])::text from public.programaciones_quirofano c
 union all select 'bit ' || concat_ws('|', tabla, operacion, campos::text, personal_declarado_id, ambito, count(*)) from auditoria.cambios where ocurrido_en > (select max(x) from zz.corte) and tabla not like '%guardados%' group by tabla, operacion, campos, personal_declarado_id, ambito
$$;
create table if not exists zz.corte (x timestamptz); delete from zz.corte; insert into zz.corte select clock_timestamp();
grant execute on all functions in schema zz to public;
