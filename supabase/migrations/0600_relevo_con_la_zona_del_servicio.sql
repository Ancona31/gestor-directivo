-- 0600 · El relevo de siempre con la zona de SU servicio (y1). Corrige 0185, que ya está aplicada:
-- no se edita.
--
-- app.relevo_de_entrega(servicio, instante) recibía el servicio pero calculaba el día con
-- app.dia_de_guardia(instante), que usa la zona del servicio de la SESIÓN (app.zona_horaria_sesion:
-- la de fábrica si no hay sesión). Con la sesión del mismo servicio (todas las llamadas de la app) da
-- lo mismo; sin sesión (tareas, siembras, el disparador de una fila insertada con la clave de
-- servicio) o con la de otro servicio, una unidad en otra zona recibía el relevo de Mérida: con su
-- zona un día adelante de UTC, un día antes (lo destapó 580_recien_ingresado_y_guardia.sql entre las
-- 10:00 y las 19:00 de Mérida). Ahora usa app.dia_de_guardia_de(servicio, ...), como 0580 y 0592.
-- Lo mismo en las dos que reciben el servicio y fechan con la sesión las entregas sin `relevo`
-- (las anteriores a 0219): app.entrega_del_relevo y app.entregas_no_hechas.
--
-- Mismas firmas, mismo resultado con la sesión del servicio, mismos privilegios (nadie de la app
-- las ejecuta). Idempotente.

-- ── 1. El relevo de siempre ────────────────────────────────────────────────────
create or replace function app.relevo_de_entrega(servicio uuid, instante timestamptz)
returns table (corte date, entrega uuid, recibe uuid)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select c.dia,
         (select g.guardia_id from app.guardia_del_dia(servicio, c.dia - 1) g),
         (select g.guardia_id from app.guardia_del_dia(servicio, c.dia) g)
    from (select app.dia_de_guardia_de(servicio, instante + interval '12 hours') as dia) c
$$;
comment on function app.relevo_de_entrega(uuid, timestamptz) is
  'El relevo de siempre (sin deuda): cambia a las 19:00 de la zona de la unidad del servicio (0185; zona del servicio desde 0600).';
revoke all on function app.relevo_de_entrega(uuid, timestamptz) from public, anon, authenticated, service_role;

-- ── 2. Las entregas sin `relevo`, fechadas con la zona de su servicio ──────────
do $$
declare
  f text;
  def text;
  nueva text;
begin
  foreach f in array array['app.entrega_del_relevo(uuid, date)', 'app.entregas_no_hechas(uuid, date, date)'] loop
    def := pg_get_functiondef(f::regprocedure);
    nueva := replace(def, $v$app.dia_de_guardia(e.entregada_en + interval '12 hours')$v$,
                          $v$app.dia_de_guardia_de(p_servicio, e.entregada_en + interval '12 hours')$v$);
    if position('app.dia_de_guardia(' in nueva) > 0 then
      raise exception '% cambió: revisa dónde usa la zona de la sesión', f;
    end if;
    if nueva <> def then
      execute nueva;
    end if;
  end loop;
end $$;
