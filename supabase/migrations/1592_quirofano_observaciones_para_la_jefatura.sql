-- 1592 · Observaciones del médico para la jefatura en la solicitud de consulta externa (pedido 2026-12-29-128; número provisional;
-- docs/especificacion/quirofano-servicio.md). Ángel, 29-dic: aparte de las del material, que ve el proveedor.
--
--  · public.solicitudes_externa.observaciones: opcional, hasta 500 letras. Vacía en las de antes.
--  · app.fn_solicitar_externa la recibe en p_cirugia.observaciones; lo demás queda igual.
--  · app.concentrado_solicitudes y app.concentrado_buscar la traen para el detalle; quién las ve no cambia. Ninguna lectura del
--    proveedor la incluye.
--
-- Varias unidades: los renglones ya son de su servicio y unidad (RLS de 0890); nada cruza.

alter table public.solicitudes_externa
  add column observaciones text check (observaciones = btrim(observaciones) and length(observaciones) between 1 and 500);
comment on column public.solicitudes_externa.observaciones is
  'Lo que el médico quiere que sepa la jefatura (hasta 500 letras). No lo ve el proveedor: lo del material va en su pedido.';

do $$
declare
  x record;
  def text := pg_get_functiondef('app.fn_solicitar_externa(jsonb, jsonb, jsonb, jsonb, jsonb, uuid)'::regprocedure);
begin
  for x in select * from (values
    ($a$  -- Material: sí o no; si sí, qué$a$, $d$  v_observaciones := nullif(btrim(p_cirugia ->> 'observaciones', E' \t\r\n'), '');
  if length(v_observaciones) > 500 then
    raise exception 'Las observaciones son demasiado largas (500 letras)' using errcode = '22023';
  end if;

  -- Material: sí o no; si sí, qué$d$),
    ($a$  v_edad integer;
$a$, $d$  v_edad integer;
  v_observaciones text;
$d$),
    ($a$telefono_contacto, telefono_contacto_2)
  values$a$, $d$telefono_contacto, telefono_contacto_2, observaciones)
  values$d$),
    ($a$p_clave, v_telefono, v_telefono_2)$a$, $d$p_clave, v_telefono, v_telefono_2, v_observaciones)$d$)
  ) v (antes, despues) loop
    if strpos(def, x.antes) = 0 then
      raise exception '1592: app.fn_solicitar_externa cambió: %', x.antes;
    end if;
    def := replace(def, x.antes, x.despues);
  end loop;
  execute def;
end $$;

do $$
declare
  f text;
  def text;
  antes constant text := 'to_jsonb(d) || jsonb_build_object(''telefonos'',';
begin
  foreach f in array array['app.concentrado_solicitudes(integer, boolean)', 'app.concentrado_buscar(text, integer, boolean)'] loop
    def := pg_get_functiondef(f::regprocedure);
    if strpos(def, antes) = 0 then
      raise exception '1592: % cambió', f;
    end if;
    execute replace(def, antes, $d$to_jsonb(d) || jsonb_build_object('observaciones', (
                select se.observaciones from public.solicitudes_externa se where se.id = d.solicitud_id and se.servicio_id = v_servicio), 'telefonos',$d$);
  end loop;
end $$;
