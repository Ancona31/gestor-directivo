-- 1352 · Base: la zona horaria de una unidad es una de las de México.
-- Origen: docs/propuestas/fase-2-hospitales-y-hora.md §2 (Hora, regla 1).
--
-- La columna aceptaba cualquier texto y toda función que pregunta la hora depende de él. La lista son las zonas de
-- México de la base IANA, sin sus alias. Una zona nueva entra con otra migración: reemplazar la función.
--
-- La regla se revisa al dar de alta una unidad y al cambiarle la zona: es un disparador y no un check porque un check,
-- aun sin validar lo que ya existe, se vuelve a revisar en cada cambio del renglón. Así, una unidad de antes con una zona
-- fuera de la lista sigue guardando sus demás datos. Si hay alguna, la migración termina y avisa cuántas son y qué hacer.
--
-- Varias unidades: cada una tiene la suya. El valor por omisión se queda hasta que la zona se elija al dar de alta.

create function app.es_zona_de_mexico(p_zona text) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(p_zona = any (array[
    'America/Bahia_Banderas', 'America/Cancun', 'America/Chihuahua', 'America/Ciudad_Juarez', 'America/Hermosillo',
    'America/Matamoros', 'America/Mazatlan', 'America/Merida', 'America/Mexico_City', 'America/Monterrey',
    'America/Ojinaga', 'America/Tijuana']), false)
$$;
revoke all on function app.es_zona_de_mexico(text) from public, anon, authenticated, service_role;

create function app.unidad_zona_valida() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.zona_horaria is not distinct from old.zona_horaria then
    return new;
  end if;
  if not app.es_zona_de_mexico(new.zona_horaria) then
    raise exception 'La zona horaria de la unidad no es una de las de México'
      using errcode = '23514', table = 'unidades', constraint = 'unidades_zona_de_mexico';
  end if;
  return new;
end $$;
revoke all on function app.unidad_zona_valida() from public, anon, authenticated, service_role;

create trigger zona_de_mexico before insert or update on public.unidades
  for each row execute function app.unidad_zona_valida();

-- Ya con la regla puesta, para que no entre otra mientras se cuentan.
do $$
declare
  v_fuera bigint := (select count(*) from public.unidades where not app.es_zona_de_mexico(zona_horaria));
begin
  if v_fuera > 0 then
    raise warning 'Unidades con una zona horaria fuera de la lista de México: %. No se cambiaron.', v_fuera
      using hint = 'Corrige la zona de cada una. Para verlas: '
                   'select id, zona_horaria from public.unidades where not app.es_zona_de_mexico(zona_horaria);';
  end if;
end $$;

comment on column public.unidades.zona_horaria is
  'Zona IANA de la unidad, una de app.es_zona_de_mexico. El valor por omisión es provisional: se quita en la fase 6, cuando se elija al dar de alta la unidad.';
