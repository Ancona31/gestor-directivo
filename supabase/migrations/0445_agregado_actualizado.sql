-- 0445 · Cambio de agregado de un paciente guardado (cambio de régimen)
-- (docs/decisiones/2026-12-03-flujo-valoraciones-y-reingreso.md, «Reingreso»; reporte
-- docs/estado/reportes/m2-reingreso-familia.md).
--
-- El número de afiliación es por FAMILIA; el agregado distingue a cada persona. Muy rara vez el
-- agregado de una misma persona cambia (p. ej. de régimen al pensionarse: 1M1960OR → 1M1960PE).
-- Hasta hoy eso creaba otro paciente. Ahora quien ingresa puede, a propósito («Actualizar el
-- agregado» en el resumen del embudo, como «Corregir el nombre»), cambiar el agregado del
-- paciente guardado en lugar de crear otro.
--
-- · public.pacientes_agregados_cambiados: una fila por cambio (quién, cuándo, de qué a qué, con su
--   clave de idempotencia). Inmutable, sin delete, auditada. La lee solo el servicio que la hizo.
-- · app.fn_actualizar_agregado(clave, nss, agregado, agregado_nuevo): el servicio, la unidad y la
--   persona salen de la sesión. Solo pacientes de la unidad que son del servicio o tuvieron un
--   internamiento (no anulado) en él (la misma regla que corregir el nombre, 0440). Nunca pisa a
--   otro familiar: si el agregado nuevo ya es de otra persona con ese NSS, se rechaza. Repetir la
--   clave no repite el cambio. La app la llama justo antes de app.fn_ingresar_paciente, con la
--   misma clave del ingreso (cada clave es única por servicio en cada tabla).
-- · El cambio en public.pacientes queda además en su auditoría (0014).

create table public.pacientes_agregados_cambiados (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  paciente_id uuid not null,
  nss text not null,
  agregado_anterior text not null,
  agregado_nuevo text not null check (app.agregado_valido(agregado_nuevo)),
  clave_idempotencia uuid not null,
  cambiado_por uuid not null,
  cambiado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (paciente_id, unidad_id) references public.pacientes (id, unidad_id),
  foreign key (cambiado_por, servicio_id) references public.personal (id, servicio_id),
  check (agregado_anterior <> agregado_nuevo),
  constraint pacientes_agregados_cambiados_clave unique (servicio_id, clave_idempotencia)
);
create index pacientes_agregados_cambiados_paciente
  on public.pacientes_agregados_cambiados (paciente_id, cambiado_en desc);

create trigger inmutable before update or delete on public.pacientes_agregados_cambiados
  for each row execute function app.impedir_cambios();

alter table public.pacientes_agregados_cambiados enable row level security;
alter table public.pacientes_agregados_cambiados force row level security;
revoke all on public.pacientes_agregados_cambiados from anon, authenticated, service_role;
grant select on public.pacientes_agregados_cambiados to authenticated;
create policy pacientes_agregados_cambiados_leer on public.pacientes_agregados_cambiados
  for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal'));

call auditoria.activar('public.pacientes_agregados_cambiados');

-- ── Cambiar el agregado del paciente guardado ──────────────────────────────────
create or replace function app.fn_actualizar_agregado(
  p_clave_idempotencia uuid,
  p_nss text,
  p_agregado text,
  p_agregado_nuevo text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_zona text := app.zona_horaria_servicio(v_servicio);
  v_yo uuid := app.personal_actual();
  v_nss text := app.nss_canonico(p_nss);
  v_anterior text := app.normalizar_agregado(p_agregado);
  v_nuevo text := app.normalizar_agregado(p_agregado_nuevo);
  v_c public.pacientes_agregados_cambiados;
  v_paciente uuid;
  v_dueno uuid;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de idempotencia del envío' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('fn_actualizar_agregado:' || p_clave_idempotencia::text, 0));

  select * into v_c from public.pacientes_agregados_cambiados
   where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
  if found then
    return jsonb_build_object('resultado', 'repetida', 'paciente_id', v_c.paciente_id,
      'agregado_anterior', v_c.agregado_anterior, 'agregado_nuevo', v_c.agregado_nuevo);
  end if;

  if v_nss is null then
    raise exception 'El NSS no es válido: 10 dígitos, o 11 con el dígito verificador correcto'
      using errcode = '22023';
  end if;
  if v_anterior is null or v_nuevo is null then
    raise exception 'Faltan el agregado guardado y el nuevo' using errcode = '22023';
  end if;
  if not app.agregado_valido(v_nuevo) then
    raise exception 'El agregado no es válido (ejemplo: 1M1990OR)' using errcode = '22023';
  end if;
  if app.agregado_anio(v_nuevo) > extract(year from app.fecha_local(now(), v_zona)) then
    raise exception 'El año de nacimiento del agregado no es posible' using errcode = '22023';
  end if;
  if v_nuevo = v_anterior then
    raise exception 'El agregado nuevo es igual al guardado' using errcode = '22023';
  end if;

  -- El paciente guardado: de la unidad de la sesión, y del servicio (o con un internamiento en él).
  select p.id, p.servicio_id into v_paciente, v_dueno from public.pacientes p
   where p.unidad_id = v_unidad and p.nss = v_nss and p.agregado = v_anterior
     and p.fusionado_en_id is null
     for update;
  if v_paciente is null or (v_dueno <> v_servicio and not exists (
       select from public.estancias e
        where e.paciente_id = v_paciente and e.servicio_id = v_servicio and e.invalidada_en is null)) then
    raise exception 'No hay en el servicio un paciente con ese NSS y agregado' using errcode = '42501';
  end if;

  -- Nunca sobre otro familiar: el agregado nuevo no puede ser ya de otra persona con ese número.
  if exists (select from public.pacientes p
              where p.unidad_id = v_unidad and p.nss = v_nss and p.agregado = v_nuevo
                and p.fusionado_en_id is null and p.id <> v_paciente) then
    raise exception 'Ya hay otro paciente con ese NSS y ese agregado: si es la misma persona, elígela de la lista'
      using errcode = '23505';
  end if;

  update public.pacientes p set agregado = v_nuevo where p.id = v_paciente;

  insert into public.pacientes_agregados_cambiados
    (unidad_id, servicio_id, paciente_id, nss, agregado_anterior, agregado_nuevo,
     clave_idempotencia, cambiado_por)
  values (v_unidad, v_servicio, v_paciente, v_nss, v_anterior, v_nuevo, p_clave_idempotencia, v_yo)
  returning * into v_c;

  return jsonb_build_object('resultado', 'actualizado', 'paciente_id', v_paciente,
    'agregado_anterior', v_anterior, 'agregado_nuevo', v_nuevo);
end $$;

revoke all on function app.fn_actualizar_agregado(uuid, text, text, text) from public, anon;
grant execute on function app.fn_actualizar_agregado(uuid, text, text, text) to authenticated;
