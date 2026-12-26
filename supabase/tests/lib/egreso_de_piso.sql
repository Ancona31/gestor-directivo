-- El egreso y el «Deshacer» de verdad de Piso (1376), copiados tal cual con otro nombre y con la llamada a las piezas de
-- Quirófano (1485) donde irá: al final de cada uno, cuando el egreso o el regreso ya quedó guardado. No toca las de Piso.
do $x$
declare
  f record;
  v text;
begin
  for f in select * from (values
    ('fn_egresar_censo', 'prueba_egresar', $a$  return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', false,$a$,
     $d$  return jsonb_build_object('quirofano', app.egreso_quitar_cirugias(e.id, case p_tipo when 'alta' then 'no_necesita' else p_tipo::text end))
      || jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', false,$d$),
    ('fn_deshacer_egreso', 'prueba_deshacer', E'  return v_e;\nend $function$',
     E'  perform set_config(''prueba.regreso'', app.egreso_regresar_cirugias(v_e.id)::text, true);\n  return v_e;\nend $function$'))
    z (fn, copia, antes, ahora) loop
    select pg_get_functiondef(p.oid) into strict v from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = f.fn;
    if (length(v) - length(replace(v, f.antes, ''))) / length(f.antes) <> 1 then
      raise exception 'app.% cambió: revisa supabase/tests/lib/egreso_de_piso.sql', f.fn;
    end if;
    execute replace(replace(v, 'FUNCTION app.' || f.fn || '(', 'FUNCTION app.' || f.copia || '('), f.antes, f.ahora);
  end loop;
end $x$;
