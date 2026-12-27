-- 1457 · Material: «No se imprimió» y «Dejar sin imprimir» en la solicitud de material (pedido 105).
--
-- El navegador no dice si la hoja salió o si se canceló: se anota como impresa y se ofrece quitarlo.
-- Quitarlo solo borra ESA impresión: si había otra antes, queda la anterior. No reabre el pendiente ni toca
-- el material, que ya está pedido.
--
--  · solicitud_material_pedidos.impresiones: cada impresión vigente, en orden: [{id, en, por}]. `impreso_en` e
--    `impreso_por` siguen siendo los de la última. El `id` lo pone la pantalla: repetir no anota dos.
--  · app.fn_marcar_vale_impreso(p_cirugia, p_estancia, p_clave) → {folio, impreso_en, impresion}. Sin p_clave, como la
--    página de antes.
--  · app.fn_quitar_vale_impreso(p_clave) → {quitada, impreso_en, impresion}. Solo la quita quien la imprimió. Si ya no
--    está (se repitió, o nunca se guardó), no pasa nada y dice cómo quedó.
--  · app.material_impresion_mia(pedido) → uuid: la última, si es de quien mira y tiene menos de 10 minutos. Es la que
--    ofrece quitar app.pedido_material (`impresion`), y la que Piso puede poner en sus listas.
--
-- Varias unidades: sin tablas nuevas; el servicio y la unidad salen de la sesión en la primera línea y la
-- impresión se busca dentro de ellos.

alter table public.solicitud_material_pedidos
  add column impresiones jsonb not null default '[]'
    constraint solicitud_material_pedidos_impresiones check (jsonb_typeof(impresiones) = 'array');
comment on column public.solicitud_material_pedidos.impresiones is
  'Las impresiones vigentes de la solicitud, en orden: [{id, en, por}] (1457). La última es la de impreso_en e impreso_por.';

-- Las de antes. El pedido anulado ya no cambia (1283) ni se puede quitar: se queda como estaba.
update public.solicitud_material_pedidos
   set impresiones = jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'en', impreso_en, 'por', impreso_por))
 where impreso_en is not null and anulado_en is null;

create function app.material_impresion_mia(p public.solicitud_material_pedidos) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (p.impresiones -> -1 ->> 'id')::uuid
   where p.anulado_en is null and p.servicio_id = app.servicio_id() and p.unidad_id = app.unidad_id()
     and p.impreso_por = app.personal_actual() and p.impreso_en > now() - interval '10 minutes'
$$;
revoke all on function app.material_impresion_mia(public.solicitud_material_pedidos) from public, anon, authenticated, service_role;

drop function app.fn_marcar_vale_impreso(uuid, uuid);
create function app.fn_marcar_vale_impreso(p_cirugia uuid, p_estancia uuid, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_quien uuid := app.personal_actual();
  v_clave uuid := coalesce(p_clave, gen_random_uuid());
  d record;
  p public.solicitud_material_pedidos;
begin
  d := app.material_destino(v_servicio, v_unidad, p_cirugia, p_estancia);
  select * into p from public.solicitud_material_pedidos x
   where x.solicitud_id = (d.m).id and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.anulado_en is null
     for update;
  if p.id is null then
    raise exception 'Falta pedir el material' using errcode = 'P0001', hint = 'material';
  end if;
  -- No toca la solicitud: imprimir no le quita la versión a quien la está cambiando.
  if not p.impresiones @> jsonb_build_array(jsonb_build_object('id', v_clave)) then
    update public.solicitud_material_pedidos
       set impreso_en = now(), impreso_por = v_quien,
           impresiones = impresiones || jsonb_build_object('id', v_clave, 'en', now(), 'por', v_quien)
     where id = p.id and servicio_id = v_servicio
    returning * into p;
  end if;
  update public.pendientes
     set cierre_nota = cierre_nota || ', impreso'
   where estancia_id = (d.e).id and servicio_id = v_servicio and tipo = 'material_osteosintesis' and estado = 'resuelto'
     and cierre_nota = app.material_nota_de_vale(p.folio);
  return jsonb_build_object('folio', p.folio, 'impreso_en', p.impreso_en, 'impresion', app.material_impresion_mia(p));
end $$;
revoke all on function app.fn_marcar_vale_impreso(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_marcar_vale_impreso(uuid, uuid, uuid) to authenticated;
comment on function app.fn_marcar_vale_impreso(uuid, uuid, uuid) is
  'guardado: solo agrega una impresión, con su clave; no cambia nada de otra persona. El vale de material salió (1291, 1457): queda cuándo y quién en su pedido, y en la nota del pendiente de Piso.';

create function app.fn_quitar_vale_impreso(p_clave uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  p public.solicitud_material_pedidos;
  v_esta jsonb;
begin
  select * into p from public.solicitud_material_pedidos x
   where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.anulado_en is null
     and x.impresiones @> jsonb_build_array(jsonb_build_object('id', p_clave))
     for update;
  if p.id is null then
    return jsonb_build_object('quitada', false);
  end if;
  select i into v_esta from jsonb_array_elements(p.impresiones) i where i ->> 'id' = p_clave::text;
  if (v_esta ->> 'por')::uuid is distinct from app.personal_actual() then
    raise exception 'Esa impresión la hizo otra persona' using errcode = 'P0001', hint = 'material';
  end if;
  update public.solicitud_material_pedidos x
     set impresiones = q.quedan, impreso_en = (q.quedan -> -1 ->> 'en')::timestamptz,
         impreso_por = (q.quedan -> -1 ->> 'por')::uuid
    from (select coalesce(jsonb_agg(i order by n), '[]') as quedan
            from jsonb_array_elements(p.impresiones) with ordinality t (i, n)
           where i ->> 'id' <> p_clave::text) q
   where x.id = p.id and x.servicio_id = v_servicio
  returning x.* into p;
  if p.impreso_en is null then
    update public.pendientes x
       set cierre_nota = app.material_nota_de_vale(p.folio)
     where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.tipo = 'material_osteosintesis' and x.estado = 'resuelto'
       and x.cierre_nota = app.material_nota_de_vale(p.folio) || ', impreso'
       and x.estancia_id in (select m.estancia_id from public.solicitudes_material m
                              where m.id = p.solicitud_id and m.servicio_id = v_servicio
                             union all
                             select c.estancia_id from public.solicitudes_material m
                               join public.cirugias c on c.id = m.cirugia_id and c.servicio_id = m.servicio_id
                              where m.id = p.solicitud_id and m.servicio_id = v_servicio);
  end if;
  return jsonb_build_object('quitada', true, 'impreso_en', p.impreso_en, 'impresion', app.material_impresion_mia(p));
end $$;
revoke all on function app.fn_quitar_vale_impreso(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_quitar_vale_impreso(uuid) to authenticated;
comment on function app.fn_quitar_vale_impreso(uuid) is
  'guardado: quita solo una impresión propia, por su clave; no cambia nada de otra persona. «No se imprimió» y «Dejar sin imprimir» de la solicitud de material (1457). No reabre el pendiente ni toca el material.';

do $$
declare
  f constant regprocedure := 'app.pedido_material(uuid, uuid)'::regprocedure;
  viejo constant text := $v$'folio', p.folio, 'impreso_en', p.impreso_en,$v$;
  def text := pg_get_functiondef(f);
begin
  if (length(def) - length(replace(def, viejo, ''))) / length(viejo) <> 1 then
    raise exception 'app.pedido_material cambió: revisa 1457';
  end if;
  execute replace(def, viejo, viejo || $v$ 'impresion', app.material_impresion_mia(p),$v$);
end $$;
