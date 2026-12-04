-- 0565 · Pendientes con categoría y la interconsulta con su servicio (u2; Ángel, 4 dic;
-- docs/especificacion/origen/pendientes-con-categoria.md).
--
-- Ángel: «debe agregarse a qué servicio se está solicitando […] la interconsulta debe preguntar así:
-- dentro de la unidad → 4-30-200; fuera de la unidad → 4-30-8». Y: «si el jefe desea poner
-- “Solicitar PCR de tuberculosis”, para que salga con dicho nombre debe poder asignar la categoría
-- del pendiente: laboratorio, interconsulta, estudio de imagen…».
--
-- Ningún tipo nuevo: cada pedido usa el tipo que ya tiene su ciclo, su formato y su clase en el modo
-- pendientes (lab_especial, rx_control, interconsulta, otra_unidad; «Pendiente simple» = otro). Lo
-- propio va en pendientes.datos, escrito UNA vez al nacer (la fila no se toca después):
--   · servicio, ambito ('dentro'|'fuera') y formato: la interconsulta. El formato lo pone la base
--     según el ámbito (fuera → 'referencia', 4-30-8; dentro → 'servicios', 4-30-200) y es la hoja que
--     cumple el primer tiempo (app.formato_de_primer_tiempo, 0540);
--   · escrito (true): su texto es su nombre;
--   · paquetes (1–10) y tipo_sangre: los donadores (0566).
--
--  1. app.formatos_de_pendiente: la interconsulta también se pide con la 4-30-8.
--  2. app.pendiente_datos_pedido (antes de insertar): valida y completa esas llaves; lo mal formado se
--     rechaza (22023). Lo que no las trae (todo lo de antes, el hilo de valoración) no cambia.
--  3. app.fn_pedir_pendiente (médico de base, 0352) y app.fn_pendiente_prioritario_crear (jefe,
--     0380) ganan `p_datos` al final (por omisión '{}': las llamadas de antes siguen igual). Quitan la
--     llave «solicitado_por» de lo que llega, como app.fn_crear_pendiente.
--  4. app.fn_decidir_pendiente: el «Pendiente simple» (otro) se cierra con o sin nota (antes exigía
--     nota o foto, 0401 decisión 2).
-- Servicio y persona de la sesión en la primera línea de cada función; nada de unidad ni servicio
-- llega del cliente.

-- ── 1. Formatos de cada pendiente ──────────────────────────────────────────────
create or replace function app.formatos_de_pendiente(t public.tipo_pendiente) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case t::text
    when 'labs_prequirurgicos' then array['estudios']
    when 'actualizar_labs' then array['estudios']
    when 'tomar_tsh' then array['estudios']
    when 'hb_posquirurgica' then array['estudios']
    when 'lab_especial' then array['estudios']
    when 'rx_lesion' then array['estudios']
    when 'rx_torax' then array['estudios']
    when 'rx_control' then array['estudios']
    when 'vpo' then array['servicios']
    when 'vpa' then array['servicios']
    when 'ecg' then array['servicios']
    when 'interconsulta' then array['servicios', 'referencia']
    when 'a_cargo_otro_servicio' then array['servicios']
    when 'otro' then array['servicios', 'referencia']
    when 'envio_tercer_nivel' then array['referencia']
    when 'otra_unidad' then array['referencia']
    when 'estudio_gabinete' then array['servicios', 'referencia']
    when 'donadores' then array['transfusion']
    when 'transfundir' then array['transfusion']
    when 'hoja_quirurgica' then array['hoja_quirurgica']
    when 'consentimiento' then array['consentimiento']
    when 'material_osteosintesis' then array['material']
    when 'programar_cirugia' then array['hoja_quirurgica', 'consentimiento', 'material', 'transfusion']
    else '{}'::text[] end
$$;

-- ── 2. Los datos del pedido ────────────────────────────────────────────────────
create or replace function app.pendiente_datos_pedido() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio text;
  v_ambito text;
  v_n numeric;
begin
  if jsonb_typeof(new.datos) <> 'object' then
    return new;
  end if;
  -- Interconsulta con su servicio y su ámbito (rápida o escrita).
  -- («servicio» sin ámbito es lo que ya escribía el hilo de valoración, 0468: no cambia.)
  if new.datos ? 'ambito' then
    if new.tipo <> 'interconsulta' then
      raise exception 'Solo la interconsulta lleva servicio y ámbito' using errcode = '22023';
    end if;
    v_ambito := new.datos ->> 'ambito';
    v_servicio := left(nullif(regexp_replace(trim(coalesce(new.datos ->> 'servicio', '')), '\s+', ' ', 'g'), ''), 120);
    if v_ambito is null or v_ambito not in ('dentro', 'fuera') then
      raise exception 'Elige si es dentro o fuera de la unidad' using errcode = '22023';
    end if;
    if v_servicio is null then
      raise exception 'Elige a qué servicio' using errcode = '22023';
    end if;
    if new.descripcion is null then
      raise exception 'La interconsulta lleva su texto' using errcode = '22023';
    end if;
    new.datos := new.datos || jsonb_build_object(
      'servicio', v_servicio, 'ambito', v_ambito,
      'formato', case v_ambito when 'fuera' then 'referencia' else 'servicios' end);
  end if;
  -- Escrito a mano con su categoría: el texto es su nombre.
  if new.datos ? 'escrito' then
    if new.datos -> 'escrito' is distinct from 'true'::jsonb then
      raise exception 'Marca de pendiente escrito inválida' using errcode = '22023';
    end if;
    if new.tipo not in ('otro', 'lab_especial', 'rx_control', 'interconsulta', 'otra_unidad') then
      raise exception 'Esa categoría no existe' using errcode = '22023';
    end if;
    if new.descripcion is null then
      raise exception 'Escribe el pendiente' using errcode = '22023';
    end if;
    if new.tipo = 'interconsulta' and not new.datos ? 'ambito' then
      raise exception 'Elige a qué servicio' using errcode = '22023';
    end if;
  end if;
  -- Donadores: cuántos paquetes y, si se dijo, el tipo de sangre (0566).
  if new.datos ? 'paquetes' or new.datos ? 'tipo_sangre' then
    if new.tipo <> 'donadores' then
      raise exception 'Solo los donadores llevan paquetes' using errcode = '22023';
    end if;
    if jsonb_typeof(new.datos -> 'paquetes') is distinct from 'number' then
      raise exception 'Elige cuántos paquetes' using errcode = '22023';
    end if;
    v_n := (new.datos ->> 'paquetes')::numeric;
    if v_n <> trunc(v_n) or v_n < 1 or v_n > 10 then
      raise exception 'Elige cuántos paquetes (1 a 10)' using errcode = '22023';
    end if;
    if new.datos ? 'tipo_sangre'
       and not coalesce((new.datos ->> 'tipo_sangre') = any (array['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']), false) then
      raise exception 'Tipo de sangre no válido' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
revoke all on function app.pendiente_datos_pedido() from public, anon, authenticated, service_role;
create trigger datos_pedido before insert on public.pendientes
  for each row execute function app.pendiente_datos_pedido();

-- ── 3. Médico de base y jefe: con datos ────────────────────────────────────────
-- Igual que 0352, más p_datos (sin «solicitado_por»: esa llave la pone solo esta función).
drop function app.fn_pedir_pendiente(uuid, public.tipo_pendiente, text, uuid, uuid);
create function app.fn_pedir_pendiente(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null,
  p_para uuid default null, p_clave uuid default null, p_datos jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo public.personal;
  v_para public.personal;
  v_previa public.pendiente_asignaciones;
  v_asig public.pendiente_asignaciones;
  p public.pendientes;
begin
  select * into v_yo from public.personal x
   where x.id = app.personal_actual() and x.servicio_id = v_servicio and x.activo;
  if v_yo.id is null or v_yo.tipo <> 'medico_base' then
    raise exception 'Solo el médico de base pide pendientes a su nombre' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_datos, '{}'::jsonb)) <> 'object' then
    raise exception 'Datos del pendiente inválidos' using errcode = '22023';
  end if;
  -- Reintento del mismo toque: lo que ya quedó.
  if p_clave is not null then
    select * into v_asig from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.clave_idempotencia = p_clave;
    if v_asig.id is not null then
      return jsonb_build_object('pendiente_id', v_asig.pendiente_id, 'asignada_a', v_asig.asignada_a,
                                'solicitado', true);
    end if;
  end if;
  if p_para is not null then
    select * into v_para from public.personal x
     where x.id = p_para and x.servicio_id = v_servicio and x.activo and x.tipo = 'residente';
    if v_para.id is null then
      raise exception 'Elige un residente activo del servicio' using errcode = '22023';
    end if;
  end if;

  p := app.crear_pendiente_manual(
    p_estancia, p_tipo, p_descripcion,
    (coalesce(p_datos, '{}'::jsonb) - 'solicitado_por')
      || jsonb_build_object('solicitado_por', jsonb_build_object('id', v_yo.id, 'nombre', v_yo.nombre_completo)));

  if v_para.id is not null then
    select * into v_previa from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.pendiente_id = p.id and a.retirada_en is null
       for update;
    if v_previa.id is not null and v_previa.asignada_a = v_para.id then
      v_asig := v_previa;
    else
      if v_previa.id is not null then
        update public.pendiente_asignaciones set retirada_en = now(), retirada_por = v_yo.id
         where id = v_previa.id;
      end if;
      insert into public.pendiente_asignaciones as a
        (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, clave_idempotencia)
      values (p.unidad_id, v_servicio, p.id, p.estancia_id, v_para.id, v_yo.id, p_clave)
      returning * into v_asig;
    end if;
  end if;
  return jsonb_build_object('pendiente_id', p.id, 'asignada_a', v_asig.asignada_a,
                            'solicitado', coalesce(p.datos -> 'solicitado_por' ->> 'id' = v_yo.id::text, false));
end $$;
revoke all on function app.fn_pedir_pendiente(uuid, public.tipo_pendiente, text, uuid, uuid, jsonb)
  from public, anon, service_role;
grant execute on function app.fn_pedir_pendiente(uuid, public.tipo_pendiente, text, uuid, uuid, jsonb)
  to authenticated;

-- Igual que 0380, más p_datos.
drop function app.fn_pendiente_prioritario_crear(uuid, public.tipo_pendiente, text, text, uuid, uuid);
create function app.fn_pendiente_prioritario_crear(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null,
  p_nota text default null, p_para uuid default null, p_clave uuid default null, p_datos jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_prioritarios();
  r public.pendiente_prioridades;
  x public.pendientes;
begin
  if jsonb_typeof(coalesce(p_datos, '{}'::jsonb)) <> 'object' then
    raise exception 'Datos del pendiente inválidos' using errcode = '22023';
  end if;
  if p_clave is not null then
    select * into r from public.pendiente_prioridades a
     where a.servicio_id = v_servicio and a.clave_idempotencia = p_clave;
    if r.id is not null then
      return app.prioridad_marcar(v_servicio, r.pendiente_id, p_nota, p_para, false, p_clave);
    end if;
  end if;
  if p_para is not null and (app.residente_activo(v_servicio, p_para)).id is null then
    raise exception 'Elige un residente activo del servicio' using errcode = '22023';
  end if;
  x := app.crear_pendiente_manual(p_estancia, p_tipo, p_descripcion,
                                  coalesce(p_datos, '{}'::jsonb) - 'solicitado_por');
  return app.prioridad_marcar(v_servicio, x.id, p_nota, p_para, p_para is not null, p_clave);
end $$;
revoke all on function app.fn_pendiente_prioritario_crear(uuid, public.tipo_pendiente, text, text, uuid, uuid, jsonb)
  from public, anon, service_role;
grant execute on function app.fn_pendiente_prioritario_crear(uuid, public.tipo_pendiente, text, text, uuid, uuid, jsonb)
  to authenticated;

-- ── 4. «Pendiente simple»: la nota de cierre se permite, no se exige ────────────
-- (antes «Otro», 0401 decisión 2: exigía nota o foto). El pendiente simple es de un solo paso; al
-- cerrarlo se puede dejar una nota corta del resultado, sin obligación (encargo u2, § B).
do $$
declare
  def text := pg_get_functiondef('app.fn_decidir_pendiente(uuid, public.decision_pendiente, text)'::regprocedure);
  ini integer := position($v$  -- «Otro» se cierra diciendo cómo: nota o foto (decisión 2).$v$ in def);
  fin_txt constant text := $v$hint = 'falta_evidencia';
  end if;
$v$;
  fin integer;
begin
  fin := position(fin_txt in substr(def, ini));
  if ini = 0 or fin = 0 then
    raise exception 'app.fn_decidir_pendiente cambió: revisa el cierre de «Otro»';
  end if;
  execute overlay(def placing $v$  -- «Pendiente simple» (otro): la nota de cierre es opcional (0565).
$v$ from ini for fin - 1 + length(fin_txt));
end $$;
