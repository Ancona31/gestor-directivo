-- 0253 · Un egreso no puede declararse antes de lo que ya está registrado de la estancia
-- (f1-endurecer-piso, hallazgo 8 de docs/auditoria/2026-12-01-cierre-piso.md).
--
-- Antes: con la hora real del egreso (0215, hasta 72 h atrás) se aceptaba un egreso anterior a una
-- salida de la unidad ya registrada, y la salida se cerraba con greatest(egreso, salio_en)
-- (0166:142): «egresó 13:39, salió 14:39–14:39», una hora después de haberse ido. Igual con un
-- regreso, una cama liberada o una cama asignada después de la hora declarada.
--
-- Regla: la hora declarada del egreso no puede ser anterior al último hecho registrado de la
-- estancia:
--   * salió de la unidad (salidas_de_unidad.salio_en) · regresó (cerrada_en con cierre
--     'regreso') · pasó a otro servicio estando fuera (cerrada_en, 'otro_servicio') · se liberó
--     su cama estando fuera (cama_liberada_en). Las salidas deshechas no cuentan;
--   * se le asignó cama tras esperar (esperas_de_cama.hasta con cierre 'cama' u 'otro_servicio')
--     o se quedó sin cama después del ingreso (desde de una espera que no es la del ingreso);
--   * cambio de cama (auditoria.cambios de la estancia con 'cama' o 'cama_ajena' entre los
--     campos, pasado el minuto de la captura del ingreso).
-- Salida, regreso y liberación cuentan con su hora DECLARADA (la cama liberada al salir, con la
-- de la salida). Los otros tres son momentos de captura: se descartan los que caen en el mismo
-- minuto en que se capturó una salida o un regreso (son parte de ese hecho).
-- Se rechaza (22023, pista «egreso_antes_de_lo_registrado») con un mensaje que dice qué hecho y a
-- qué hora, para corregir la hora del egreso o deshacer ese registro. No se ajusta solo: mover la
-- hora en silencio escondería el error de captura.
--
-- Dónde: un disparador BEFORE UPDATE OF egreso_en sobre estancias, para que valga para toda
-- función que egrese (hoy app.fn_egresar_censo) sin reescribirla (el embudo y esa función los
-- toca f1-cierre-piso-3 en paralelo). El mensaje llega al embudo por el mecanismo de errores de
-- siempre (ErrorCenso «dato_invalido» → se muestra tal cual).
--
-- No aplica a: el egreso a la hora de captura (o con menos de un minuto de diferencia, el mismo
-- umbral de egreso_registrado_despues): la hora es «ahora» y nada registrado puede ser posterior
-- salvo una carrera de milisegundos que greatest() de 0166 ya resuelve; a «registro inválido»
-- (retirar o anular un ingreso no declara una hora de egreso); a deshacer un egreso (egreso_en
-- vuelve a nulo).

create or replace function app.ultimo_hecho_de_estancia(e public.estancias)
returns table (en timestamptz, que text)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with salidas as (
    select s.* from public.salidas_de_unidad s
     where s.estancia_id = e.id and s.servicio_id = e.servicio_id and s.cierre is distinct from 'deshecho'
  ),
  -- Momentos de CAPTURA de salidas y regresos: lo que pasó en ese mismo minuto (la cama que se
  -- liberó o se dio al regresar, la espera que se abrió o se cerró) es parte de ese hecho, que ya
  -- cuenta con su hora declarada. Así registrar después un regreso «de hace 2 h» con cama no
  -- impide declarar un egreso de hace 1 h.
  capturas as (
    select x.t from salidas s
     cross join lateral (values (s.creado_en), (s.cierre_registrado_en), (s.cama_liberada_en)) x (t)
     where x.t is not null
  ),
  hechos as (
    select s.salio_en as en, 'salió de la unidad' as que, false as de_captura from salidas s
    union all
    select s.cerrada_en, case s.cierre when 'regreso' then 'regresó a la unidad'
                                       else 'pasó a otro servicio estando fuera' end, false
      from salidas s where s.cierre in ('regreso', 'otro_servicio')
    union all
    -- Liberada al salir: cuenta la hora de la salida; liberada después, la de la liberación.
    select case when s.cama_liberada_en <= s.creado_en + interval '1 minute' then s.salio_en
                else s.cama_liberada_en end,
           'se liberó su cama ' || coalesce(s.cama_liberada, ''), false
      from salidas s where s.cama_liberada_en is not null
    union all
    select w.hasta, 'se le asignó cama' || coalesce(' ' || w.cama, ''), true
      from public.esperas_de_cama w
     where w.estancia_id = e.id and w.servicio_id = e.servicio_id and w.cierre in ('cama', 'otro_servicio')
    union all
    select w.desde, 'se quedó sin cama', true
      from public.esperas_de_cama w
     where w.estancia_id = e.id and w.servicio_id = e.servicio_id
       and w.secuencia > (select min(p.secuencia) from public.esperas_de_cama p
                           where p.estancia_id = e.id and p.servicio_id = e.servicio_id)
    union all
    -- Cambios de cama (pasado el minuto de la captura del ingreso).
    select c.ocurrido_en, 'cambio de cama', true
      from auditoria.cambios c
     where c.tabla = 'public.estancias' and c.registro_id = e.id and c.servicio_id = e.servicio_id
       and c.operacion = 'U' and c.campos && array['cama', 'cama_ajena']
       and c.ocurrido_en > e.creado_en + interval '1 minute'
  )
  select h.en, h.que
    from hechos h
   where h.en is not null
     and not (h.de_captura and exists (select from capturas k where h.en between k.t - interval '1 minute'
                                                                          and k.t + interval '1 minute'))
   order by h.en desc
   limit 1
$$;
revoke all on function app.ultimo_hecho_de_estancia(public.estancias) from public, anon, authenticated;

create or replace function app.egreso_no_antes_de_lo_registrado()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  h record;
  zona text := app.zona_horaria_servicio(new.servicio_id);
  hora text;
begin
  if old.egreso_en is not null or new.egreso_en is null
     or new.egreso_tipo is not distinct from 'registro_invalido'
     or new.egreso_en >= now() - interval '1 minute' then
    return new;
  end if;
  select * into h from app.ultimo_hecho_de_estancia(new);
  if h.en is null or h.en <= new.egreso_en then
    return new;
  end if;
  hora := to_char(h.en at time zone zona, 'HH24:MI')
          || case when (h.en at time zone zona)::date <> (new.egreso_en at time zone zona)::date
                  then ' del ' || to_char(h.en at time zone zona, 'DD/MM') else '' end;
  raise exception 'La hora del egreso (%) es anterior a lo ya registrado: % a las %. Corrige la hora del egreso o deshaz ese registro.',
    to_char(new.egreso_en at time zone zona, 'HH24:MI'), h.que, hora
    using errcode = '22023', hint = 'egreso_antes_de_lo_registrado';
end $$;
revoke all on function app.egreso_no_antes_de_lo_registrado() from public;

create trigger egreso_no_antes_de_lo_registrado before update of egreso_en on public.estancias
  for each row execute function app.egreso_no_antes_de_lo_registrado();
