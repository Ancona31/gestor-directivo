-- 1594 · Material: el vale sale a nombre del médico tratante (pedido 130; decidido por Ángel, 29 y 30-dic; número provisional).
-- Necesita app.firma_de_formato (Piso, 1593) y app.matricula_de (Acceso, 1480).
--
--  · El papel lleva solo al tratante; si hoy no está, a su suplente; si no hay, al jefe. Externa sin tratante: quien la manda;
--    urgencia: su cirujano. La regla es de Piso: aquí se llama, no se copia. Quién pidió el material ya no sale en el papel;
--    sigue en `solicitada_por` y se ve en la app.
--  · solicitud_material_pedidos.firma: a nombre de quién salió ese folio la primera vez. Volver a imprimirlo lleva a la misma
--    persona; si entonces le faltaba la matrícula y ya la puso, sale la suya. Al quitar su única impresión se olvida.
--  · app.vale_material: `solicita` es esa firma.
--
-- Varias unidades: sin tablas nuevas; el servicio sale de la sesión en la primera línea y con él se busca todo.

alter table public.solicitud_material_pedidos
  add column firma jsonb constraint solicitud_material_pedidos_firma check (jsonb_typeof(firma) = 'object');
comment on column public.solicitud_material_pedidos.firma is
  'A nombre de quién salió el vale la primera vez (1594, app.firma_de_formato). Nula: no se ha impreso, o se imprimió antes de guardarlo.';

-- La de un folio: la guardada o, si no hay, la que toca hoy.
create function app.material_firma_del_vale(p_servicio uuid, p_firma jsonb, p_estancia uuid, p_cirugia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_matricula text;
begin
  if p_firma is null then
    return app.firma_de_formato(p_servicio, p_estancia, p_cirugia);
  end if;
  if p_firma ->> 'matricula' is null then
    v_matricula := app.matricula_de((p_firma ->> 'persona')::uuid, p_servicio);
    if v_matricula is not null then
      return p_firma || jsonb_build_object('matricula', v_matricula, 'falta_matricula', false);
    end if;
  end if;
  return p_firma;
end $$;
revoke all on function app.material_firma_del_vale(uuid, jsonb, uuid, uuid) from public, anon, authenticated, service_role;

do $$
declare
  c record;
  v text;
begin
  for c in select * from (values
    ('app.vale_material(uuid, uuid)',
     $a$(select jsonb_build_object('nombre', x.nombre_completo, 'tipo', x.tipo, 'grado', r.grado, 'matricula', b.matricula)
                   from public.solicitudes_material m
                   join public.personal x on x.id = m.solicitada_por and x.servicio_id = v_servicio
                   left join public.residentes r on r.personal_id = x.id and r.servicio_id = v_servicio
                   left join public.medicos_base b on b.personal_id = x.id and b.servicio_id = v_servicio
                  where m.id = (d.m).id)$a$,
     $d$app.material_firma_del_vale(v_servicio,
                  (select x.firma from public.solicitud_material_pedidos x
                    where x.solicitud_id = (d.m).id and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.anulado_en is null),
                  (d.e).id, (d.c).id)$d$),
    ('app.fn_marcar_vale_impreso(uuid, uuid, uuid)',
     $a$       set impreso_en = now(), impreso_por = v_quien,
$a$,
     $d$       set impreso_en = now(), impreso_por = v_quien,
           firma = app.material_firma_del_vale(v_servicio, p.firma, (d.e).id, (d.c).id),
$d$),
    ('app.fn_quitar_vale_impreso(uuid)',
     $a$         impreso_por = (q.quedan -> -1 ->> 'por')::uuid
$a$,
     $d$         impreso_por = (q.quedan -> -1 ->> 'por')::uuid,
         firma = case when q.quedan <> '[]' then x.firma end
$d$)) z (funcion, antes, despues)
  loop
    v := pg_get_functiondef(c.funcion::regprocedure);
    if length(v) - length(replace(v, c.antes, '')) <> length(c.antes) then
      raise exception '1594: % ya no es la que se esperaba', c.funcion;
    end if;
    execute replace(v, c.antes, c.despues);
  end loop;
end $$;
