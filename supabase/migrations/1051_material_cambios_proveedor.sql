-- 1051 · Material de osteosíntesis, etapa 5: aviso de cambio de proveedor.
-- Origen: docs/especificacion/material-de-osteosintesis.md §8 («Cambio de contrato o de proveedor
-- con pedidos abiertos: manda la fecha de la cirugía; con fecha dentro del contrato anterior, se
-- queda con su proveedor; con fecha posterior o sin fecha, pasa solo al proveedor nuevo y vuelve a
-- "Solicitado"») y §10 («para la programación: … el aviso "vuelve a Solicitado"»);
-- docs/especificacion/origen/material-de-osteosintesis.md (tanda 1: «las que caen después o no
-- tienen fecha pasan solas al proveedor nuevo y vuelven a "Solicitado"»); plan técnico
-- docs/propuestas/material-plan-tecnico.md §0 («qué llamar para regresar pedidos a "Solicitado" al
-- cambiar de contrato») y §7.
--
-- ═══ Modelo ════════════════════════════════════════════════════════════════════════════════════
-- · public.material_cambios_proveedor: una fila por cada CAMBIO EFECTIVO de quién trae un conjunto
--   de claves en un periodo: claves text[] (canónicas, ordenadas, sin repetir), vigente_desde (desde
--   ese día cambia), vigente_hasta (EXCLUSIVO; nulo = sin fin), empresa_anterior y empresa_nueva
--   (empresas_proveedoras del mismo servicio; nula = nadie la traía / nadie la trae), motivo (qué
--   escrituras lo causaron, en llano: «contrato nuevo, grupo agregado…») y quién y cuándo. Solo
--   inserción: es la bitácora del cambio y ningún rol de la app la escribe; la escribe solo el
--   disparador de este archivo.
--
-- ═══ Cuándo se emite (de raíz: un solo punto para la etapa 2, la etapa 4 y lo que venga) ═══════
-- · «Quién trae qué» = el reparto: por clave, los tramos de fechas con la empresa que la trae, tal
--   como lo resuelve app.contratos_de_claves_en (1026; se evalúa en cada fecha donde algo puede
--   cambiar, sin copiar la regla): periodo nominal, «Pasarlo a este proveedor» y extensión.
-- · Antes de la PRIMERA escritura de una transacción sobre contratos_material, contrato_grupos,
--   contrato_claves o contrato_extensiones de un servicio (disparador BEFORE por fila), se toma el
--   reparto de ese servicio (y un candado por servicio, pg_advisory_xact_lock, para que dos
--   jefaturas a la vez no se crucen) y se guarda en la transacción (set_config local).
-- · Al CONFIRMAR la transacción (disparador de restricción diferido, avisar_cambio_proveedor) se
--   vuelve a tomar el reparto y se compara: cada clave y tramo donde la empresa cambió se junta por
--   (vigente_desde, vigente_hasta, empresa_anterior, empresa_nueva) y se inserta UNA fila por grupo.
--   Si nada cambió (cambiar un precio, anotar o anular una extensión, mover una clave entre grupos
--   del mismo contrato, editar el número o la partida, cambiar una vigencia sin que cambie quién
--   trae nada, una escritura que se deshizo), no se inserta nada.
-- · Así lo emiten todas las escrituras de la etapa 2 (alta de contrato, «Pasarlo a este proveedor»,
--   agregar o quitar grupo, agregar o mover clave, cambio de vigencia, extensiones) y cualquier
--   escritura futura sobre esas tablas (la carga por Excel de la etapa 4) sin tocar nada. Un mismo
--   contrato nuevo de la empresa no es cambio (la empresa es la misma).
-- · Pruebas en una sola transacción: el aviso sale al confirmar; para verlo antes, `set constraints
--   avisar_cambio_proveedor immediate` lo dispara en ese momento (y `… deferred` lo regresa). Con
--   `set constraints all immediate` sale al final de CADA sentencia (pasos intermedios incluidos).
--
-- ═══ Quién lee ═════════════════════════════════════════════════════════════════════════════════
-- · Solo la jefatura (ámbito 'jefe': titular o suplente vigente) de su servicio y unidad. Nadie
--   escribe directo (ni service_role). Quirófano cuelga su disparador AFTER INSERT en esta tabla
--   para regresar a «Solicitado» los pedidos abiertos afectados (no se toca nada de Quirófano aquí).
--
-- Funciones internas (sin EXECUTE para nadie de la app):
--   app.reparto_claves_material(p_servicio uuid)
--     → table (clave text, desde date, hasta date, empresa_id uuid)   (hasta exclusivo; nulo = sin fin)
--   app.reparto_material_json(p_servicio uuid) → jsonb (lo mismo como arreglo)
--   app.cambios_de_reparto_material(p_antes jsonb, p_despues jsonb)
--     → table (claves text[], vigente_desde date, vigente_hasta date, empresa_anterior uuid,
--              empresa_nueva uuid)
--   Disparadores: app.material_reparto_antes() y app.material_avisar_cambio().
--
-- Varias unidades: la tabla con unidad_id y servicio_id obligatorios, llave compuesta a servicios,
-- a empresas_proveedoras y a personal; RLS activo y forzado por app.servicio_id() y app.unidad_id().
-- El servicio sale de la FILA que se escribe (nunca de un parámetro): cada servicio guarda su propio
-- reparto, se compara por separado y su aviso lleva su servicio y unidad. Sin únicos del mundo real.

-- ── 1. Tabla ─────────────────────────────────────────────────────────────────────────────────────
create table public.material_cambios_proveedor (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  claves text[] not null check (cardinality(claves) between 1 and 5000 and array_position(claves, null) is null),
  vigente_desde date not null,
  vigente_hasta date,
  empresa_anterior uuid,
  empresa_nueva uuid,
  motivo text not null check (length(motivo) between 1 and 400),
  creado_en timestamptz not null default now(),
  creado_por uuid not null,
  check (vigente_hasta is null or vigente_hasta > vigente_desde),
  check (empresa_anterior is distinct from empresa_nueva),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (empresa_anterior, servicio_id) references public.empresas_proveedoras (id, servicio_id),
  foreign key (empresa_nueva, servicio_id) references public.empresas_proveedoras (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.material_cambios_proveedor is
  'Material (1051): bitácora de solo inserción de cada cambio efectivo de quién trae unas claves desde vigente_desde (hasta vigente_hasta, exclusivo; nulo = sin fin). La escribe solo el disparador diferido avisar_cambio_proveedor; Quirófano cuelga ahí su regreso a «Solicitado».';
create index material_cambios_proveedor_servicio on public.material_cambios_proveedor (servicio_id, creado_en);

alter table public.material_cambios_proveedor enable row level security;
alter table public.material_cambios_proveedor force row level security;
revoke all on public.material_cambios_proveedor from public, anon, authenticated, service_role;
grant select on public.material_cambios_proveedor to authenticated;
create policy material_cambios_proveedor_leer on public.material_cambios_proveedor for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) = 'jefe');

-- ── 2. El reparto: quién trae cada clave, por tramos de fechas ───────────────────────────────────
-- Las fechas donde app.contratos_de_claves_en puede cambiar de respuesta son el inicio y el fin
-- (exclusivo) del periodo de cada clave contratada y el inicio y el día siguiente al fin de cada
-- contrato (extensión que empieza o se corta). Entre dos de ellas la respuesta es la misma: se
-- pregunta en cada una y se juntan los tramos seguidos de la misma empresa.
create or replace function app.reparto_claves_material(p_servicio uuid)
returns table (clave text, desde date, hasta date, empresa_id uuid)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with cortes as (
    select k.vigente_desde as d from public.contrato_claves k
     where k.servicio_id = p_servicio and k.activo
    union
    select k.vigente_hasta from public.contrato_claves k
     where k.servicio_id = p_servicio and k.activo
    union
    select c.vigente_desde from public.contratos_material c
     where c.servicio_id = p_servicio and c.activo
    union
    select c.vigente_hasta + 1 from public.contratos_material c
     where c.servicio_id = p_servicio and c.activo
  ), tramos as (
    select t.d as desde, lead(t.d) over (order by t.d) as hasta from cortes t
  ), quien as (
    select x.clave, t.desde, t.hasta, x.empresa_id
      from tramos t
     cross join lateral app.contratos_de_claves_en(p_servicio, t.desde) x
  ), marcas as (
    select q.*, case when lag(q.hasta) over w = q.desde and lag(q.empresa_id) over w = q.empresa_id
                     then 0 else 1 end as nueva
      from quien q
    window w as (partition by q.clave order by q.desde)
  ), islas as (
    select m.*, sum(m.nueva) over (partition by m.clave order by m.desde) as isla from marcas m
  )
  select i.clave, min(i.desde), (array_agg(i.hasta order by i.desde desc))[1], i.empresa_id
    from islas i
   group by i.clave, i.isla, i.empresa_id
$$;

create or replace function app.reparto_material_json(p_servicio uuid)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('clave', r.clave, 'desde', r.desde, 'hasta', r.hasta,
                                               'empresa_id', r.empresa_id)
                            order by r.clave, r.desde), '[]')
    from app.reparto_claves_material(p_servicio) r
$$;

-- Qué cambió entre dos repartos: por clave, los tramos con otra empresa (seguidos y con el mismo
-- par, juntos); luego, juntas las claves con el mismo periodo y el mismo par.
create or replace function app.cambios_de_reparto_material(p_antes jsonb, p_despues jsonb)
returns table (claves text[], vigente_desde date, vigente_hasta date, empresa_anterior uuid,
               empresa_nueva uuid)
language sql immutable set search_path = pg_catalog, pg_temp as $$
  with a0 as (
    select * from jsonb_to_recordset(coalesce(p_antes, '[]')) as x (clave text, desde date, hasta date, empresa_id uuid)
  ), b0 as (
    select * from jsonb_to_recordset(coalesce(p_despues, '[]')) as x (clave text, desde date, hasta date, empresa_id uuid)
  ), distintas as (
    select coalesce(fa.clave, fb.clave) as clave
      from (select a0.clave, array_agg(row(a0.desde, a0.hasta, a0.empresa_id)::text order by a0.desde) as f
              from a0 group by a0.clave) fa
      full join (select b0.clave, array_agg(row(b0.desde, b0.hasta, b0.empresa_id)::text order by b0.desde) as f
                   from b0 group by b0.clave) fb on fb.clave = fa.clave
     where fa.f is distinct from fb.f
  ), a as (
    select a0.* from a0 join distintas d on d.clave = a0.clave
  ), b as (
    select b0.* from b0 join distintas d on d.clave = b0.clave
  ), cortes as (
    select a.clave, a.desde as d from a
    union select a.clave, a.hasta from a where a.hasta is not null
    union select b.clave, b.desde from b
    union select b.clave, b.hasta from b where b.hasta is not null
  ), tramos as (
    select t.clave, t.d as desde, lead(t.d) over (partition by t.clave order by t.d) as hasta from cortes t
  ), comparados as (
    select t.clave, t.desde, t.hasta,
           (select a.empresa_id from a where a.clave = t.clave and a.desde <= t.desde
                                         and (a.hasta is null or t.desde < a.hasta)) as antes,
           (select b.empresa_id from b where b.clave = t.clave and b.desde <= t.desde
                                         and (b.hasta is null or t.desde < b.hasta)) as despues
      from tramos t
  ), marcas as (
    select c.*, case when lag(c.hasta) over w = c.desde
                           and lag(c.antes) over w is not distinct from c.antes
                           and lag(c.despues) over w is not distinct from c.despues
                      then 0 else 1 end as nueva
      from comparados c
     where c.antes is distinct from c.despues
    window w as (partition by c.clave order by c.desde)
  ), islas as (
    select m.*, sum(m.nueva) over (partition by m.clave order by m.desde) as isla from marcas m
  ), por_clave as (
    select i.clave, min(i.desde) as desde, (array_agg(i.hasta order by i.desde desc))[1] as hasta,
           i.antes, i.despues
      from islas i
     group by i.clave, i.isla, i.antes, i.despues
  )
  select array_agg(p.clave order by p.clave), p.desde, p.hasta, p.antes, p.despues
    from por_clave p
   group by p.desde, p.hasta, p.antes, p.despues
   order by p.desde, p.hasta nulls last, p.antes nulls first, p.despues nulls first
$$;

-- ── 3. Disparadores ──────────────────────────────────────────────────────────────────────────────
-- Antes de cada fila escrita: la primera vez en la transacción para su servicio, el candado y la
-- foto del reparto; siempre, qué clase de escritura fue (para el motivo).
create or replace function app.material_reparto_antes()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_llave text := replace(new.servicio_id::text, '-', '');
  v_hechos text;
  v_hecho text;
  v_lista text[] := '{}';
begin
  if coalesce(current_setting('app.material_reparto_' || v_llave, true), '') = '' then
    perform pg_advisory_xact_lock(hashtextextended('material_reparto:' || new.servicio_id::text, 0));
    perform set_config('app.material_reparto_' || v_llave,
                       jsonb_build_object('unidad', new.unidad_id, 'por', new.actualizado_por,
                                          'reparto', app.reparto_material_json(new.servicio_id))::text,
                       true);
    perform set_config('app.material_motivo_' || v_llave, ',', true);
  end if;

  if tg_table_name = 'contratos_material' then
    if tg_op = 'INSERT' then
      v_lista := array['contrato nuevo'];
    else
      if (old.vigente_desde, old.vigente_hasta) is distinct from (new.vigente_desde, new.vigente_hasta) then
        v_lista := array_append(v_lista, 'cambio de vigencia');
      end if;
      if old.activo and not new.activo then v_lista := array_append(v_lista, 'contrato dado de baja'); end if;
      if not old.activo and new.activo then v_lista := array_append(v_lista, 'contrato reactivado'); end if;
      if old.empresa_id is distinct from new.empresa_id then v_lista := array_append(v_lista, 'contrato de otro proveedor'); end if;
    end if;
  elsif tg_table_name = 'contrato_grupos' then
    if tg_op = 'INSERT' or (not old.activo and new.activo) then
      v_lista := array['grupo agregado'];
    else
      if old.activo and not new.activo then v_lista := array_append(v_lista, 'grupo quitado'); end if;
      if old.pasa_en is distinct from new.pasa_en then
        v_lista := array_append(v_lista, case when new.pasa_en is null then 'grupo recuperado' else 'pasado a otro proveedor' end);
      end if;
    end if;
  elsif tg_table_name = 'contrato_claves' then
    if tg_op = 'INSERT' or (not old.activo and new.activo) then
      v_lista := array['clave agregada'];
    else
      if old.activo and not new.activo then v_lista := array_append(v_lista, 'clave quitada'); end if;
      if old.grupo_id is distinct from new.grupo_id then v_lista := array_append(v_lista, 'clave movida de grupo'); end if;
      if old.pasa_en is distinct from new.pasa_en then
        v_lista := array_append(v_lista, case when new.pasa_en is null then 'clave recuperada' else 'pasado a otro proveedor' end);
      end if;
    end if;
  elsif tg_table_name = 'contrato_extensiones' then
    if tg_op = 'INSERT' then
      v_lista := array['extensión anotada'];
    elsif old.activo and not new.activo then
      v_lista := array['extensión anulada'];
    end if;
  end if;

  if cardinality(v_lista) > 0 then
    v_hechos := coalesce(nullif(current_setting('app.material_motivo_' || v_llave, true), ''), ',');
    foreach v_hecho in array v_lista loop
      if position(',' || v_hecho || ',' in v_hechos) = 0 then
        v_hechos := v_hechos || v_hecho || ',';
      end if;
    end loop;
    perform set_config('app.material_motivo_' || v_llave, v_hechos, true);
  end if;
  return new;
end $$;

-- Al confirmar (diferido): compara la foto con el reparto final e inserta un aviso por cambio.
-- Corre una vez por servicio y transacción: la primera fila que llega limpia la foto y las demás
-- ya no encuentran nada que comparar.
create or replace function app.material_avisar_cambio()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := new.servicio_id;
  v_llave text := replace(new.servicio_id::text, '-', '');
  v_antes jsonb := nullif(current_setting('app.material_reparto_' || v_llave, true), '')::jsonb;
  v_motivo text;
begin
  if v_antes is null then
    return null;
  end if;
  v_motivo := btrim(coalesce(current_setting('app.material_motivo_' || v_llave, true), ''), ',');
  v_motivo := coalesce(nullif(upper(left(v_motivo, 1)) || substr(replace(v_motivo, ',', ', '), 2), ''),
                       'Cambio en los contratos');
  perform set_config('app.material_reparto_' || v_llave, '', true);
  perform set_config('app.material_motivo_' || v_llave, '', true);
  insert into public.material_cambios_proveedor (unidad_id, servicio_id, claves, vigente_desde,
                                                 vigente_hasta, empresa_anterior, empresa_nueva,
                                                 motivo, creado_por)
  select (v_antes ->> 'unidad')::uuid, v_servicio, c.claves, c.vigente_desde, c.vigente_hasta,
         c.empresa_anterior, c.empresa_nueva, left(v_motivo, 400), (v_antes ->> 'por')::uuid
    from app.cambios_de_reparto_material(v_antes -> 'reparto', app.reparto_material_json(v_servicio)) c;
  return null;
end $$;

-- Las columnas que pueden cambiar quién trae qué (o explican el motivo). Cambiar un precio, una
-- marca, el número, la partida o los montos no dispara nada.
create trigger reparto_antes before insert or update of vigente_desde, vigente_hasta, activo, empresa_id
  on public.contratos_material for each row execute function app.material_reparto_antes();
create constraint trigger avisar_cambio_proveedor after insert or update of vigente_desde, vigente_hasta, activo, empresa_id
  on public.contratos_material deferrable initially deferred
  for each row execute function app.material_avisar_cambio();

create trigger reparto_antes before insert or update of activo, pasa_en, vigente_desde, vigente_hasta, contrato_id
  on public.contrato_grupos for each row execute function app.material_reparto_antes();
create constraint trigger avisar_cambio_proveedor after insert or update of activo, pasa_en, vigente_desde, vigente_hasta, contrato_id
  on public.contrato_grupos deferrable initially deferred
  for each row execute function app.material_avisar_cambio();

create trigger reparto_antes before insert or update of activo, pasa_en, vigente_desde, vigente_hasta, grupo_id, contrato_id, clave
  on public.contrato_claves for each row execute function app.material_reparto_antes();
create constraint trigger avisar_cambio_proveedor after insert or update of activo, pasa_en, vigente_desde, vigente_hasta, grupo_id, contrato_id, clave
  on public.contrato_claves deferrable initially deferred
  for each row execute function app.material_avisar_cambio();

create trigger reparto_antes before insert or update of activo, desde, contrato_id
  on public.contrato_extensiones for each row execute function app.material_reparto_antes();
create constraint trigger avisar_cambio_proveedor after insert or update of activo, desde, contrato_id
  on public.contrato_extensiones deferrable initially deferred
  for each row execute function app.material_avisar_cambio();

-- ── 4. Permisos: internas; los disparadores no llevan grant ──────────────────────────────────────
revoke all on function app.reparto_claves_material(uuid) from public, anon, authenticated, service_role;
revoke all on function app.reparto_material_json(uuid) from public, anon, authenticated, service_role;
revoke all on function app.cambios_de_reparto_material(jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function app.material_reparto_antes() from public, anon, authenticated, service_role;
revoke all on function app.material_avisar_cambio() from public, anon, authenticated, service_role;
