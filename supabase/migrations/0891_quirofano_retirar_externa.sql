-- 0891 · Quirófano, QX: retirar una solicitud de consulta externa (decisión del jefe, 11 dic).
--
-- El médico de base retira SU solicitud mientras NO tenga fecha, con motivo obligatorio. El jefe o su
-- suplente quitan de la cola cualquiera sin fecha, en cualquier momento; con fecha, primero se
-- desprograma con lo que ya existe (app.fn_desprogramar, 0902) y luego se retira. Nada se borra:
--
-- 1. public.solicitudes_externa gana el retiro lógico: quién (`retirada_por`), cuándo
--    (`retirada_en`) y por qué (`retiro_motivo`); los tres juntos y una sola vez (el disparador
--    `fija` ya no deja deshacerlo ni reescribirlo).
-- 2. app.fn_retirar_externa(cirugía, motivo, versión): la cirugía sale de la cola externa (estado
--    `cancelada`: app.cola_externa solo lista `en_cola`), su material pedido se anula, su incapacidad
--    se cierra con el motivo (así el paciente puede volver a solicitarse: una incapacidad abierta por
--    servicio, paciente y tipo, 0014) y su acomodo a mano en la cola se anula. «Mis solicitudes» la ve
--    `cancelada`; la app la muestra «Retirada» con el retiro de esta tabla (lectura directa, RLS L-S).
-- 3. En vivo: tocar la solicitud dispara `quirofano` (0904) y mueve la huella app.quirofano_version
--    (0904 cuenta las solicitudes del servicio): el tablero abierto se entera sin recargar.
--
-- Este número va antes que 0900–0904 (programación) en el orden de las migraciones: la función solo
-- NOMBRA public.programaciones_quirofano y public.cola_orden dentro de su cuerpo (plpgsql las
-- resuelve al ejecutarse, cuando ya existen). No se redefine nada de 0900–0904.
--
-- Varias unidades: servicio y unidad de la sesión en la primera línea; toda búsqueda filtra por
-- ellos (una cirugía de la vecina es «no existe», P0002); nada llega del cliente salvo la cirugía,
-- el motivo y la versión.

-- ── 1. Retiro lógico en la solicitud ──────────────────────────────────────────────────────────
alter table public.solicitudes_externa
  add column retirada_en timestamptz,
  add column retirada_por uuid,
  add column retiro_motivo text check (retiro_motivo is null or length(btrim(retiro_motivo)) between 1 and 300),
  add constraint solicitudes_externa_retiro_completo
    check ((retirada_en is null) = (retirada_por is null) and (retirada_en is null) = (retiro_motivo is null)),
  add constraint solicitudes_externa_retirada_por
    foreign key (retirada_por, servicio_id) references public.personal (id, servicio_id);
comment on column public.solicitudes_externa.retirada_en is
  'Retiro lógico (0891): la sacó de la cola quien la mandó (sin fecha) o la jefatura. Con retirada_por y retiro_motivo.';

-- Lo declarado no se reescribe; el retiro se pone una vez y no se quita ni se cambia.
create or replace function app.solicitud_externa_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.cirugia_id, new.declarado_por, new.declarado_en, new.enviada_el,
      new.clave_idempotencia, new.creado_en)
     is distinct from
     (old.unidad_id, old.servicio_id, old.cirugia_id, old.declarado_por, old.declarado_en, old.enviada_el,
      old.clave_idempotencia, old.creado_en) then
    raise exception 'La solicitud no cambia de servicio, cirugía ni declarante' using errcode = 'P0001';
  end if;
  if old.retirada_en is not null
     and (new.retirada_en, new.retirada_por, new.retiro_motivo)
         is distinct from (old.retirada_en, old.retirada_por, old.retiro_motivo) then
    raise exception 'La solicitud ya se retiró' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.solicitud_externa_fija() from public, anon, authenticated, service_role;

-- ── 2. Retirar ─────────────────────────────────────────────────────────────────────────────────
-- p_cirugia: la cirugía de consulta externa (lo que traen la cola y «Mis solicitudes»).
-- p_version: la de la cirugía (la cola la trae); null = sin comprobar.
-- Devuelve {solicitud_id, cirugia_id, retirada_en}.
create or replace function app.fn_retirar_externa(p_cirugia uuid, p_motivo text, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  v_jefe boolean := coalesce(app.es_jefe(), false);
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  c public.cirugias;
  se public.solicitudes_externa;
  v_en timestamptz := now();
begin
  if v_unidad is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  select x.* into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.origen = 'externa'
     for update;
  if c.id is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  select x.* into se from public.solicitudes_externa x
   where x.cirugia_id = c.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
     for update;
  if se.id is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  -- Quién: la jefatura (titular o suplente) cualquiera; el médico, solo la suya y si sigue activo
  -- como médico de base o jefe del servicio (app.externa_solicitante).
  if not v_jefe then
    if v_yo is distinct from se.declarado_por then
      raise exception 'Solo quien la mandó o la jefatura la retiran' using errcode = '42501';
    end if;
    perform app.externa_solicitante(v_servicio);
  end if;
  if se.retirada_en is not null then
    raise exception 'Esta solicitud ya se retiró' using errcode = 'P0001', hint = 'retirada';
  end if;
  if p_version is not null and c.version <> p_version then
    raise exception 'La solicitud cambió mientras tanto; vuelve a cargar'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  -- Con fecha (programada o propuesta): el médico ya no; la jefatura primero la desprograma.
  if c.estado = 'programada' or exists (
       select from public.programaciones_quirofano p
        where p.cirugia_id = c.id and p.servicio_id = v_servicio and p.unidad_id = v_unidad
          and p.liberada_en is null) then
    if v_jefe then
      raise exception 'Ya tiene fecha: primero desprográmala y luego retírala'
        using errcode = 'P0001', hint = 'con_fecha';
    end if;
    raise exception 'Ya tiene fecha: solo la jefatura la puede quitar' using errcode = 'P0001', hint = 'con_fecha';
  end if;
  if c.estado <> 'en_cola' then
    raise exception 'Ya no está en la cola' using errcode = 'P0001', hint = 'fuera_de_cola';
  end if;
  if v_motivo is null then
    raise exception 'Escribe el motivo' using errcode = '22023';
  end if;
  if length(v_motivo) > 300 then
    raise exception 'El motivo cabe en 300 letras' using errcode = '22023';
  end if;

  update public.solicitudes_externa
     set retirada_en = v_en, retirada_por = v_yo, retiro_motivo = v_motivo
   where id = se.id;
  update public.cirugias set estado = 'cancelada' where id = c.id;
  update public.solicitudes_material set anulada_en = v_en
   where servicio_id = v_servicio and unidad_id = v_unidad and cirugia_id = c.id and anulada_en is null;
  update public.incapacidades
     set cerrada_en = v_en, motivo_cierre = left('Solicitud de cirugía retirada: ' || v_motivo, 300)
   where servicio_id = v_servicio and unidad_id = v_unidad and cirugia_id = c.id and cerrada_en is null;
  update public.cola_orden set anulado_en = v_en
   where servicio_id = v_servicio and unidad_id = v_unidad and cola = 'externa' and cirugia_id = c.id
     and anulado_en is null;
  return jsonb_build_object('solicitud_id', se.id, 'cirugia_id', c.id, 'retirada_en', v_en);
end $$;
revoke all on function app.fn_retirar_externa(uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_retirar_externa(uuid, text, integer) to authenticated;
