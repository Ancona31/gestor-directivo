-- 0973 · Qué guardia dejó cada pendiente, y dos tareas nuevas de la preparación (p3, segunda subida
-- del flujo de pendientes de Piso; encargo del Dr. Ángel).
--
-- 1. public.pendientes: dos columnas nuevas, nulas por omisión (las escrituras de Quirófano —
--    app.quirofano_pendiente_sin_cierre, quirofano_cumplir_pendiente_cierre, la Hb posquirúrgica,
--    quirofano_detener_por_causa— no las mencionan y no cambian):
--      guardia_dia  el día de guardia (07:00 a 07:00 en la zona de la unidad) en que nació la fila.
--      guardia_id   la guardia en turno ese día según la rotación del servicio (app.guardia_del_dia);
--                   nula si el servicio no tiene guardias configuradas.
--    Las llena un disparador antes de insertar, con la unidad y el servicio de la propia fila (ya
--    pasó por la función que la escribe, que tomó el servicio de la sesión). Las filas de antes no
--    se tocan (la fila de un pendiente es fija): la lectura cae a su día de creación.
-- 2. public.tarea_preparacion: «Preparar para quirófano» y «Cruzar paquetes» (Ángel: se crean
--    siempre, sin otro toque). Van solas en esta migración: un valor nuevo de un enum no se usa en la
--    misma transacción que lo agrega (0974 ya los usa).
-- 3. public.entregas_guardia.pendientes_dejados: la lista de lo que la guardia deja abierto al
--    entregar (no solo el número). La llena 0976.
--
-- Varias unidades: sin tablas nuevas. Las columnas viven en filas que ya llevan unidad y servicio;
-- la guardia se busca con el servicio de la fila.

-- ── 1. La guardia que lo dejó ────────────────────────────────────────────────────
alter table public.pendientes
  add column guardia_dia date,
  add column guardia_id uuid,
  add constraint pendientes_guardia_que_lo_deja foreign key (guardia_id, servicio_id)
    references public.guardias (id, servicio_id);
comment on column public.pendientes.guardia_dia is
  'p3 (0973): día de guardia (corte de las 07:00, zona de la unidad) en que nació el pendiente. Nulo en las filas anteriores a 0973.';
comment on column public.pendientes.guardia_id is
  'p3 (0973): la guardia en turno cuando nació el pendiente (rotación del servicio). Nula sin guardias configuradas.';

create function app.pendiente_guardia_que_lo_deja() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  new.guardia_dia := app.guardia_de_la_unidad(new.unidad_id, coalesce(new.creado_en, now()));
  new.guardia_id := (select g.guardia_id from app.guardia_del_dia(new.servicio_id, new.guardia_dia) g);
  return new;
end $$;
revoke all on function app.pendiente_guardia_que_lo_deja() from public, anon, authenticated, service_role;
comment on function app.pendiente_guardia_que_lo_deja() is
  'p3 (0973): anota en el pendiente que nace el día de guardia y la guardia en turno (con la unidad y el servicio de la fila).';
create trigger guardia_que_lo_deja before insert on public.pendientes
  for each row execute function app.pendiente_guardia_que_lo_deja();

-- ── 2. Dos tareas más de la preparación ──────────────────────────────────────────
alter type public.tarea_preparacion add value if not exists 'preparar_quirofano';
alter type public.tarea_preparacion add value if not exists 'cruzar_paquetes';

-- ── 3. La entrega guarda la lista ────────────────────────────────────────────────
alter table public.entregas_guardia
  add column pendientes_dejados jsonb not null default '[]'::jsonb
    check (jsonb_typeof(pendientes_dejados) = 'array');
comment on column public.entregas_guardia.pendientes_dejados is
  'p3 (0973, 0976): lo que la guardia dejó abierto al entregar, renglón por renglón ({pendiente_id, estancia_id, cama, nombre, texto, tipo, guardia}).';
