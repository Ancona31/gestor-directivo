-- 0660 · Evolución de fotos de un pendiente (f1; Ángel, 6 dic; maqueta aprobada
-- docs/especificacion/origen/maquetas/evolucion-de-fotos.html; origen en
-- docs/especificacion/origen/evolucion-de-fotos.md).
--
-- Ángel: «los pendientes que requieren una foto diaria, ¿cómo se mostrará el historial de varias
-- fotos? y con el límite de 60 MB por paciente, ¿para cuántas fotos tiene espacio?». Aprobó la
-- maqueta: «ok me parece, adelante».
--
-- 1. Espacio: la cuota de fábrica sube de 30 a 150 archivos por internamiento; los 60 MB no cambian.
--    · app.censo_valores_de_fabrica (sobre su definición vigente, como 0206/0420/0592).
--    · Regla de migración: el servicio que tenga GUARDADO el valor de fábrico viejo (30) recibe el
--      nuevo (150); quien lo haya personalizado (cualquier otro número) se queda con el suyo.
--    · La base la impone donde ya la imponía (app.fn_reservar_adjunto y la foto de la hoja de
--      laboratorio, 0154): leen app.config_censo, que ya valida el rango 1–500 (0254).
--    · El jefe puede ampliarla para su servicio (app.fn_configurar_cuota_adjuntos): el aviso de
--      «quedan pocas» dice «Avisa al jefe: puede ampliar el espacio». Rango de 0254.
-- 2. Lectura de la evolución (app.evolucion_de_fotos): cada serie con foto del paciente con TODAS
--    sus vueltas en orden, su día de guardia («Día N» desde la primera) y sus fotos; los días sin
--    foto vienen como vueltas sin fotos (la pantalla los pinta como hueco «Sin foto»). El día sale
--    de app.dia_de_guardia_de (07–07, zona de la unidad del servicio): ni una zona fija nueva.
--    También trae los pendientes de cada serie (con los que «Deshacer» dejó atrás) para que
--    «Otros pendientes completados» la muestre en UN renglón y no uno por vuelta.

-- ── 1. Espacio ────────────────────────────────────────────────────────────────
do $$
declare
  def text := pg_get_functiondef('app.censo_valores_de_fabrica()'::regprocedure);
  nueva text;
begin
  if position($v$'adjuntos_max_por_estancia', 150$v$ in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$'adjuntos_max_por_estancia', 30$v$, $v$'adjuntos_max_por_estancia', 150$v$);
  if nueva = def then
    raise exception 'app.censo_valores_de_fabrica cambió: revisa la cuota de adjuntos de fábrica';
  end if;
  execute nueva;
end $$;

-- Quien tenía guardado el de fábrica viejo recibe el nuevo; lo personalizado no se toca. Servicio por
-- servicio (cada fila de configuracion_servicio es de uno), sin «el único». Devuelve cuántos cambió.
-- Función interna (nadie de la app la ejecuta) para que la prueba 660 compruebe la regla.
create or replace function app.cuota_de_fabrica_al_dia() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n integer;
begin
  update public.configuracion_servicio
     set banderas = jsonb_set(banderas, '{censo,adjuntos_max_por_estancia}', '150'::jsonb)
   where jsonb_typeof(banderas -> 'censo') = 'object'
     and banderas #> '{censo,adjuntos_max_por_estancia}' = '30'::jsonb;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function app.cuota_de_fabrica_al_dia() from public, anon, authenticated, service_role;
select app.cuota_de_fabrica_al_dia();

-- Solo el jefe; dentro del rango de 0254 (1–500 archivos, 1–2000 MB). Devuelve la cuota vigente.
create or replace function app.fn_configurar_cuota_adjuntos(p_archivos integer, p_mb integer) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  cfg jsonb;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia el espacio para fotos y estudios' using errcode = '42501';
  end if;
  if p_archivos is null or not p_archivos::numeric <@ app.rango_bandera_censo('adjuntos_max_por_estancia') then
    raise exception 'Los archivos por internamiento van de 1 a 500' using errcode = '22023';
  end if;
  if p_mb is null or not p_mb::numeric <@ app.rango_bandera_censo('adjuntos_mb_por_estancia') then
    raise exception 'Los megabytes por internamiento van de 1 a 2000' using errcode = '22023';
  end if;
  update public.configuracion_servicio
     set banderas = jsonb_set(jsonb_set(case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas
                                             else banderas || '{"censo": {}}'::jsonb end,
                                        '{censo,adjuntos_max_por_estancia}', to_jsonb(p_archivos)),
                              '{censo,adjuntos_mb_por_estancia}', to_jsonb(p_mb))
   where servicio_id = v_servicio
     and ((app.config_censo(v_servicio) ->> 'adjuntos_max_por_estancia')::numeric is distinct from p_archivos
          or (app.config_censo(v_servicio) ->> 'adjuntos_mb_por_estancia')::numeric is distinct from p_mb);
  cfg := app.config_censo(v_servicio);
  return jsonb_build_object('archivos', (cfg ->> 'adjuntos_max_por_estancia')::numeric::integer,
                            'mb', (cfg ->> 'adjuntos_mb_por_estancia')::numeric::integer);
end $$;
revoke all on function app.fn_configurar_cuota_adjuntos(integer, integer) from public, anon, service_role;
grant execute on function app.fn_configurar_cuota_adjuntos(integer, integer) to authenticated;
comment on function app.fn_configurar_cuota_adjuntos(integer, integer) is
  'f1 (0660): el jefe amplía (o ajusta) el espacio de adjuntos por internamiento de su servicio.';

-- ── 2. La evolución de las fotos ──────────────────────────────────────────────
-- Cada serie del paciente que pide foto o que tiene alguna, con sus vueltas en orden:
-- {ahora, hoy, zona, series: [{id, nombre, tipo, frecuencia, exige_foto, estado, creada_en,
--   pendientes: [uuid], vueltas: [{numero, dia, dia_n, desde, hasta, resultado, motivo, cerrada_en,
--   pendiente_id, por, nota, fotos: [adjunto]}]}]}.
-- «hoy» y «dia» son días de guardia (07–07) en la zona de la unidad del servicio de la sesión.
create or replace function app.evolucion_de_fotos(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'ahora', now(),
    'hoy', app.dia_de_guardia_de(v_servicio, now()),
    'zona', coalesce(app.zona_horaria_servicio(v_servicio), app.zona_horaria_de_fabrica()),
    'series', coalesce((
      with v0 as (
        select x.*, app.dia_de_guardia_de(v_servicio, x.periodo_desde) as dia,
               app.serie_cadena_de_pendiente(x.pendiente_id, v_servicio) as cadena
          from public.pendiente_serie_vueltas x
         where x.servicio_id = v_servicio and x.estancia_id = p_estancia
      ), v as (
        select v0.*, v0.dia - min(v0.dia) over (partition by v0.serie_id) + 1 as dia_n from v0
      ), f as (
        select v.id as vuelta_id,
               coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en, j.id)
                          filter (where j.id is not null), '[]'::jsonb) as fotos
          from v
          left join public.adjuntos j on j.servicio_id = v_servicio and j.estancia_id = p_estancia
                                     and j.pendiente_id = any (v.cadena)
          left join public.archivos a on a.id = j.archivo_id
         where j.id is null or (a.subido_en is not null and a.anulado_en is null)
         group by v.id
      ), s as (
        select x.* from public.pendiente_series x
         where x.servicio_id = v_servicio and x.estancia_id = p_estancia
           and (x.exige_foto or exists (select from v join f on f.vuelta_id = v.id
                                         where v.serie_id = x.id and jsonb_array_length(f.fotos) > 0))
      )
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'nombre', app.serie_nombre(s.tipo, s.descripcion), 'tipo', s.tipo,
               'frecuencia', s.frecuencia, 'exige_foto', s.exige_foto, 'estado', s.estado,
               'creada_en', s.creada_en,
               'pendientes', (select coalesce(jsonb_agg(distinct c.id), '[]'::jsonb)
                                from v cross join lateral unnest(v.cadena) c(id) where v.serie_id = s.id),
               'vueltas', (select coalesce(jsonb_agg(jsonb_build_object(
                             'numero', v.numero, 'dia', v.dia,
                             'dia_n', v.dia_n,
                             'desde', v.periodo_desde, 'hasta', v.periodo_hasta,
                             'resultado', v.resultado, 'motivo', v.motivo, 'cerrada_en', v.cerrada_en,
                             'pendiente_id', v.pendiente_id,
                             'por', (select app.persona_breve(x.cerrado_por, v_servicio) from public.pendientes x
                                      where x.id = v.pendiente_id and x.servicio_id = v_servicio
                                        and x.cerrado_por is not null),
                             'nota', (select x.cierre_nota from public.pendientes x
                                       where x.id = v.pendiente_id and x.servicio_id = v_servicio),
                             'fotos', coalesce(f.fotos, '[]'::jsonb))
                           order by v.periodo_desde), '[]'::jsonb)
                             from v left join f on f.vuelta_id = v.id
                            where v.serie_id = s.id))
             order by (s.estado = 'terminada'), s.creada_en desc, s.id)
        from s), '[]'::jsonb));
end $$;
revoke all on function app.evolucion_de_fotos(uuid) from public, anon, service_role;
grant execute on function app.evolucion_de_fotos(uuid) to authenticated;
comment on function app.evolucion_de_fotos(uuid) is
  'f1 (0660): las series con foto de un paciente, cada vuelta con su día de guardia («Día N») y sus fotos; los días sin foto vienen sin fotos (hueco).';
