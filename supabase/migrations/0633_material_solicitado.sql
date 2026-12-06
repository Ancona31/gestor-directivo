-- 0633 · Material de osteosíntesis: al imprimir la hoja o al entregarla, se termina el pendiente.
-- Origen: docs/especificacion/origen/fallas-de-fondo-6-dic.md, decisión 2. Ángel: «en el flujo de
-- pendiente de material de osteosíntesis, al imprimir la hoja o al entregarla ahí se termina el
-- pendiente, debe salir como material solicitado, no es necesario recabar nada; también esta
-- solicitud saldrá en el flujo de programación cuando programemos cirugía».
--
--  · Disparador AFTER INSERT en public.pendiente_solicitudes: la primera solicitud (impresa o «Ya la
--    entregué sin imprimir», lo que pase primero) de un pendiente abierto de material lo cierra
--    «Hecho» con la nota «Material solicitado», a nombre de quien la registró y a esa hora. Sin
--    segundo tiempo («recabar»). La solicitud heredada al reabrir con «Deshacer» (0141) no lo
--    vuelve a cerrar: el reabierto se queda abierto hasta que alguien lo resuelva.
--  · app.material_solicitado_de(estancia): el dato consultable para Quirófano (que no se construye
--    aquí): solicitado sí/no, cuándo, quién, cómo (impresa con folio o sin imprimir) y el texto del
--    material. Lectura con la estancia leída por RLS: busca dentro de su servicio.
--  · Antes (0401/0510) el material imprimía y pasaba a «Confirmar que llegó el material»; los que hoy
--    están ahí siguen como están (regla para los existentes: no se tocan; se cierran con «Ya llegó»).
--
-- Varias unidades: sin tablas nuevas; el disparador cierra solo el pendiente de la misma fila
-- (servicio y estancia de la solicitud).

create or replace function app.material_solicitado_cierra() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.heredada_de is not null or new.deshecha_en is not null then
    return new;
  end if;
  update public.pendientes p
     set estado = 'resuelto', cerrado_en = new.creado_en, cerrado_por = new.registrada_por,
         cierre_decision = 'hecho', cierre_nota = 'Material solicitado'
   where p.id = new.pendiente_id and p.servicio_id = new.servicio_id and p.estancia_id = new.estancia_id
     and p.tipo = 'material_osteosintesis' and p.estado = 'abierto';
  return new;
end $$;
revoke all on function app.material_solicitado_cierra() from public, anon, authenticated, service_role;
create trigger material_solicitado after insert on public.pendiente_solicitudes
  for each row execute function app.material_solicitado_cierra();

-- Para Quirófano: ¿se solicitó el material? La solicitud vigente más reciente de la estancia.
create or replace function app.material_solicitado_de(e public.estancias) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((
    select jsonb_build_object(
             'solicitado', true, 'en', s.creado_en, 'modo', s.modo, 'folio', s.folio,
             'por', (select x.nombre_completo from public.personal x
                      where x.id = s.registrada_por and x.servicio_id = e.servicio_id),
             'material', p.descripcion, 'pendiente_id', p.id)
      from public.pendiente_solicitudes s
      join public.pendientes p on p.id = s.pendiente_id and p.servicio_id = s.servicio_id
     where s.estancia_id = e.id and s.servicio_id = e.servicio_id and s.deshecha_en is null
       and p.tipo = 'material_osteosintesis' and p.estado <> 'cancelado'
     order by s.creado_en desc, s.id
     limit 1), jsonb_build_object('solicitado', false))
$$;
revoke all on function app.material_solicitado_de(public.estancias) from public, anon, authenticated, service_role;
grant execute on function app.material_solicitado_de(public.estancias) to authenticated, service_role;
