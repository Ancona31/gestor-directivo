-- 1297 · Piso: poner o quitar «grave» lleva la versión del paciente que la persona vio.
-- Origen: auditoría de guardado (23-dic). Sin versión, el último toque ganaba aunque otra persona lo hubiera
-- marcado o corregido un momento antes.
--
--  · app.fn_marcar_grave(uuid, boolean, text, integer) sustituye a la de tres argumentos (0042). La versión es
--    opcional y va al final: quien todavía no la manda sigue igual que antes, con el mismo nombre de parámetros.
--  · Con una versión que ya no es la actual: si el paciente ya está como se pide (se perdió la respuesta y se
--    repite, o alguien más hizo lo mismo), contesta lo que hay sin volver a escribir. Si no, 40001 con la pista
--    conflicto_version y cómo está ahora.
--
-- Varias unidades: censo_tomar_estancia toma el servicio de la sesión en su primera línea y busca al paciente en él.

drop function app.fn_marcar_grave(uuid, boolean, text);

create function app.fn_marcar_grave(
  p_estancia uuid, p_grave boolean, p_motivo text default null, p_version integer default null)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_motivo text := left(nullif(trim(p_motivo), ''), 200);
begin
  if p_grave is null then
    raise exception 'Falta indicar si está grave' using errcode = '22023';
  end if;
  if p_version is not null and e.version <> p_version then
    if e.grave = p_grave and (not p_grave or v_motivo is null or v_motivo is not distinct from e.grave_motivo) then
      return e;
    end if;
    raise exception 'Este paciente cambió mientras lo veías. Ahora %. Revísalo antes de cambiarlo',
      case when e.grave then 'está grave' || coalesce(': ' || nullif(trim(e.grave_motivo), ''), '')
           else 'no está grave' end
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  if p_grave and v_motivo is null and nullif(trim(e.grave_motivo), '') is null then
    raise exception 'Un paciente grave requiere motivo' using errcode = '22023';
  end if;
  update public.estancias
     set grave = p_grave,
         grave_motivo = case when p_grave then coalesce(v_motivo, e.grave_motivo) end
   where id = e.id;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return e;
end $$;
revoke all on function app.fn_marcar_grave(uuid, boolean, text, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_marcar_grave(uuid, boolean, text, integer) to authenticated;
