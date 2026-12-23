-- 1345 · Material, etapa B: el material que se usó en la cirugía.
-- Origen: origen/material-de-osteosintesis.md (10-dic, «lo fino va en el consumo»; 22-dic: no bloquea el
-- cierre, queda «Falta material usado»; longitudes a mano; «No se usó»); especificación §9.
--
-- Aparte del cierre (0941), que no cambia: app.fn_cerrar_cirugia y public.cirugia_material_usado siguen
-- como están hasta que la pantalla de cierre se conecte a esto.
--  · public.material_usado: una por cirugía: qué opción se usó, o «No se usó».
--  · public.material_usado_renglones: clave, medida fija («2.0 mm»), qué se anota (1344), su valor a mano
--    y cuántas de esa medida. Lo que falta se guarda en blanco. Cambiar anula y vuelve a escribir.
--  · public.material_usado_costos: contrato, empresa y precio unitario de ESE día, congelados, por
--    renglón (para el devengo de Administrativo). Solo la jefatura los lee.
--
-- Para la app:
--  · app.fn_guardar_material_usado(p_cirugia uuid, p_datos jsonb, p_version integer, p_clave uuid) →
--      como app.material_usado_de. p_datos: {opcion_id | null, no_se_uso, renglones: [{clave, medida?,
--      medidas: [{valor, cantidad}] | cantidad}]}. Quien captura en el servicio. Cirugía ya operada, o
--      abierta y de hoy o antes. Incompleto se guarda. p_version: la leída (nula la primera vez).
--  · app.material_usado_de(p_cirugia uuid) → jsonb: lo registrado, qué falta exactamente (`falta`) y las
--      opciones pedidas con sus piezas (y su rango) para palomear. Sin precios ni proveedor.
--  · app.material_usado_pendiente() → table: cirugías cerradas a las que les falta, con qué.
--      Solo las que tuvieron pedido del panel o un registro a medias: lo de antes no se vuelve pendiente.
--
-- Varias unidades: servicio y unidad de la sesión en la primera línea; cada id, dentro de ellos.

create table public.material_usado (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  cirugia_id uuid not null,
  opcion_id uuid,
  no_se_uso boolean not null default false,
  clave_idempotencia uuid,
  registrado_por uuid not null,
  registrado_en timestamptz not null default now(),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (not no_se_uso or opcion_id is null),
  constraint material_usado_id_servicio unique (id, servicio_id),
  constraint material_usado_cirugia unique (servicio_id, cirugia_id),
  constraint material_usado_clave unique (servicio_id, clave_idempotencia),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id),
  foreign key (opcion_id, servicio_id) references public.solicitud_material_opciones (id, servicio_id),
  foreign key (registrado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.material_usado is
  'Material (1345): lo que se usó en una cirugía: la opción, o «No se usó». Una por cirugía; nunca se borra.';

create table public.material_usado_renglones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  registro_id uuid not null,
  orden smallint not null check (orden > 0),
  clave text not null references public.claves_material_nacional (clave),
  nombre text not null check (length(nombre) between 1 and 200),
  medida text check (length(medida) between 1 and 20),
  pide text check (pide in ('mm', 'orificios')),
  -- Longitud en milímetros o número de orificios; nulo = falta escribirlo.
  valor numeric(6, 1) check (valor > 0 and valor <= 2000),
  cantidad smallint check (cantidad between 1 and 99),
  anulado_en timestamptz,
  creado_en timestamptz not null default now(),
  creado_por uuid not null,
  check (pide is not null or (valor is null and cantidad is not null)),
  check (valor is null or cantidad is not null),
  check (pide is distinct from 'orificios' or valor = trunc(valor)),
  constraint material_usado_renglones_id_servicio unique (id, servicio_id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (registro_id, servicio_id) references public.material_usado (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.material_usado_renglones is
  'Material (1345): cada medida de cada pieza usada y cuántas. No se edita: se anula y se vuelve a escribir.';
create index material_usado_renglones_registro on public.material_usado_renglones (servicio_id, registro_id);

create table public.material_usado_costos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  renglon_id uuid not null,
  -- El día con que se buscó y lo que decía el contrato (nulos = nadie la traía, o sin precio).
  dia date not null,
  contrato_id uuid,
  empresa_id uuid,
  precio_unitario numeric(14, 2) check (precio_unitario >= 0),
  creado_en timestamptz not null default now(),
  constraint material_usado_costos_renglon unique (servicio_id, renglon_id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (renglon_id, servicio_id) references public.material_usado_renglones (id, servicio_id),
  foreign key (contrato_id, servicio_id) references public.contratos_material (id, servicio_id),
  foreign key (empresa_id, servicio_id) references public.empresas_proveedoras (id, servicio_id)
);
comment on table public.material_usado_costos is
  'Material (1345): contrato, empresa y precio del día de la cirugía, congelados, por renglón usado. Solo jefatura. Inmutable.';

create or replace function app.material_usado_renglon_fijo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if old.anulado_en is not null
     or (to_jsonb(new) - 'anulado_en') is distinct from (to_jsonb(old) - 'anulado_en') then
    raise exception 'El material usado no se edita: se anula' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.material_usado_renglon_fijo() from public, anon, authenticated, service_role;
create trigger tocar before update on public.material_usado for each row execute function app.tocar_fila();
create trigger fija before update on public.material_usado_renglones
  for each row execute function app.material_usado_renglon_fijo();
create trigger fija before update on public.material_usado_costos for each row execute function app.impedir_cambios();

alter table public.material_usado enable row level security;
alter table public.material_usado force row level security;
alter table public.material_usado_renglones enable row level security;
alter table public.material_usado_renglones force row level security;
alter table public.material_usado_costos enable row level security;
alter table public.material_usado_costos force row level security;
revoke all on public.material_usado from public, anon, authenticated, service_role;
revoke all on public.material_usado_renglones from public, anon, authenticated, service_role;
revoke all on public.material_usado_costos from public, anon, authenticated, service_role;
grant select on public.material_usado to authenticated;
grant select on public.material_usado_renglones to authenticated;
grant select on public.material_usado_costos to authenticated;
create policy material_usado_leer on public.material_usado for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal'));
create policy material_usado_renglones_leer on public.material_usado_renglones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal'));
create policy material_usado_costos_leer on public.material_usado_costos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) = 'jefe');
call auditoria.activar('public.material_usado', '{version}');
call auditoria.activar('public.material_usado_renglones');
call auditoria.activar('public.material_usado_costos');

-- ── Qué falta ───────────────────────────────────────────────────────────────────────────────────
-- Vacío = completo; nulo = a esta cirugía no le toca.
create or replace function app.material_usado_falta(p_cirugia uuid, p_servicio uuid) returns text[]
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  u public.material_usado;
begin
  select * into u from public.material_usado x where x.cirugia_id = p_cirugia and x.servicio_id = p_servicio;
  if u.id is null then
    return case when exists (select from public.solicitudes_material m
                               join public.solicitud_material_pedidos p on p.solicitud_id = m.id and p.servicio_id = m.servicio_id
                              where m.cirugia_id = p_cirugia and m.servicio_id = p_servicio and m.anulada_en is null
                                and p.anulado_en is null) then array['qué material se usó'] end;
  end if;
  return coalesce((
    select array_agg(x.texto order by x.orden)
      from (select min(r.orden) as orden,
                   case r.pide when 'mm' then 'longitud de ' else 'orificios de ' end || r.nombre as texto
              from public.material_usado_renglones r
             where r.registro_id = u.id and r.servicio_id = p_servicio and r.anulado_en is null
               and r.pide is not null and r.valor is null
             group by r.pide, r.nombre) x), '{}');
end $$;
revoke all on function app.material_usado_falta(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function app.material_usado_pendiente()
returns table (cirugia_id uuid, paciente text, procedimiento text, dia date, falta text[])
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
begin
  return query
    select c.id, pa.nombre_completo,
           coalesce(nullif(btrim(c.procedimiento_realizado_texto), ''), nullif(btrim(c.procedimiento_planeado_texto), ''), ''),
           app.fecha_local(coalesce(c.entrada_quirofano, c.cerrada_en), app.zona_horaria_unidad(v_unidad)), f.falta
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id and pa.unidad_id = c.unidad_id
     cross join lateral (select app.material_usado_falta(c.id, v_servicio) as falta) f
     where c.servicio_id = v_servicio and c.unidad_id = v_unidad and c.estado = 'realizada'
       and cardinality(f.falta) > 0
     order by 4, c.id;
end $$;
revoke all on function app.material_usado_pendiente() from public, anon, authenticated, service_role;
grant execute on function app.material_usado_pendiente() to authenticated;

-- ── Leer ────────────────────────────────────────────────────────────────────────────────────────
create or replace function app.material_usado_de(p_cirugia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  c public.cirugias;
  u public.material_usado;
  m public.solicitudes_material;
begin
  select * into c from public.cirugias x where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  select * into u from public.material_usado x where x.cirugia_id = c.id and x.servicio_id = v_servicio;
  select * into m from public.solicitudes_material x where x.cirugia_id = c.id and x.servicio_id = v_servicio and x.anulada_en is null;
  return jsonb_build_object(
    'cirugia_id', c.id, 'operada', c.estado = 'realizada',
    'paciente', (select pa.nombre_completo from public.pacientes pa where pa.id = c.paciente_id and pa.unidad_id = v_unidad),
    'version', u.version, 'opcion_id', u.opcion_id, 'no_se_uso', coalesce(u.no_se_uso, false),
    'registrado_en', u.registrado_en,
    'registrado_por', (select x.nombre_completo from public.personal x where x.id = u.registrado_por and x.servicio_id = v_servicio),
    'falta', coalesce(to_jsonb(app.material_usado_falta(c.id, v_servicio)), '[]'),
    'renglones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'clave', y.clave, 'nombre', y.nombre, 'medida', y.medida, 'pide', y.pide, 'min', n.medida_min, 'max', n.medida_max,
               'cantidad', y.cantidad, 'medidas', y.medidas) order by y.orden)
        from (select min(r.orden) as orden, r.clave, max(r.nombre) as nombre, r.medida, r.pide, sum(r.cantidad) as cantidad,
                     coalesce(jsonb_agg(jsonb_build_object('valor', r.valor, 'cantidad', r.cantidad) order by r.valor)
                              filter (where r.valor is not null), '[]') as medidas
                from public.material_usado_renglones r
               where r.registro_id = u.id and r.servicio_id = v_servicio and r.anulado_en is null
               group by r.clave, r.medida, r.pide) y
        join public.claves_material_nacional n on n.clave = y.clave), '[]'),
    -- Para palomear: lo que se pidió, opción por opción (un juego, en sus claves).
    'opciones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', o.id, 'orden', o.orden, 'nombre', o.nombre, 'confirmada', o.orden = m.opcion_confirmada,
               'piezas', (
                 select jsonb_agg(jsonb_build_object(
                          'clave', k.clave, 'medida', r.medida, 'pedida', r.cantidad, 'complemento', r.complemento,
                          'nombre', case when r.tipo = 'pieza' then r.nombre else app.material_nombre_de(v_servicio, k.clave) end,
                          'juego', case when r.tipo = 'juego' then r.nombre end,
                          'pide', n.pide_medida, 'min', n.medida_min, 'max', n.medida_max) order by r.orden, k.clave)
                   from public.solicitud_material_renglones r
                   join public.solicitud_material_claves k on k.renglon_id = r.id and k.servicio_id = r.servicio_id
                   join public.claves_material_nacional n on n.clave = k.clave
                  where r.opcion_id = o.id and r.servicio_id = v_servicio)) order by o.orden)
        from public.solicitud_material_opciones o
       where o.solicitud_id = m.id and o.servicio_id = v_servicio and o.anulada_en is null), '[]'));
end $$;
revoke all on function app.material_usado_de(uuid) from public, anon, authenticated, service_role;
grant execute on function app.material_usado_de(uuid) to authenticated;

-- ── Guardar ─────────────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_guardar_material_usado(p_cirugia uuid, p_datos jsonb, p_version integer default null,
                                                         p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_quien uuid := app.personal_actual();
  d jsonb := coalesce(p_datos, '{}'::jsonb);
  c public.cirugias;
  u public.material_usado;
  r jsonb;
  x jsonb;
  n public.claves_material_nacional;
  v_dia date;
  v_opcion uuid;
  v_no boolean;
  v_medida text;
  v_nombre text;
  v_vistas text[] := '{}';
  v_filas jsonb := '[]'::jsonb;
  v_orden integer := 0;
begin
  select * into c from public.cirugias y
   where y.id = p_cirugia and y.servicio_id = v_servicio and y.unidad_id = v_unidad for update;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  select * into u from public.material_usado y where y.cirugia_id = c.id and y.servicio_id = v_servicio;
  if u.id is not null and p_clave is not null and u.clave_idempotencia = p_clave then
    return app.material_usado_de(c.id);
  end if;
  v_dia := coalesce(app.fecha_local(c.entrada_quirofano, app.zona_horaria_unidad(v_unidad)),
                    (app.programacion_viva_de(c)).fecha, app.hoy_del_servicio(v_servicio));
  if c.estado <> 'realizada' and not (app.cirugia_abierta(c) and v_dia <= app.hoy_del_servicio(v_servicio)) then
    raise exception 'El material usado se registra desde el día de la cirugía' using errcode = 'P0001', hint = 'estado';
  end if;
  if u.id is not null and u.version is distinct from p_version then
    raise exception 'Alguien registró el material de esta cirugía; vuelve a abrirlo' using errcode = '40001', hint = 'conflicto_version';
  end if;

  if jsonb_typeof(d) <> 'object' or coalesce(jsonb_typeof(d -> 'no_se_uso'), 'null') not in ('boolean', 'null')
     or coalesce(jsonb_typeof(d -> 'renglones'), 'array') not in ('array', 'null') then
    raise exception 'Revisa el material usado' using errcode = '22023', hint = 'material';
  end if;
  v_no := coalesce((d ->> 'no_se_uso')::boolean, false);
  if d ->> 'opcion_id' is not null then
    select o.id into v_opcion from public.solicitud_material_opciones o
      join public.solicitudes_material m on m.id = o.solicitud_id and m.servicio_id = o.servicio_id
     where o.id::text = d ->> 'opcion_id' and o.servicio_id = v_servicio and m.cirugia_id = c.id and o.anulada_en is null;
    if v_opcion is null then
      raise exception 'Esa opción no es de esta cirugía' using errcode = '22023', hint = 'material';
    end if;
  end if;
  if v_no and (v_opcion is not null or jsonb_array_length(coalesce(nullif(d -> 'renglones', 'null'), '[]')) > 0) then
    raise exception '«No se usó» va sin piezas' using errcode = '22023', hint = 'material';
  end if;
  if not v_no and jsonb_array_length(coalesce(nullif(d -> 'renglones', 'null'), '[]')) not between 1 and 80 then
    raise exception 'Marca qué se usó, o «No se usó»' using errcode = '22023', hint = 'material';
  end if;

  for r in select y from jsonb_array_elements(coalesce(nullif(d -> 'renglones', 'null'), '[]')) y loop
    select * into n from public.claves_material_nacional y where y.clave = app.clave_material_canonica(r ->> 'clave');
    if n.clave is null then
      raise exception 'Esa clave no está en el catálogo' using errcode = '22023', hint = 'material';
    end if;
    v_medida := app.material_texto_corto(r ->> 'medida');
    v_nombre := left(app.material_nombre_con_medida(app.material_nombre_de(v_servicio, n.clave), v_medida), 200);
    if length(v_medida) > 20 or coalesce(jsonb_typeof(r -> 'medidas'), 'array') not in ('array', 'null')
       or (coalesce(jsonb_typeof(r -> 'cantidad'), 'null') <> 'null' and (r ->> 'cantidad') !~ '^[1-9][0-9]?$') then
      raise exception 'Revisa %', v_nombre using errcode = '22023', hint = 'material';
    end if;
    if n.clave || '|' || app.medida_material_comparable(v_medida) = any (v_vistas) then
      raise exception '% está dos veces', v_nombre using errcode = '22023', hint = 'material';
    end if;
    v_vistas := v_vistas || (n.clave || '|' || app.medida_material_comparable(v_medida));
    if n.pide_medida is null then
      if r ->> 'cantidad' is null then
        raise exception 'Falta cuántas de %', v_nombre using errcode = '22023', hint = 'material';
      end if;
      v_orden := v_orden + 1;
      v_filas := v_filas || jsonb_build_object('orden', v_orden, 'clave', n.clave, 'nombre', v_nombre, 'medida', v_medida,
                                               'cantidad', r -> 'cantidad');
      continue;
    end if;
    if jsonb_array_length(coalesce(nullif(r -> 'medidas', 'null'), '[]')) = 0 then
      -- Se usó, pero todavía no se sabe su medida: queda pendiente.
      v_orden := v_orden + 1;
      v_filas := v_filas || jsonb_build_object('orden', v_orden, 'clave', n.clave, 'nombre', v_nombre, 'medida', v_medida,
                                               'pide', n.pide_medida, 'cantidad', r -> 'cantidad');
      continue;
    end if;
    for x in select jsonb_build_object('valor', y.valor, 'cantidad', y.cantidad) from (
               select z ->> 'valor' as valor,
                      sum(case when z ->> 'cantidad' ~ '^[1-9][0-9]?$' then (z ->> 'cantidad')::integer else 1000 end) as cantidad
                 from jsonb_array_elements(r -> 'medidas') z group by z ->> 'valor') y
              order by case when y.valor ~ '^[0-9]{1,4}(\.[0-9]+)?$' then y.valor::numeric end loop
      if coalesce(x ->> 'valor', '') !~ '^[0-9]{1,4}(\.[0-9])?$' or (x ->> 'valor')::numeric not between 0.1 and 2000
         or (n.pide_medida = 'orificios' and (x ->> 'valor')::numeric <> trunc((x ->> 'valor')::numeric))
         or (x ->> 'cantidad')::integer > 99 then
        raise exception 'Revisa las medidas de %', v_nombre using errcode = '22023', hint = 'material';
      end if;
      v_orden := v_orden + 1;
      v_filas := v_filas || jsonb_build_object('orden', v_orden, 'clave', n.clave, 'nombre', v_nombre, 'medida', v_medida,
                                               'pide', n.pide_medida, 'valor', x -> 'valor', 'cantidad', x -> 'cantidad');
    end loop;
  end loop;

  if u.id is null then
    insert into public.material_usado (unidad_id, servicio_id, cirugia_id, opcion_id, no_se_uso, clave_idempotencia, registrado_por)
    values (v_unidad, v_servicio, c.id, v_opcion, v_no, p_clave, v_quien) returning * into u;
  else
    update public.material_usado
       set opcion_id = v_opcion, no_se_uso = v_no, clave_idempotencia = coalesce(p_clave, clave_idempotencia),
           registrado_por = v_quien, registrado_en = now()
     where id = u.id returning * into u;
    update public.material_usado_renglones set anulado_en = now()
     where registro_id = u.id and servicio_id = v_servicio and anulado_en is null;
  end if;
  with filas as (
    insert into public.material_usado_renglones (unidad_id, servicio_id, registro_id, orden, clave, nombre, medida, pide, valor,
                                                 cantidad, creado_por)
    select v_unidad, v_servicio, u.id, (y ->> 'orden')::smallint, y ->> 'clave', y ->> 'nombre', y ->> 'medida', y ->> 'pide',
           (y ->> 'valor')::numeric, (y ->> 'cantidad')::smallint, v_quien
      from jsonb_array_elements(v_filas) y
    returning id, clave
  ), previos as (
    -- Congelado: lo que ya tenía precio en esta cirugía conserva el suyo.
    select distinct on (rr.clave) rr.clave, k.dia, k.contrato_id, k.empresa_id, k.precio_unitario
      from public.material_usado_renglones rr
      join public.material_usado_costos k on k.renglon_id = rr.id and k.servicio_id = rr.servicio_id
     where rr.registro_id = u.id and rr.servicio_id = v_servicio and k.precio_unitario is not null
     order by rr.clave, k.creado_en
  )
  insert into public.material_usado_costos (unidad_id, servicio_id, renglon_id, dia, contrato_id, empresa_id, precio_unitario)
  select v_unidad, v_servicio, f.id, coalesce(a.dia, v_dia),
         case when a.clave is not null then a.contrato_id else q.contrato_id end,
         case when a.clave is not null then a.empresa_id else q.empresa_id end,
         case when a.clave is not null then a.precio_unitario else kc.precio_unitario end
    from filas f
    left join previos a on a.clave = f.clave
    left join app.contratos_de_claves_en(v_servicio, v_dia) q on q.clave = f.clave
    left join public.contrato_claves kc on kc.id = q.contrato_clave_id and kc.servicio_id = v_servicio;
  return app.material_usado_de(c.id);
end $$;
revoke all on function app.fn_guardar_material_usado(uuid, jsonb, integer, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardar_material_usado(uuid, jsonb, integer, uuid) to authenticated;
