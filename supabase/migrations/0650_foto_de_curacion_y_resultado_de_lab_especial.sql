-- 0650 · Curación suelta con foto opcional y laboratorio especial que pide su resultado (u1; Ángel,
-- 6 dic: docs/especificacion/origen/resultados-en-completados.md, «Decisiones del 6 dic»).
--
--   · Curación suelta: «sí [puede llevar foto] pero no debe de ser obligatorio».
--   · «Sí, laboratorio especial debe pedir resultado.»
--
-- 1. La foto se puede ligar a una curación (aunque no sea de serie) y a un laboratorio especial: las
--    dos como documento (foto recortada en PDF), igual que el pendiente simple (0401) y las vueltas de
--    una serie (0599). Mismo camino y mismos permisos: app.fn_reservar_adjunto → Storage con URL
--    firmada → confirmación; el adjunto queda en adjuntos.pendiente_id (por id, del mismo
--    internamiento). El «lugar fijo» de la foto (app.fotos_de_pendientes: VPO, VPA, ECG, Rx) no
--    cambia.
-- 2. El laboratorio especial no se cierra como HECHO sin su resultado: el texto (lo que dice el
--    reporte, p. ej. «Ferritina 480 ng/mL») en la nota de cierre de su propia fila
--    (pendientes.cierre_nota, por id, como el pendiente simple y la transfusión en t1) y/o una foto
--    del reporte ligada a él (adjuntos.pendiente_id). Al menos uno de los dos.
--    · Por qué la nota de cierre y no pendiente_resultados (0630): el resultado es texto libre del
--      mismo cierre y de la misma fila; 0630 ya lo muestra (app.resultado_de_pendiente → «nota») en
--      el renglón del completado, el detalle, «Desde el último pase», «Lo último» del pase y
--      «Pendientes de hoy». pendiente_resultados liga lo que vive en OTRA tabla (batería, valoración).
--    · Solo la transición abierto → resuelto con decisión «hecho» (o sin decisión). «No aplica»
--      (cancelado), anular y «consulta externa» siguen su propio camino con su motivo. El egreso que
--      cierra todo deja su nota («Al egreso: …») y no se bloquea.
--    · Lo ya cerrado no se toca: el disparador solo mira el cierre que está ocurriendo; lo cerrado
--      sin nota ni foto sigue diciendo «Completado sin resultado capturado».
--    · Disparador como app.serie_exige_foto (0599): no toca fn_decidir_pendiente (la cambia otro
--      escritor). Toma el servicio de la fila (ya pasó por la función que la cerró) y filtra por él.

-- ── 1. A qué pendientes se liga una foto ──────────────────────────────────────
create or replace function app.pendientes_con_foto(t public.tipo_archivo) returns public.tipo_pendiente[]
language sql immutable parallel safe as $$
  select case t
    when 'documento' then array['vpo', 'vpa', 'ecg', 'otro', 'curacion', 'lab_especial']::public.tipo_pendiente[]
    when 'estudio' then array['rx_lesion', 'rx_torax', 'rx_control']::public.tipo_pendiente[]
    else '{}'::public.tipo_pendiente[] end
$$;
revoke all on function app.pendientes_con_foto(public.tipo_archivo) from public, anon;
grant execute on function app.pendientes_con_foto(public.tipo_archivo) to authenticated, service_role;

-- ── 2. El laboratorio especial pide su resultado ──────────────────────────────
create or replace function app.lab_especial_pide_resultado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(new.cierre_decision, 'hecho') = 'hecho'
     and nullif(trim(coalesce(new.cierre_nota, '')), '') is null
     and not exists (select from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                      where j.pendiente_id = new.id and j.servicio_id = new.servicio_id
                        and j.estancia_id = new.estancia_id
                        and a.subido_en is not null and a.anulado_en is null) then
    raise exception 'Escribe el resultado o toma foto del reporte para cerrarlo'
      using errcode = 'P0001', hint = 'falta_resultado';
  end if;
  return new;
end $$;
revoke all on function app.lab_especial_pide_resultado() from public, anon, authenticated, service_role;
create trigger lab_especial_pide_resultado before update of estado on public.pendientes
  for each row when (old.estado = 'abierto' and new.estado = 'resuelto' and new.tipo = 'lab_especial')
  execute function app.lab_especial_pide_resultado();
comment on function app.lab_especial_pide_resultado() is
  'u1 (0650): el laboratorio especial no se cierra como hecho sin su resultado (nota de cierre) o la foto del reporte.';
