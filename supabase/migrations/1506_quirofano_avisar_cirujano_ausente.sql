-- 1506 · Al programar o mover la cirugía de un médico ausente, se avisa y sí se deja (pedido 2026-12-30-139;
-- docs/especificacion/quirofano-servicio.md). Ángel, 30-dic: «quiero que sí deje, solamente que avise […] que pues al momento el
-- doctor está de vacaciones y que no tiene suplente. O que se considere conseguir un suplente para esa fecha».
--
--  · app.quirofano_aviso_cirujano: además dice si ya tiene suplente y quién, o que se considere conseguir uno (el suplente que
--    tampoco está ese día no cuenta). El motivo de la
--    ausencia lo lee solo quien ya lo ve en Administrativo: la jefatura de su servicio y el propio médico. Los demás, «no está».
--  · app.programacion_aviso_ausente(programación): el mismo aviso para el cirujano de una cirugía ya puesta.
--  · Avisan también, y antes no: mover de día en «Mi servicio» y en la colegiada, apartar en la colegiada (también en lote) y
--    cambiar de cirujano en la ficha. Mover dentro del mismo día no repite el aviso. Nada se rechaza por esto.
--
-- Varias unidades: la ausencia y el nombre se buscan con el servicio de la programación.

create or replace function app.quirofano_aviso_cirujano(p_servicio uuid, p_cirujano uuid, p_fecha date) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((
    select jsonb_build_array(jsonb_build_object('clave', 'cirujano_ausente', 'texto',
             p.nombre_completo
             || case when not coalesce((app.es_jefe() and app.servicio_id() = p_servicio) or app.personal_declarado() = p.id, false)
                     then ' no está'
                     else case a.tipo when 'vacaciones' then ' está de vacaciones' when 'incapacidad' then ' tiene incapacidad'
                            when 'permiso' then ' tiene permiso' when 'comision' then ' está de comisión'
                            when 'curso' then ' está en un curso' else ' no está' end end
             || ' ese día'
             || case when s.id is not null then '. Su suplente es ' || s.nombre_completo || '.'
                     else ' y no tiene suplente. Considera conseguir uno para esa fecha.' end))
      from public.ausentismos a
      join public.personal p on p.id = a.personal_id and p.servicio_id = a.servicio_id
      left join public.personal s on s.id = a.suplente_id and s.servicio_id = a.servicio_id and s.activo
       and not exists (select from public.ausentismos o where o.servicio_id = p_servicio and o.personal_id = s.id
                          and o.anulado_en is null and p_fecha between o.desde and o.hasta)
     where a.servicio_id = p_servicio and a.personal_id = p_cirujano and a.anulado_en is null
       and p_fecha between a.desde and a.hasta
     order by s.id is null, a.desde, a.id
     limit 1), (
    select jsonb_build_array(jsonb_build_object('clave', 'cirujano_ausente', 'texto',
             p.nombre_completo || ' no suple ese día: elige a otro cirujano.'))
      from public.personal p
     where p.id = p_cirujano and p.servicio_id = p_servicio and not app.opera_ese_dia(p_servicio, p.id, p_fecha)), '[]'::jsonb)
$$;

create function app.programacion_aviso_ausente(p public.programaciones_quirofano) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((
    select app.quirofano_aviso_cirujano(c.servicio_id, coalesce(c.cirujano_id, e.medico_tratante_id), p.fecha)
      from public.cirugias c
      left join public.estancias e on e.id = c.estancia_id and e.servicio_id = c.servicio_id
     where c.id = p.cirugia_id and c.servicio_id = p.servicio_id and c.unidad_id = p.unidad_id), '[]'::jsonb)
$$;
comment on function app.programacion_aviso_ausente(public.programaciones_quirofano) is
  'El aviso de que el cirujano de esa cirugía no está ese día, con su suplente si ya tiene (1506). Vacío si sí está.';
revoke all on function app.programacion_aviso_ausente(public.programaciones_quirofano) from public, anon, authenticated, service_role;

do $$
declare
  f record;
  d text;
  n text;
begin
  for f in select * from (values
    ('app.fn_ms_mover', '  v_avisos := v_avisos || app.quirofano_cambio_de_dia(p, antes.fecha);',
     '  v_avisos := v_avisos || app.quirofano_cambio_de_dia(p, antes.fecha)
    || case when p.fecha <> antes.fecha then app.programacion_aviso_ausente(p) else ''[]''::jsonb end;  -- 1506'),
    ('app.mesa_mover_interno', '  v_avisos := v_avisos || app.quirofano_cambio_de_dia(p, antes.fecha);',
     '  v_avisos := v_avisos || app.quirofano_cambio_de_dia(p, antes.fecha)
    || case when p.fecha <> antes.fecha then app.programacion_aviso_ausente(p) else ''[]''::jsonb end;  -- 1506'),
    ('app.mesa_apartar_interno', '  return app.mesa_respuesta(p, v_avisos) || jsonb_build_object(''repetido'', false, ''cambio'', true,',
     '  v_avisos := v_avisos || app.programacion_aviso_ausente(p);  -- 1506
  return app.mesa_respuesta(p, v_avisos) || jsonb_build_object(''repetido'', false, ''cambio'', true,'),
    ('app.fn_ms_datos', 'return app.guardado_listo(p_clave, app.ms_respuesta(p, ''[]''::jsonb, false));',
     'return app.guardado_listo(p_clave, app.ms_respuesta(p,
    case when ''cirujano'' = any (v_toca) then app.programacion_aviso_ausente(p) else ''[]''::jsonb end, false));  -- 1506')
  ) x (funcion, antes, despues) loop
    select pg_get_functiondef(f.funcion::regproc) into d;
    n := replace(d, f.antes, f.despues);
    if n = d then raise exception '1506: % cambió', f.funcion; end if;
    execute n;
  end loop;
end $$;
