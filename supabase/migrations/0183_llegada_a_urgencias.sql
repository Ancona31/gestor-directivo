-- Reloj de fractura de cadera desde la LLEGADA a urgencias (docs/decisiones/2026-12-01-indicadores.md:
-- cambia la decisión del 28 nov, "desde el ingreso a piso").
--
-- La hora de llegada es la que se captura para la espera de cama (0182): el inicio de la espera
-- que abrió el ingreso (la primera de la estancia, si empezó a más tardar con el ingreso). Si el
-- paciente no esperó en urgencias, no hay llegada y el reloj sigue contando desde el ingreso.
-- La espera se cierra al subir a piso, pero su inicio queda guardado: el reloj NO se reinicia.
--
-- · app.llegada_urgencias(estancia): único punto de verdad en la base.
-- · app.censo_fila agrega 'llegada_urgencias' (sobre la definición vigente, con comprobación). La
--   app calcula el reloj con `inicioRelojMeta` (reglas.ts), su único punto de verdad.

create or replace function app.llegada_urgencias(e public.estancias) returns timestamptz
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select a.desde from public.esperas_de_cama a
   where a.estancia_id = e.id and a.servicio_id = e.servicio_id
     -- La espera del ingreso (no una posterior, p. ej. tras un cambio de cama a "en espera").
     and a.desde <= e.ingreso_en + interval '2 minutes'
   order by a.secuencia
   limit 1
$$;
revoke all on function app.llegada_urgencias(public.estancias) from public;
grant execute on function app.llegada_urgencias(public.estancias) to authenticated;

do $$
declare
  def text := pg_get_functiondef('app.censo_fila(public.estancias)'::regprocedure);
  viejo text := $v$jsonb_build_object('espera_cama', app.espera_cama_abierta_json(e),$v$;
  nuevo text := $v$jsonb_build_object('espera_cama', app.espera_cama_abierta_json(e),
                            'llegada_urgencias', app.llegada_urgencias(e),$v$;
begin
  if position('llegada_urgencias' in def) > 0 then
    return;
  end if;
  if position(viejo in def) = 0 then
    raise exception 'app.censo_fila cambió: revisa dónde agregar llegada_urgencias';
  end if;
  execute replace(def, viejo, nuevo);
end $$;
