-- 1293 · Material: quién puede cambiar un pedido (antes solo lo decidía cada pantalla).
-- Origen: Ángel, 23-dic, transmitido por la sesión de Piso (docs/especificacion/origen/material-de-osteosintesis.md):
-- «Cuando el paciente esté en piso sin fecha, el pedido del material se puede modificar. Pero una vez que el
-- jefe ya le haya asignado fecha quirúrgica, eso solo será intercambiable por parte de jefatura.» Y, directo:
-- ya enviada una solicitud de consulta externa, su material solo lo cambia la jefatura.
--
--  · app.material_motivo_no_cambia(p_servicio, c, e, m) → por qué quien mira no puede pedir ni cambiar
--    (nulo = sí puede). El jefe y su suplente vigente, siempre que siga abierto. Los demás del servicio:
--      – internado sin fecha: piden y cambian, aunque ya esté confirmado (lo que cambia vuelve a «Solicitado»);
--      – internado con fecha y material ya pedido (también si solo fue el vale escrito): 'con_fecha';
--      – internado con fecha y sin pedido: el primero lo hace cualquiera, como hasta hoy;
--      – consulta externa y urgencia: el primer pedido (o completar el que quedó escrito al enviarla), como
--        hasta hoy; después, 'externa' o 'urgencia'.
--    'cerrado': egresó o su cirugía ya no está viva. 'sin_nombre': el equipo no tiene a quién anotárselo.
--    «Con fecha» = su cirugía ocupa un lugar en el quirófano; si se le quita, vuelve a poder cambiarse.
--  · app.fn_pedir_material (1291; misma firma y mismo resultado): lo exige. P0001 con pista 'solo_jefatura'.
--    Toma bloqueadas la estancia y su cirugía viva antes de mirar la fecha, las mismas filas que toma quien
--    programa: asignar fecha y cambiar a la vez van una después de la otra. Repetir la misma clave sigue
--    contestando igual, aunque ya tenga fecha.
--  · app.pedido_material: agrega `puede_cambiar` y `motivo_no_cambia`, para que la pantalla no lo calcule.
--
-- Varias unidades: sin tablas nuevas; el servicio es el de la sesión y todo se busca dentro de él.

create or replace function app.material_motivo_no_cambia(p_servicio uuid, c public.cirugias, e public.estancias,
                                                         m public.solicitudes_material)
returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_del_panel boolean;
begin
  if (case when c.id is not null then c.estado not in ('en_cola', 'programada', 'suspendida')
           else e.egreso_en is not null end) then
    return 'cerrado';
  end if;
  if app.personal_actual() is null then
    return 'sin_nombre';
  end if;
  if coalesce(app.es_jefe(), false) then
    return null;
  end if;
  v_del_panel := m.id is not null and (app.material_pedido_de(m.id, p_servicio)).id is not null;
  if c.origen = 'urgencia' then
    return case when v_del_panel then 'urgencia' end;
  end if;
  if e.id is null or e.egreso_en is not null then
    return case when v_del_panel then 'externa' end;
  end if;
  if app.material_estado_de(c, e, m) in ('solicitado', 'confirmado', 'sin_existencia')
     and exists (select from public.programaciones_quirofano p
                  where p.cirugia_id = c.id and p.servicio_id = p_servicio and p.liberada_en is null) then
    return 'con_fecha';
  end if;
  return null;
end $$;
revoke all on function app.material_motivo_no_cambia(uuid, public.cirugias, public.estancias, public.solicitudes_material)
  from public, anon, authenticated, service_role;

do $$
declare
  f regprocedure;
  def text;
  x record;
begin
  for x in select * from (values
    -- La estancia y su cirugía viva, antes de leer nada.
    ('app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid)',
     $v$x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;$v$,
     $v$x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  perform 1 from public.cirugias x
    where p_estancia is not null and x.estancia_id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad
      and x.estado in ('en_cola', 'programada', 'suspendida')
    order by x.creado_en, x.id for update;$v$),
    ('app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid)',
     $v$raise exception 'Este paciente ya egresó' using errcode = 'P0001', hint = 'estado';
  end if;$v$,
     $v$raise exception 'Este paciente ya egresó' using errcode = 'P0001', hint = 'estado';
  end if;
  -- 1293: quién puede cambiarlo.
  case app.material_motivo_no_cambia(v_servicio, d.c, d.e, d.m)
    when 'con_fecha' then
      raise exception 'Ya tiene fecha quirúrgica: el material solo lo cambia la jefatura' using errcode = 'P0001', hint = 'solo_jefatura';
    when 'externa' then
      raise exception 'La solicitud ya se envió: el material solo lo cambia la jefatura' using errcode = 'P0001', hint = 'solo_jefatura';
    when 'urgencia' then
      raise exception 'El material de esta urgencia ya se pidió: solo lo cambia la jefatura' using errcode = 'P0001', hint = 'solo_jefatura';
    else null;
  end case;$v$),
    ('app.pedido_material(uuid, uuid)',
     $v$    -- Se puede cambiar mientras la cirugía siga viva.$v$,
     $v$    -- 1293: si quien mira puede pedirlo o cambiarlo, y si no, por qué.
    'puede_cambiar', app.material_motivo_no_cambia(v_servicio, d.c, d.e, m) is null,
    'motivo_no_cambia', app.material_motivo_no_cambia(v_servicio, d.c, d.e, m),
    -- Se puede cambiar mientras la cirugía siga viva.$v$)) t (funcion, viejo, nuevo)
  loop
    f := x.funcion::regprocedure;
    def := pg_get_functiondef(f);
    if (length(def) - length(replace(def, x.viejo, ''))) / length(x.viejo) <> 1 then
      raise exception '% cambió: revisa 1293', x.funcion;
    end if;
    execute replace(def, x.viejo, x.nuevo);
  end loop;
end $$;
comment on function app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid) is
  'Pide o cambia el material de una cirugía o de un paciente de Piso con hasta tres opciones (1284). Con fecha, o ya enviada la externa o la urgencia, solo lo cambia la jefatura (1293). Nadie elige proveedor. Las opciones que no cambian conservan su respuesta. Idempotente por clave.';
