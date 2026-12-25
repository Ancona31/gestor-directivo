-- 1307 · Base: el choque de versión avisa con PT409 en vez de 40001.
-- Origen: docs/propuestas/fase-1-guardados.md §1. PostgREST anterior a la 16 toma 40001 (serialization_failure)
-- como falla pasajera y repite la transacción sin fin: la persona se queda en «Guardando…». PT409 lo contesta una
-- sola vez, como 409. El 40001 que lance Postgres por su cuenta sigue siendo suyo.
--
-- Solo cambia ese código: mensajes, pista (conflicto_version), permisos y todo lo demás quedan igual. Se parte de la
-- definición vigente porque varias de estas funciones ya cambiaron por reemplazo de texto (1290–1295).
-- Para regresarlo: el mismo bloque, con los dos códigos al revés.
--
-- Varias unidades: no cambia; cada función sigue tomando el servicio de la sesión.

do $$
declare
  viejo constant text := 'errcode = ''40001''';
  nuevo constant text := 'errcode = ''PT409''';
  f record;
  n integer := 0;
begin
  for f in
    select p.oid::regprocedure as firma, p.prosrc, pg_get_functiondef(p.oid) as def
      from pg_proc p
     where p.pronamespace = 'app'::regnamespace and p.prokind = 'f' and position('40001' in p.prosrc) > 0
     order by 1
  loop
    if position('40001' in replace(f.prosrc, viejo, '')) > 0 then
      raise exception '% usa 40001 de otra forma: revísala a mano', f.firma;
    end if;
    execute replace(f.def, viejo, nuevo);
    n := n + 1;
  end loop;
  if n <> 52 then
    raise exception 'Se esperaban 52 funciones con 40001 y hay %', n;
  end if;
end $$;
