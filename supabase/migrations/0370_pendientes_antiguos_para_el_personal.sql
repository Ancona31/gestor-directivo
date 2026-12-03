-- 0370 · «Pendientes más antiguos» para todo el personal del piso (entrevista del 2 dic, puntos 30
-- y 31; docs/decisiones/2026-12-02-entrevista-mesa-de-mejora.md): al salir del tablero del jefe, la
-- lista se muda a «Resumen de piso» (antes «Hoy en el piso»), visible para todos, junto a los
-- pendientes por tipo. Hasta hoy solo el jefe la leía (0142, 0230).
--
-- Qué cambia: SOLO la puerta de app.pendientes_antiguos(). Antes, «solo el jefe»; ahora, el jefe
-- (titular o suplente vigente) y las sesiones de captura del piso (ámbito «personal»: residentes,
-- médicos de base y la computadora del piso). Quirófano sigue fuera (42501), igual que en
-- app.censo_del_dia(). El cuerpo es el de 0230, sin un cambio.
--
-- Por qué no se fuga nada: la función sigue siendo SECURITY INVOKER (decide la RLS de pendientes,
-- estancias, pacientes y personal, que ya dejan leer al personal SOLO su servicio: es lo mismo que
-- el censo le enseña renglón por renglón) y toma el servicio de la sesión en su primera línea
-- (app.servicio_id()); ningún id llega del cliente. La unidad vecina no ve nada (prueba 370).
--
-- La programación condicionada («Les falta algo») NO necesita lectura nueva: Resumen de piso la
-- arma del censo que el personal ya recibe (src/lib/dominio/hoy/programacion.ts), con la misma
-- definición de «listo» que «Listos para programar». app.programacion_servicio() sigue siendo del jefe.

create or replace function app.pendientes_antiguos()
 returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() = 'personal') then
    raise exception 'Solo el personal del piso ve los pendientes antiguos del servicio' using errcode = '42501';
  end if;
  return (with
  -- El protocolo de los que tienen «Programar» abierto, en un paso.
  reg as materialized (
    select r.estancia_id, r.prot
      from app.censo_reglas(array(select distinct y.estancia_id from public.pendientes y
                                   where y.servicio_id = v_servicio and y.tipo = 'programar_cirugia'
                                     and y.estado = 'abierto')) r
  )
  select jsonb_build_object(
    'generado_en', now(),
    'umbral_horas', (app.config_censo(v_servicio) ->> 'alerta_pendiente_horas')::numeric,
    'pendientes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pendiente_id', x.id, 'estancia_id', e.id, 'cama', e.cama, 'nombre', pa.nombre_completo,
               'tipo', x.tipo, 'grupo', app.grupo_pendiente(x.tipo), 'descripcion', x.descripcion,
               'origen', x.origen, 'del_jefe', x.del_jefe,
               'creado_en', x.creado_en, 'nacio_en', x.nacio_en, 'nacio_de', x.nacio_de,
               'proceso_desde', x.proceso_desde,
               'condicion', case when x.tipo = 'programar_cirugia'
                                 then app.programar_condicion_con(x, e, r.prot) ->> 'condicion' end,
               'creado_por', case when x.creado_por is not null then jsonb_build_object(
                 'id', x.creado_por,
                 'nombre', (select m.nombre_completo from public.personal m where m.id = x.creado_por)) end)
             order by x.nacio_en, x.id)
        from public.pendientes x
        join public.estancias e on e.id = x.estancia_id
        join public.pacientes pa on pa.id = e.paciente_id
        left join reg r on r.estancia_id = e.id and x.tipo = 'programar_cirugia'
       where x.servicio_id = v_servicio and x.estado = 'abierto'
         and e.egreso_en is null and e.invalidada_en is null
         -- "A cargo de otro servicio" es un estado del paciente con su actualización diaria, no un
         -- trabajo por hacer: no entra.
         and x.tipo <> 'a_cargo_otro_servicio'), '[]'::jsonb)));
end $$;

revoke all on function app.pendientes_antiguos() from public, anon;
grant execute on function app.pendientes_antiguos() to authenticated;
