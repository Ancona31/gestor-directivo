-- 0595 · Aviso de asignados: el residente ve, sin abrir ninguna tarjeta, los pendientes que el jefe
-- o un médico de base le asignaron (Ángel, 5 dic: «al residente que se le asigne el pendiente,
-- nunca le sale ninguna alerta de que el jefe le asignó un pendiente… ¿cómo sabe el residente que
-- le asignaron un pendiente?»; docs/especificacion/origen/aviso-de-asignados.md).
--
-- Una sola lectura, app.mis_asignados(), para todos los lugares: la franja de Resumen de piso, del
-- censo y del modo pendientes, la marca «para ti» del renglón del censo y de la tarjeta del pase, y
-- el aviso de lo nuevo (el sondeo ligero pregunta lo mismo). Sin tablas nuevas ni marcas de leído:
-- la asignación vigente de 0352/0380/0401 (public.pendiente_asignaciones) ES el aviso, y se apaga
-- sola cuando el pendiente se resuelve, se cancela o se anula (deja de estar abierto), cuando se
-- reasigna o se retira (retirada_en) o cuando el paciente sale del censo (egreso o retiro).
--
-- Reglas de varias unidades: el servicio y la persona salen de la sesión en la primera línea; cada
-- tabla se cruza por ese servicio; nada llega del cliente. Sin sesión del servicio: 42501.

create or replace function app.mis_asignados() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  if v_yo is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'pendiente_id', x.id, 'estancia_id', e.id,
             'tipo', x.tipo, 'descripcion', x.descripcion, 'datos', x.datos,
             'paciente', pa.nombre_completo, 'cama', e.cama,
             -- Sin cama: dónde espera (URG, REC u otro), como el censo.
             'espera', case when e.cama is null then (
                select jsonb_build_object('lugar', w.lugar, 'detalle', w.detalle)
                  from public.esperas_de_cama w
                 where w.estancia_id = e.id and w.servicio_id = v_servicio and w.hasta is null) end,
             'asignada_en', a.asignada_en,
             'por', jsonb_build_object('id', m.id, 'nombre', m.nombre_completo,
                                       'jefe', a.origen = 'jefe'),
             'prioritario', exists (select from public.pendiente_prioridades r
                                     where r.servicio_id = v_servicio and r.pendiente_id = x.id
                                       and r.retirada_en is null))
           order by a.asignada_en desc, a.id)
      from public.pendiente_asignaciones a
      join public.pendientes x on x.id = a.pendiente_id and x.servicio_id = v_servicio
                              and x.estado = 'abierto'
      join public.estancias e on e.id = a.estancia_id and e.servicio_id = v_servicio
                             and e.egreso_en is null and e.invalidada_en is null
      join public.pacientes pa on pa.id = e.paciente_id
      join public.personal m on m.id = a.asignada_por and m.servicio_id = v_servicio
     where a.servicio_id = v_servicio and a.asignada_a = v_yo and a.retirada_en is null), '[]'::jsonb);
end $$;

comment on function app.mis_asignados() is
  'Pendientes abiertos asignados a quien mira, de pacientes en el censo (0595). Una lectura para la franja, las marcas «para ti» y el aviso de lo nuevo.';

revoke all on function app.mis_asignados() from public, anon, service_role;
grant execute on function app.mis_asignados() to authenticated;
