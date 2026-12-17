-- 1002 · Quirófano, etapa 4 (E4G): el acta de la colegiada lleva los logos de la unidad, la imprima
-- quien la imprima (decisión del jefe, 17-dic: «el logo es global de la unidad y solo lo pone el
-- jefe; el moderador lo hereda»).
--
-- Hasta hoy el impreso `acta` tomaba la identidad de app.fn_identidad(), que es la del servicio de
-- la sesión y solo la leen jefe, personal y quirófano: el moderador sin jefatura (y el jefe de otro
-- servicio) imprimían con solo el nombre de la unidad. Ahora:
--
--  · app.identidad_de_la_colegiada() → jsonb: la identidad (renglones de la institución, unidad,
--    delegación, ciudad y la ruta de cada logo) del servicio ANFITRIÓN de la colegiada de la unidad
--    de la sesión (el que configura el jefe en Jefatura › Identidad). La lee quien ve la colegiada
--    (app.colegiada_unidad_que_ve(): moderador, jefe y suplente, gente de la colegiada); solo
--    lectura (`editable` siempre false: escribirla sigue siendo solo del jefe, 0390, sin tocar).
--    La unidad sale de la sesión en la primera línea; ninguna llega del cliente. Sin anfitrión: null.
--  · El servidor (privilegiado/logos-colegiada.ts) pregunta PRIMERO con la sesión y solo entonces
--    descarga con la clave de servicio ESAS rutas (las que devolvió la base, con su forma
--    revisada por app.ruta_logo_valida con el anfitrión). Las políticas del almacén «identidad» no
--    cambian.

create or replace function app.identidad_de_la_colegiada() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.colegiada_unidad_que_ve();
  v_anfitrion uuid := app.anfitrion_de(v_unidad);
  v_m jsonb;
  v_servicio_nombre text;
  v_unidad_nombre text;
  v_inst jsonb;
begin
  if v_anfitrion is null then
    return null;
  end if;
  select c.membrete, s.nombre, u.nombre
    into v_m, v_servicio_nombre, v_unidad_nombre
    from public.servicios s
    join public.unidades u on u.id = s.unidad_id
    left join public.configuracion_servicio c on c.servicio_id = s.id and c.unidad_id = s.unidad_id
   where s.id = v_anfitrion and s.unidad_id = v_unidad;
  v_m := coalesce(v_m, '{}'::jsonb);
  -- Los mismos renglones que app.fn_identidad (0390), con la misma tolerancia a la semilla vieja.
  v_inst := case
    when jsonb_typeof(v_m -> 'instituciones') = 'array' then
      (select coalesce(jsonb_agg(btrim(x #>> '{}')), '[]'::jsonb)
         from jsonb_array_elements(v_m -> 'instituciones') with ordinality a(x, n)
        where jsonb_typeof(x) = 'string' and app.renglon_identidad_valido(x, 90) and n <= 3)
    when app.renglon_identidad_valido(v_m -> 'institucion', 90) and jsonb_typeof(v_m -> 'institucion') = 'string'
      then jsonb_build_array(btrim(v_m ->> 'institucion'))
    else '[]'::jsonb end;
  return jsonb_build_object(
    'instituciones', v_inst,
    'unidad', case when jsonb_typeof(v_m -> 'unidad') = 'string' and app.renglon_identidad_valido(v_m -> 'unidad', 120)
                   then btrim(v_m ->> 'unidad') end,
    'unidad_registrada', v_unidad_nombre,
    'servicio', v_servicio_nombre,
    'delegacion', case when jsonb_typeof(v_m -> 'delegacion') = 'string' and app.renglon_identidad_valido(v_m -> 'delegacion', 80)
                       then btrim(v_m ->> 'delegacion') end,
    'ciudad', case when jsonb_typeof(v_m -> 'ciudad') = 'string' and app.renglon_identidad_valido(v_m -> 'ciudad', 80)
                   then btrim(v_m ->> 'ciudad') end,
    'logo', case when app.ruta_logo_valida(v_anfitrion, 'principal', v_m #>> '{logo,ruta}')
                 then jsonb_build_object('ruta', v_m #>> '{logo,ruta}') end,
    'logo_secundario', case when app.ruta_logo_valida(v_anfitrion, 'secundario', v_m #>> '{logo_secundario,ruta}')
                            then jsonb_build_object('ruta', v_m #>> '{logo_secundario,ruta}') end,
    'version', null,
    'editable', false);
end $$;
revoke all on function app.identidad_de_la_colegiada() from public, anon, authenticated, service_role;
grant execute on function app.identidad_de_la_colegiada() to authenticated;
