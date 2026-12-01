-- La entrega de guardia deja registrado qué guardia entregó y cuál recibió (decisión del dueño,
-- 30 nov): lo que el rol de guardias proponía en ese momento (app.guardia_en, 0174), guardado
-- con la entrega. Quien la cerró sigue siendo entrega_por / recibe_id (personas).
--
--   · Dos columnas en public.entregas_guardia (la fila ya lleva unidad_id y servicio_id, RLS
--     forzada, sin delete y es inmutable: app.impedir_cambios). Nulas en las entregas de antes y
--     en servicios sin rotación: no se inventa.
--   · Las llena la base al insertar (disparador BEFORE INSERT), con la misma regla del relevo:
--     el corte de las 07:00 más cercano a entregada_en; entrega la guardia del día anterior al
--     corte y recibe la del corte. Así no cambia la firma de la función que registra la entrega
--     (0093 y 0168) ni se puede mandar otra cosa desde la app.
--   · Lectura: el select de entregas_guardia ya es de toda la tabla para authenticated (0093);
--     las columnas nuevas quedan incluidas sin grants nuevos. Idempotente.
alter table public.entregas_guardia
  add column if not exists guardia_entrega_id uuid,
  add column if not exists guardia_recibe_id uuid;

do $$
begin
  if not exists (select from pg_constraint where conname = 'entregas_guardia_guardia_entrega') then
    alter table public.entregas_guardia
      add constraint entregas_guardia_guardia_entrega foreign key (guardia_entrega_id, servicio_id)
        references public.guardias (id, servicio_id);
  end if;
  if not exists (select from pg_constraint where conname = 'entregas_guardia_guardia_recibe') then
    alter table public.entregas_guardia
      add constraint entregas_guardia_guardia_recibe foreign key (guardia_recibe_id, servicio_id)
        references public.guardias (id, servicio_id);
  end if;
end $$;

create or replace function app.entrega_con_guardias() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_corte date := ((coalesce(new.entregada_en, now()) at time zone 'America/Merida') + interval '5 hours')::date;
begin
  new.guardia_entrega_id := (select g.guardia_id from app.guardia_del_dia(new.servicio_id, v_corte - 1) g);
  new.guardia_recibe_id := (select g.guardia_id from app.guardia_del_dia(new.servicio_id, v_corte) g);
  return new;
end $$;
revoke all on function app.entrega_con_guardias() from public, anon, authenticated, service_role;

drop trigger if exists con_guardias on public.entregas_guardia;
create trigger con_guardias before insert on public.entregas_guardia
  for each row execute function app.entrega_con_guardias();

-- La auditoría reinstala su disparador con las columnas vigentes.
call auditoria.activar('public.entregas_guardia');
