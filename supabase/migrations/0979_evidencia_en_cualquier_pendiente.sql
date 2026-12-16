-- 0979 · Evidencia en cualquier pendiente (p9; decisión del Dr. Ángel, 16 dic: «los pendientes
-- simples deben de ser con un toque… debe de haber alguna forma de poder anexar evidencia… que se
-- pueda anexar evidencia fotográfica, o sea, cualquier pendiente»).
--
--  1. La foto como documento (PDF ligado al pendiente, el mismo camino de 0120/0135/0650) se puede
--     ligar a CUALQUIER pendiente: laboratorios, preparación, valoraciones, interconsulta, lo escrito
--     a mano… Antes solo VPO, VPA, ECG, «otro», curación y laboratorio especial. Las radiografías
--     siguen siendo ESTUDIO (la foto completa en «Agregar estudio», 0135): no pasan a documento.
--     El «lugar fijo» de la ficha (app.fotos_de_pendientes) no cambia: sigue con VPO, VPA, ECG y Rx.
--  2. La nota agregada después de cerrar (app.fn_agregar_resultado_pendiente, 0671) vale para
--     cualquier pendiente cerrado como hecho, no solo el laboratorio especial: completar es un toque
--     y la nota llega después, con quién y cuándo, sin reescribir el cierre. «No aplica» y anulado no.
--
-- Varias unidades: sin tablas nuevas. fn_reservar_adjunto ya toma el servicio de la sesión y busca
-- el pendiente dentro de la estancia de ese servicio; fn_agregar_resultado_pendiente toma el servicio
-- de la sesión en su primera línea (app.exigir_captura) y busca el pendiente con él.

-- ── 1. Foto como documento en cualquier pendiente ───────────────────────────────
create or replace function app.pendientes_con_foto(t public.tipo_archivo) returns public.tipo_pendiente[]
language sql immutable parallel safe as $$
  select case t
    when 'documento' then array(
      select x from unnest(enum_range(null::public.tipo_pendiente)) x
       where x not in ('rx_lesion', 'rx_torax', 'rx_control'))
    when 'estudio' then array['rx_lesion', 'rx_torax', 'rx_control']::public.tipo_pendiente[]
    else '{}'::public.tipo_pendiente[] end
$$;
revoke all on function app.pendientes_con_foto(public.tipo_archivo) from public, anon;
grant execute on function app.pendientes_con_foto(public.tipo_archivo) to authenticated, service_role;
comment on function app.pendientes_con_foto(public.tipo_archivo) is
  'p9 (0979): a qué pendientes se liga una foto. Documento: cualquiera menos las radiografías; estudio: las radiografías.';

-- ── 2. Nota agregada después de cerrar, en cualquier pendiente hecho ────────────
create or replace function app.fn_agregar_resultado_pendiente(
  p_pendiente uuid, p_texto text, p_clave_idempotencia uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_texto text := nullif(regexp_replace(trim(coalesce(p_texto, '')), '\s+', ' ', 'g'), '');
  p public.pendientes;
  r public.pendiente_resultados_agregados;
begin
  perform app.exigir_quien_completa();
  if p_clave_idempotencia is not null then
    select * into r from public.pendiente_resultados_agregados x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave_idempotencia;
    if r.id is not null then
      if r.pendiente_id <> p_pendiente then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return jsonb_build_object('agregado', to_jsonb(r), 'repetido', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio
   for share;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  if p.estado <> 'resuelto' then
    raise exception 'Solo a un pendiente ya cerrado como hecho' using errcode = 'P0001';
  end if;
  if v_texto is null then
    raise exception 'Escribe la nota' using errcode = '22023', hint = 'falta_resultado';
  end if;
  if length(v_texto) > 300 or v_texto ~ '[[:cntrl:]]' then
    raise exception 'La nota cabe en 300 letras' using errcode = '22023';
  end if;
  insert into public.pendiente_resultados_agregados
    (unidad_id, servicio_id, estancia_id, pendiente_id, texto, clave_idempotencia, creado_por)
  values (p.unidad_id, p.servicio_id, p.estancia_id, p.id, v_texto, p_clave_idempotencia, app.personal_actual())
  returning * into r;
  return jsonb_build_object('agregado', to_jsonb(r), 'repetido', false);
end $$;
revoke all on function app.fn_agregar_resultado_pendiente(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_agregar_resultado_pendiente(uuid, text, uuid) to authenticated;
comment on function app.fn_agregar_resultado_pendiente(uuid, text, uuid) is
  'g1 (0671), p9 (0979): agrega una nota (o el resultado) a un pendiente ya cerrado como hecho, con quién y cuándo; no reescribe el cierre.';
comment on table public.pendiente_resultados_agregados is
  'Nota o resultado agregado después de cerrar un pendiente como hecho (0671; cualquier pendiente desde 0979): texto, quién y cuándo. No reescribe el cierre. Inmutable.';
