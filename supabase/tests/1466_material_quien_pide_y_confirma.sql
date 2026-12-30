-- Pruebas de 1466 (en el material, quien pide es del hospital y quien confirma, del servicio). «a» y «b» son dos hospitales;
-- «e» es otro servicio del hospital «a». Todo inventado.
-- 1. Quien confirma: del servicio, sí; de otro servicio del hospital o de otro hospital, no.
-- 2. Quien pide: de cualquier servicio del hospital, sí; de otro hospital, no.
-- 3. Sin nadie anotado sigue valiendo.
-- 4. Lo del hospital vecino no cambia.
begin;
\ir lib/dos_hospitales.sql

create temp table vecino on commit drop as select * from public.solicitudes_material where unidad_id = pg_temp.id_de('b');

-- ¿Deja la base anotar a la persona 4 (médico de base) de ese servicio en el pedido de «a»?
create function pg_temp.deja(columna text, de text) returns boolean language plpgsql as $$
declare
  n int;
begin
  execute format('update public.solicitudes_material set %I = $1 where id = $2', columna)
    using pg_temp.id_de(de, 4), pg_temp.id_de('a');
  get diagnostics n = row_count;
  assert n = 1, 'No se encontró el pedido de «a»';
  return true;
exception when foreign_key_violation then
  return false;
end $$;

do $$
declare
  c record;
begin
  for c in select * from (values
    ('confirmada_por', 'a', true), ('confirmada_por', 'e', false), ('confirmada_por', 'b', false), ('confirmada_por', 'f', false),
    ('solicitada_por', 'a', true), ('solicitada_por', 'e', true), ('solicitada_por', 'b', false), ('solicitada_por', 'f', false)
  ) x (columna, de, deja) loop
    assert pg_temp.deja(c.columna, c.de) = c.deja,
      format('%s de «%s»: se esperaba %s', c.columna, c.de, case when c.deja then 'que se pudiera' else 'que no se pudiera' end);
  end loop;

  update public.solicitudes_material set solicitada_por = null, confirmada_por = null where id = pg_temp.id_de('a');
  assert found, 'Sin nadie anotado debe valer';

  assert (select count(*) from vecino) > 0
     and not exists ((table vecino) except (select * from public.solicitudes_material)), 'Cambió algo del hospital vecino';
end $$;
rollback;
