-- 0701 · La huella del «en vivo» sin cambios invisibles (q2; docs/especificacion/origen/tiempo-real-pase.md,
-- «Al quedar suscrito»).
--
-- Desde q2, cada pantalla en vivo sabe con qué huella (`app.en_vivo_version()`) se pintó: el servidor
-- la lee ANTES que los datos de la pantalla. Cuando el canal queda suscrito (y al reconectar o volver
-- de una pestaña oculta) la pantalla la compara con la de ahora; si cambió, se pone al día una vez.
-- Así llega lo que otra persona cambió entre que el servidor pintó la pantalla y que el canal quedó
-- suscrito (antes se perdía hasta el siguiente cambio). Para eso la huella ya no es solo el respaldo
-- del sondeo: TODO cambio que avisa tiene que moverla. La de 0590/0690/0700 tenía tres huecos:
--
--  1. «max(actualizado_en)» o «max(xmin)» no se mueven si la escritura que confirma DESPUÉS trae un
--     valor menor que el máximo ya visto: dos transacciones casi a la vez, la que empezó primero
--     confirma al último (su now() y su xid son menores). Y un cambio a un renglón que no es el más
--     reciente, con el mismo conteo, tampoco movía un máximo de marca de tiempo si la columna no se
--     tocaba.
--  2. Varias tablas de 0590 solo contaban lo escrito el último día por su `actualizado_en`: un cambio
--     que no actualiza esa columna (o a un renglón más viejo) quedaba fuera de la ventana.
--  3. Nada garantizaba que una tabla nueva con disparador `en_vivo` entrara a la huella.
--
-- Arreglo: por cada tabla que avisa, cuántos renglones hay y la SUMA de un hash del xmin de cada uno
-- (la transacción que lo escribió por última vez). Toda inserción o cambio reemplaza el xmin de su
-- renglón, así que la suma cambia sin importar el orden en que confirmen las transacciones ni qué
-- columnas toquen (salvo una colisión de hash, despreciable). La app no borra (CLAUDE.md), y el
-- conteo cubre lo demás. El alcance es lo que enseñan las pantallas: los renglones de los
-- internamientos vivos o de hoy (y los pendientes abiertos), y lo que no es de un paciente, todo lo
-- del servicio (son tablas chicas). Los archivos de los adjuntos (0700) entran por su xmin también.
--
-- Prueba: supabase/tests/701_huella_en_vivo_sin_huecos.sql comprueba que cada tabla con disparador
-- `en_vivo` aparece en la huella (un disparador nuevo sin su renglón aquí la hace fallar), que la
-- huella se mueve con cambios que el máximo no veía, y que la de la unidad vecina no se mueve.
--
-- Varias unidades: sin tablas nuevas. El servicio sale de la sesión en la primera línea y filtra
-- cada búsqueda; el cliente nunca lo elige. Solo lectura. Sin zona horaria fija.

create or replace function app.en_vivo_version() returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_desde timestamptz := now() - interval '1 day';
  v_vivas uuid[];
  v_pacientes uuid[];
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  -- Los internamientos que las pantallas enseñan: vivos, o que cambiaron (egreso) en el día.
  select coalesce(array_agg(e.id), '{}'), coalesce(array_agg(distinct e.paciente_id), '{}')
    into v_vivas, v_pacientes
    from public.estancias e
   where e.servicio_id = v_servicio and (e.egreso_en is null or e.actualizado_en > v_desde);

  -- Cada renglón: «conteo.suma del hash del xmin» de una tabla que avisa.
  return md5(concat_ws('|',
    -- El paciente y su internamiento.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.estancias x
      where x.servicio_id = v_servicio and x.id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pacientes x
      where x.servicio_id = v_servicio and x.id = any (v_pacientes)),
    -- Pendientes: los de los internamientos a la vista y los abiertos de todo el servicio.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendientes x
      where x.servicio_id = v_servicio and (x.estancia_id = any (v_vivas) or x.estado = 'abierto')),
    -- Lo demás de cada internamiento a la vista (0590, 0599, 0690).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_asignaciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_tomas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_solicitudes x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_prioridades x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_actualizaciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pase_vistos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.altas_iniciadas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.altas_diferidas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.protocolo_inicios x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.laboratorios x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.laboratorios_personalizados x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.esperas_de_cama x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.valoraciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.manejos_conjuntos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_series x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_serie_vueltas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_resultados x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_resultados_agregados x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_envios x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_aplazamientos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.pendiente_serie_cambios x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    -- Estudios y fotos: el adjunto y su archivo (que queda listo o se anula después; 0700). El
    -- conteo de archivos listos va aparte del xmin: si la reserva y la confirmación cayeran en la
    -- misma transacción (solo pasa en las pruebas SQL), el xmin no se movería y el listo sí.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
            || '.' || coalesce(sum(hashtext(a.xmin::text)::bigint), 0)
            || '.' || count(a.subido_en)
       from public.adjuntos x
       left join public.archivos a on a.id = x.archivo_id and a.servicio_id = x.servicio_id
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.baterias_laboratorio x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.estancia_estados x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.estancia_egresos_deshechos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.salidas_de_unidad x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.salidas_operado x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.cambios_de_servicio x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.cirugias x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.cirugia_preparacion x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.programar_eventos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.programar_detenciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.protocolo_excepciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.formatos_emitidos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.entrega_vigilar x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.valoracion_pedidos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.valoracion_vueltas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.valoracion_pelotas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.valoracion_decisiones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    -- Lo que no es de un paciente: todo lo del servicio.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.camas x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.configuracion_servicio x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.entregas_guardia x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.acuses_entrega x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.entregas_pedidas x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.guardia_asignaciones x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.prioridad_no_se_pudo x
      where x.servicio_id = v_servicio)));
end $$;

revoke all on function app.en_vivo_version() from public, anon;
grant execute on function app.en_vivo_version() to authenticated;
