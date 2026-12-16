-- 0968 · Piso: «¿Requiere material de osteosíntesis? Sí / No», obligatoria cuando el paciente de
-- piso queda para cirugía (docs/especificacion/quirofano.md, «Pendiente por construir, anotado el
-- 12-dic (material en pacientes de piso)», punto 1).
--
-- «llega una fractura y al ingreso debe decir: ¿este paciente requiere cirugía? Sí. ¿Requiere
-- material de osteosíntesis? Sí o no. Y así es como se autoriza el material…» (Ángel, 12-dic)
--
-- Hasta hoy el material era un renglón opcional de «Iniciar protocolo quirúrgico» (pendiente
-- `material_osteosintesis`, 0510): si nadie lo marcaba, Quirófano leía «no requiere» y dejaba
-- programar sin pedirlo. Ahora la respuesta es explícita y queda en la estancia:
--
--   estancias.requiere_material      boolean: true = Sí · false = No · null = sin contestar
--   estancias.requiere_material_en   cuándo se contestó (null si no)
--   estancias.requiere_material_por  quién (personal del servicio)
--
-- · app.fn_contestar_material(estancia, requiere, material): la escribe Piso (ingreso con protocolo
--   e «Iniciar protocolo quirúrgico»). Con Sí, si no hay ya un pendiente `material_osteosintesis`
--   abierto, nace como lo hacía «Iniciar protocolo» con el renglón marcado (manual, con el texto del
--   material): el resto (vale, «Material solicitado», lo que Quirófano ya lee con
--   app.material_de_estancia) no cambia. Con No, no nace nada. Se puede volver a contestar.
-- · app.material_contestado_de(estancia) → {contestado, requiere, en, por}: lo que Quirófano lee
--   para distinguir «No» de «sin contestar» (con la estancia leída por RLS, como
--   app.material_solicitado_de de 0642).
--
-- El panel para elegir sistemas y piezas es de Quirófano (etapa 5) y no se construye aquí.
-- Varias unidades: columnas de una tabla que ya filtra por servicio; la función toma el servicio y la
-- unidad de la sesión en su primera línea y busca la estancia con ellos.

alter table public.estancias
  add column requiere_material boolean,
  add column requiere_material_en timestamptz,
  add column requiere_material_por uuid;
alter table public.estancias
  add constraint estancias_requiere_material_por
    foreign key (requiere_material_por, servicio_id) references public.personal (id, servicio_id),
  add constraint estancias_requiere_material_contestado
    check ((requiere_material is null) = (requiere_material_en is null));
comment on column public.estancias.requiere_material is
  '¿Requiere material de osteosíntesis? (0968): true = Sí, false = No, null = sin contestar. Lo escribe app.fn_contestar_material; Quirófano lo lee con app.material_contestado_de.';

create or replace function app.fn_contestar_material(p_estancia uuid, p_requiere boolean, p_material text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  e public.estancias;
  m public.pendientes;
  v_material text := left(nullif(regexp_replace(btrim(coalesce(p_material, '')), '\s+', ' ', 'g'), ''), 300);
begin
  if p_requiere is null then
    raise exception 'Contesta si requiere material de osteosíntesis: Sí o No' using errcode = '22023';
  end if;
  select * into e from public.estancias x
   where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad
     and x.egreso_en is null and x.invalidada_en is null
     for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.requiere_material is distinct from p_requiere then
    update public.estancias
       set requiere_material = p_requiere, requiere_material_en = now(), requiere_material_por = v_yo
     where id = e.id
    returning * into e;
  end if;
  if p_requiere then
    select * into m from public.pendientes p
     where p.estancia_id = e.id and p.servicio_id = v_servicio and p.tipo = 'material_osteosintesis'
       and p.estado = 'abierto'
     order by p.creado_en desc, p.id
     limit 1;
    if m.id is null then
      -- Como «Iniciar protocolo quirúrgico» con el renglón marcado (0510): manual, con su texto.
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, creado_por, del_jefe)
      values (e.unidad_id, e.servicio_id, e.id, 'material_osteosintesis', v_material, 'manual', v_yo, app.es_jefe())
      on conflict do nothing
      returning * into m;
    end if;
  end if;
  return jsonb_build_object('estancia_id', e.id, 'requiere', e.requiere_material, 'en', e.requiere_material_en,
                            'pendiente_id', m.id);
end $$;
revoke all on function app.fn_contestar_material(uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_contestar_material(uuid, boolean, text) to authenticated;

-- Para Quirófano: ¿se contestó? ¿Sí o No? Con la estancia leída por RLS (busca dentro de su servicio).
create or replace function app.material_contestado_de(e public.estancias) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'contestado', e.requiere_material is not null,
    'requiere', e.requiere_material,
    'en', e.requiere_material_en,
    'por', (select p.nombre_completo from public.personal p
             where p.id = e.requiere_material_por and p.servicio_id = e.servicio_id))
$$;
revoke all on function app.material_contestado_de(public.estancias) from public, anon, authenticated, service_role;
grant execute on function app.material_contestado_de(public.estancias) to authenticated, service_role;
