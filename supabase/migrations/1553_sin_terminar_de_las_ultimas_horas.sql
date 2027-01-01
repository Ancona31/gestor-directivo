-- 1553 · De los archivos que no se terminaron de subir, el tope de 60 por persona (1548) cuenta solo los de las últimas 2 horas: lo que
-- dura el permiso para subir cada uno (app.puede_subir_objeto). Quien tuvo mala red en la mañana sigue subiendo fotos en la tarde.
-- Los demás topes siguen en 24 horas y cuentan todo, terminado o no.
create or replace function app.revisar_tope_de_archivos(p_servicio uuid, p_persona uuid, p_bytes bigint) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_sesion uuid := auth.uid();
  v record;
begin
  -- Lo que genera el servidor no tiene tope.
  if v_sesion is null then
    return;
  end if;
  -- De uno en uno por persona: dos a la vez no pasan con la misma cuenta.
  perform pg_advisory_xact_lock(hashtextextended('archivos:' || coalesce(p_persona, v_sesion)::text, 0));
  select count(*) as total, coalesce(sum(a.bytes), 0) as bytes,
         count(*) filter (where s.suyo) as suyos, coalesce(sum(a.bytes) filter (where s.suyo), 0) as sus_bytes,
         count(*) filter (where s.suyo and a.subido_en is null and a.creado_en > now() - interval '2 hours') as sin_terminar
    into v
    from public.archivos a,
         lateral (select coalesce(a.creado_por = p_persona, false) or (p_persona is null and a.creado_por_sesion = v_sesion) as suyo) s
   where a.servicio_id = p_servicio and a.creado_en > now() - interval '24 hours'
     and (a.creado_por is not null or a.creado_por_sesion is not null);
  if v.suyos >= 300 or v.sus_bytes + p_bytes > 1073741824 or v.sin_terminar >= 60
     or v.total >= 3000 or v.bytes + p_bytes > 6442450944 then
    raise exception 'Demasiados archivos seguidos; espera un poco' using errcode = '54000', hint = 'tope_archivos';
  end if;
end $$;
revoke all on function app.revisar_tope_de_archivos(uuid, uuid, bigint) from public, anon, authenticated, service_role;
