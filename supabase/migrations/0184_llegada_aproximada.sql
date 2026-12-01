-- Hora de llegada a urgencias aproximada (docs/decisiones/2026-12-01-urgencias-sin-cama-y-entrega.md
-- y 2026-12-01-indicadores.md): la llegada es «Ahora» u otra hora anterior (nunca futura); si quien
-- ingresa NO la sabe, se cuenta desde el ingreso y queda MARCADA como aproximada, para que el
-- contador, el reloj de cadera y el futuro porcentaje mensual no la confundan con una hora anotada.
--
-- · public.esperas_de_cama.llegada_aproximada: true = «desde» es la hora del ingreso porque no se
--   supo la de llegada. Corregir la hora (fn_espera_cama con p_desde) la vuelve exacta.
-- · Las esperas que 0182 sembró para quienes ya esperaban (desde = ingreso, sin quién) son de este
--   tipo: se marcan.
-- · app.fn_espera_cama gana p_aproximada (firma vieja borrada: no quedan dos en la API).
-- · espera_cama_json lleva 'aproximada'; censo_fila, 'llegada_aproximada' (reloj de cadera).

alter table public.esperas_de_cama add column llegada_aproximada boolean not null default false;

update public.esperas_de_cama a
   set llegada_aproximada = true
  from public.estancias e
 where e.id = a.estancia_id and e.servicio_id = a.servicio_id
   and a.creado_por is null and a.desde = least(e.ingreso_en, a.creado_en);

drop function app.fn_espera_cama(uuid, text, timestamptz);

-- Dónde espera (null o vacío = "URG") y, si se da, desde cuándo (no futura, no de hace más de
-- 72 h). p_aproximada: no se sabe la hora de llegada → desde el ingreso, marcada aproximada.
create or replace function app.fn_espera_cama(p_estancia uuid, p_ubicacion text default null,
                                              p_desde timestamptz default null,
                                              p_aproximada boolean default false)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_ubicacion text := coalesce(left(nullif(regexp_replace(trim(p_ubicacion), '\s+', ' ', 'g'), ''), 40), 'URG');
  e public.estancias;
  a public.esperas_de_cama;
begin
  e := app.censo_tomar_estancia(p_estancia);
  select * into a from public.esperas_de_cama x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.hasta is null for update;
  if a.id is null then
    raise exception 'No está esperando cama' using errcode = 'P0001';
  end if;
  if coalesce(p_aproximada, false) and p_desde is not null then
    raise exception 'O se sabe la hora de llegada o es aproximada, no ambas' using errcode = '22023';
  end if;
  if p_desde is not null and p_desde > now() + interval '2 minutes' then
    raise exception 'La hora de llegada no puede ser después de ahora' using errcode = '22023';
  end if;
  if p_desde is not null and p_desde < now() - interval '72 hours' then
    raise exception 'La hora de llegada es de hace más de 72 horas' using errcode = '22023';
  end if;
  update public.esperas_de_cama
     -- (Sin hora nueva ni "no se sabe" se conserva la de antes.)
     set ubicacion = v_ubicacion,
         desde = case when coalesce(p_aproximada, false) then least(e.ingreso_en, now())
                      when p_desde is null then desde
                      else least(p_desde, now()) end,
         llegada_aproximada = case when coalesce(p_aproximada, false) then true
                                   when p_desde is null then llegada_aproximada
                                   else false end,
         actualizado_en = now(), actualizado_por = app.personal_actual()
   where id = a.id
  returning * into a;
  return app.espera_cama_json(a);
end $$;
revoke all on function app.fn_espera_cama(uuid, text, timestamptz, boolean) from public;
grant execute on function app.fn_espera_cama(uuid, text, timestamptz, boolean) to authenticated;

create or replace function app.espera_cama_json(a public.esperas_de_cama) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', a.id, 'ubicacion', a.ubicacion, 'desde', a.desde, 'hasta', a.hasta,
                            'cierre', a.cierre, 'cama', a.cama, 'aproximada', a.llegada_aproximada)
$$;

-- ¿La llegada a urgencias del reloj de cadera es aproximada? (misma espera que app.llegada_urgencias)
create or replace function app.llegada_urgencias_aproximada(e public.estancias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select a.llegada_aproximada from public.esperas_de_cama a
   where a.estancia_id = e.id and a.servicio_id = e.servicio_id
     and a.desde <= e.ingreso_en + interval '2 minutes'
   order by a.secuencia
   limit 1
$$;
revoke all on function app.llegada_urgencias_aproximada(public.estancias) from public;
grant execute on function app.llegada_urgencias_aproximada(public.estancias) to authenticated;

do $$
declare
  def text := pg_get_functiondef('app.censo_fila(public.estancias)'::regprocedure);
  viejo text := $v$'llegada_urgencias', app.llegada_urgencias(e),$v$;
  nuevo text := $v$'llegada_urgencias', app.llegada_urgencias(e),
                            'llegada_aproximada', coalesce(app.llegada_urgencias_aproximada(e), false),$v$;
begin
  if position('llegada_aproximada' in def) > 0 then
    return;
  end if;
  if position(viejo in def) = 0 then
    raise exception 'app.censo_fila cambió: revisa dónde agregar llegada_aproximada';
  end if;
  execute replace(def, viejo, nuevo);
end $$;
