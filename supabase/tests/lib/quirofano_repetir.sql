-- Repetir un guardado cuya respuesta se perdió, para las pruebas de la colegiada; la misma regla que revisa la 1478. Se
-- carga con «\ir» después de quirofano_dos_personas.sql. En cada caso, y sin dejar rastro:
--  1. Repetir sin que nadie cambie nada contesta lo mismo y no escribe.   2. Que otra persona cambie OTRO dato no estorba.
--  3. La vecina, con la misma clave, no lo encuentra.                     4. Si cambiaron ESE dato, choca, sin escribir.
--  5. Con el interruptor apagado, también; con la versión que se vio, solo se rechaza (conflicto_version).
--  6. Si dejaron justo el mismo valor, no choca.
-- En `guarda`, {K} es la clave y {V} la versión que se vio.
create function pg_temp.escrito() returns bigint language sql security definer as
  $$ select count(*) from auditoria.cambios where unidad_id = pg_temp.k('ua') $$;
create function pg_temp.interruptor(si boolean) returns void language sql security definer as
  $$ select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', si) $$;
create function pg_temp.contesta(q text) returns text language plpgsql as $$
declare r text;
begin
  execute q into r;
  return case when r like '{%' then (r::jsonb - 'repetido')::text else coalesce(r, '') end;
end $$;
create function pg_temp.repite(
  caso text, quien text, otra text, guarda text, otro text, mismo text, regresa text, espera text)
returns void language plpgsql as $$
declare
  q text := replace(replace(guarda, '{K}', quote_literal(pg_temp.k('repite-' || caso))), '{V}', '1');
  con_version constant boolean := guarda like '%{V}%';
  n bigint;
  r text;
begin
  begin
    perform pg_temp.soy(quien);
    n := pg_temp.escrito();
    r := pg_temp.contesta(q);
    assert pg_temp.escrito() > n, caso || ': la primera vez guarda';
    n := pg_temp.escrito();
    assert pg_temp.contesta(q) = r and pg_temp.escrito() = n, caso || ': repetir contesta lo mismo y no escribe';
    perform pg_temp.soy(otra);
    perform pg_temp.contesta(otro);
    perform pg_temp.soy(quien);
    n := pg_temp.escrito();
    assert pg_temp.choque(q) = 'guardó' and pg_temp.escrito() = n, caso || ': otro dato no choca: ' || pg_temp.choque(q);
    perform pg_temp.soy(case when quien in ('ana', 'beto', 'dora') then 'carla' else 'gil' end);
    assert pg_temp.no_la_ve(q), caso || ': la vecina no la encuentra';
    perform pg_temp.soy(otra);
    perform pg_temp.contesta(mismo);
    perform pg_temp.soy(quien);
    n := pg_temp.escrito();
    assert pg_temp.choque(q) like espera, caso || ': choca: ' || pg_temp.choque(q);
    perform pg_temp.interruptor(false);
    if con_version then
      assert pg_temp.falla(q) ->> 'pista' = 'conflicto_version', caso || ': apagado, con versión';
    else
      assert pg_temp.choque(q) like espera, caso || ': apagado, choca: ' || pg_temp.choque(q);
    end if;
    perform pg_temp.interruptor(true);
    assert pg_temp.escrito() = n + 2, caso || ': no escribe (solo cambió el interruptor)';
    perform pg_temp.soy(otra);
    perform pg_temp.contesta(regresa);
    perform pg_temp.soy(quien);
    n := pg_temp.escrito();
    assert pg_temp.choque(q) = 'guardó' and pg_temp.escrito() = n, caso || ': el mismo valor no choca: ' || pg_temp.choque(q);
    raise exception 'sin rastro' using errcode = 'QX000';
  exception when sqlstate 'QX000' then
    null;
  end;
end $$;
