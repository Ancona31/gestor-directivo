-- Entrevista 3 con Ángel (docs/decisiones/2026-11-30-entrevista-3.md), modelo:
--   1. Cirugía mayor que marca el médico (Sí/No) al capturar el posquirúrgico:
--      cirugias.mayor_medico. Sin marcar (null) vale la regla de siempre (procedimiento o
--      diagnóstico); marcada, manda la marca.
--   2. Unidad de destino de los traslados: la lista la teclea el jefe (banderas.censo
--      .unidades_destino, vacía de fábrica) y cada traslado guarda la elegida o la escrita
--      ("Otra"): estancias.envio_tercer_nivel_destino y estancias.egreso_destino.
--   3. Entrega de guardia registrada: quién entrega, a quién (elegido de la lista del personal) y
--      cuándo (public.entregas_guardia, solo inserción).
-- Corre sobre staging con datos: solo agrega columnas nulas, una tabla y funciones.

-- ── 0. Valores de fábrica: lista de unidades de destino ────────────────────────
-- unidades_destino  arreglo de nombres (texto) que el jefe teclea en Jefatura › Servicio; se
--                   ofrecen en el envío a tercer nivel y en el egreso por traslado, más "Otra".
create or replace function app.censo_valores_de_fabrica() returns jsonb
language sql immutable parallel safe as $$
  select jsonb_build_object(
    'hb_baja', 10,
    'hb_transfusion', 8,
    'tp_prolongado_seg', 15,
    'plaquetas_bajas', 150000,
    'glucosa_no_operable', 200,
    'tsh_baja', 0.4,
    'tsh_alta', 4.5,
    'tsh_critica', 10,
    'edad_valoracion', 45,
    'sangrado_sugiere_hb_ml', 100,
    'estancia_prolongada_dias', 7,
    'alerta_listo_alta_dias', 1,
    'alerta_en_evolucion_dias', 3,
    'cama_unica', true,
    'actualizacion_diaria', 'aviso',
    'hb_control_cie10', jsonb_build_array('S72', 'M16', 'S82.1', 'S82.2', 'S82.3', 'S82.7', 'S42.2',
                                          'S32.3', 'S32.4', 'S32.5', 'S32.7'),
    'ambulancia_cie10', jsonb_build_array('S72', 'M16', 'S73', 'S42.2', 'S42.3', 'S42.4', 'S52.2', 'S52.3',
                                          'S52.4', 'S82.1', 'S82.2', 'S82.3', 'S82.7', 'S32', 'S33', 'S12',
                                          'S13', 'S22.0', 'S22.1', 'M41', 'M43', 'M48', 'M50', 'M51'),
    'tratante_modo', 'quien_ingresa',
    'anular_ingreso_min', 15,
    'adjuntos_max_por_estancia', 30,
    'adjuntos_mb_por_estancia', 60,
    'unidades_destino', jsonb_build_array()
  )
$$;

-- ── 1. Cirugía mayor marcada por el médico ─────────────────────────────────────
alter table public.cirugias
  add column mayor_medico boolean,
  add column mayor_marcada_por uuid,
  add column mayor_marcada_en timestamptz,
  add constraint cirugias_mayor_marcada
    check ((mayor_medico is null) = (mayor_marcada_en is null));

-- ── 2. Unidad de destino de los traslados ──────────────────────────────────────
alter table public.estancias
  add column envio_tercer_nivel_destino text
    check (length(envio_tercer_nivel_destino) between 1 and 120
           and envio_tercer_nivel_destino = trim(envio_tercer_nivel_destino)
           and envio_tercer_nivel_destino !~ '[[:cntrl:]]'),
  add column egreso_destino text
    check (length(egreso_destino) between 1 and 120 and egreso_destino = trim(egreso_destino)
           and egreso_destino !~ '[[:cntrl:]]'),
  add constraint estancias_envio_destino
    check (envio_tercer_nivel_destino is null or envio_tercer_nivel),
  add constraint estancias_egreso_destino
    check (egreso_destino is null or (egreso_en is not null and egreso_tipo = 'traslado'));

-- Deshacer el egreso borra también su medio y su destino.
create or replace function app.censo_egreso_medio() returns trigger
language plpgsql as $$
begin
  if new.egreso_en is null then
    new.egreso_medio := null;
    new.egreso_destino := null;
  end if;
  return new;
end $$;

-- ── 3. Entrega de guardia ──────────────────────────────────────────────────────
-- Una fila por entrega cerrada. entrega_por es la persona declarada del dispositivo o el jefe
-- (app.personal_actual()); recibe_id, alguien activo del personal del servicio. Solo inserción
-- (con app.fn_registrar_entrega_guardia); sin update ni delete. Repetir con la misma clave no
-- duplica. Volver a cerrar la misma guardia deja otra fila: vale la más reciente.
create table public.entregas_guardia (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  clave_idempotencia uuid not null unique,
  secuencia bigint generated always as identity,
  guardia_desde timestamptz not null,
  entrega_por uuid,
  entrega_sesion uuid,
  recibe_id uuid not null,
  pacientes integer not null check (pacientes >= 0),
  secciones jsonb not null default '{}' check (jsonb_typeof(secciones) = 'object'),
  entregada_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (recibe_id, servicio_id) references public.personal (id, servicio_id),
  check (entrega_por is distinct from recibe_id)
);
create index entregas_guardia_servicio on public.entregas_guardia (servicio_id, entregada_en desc);

create trigger inmutable before update or delete on public.entregas_guardia
  for each row execute function app.impedir_cambios();

alter table public.entregas_guardia enable row level security;
alter table public.entregas_guardia force row level security;
revoke all on public.entregas_guardia from anon, authenticated;
revoke delete, truncate on public.entregas_guardia from service_role;
grant select on public.entregas_guardia to authenticated;
create policy entregas_guardia_leer on public.entregas_guardia for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.entregas_guardia');
