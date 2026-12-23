-- 0967 · Piso: el ingreso «Posquirúrgico · cirugía de urgencia sin programar» registra su cirugía
-- (docs/especificacion/quirofano.md, «Pendiente por construir, anotado el 12-dic (ingreso
-- posquirúrgico de urgencia)»).
--
-- «Evidentemente es un ingreso, pero también debe contar como cirugía. Y al momento de entregar la
-- guardia, eso debe aparecer como que fue un ingreso y debe contar como cirugía. Y debe registrarse
-- como posoperados.» (Ángel, 12-dic)
--
-- Hasta hoy ese ingreso creaba la estancia (app.fn_ingresar_paciente, 0440) con el cirujano como
-- tratante, pero ninguna cirugía. Ahora, justo después del ingreso, Piso llama:
--
--   app.fn_urgencia_del_ingreso(estancia, datos, clave) → {cirugia_id, ligada, repetido, folio, guardia}
--
-- · Si Quirófano ya registró la urgencia de ese paciente (abierta y sin internamiento: se pidió en
--   «Solicitar cirugía de urgencia» antes de subir a piso), se LIGA con app.fn_ligar_cirugia (0951):
--   no se captura dos veces.
-- · Si no, se REGISTRA con app.fn_solicitar_urgencia (0950) con el paciente del censo (su estancia):
--   diagnóstico, cirugía (CIE-9), motivo y cirujano vienen del embudo de ingreso; la hora de entrada
--   es la que se diga o, por omisión, la del ingreso, y con ella la guardia en que cuenta (07:00 a
--   07:00 de la unidad). Queda como cualquier urgencia: en las urgencias de la guardia, en «sin
--   cierre registrado» pasado su tope y con su pendiente prioritario «Cerrar la cirugía» (0953)
--   para capturar en qué concluyó con el formulario de cierre de Quirófano.
-- · La estancia ya entra «En evolución · Vigilancia posquirúrgica» (vía posquirúrgica, 0440): con la
--   cirugía de urgencia ligada (`cirugias.estancia_id`, `origen = 'urgencia'`) queda como posoperado
--   para cualquier consulta. Contarla en la entrega de guardia y en los conteos del día es de otra
--   pieza (no se toca aquí).
-- · Repetir (reintento, doble toque) devuelve la misma cirugía: por la clave y porque la estancia ya
--   tiene su urgencia.
--
-- Solo se llaman funciones de Quirófano; ninguna se redefine. Varias unidades: la estancia se busca
-- con el servicio y la unidad de la sesión (primera línea); nada viene del cliente salvo ids que se
-- comprueban dentro del servicio.

create or replace function app.fn_urgencia_del_ingreso(p_estancia uuid, p_datos jsonb, p_clave uuid)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  e public.estancias;
  c public.cirugias;
  u public.cirugia_urgencias;
  v_datos jsonb := coalesce(p_datos, '{}'::jsonb);
  v_ligada boolean := false;
  v_repetido boolean := false;
  v_cirugia uuid;
begin
  if p_clave is null then
    raise exception 'Falta la clave del envío' using errcode = '22023';
  end if;
  select * into e from public.estancias x
   where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad
     and x.egreso_en is null and x.invalidada_en is null
     for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.via_ingreso <> 'posquirurgico' then
    raise exception 'Solo el ingreso posquirúrgico registra aquí su cirugía de urgencia' using errcode = 'P0001';
  end if;

  -- Ya tiene su urgencia (reintento u otro toque): la misma.
  select c2.* into c from public.cirugias c2
    join public.cirugia_urgencias u2 on u2.cirugia_id = c2.id and u2.servicio_id = c2.servicio_id
   where c2.estancia_id = e.id and c2.servicio_id = v_servicio and c2.unidad_id = v_unidad
   order by u2.entrada_en desc, c2.id
   limit 1;
  if c.id is not null then
    v_repetido := true;
  else
    -- Quirófano ya la registró: la urgencia abierta del mismo paciente, sin internamiento, se liga.
    select c2.* into c from public.cirugias c2
      join public.cirugia_urgencias u2 on u2.cirugia_id = c2.id and u2.servicio_id = c2.servicio_id
     where c2.paciente_id = e.paciente_id and c2.servicio_id = v_servicio and c2.unidad_id = v_unidad
       and c2.origen = 'urgencia' and c2.estado = 'programada' and c2.estancia_id is null
     order by u2.entrada_en desc, c2.id
     limit 1;
    if c.id is not null then
      perform app.fn_ligar_cirugia(e.id, c.id, null);
      v_ligada := true;
    else
      -- Se registra como cualquier urgencia, con el paciente del censo. La hora de entrada: la que
      -- se diga o, por omisión, la del ingreso (nunca futura).
      if nullif(v_datos ->> 'entrada_en', '') is null and nullif(v_datos ->> 'entrada_local', '') is null then
        v_datos := v_datos || jsonb_build_object('entrada_en', least(e.ingreso_en, now()));
      end if;
      v_cirugia := app.fn_solicitar_urgencia(jsonb_build_object('estancia_id', e.id), v_datos, p_clave);
      select * into c from public.cirugias x where x.id = v_cirugia and x.servicio_id = v_servicio;
      -- La misma clave de un intento anterior devuelve su cirugía: es repetido.
      v_repetido := c.estancia_id is distinct from e.id;
      if v_repetido then
        raise exception 'Esa clave ya se usó para otra urgencia' using errcode = '22023';
      end if;
    end if;
  end if;
  select * into u from public.cirugia_urgencias x where x.cirugia_id = c.id and x.servicio_id = v_servicio;
  return jsonb_build_object('cirugia_id', c.id, 'estancia_id', e.id, 'ligada', v_ligada, 'repetido', v_repetido,
                            'folio', u.folio_texto, 'guardia', u.guardia, 'entrada_en', u.entrada_en,
                            'estado', c.estado);
end $$;
revoke all on function app.fn_urgencia_del_ingreso(uuid, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_urgencia_del_ingreso(uuid, jsonb, uuid) to authenticated;
