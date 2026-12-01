-- La foto de la hoja de laboratorio NUNCA sustituye la captura (agregado del dueño, 30 nov).
--
-- Regla, en la base: la hoja (documento ligado a una batería, adjuntos.bateria_id) solo se adjunta
-- a una batería que tiene al menos un valor capturado y no anulado (fijo o agregado). Una foto
-- sola no guarda batería (fn_capturar_bateria ya exige un valor), no cierra el pendiente de
-- laboratorios ni completa el protocolo ni cuenta para la vigencia: esas reglas solo leen los
-- VALORES de los laboratorios requeridos (app.censo_labs_vigentes, app.vigencia_labs). Subir una
-- hoja como documento suelto (app.fn_reservar_adjunto, sin batería) sigue siendo posible y no
-- toca pendientes ni protocolo.
--
--   · app.fn_reservar_hoja_laboratorio: 22023 "hoja_sin_valores" si la batería no tiene valores.
--   · Disparador antes de insertar en adjuntos (cualquier camino, también los futuros): la misma
--     comprobación.

create or replace function app.bateria_tiene_valores(p_bateria uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.laboratorios l where l.bateria_id = p_bateria and l.anulado_en is null)
      or exists (select from public.laboratorios_personalizados l where l.bateria_id = p_bateria and l.anulado_en is null)
$$;
revoke all on function app.bateria_tiene_valores(uuid) from public;

do $$
declare
  def text := pg_get_functiondef('app.fn_reservar_hoja_laboratorio(uuid, bigint, integer)'::regprocedure);
  nueva text;
begin
  if position('bateria_tiene_valores' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$  e := app.censo_tomar_estancia(b.estancia_id);$v$,
$v$  e := app.censo_tomar_estancia(b.estancia_id);
  if not app.bateria_tiene_valores(b.id) then
    raise exception 'La hoja va junto a los valores: captura al menos un valor de esta toma'
      using errcode = '22023', hint = 'hoja_sin_valores';
  end if;$v$);
  if nueva = def then
    raise exception 'app.fn_reservar_hoja_laboratorio cambió: revisa dónde exigir los valores';
  end if;
  execute nueva;
end $$;

create or replace function app.hoja_con_valores() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.bateria_id is not null and not app.bateria_tiene_valores(new.bateria_id) then
    raise exception 'La hoja va junto a los valores: captura al menos un valor de esta toma'
      using errcode = '22023', hint = 'hoja_sin_valores';
  end if;
  return new;
end $$;
revoke all on function app.hoja_con_valores() from public;
create trigger hoja_con_valores before insert on public.adjuntos
  for each row when (new.bateria_id is not null) execute function app.hoja_con_valores();
