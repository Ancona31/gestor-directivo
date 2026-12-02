-- 0352 · El médico de base pide pendientes a su nombre y, si quiere, los asigna a un residente
-- (entrevista del 2 dic, punto 17: «Puede agregar pendientes a los suyos y asignarlos a residentes
-- para que los realicen. Esos pendientes no son prioritarios: entran como uno más, solo con la
-- leyenda de que los solicitó ese médico de base»; docs/decisiones/2026-12-02-entrevista-mesa-de-mejora.md).
--
-- Qué NO es: ni prioritario ni urgente, sin avisos ni realertas, y distinto de «Del jefe»
-- (pendientes.del_jefe, 0073). El pendiente es uno más: mismo tipo, misma antigüedad (nacio_en, 0141),
-- mismo «Hecho». La fila del pendiente no se toca después de crearse ni se le agregan columnas
-- (regla 2 de docs/especificacion/pendientera-inteligente.md).
--
--  · La leyenda «Solicitado por Dr./Dra. Apellido» viaja en pendientes.datos.solicitado_por
--    ({id, nombre}), escrita UNA vez al insertar el pendiente, por app.fn_pedir_pendiente y solo
--    si quien lo pide es médico de base activo del servicio. Así la leen todas las lecturas que ya
--    devuelven datos (censo, ficha, entrega) sin reescribirlas, y «Deshacer» la conserva (copia
--    datos, 0070). app.fn_crear_pendiente quita esa llave de lo que mande el cliente: nadie más la
--    puede escribir ni imitar.
--  · La asignación a un residente vive en una tabla aparte, public.pendiente_asignaciones, pensada
--    para que la pendientera la reutilice (quién debe hacerlo; distinto de pendiente_tomas, que es
--    quién dijo «lo tomo»). Una vigente por pendiente; se cierra con fecha (retirada_en), nunca se
--    borra. Hoy solo la escribe el médico de base (origen 'medico_base').
--  · app.asignaciones_de_pendientes(): lectura pequeña aparte (no toca app.censo_filas ni su
--    prueba de equivalencia 230): las vigentes de pendientes abiertos del servicio de la sesión,
--    con a quién, quién la pidió y si es para quien mira.
--
-- Todo con el servicio y la persona de la sesión (app.exigir_captura / app.servicio_id en la
-- primera línea); ningún id de servicio, unidad ni persona propia llega del cliente.

-- ── 1. Crear un pendiente manual (cuerpo de app.fn_crear_pendiente, 0074) ───────
-- Interna: la llaman app.fn_crear_pendiente (sin la llave solicitado_por) y app.fn_pedir_pendiente
-- (con ella). Sin grant a nadie.
create or replace function app.crear_pendiente_manual(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text, p_datos jsonb
) returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_desc text := left(nullif(trim(p_descripcion), ''), 300);
  p public.pendientes;
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de pendiente' using errcode = '22023';
  end if;
  if p_tipo in ('labs_tomados', 'a_cargo_otro_servicio', 'envio_tercer_nivel') then
    raise exception 'Ese pendiente se registra con su propia operación' using errcode = '22023';
  end if;
  if p_tipo in ('otro', 'lab_especial') and v_desc is null then
    raise exception 'Escribe el pendiente' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_datos, '{}'::jsonb)) <> 'object' then
    raise exception 'Datos del pendiente inválidos' using errcode = '22023';
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos, creado_por,
                                 del_jefe)
  values (e.unidad_id, e.servicio_id, e.id, p_tipo, v_desc, 'manual', coalesce(p_datos, '{}'::jsonb),
          app.personal_actual(), app.es_jefe())
  on conflict do nothing
  returning * into p;
  if p.id is null then
    select * into p from public.pendientes x
     where x.estancia_id = e.id and x.tipo = p_tipo and x.estado = 'abierto'
       and (p_tipo not in ('otro', 'lab_especial') or lower(trim(x.descripcion)) = lower(v_desc));
  end if;
  perform app.recalcular_estado(e.id);
  return p;
end $$;
revoke all on function app.crear_pendiente_manual(uuid, public.tipo_pendiente, text, jsonb)
  from public, anon, authenticated, service_role;

-- La de siempre (misma firma y grants): igual que 0074, salvo que la leyenda del médico de base no
-- se puede mandar desde aquí.
create or replace function app.fn_crear_pendiente(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null, p_datos jsonb default '{}'
) returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return app.crear_pendiente_manual(
    p_estancia, p_tipo, p_descripcion,
    case when jsonb_typeof(p_datos) = 'object' then p_datos - 'solicitado_por' else p_datos end);
end $$;

-- ── 2. Asignaciones de pendientes ──────────────────────────────────────────────
create table public.pendiente_asignaciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  pendiente_id uuid not null references public.pendientes (id),
  estancia_id uuid not null,
  -- A quién (residente activo del servicio al asignar) y quién lo asignó.
  asignada_a uuid not null,
  asignada_por uuid not null,
  -- Quién puede asignar con esta fila. La pendientera agregará los suyos.
  origen text not null default 'medico_base' check (origen in ('medico_base')),
  asignada_en timestamptz not null default now(),
  retirada_en timestamptz,
  retirada_por uuid,
  clave_idempotencia uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (asignada_a, servicio_id) references public.personal (id, servicio_id),
  foreign key (asignada_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (retirada_por, servicio_id) references public.personal (id, servicio_id),
  check ((retirada_en is null) = (retirada_por is null))
);
comment on table public.pendiente_asignaciones is
  'A quién se asignó un pendiente (0352). Una vigente por pendiente; se retira con fecha. La escribe app.fn_pedir_pendiente.';
-- Una vigente por pendiente; la clave de idempotencia, dentro del servicio.
create unique index pendiente_asignaciones_vigente on public.pendiente_asignaciones (servicio_id, pendiente_id)
  where retirada_en is null;
create unique index pendiente_asignaciones_clave on public.pendiente_asignaciones (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index pendiente_asignaciones_persona on public.pendiente_asignaciones (servicio_id, asignada_a)
  where retirada_en is null;

create trigger tocar before update on public.pendiente_asignaciones
  for each row execute function app.tocar_fila();

-- Fila fija: solo se retira (retirada_en, retirada_por) una vez.
create or replace function app.pendiente_asignacion_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.pendiente_id, new.estancia_id, new.asignada_a, new.asignada_por,
      new.origen, new.asignada_en, new.clave_idempotencia, new.creado_en)
     is distinct from
     (old.unidad_id, old.servicio_id, old.pendiente_id, old.estancia_id, old.asignada_a, old.asignada_por,
      old.origen, old.asignada_en, old.clave_idempotencia, old.creado_en)
     or old.retirada_en is not null then
    raise exception 'Una asignación solo se retira; para otra persona se crea otra' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.pendiente_asignacion_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.pendiente_asignaciones
  for each row execute function app.pendiente_asignacion_fija();

-- El pendiente y la estancia son del mismo servicio que la fila.
create or replace function app.pendiente_asignacion_coherente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select from public.pendientes x
                  where x.id = new.pendiente_id and x.servicio_id = new.servicio_id
                    and x.estancia_id = new.estancia_id) then
    raise exception 'El pendiente no es de ese paciente ni de ese servicio' using errcode = '23503';
  end if;
  return new;
end $$;
revoke all on function app.pendiente_asignacion_coherente() from public, anon, authenticated, service_role;
create trigger coherente before insert on public.pendiente_asignaciones
  for each row execute function app.pendiente_asignacion_coherente();

alter table public.pendiente_asignaciones enable row level security;
alter table public.pendiente_asignaciones force row level security;
revoke all on public.pendiente_asignaciones from anon, authenticated, service_role;
grant select on public.pendiente_asignaciones to authenticated;
-- La ve el personal y el jefe de su servicio (como los pendientes); nadie escribe directo.
create policy pendiente_asignaciones_leer on public.pendiente_asignaciones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.pendiente_asignaciones', '{version}');

-- ── 3. Pedir un pendiente (médico de base) ──────────────────────────────────────
-- Crea el pendiente con la leyenda «Solicitado por» y, si se elige, lo asigna a un residente
-- activo del servicio (reemplaza la asignación vigente si era otro). Si el pendiente ya estaba
-- abierto (mismo tipo, o mismo texto en «Otro»), no se duplica: queda el que había (sin leyenda) y
-- solo se asigna. p_clave: idempotencia del toque (doble toque o reintento = lo mismo).
create or replace function app.fn_pedir_pendiente(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null,
  p_para uuid default null, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo public.personal;
  v_para public.personal;
  v_previa public.pendiente_asignaciones;
  v_asig public.pendiente_asignaciones;
  p public.pendientes;
begin
  select * into v_yo from public.personal x
   where x.id = app.personal_actual() and x.servicio_id = v_servicio and x.activo;
  if v_yo.id is null or v_yo.tipo <> 'medico_base' then
    raise exception 'Solo el médico de base pide pendientes a su nombre' using errcode = '42501';
  end if;
  -- Reintento del mismo toque: lo que ya quedó.
  if p_clave is not null then
    select * into v_asig from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.clave_idempotencia = p_clave;
    if v_asig.id is not null then
      return jsonb_build_object('pendiente_id', v_asig.pendiente_id, 'asignada_a', v_asig.asignada_a,
                                'solicitado', true);
    end if;
  end if;
  if p_para is not null then
    select * into v_para from public.personal x
     where x.id = p_para and x.servicio_id = v_servicio and x.activo and x.tipo = 'residente';
    if v_para.id is null then
      raise exception 'Elige un residente activo del servicio' using errcode = '22023';
    end if;
  end if;

  p := app.crear_pendiente_manual(
    p_estancia, p_tipo, p_descripcion,
    jsonb_build_object('solicitado_por', jsonb_build_object('id', v_yo.id, 'nombre', v_yo.nombre_completo)));

  if v_para.id is not null then
    select * into v_previa from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.pendiente_id = p.id and a.retirada_en is null
       for update;
    if v_previa.id is not null and v_previa.asignada_a = v_para.id then
      v_asig := v_previa;
    else
      if v_previa.id is not null then
        update public.pendiente_asignaciones set retirada_en = now(), retirada_por = v_yo.id
         where id = v_previa.id;
      end if;
      insert into public.pendiente_asignaciones as a
        (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, clave_idempotencia)
      values (p.unidad_id, v_servicio, p.id, p.estancia_id, v_para.id, v_yo.id, p_clave)
      returning * into v_asig;
    end if;
  end if;
  return jsonb_build_object('pendiente_id', p.id, 'asignada_a', v_asig.asignada_a,
                            'solicitado', coalesce(p.datos -> 'solicitado_por' ->> 'id' = v_yo.id::text, false));
end $$;

-- ── 4. Leer las asignaciones vigentes del servicio ─────────────────────────────
create or replace function app.asignaciones_de_pendientes() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return '[]'::jsonb;
  end if;
  v_yo := app.personal_actual();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'pendiente_id', a.pendiente_id, 'estancia_id', a.estancia_id,
             'asignada_a', jsonb_build_object('id', r.id, 'nombre', r.nombre_completo, 'grado', re.grado),
             'asignada_por', jsonb_build_object('id', m.id, 'nombre', m.nombre_completo),
             'para_mi', v_yo is not null and a.asignada_a = v_yo)
           order by a.asignada_en, a.id)
      from public.pendiente_asignaciones a
      join public.pendientes x on x.id = a.pendiente_id and x.servicio_id = v_servicio
                              and x.estado = 'abierto'
      join public.personal r on r.id = a.asignada_a and r.servicio_id = v_servicio
      left join public.residentes re on re.personal_id = r.id and re.servicio_id = v_servicio
      join public.personal m on m.id = a.asignada_por and m.servicio_id = v_servicio
     where a.servicio_id = v_servicio and a.retirada_en is null), '[]'::jsonb);
end $$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
revoke all on function app.fn_pedir_pendiente(uuid, public.tipo_pendiente, text, uuid, uuid)
  from public, anon, service_role;
grant execute on function app.fn_pedir_pendiente(uuid, public.tipo_pendiente, text, uuid, uuid) to authenticated;
revoke all on function app.asignaciones_de_pendientes() from public, anon, service_role;
grant execute on function app.asignaciones_de_pendientes() to authenticated;
