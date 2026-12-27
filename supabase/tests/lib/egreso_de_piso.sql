-- El egreso y el «Deshacer» de verdad de Piso (1461), copiados tal cual con otro nombre: el «alta» lleva motivo aunque no se pase, y lo
-- que contesta Quirófano al regresar queda en «prueba.regreso». No toca las de Piso.
do $x$
declare
  f record;
  v text;
begin
  for f in select * from (values
    ('fn_egresar_censo', 'prueba_egresar', 'app.egreso_motivo_cirugia(e, p_tipo, p_cirugia)',
     $d$app.egreso_motivo_cirugia(e, p_tipo, coalesce(p_cirugia, '{"motivo": "no_necesita"}'))$d$),
    ('fn_deshacer_egreso', 'prueba_deshacer', 'perform app.fn_regresar_al_censo(p_estancia, p_motivo, p_egreso, p_de_otra_persona);',
     $d$perform set_config('prueba.regreso', app.fn_regresar_al_censo(p_estancia, p_motivo, p_egreso, p_de_otra_persona) ->> 'quirofano', true);$d$))
    z (fn, copia, antes, ahora) loop
    select pg_get_functiondef(p.oid) into strict v from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = f.fn;
    if (length(v) - length(replace(v, f.antes, ''))) / length(f.antes) <> 1 then
      raise exception 'app.% cambió: revisa supabase/tests/lib/egreso_de_piso.sql', f.fn;
    end if;
    execute replace(replace(v, 'FUNCTION app.' || f.fn || '(', 'FUNCTION app.' || f.copia || '('), f.antes, f.ahora);
  end loop;
end $x$;
