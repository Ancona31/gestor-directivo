-- 1413 · Material: el pedido de una cirugía que se quita porque egresa el paciente (pedido 2026-12-26-74).
-- Ángel: «al proveedor, pues solamente un aviso discreto, que tal cirugía se canceló. Y ya.»
--
--  1. solicitudes_material: `apartada_en`, `apartada_dia` y `regresada_en`. Un pedido apartado queda anulado, y por eso nadie lo
--     ve como vigente, lo cambia ni lo contesta; sus renglones, respuestas y marcas no se tocan. Es el único anulado que cambia:
--     regresa, o deja de estar apartado para siempre.
--  2. app.material_al_quitar_cirugia(cirugía): aparta su pedido y contesta cuál; nulo si no había. Se llama ANTES de liberar
--     la fecha.
--  3. app.material_al_regresar_cirugia(cirugía): se llama AL FINAL, con la cirugía ya en su lugar o por programar. «igual»: mismo
--     día y todo como estaba (otra hora del mismo día se señala, como siempre). «solicitado»: hay que confirmarlo otra vez,
--     porque es otro día, no tiene, o cambió quién lo provee. Nulo: no había, o alguien ya pidió otro, que es el que vale.
--     Las dos son internas: las llama Quirófano dentro del guardado del egreso. Solo el egreso aparta; las demás suspensiones
--     dejan vivo el pedido. Candados: internamiento, cirugía, pedido.
--  4. app.fn_pedir_material: quien tenía abierto el pedido que se apartó no crea otro sin verlo.
--     app.material_tras_mover: el pedido en texto que regresó igual sigue confirmado.
--  5. app.cirugias_canceladas_del_proveedor: el aviso. Se deduce del pedido apartado: si regresa, se quita solo.
--  6. app.material_solicitado_de: solo cuenta lo pedido en un pendiente de material que no se canceló. La 1318 quitó ese
--     renglón (0642) sin querer, y un laboratorio pedido salía en la ficha como «Material de osteosíntesis · Solicitado».
--
-- Varias unidades: el servicio y la unidad salen de la sesión y se filtran en cada búsqueda.

-- ── 1. El pedido apartado ───────────────────────────────────────────────────────────────────────
alter table public.solicitudes_material
  add column apartada_en timestamptz,
  add column apartada_dia date,
  add column regresada_en timestamptz,
  add constraint solicitudes_material_apartada check (
    case when apartada_en is null then apartada_dia is null else anulada_en is not null and cirugia_id is not null end);
comment on column public.solicitudes_material.apartada_en is
  'El egreso quitó su cirugía y el pedido espera por si se deshace. Mientras, está anulado: no es vigente para nadie (1413).';
comment on column public.solicitudes_material.apartada_dia is 'El día que tenía al apartarse; nulo, sin fecha (1413).';
comment on column public.solicitudes_material.regresada_en is 'Cuándo regresó por última vez al deshacerse un egreso (1413).';
create unique index solicitudes_material_apartada_una on public.solicitudes_material (servicio_id, cirugia_id)
  where apartada_en is not null;

-- Cambia el texto de una función vigente; cada pedazo tiene que estar una sola vez.
create or replace function pg_temp.parchar(p_funcion regprocedure, p_cambios text[]) returns text language plpgsql as $$
declare
  def text := pg_get_functiondef(p_funcion);
  cambio text[];
begin
  foreach cambio slice 1 in array p_cambios loop
    if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
      raise exception '% cambió: revisa 1413 (%)', p_funcion, cambio[1];
    end if;
    def := replace(def, cambio[1], cambio[2]);
  end loop;
  return def;
end $$;

do $$
begin
  execute pg_temp.parchar('app.solicitud_material_fija()', array[
    [$v$  if old.anulada_en is not null then$v$,
     $v$  -- 1413: la apartada por un egreso sí deja de estarlo.
  if old.anulada_en is not null and not (old.apartada_en is not null and new.apartada_en is null) then$v$]
  ]);
  execute pg_temp.parchar('app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid, jsonb)', array[
    [$v$  if (d.c).id is null and (d.e).egreso_en is not null then$v$,
     $v$  -- 1413: lo que esta persona tenía enfrente, o ya había guardado, se apartó con el egreso.
  if m.id is null and exists (
       select from public.solicitudes_material x
        where x.servicio_id = v_servicio and x.cirugia_id = (d.c).id and x.apartada_en is not null
          and (p_version is not null
               or exists (select from public.solicitud_material_pedidos y
                           where y.solicitud_id = x.id and y.servicio_id = v_servicio and y.clave_idempotencia = p_clave))) then
    raise exception 'Alguien cambió este pedido; vuelve a abrirlo' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  if (d.c).id is null and (d.e).egreso_en is not null then$v$]
  ]);
  -- Corre al terminar el guardado, cuando el pedido ya regresó y su día ya se comparó.
  execute pg_temp.parchar('app.material_tras_mover()', array[
    [$v$and x.anulada_en is null and x.estado = 'confirmado';$v$,
     $v$and x.anulada_en is null and x.estado = 'confirmado'
          and x.regresada_en is distinct from now();  -- 1413$v$]
  ]);
end $$;

-- ── 2. Quitar ───────────────────────────────────────────────────────────────────────────────────
-- La cirugía con sus candados: internamiento, cirugía. Interna.
create function app.material_tomar_cirugia(p_servicio uuid, p_unidad uuid, p_cirugia uuid) returns public.cirugias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
begin
  perform 1 from public.estancias e
    where e.servicio_id = p_servicio and e.unidad_id = p_unidad
      and e.id = (select x.estancia_id from public.cirugias x
                   where x.id = p_cirugia and x.servicio_id = p_servicio and x.unidad_id = p_unidad)
      for update;
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = p_servicio and x.unidad_id = p_unidad for update;
  return c;
end $$;

create function app.material_al_quitar_cirugia(p_cirugia uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  c public.cirugias := app.material_tomar_cirugia(v_servicio, v_unidad, p_cirugia);
  m public.solicitudes_material;
begin
  if c.id is null or c.estado not in ('en_cola', 'programada', 'suspendida') then
    return null;
  end if;
  select * into m from public.solicitudes_material x
   where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.cirugia_id = c.id and x.anulada_en is null for update;
  if m.id is null then
    return null;
  end if;
  -- El de un egreso anterior que ya nadie va a regresar.
  update public.solicitudes_material set apartada_en = null, apartada_dia = null
   where servicio_id = v_servicio and unidad_id = v_unidad and cirugia_id = c.id and apartada_en is not null;
  update public.solicitudes_material
     set anulada_en = now(), apartada_en = now(), apartada_dia = (app.material_cuando(m)).dia
   where id = m.id and servicio_id = v_servicio;
  return m.id;
end $$;

-- ── 3. Regresar ─────────────────────────────────────────────────────────────────────────────────
create function app.material_al_regresar_cirugia(p_cirugia uuid) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  c public.cirugias := app.material_tomar_cirugia(v_servicio, v_unidad, p_cirugia);
  antes public.solicitudes_material;
  m public.solicitudes_material;
  v_pendiente uuid;
  v_otro boolean;
  v_respuestas text[];
begin
  -- Suspendida: ya lo estaba antes del egreso, y al deshacerlo sigue igual, sin fecha.
  if c.id is null or c.estado not in ('en_cola', 'programada', 'suspendida') then
    return null;
  end if;
  select * into antes from public.solicitudes_material x
   where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.cirugia_id = c.id and x.apartada_en is not null for update;
  if antes.id is null then
    return null;
  end if;
  -- Alguien pidió otro mientras tanto: ese vale, y este ya no regresa.
  v_otro := exists (select from public.solicitudes_material x
                     where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null);
  -- Su pendiente, si el egreso lo cerró y al deshacerlo nació otro (app.pendientes_siguen_al_reabierto no toca lo anulado).
  select y.id into v_pendiente from public.pendientes x
    join public.pendientes y on y.anterior_id = x.id and y.servicio_id = x.servicio_id and y.tipo = x.tipo
   where x.id = antes.pendiente_id and x.servicio_id = v_servicio and y.datos ->> 'del_egreso' = x.id::text;
  update public.solicitudes_material
     set apartada_en = null, apartada_dia = null,
         anulada_en = case when v_otro then anulada_en end,
         regresada_en = case when v_otro then regresada_en else now() end,
         pendiente_id = case when v_otro then pendiente_id else coalesce(v_pendiente, pendiente_id) end
   where id = antes.id and servicio_id = v_servicio returning * into m;
  if v_otro then
    return null;
  end if;

  v_respuestas := app.material_respuestas_de(m.id, v_servicio);
  -- Otro día, o ninguno: lo contestado se vuelve a pedir. El mismo día: quién lo trae pudo cambiar mientras tanto.
  -- Sin fecha antes y ahora no se movió nada: el día guardado de una urgencia suspendida puede ser el de su guardia, ya viejo.
  if antes.apartada_dia is not null or (app.material_cuando(m)).dia is not null then
    perform app.material_al_dia(m.id);
  end if;
  m := app.material_resolver(m.id);
  if (app.material_cuando(m)).dia is distinct from antes.apartada_dia then
    update public.solicitudes_material  -- el que va en texto, que no tiene opciones que volver a calcular
       set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null, opcion_confirmada = null,
           desconfirmada_en = now(), desconfirmada_por = 'fecha'
     where id = m.id and servicio_id = v_servicio and estado = 'confirmado';
    return 'solicitado';
  end if;
  return case when app.material_respuestas_de(m.id, v_servicio) = v_respuestas then 'igual' else 'solicitado' end;
end $$;

-- Quién trae cada clave y qué contestó, para saber si algo cambió al regresar. Interna.
create function app.material_respuestas_de(p_solicitud uuid, p_servicio uuid) returns text[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select array(select concat_ws('|', k.id, k.estado, k.empresa_id) from public.solicitud_material_claves k
                where k.solicitud_id = p_solicitud and k.servicio_id = p_servicio order by k.id)
$$;

revoke all on function app.material_tomar_cirugia(uuid, uuid, uuid), app.material_al_quitar_cirugia(uuid),
  app.material_al_regresar_cirugia(uuid), app.material_respuestas_de(uuid, uuid)
  from public, anon, authenticated, service_role;

-- ── 5. El aviso al proveedor ────────────────────────────────────────────────────────────────────
-- Solo las que él veía con fecha en su lista (hasta un mes antes) y hasta que pase ese día. Ni el motivo ni el egreso. Si la
-- cirugía ya se programó otra vez, tampoco se dice que se canceló.
create function app.cirugias_canceladas_del_proveedor()
returns table (solicitud_id uuid, paciente text, fecha date, turno public.turno_quirurgico, urgencia boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v record;
begin
  v := app.proveedor_de_la_sesion();
  return query
    select x.id, x.paciente, x.fecha, x.turno, x.urgencia
      from (select m.id, app.material_paciente_para_proveedor(m.id, v.servicio) ->> 'paciente' as paciente, p.turno,
                   c.origen = 'urgencia' as urgencia,
                   -- La urgencia sin sala se le enseña como de hoy hasta un día después de su guardia.
                   case when c.origen = 'urgencia' and p.inicio is null and p.dia = v.hoy - 1 then v.hoy else p.dia end as fecha,
                   ((m.apartada_en at time zone app.zona_horaria_unidad(v.unidad))::date + interval '1 month')::date as veia_hasta
              from public.solicitudes_material m
              join public.cirugias c on c.id = m.cirugia_id and c.servicio_id = m.servicio_id
             cross join lateral app.material_pedido_de(m.id, v.servicio) p
             where m.servicio_id = v.servicio and m.unidad_id = v.unidad and m.apartada_en is not null
               and m.apartada_dia is not null  -- la que ya no tenía fecha no se avisa: no se diría un día cierto
               and c.estado in ('suspendida', 'cancelada')
               and exists (select from app.material_claves_de_empresa(m.id, v.servicio, v.empresa))) x
     where x.fecha between v.hoy and x.veia_hasta
     order by x.fecha, x.paciente, x.id;
end $$;
revoke all on function app.cirugias_canceladas_del_proveedor() from public, anon, authenticated, service_role;
grant execute on function app.cirugias_canceladas_del_proveedor() to authenticated;
comment on function app.cirugias_canceladas_del_proveedor() is
  'Proveedor: qué cirugías con su material se cancelaron. Discreto: ni el motivo ni que el paciente egresó (1413).';

-- ── 6. Lo solicitado es solo lo de material ─────────────────────────────────────────────────────
do $$
begin
  execute pg_temp.parchar('app.material_solicitado_de(public.estancias)', array[
    [$v$             where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.deshecha_en is null
$v$, $v$             where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.deshecha_en is null
               and q.tipo = 'material_osteosintesis' and q.estado <> 'cancelado'  -- 0642, repuesto en 1413
$v$]
  ]);
end $$;

-- Al programar, ese laboratorio también nacía como pedido de material de la cirugía. Se anula el que sigue tal como nació:
-- no el que la jefatura eligió (en el panel o por texto: trae su clave u otro nombre), ni el confirmado, ni el de una
-- cirugía ya hecha. Si en Piso sí se había pedido un material, ese queda como el de la cirugía, igual que al programarla hoy.
do $$
declare
  c public.cirugias;
begin
  for c in
    with quitados as (
      update public.solicitudes_material m set anulada_en = now()
        from public.pendientes p
       where p.id = m.pendiente_id and p.servicio_id = m.servicio_id and p.tipo <> 'material_osteosintesis'
         and m.anulada_en is null and m.estado = 'solicitado' and m.confirmada_en is null
         and m.clave_idempotencia is null and m.nombre = left(coalesce(nullif(btrim(p.descripcion), ''), 'Material a medida'), 200)
         and not exists (select from public.solicitud_material_pedidos v where v.solicitud_id = m.id and v.servicio_id = m.servicio_id)
         and not exists (select from public.cirugias x
                          where x.id = m.cirugia_id and x.servicio_id = m.servicio_id and x.estado = 'realizada')
      returning m.cirugia_id, m.servicio_id)
    select x.* from quitados q join public.cirugias x on x.id = q.cirugia_id and x.servicio_id = q.servicio_id
     where x.estado in ('programada', 'suspendida')
     order by x.creado_en, x.id
  loop
    perform app.quirofano_material_de_cirugia(c, true);
  end loop;
end $$;
