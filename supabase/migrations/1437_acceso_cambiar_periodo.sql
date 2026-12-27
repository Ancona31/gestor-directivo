-- 1437 · Acceso: la ficha cambia el periodo completo de la rotación (primer y último día), o regresa al residente a planta.
-- Origen: PEDIDO 2026-12-27-120, cuarta vuelta aprobada por Ángel el 27-dic; docs/estado/modulos/acceso.md.
--
-- · fn_cambiar_periodo compara y guarda los tres datos juntos: rotante, primer día y último día. fn_cambiar_rotacion queda
--   para las pantallas que solo enseñan el último día.
-- · Su primer día nuevo no se encima con una rotación anterior, ni lo deja fuera de una guardia: la suya de hoy o las que suple.
-- · Quien ya terminó no cambia sus fechas: vuelve con fn_reactivar_rotacion, que guarda su periodo anterior.
-- · suple_ese_dia: suplir cuenta como estar de guardia solo si ese día de verdad falta alguien y él está, como en la agenda. Si
--   dan de baja a quien falta cuando esa guardia ya empezó, quien lo suple la termina y la entrega.
-- · Si todavía no entra a su guardia, la guardia lo espera a su primer día. Quien ya está en una no puede empezar después de hoy.
--
-- Varias unidades: el servicio sale de la sesión; el día, del reloj de su hospital.
-- ¿Ese día suple a alguien? En plpgsql y sin cobertura_personas: corre en las lecturas de quien entrega.
create function app.suple_ese_dia(p_servicio uuid, p_persona uuid, p_dia date) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return exists (select from public.suplencias_guardia s
                  where s.servicio_id = p_servicio and s.dia = p_dia and s.residente_id = p_persona)
     and not exists (select from public.ausentismos x
                      where x.personal_id = p_persona and x.servicio_id = p_servicio and x.anulado_en is null
                        and p_dia between x.desde and x.hasta)
     and exists (select from app.guardia_del_dia(p_servicio, p_dia) d
                   join public.guardia_asignaciones a on a.guardia_id = d.guardia_id and a.servicio_id = p_servicio
                    and a.anulado_en is null and a.desde <= p_dia and (a.hasta is null or a.hasta >= p_dia)
                   join public.personal p on p.id = a.residente_id and p.servicio_id = p_servicio
                   join public.residentes r on r.personal_id = p.id and r.servicio_id = p_servicio
                    and (r.fin_rotacion is null or r.fin_rotacion >= p_dia)
                   join public.ausentismos x on x.personal_id = p.id and x.servicio_id = p_servicio and x.anulado_en is null
                    and p_dia between x.desde and x.hasta and p_dia <> all (x.cubre_dias)
                  -- Activo, o dado de baja con esa guardia ya empezada.
                  where p.activo or app.dia_de_guardia_de(p_servicio,
                          (select max(b.ocurrido_en) from auditoria.cambios b
                            where b.tabla = 'public.personal' and b.registro_id = p.id and b.servicio_id = p_servicio
                              and b.campos && '{activo}')) >= p_dia);
end $$;
revoke all on function app.suple_ese_dia(uuid, uuid, date) from public, anon, authenticated, service_role;

create function app.fn_cambiar_periodo(p_residente uuid, p_rotante boolean, p_inicio date, p_fin date,
                                       p_visto jsonb default null, p_clave uuid default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_columnas constant jsonb := '{"rotacion": ["rotante", "inicio_rotacion", "fin_rotacion"]}';
  v_nuevo jsonb := jsonb_build_object('rotacion', jsonb_build_object(
    'rotante', coalesce(p_rotante, false), 'inicio', p_inicio, 'fin', p_fin));
  v_ahora jsonb;
  v_previo jsonb;
  v_hoy date := app.hoy_del_servicio(j.servicio_id);
  v_dia date := app.dia_de_guardia_de(j.servicio_id, now());
  r public.residentes;
  g public.guardia_asignaciones;
begin
  v_previo := app.guardado_repetido(p_clave, 'cambiar_periodo', jsonb_build_object(
    'residente', p_residente, 'nuevo', v_nuevo, 'visto', p_visto));
  select * into r from public.residentes x
   where x.personal_id = p_residente and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     for no key update;
  if not found or not exists (select from public.personal p
                               where p.id = p_residente and p.servicio_id = j.servicio_id and p.activo) then
    raise exception 'Ese residente no está activo en el servicio' using errcode = 'P0002';
  end if;
  v_ahora := app.rotacion_como_esta(r) - 'guardia';
  if v_previo is not null then
    perform app.revisar_repetido('public.residentes', p_residente, v_ahora, v_nuevo, v_columnas);
    return v_previo;
  end if;
  if app.revisar_guardado('acceso', 'public.residentes', p_residente, p_visto, v_ahora, v_nuevo, v_columnas) = 'igual' then
    return app.guardado_listo(p_clave, v_ahora -> 'rotacion' || '{"igual": true}');
  end if;
  if r.fin_rotacion < v_hoy then
    raise exception 'Su rotación ya terminó' using errcode = '22023', hint = 'ya_termino';
  end if;
  if (not coalesce(p_rotante, false) and (p_inicio is not null or p_fin is not null))
     or (p_inicio is not null and p_fin is null) or p_fin < p_inicio or p_fin < v_hoy then
    raise exception 'El periodo de la rotación no es válido' using errcode = '22023', hint = 'periodo';
  end if;
  -- Solo si cambia: quien ya tenía ese primer día puede mover el último.
  if coalesce(p_rotante, false) and (p_inicio is distinct from r.inicio_rotacion or not r.rotante) then
    -- Sin ninguna fecha no hay nada que encimar: así vuelve, al deshacer, quien no las tenía.
    if (p_inicio is not null or p_fin is not null) and exists (
      select from public.rotaciones_residente x
       where x.residente_id = p_residente and x.servicio_id = j.servicio_id and x.anulado_en is null
         and x.fin >= coalesce(p_inicio, '-infinity')) then
      raise exception 'Se encima con una rotación anterior' using errcode = '22023', hint = 'encimada';
    end if;
    if p_inicio > v_hoy and exists (select from public.guardia_asignaciones a
                                     where a.residente_id = p_residente and a.servicio_id = j.servicio_id and a.anulado_en is null
                                       and a.desde <= v_dia and (a.hasta is null or a.hasta >= v_dia)) then
      raise exception 'Ya está en una guardia' using errcode = '22023', hint = 'ya_en_guardia';
    end if;
    -- Si ese día ya no falta nadie, no lo espera. La de anoche cuenta hasta que la entrega.
    if p_inicio > v_hoy and exists (
      select from public.suplencias_guardia s
       where s.residente_id = p_residente and s.servicio_id = j.servicio_id and s.dia >= v_dia - 1 and s.dia < p_inicio
         and (s.dia >= v_dia or now() < app.limite_entrega(j.servicio_id, s.dia + 1))
         and app.suple_ese_dia(j.servicio_id, p_residente, s.dia)) then
      raise exception 'Suple una guardia antes de ese día' using errcode = '22023', hint = 'suple_antes';
    end if;
  end if;

  -- La guardia que le espera entra con él: se recorre si empieza después, y se adelanta si lo esperaba a su primer día.
  for g in
    update public.guardia_asignaciones x set anulado_en = now()
     where x.residente_id = p_residente and x.servicio_id = j.servicio_id and x.anulado_en is null and x.desde > v_dia
       and (x.desde < p_inicio or (x.desde = r.inicio_rotacion and x.desde <> greatest(v_dia + 1, p_inicio)))
    returning x.*
  loop
    -- Sin renglón si acababa antes de su primer día.
    insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde, hasta)
    select g.unidad_id, g.servicio_id, g.residente_id, g.guardia_id, greatest(v_dia + 1, p_inicio), g.hasta
     where g.hasta is null or g.hasta >= greatest(v_dia + 1, p_inicio);
  end loop;
  update public.residentes x set rotante = coalesce(p_rotante, false), inicio_rotacion = p_inicio, fin_rotacion = p_fin
   where x.personal_id = p_residente and x.servicio_id = j.servicio_id;
  return app.guardado_listo(p_clave, v_ahora -> 'rotacion' || '{"igual": false}');
end $$;
comment on function app.fn_cambiar_periodo(uuid, boolean, date, date, jsonb, uuid) is
  'guardado: compara {"rotacion": {"rotante", "inicio", "fin"}} (p_visto); p_clave evita repetirlo. Devuelve lo que había.';
revoke all on function app.fn_cambiar_periodo(uuid, boolean, date, date, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_cambiar_periodo(uuid, boolean, date, date, jsonb, uuid) to authenticated;

-- Igual que en la 1434, salvo la suplencia.
create or replace function app.cierre_de_periodo(p_persona uuid, p_fin date, out cierra_en timestamptz, out de_guardia boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := (select r.servicio_id from public.residentes r where r.personal_id = p_persona);
begin
  if v_servicio is null or p_fin is null then
    return;
  end if;
  -- De guardia: la suya cubre ese día y no está ausente, o ese día suple a alguien que falta.
  de_guardia :=
    exists (select from app.guardia_del_dia(v_servicio, p_fin) d
              join public.guardia_asignaciones a on a.guardia_id = d.guardia_id and a.servicio_id = v_servicio
               and a.residente_id = p_persona and a.anulado_en is null
               and a.desde <= p_fin and (a.hasta is null or a.hasta >= p_fin)
             where not exists (select from public.ausentismos x
                                where x.personal_id = p_persona and x.servicio_id = v_servicio and x.anulado_en is null
                                  and p_fin between x.desde and x.hasta and p_fin <> all (x.cubre_dias)))
    or app.suple_ese_dia(v_servicio, p_persona, p_fin);
  cierra_en := case when de_guardia then app.limite_entrega(v_servicio, p_fin + 1)
                    else (p_fin + 1)::timestamp at time zone coalesce(app.zona_horaria_servicio(v_servicio), 'UTC') end;
end $$;
