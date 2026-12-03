-- 0450 · Recomendaciones que se ven (entrega 1 de docs/propuestas/flujo-valoraciones-preoperatorias.md
-- §10; respuestas de Ángel en docs/decisiones/2026-12-03-flujo-valoraciones-y-reingreso.md; origen en
-- docs/especificacion/origen/valoraciones-preoperatorias.md).
--
-- «Programar con recomendaciones» es un paciente APTO y listo con indicaciones menores escritas a
-- mano (antihipertensivo la mañana de la cirugía, medias compresivas, 2 paquetes globulares). Las
-- recomendaciones son SIEMPRE texto libre (nunca catálogo) y no bloquean nada.
--
-- 1. El valor de la base se llama como se dice: 'condicionada' → 'apto_con_recomendaciones'. La
--    palabra «condicionado» ya no nombra nada (lo que se llamaba así en «Programar» era protocolo
--    incompleto; 0451). Solo app.avisos_de usaba el literal: se reescribe aquí.
-- 2. Datos que ya existen (staging, solo ficticios):
--    · «Apto» con comentario VIGENTE: el comentario se pedía como «¿Alguna recomendación?», así que
--      es un apto con recomendaciones. Lo capturado no se edita (app.censo_fila_fija): la fila se
--      anula («Reclasificada (0450)…») y se captura de nuevo como «Apto con recomendaciones» con
--      el mismo día, riesgo, texto, autor y hora de captura. Las no vigentes quedan como historia.
--    · «Apto con recomendaciones» sin texto: se queda; la ficha dice «sin texto capturado» y ofrece
--      escribirlo (app.fn_corregir_recomendaciones).
-- 3. Reglas nuevas (las dos restricciones son NOT VALID por lo de arriba: valen para toda fila
--    nueva y para toda fila que cambie, salvo al anularse):
--    · «Apto con recomendaciones» exige el texto; «Apto» va sin texto (sin indicaciones).
--    · El texto cabe en 500 letras (antes se recortaba en silencio a 300).
--    · La clave de idempotencia es por servicio (antes, global).
-- 4. app.fn_capturar_valoracion (misma firma): toma el servicio de la sesión primero, valida lo de
--    arriba, la fecha sale de la zona de la unidad (app.fecha_local) y busca la clave en el servicio.
--    Sigue cerrando el pendiente de la valoración con cualquier resultado: el «no apto» que no se
--    suelta es la entrega 3.
-- 5. app.fn_deshacer_valoracion: «Deshacer» del aviso (10 min, quien la capturó o el jefe). Anula
--    con el motivo «Se deshizo» y reabre el pendiente como app.fn_anular_valoracion. Con él,
--    «Apto» se guarda en un toque. La entrega 3 lo extiende a los pendientes que nazcan del no apto.
-- 6. app.fn_corregir_recomendaciones: «Editar recomendaciones» de la ficha. La versión anterior no
--    se borra: se anula («Recomendaciones corregidas») y la nueva queda vigente con el mismo día.
--
-- El servicio sale SIEMPRE de la sesión (app.exigir_captura); los ids se buscan dentro de él.

-- ── 1. Nombre del valor ───────────────────────────────────────────────────────
alter type public.resultado_valoracion rename value 'condicionada' to 'apto_con_recomendaciones';

-- ── 2. Datos que ya existen ───────────────────────────────────────────────────
with vigentes as (
  select distinct on (v.estancia_id, v.tipo) v.*
    from public.valoraciones v
   where v.anulado_en is null
   order by v.estancia_id, v.tipo, v.fecha desc, v.secuencia desc
), viejas as (
  update public.valoraciones v
     set anulado_en = now(),
         anulado_motivo = 'Reclasificada (0450): «Apto» con comentario es «Apto con recomendaciones»'
    from vigentes g
   where v.id = g.id and g.resultado = 'apto' and nullif(trim(g.nota), '') is not null
  returning v.*
)
insert into public.valoraciones (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha, riesgo, nota,
                                 capturado_por, creado_en)
select unidad_id, servicio_id, estancia_id, tipo, 'apto_con_recomendaciones', fecha, riesgo, trim(nota),
       capturado_por, creado_en
  from viejas
 order by creado_en, id;

-- ── 3. Reglas ─────────────────────────────────────────────────────────────────
alter table public.valoraciones drop constraint valoraciones_nota_check;
alter table public.valoraciones add constraint valoraciones_nota_check check (length(nota) <= 500);
alter table public.valoraciones add constraint valoraciones_recomendaciones_escritas
  check (anulado_en is not null or resultado <> 'apto_con_recomendaciones' or nullif(trim(nota), '') is not null)
  not valid;
alter table public.valoraciones add constraint valoraciones_apto_sin_indicaciones
  check (anulado_en is not null or resultado <> 'apto' or nota is null)
  not valid;
alter table public.valoraciones drop constraint valoraciones_clave_idempotencia_key;
alter table public.valoraciones add constraint valoraciones_clave_idempotencia_key
  unique (servicio_id, clave_idempotencia);

-- ── 4. Capturar ───────────────────────────────────────────────────────────────
create or replace function app.fn_capturar_valoracion(
  p_estancia uuid, p_tipo public.tipo_valoracion, p_resultado public.resultado_valoracion,
  p_fecha date default null, p_riesgo text default null, p_nota text default null,
  p_clave_idempotencia uuid default null)
returns public.valoraciones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v public.valoraciones;
  v_hoy date := app.fecha_local(now(), app.zona_horaria_servicio(v_servicio));
  v_fecha date := coalesce(p_fecha, v_hoy);
  v_nota text := nullif(trim(p_nota), '');
begin
  if p_tipo is null or p_resultado is null then
    raise exception 'Faltan el tipo y el resultado de la valoración' using errcode = '22023';
  end if;
  if v_fecha > v_hoy then
    raise exception 'La fecha de la valoración no puede ser futura' using errcode = '22023';
  end if;
  if p_resultado = 'apto_con_recomendaciones' and v_nota is null then
    raise exception 'Escribe las recomendaciones como vienen en la nota' using errcode = '22023';
  end if;
  if p_resultado = 'apto' and v_nota is not null then
    raise exception '«Apto» va sin indicaciones; si dejó alguna, es «Apto con recomendaciones»'
      using errcode = '22023';
  end if;
  if length(v_nota) > 500 then
    raise exception 'El texto cabe en 500 letras' using errcode = '22023';
  end if;
  if p_clave_idempotencia is not null then
    select * into v from public.valoraciones
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
    if found then
      if v.estancia_id <> e.id then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return v;
    end if;
  end if;
  insert into public.valoraciones
    (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha, riesgo, nota, clave_idempotencia, capturado_por)
  values (e.unidad_id, e.servicio_id, e.id, p_tipo, p_resultado, v_fecha,
          left(nullif(trim(p_riesgo), ''), 60), v_nota, p_clave_idempotencia, app.personal_actual())
  returning * into v;
  perform app.censo_cerrar_pendientes(e.id, array[p_tipo::text::public.tipo_pendiente], 'resuelto',
    'Valoración capturada: ' || case p_resultado when 'apto' then 'apto'
                                                 when 'apto_con_recomendaciones' then 'apto con recomendaciones'
                                                 else 'no apto' end);
  perform app.recalcular_estado(e.id);
  return v;
end $$;

-- ── 5. Deshacer (10 min, quien la capturó o el jefe) ──────────────────────────
create or replace function app.fn_deshacer_valoracion(p_valoracion uuid)
returns public.valoraciones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v public.valoraciones;
begin
  select * into v from public.valoraciones where id = p_valoracion and servicio_id = v_servicio;
  if not found then
    raise exception 'Valoración no encontrada' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(v.estancia_id);
  if v.anulado_en is not null then
    return v;
  end if;
  if v.capturado_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien la capturó (o el jefe) puede deshacerla' using errcode = '42501';
  end if;
  if v.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; corrígela desde la ficha' using errcode = 'P0001';
  end if;
  return app.fn_anular_valoracion(v.id, 'Se deshizo');
end $$;
revoke all on function app.fn_deshacer_valoracion(uuid) from public;
grant execute on function app.fn_deshacer_valoracion(uuid) to authenticated;

-- ── 6. Editar recomendaciones (sin pisar la versión anterior) ─────────────────
create or replace function app.fn_corregir_recomendaciones(p_valoracion uuid, p_texto text,
                                                           p_clave_idempotencia uuid default null)
returns public.valoraciones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v public.valoraciones;
  n public.valoraciones;
  v_texto text := nullif(trim(p_texto), '');
begin
  if v_texto is null then
    raise exception 'Escribe las recomendaciones como vienen en la nota' using errcode = '22023';
  end if;
  if length(v_texto) > 500 then
    raise exception 'El texto cabe en 500 letras' using errcode = '22023';
  end if;
  select * into v from public.valoraciones where id = p_valoracion and servicio_id = v_servicio;
  if not found then
    raise exception 'Valoración no encontrada' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(v.estancia_id);
  if p_clave_idempotencia is not null then
    select * into n from public.valoraciones
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
    if found then
      if n.estancia_id <> v.estancia_id then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return n;
    end if;
  end if;
  if v.anulado_en is not null
     or (app.censo_valoracion_vigente(v.estancia_id, v.tipo) ->> 'valoracion_id')::uuid is distinct from v.id then
    raise exception 'Esa valoración ya cambió; vuelve a cargar la ficha' using errcode = '40001',
      hint = 'conflicto_version';
  end if;
  if v.resultado <> 'apto_con_recomendaciones' then
    raise exception 'Solo «Apto con recomendaciones» lleva recomendaciones' using errcode = '22023';
  end if;
  if v.nota is not distinct from v_texto then
    return v;
  end if;
  insert into public.valoraciones
    (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha, riesgo, nota, clave_idempotencia, capturado_por)
  values (v.unidad_id, v.servicio_id, v.estancia_id, v.tipo, v.resultado, v.fecha, v.riesgo, v_texto,
          p_clave_idempotencia, app.personal_actual())
  returning * into n;
  update public.valoraciones set anulado_en = now(), anulado_motivo = 'Recomendaciones corregidas'
   where id = v.id;
  return n;
end $$;
revoke all on function app.fn_corregir_recomendaciones(uuid, text, uuid) from public;
grant execute on function app.fn_corregir_recomendaciones(uuid, text, uuid) to authenticated;

-- ── 7. Avisos para la programación (lo que viaja con el paciente) ─────────────
-- Hb baja y, por valoración: con recomendaciones → «VPO con recomendaciones: <texto>» (o «sin texto
-- capturado»); no apto → «VPO no apto: <motivo>». El «Apto» ya no lleva texto. Misma firma: la
-- llaman app.avisos_programacion y app.censo_filas.
create or replace function app.avisos_de(cfg jsonb, labs jsonb, p_vpo jsonb, p_vpa jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  hb numeric := (labs #>> '{hb,valor}')::numeric;
  avisos jsonb := '[]'::jsonb;
  v jsonb;
  t text;
  c text;
begin
  if hb is not null and hb < (cfg ->> 'hb_baja')::numeric then
    avisos := avisos || to_jsonb(format(
      'La última hemoglobina registrada es menor de %s. Actualice el dato; riesgo alto de suspensión.', cfg ->> 'hb_baja'));
  end if;
  foreach t in array array['vpo', 'vpa'] loop
    v := case t when 'vpo' then p_vpo else p_vpa end;
    c := nullif(trim(v ->> 'nota'), '');
    if v ->> 'resultado' = 'apto_con_recomendaciones' then
      avisos := avisos || to_jsonb(upper(t) || ' con recomendaciones: ' || coalesce(c, 'sin texto capturado'));
    elsif v ->> 'resultado' = 'no_apto' then
      avisos := avisos || to_jsonb(upper(t) || ' no apto' || coalesce(': ' || c, ''));
    end if;
  end loop;
  return avisos;
end $$;
