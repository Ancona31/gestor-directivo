-- 1430 · Corregir un estudio agregado sigue la regla de la captura: el que tiene su renglón no se guarda aparte, con
-- ninguno de sus nombres. Lo ya guardado conserva su nombre y se puede seguir corrigiendo. Dos hospitales.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.captura(h text, otros jsonb) returns jsonb language sql as $$
  select app.fn_capturar_bateria(p_estancia => pg_temp.id_de(h), p_tomado_en => now(), p_clave_idempotencia => gen_random_uuid(), p_otros => otros) $$;
create function pg_temp.lab(h text, n int) returns public.laboratorios_personalizados language sql as $$
  select * from public.laboratorios_personalizados where id = pg_temp.id_de(h, n) $$;
-- Lo que contesta, con su pista; «bien» si se guardó. Lo guardado se deshace.
create function pg_temp.dice(consulta text) returns text language plpgsql as $$
declare pista text;
begin
  begin
    execute consulta;
    raise exception 'bien';
  exception when others then
    get stacked diagnostics pista = pg_exception_hint;
    return concat_ws(' · ', sqlerrm, nullif(pista, ''));
  end;
end $$;
create function pg_temp.corrige(h text, n int, nombre text, valor text) returns text language sql as $$
  select pg_temp.dice(format('select app.fn_corregir_laboratorio_personalizado(%L, %L, %L)', pg_temp.id_de(h, n), nombre, valor)) $$;
grant execute on all functions in schema pg_temp to authenticated;

-- De antes: el 11 y el 15 son de la misma toma; los otros ya no se capturan así y no tienen batería.
set local session_replication_role = replica;
do $$
declare h text; r record;
begin
  foreach h in array array['a', 'b'] loop
    for r in select * from (values (11, 'Sodio', '140'), (12, 'Hgb', '9'), (13, 'Hb pre', '9'), (14, 'Trombocitos', 'pendiente'), (15, 'Potasio', '4'))
             x (n, nombre, valor) loop
      perform pg_temp.agregar(h, 'laboratorios_personalizados', jsonb_build_object('id', r.n, 'clave_idempotencia', r.n, 'nombre', r.nombre, 'valor', r.valor)
        || case when r.n in (12, 13, 14) then '{"bateria_id": null}'::jsonb else '{}' end);
    end loop;
  end loop;
end $$;
set local session_replication_role = origin;

do $$
declare
  h text;
  c record;
  v text;
  mal text := '';
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'residente');
    set local role authenticated;
    -- Un nombre nuevo contesta igual al corregir que al capturar: mismo texto y misma pista.
    for c in
      select n, v.valor from unnest(array['Hgb', 'BH', 'Hemoglobina', 'Hemoglobina total', 'Hb pre', 'Glucemia', 'Glucosa sérica', 'Azúcar en sangre', 'Glucosa capilar',
               'PLT', 'Trombocitos', 'Protrombina', 'Tirotropina', 'Creat', 'Creatinina sérica', 'Proteína C reactiva', 'Procalcitonina', 'INR', 'TTPa', 'Ácido úrico', 'proBNP']) n
        cross join (values ('8'), ('260'), ('> 5'), ('negativo')) v (valor)
    loop
      v := pg_temp.dice(format('select pg_temp.captura(%L, %L)', h, jsonb_build_array(jsonb_build_object('nombre', c.n, 'valor', c.valor))));
      if pg_temp.corrige(h, 11, c.n, c.valor) <> v then
        mal := mal || format(E'\n  %s: %s %s → %s; al capturar, %s', h, c.n, c.valor, pg_temp.corrige(h, 11, c.n, c.valor), v);
      end if;
    end loop;
    reset role;
  end loop;
  assert mal = '', 'Corregir no sigue la regla de la captura:' || mal;
end $$;

do $$
declare
  h text;
  l public.laboratorios_personalizados;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'residente');
    set local role authenticated;
    assert pg_temp.corrige(h, 11, 'Glucemia', '260') = 'Glucemia ya tiene su renglón: escríbelo ahí · laboratorio_fijo', pg_temp.corrige(h, 11, 'Glucemia', '260');
    assert pg_temp.corrige(h, 11, 'Hemoglobina total', '8') like 'Di qué resultado es «Hemoglobina total»%laboratorio_dudoso';
    assert pg_temp.corrige(h, 11, 'Ácido úrico', '7') = 'bien';
    assert pg_temp.corrige(h, 11, 'potasio', '5') = 'potasio está dos veces en la misma toma', pg_temp.corrige(h, 11, 'potasio', '5');
    -- Lo de antes, con su nombre: el valor se corrige, aunque cambie cómo está escrito.
    assert pg_temp.corrige(h, 12, 'Hgb', '9.5') = 'bien', pg_temp.corrige(h, 12, 'Hgb', '9.5');
    assert pg_temp.corrige(h, 12, 'HGB', '9.5') = 'bien';
    assert pg_temp.corrige(h, 13, 'Hb pre', '9.5') = 'bien', pg_temp.corrige(h, 13, 'Hb pre', '9.5');
    assert pg_temp.corrige(h, 13, 'Hb pre', '< 9') = 'bien';
    assert pg_temp.corrige(h, 12, 'Creat', '1') like '%laboratorio_fijo', 'de uno con renglón a otro, tampoco';
    -- Un texto no pasa a ser el número de un estudio con renglón; otro texto, sí.
    assert pg_temp.corrige(h, 14, 'Trombocitos', '90000') like '%laboratorio_fijo', pg_temp.corrige(h, 14, 'Trombocitos', '90000');
    assert pg_temp.corrige(h, 14, 'Trombocitos', 'normales') = 'bien';
    -- Se guarda de verdad, y rechazarlo no cambia nada.
    l := app.fn_corregir_laboratorio_personalizado(pg_temp.id_de(h, 12), 'Hgb', '9.8');
    assert (l.nombre, l.valor) = ('Hgb', '9.8'), l::text;
    assert ((pg_temp.lab(h, 11)).nombre, (pg_temp.lab(h, 11)).valor, (pg_temp.lab(h, 11)).corregido_en is null) = ('Sodio', '140', true);
    reset role;
  end loop;
  -- Al vecino no lo encuentra, con un nombre válido o sin él.
  perform pg_temp.entrar('b', 'residente');
  set local role authenticated;
  assert pg_temp.corrige('a', 11, 'Sodio', '141') = 'Laboratorio no encontrado';
  assert pg_temp.corrige('a', 11, 'Glucemia', '260') = 'Laboratorio no encontrado';
  reset role;
  -- Nadie cambia el nombre sin pasar por la función.
  assert not has_table_privilege('authenticated', 'public.laboratorios_personalizados', 'update')
     and not has_any_column_privilege('authenticated', 'public.laboratorios_personalizados', 'update'), 'se puede escribir directo';
end $$;
rollback;
