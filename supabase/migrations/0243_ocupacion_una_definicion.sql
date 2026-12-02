-- 0243 · Una sola definición de ocupación, en la base (docs/indicadores/auditoria-piso-urgencias.md,
-- hallazgos 7 y 8; docs/auditoria/2026-12-01-cierre-piso.md, hallazgo 9).
--
-- Había tres cuentas: app.ocupacion_servicio (SQL), el encabezado del censo y el impreso
-- (contadores.ts) y el tablero (tablero.ts, «carga real» y «camas propias»). Ahora hay UNA:
--
-- · app.ocupacion_en(servicio, instante): cómo estaba el servicio en un instante, paciente por
--   paciente en UNA categoría (excluyentes, suman `pacientes`):
--     en_cama_propia       cama del catálogo del servicio (o escrita, si el servicio no tiene catálogo)
--     fuera_cama_guardada  fuera de la unidad con su cama propia apartada (la ocupa)
--     fuera_de_catalogo    cama escrita fuera del catálogo de camas censables: cuenta como PRESTADA
--     prestadas            en cama de otro servicio, siguiendo a cargo del servicio
--     a_cargo_de_otro      pasó a cargo de otro servicio y está en su cama (hallazgo 7: antes se
--                          juntaba con «prestadas»; se separa para que el dueño decida)
--     esperando_cama       sin cama, en la unidad (urgencias): NO ocupa cama propia
--     fuera_cama_liberada  fuera de la unidad con su cama liberada: NO cuenta en la carga real
--   y aparte, informativo: a_cargo_de_otro_conserva_cama (a cargo de otro servicio pero en su cama
--   propia: ya cuenta en en_cama_propia o fuera_cama_guardada).
--   Los dos números decididos (1 dic):
--     carga_real             = pacientes − fuera_cama_liberada (− los a cargo de otro, si el
--                              interruptor lo dice); ÷ camas censables, puede pasar de 100 %
--     camas_propias_ocupadas = en_cama_propia + fuera_cama_guardada; ÷ camas censables
--   instante = 'infinity' es AHORA (el estado vigente de cada fila: lo que ve el tablero). Un
--   instante pasado («al terminar ese instante»: ingresó antes y no había egresado) se reconstruye
--   con la historia que sí existe (ingreso, egreso, esperas, salidas, «a cargo de otro» con sus
--   horas); la cama de cada paciente y las camas censables son las de hoy, y esas columnas se
--   devuelven en `aproximado`.
-- · app.ocupacion_cuenta_a_cargo_de_otro(): EL interruptor (decisión abierta del dueño: ¿los días a
--   cargo de otro servicio cuentan en la ocupación del servicio?). true = como hoy en el tablero
--   (cuentan en la carga real, dentro de «prestadas»).
-- · app.ocupacion_servicio(servicio): la de siempre (misma firma; lo leen app.censo_del_dia y
--   app.hoy_en_el_piso tal cual, sin tocarlas), ahora encima de app.ocupacion_en y con las reglas
--   en todas partes:
--     estancias_activas = camas propias ocupadas (antes contaba al que espera cama y la cama fuera
--                         del catálogo como cama propia: corrección, hallazgo 9 de cierre de Piso)
--     en_cama_ajena     = prestadas + a cargo de otro (cama de otro servicio; sin cambio)
--     porcentaje        = camas propias ocupadas ÷ camas censables
--     sobreocupacion    = carga real − 100 (la sobreocupación real, decisión del 1 dic)
--   y agrega al final el desglose y la carga real, que el tablero, el encabezado del censo y el
--   impreso leen de aquí (ya no la calculan en TypeScript).

create or replace function app.ocupacion_cuenta_a_cargo_de_otro() returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select true
$$;
revoke all on function app.ocupacion_cuenta_a_cargo_de_otro() from public, anon;
grant execute on function app.ocupacion_cuenta_a_cargo_de_otro() to authenticated, service_role;

-- SQL de quien llama: con la sesión del personal, su RLS (un servicio ajeno da ceros y sin camas);
-- la foto diaria (0244) la corre el dueño, servicio por servicio.
create or replace function app.ocupacion_en(p_servicio uuid, p_instante timestamptz)
returns table (instante timestamptz, en_vivo boolean, camas_censables integer, camas_fuente text,
               pacientes integer, en_cama_propia integer, fuera_cama_guardada integer,
               fuera_de_catalogo integer, prestadas integer, a_cargo_de_otro integer,
               esperando_cama integer, fuera_cama_liberada integer, a_cargo_de_otro_conserva_cama integer,
               carga_real integer, camas_propias_ocupadas integer, carga_real_pct integer,
               camas_propias_pct integer, aproximado text[])
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with p as (
    select coalesce(p_instante, 'infinity'::timestamptz) as t,
           coalesce(p_instante, 'infinity'::timestamptz) = 'infinity'::timestamptz as vivo
  ), e as (
    -- Estancias válidas a cargo al terminar el instante.
    select x.id, x.servicio_id, x.cama, x.cama_ajena, p.t, p.vivo,
           s.id is not null as fuera,
           coalesce(s.cama_liberada_en < p.t, false) as liberada,
           exists (select from public.esperas_de_cama w
                    where w.estancia_id = x.id and w.servicio_id = x.servicio_id
                      and w.desde < p.t and (w.hasta is null or w.hasta >= p.t)) as espera_hist,
           exists (select from public.pendientes q
                    where q.estancia_id = x.id and q.servicio_id = x.servicio_id
                      and q.tipo = 'a_cargo_otro_servicio'
                      and q.creado_en < p.t and (q.cerrado_en is null or q.cerrado_en >= p.t)) as de_otro
      from public.estancias x
      cross join p
      left join lateral (select y.id, y.cama_liberada_en from public.salidas_de_unidad y
                          where y.estancia_id = x.id and y.servicio_id = x.servicio_id
                            and y.cierre is distinct from 'deshecho'
                            and y.salio_en < p.t and (y.cerrada_en is null or y.cerrada_en >= p.t)
                          order by y.salio_en desc limit 1) s on true
     where x.servicio_id = p_servicio
       and x.invalidada_en is null and x.egreso_tipo is distinct from 'registro_invalido'
       and x.ingreso_en < p.t and (x.egreso_en is null or x.egreso_en >= p.t)
  ), c as (
    select e.*,
           case
             -- Fuera y sin cama (ahora: sin cama propia ni ajena; antes: además, la liberó).
             when e.fuera and ((e.cama is null and not e.cama_ajena) or (not e.vivo and e.liberada))
               then 'fuera_cama_liberada'
             -- Esperando cama: ahora, sin cama y en la unidad; antes, con su espera abierta.
             when (e.vivo and e.cama is null and not e.cama_ajena)
                  or (not e.vivo and e.espera_hist) then 'esperando_cama'
             when e.cama_ajena then case when e.de_otro then 'a_cargo_de_otro' else 'prestadas' end
             -- (Solo antes: tenía alguna cama que hoy ya no se sabe; se cuenta propia, aproximado.)
             when e.cama is null then 'en_cama_propia'
             when app.cama_censable(e.servicio_id, e.cama) is false then 'fuera_de_catalogo'
             when e.fuera then 'fuera_cama_guardada'
             else 'en_cama_propia' end as cat
      from e
  ), n as (
    select count(*)::integer as pacientes,
           count(*) filter (where cat = 'en_cama_propia')::integer as propia,
           count(*) filter (where cat = 'fuera_cama_guardada')::integer as guardada,
           count(*) filter (where cat = 'fuera_de_catalogo')::integer as catalogo,
           count(*) filter (where cat = 'prestadas')::integer as prestadas,
           count(*) filter (where cat = 'a_cargo_de_otro')::integer as de_otro,
           count(*) filter (where cat = 'esperando_cama')::integer as esperando,
           count(*) filter (where cat = 'fuera_cama_liberada')::integer as liberada,
           count(*) filter (where de_otro and cat in ('en_cama_propia', 'fuera_cama_guardada', 'fuera_de_catalogo'))::integer
             as de_otro_propia
      from c
  ), k as (
    select n.*,
           n.pacientes - n.liberada
             - case when app.ocupacion_cuenta_a_cargo_de_otro() then 0 else n.de_otro + n.de_otro_propia end as carga,
           n.propia + n.guardada as propias
      from n
  )
  select p.t, p.vivo, cc.camas, cc.fuente,
         k.pacientes, k.propia, k.guardada, k.catalogo, k.prestadas, k.de_otro, k.esperando, k.liberada,
         k.de_otro_propia, k.carga, k.propias,
         case when cc.camas > 0 then round(100.0 * k.carga / cc.camas)::integer end,
         case when cc.camas > 0 then round(100.0 * k.propias / cc.camas)::integer end,
         case when p.vivo then '{}'::text[]
              else array['camas_censables', 'en_cama_propia', 'fuera_cama_guardada', 'fuera_de_catalogo',
                         'prestadas', 'a_cargo_de_otro', 'a_cargo_de_otro_conserva_cama',
                         'camas_propias_ocupadas'] end
    from k cross join p
    left join lateral app.camas_censables_servicio(p_servicio) cc on true
$$;
revoke all on function app.ocupacion_en(uuid, timestamptz) from public, anon;
grant execute on function app.ocupacion_en(uuid, timestamptz) to authenticated, service_role;

-- La de siempre, sobre la definición única. Columnas viejas con su nombre y orden (ver encabezado);
-- el desglose al final.
drop function app.ocupacion_servicio(uuid);
create function app.ocupacion_servicio(servicio uuid)
returns table (estancias_activas integer, en_cama_ajena integer, camas_censables integer, porcentaje numeric,
               en_espera_cama integer, camas_fuente text, sobreocupacion numeric,
               pacientes integer, carga_real integer, carga_real_pct integer, camas_propias_ocupadas integer,
               camas_propias_pct integer, en_cama_propia integer, fuera_cama_guardada integer,
               fuera_de_catalogo integer, prestadas integer, a_cargo_de_otro integer,
               a_cargo_de_otro_conserva_cama integer, fuera_sin_cama integer)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select o.camas_propias_ocupadas, o.prestadas + o.a_cargo_de_otro, o.camas_censables,
         case when o.camas_censables > 0 then round(100.0 * o.camas_propias_ocupadas / o.camas_censables, 1) end,
         o.esperando_cama, o.camas_fuente,
         case when o.camas_censables > 0 then greatest(o.carga_real_pct - 100, 0)::numeric end,
         o.pacientes, o.carga_real, o.carga_real_pct, o.camas_propias_ocupadas, o.camas_propias_pct,
         o.en_cama_propia, o.fuera_cama_guardada, o.fuera_de_catalogo, o.prestadas, o.a_cargo_de_otro,
         o.a_cargo_de_otro_conserva_cama, o.fuera_cama_liberada
    from app.ocupacion_en(ocupacion_servicio.servicio, 'infinity') o
$$;
revoke all on function app.ocupacion_servicio(uuid) from public, anon;
grant execute on function app.ocupacion_servicio(uuid) to authenticated, service_role;
