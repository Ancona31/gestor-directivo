-- 1295 · Piso: el pendiente de material se cumple eligiéndolo; lo hecho dice si se imprimió el vale.
-- Origen: Ángel, 23-dic («dentro de ese pendiente, ahí se tiene que abrir directamente la petición de material
-- de osteosíntesis para elegirlo»; imprimir es opcional y no deja nada pendiente).
--
--  · app.resultado_de_pendiente(p) (0630, 0671, 0672, 0691; misma firma): un pendiente de material cumplido con
--    el panel trae «material»: {folio, impreso_en} de su pedido vivo (1283, 1291). Solo si el pendiente se cerró
--    con ese pedido o después: el que se cumplió con un vale de Piso anterior conserva su solicitud y su folio.
--    Sin impreso_en, no se ha impreso.
--  · app.texto_breve_pendiente(p) (0593): «Elegir material de osteosíntesis», como la interfaz.
--
-- No cambia app.material_solicitado_de (0642) ni nada de lo que lee Quirófano. Varias unidades: el pedido se busca
-- con el servicio del propio pendiente, y quien llama ya lo encontró en el de su sesión.

do $$
declare
  f constant regprocedure := 'app.resultado_de_pendiente(public.pendientes)'::regprocedure;
  viejo constant text := $v$    -- La nota con que se cerró (para las listas que no la traen, como «Lo último» del pase).$v$;
  def text := pg_get_functiondef(f);
begin
  if (length(def) - length(replace(def, viejo, ''))) <> length(viejo) then
    raise exception '1295: app.resultado_de_pendiente cambió; revisa el parche';
  end if;
  execute replace(def, viejo, $v$    -- El material que se eligió en su panel (1295): su folio y, si se imprimió, cuándo.
    'material', case when p.tipo = 'material_osteosintesis' and p.estado = 'resuelto' and p.cierre_decision = 'hecho' then (
                  select jsonb_build_object('folio', x.folio, 'impreso_en', x.impreso_en)
                    from public.solicitudes_material m
                    join public.solicitud_material_pedidos x on x.solicitud_id = m.id and x.servicio_id = m.servicio_id
                   where m.servicio_id = p.servicio_id and m.anulada_en is null and x.anulado_en is null
                     and (m.estancia_id = p.estancia_id
                          or m.cirugia_id in (select c.id from public.cirugias c
                                               where c.estancia_id = p.estancia_id and c.servicio_id = p.servicio_id))
                     and p.cerrado_en >= x.creado_en
                   order by x.creado_en desc, x.id limit 1) end,
$v$ || viejo);
end $$;

do $$
declare
  f constant regprocedure := 'app.texto_breve_pendiente(public.pendientes)'::regprocedure;
  viejo constant text := $v$then 'Pedir material de osteosíntesis'$v$;
  def text := pg_get_functiondef(f);
begin
  if position(viejo in def) = 0 then
    raise exception '1295: app.texto_breve_pendiente cambió; revisa la etiqueta del material';
  end if;
  execute replace(def, viejo, $v$then 'Elegir material de osteosíntesis'$v$);
end $$;
