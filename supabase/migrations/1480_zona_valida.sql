-- 1480 · Base: la zona horaria de una unidad es una de las de México.
-- Origen: docs/propuestas/fase-2-hospitales-y-hora.md §2 (Hora, regla 1).
--
-- La columna aceptaba cualquier texto y toda función que pregunta la hora depende de él. La lista son las zonas de
-- México de la base IANA, sin sus alias. Una zona nueva entra con otra migración: reemplazar la función.
-- Al agregarla se revisan las unidades que ya existen; si alguna no cumple, la migración no pasa.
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
-- El check la llama con el papel de quien escribe. Es pura: solo compara un texto con la lista.
grant execute on function app.es_zona_de_mexico(text) to authenticated, service_role;

alter table public.unidades
  add constraint unidades_zona_de_mexico check (app.es_zona_de_mexico(zona_horaria));

comment on column public.unidades.zona_horaria is
  'Zona IANA de la unidad, una de app.es_zona_de_mexico. El valor por omisión es provisional: se quita en la fase 6, cuando se elija al dar de alta la unidad.';
