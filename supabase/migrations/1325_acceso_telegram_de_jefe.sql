-- 1325 · El código para vincular el Telegram de un jefe titular lo genera un jefe titular de su
-- servicio (decisión de Ángel, 25-dic-2026: «Sí, solo el titular»).
--
-- «Titular»: el mecanismo de siempre (0810, 0822, 1100): la fila de app.jefe() —el jefe o el suplente
-- vigente, con su segundo factor— con tipo = 'jefe'.
--
-- Qué cambia: app.generar_codigo_telegram_jefe (0011), con la misma firma y los mismos permisos.
-- Qué NO cambia: el código del resto del personal del servicio (también el propio del suplente) lo
-- generan el titular o su suplente vigente; la vinculación con el código (0010) y su vigencia.
-- El servicio y la unidad salen de la sesión. Sin tablas ni columnas nuevas.
-- Prueba: supabase/tests/1325_acceso_telegram_de_jefe.sql.
create or replace function app.generar_codigo_telegram_jefe(personal uuid)
returns text
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  j public.personal := app.jefe();
  v_tipo public.tipo_personal;
begin
  if j.id is null then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  select p.tipo into v_tipo
    from public.personal p
   where p.id = generar_codigo_telegram_jefe.personal
     and p.servicio_id = j.servicio_id and p.unidad_id = j.unidad_id and p.activo;
  if v_tipo is null then
    raise exception 'Personal no disponible en este servicio' using errcode = '42501';
  end if;
  if v_tipo = 'jefe' and j.tipo <> 'jefe' then
    raise exception 'El código de un jefe lo genera un jefe titular' using errcode = '42501';
  end if;
  return app.generar_codigo_vinculo_telegram(generar_codigo_telegram_jefe.personal);
end $$;
