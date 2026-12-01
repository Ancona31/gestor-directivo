-- Entrega con guardias y baja que quita accesos (decisiones del dueño, 30 nov y entrevista 4).
--
-- 1. La entrega de guardia deja registrado qué guardia entregó y cuál recibió (decisión del dueño,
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
  -- Corte de las 07:00 más cercano (de 19:00 a 19:00): el día de guardia de 12 h después.
  v_corte date := app.dia_de_guardia(coalesce(new.entregada_en, now()) + interval '12 hours');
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

-- ── 2. Baja ────────────────────────────────────────────────────────────────────
-- Baja (desactivar) quita los accesos al instante, para médicos de base y residentes (decisión del
-- dueño, 30 nov: sin fecha de fin para el médico de base; nunca se borra, solo se desactiva).
--
-- Ya existía (0050): revocar sus enlaces personales y sus sesiones. Faltaba la computadora
-- compartida del piso: si la persona era quien la tenía desbloqueada, se revocaba la sesión de la
-- COMPUTADORA entera (el resto del personal quedaba sin ella hasta un enlace nuevo). Ahora esa
-- sesión no se revoca: se le quita el nombre y queda bloqueada, como "Terminar". Su PIN deja de
-- servir porque app.fn_desbloquear_piso y app.personal_para_piso solo aceptan personas activas
-- (no se borra: si se reactiva, vuelve a valer). Queda en los eventos de acceso.
create or replace function app.baja_cierra_accesos() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
begin
  update privado.enlaces_acceso set revocado_en = now()
   where personal_id = new.id and revocado_en is null;
  -- Sus dispositivos (enlace personal o nombre elegido en un dispositivo no compartido).
  update public.sesiones_dispositivo set revocada_en = now()
   where personal_declarado_id = new.id and revocada_en is null and not compartida;
  -- La computadora del piso que tenía desbloqueada: sin su nombre y bloqueada al instante.
  for s in
    select x.id, x.servicio_id from public.sesiones_dispositivo x
     where x.personal_declarado_id = new.id and x.revocada_en is null and x.compartida
  loop
    update public.sesiones_dispositivo set personal_declarado_id = null where id = s.id;
    insert into privado.actividad_sesiones as a (sesion_id, bloqueada_en) values (s.id, now())
    on conflict (sesion_id) do update set bloqueada_en = now();
    perform app.registrar_evento_acceso(s.servicio_id, 'terminar_piso', new.id, s.id, 'Baja de la persona');
  end loop;
  return null;
end $$;
revoke all on function app.baja_cierra_accesos() from public, anon, authenticated, service_role;
