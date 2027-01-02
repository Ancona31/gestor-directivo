-- Costo por disparador: todo en transacciones que se deshacen.
begin;
create temp table c(que text, d text, ms numeric) on commit drop;
do $$
declare j jsonb; t jsonb; p record; i int; v_otra uuid; q text;
begin
 for i in 1..40 loop
  select a.id, a.pendiente_id, a.estancia_id into p from public.pendiente_asignaciones a join public.pendientes x on x.id=a.pendiente_id where a.retirada_en is null and x.estado='abierto' order by a.id offset i%3 limit 1;
  exit when p is null;
  foreach q in array array[
    format('update public.pendientes set estado = ''resuelto'', cerrado_en = now() where id=%L', p.pendiente_id),
    format('update public.pendiente_asignaciones set vista_en = now() where id=%L', p.id)] loop
   begin
    execute 'explain (analyze, format json) '||q into j;
    for t in select * from jsonb_array_elements(j->0->'Triggers') loop
      insert into c values (split_part(q,' ',2), t->>'Trigger Name', (t->>'Time')::numeric);
    end loop;
    insert into c values (split_part(q,' ',2),'TOTAL',(j->0->>'Execution Time')::numeric);
   exception when others then raise notice '%', sqlerrm; end;
  end loop;
 end loop;
end $$;
select que,d,count(*),round(percentile_cont(.5) within group (order by ms)::numeric,2) med,round(percentile_cont(.95) within group (order by ms)::numeric,2) p95 from c group by 1,2 order by 1,4 desc;
rollback;
