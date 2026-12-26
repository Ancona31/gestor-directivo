-- 1351 · Base: el nombre de quien modera la colegiada, en el aviso de choque y en la bitácora.
-- Pedido 2026-12-26-43. Sigue a 1339, que ya anota en la bitácora a la persona que modera.
--
-- La regla: el nombre se le dice a quien ya lo puede ver, y a los de otro servicio, solo eso.
--  · Su servicio (médico de base, residente, jefe, suplente y quien modera): nombre, tipo y grado, como siempre.
--  · Otro servicio, y la colegiada: solo el nombre completo. Es lo que ya ven en el tablero de quirófano (quién movió la
--    cirugía), en «cerró la programación» y en la mesa; ninguna de esas pantallas da tipo ni grado.
--  · Proveedor: el nombre de los de su servicio, como el médico de su pedido; de otro servicio, solo cuándo cambió.
--  · app.historial_de (el jefe, de su servicio): también el nombre de quien modera, aunque sea de otro servicio.
--  · Lo que quien modera cambió antes de 1339 quedó sin persona, pero con su cuenta (sesion_id): de ahí sale el nombre.
--    La bitácora no se toca.
--
-- Varias unidades: unidad, servicio y persona salen de la sesión; a nadie se le busca fuera de su unidad.

create or replace function app.guardado_quien(p_personal uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record := app.guardado_ambito();
  -- null: entró con su cuenta.
  v_ambito text := (app.sesion()).ambito;
  -- El de su ficha: a quien modera, guardado_ambito le da el servicio anfitrión.
  v_servicio uuid := (select y.servicio_id from public.personal y where y.id = a.personal_id and y.unidad_id = a.unidad_id);
begin
  return (select jsonb_build_object('nombre', p.nombre_completo, 'tu', p.id = a.personal_id)
                 || case when p.servicio_id = v_servicio and coalesce(v_ambito, '') not in ('colegiada', 'proveedor')
                         then jsonb_build_object('tipo', p.tipo, 'grado', r.grado) else '{}' end
            from public.personal p
            left join public.residentes r on r.personal_id = p.id
           where p.id = p_personal and p.unidad_id = a.unidad_id
             and (p.servicio_id = v_servicio or v_ambito is distinct from 'proveedor'));
end $$;

create or replace function app.guardado_ultimo_cambio(p_tabla text, p_registro uuid, p_columnas text[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record := app.guardado_ambito();
  v_base text[] := array(select distinct split_part(x, '.', 1) from unnest(p_columnas) x);
  c record;
begin
  for c in
    select b.antes, b.despues, b.ocurrido_en, b.personal_declarado_id, b.sesion_id
      from auditoria.cambios b
     where b.tabla = p_tabla and b.registro_id = p_registro and b.unidad_id = a.unidad_id and b.campos && v_base
     order by b.ocurrido_en desc, b.id desc
     limit 200
  loop
    if exists (select from unnest(p_columnas) x
                where split_part(x, '.', 1) = any (coalesce(array(select jsonb_object_keys(c.despues)), '{}'))
                  and c.antes #> string_to_array(x, '.') is distinct from c.despues #> string_to_array(x, '.')) then
      return jsonb_build_object('en', c.ocurrido_en, 'por', app.guardado_quien(coalesce(c.personal_declarado_id,
        (select p.id from public.personal p where p.auth_user_id = c.sesion_id and p.unidad_id = a.unidad_id))));
    end if;
  end loop;
  return jsonb_build_object('por', null, 'en', null);
end $$;

-- Solo cambia de quién se dice el nombre: los del servicio y quien moderaba la colegiada de su hospital en ese momento
-- (nombrado, o el jefe del servicio anfitrión).
create or replace function app.historial_de(tabla text, registro_id uuid)
returns table(id bigint, ocurrido_en timestamptz, operacion character, campos text[], antes jsonb, despues jsonb,
              sesion_id uuid, personal_declarado_id uuid, personal_nombre text, ambito text, navegador text, ip inet)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  t text := case when position('.' in historial_de.tabla) > 0 then historial_de.tabla
                 else 'public.' || historial_de.tabla end;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  return query
    select c.id, c.ocurrido_en, c.operacion, c.campos, c.antes, c.despues, c.sesion_id,
           c.personal_declarado_id, p.nombre_completo, c.ambito, c.navegador, c.ip
      from auditoria.cambios c
      left join public.personal p
        on p.unidad_id = c.unidad_id
       and p.id = coalesce(c.personal_declarado_id, (select y.id from public.personal y where y.auth_user_id = c.sesion_id))
       and (p.servicio_id = c.servicio_id
            or p.tipo = 'jefe' and p.servicio_id = app.anfitrion_de(c.unidad_id)
            or exists (select from public.moderadores_colegiada m
                        where m.personal_id = p.id and m.unidad_id = c.unidad_id and m.desde <= c.ocurrido_en
                          and (m.anulado_en is null or m.anulado_en >= c.ocurrido_en)))
     where c.servicio_id = app.servicio_id()
       and c.tabla = t and c.registro_id = historial_de.registro_id
     order by c.ocurrido_en, c.id;
end $$;
