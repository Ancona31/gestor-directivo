-- Cierre de la antigüedad sin falseo (seguimiento de 0141; docs/decisiones/
-- 2026-11-30-historial-de-pendientes.md, "La antigüedad no se puede falsear").
--
-- Hueco que quedaba: cerrar un pendiente SIN hacerlo ("No aplica", cancelado por un flujo) y
-- volver a pedirlo pasados 10 minutos lo hacía nacer de nuevo. Regla del dueño: no debe existir
-- ninguna vía para reiniciar la antigüedad de algo que sigue sin hacerse.
--
--  1. Disparador de nacimiento (app.pendiente_nacimiento, 0141), regla 3 ampliada. Al pedir a mano
--     un pendiente, se mira el ÚLTIMO cierre del mismo pendiente en la estancia (sin reabrir):
--       · cerrado sin hacerse (estado cancelado: "No aplica", "Sin protocolo", "Envío cancelado",
--         egreso con "ya no aplica"…): hereda su nacimiento, SIN IMPORTAR cuánto tiempo pasó;
--       · hecho (o "se resuelve en consulta externa"): solo dentro del plazo de deshacer (10 min);
--         días después es legítimamente nuevo (un segundo ECG);
--       · anulado (agregado por error, 0141): solo dentro de 10 min. El personal solo anula lo suyo
--         en sus primeros 10 minutos, así que no es vía; y lo anulado por error ("no se pidió",
--         "paciente equivocado") no debe heredar días de antigüedad a una petición legítima.
--     "El mismo pendiente": mismo tipo; en "Otro" y "Lab especial", además el mismo texto
--     normalizado (sin mayúsculas, sin acentos, espacios colapsados).
--  2. "No aplica" (app.fn_decidir_pendiente con 'no_aplica', y app.fn_cancelar_pendiente) exige
--     motivo corto, queda con quién y cuándo, y el personal solo lo marca en pendientes que agregó
--     él o en los primeros 10 minutos de vida del pendiente; después, solo el jefe (igual que
--     anular). El egreso conserva su propio cierre ("Al egreso: ya no aplica") y se deshace con el
--     egreso (0144).

-- Texto normalizado para reconocer "el mismo" pendiente libre.
create or replace function app.texto_pendiente_normalizado(t text) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select lower(app.sin_acentos(regexp_replace(trim(coalesce(t, '')), '\s+', ' ', 'g')))
$$;
revoke all on function app.texto_pendiente_normalizado(text) from public;

create or replace function app.pendiente_nacimiento() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a public.pendientes;
  r public.pendientes;
begin
  -- Lo que llegue en estas columnas no cuenta.
  new.nacio_de := null;
  new.nacio_en := new.creado_en;
  new.proceso_desde := new.creado_en;
  if new.anterior_id is not null then
    select * into a from public.pendientes x where x.id = new.anterior_id;
    if a.tipo = new.tipo then
      -- 1. Reapertura: el mismo pendiente sigue sin hacerse.
      new.nacio_en := a.nacio_en;
      new.nacio_de := coalesce(a.nacio_de, a.id);
      new.proceso_desde := a.proceso_desde;
    elsif a.id is not null then
      -- 2. Eslabón: nacimiento propio; el proceso viene de antes.
      new.proceso_desde := least(a.proceso_desde, new.creado_en);
    end if;
  elsif new.origen = 'manual' then
    -- 3. Se vuelve a pedir: manda el último cierre del mismo pendiente (sin reabrir).
    select * into r from public.pendientes x
     where x.estancia_id = new.estancia_id and x.tipo = new.tipo and x.estado <> 'abierto'
       and (new.tipo not in ('otro', 'lab_especial')
            or app.texto_pendiente_normalizado(x.descripcion) = app.texto_pendiente_normalizado(new.descripcion))
       and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
     order by x.cerrado_en desc, x.id
     limit 1;
    if r.id is not null
       and ((r.estado = 'cancelado' and r.cierre_decision is distinct from 'anulado')
            or r.cerrado_en >= new.creado_en - interval '10 minutes') then
      new.nacio_en := r.nacio_en;
      new.nacio_de := coalesce(r.nacio_de, r.id);
      new.proceso_desde := r.proceso_desde;
    end if;
  end if;
  return new;
end $$;
revoke all on function app.pendiente_nacimiento() from public;

-- ── "No aplica" con motivo y reglas ──────────────────────────────────────────────
-- Igual que 0047 salvo el bloque de "No aplica" (motivo y quién puede).
create or replace function app.fn_decidir_pendiente(p_pendiente uuid, p_decision public.decision_pendiente,
                                                    p_nota text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  s public.pendientes;
  v_nota text := left(nullif(regexp_replace(trim(coalesce(p_nota, '')), '\s+', ' ', 'g'), ''), 300);
begin
  if p_decision is null then
    raise exception 'Falta la decisión' using errcode = '22023';
  end if;
  if p_decision = 'anulado' then
    raise exception 'Para quitar un pendiente agregado por error, anúlalo' using errcode = '22023';
  end if;
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.estado = 'abierto' and p_decision = 'no_aplica' then
    if v_nota is null then
      raise exception 'Elige por qué ya no aplica' using errcode = '22023';
    end if;
    if v_nota ~ '[[:cntrl:]]' or length(v_nota) > 120 then
      raise exception 'Motivo inválido (hasta 120 caracteres)' using errcode = '22023';
    end if;
    if not app.es_jefe()
       and p.creado_por is distinct from app.personal_actual()
       and now() >= p.nacio_en + interval '10 minutes' then
      raise exception 'Pasados 10 minutos, solo el jefe marca "No aplica" en un pendiente que no agregaste'
        using errcode = '42501';
    end if;
  end if;
  if p.estado = 'abierto' then
    update public.pendientes
       set estado = case p_decision when 'no_aplica' then 'cancelado' else 'resuelto' end::public.estado_pendiente,
           cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = p_decision,
           cierre_nota = coalesce(v_nota, case p_decision when 'consulta_externa' then 'Se resuelve en consulta externa' end)
     where id = p.id returning * into p;
    if p_decision = 'hecho' and p.tipo in ('labs_prequirurgicos', 'actualizar_labs', 'hb_posquirurgica', 'tomar_tsh') then
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, anterior_id, creado_por)
      values (e.unidad_id, e.servicio_id, e.id, 'labs_tomados', 'cadena', p.id, app.personal_actual())
      on conflict do nothing;
    end if;
    if p_decision = 'no_aplica' and p.tipo = 'envio_tercer_nivel' and e.envio_tercer_nivel then
      update public.estancias
         set envio_tercer_nivel = false, envio_tercer_nivel_en = null, envio_tercer_nivel_folio = null
       where id = e.id;
    end if;
    perform app.recalcular_estado(e.id);
  end if;
  if p.tipo in ('labs_prequirurgicos', 'actualizar_labs', 'hb_posquirurgica', 'tomar_tsh') then
    select * into s from public.pendientes x
     where x.estancia_id = e.id and x.tipo = 'labs_tomados' and x.estado = 'abierto';
  end if;
  return jsonb_build_object('pendiente', to_jsonb(p),
                            'siguiente', case when s.id is not null then to_jsonb(s) end);
end $$;
