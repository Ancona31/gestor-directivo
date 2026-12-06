-- 0643 · Regresión tras r1: la VPA cerrada sin capturar ya no renace sola (r2, 6 dic 2026).
-- Origen: docs/estado/reportes/r2-regresiones-tras-r1.md; decisiones del jefe en
-- docs/especificacion/origen/fallas-de-fondo-6-dic.md.
--
-- Qué pasaba. 0640 metió en app.recalcular_estado una regla nueva (app.protocolo_vpa_abierta): en
-- protocolo y sin VPA con resultado, si su pendiente se había cerrado («No aplica», anulado,
-- cancelado o resuelto con «Ya está») sin capturarla, nacía otra VPA encadenada. recalcular_estado
-- corre con casi cualquier evento (cerrar CUALQUIER pendiente del paciente, capturar, grave…), así
-- que la VPA renacía al hacer otra cosa:
--   · el modo pendientes proponía «Pedir N valoraciones o interconsultas · A N pacientes solo les
--     falta esto…» a residentes cuyo piso ya estaba al día y nunca llegaba «al corriente»;
--   · la ficha mostraba dos VPA (la resuelta y la renacida) en «Fotos de valoraciones y estudios»;
--   · «No aplica» en la VPA (que el jefe dejó a cualquiera, con motivo) no servía: volvía sola.
-- Nada de eso lo pidió el jefe. Lo que pidió (6 dic) para «Completar protocolo con algo que no se
-- captura ahí» es: «dice el motivo con su número y da acceso directo a lo que lo resuelve». Eso ya
-- lo cumple el juez único sin crear pendientes: el semáforo dice «Falta valoración preanestésica»
-- aunque el pendiente esté cerrado (0598), el juicio lo trae como motivo `falta_vpa`, el paciente
-- NO queda «Listo para programar», y la página «Completar protocolo» captura la VPA aunque no haya
-- pendiente abierto (motivo → «Completar»).
--
-- Qué cambia (solo esto):
--  1. app.recalcular_estado ya no hace nacer VPA. Vuelve a lo de antes de 0640 en ese punto; lo
--     demás de 0640/0641 (vencer laboratorios, terminar el camino 2, sincronizar «Programar»,
--     derivar con el juez) queda igual.
--  2. app.protocolo_vpa_abierta vuelve a la regla de 0598 para datos viejos: solo da la VPA a quien
--     está en protocolo y NUNCA tuvo una (ni pedida ni capturada). Una VPA pedida y cerrada no se
--     repone. Solo la usa app.vpa_faltante_del_protocolo (servicio por servicio, sin permiso para
--     nadie).
-- Lo que NO cambia: un solo juez; «Falta VPA» sigue deteniendo el camino normal; VPO/VPA «no apto»
-- y grave siguen deteniendo; los laboratorios presentes fuera de rango solo avisan; nadie se
-- arregla a mano (sin backfill: las VPA que ya renacieron se quedan como están, con su historia).
--
-- Varias unidades: sin tablas ni políticas nuevas. app.protocolo_vpa_abierta busca la estancia y
-- sus pendientes con el servicio de la estancia; app.recalcular_estado no cambia de forma.

-- ── 1. recalcular_estado sin hacer nacer VPA ────────────────────────────────────
do $$
declare
  d text := pg_get_functiondef('app.recalcular_estado(uuid)'::regprocedure);
  viejo text := $v$  perform app.protocolo_vpa_abierta(e.id);
$v$;
begin
  if position(viejo in d) = 0 or position(viejo in substr(d, position(viejo in d) + 1)) > 0 then
    raise exception '0643: app.recalcular_estado cambió; revisa el parche';
  end if;
  execute replace(d, viejo, '');
end $$;

-- ── 2. La VPA de datos viejos, con la regla de 0598 ─────────────────────────────
create or replace function app.protocolo_vpa_abierta(p_estancia uuid) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  n public.pendientes;
begin
  select * into e from public.estancias x where x.id = p_estancia;
  -- Solo quien nunca tuvo VPA (ni pedida ni capturada): la pedida y cerrada no se repone (0643).
  if e.id is null or not app.vpa_exigida(e)
     or exists (select from public.pendientes p
                 where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.tipo = 'vpa')
     or exists (select from public.valoraciones v
                 where v.estancia_id = e.id and v.servicio_id = e.servicio_id and v.tipo = 'vpa'
                   and v.anulado_en is null)
     or exists (select from public.cirugias c
                 where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada') then
    return false;
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, datos)
  values (e.unidad_id, e.servicio_id, e.id, 'vpa', 'regla', 'vpa', jsonb_build_object('migracion', '0598'))
  on conflict do nothing
  returning * into n;
  return n.id is not null;
end $$;
revoke all on function app.protocolo_vpa_abierta(uuid) from public, anon, authenticated, service_role;
comment on function app.protocolo_vpa_abierta(uuid) is
  'Datos viejos (0598, 0643): la VPA para quien está en protocolo y nunca tuvo una. No repone la VPA pedida y cerrada sin capturar: el juez la sigue contando como «Falta VPA» y «Completar protocolo» la captura.';

comment on function app.puede_no_aplica_de(public.pendientes, public.estancias, boolean, uuid, boolean) is
  'Para la pantalla (0640, 0643): «No aplica» de cualquiera con motivo en lo que nace solo. La VPA que el protocolo exige no se ofrece: es «sí o sí» (0598) y cerrarla sin capturarla no quita «Falta VPA"; se cierra capturándola.';
