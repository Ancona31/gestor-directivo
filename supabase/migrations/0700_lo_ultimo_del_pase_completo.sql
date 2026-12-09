-- 0700 · La tarjeta del pase (n2; Ángel, 8 dic; maqueta aprobada
-- docs/especificacion/origen/maquetas/tarjeta-del-pase.html; origen en
-- docs/especificacion/origen/tarjeta-del-pase.md).
--
-- Dos cosas, las dos para la tarjeta:
--  1. «Lo último» completo (abajo).
--  2. La foto subida durante el pase aparece sola (más abajo: el aviso al confirmar el archivo).
--
-- «Lo último» se muestra completo en el iPad y la computadora, en un recuadro que se desplaza por
-- dentro (en el teléfono se queda en 2 renglones). La lectura del pase traía solo los DOS hechos más
-- recientes de cada paciente; ahora trae hasta DIEZ, siempre de los últimos 14 días (la ventana de
-- 0480 no cambia). Es la única diferencia: mismo servicio de la sesión, mismos permisos, misma forma.
--
-- Reglas de varias unidades: no hay tabla nueva; la función sigue tomando el servicio de la sesión en
-- su primera línea (app.servicio_id()) y filtrando por él en cada búsqueda (0480). Sin zona fija.
do $$
declare
  def text := pg_get_functiondef('app.pase_de_visita_en(timestamptz)'::regprocedure);
  nueva text;
begin
  nueva := replace(def, $v$from ultimos u where u.n <= 2)$v$, $v$from ultimos u where u.n <= 10)$v$);
  if nueva = def then
    raise exception 'app.pase_de_visita_en cambió: revisa cuántos hechos de «Lo último» trae';
  end if;
  execute nueva;
end $$;

-- Los privilegios no cambian (create or replace los conserva); se repiten por claridad (misma lista
-- en 0480 y 999): la app no elige la hora.
revoke all on function app.pase_de_visita_en(timestamptz) from public, anon, authenticated, service_role;

-- ── Una foto subida durante el pase aparece sola (en vivo, l1) ────────────────
-- El adjunto se crea al RESERVAR la subida (0078) y el archivo queda listo después, cuando el
-- servidor lo confirma (app.fn_confirmar_archivo pone `subido_en`). El aviso de 0690 salía con la
-- reserva, antes de que el archivo existiera: las pantallas releían y aún no lo veían, y nada más
-- avisaba al confirmar. Ahora la confirmación (y la anulación) del archivo de un adjunto también
-- avisa, por cada internamiento al que está ligado, en el servicio del archivo. Solo ids.
create or replace function app.en_vivo_avisar_archivo() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_estancia uuid;
begin
  for v_estancia in
    select distinct j.estancia_id from public.adjuntos j
     where j.servicio_id = new.servicio_id and j.archivo_id = new.id
  loop
    perform app.en_vivo_enviar(new.servicio_id, v_estancia);
  end loop;
  return null;
end $$;
revoke all on function app.en_vivo_avisar_archivo() from public, anon, authenticated, service_role;

create trigger en_vivo after update of subido_en, anulado_en on public.archivos
  for each row
  when (old.subido_en is distinct from new.subido_en or old.anulado_en is distinct from new.anulado_en)
  execute function app.en_vivo_avisar_archivo();

-- Y la huella del sondeo de respaldo (sin canal) cambia también cuando el archivo de un adjunto
-- queda listo o se anula.
do $$
declare
  def text := pg_get_functiondef('app.en_vivo_version()'::regprocedure);
  nueva text;
begin
  nueva := replace(def,
    $v$(select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.adjuntos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),$v$,
    $v$(select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) || '.'
            || coalesce(max(greatest(a.subido_en, a.anulado_en))::text, '')
       from public.adjuntos x
       left join public.archivos a on a.id = x.archivo_id and a.servicio_id = x.servicio_id
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),$v$);
  if nueva = def then
    raise exception 'app.en_vivo_version cambió: revisa dónde agregar los archivos de los adjuntos';
  end if;
  execute nueva;
end $$;
