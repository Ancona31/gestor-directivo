-- 1384 · Piso: completar con el círculo, y «Deshacer» que no toca lo de otra persona (pedido 2026-12-26-19).
-- Origen: maqueta aprobada por Ángel el 26-dic-2026, opción A.
--
-- La regla de todo «Deshacer»: regresa exactamente lo que cambió ese guardado, y lo que cambió solo por él (el permiso
-- de programar, lo que lo detenía, la solicitud, la vuelta de una serie). Si algo de eso cambió después, no toca nada y
-- dice qué cambió y quién. Nunca contesta que se deshizo si no se deshizo.
--
--  · app.pendiente_reabrir es la única que reabre: revisa (app.rechazar_si_cambio) y agrega la fila que sigue. La usan
--    deshacer un pendiente, una captura, una valoración, una respuesta, una decisión y «ya está en condiciones».
--  · Lo que se reabre es el mismo pendiente: quién lo pidió, cuándo, si es del jefe, su guardia, su foto exigida, a
--    quién está asignado, si es prioritario, su solicitud y quién dijo «Voy yo» o «No se pudo» (app.pendiente_nacimiento).
--    Quién deshizo queda en datos.deshecho.
--  · app.fn_deshacer_pendiente recibe una clave: el reintento contesta lo mismo y no deshace de más.
--  · app.fn_deshacer_asignacion, app.fn_deshacer_foto, app.fn_deshacer_bateria y app.fn_deshacer_hecho (nuevas): solo lo
--    propio, 10 minutos. Si el guardado no cambió nada (app.fn_asignar_pendiente contesta «cambio»), la pantalla no
--    ofrece «Deshacer».
--  · Un equipo sin actualizar que completa, pide, captura o asigna una fila que ya se deshizo actúa en la que sigue
--    abierta (app.pendiente_de_ahora): es el mismo pendiente.
--  · app.fn_actualizacion_diaria y app.fn_regresa_ortopedia: la clave vale dentro de su servicio.
--  · app.pendientes_del_servicio dice cuántas fotos tiene cada pendiente; app.fotos_del_pendiente las da.
--
-- Nada de esto depende del interruptor de «piso»: protege igual encendido o apagado.
-- Varias unidades: el servicio sale de la sesión en la primera línea y cada búsqueda filtra por él.

-- La última fila que siguió a un pendiente cerrado (cada «Deshacer» agrega una); vacía si no siguió ninguna.
create function app.pendiente_siguiente(p public.pendientes) returns public.pendientes
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n public.pendientes;
  x public.pendientes;
  a public.pendientes := p;
begin
  for i in 1..50 loop
    select * into x from public.pendientes y
     where y.anterior_id = a.id and y.tipo = p.tipo and y.servicio_id = p.servicio_id
     order by (y.estado = 'abierto') desc, y.creado_en desc, y.id limit 1;
    exit when x.id is null;
    n := x;
    a := x;
  end loop;
  return n;
end $$;

-- ¿Esta fila reabre a la anterior porque se deshizo algo? (No: un pendiente que se vuelve a pedir o una revaloración.)
create function app.pendiente_deshecho(p public.pendientes) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p.anterior_id is not null
     and coalesce(p.datos ->> 'deshace' = p.anterior_id::text
                  or p.datos ->> 'reabre' in ('egreso_deshecho', 'ingreso_restituido', 'valoracion_anulada',
                                              'urgencia_deshecha', 'protocolo_deshecho', 'sin_cirugia_deshecho'), false)
$$;

-- ¿Este cierre se deshizo? Entonces ya no dice nada de lo vigente: ni «Hecho», ni su nota, ni su número, ni cuenta.
-- (Un cierre al que siguió otra cosa, como una revaloración, sí pasó y sigue contando.)
create function app.pendiente_se_deshizo(p public.pendientes) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select p.estado <> 'abierto'
     and exists (select from public.pendientes s
                  where s.anterior_id = p.id and s.tipo = p.tipo and s.servicio_id = p.servicio_id
                    and app.pendiente_deshecho(s))
$$;

-- Los cierres deshechos de un internamiento, para quien lee los pendientes directo (el registro de la ficha).
create function app.pendientes_deshechos(p_estancia uuid) returns uuid[]
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg(p.id), '{}') from public.pendientes p
   where p.servicio_id = app.servicio_id() and p.estancia_id = p_estancia and app.pendiente_se_deshizo(p)
$$;

-- Quién deshizo este cierre y cuándo (con el id de quien siguió); vacío si no se deshizo.
create function app.pendiente_se_deshizo_json(p public.pendientes) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo) from public.personal m
                                     where m.id = (d.x ->> 'por')::uuid and m.servicio_id = p.servicio_id),
                            'en', d.x -> 'en')
    from (select (select s.datos -> 'deshecho' from public.pendientes s
                   where s.anterior_id = p.id and s.tipo = p.tipo and s.servicio_id = p.servicio_id
                     and app.pendiente_deshecho(s)
                   order by s.creado_en desc, s.id limit 1) as x) d
   where p.estado <> 'abierto' and d.x is not null
$$;

-- El pendiente y las filas que se deshicieron antes que él: es el mismo, con sus fotos.
create function app.pendiente_con_lo_deshecho(p public.pendientes) returns uuid[]
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with recursive c (id, x, n) as (
    select p.id, p, 1
    union all
    select a.id, a, c.n + 1
      from c join public.pendientes a on a.id = (c.x).anterior_id and a.tipo = p.tipo and a.servicio_id = p.servicio_id
     where app.pendiente_deshecho(c.x) and c.n < 50
  )
  select array_agg(c.id) from c
$$;

-- ¿Se volvió a pedir? Deshacer no cuenta, sea un cierre o un egreso (1376): quien lo escribió lo puede quitar igual que antes.
create or replace function app.pendiente_pedido_de_nuevo(p public.pendientes) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select p.nacio_de is not null and not coalesce(p.nacio_de = any (app.pendiente_con_lo_deshecho(p)), false)
$$;

CREATE OR REPLACE FUNCTION app.pendiente_nace_solo(x pendientes)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  -- Escrito a mano: origen manual y escrito en «Agregar pendiente» (0565/0604/0605). Lo demás nace
  -- solo (reglas, cadenas, lo que deja una acción). Sin lista de tipos (0640).
  -- 1384: lo escrito a mano que se deshizo sigue siendo lo que esa persona escribió.
  select not ((x.origen = 'manual' or app.pendiente_deshecho(x)) and coalesce(x.datos ? 'escrito', false))
$function$
;

-- Los instantes en que algo se guardó y se deshizo: lo que cambió solo por eso (listo, le falta) no cuenta.
create function app.instantes_deshechos(p_estancia uuid, p_servicio uuid) returns timestamptz[]
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg(i.en), '{}') from (
    select unnest(array[a.cerrado_en, (n.datos #>> '{deshecho,en}')::timestamptz]) as en
      from public.pendientes n
      join public.pendientes a on a.id = n.anterior_id and a.tipo = n.tipo and a.servicio_id = n.servicio_id
     where n.servicio_id = p_servicio and n.estancia_id = p_estancia and n.anterior_id is not null
       and app.pendiente_deshecho(n)
    union all
    select unnest(array[l.creado_en, l.anulado_en]) from public.laboratorios l
     where l.servicio_id = p_servicio and l.estancia_id = p_estancia and l.anulado_motivo = 'Se deshizo la captura') i
$$;

create or replace function app.pendiente_nacimiento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
as $function$
declare
  a public.pendientes;
  r public.pendientes;
begin
  -- Lo que llegue en estas columnas no cuenta.
  new.nacio_de := null;
  new.nacio_en := new.creado_en;
  new.proceso_desde := new.creado_en;
  if new.anterior_id is not null then
    select * into a from public.pendientes x where x.id = new.anterior_id and x.servicio_id = new.servicio_id;
    if a.tipo = new.tipo then
      -- 1. Reapertura: el mismo pendiente sigue sin hacerse.
      new.nacio_en := a.nacio_en;
      new.nacio_de := coalesce(a.nacio_de, a.id);
      new.proceso_desde := a.proceso_desde;
      -- 1384: «Deshacer» no es pedirlo de nuevo: sigue siendo de quien lo pidió, cuando lo pidió. Quién deshizo
      -- queda en la fila nueva.
      if app.pendiente_deshecho(new) then
        new.datos := new.datos || jsonb_build_object('deshecho', jsonb_build_object('por', new.creado_por, 'en', now()));
        new.creado_por := a.creado_por;
        new.creado_en := a.creado_en;
        new.del_jefe := a.del_jefe;
        new.guardia_dia := a.guardia_dia;
        new.guardia_id := a.guardia_id;
        -- Lo que alguien quitó a mano («no lo detenía») no vuelve.
        if exists (select from public.programar_detenciones d
                    where d.servicio_id = new.servicio_id and d.id = (new.datos ->> 'detencion_id')::uuid
                      and d.terminada_nota = 'Se deshizo') then
          new.datos := new.datos - 'detencion_id';
        end if;
      end if;
    elsif a.id is not null then
      -- 2. Eslabón: nacimiento propio; el proceso viene de antes.
      new.proceso_desde := least(a.proceso_desde, new.creado_en);
    end if;
  elsif new.origen = 'manual' and not (new.datos ? 'serie') then
    -- 3. Se vuelve a pedir: manda el último cierre del mismo pendiente (sin reabrir).
    select * into r from public.pendientes x
     where x.estancia_id = new.estancia_id and x.servicio_id = new.servicio_id and x.tipo = new.tipo and x.estado <> 'abierto'
       and (not (new.tipo = any (app.tipos_por_texto()) or new.datos ? 'escrito')
            or app.texto_pendiente_normalizado(x.descripcion) = app.texto_pendiente_normalizado(new.descripcion))
       and not exists (select from public.pendientes s where s.anterior_id = x.id and s.servicio_id = x.servicio_id and s.tipo = x.tipo)
     order by x.cerrado_en desc, x.id
     limit 1;
    if r.id is not null
       and ((r.estado = 'cancelado' and r.cierre_decision is distinct from 'anulado')
            or r.cerrado_en >= new.creado_en - interval '10 minutes') then
      new.nacio_en := r.nacio_en;
      new.nacio_de := coalesce(r.nacio_de, r.id);
      new.proceso_desde := r.proceso_desde;
    end if;
  end if;
  return new;
end $function$;

create or replace function app.pendiente_datos_pedido()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
as $function$
declare
  v_servicio text;
  v_ambito text;
  v_n numeric;
  v_raro text;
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
  -- Escrito a mano con su tipo: el texto es su nombre (0565; n1: los 10 tipos de la lista; q1: varios
  -- abiertos del mismo tipo, cada uno el suyo).
  if new.datos ? 'escrito' then
    if new.datos -> 'escrito' is distinct from 'true'::jsonb then
      raise exception 'Marca de pendiente escrito inválida' using errcode = '22023';
    end if;
    if new.tipo not in ('otro', 'lab_especial', 'rx_control', 'interconsulta', 'otra_unidad',
                        'hb_posquirurgica', 'transfundir', 'curacion', 'material_osteosintesis', 'donadores') then
      raise exception 'Ese tipo de pendiente no existe' using errcode = '22023';
    end if;
    if new.descripcion is null or trim(new.descripcion) = '' then
      raise exception 'Escribe el pendiente' using errcode = '22023';
    end if;
    if new.tipo = 'interconsulta' and not new.datos ? 'ambito' then
      raise exception 'Elige a qué servicio' using errcode = '22023';
    end if;
    if new.tipo = 'donadores' and not new.datos ? 'paquetes' then
      raise exception 'Elige cuántos paquetes' using errcode = '22023';
    end if;
  end if;
  -- 0962: el laboratorio con sus estudios marcados (Ángel, 11 dic).
  -- 1315: «Con foto», en lo escrito a mano. «resultado_en» lo pone la base al capturar.
  if new.datos ? 'exige_foto' then
    if new.datos -> 'exige_foto' is distinct from 'true'::jsonb or not new.datos ? 'escrito' then
      raise exception 'Marca de foto inválida' using errcode = '22023';
    end if;
    if new.tipo = 'material_osteosintesis' then
      raise exception 'El material se cumple al elegirlo: no lleva foto' using errcode = '22023';
    end if;
  end if;
  if new.datos ? 'resultado_en' and new.anterior_id is null then
    raise exception 'Lo capturado lo anota la base' using errcode = '22023';
  end if;
  -- 1384: al deshacer, lo ya capturado sigue con el pendiente.
  if new.datos ? 'capturados'
     and not exists (select from public.pendientes x
                      where x.id = new.anterior_id and x.servicio_id = new.servicio_id and x.tipo = new.tipo
                        and x.datos -> 'capturados' = new.datos -> 'capturados') then
    raise exception 'Lo capturado lo anota la base' using errcode = '22023';
  end if;
  if new.datos ? 'estudios' or new.datos ? 'raro' then
    if new.tipo <> 'lab_especial' or not new.datos ? 'escrito' then
      raise exception 'Solo el laboratorio escrito lleva estudios' using errcode = '22023';
    end if;
    if jsonb_typeof(new.datos -> 'estudios') is distinct from 'array'
       or jsonb_array_length(new.datos -> 'estudios') = 0 then
      raise exception 'Marca al menos un estudio' using errcode = '22023';
    end if;
    if exists (select from jsonb_array_elements(new.datos -> 'estudios') k
                where jsonb_typeof(k) <> 'string' or not (k #>> '{}') = any (app.estudios_de_pendiente()))
       or (select count(*) <> count(distinct k) from jsonb_array_elements_text(new.datos -> 'estudios') k) then
      raise exception 'Estudio desconocido o repetido' using errcode = '22023';
    end if;
    if new.datos ? 'raro' then
      v_raro := left(nullif(regexp_replace(trim(coalesce(new.datos ->> 'raro', '')), '\s+', ' ', 'g'), ''), 120);
      if jsonb_typeof(new.datos -> 'raro') <> 'string' or v_raro is null then
        raise exception 'Escribe el estudio' using errcode = '22023';
      end if;
      new.datos := new.datos || jsonb_build_object('raro', v_raro);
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
end $function$;

create or replace function app.pendiente_historial_json(p pendientes)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
as $function$
  select jsonb_build_object(
    'id', p.id, 'tipo', p.tipo, 'descripcion', p.descripcion, 'estado', p.estado, 'origen', p.origen,
    'cierre_decision', p.cierre_decision, 'cierre_nota', app.nota_vigente(p.estancia_id, p.tipo::text, p.cierre_decision::text, p.cierre_nota),
    'creado_en', p.creado_en, 'cerrado_en', p.cerrado_en,
    'nacio_en', p.nacio_en, 'nacio_de', p.nacio_de, 'proceso_desde', p.proceso_desde,
    'creado_por', case when p.creado_por is not null then jsonb_build_object(
      'id', p.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.creado_por and m.servicio_id = p.servicio_id)) end,
    'cerrado_por', case when p.cerrado_por is not null then jsonb_build_object(
      'id', p.cerrado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.cerrado_por and m.servicio_id = p.servicio_id)) end,
    'resultado', app.resultado_de_pendiente(p),
    'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en desc), '[]'::jsonb)
                from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
               where j.servicio_id = p.servicio_id and j.pendiente_id = any (case when p.tipo in ('rx_lesion', 'rx_control')
                                                then app.cadena_de_estudio(p) else app.pendiente_con_lo_deshecho(p) end)
                 and a.subido_en is not null))
    || case when p.tipo in ('rx_lesion', 'rx_control')
            then jsonb_build_object('momento', app.momento_de_estudio(p)) else '{}'::jsonb end
    -- 1384: la última vez que se deshizo, quién y cuándo.
    || case when p.datos ? 'deshecho'
            then jsonb_build_object('deshecho', jsonb_build_object(
              'por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo) from public.personal m
                       where m.id = (p.datos #>> '{deshecho,por}')::uuid and m.servicio_id = p.servicio_id),
              'en', p.datos #> '{deshecho,en}')) else '{}'::jsonb end
$function$;

-- El mismo pendiente, hoy: si se cerró y se deshizo, la última fila; si no, la misma. Un equipo sin actualizar todavía
-- trae la de antes.
create function app.pendiente_de_ahora(p_pendiente uuid, p_servicio uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with recursive c (id, tipo, n) as (
    select x.id, x.tipo, 1 from public.pendientes x where x.id = p_pendiente and x.servicio_id = p_servicio
    union all
    select s.id, s.tipo, c.n + 1 from c join public.pendientes s on s.anterior_id = c.id and s.tipo = c.tipo and s.servicio_id = p_servicio
     where app.pendiente_deshecho(s) and c.n < 50
  )
  select c.id from c order by c.n desc limit 1
$$;

-- Quien llevaba un pendiente en su tanda («Modo pendientes») lo deja cuando alguien lo completa o lo pide; al deshacer eso,
-- lo vuelve a llevar, si no empezó otra tanda ni entregó la guardia.
create function app.tomas_vuelven(p_de uuid[], p_a uuid, p_servicio uuid, p_en timestamptz) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into public.pendiente_tomas
    (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, origen, tanda_clave, tomada_en, ultimo_avance_en)
  select x.unidad_id, x.servicio_id, p_a, x.estancia_id, x.persona_id, x.origen, x.tanda_clave, x.tomada_en, x.ultimo_avance_en
    from public.pendiente_tomas x
   where x.servicio_id = p_servicio and x.pendiente_id = any (p_de) and x.origen = 'modo' and x.soltada_en = p_en
     and x.soltada_motivo in ('hecho', 'otro_lo_hizo', 'paso')
     and not exists (select from public.pendiente_tomas y
                      where y.servicio_id = p_servicio and y.persona_id = x.persona_id and y.origen = 'modo'
                        and y.tomada_en > x.tomada_en and y.tanda_clave <> x.tanda_clave)
     and not exists (select from public.entregas_guardia g where g.servicio_id = p_servicio and g.entregada_en > x.tomada_en)
   order by x.tomada_en desc limit 1
  on conflict (servicio_id, pendiente_id) where soltada_en is null do nothing
$$;

-- El permiso de programar sin protocolo completo, o con laboratorios alterados, termina solo cuando ya no hace falta. Si lo
-- terminó un guardado que se deshizo, vuelve igual: de quien lo dio y desde cuándo. Si alguien ya dio otro, vale ese.
create function app.permisos_vuelven(p_estancia uuid, p_servicio uuid, p_en timestamptz) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into public.protocolo_excepciones (unidad_id, servicio_id, estancia_id, motivo, nota, faltaba, puesta_por, puesta_en)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.motivo, x.nota, x.faltaba, x.puesta_por, x.puesta_en
    from public.protocolo_excepciones x
   where x.servicio_id = p_servicio and x.estancia_id = p_estancia and x.terminada_en = p_en
     and x.terminada_nota = 'Se completó el protocolo'
   order by x.puesta_en desc limit 1
  on conflict do nothing;
  insert into public.labs_alterados_excepciones (unidad_id, servicio_id, estancia_id, motivo, nota, valores, puesta_por, puesta_en)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.motivo, x.nota, x.valores, x.puesta_por, x.puesta_en
    from public.labs_alterados_excepciones x
   where x.servicio_id = p_servicio and x.estancia_id = p_estancia and x.terminada_en = p_en
     and x.terminada_nota = 'Se corrigieron los laboratorios'
   order by x.puesta_en desc limit 1
  on conflict do nothing;
$$;

-- A quién estaba asignado y quién dijo «Voy yo» pasan a la fila que sigue: eso lo puso otra persona. Lo que ya
-- tenga la nueva se queda.
create function app.pendiente_pasar_quien_lo_tiene(p_de uuid, p_a uuid, p_servicio uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v public.pendientes;
begin
  with t as (
    update public.pendiente_asignaciones x set retirada_en = now(), retirada_por = x.asignada_por
     where x.servicio_id = p_servicio and x.pendiente_id = p_de and x.retirada_en is null
       and not exists (select from public.pendiente_asignaciones y
                        where y.servicio_id = p_servicio and y.pendiente_id = p_a and y.retirada_en is null)
    returning x.*)
  insert into public.pendiente_asignaciones
    (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, asignada_en, vista_en)
  select t.unidad_id, t.servicio_id, p_a, t.estancia_id, t.asignada_a, t.asignada_por, t.origen, t.asignada_en, t.vista_en
    from t;
  with t as (
    update public.pendiente_tomas x set soltada_en = now(), soltada_motivo = 'reasignada'
     where x.servicio_id = p_servicio and x.pendiente_id = p_de and x.soltada_en is null and x.origen = 'prioritario'
       and not exists (select from public.pendiente_tomas y
                        where y.servicio_id = p_servicio and y.pendiente_id = p_a and y.soltada_en is null)
    returning x.*)
  insert into public.pendiente_tomas
    (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, origen, tomada_en, ultimo_avance_en)
  select t.unidad_id, t.servicio_id, p_a, t.estancia_id, t.persona_id, t.origen, t.tomada_en, t.ultimo_avance_en from t;
  perform app.tomas_vuelven(array[p_de], p_a, p_servicio,
                            (select x.cerrado_en from public.pendientes x where x.id = p_de and x.servicio_id = p_servicio));
  -- El egreso les quitó el «Voy yo» y dio por visto el «No se pudo» (app.cerrar_prioritarios_al_salir): vuelven.
  select * into v from public.pendientes x where x.id = p_de and x.servicio_id = p_servicio and x.cerrado_al_egreso;
  if v.id is not null then
    insert into public.pendiente_tomas
      (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, origen, tomada_en, ultimo_avance_en)
    select x.unidad_id, x.servicio_id, p_a, x.estancia_id, x.persona_id, x.origen, x.tomada_en, x.ultimo_avance_en
      from public.pendiente_tomas x
     where x.servicio_id = p_servicio and x.pendiente_id = p_de and x.origen = 'prioritario'
       and x.soltada_motivo = 'retirada' and x.soltada_en = v.cerrado_en
       and not exists (select from public.pendiente_tomas y
                        where y.servicio_id = p_servicio and y.pendiente_id = p_a and y.soltada_en is null)
     order by x.tomada_en desc limit 1;
    insert into public.prioridad_no_se_pudo (unidad_id, servicio_id, prioridad_id, persona_id, motivo, nota, registrado_en)
    select x.unidad_id, x.servicio_id, x.prioridad_id, x.persona_id, x.motivo, x.nota, x.registrado_en
      from public.prioridad_no_se_pudo x
      join public.pendiente_prioridades q on q.id = x.prioridad_id and q.servicio_id = x.servicio_id
     where x.servicio_id = p_servicio and q.pendiente_id = p_a and q.retirada_en is null
       and x.atendido_en = v.cerrado_en and x.decision = 'quitar'
    on conflict do nothing;
  end if;
end $$;

-- 0380, 1384: lo reabierto al deshacer sigue prioritario y con quien lo tenía.
create or replace function app.prioridad_sigue_al_reabierto() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.estado = 'abierto' and app.pendiente_deshecho(new) then
    update public.pendiente_prioridades r set pendiente_id = new.id
     where r.servicio_id = new.servicio_id and r.pendiente_id = new.anterior_id and r.retirada_en is null;
    perform app.pendiente_pasar_quien_lo_tiene(new.anterior_id, new.id, new.servicio_id);
    perform app.pendiente_vuelve_lo_que_cerro(new.anterior_id, new.id, new.servicio_id);
  end if;
  return null;
end $$;

-- Cerrar un pendiente termina otras cosas solas (0451, 0466, 0641); al deshacerlo, cada una vuelve:
--  · lo que detenía al paciente para programar, si no lo terminó alguien a mano ni hay otra igual puesta después;
--  · el permiso de programar sin protocolo completo, si terminó porque con este cierre ya no faltaba nada;
--  · lo que pidió una valoración: el reabierto sigue colgando de ella, y su «no se pudo» se retira.
create function app.pendiente_vuelve_lo_que_cerro(p_de uuid, p_a uuid, p_servicio uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a public.pendientes;
  d public.programar_detenciones;
  h public.valoracion_pedidos;
  v_id uuid;
  m uuid;
  v_madres uuid[] := '{}';
begin
  select * into a from public.pendientes x where x.id = p_de and x.servicio_id = p_servicio;
  for d in select * from public.programar_detenciones x
            where x.servicio_id = p_servicio and x.pendiente_id = p_de and x.terminada_en is not null
              and x.terminada_nota in ('Se resolvió su pendiente', 'Se cerró su pendiente')
            order by x.creado_en, x.id loop
    continue when not exists (select from public.pendientes x
                               where x.servicio_id = p_servicio and x.estancia_id = d.estancia_id
                                 and x.tipo = 'programar_cirugia' and x.estado = 'abierto'
                                 and coalesce(x.nacio_de, x.id) = d.programar_id)
      or exists (select from public.programar_detenciones x
                  where x.servicio_id = p_servicio and x.programar_id = d.programar_id and x.motivo = d.motivo
                    and x.terminada_en is null and (d.motivo <> 'otro' or lower(trim(x.texto)) = lower(trim(d.texto))));
    v_id := gen_random_uuid();
    insert into public.programar_detenciones (id, unidad_id, servicio_id, estancia_id, programar_id, motivo, texto,
                                              pendiente_id, pendiente_creado, creado_en, creado_por)
    values (v_id, d.unidad_id, d.servicio_id, d.estancia_id, d.programar_id, d.motivo, d.texto, p_a, d.pendiente_creado,
            d.creado_en, d.creado_por);
    update public.pendientes set datos = datos || jsonb_build_object('detencion_id', v_id)
     where id = p_a and servicio_id = p_servicio;
  end loop;

  perform app.permisos_vuelven(a.estancia_id, p_servicio, a.cerrado_en);

  update public.valoracion_decisiones x
     set anulada_en = now(), anulada_por = app.personal_actual(), anulada_motivo = 'Se deshizo: sigue abierto'
   where x.servicio_id = p_servicio and x.hijo_id = p_de and x.sobre = 'no_se_pudo' and x.anulada_en is null
     and x.decision is null;
  for h in select * from public.valoracion_pedidos x
            where x.servicio_id = p_servicio and x.retirado_en is null
              and (x.hijo_id = p_de or x.padre_id = p_de or x.madre_id = p_de)
            order by x.creado_en, x.id loop
    update public.valoracion_pedidos set retirado_en = now(), retirado_por = coalesce(app.personal_actual(), h.creado_por)
     where id = h.id and servicio_id = p_servicio;
    m := case when h.madre_id = p_de then p_a else h.madre_id end;
    insert into public.valoracion_pedidos
      (unidad_id, servicio_id, estancia_id, tipo, madre_id, padre_id, hijo_id, vuelta_id, pedido_por, creado_en, creado_por)
    values (h.unidad_id, h.servicio_id, h.estancia_id, h.tipo, m,
            case when h.padre_id = p_de then p_a else h.padre_id end,
            case when h.hijo_id = p_de then p_a else h.hijo_id end, h.vuelta_id, h.pedido_por, h.creado_en, h.creado_por)
    on conflict do nothing;
    v_madres := v_madres || m;
  end loop;
  for m in select distinct x from unnest(v_madres) x loop
    perform app.hilo_anotar_pelota(m);
  end loop;
end $$;

-- Lo que dice todo «Deshacer» cuando algo cambió después: quién y qué. p_quien: app.persona_breve o app.quien_lo_anulo.
create function app.rechazar_por_cambio(p_quien jsonb, p_que text) returns void
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
begin
  raise exception '% %', coalesce(nullif(concat_ws(' ', p_quien ->> 'grado', p_quien ->> 'nombre'), ''), 'Otra persona'), p_que
    using errcode = 'P0001';
end $$;

-- Quién anuló un número, una valoración o una foto: esas tablas solo guardan cuándo y por qué; la auditoría, quién.
create function app.quien_lo_anulo(p_tabla text, p_registro uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.guardado_ultimo_cambio('public.' || p_tabla, p_registro, array['anulado_en']) -> 'por'
$$;

-- Otra persona ya le anotó algo o le puso una foto a lo hecho. Reabrirlo le quitaría el motivo.
create function app.rechazar_si_otra_persona_anoto(p public.pendientes) returns void
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  v_yo uuid := app.personal_actual();
  v_quien uuid;
begin
  select g.creado_por into v_quien from public.pendiente_resultados_agregados g
   where g.servicio_id = p.servicio_id and g.pendiente_id = p.id and g.creado_por is distinct from v_yo
   order by g.creado_en limit 1;
  if found then
    perform app.rechazar_por_cambio(app.persona_breve(v_quien, p.servicio_id), 'ya le agregó una nota: se queda como está');
  end if;
  select j.creado_por into v_quien from public.adjuntos j
    join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
   where j.servicio_id = p.servicio_id and j.pendiente_id = p.id and j.creado_por is distinct from v_yo
     and a.anulado_en is null and a.subido_en > p.cerrado_en
   order by a.subido_en limit 1;
  if found then
    perform app.rechazar_por_cambio(app.persona_breve(v_quien, p.servicio_id), 'ya le puso una foto: se queda como está');
  end if;
end $$;

-- Lo primero que otra persona puso en un pendiente abierto que nació de un guardado (su foto, su solicitud, por qué no se
-- pudo, que por eso no se programe): si se retirara, dejaría de verse. {por, que}, o vacío.
create function app.quien_le_puso_algo(p public.pendientes) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('por', app.persona_breve(z.por, p.servicio_id), 'que', z.que)
    from (
      select j.creado_por as por, j.creado_en as en, 'una foto' as que from public.adjuntos j
        join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
       where j.servicio_id = p.servicio_id and j.pendiente_id = any (app.pendiente_con_lo_deshecho(p))
         and a.anulado_en is null and a.subido_en is not null
      union all
      select s.registrada_por, s.creado_en, 'su solicitud' from public.pendiente_solicitudes s
       where s.servicio_id = p.servicio_id and s.pendiente_id = p.id and s.deshecha_en is null
      union all
      select s.persona_id, s.creado_en, 'por qué no se pudo' from public.pendiente_aplazamientos s
       where s.servicio_id = p.servicio_id and s.pendiente_id = any (app.pendiente_con_lo_deshecho(p))
      union all
      select s.persona_id, s.registrado_en, 'por qué no se pudo' from public.prioridad_no_se_pudo s
        join public.pendiente_prioridades q on q.id = s.prioridad_id and q.servicio_id = s.servicio_id
       where s.servicio_id = p.servicio_id and q.pendiente_id = p.id
      union all
      select s.creado_por, s.creado_en, 'que por eso no se programe' from public.programar_detenciones s
       where s.servicio_id = p.servicio_id and s.pendiente_id = p.id and s.terminada_en is null) z
   where z.por is distinct from app.personal_actual() order by z.en limit 1
$$;

-- Todo lo que pudo cambiar después de cerrar un pendiente. Si cambió, deshacer ese cierre no regresaría a lo que había: se
-- dice qué y quién, y no se toca nada.
create function app.rechazar_si_cambio(p public.pendientes) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_yo uuid := app.personal_actual();
  n public.pendientes := app.pendiente_siguiente(p);
  x public.pendientes;
  d public.programar_detenciones;
  o public.programar_detenciones;
  k public.valoracion_decisiones;
  v public.pendiente_serie_vueltas;
  v_quien uuid;
begin
  if n.estado = 'abierto' then
    perform app.rechazar_por_cambio(app.persona_breve(coalesce((n.datos #>> '{deshecho,por}')::uuid, n.creado_por), p.servicio_id),
                                    'ya lo volvió a abrir: está pendiente');
  elsif n.id is not null then
    perform app.rechazar_ya_hecho(
      case when n.cierre_decision = 'anulado' then 'anulado' when n.estado = 'cancelado' then 'no_aplica' else 'cerrado' end,
      n.cerrado_por, n.cerrado_en, p.servicio_id);
  end if;
  perform app.rechazar_si_otra_persona_anoto(p);

  -- Otro igual ya abierto: la base solo admite uno (0605; lo escrito a mano sí se repite).
  if not p.datos ? 'escrito' then
    select * into x from public.pendientes y
     where y.servicio_id = p.servicio_id and y.estancia_id = p.estancia_id and y.tipo = p.tipo and y.estado = 'abierto'
       and not (y.datos ? 'escrito')
       and (not (p.tipo = any (app.tipos_por_texto()))
            or coalesce(lower(trim(y.descripcion)), '') = coalesce(lower(trim(p.descripcion)), ''))
     limit 1;
    v_quien := coalesce((x.datos #>> '{deshecho,por}')::uuid, x.creado_por);
    if v_quien is not null then
      perform app.rechazar_por_cambio(app.persona_breve(v_quien, p.servicio_id),
                                      'ya agregó otro igual, que sigue abierto: este se queda como está');
    elsif x.id is not null then
      raise exception 'Ya hay otro igual abierto: este se queda como está' using errcode = 'P0001';
    end if;
  end if;

  -- Lo que detenía al paciente para programar, y este cierre terminó.
  for d in select * from public.programar_detenciones y
            where y.servicio_id = p.servicio_id and y.pendiente_id = p.id and y.terminada_en = p.cerrado_en
              and y.terminada_nota in ('Se resolvió su pendiente', 'Se cerró su pendiente') loop
    select * into o from public.programar_detenciones y
     where y.servicio_id = p.servicio_id and y.programar_id = d.programar_id and y.motivo = d.motivo and y.terminada_en is null
       and (d.motivo <> 'otro' or lower(trim(y.texto)) = lower(trim(d.texto)))
     limit 1;
    if o.id is not null then
      perform app.rechazar_por_cambio(app.persona_breve(o.creado_por, p.servicio_id),
                                      'ya lo detuvo otra vez por lo mismo: este se queda como está');
    end if;
    select * into x from public.pendientes y
     where y.servicio_id = p.servicio_id and y.estancia_id = p.estancia_id and y.tipo = 'programar_cirugia'
       and coalesce(y.nacio_de, y.id) = d.programar_id
     order by (y.estado = 'abierto') desc, y.cerrado_en desc limit 1;
    if x.estado <> 'abierto' and x.cerrado_en > p.cerrado_en and x.cerrado_por is distinct from v_yo then
      perform app.rechazar_por_cambio(app.persona_breve(x.cerrado_por, p.servicio_id),
                                      'ya siguió con la cirugía: este se queda como está');
    end if;
  end loop;

  -- Jefatura ya decidió qué sigue porque esto no se pudo.
  select * into k from public.valoracion_decisiones y
   where y.servicio_id = p.servicio_id and y.hijo_id = p.id and y.sobre = 'no_se_pudo' and y.anulada_en is null
     and (y.decision is not null or y.a_jefatura and y.a_jefatura_por is distinct from v_yo) limit 1;
  if k.id is not null then
    perform app.rechazar_por_cambio(app.persona_breve(coalesce(k.decidida_por, k.a_jefatura_por), p.servicio_id),
      case when k.decision is null then 'ya mandó a Jefatura' else 'ya decidió' end || ' qué sigue sin esto: se queda como está');
  end if;

  -- La vuelta de una serie solo vuelve si su periodo sigue corriendo y nadie cambió la serie (app.serie_vuelta_al_reabrir).
  if p.datos ? 'serie' then
    select * into v from public.pendiente_serie_vueltas y
     where y.servicio_id = p.servicio_id and y.pendiente_id = p.id and y.resultado in ('hecha', 'cancelada');
    if v.id is not null and (v.periodo_hasta <= now()
         or not exists (select from public.pendiente_series s
                         where s.id = v.serie_id and s.servicio_id = p.servicio_id and s.estado = 'activa')
         or exists (select from public.pendiente_serie_vueltas w
                     where w.servicio_id = p.servicio_id and w.serie_id = v.serie_id
                       and (w.periodo_desde > v.periodo_desde or w.resultado is null))) then
      select c.por into v_quien from public.pendiente_serie_cambios c
       where c.servicio_id = p.servicio_id and c.serie_id = v.serie_id and c.en > p.cerrado_en order by c.en desc limit 1;
      if v_quien is not null then
        perform app.rechazar_por_cambio(app.persona_breve(v_quien, p.servicio_id),
                                        'ya cambió cómo se repite: esta vuelta se queda como está');
      end if;
      raise exception 'Ya empezó la vuelta siguiente: esta se queda como está' using errcode = 'P0001';
    end if;
  end if;
end $$;

-- Se deshizo y después otra persona lo volvió a cerrar: repetir aquel «Deshacer» no dice que se deshizo.
create function app.rechazar_si_lo_rehicieron(p public.pendientes) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare n public.pendientes := app.pendiente_siguiente(p);
begin
  if n.estado <> 'abierto' and n.cerrado_por is distinct from app.personal_actual() then
    perform app.rechazar_si_cambio(p);
  end if;
end $$;

-- Reabrir lo que un guardado cerró: la única forma, para todo «Deshacer». Lo cerrado no cambia; nace la fila que sigue y con
-- ella vuelve lo suyo (app.pendiente_nacimiento, app.prioridad_sigue_al_reabierto y los demás disparadores).
create function app.pendiente_reabrir(p_pendiente uuid, p_servicio uuid, p_datos jsonb) returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.pendientes;
  n public.pendientes;
begin
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = p_servicio for update;
  perform app.rechazar_si_cambio(p);
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos, creado_por,
                                 visto_en, visto_por)
  values (p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
          coalesce(p_datos, (p.datos - '{anulado,del_egreso}'::text[]) || jsonb_build_object('deshace', p.id)), app.personal_actual(), p.visto_en, p.visto_por)
  returning * into n;
  return n;
end $$;

-- Si un pendiente lo cerró una captura, la respuesta de una valoración o la valoración misma, deshacerlo es deshacer
-- eso (con sus números), aunque alguien ya la haya anulado: ahí se dice quién. Devuelve null si se cerró directo.
create function app.pendiente_deshacer_su_origen(p public.pendientes) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_yo uuid := app.personal_actual();
  v_id uuid;
begin
  if p.estado <> 'resuelto' or p.cerrado_por is distinct from v_yo then
    return null;
  end if;
  if p.tipo = any (app.tipos_que_cierra_la_bateria() || 'lab_especial'::public.tipo_pendiente) then
    select b.id into v_id from public.baterias_laboratorio b
     where b.servicio_id = p.servicio_id and b.estancia_id = p.estancia_id and b.capturado_por = v_yo
       and b.creado_en = p.cerrado_en
     order by b.secuencia desc limit 1;
    if v_id is not null then
      return app.fn_deshacer_bateria(v_id);
    end if;
  end if;
  select u.id into v_id from public.valoracion_vueltas u
   where u.servicio_id = p.servicio_id and u.nodo_id = p.id and u.creado_en = p.cerrado_en
   order by u.orden desc limit 1;
  if v_id is not null then
    return app.fn_deshacer_vuelta(v_id);
  end if;
  if p.tipo in ('vpo', 'vpa') then
    select v.id into v_id from public.valoraciones v
     where v.servicio_id = p.servicio_id and v.estancia_id = p.estancia_id and v.tipo::text = p.tipo::text
       and v.creado_en = p.cerrado_en
     order by v.secuencia desc limit 1;
    if v_id is not null then
      return to_jsonb(app.fn_deshacer_valoracion(v_id));
    end if;
  end if;
  return null;
end $$;

drop function app.fn_deshacer_pendiente(uuid);
create function app.fn_deshacer_pendiente(p_pendiente uuid, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return app.pendiente_deshacer(app.exigir_captura(), p_pendiente, p_clave, true);
end $$;

-- p_su_origen: false solo cuando quien llama ya deshizo la captura que lo cerró.
create function app.pendiente_deshacer(v_servicio uuid, p_pendiente uuid, p_clave uuid, p_su_origen boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  n public.pendientes;
  c public.pendientes;
  s public.pendiente_solicitudes;
  m public.pendiente_solicitudes;
  v_yo uuid := app.personal_actual();
  r jsonb;
begin
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  -- Mismo orden de candados que las demás operaciones: estancia y luego sus filas hijas.
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio for update;
  -- 1384: el reintento de un «Deshacer» sin respuesta contesta lo mismo; no vuelve a deshacer lo que siguió.
  r := app.guardado_repetido(p_clave, 'deshacer_pendiente', jsonb_build_object('pendiente', p_pendiente));
  if r is not null then
    return jsonb_build_object('repetido', true, 'cancelado', null, 'pendiente',
      (select to_jsonb(x) from public.pendientes x
        where x.id = (r ->> 'pendiente_id')::uuid and x.servicio_id = v_servicio));
  end if;
  if p.estado = 'abierto' then
    select * into s from public.pendiente_solicitudes x
     where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.deshecha_en is null and x.contestada_en is null
       for update;
    -- 1384: la suya, si ya no espera respuesta.
    select * into m from public.pendiente_solicitudes x
     where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.registrada_por = v_yo and x.id is distinct from s.id
     order by x.creado_en desc, x.id limit 1;
    if s.registrada_por is distinct from v_yo and m.deshecha_por is distinct from v_yo and m.deshecha_en is not null then
      perform app.rechazar_por_cambio(app.persona_breve(m.deshecha_por, v_servicio), 'ya deshizo esa solicitud');
    elsif s.registrada_por is distinct from v_yo and m.contestada_en is not null then
      perform app.rechazar_por_cambio(app.persona_breve(m.contestada_por, v_servicio),
                                      'ya capturó la respuesta de esa solicitud: se queda como está');
    elsif s.registrada_por is distinct from v_yo and s.id is not null and m.id is not null then
      perform app.rechazar_por_cambio(app.persona_breve(s.registrada_por, v_servicio), 'ya lo volvió a pedir: se queda como está');
    end if;
    if s.id is null then
      -- Nada que deshacer: sigue abierto (y en su primer tiempo).
      perform app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', p.id));
      return jsonb_build_object('pendiente', to_jsonb(p), 'cancelado', null, 'solicitud_deshecha', null);
    end if;
    if not app.es_jefe() and s.registrada_por is distinct from v_yo then
      raise exception 'Solo quien la registró puede deshacerla' using errcode = '42501';
    end if;
    -- Desde que se pidió: la copia que sigue a un «Deshacer» no da otros 10 minutos.
    if not app.es_jefe() and least(s.creado_en, s.desde) < now() - interval '10 minutes' then
      raise exception 'Ya pasó el tiempo para deshacer' using errcode = 'P0001';
    end if;
    update public.pendiente_solicitudes set deshecha_en = now(), deshecha_por = v_yo
     where id = s.id and servicio_id = v_servicio returning * into s;
    perform app.tomas_vuelven(app.pendiente_con_lo_deshecho(p), p.id, v_servicio, s.desde);
    perform app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', p.id));
    return jsonb_build_object('pendiente', to_jsonb(p), 'cancelado', null, 'solicitud_deshecha', to_jsonb(s));
  end if;

  -- ¿Ya lo había deshecho esta persona? Se contesta la que sigue abierta. Si lo abrió o lo volvió a cerrar alguien después,
  -- app.rechazar_si_cambio dice quién (1384).
  n := app.pendiente_siguiente(p);
  if n.estado = 'abierto' and app.pendiente_deshecho(n) and n.datos #>> '{deshecho,por}' = v_yo::text then
    perform app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', n.id));
    return jsonb_build_object('pendiente', to_jsonb(n), 'cancelado', null);
  end if;
  if n.id is not null then
    perform app.rechazar_si_cambio(p);
  end if;

  if p.cerrado_por is distinct from v_yo then
    -- Quería deshacer su solicitud, y otra persona ya lo terminó.
    if exists (select from public.pendiente_solicitudes x
                where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.registrada_por = v_yo and x.deshecha_en is null) then
      perform app.rechazar_ya_hecho(case when p.cierre_decision = 'anulado' then 'anulado' when p.estado = 'cancelado' then 'no_aplica'
                                         else 'cerrado' end, p.cerrado_por, p.cerrado_en, v_servicio);
    end if;
    raise exception 'Solo quien lo marcó puede deshacerlo' using errcode = '42501';
  end if;
  if p.cerrado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; agrega el pendiente de nuevo' using errcode = 'P0001';
  end if;
  if p.tipo in ('a_cargo_otro_servicio', 'envio_tercer_nivel') then
    raise exception 'Ese pendiente se registra con su propia operación' using errcode = '22023';
  end if;
  -- 1384: lo cerró una captura o una valoración: se deshace eso, y con ello sus números.
  if p_su_origen then
    r := app.pendiente_deshacer_su_origen(p);
    if r is not null then
      n := app.pendiente_siguiente(p);
      if n.id is null then
        raise exception 'Se corrige donde se capturó' using errcode = 'P0001';
      end if;
      perform app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', n.id));
      return jsonb_build_object('pendiente', to_jsonb(n), 'cancelado', null);
    end if;
  end if;

  n := app.pendiente_reabrir(p.id, v_servicio, null);
  -- El "¿ya se tomaron?" que abrió este cierre antes de 0401 (cadena), si nadie lo ha tocado.
  update public.pendientes x
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = v_yo,
         cierre_decision = 'no_aplica', cierre_nota = 'Se deshizo el pendiente anterior'
   where x.estancia_id = p.estancia_id and x.servicio_id = v_servicio and x.estado = 'abierto' and x.tipo = 'labs_tomados'
     and x.id <> n.id
     and (x.anterior_id = p.id
          or x.nacio_de in (select y.id from public.pendientes y
                         where y.anterior_id = p.id and y.servicio_id = v_servicio and y.tipo = 'labs_tomados'))
  returning * into c;
  perform app.recalcular_estado(e.id);
  perform app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', n.id));
  return jsonb_build_object('pendiente', to_jsonb(n),
                            'cancelado', case when c.id is not null then to_jsonb(c) end);
end $function$;
comment on function app.fn_deshacer_pendiente(uuid, uuid) is
  'guardado: agrega una fila que sigue a la que cerró esa misma persona; si alguien ya siguió, no escribe y dice quién';
-- Completar o cerrar. Si lo de antes se deshizo, vale para la fila que sigue abierta.
CREATE OR REPLACE FUNCTION app.fn_decidir_pendiente(p_pendiente uuid, p_decision decision_pendiente, p_nota text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  s public.pendiente_solicitudes;
  v_nota text := left(nullif(regexp_replace(trim(coalesce(p_nota, '')), '\s+', ' ', 'g'), ''), 300);
begin
  if p_decision is null then
    raise exception 'Falta la decisión' using errcode = '22023';
  end if;
  if p_decision = 'anulado' then
    raise exception 'Para quitar un pendiente agregado por error, anúlalo' using errcode = '22023';
  end if;
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  -- Quien ingresa al paciente anota lo que ya trae (protocolo, preguntas) en la primera hora: es el
  -- ingreso, no completar un pendiente. Fuera de eso, el médico de base no completa.
  if not (e.ingresado_por = app.personal_actual() and e.creado_en > now() - interval '1 hour') then
    perform app.exigir_quien_completa();
  end if;
  -- 1384: un equipo sin actualizar trae el que se deshizo; el mismo pendiente sigue en otra fila.
  select * into p from public.pendientes x
   where x.id = app.pendiente_de_ahora(p_pendiente, v_servicio) and x.servicio_id = v_servicio for update;
  -- Quien ya lo había cerrado no lo cierra otra vez con el reintento de aquel toque.
  if p.id <> p_pendiente and p.estado = 'abierto'
     and exists (select from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio
                                                   and x.cerrado_por = app.personal_actual()) then
    raise exception 'Ese pendiente se deshizo y sigue abierto: complétalo de nuevo' using errcode = 'P0001';
  end if;
  -- Ya cerrado: por mí, lo que había (doble toque); por otro, el rechazo con quién y cuándo (0591).
  if app.pendiente_ya_cerrado_por_mi(p) then
    return jsonb_build_object('pendiente', to_jsonb(p), 'siguiente', null, 'avanzo', false, 'repetido', true);
  end if;
  -- 0971: el cierre de la cirugía solo sale de Quirófano (cerrar, suspender o cancelar).
  if p.estado = 'abierto' and p_decision = 'no_aplica' and app.pendiente_es_cierre_de_cirugia(p) then
    raise exception 'Esta cirugía no se marca «No aplica»: ciérrala, suspéndela o cancélala en Quirófano'
      using errcode = 'P0001', hint = 'se_cierra_haciendo';
  end if;
  if p.estado = 'abierto' and p_decision = 'no_aplica' then
    if v_nota is null then
      raise exception 'Elige por qué ya no aplica' using errcode = '22023';
    end if;
    if v_nota ~ '[[:cntrl:]]' or length(v_nota) > 120 then
      raise exception 'Motivo inválido (hasta 120 caracteres)' using errcode = '22023';
    end if;
    -- 0640: lo que nace solo, cualquiera con motivo (Ángel, 6 dic); lo escrito a mano, quien lo
    -- escribió, cualquiera en sus primeros 10 minutos o el jefe.
    if not app.es_jefe() and not app.pendiente_no_aplica_libre(p)
       and p.creado_por is distinct from app.personal_actual()
       and now() >= p.nacio_en + interval '10 minutes' then
      raise exception 'Pasados 10 minutos, solo el jefe marca "No aplica" en un pendiente escrito por otra persona'
        using errcode = '42501';
    end if;
  end if;
  -- 0970: lo que tiene su pantalla se cumple haciéndolo ahí, no con «Hecho» (p1, Ángel).
  if p.estado = 'abierto' and p_decision <> 'no_aplica' and app.pendiente_se_cierra_haciendo(p) is not null
     and current_setting('argus.cierre_haciendo', true)
           is distinct from p.id::text || '@' || statement_timestamp()::text then
    raise exception '%', app.pendiente_se_cierra_haciendo(p) using errcode = 'P0001', hint = 'se_cierra_haciendo';
  end if;
  -- Laboratorios en su primer tiempo: el «Hecho» es «ya se pidió» (sin hoja de Argus). Con la
  -- solicitud ya registrada, «Hecho» es el cierre del segundo tiempo («Ya están»), de quien sea.
  if p_decision = 'hecho' and p.tipo = any (app.tipos_de_laboratorio_con_resultado())
     and not exists (select from public.pendiente_solicitudes x
                      where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.deshecha_en is null and x.contestada_en is null) then
    s := app.registrar_solicitud(p, 'sin_imprimir', null, null, null);
    return jsonb_build_object('pendiente', to_jsonb(p), 'siguiente', to_jsonb(p), 'solicitud', to_jsonb(s),
                              'avanzo', true);
  end if;
  -- «Pendiente simple» (otro): la nota de cierre es opcional (0565).
  update public.pendientes
     set estado = case p_decision when 'no_aplica' then 'cancelado' else 'resuelto' end::public.estado_pendiente,
         cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = p_decision,
         cierre_nota = coalesce(v_nota, case p_decision when 'consulta_externa' then 'Se resuelve en consulta externa' end)
   where id = p.id and servicio_id = v_servicio returning * into p;
  if p_decision = 'no_aplica' and p.tipo = 'envio_tercer_nivel' and e.envio_tercer_nivel then
    update public.estancias
       set envio_tercer_nivel = false, envio_tercer_nivel_en = null, envio_tercer_nivel_folio = null
     where id = e.id and servicio_id = v_servicio;
  end if;
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('pendiente', to_jsonb(p), 'siguiente', null, 'avanzo', false);
end $function$
;
comment on function app.fn_decidir_pendiente(uuid, public.decision_pendiente, text) is
  'guardado: solo cierra lo que sigue abierto, con el renglón apartado; si otra persona ya lo cerró, dice quién y cuándo';

CREATE OR REPLACE FUNCTION app.fn_pendiente_solicitar(p_pendiente uuid, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  p public.pendientes;
  s public.pendiente_solicitudes;
begin
  perform app.exigir_quien_completa();
  if p_clave is not null then
    select * into s from public.pendiente_solicitudes x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if s.id is not null then
      return jsonb_build_object('pendiente_id', s.pendiente_id, 'solicitud', to_jsonb(s), 'repetida', true);
    end if;
  end if;
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(v_estancia);
  -- 1384: si ese cierre se deshizo, es el que sigue abierto.
  select * into p from public.pendientes x
   where x.id = app.pendiente_de_ahora(p_pendiente, v_servicio) and x.servicio_id = v_servicio for update;
  if p.estado <> 'abierto' then
    perform app.pendiente_ya_cerrado_por_mi(p);
    raise exception 'Ese pendiente ya se cerró' using errcode = 'P0001';
  end if;
  if not app.pendiente_de_solicitud(p.tipo) then
    raise exception 'Ese pendiente no es una solicitud' using errcode = '22023';
  end if;
  if app.solicitud_ya_registrada_por_mi(p) then
    s := app.registrar_solicitud(p, 'sin_imprimir', null, null, null);
    return jsonb_build_object('pendiente_id', p.id, 'solicitud', to_jsonb(s), 'repetida', true);
  end if;
  s := app.registrar_solicitud(p, 'sin_imprimir', null, null, p_clave);
  return jsonb_build_object('pendiente_id', p.id, 'solicitud', to_jsonb(s), 'repetida', false);
end $function$
;
comment on function app.fn_pendiente_solicitar(uuid, uuid) is
  'guardado: solo pide lo que sigue por pedir, con el renglón apartado; si otra persona ya lo pidió o lo cerró, dice quién';
comment on function app.fn_resolver_pendiente(uuid, text) is
  'guardado: es app.fn_decidir_pendiente con «hecho»; si otra persona ya lo cerró, dice quién y cuándo';

create or replace function app.fn_agregar_resultado_pendiente(p_pendiente uuid, p_texto text, p_clave_idempotencia uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_texto text := nullif(regexp_replace(trim(coalesce(p_texto, '')), '\s+', ' ', 'g'), '');
  p public.pendientes;
  r public.pendiente_resultados_agregados;
begin
  perform app.exigir_quien_completa();
  if p_clave_idempotencia is not null then
    select * into r from public.pendiente_resultados_agregados x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave_idempotencia;
    if r.id is not null then
      if r.pendiente_id <> p_pendiente then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return jsonb_build_object('agregado', to_jsonb(r), 'repetido', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio
   for share;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  if p.estado <> 'resuelto' then
    raise exception 'Solo a un pendiente ya cerrado como hecho' using errcode = 'P0001';
  end if;
  -- 1384: si lo deshicieron mientras se escribía, la nota quedaría en una fila que ya nadie ve.
  if exists (select from public.pendientes x
              where x.anterior_id = p.id and x.tipo = p.tipo and x.servicio_id = v_servicio) then
    raise exception 'Ese pendiente se deshizo y sigue abierto: anótalo ahí' using errcode = 'P0001';
  end if;
  if v_texto is null then
    raise exception 'Escribe la nota' using errcode = '22023', hint = 'falta_resultado';
  end if;
  if length(v_texto) > 300 or v_texto ~ '[[:cntrl:]]' then
    raise exception 'La nota cabe en 300 letras' using errcode = '22023';
  end if;
  insert into public.pendiente_resultados_agregados
    (unidad_id, servicio_id, estancia_id, pendiente_id, texto, clave_idempotencia, creado_por)
  values (p.unidad_id, p.servicio_id, p.estancia_id, p.id, v_texto, p_clave_idempotencia, app.personal_actual())
  returning * into r;
  return jsonb_build_object('agregado', to_jsonb(r), 'repetido', false);
end $function$;
comment on function app.fn_agregar_resultado_pendiente(uuid, text, uuid) is
  'guardado: agrega un renglón a un pendiente hecho, con quién y cuándo; no reescribe el cierre (0671, 0979, 1384)';

-- Asignar dice si cambió algo: sin cambio (ya lo tenía esa persona) no hay nada propio que deshacer.
create or replace function app.fn_asignar_pendiente(p_pendiente uuid, p_para uuid DEFAULT NULL::uuid, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_jefe boolean := app.es_jefe();
  v_yo public.personal;
  v_para public.personal;
  v_previa public.pendiente_asignaciones;
  v_asig public.pendiente_asignaciones;
  v_prioridad uuid;
  v_dirigido jsonb;
  p public.pendientes;
begin
  select * into v_yo from public.personal x
   where x.id = app.personal_actual() and x.servicio_id = v_servicio and x.activo;
  if not v_jefe and (v_yo.id is null or v_yo.tipo <> 'medico_base') then
    raise exception 'Solo el jefe o un médico de base asigna pendientes' using errcode = '42501';
  end if;
  if p_clave is not null then
    select * into v_asig from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.clave_idempotencia = p_clave;
    if v_asig.id is not null then
      return jsonb_build_object('pendiente_id', v_asig.pendiente_id, 'asignada_a', v_asig.asignada_a,
                                'repetida', true, 'cambio', true);
    end if;
  end if;
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(p.estancia_id);
  -- 1384: si ese cierre se deshizo, es el que sigue abierto.
  select * into p from public.pendientes x
   where x.id = app.pendiente_de_ahora(p_pendiente, v_servicio) and x.servicio_id = v_servicio for update;
  if p.estado <> 'abierto' then
    -- Asignar algo ya cerrado no tiene «lo mismo que había»: siempre se dice quién lo cerró.
    perform app.rechazar_ya_hecho(
      case when p.cierre_decision = 'anulado' then 'anulado'
           when p.estado = 'cancelado' then 'no_aplica' else 'cerrado' end,
      p.cerrado_por, p.cerrado_en, v_servicio);
  end if;
  if p_para is not null then
    v_para := app.residente_activo(v_servicio, p_para);
    if v_para.id is null then
      raise exception 'Elige un residente activo del servicio' using errcode = '22023';
    end if;
  end if;
  select r.id into v_prioridad from public.pendiente_prioridades r
   where r.servicio_id = v_servicio and r.pendiente_id = p.id and r.retirada_en is null;
  if v_prioridad is not null then
    if not v_jefe then
      raise exception 'Es prioritario del jefe: lo dirige el jefe' using errcode = '42501';
    end if;
    v_dirigido := app.fn_prioridad_dirigir(v_prioridad, p_para);
    return jsonb_build_object('pendiente_id', p.id, 'asignada_a', p_para, 'repetida', false, 'prioritario', true,
                              'cambio', v_dirigido -> 'cambio');
  end if;
  select * into v_previa from public.pendiente_asignaciones a
   where a.servicio_id = v_servicio and a.pendiente_id = p.id and a.retirada_en is null
     for update;
  if v_previa.asignada_a is not distinct from p_para then
    return jsonb_build_object('pendiente_id', p.id, 'asignada_a', p_para, 'repetida', true, 'cambio', false);
  end if;
  if v_previa.id is not null then
    update public.pendiente_asignaciones set retirada_en = now(), retirada_por = v_yo.id
     where id = v_previa.id and servicio_id = v_servicio;
  end if;
  if p_para is not null then
    insert into public.pendiente_asignaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, clave_idempotencia)
    values (p.unidad_id, v_servicio, p.id, p.estancia_id, p_para, v_yo.id,
            case when v_jefe then 'jefe' else 'medico_base' end, p_clave);
  end if;
  return jsonb_build_object('pendiente_id', p.id, 'asignada_a', p_para, 'repetida', false, 'cambio', true);
end $function$;

CREATE OR REPLACE FUNCTION app.fn_anular_pendiente(p_pendiente uuid, p_motivo text, p_detalle text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  v_detalle text := left(nullif(regexp_replace(trim(coalesce(p_detalle, '')), '\s+', ' ', 'g'), ''), 120);
  v_texto text;
begin
  if p_motivo is null or p_motivo not in ('repetido', 'paciente_equivocado', 'no_se_pidio', 'otro') then
    raise exception 'Elige el motivo' using errcode = '22023';
  end if;
  if v_detalle ~ '[[:cntrl:]]' then
    raise exception 'Motivo inválido' using errcode = '22023';
  end if;
  if p_motivo = 'otro' and v_detalle is null then
    raise exception 'Escribe el motivo' using errcode = '22023';
  end if;
  v_texto := case p_motivo
    when 'repetido' then 'Repetido'
    when 'paciente_equivocado' then 'Paciente equivocado'
    when 'no_se_pidio' then 'No se pidió'
    else v_detalle end;

  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  -- Mismo orden de candados que las demás operaciones: estancia y luego sus filas hijas.
  e := app.censo_tomar_estancia(v_estancia);
  -- 1384: si ese cierre se deshizo, es el que sigue abierto.
  select * into p from public.pendientes x
   where x.id = app.pendiente_de_ahora(p_pendiente, v_servicio) and x.servicio_id = v_servicio for update;
  if p.estado <> 'abierto' then
    -- Ya anulado: lo mismo (lo anulara quien lo anulara, el resultado es el que se pidió).
    if p.cierre_decision = 'anulado' then
      return jsonb_build_object('pendiente', to_jsonb(p), 'repetido', true);
    end if;
    perform app.rechazar_ya_hecho(
      case when p.estado = 'cancelado' then 'no_aplica' else 'cerrado' end,
      p.cerrado_por, p.cerrado_en, v_servicio);
  end if;
  if p.tipo in ('a_cargo_otro_servicio', 'envio_tercer_nivel') then
    raise exception 'Ese pendiente se cierra con su propia operación' using errcode = '22023';
  end if;
  -- 0971: el cierre de la cirugía solo sale de Quirófano (cerrar, suspender o cancelar).
  if app.pendiente_es_cierre_de_cirugia(p) then
    raise exception 'Esta cirugía no se anula: ciérrala, suspéndela o cancélala en Quirófano'
      using errcode = 'P0001', hint = 'se_cierra_haciendo';
  end if;
  if not app.es_jefe() then
    if app.pendiente_nace_solo(p) or app.pendiente_pedido_de_nuevo(p) then
      raise exception 'Este pendiente nació solo: solo el jefe lo anula' using errcode = '42501';
    end if;
    if p.creado_por is null or p.creado_por is distinct from app.personal_actual() then
      raise exception 'Solo quien lo agregó (o el jefe) puede anularlo' using errcode = '42501';
    end if;
    if now() >= p.creado_en + interval '10 minutes' then
      raise exception 'Ya pasó el tiempo para anularlo; pídeselo al jefe' using errcode = 'P0001';
    end if;
  end if;

  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'anulado', cierre_nota = v_texto,
         datos = datos || jsonb_build_object('anulado',
                   jsonb_strip_nulls(jsonb_build_object('motivo', p_motivo, 'detalle', v_detalle)))
   where id = p.id and servicio_id = v_servicio
  returning * into p;
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('pendiente', to_jsonb(p), 'repetido', false);
end $function$
;
comment on function app.fn_anular_pendiente(uuid, text, text) is
  'guardado: solo anula lo que sigue abierto, con el renglón apartado; si otra persona ya lo cerró, dice quién y cuándo';

-- «Deshacer» de asignar: regresa a quien lo tenía antes de ese cambio, si nadie lo cambió después. Vale también si en medio
-- se completó y se deshizo: es el mismo pendiente, en la fila que sigue.
create function app.fn_deshacer_asignacion(p_pendiente uuid, p_quedo uuid default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_filas uuid[];
  p public.pendientes;
  a public.pendiente_asignaciones;
  antes public.pendiente_asignaciones;
  m public.pendiente_tomas;
  r jsonb;
  v_en timestamptz;
  v_por uuid;
begin
  -- Quién puede, lo mismo que al asignar.
  if not app.es_jefe() and not exists (select from public.personal x
                                        where x.id = v_yo and x.servicio_id = v_servicio and x.activo
                                          and x.tipo = 'medico_base') then
    raise exception 'Solo el jefe o un médico de base asigna pendientes' using errcode = '42501';
  end if;
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(p.estancia_id);
  select * into p from public.pendientes x
   where x.id = app.pendiente_de_ahora(p_pendiente, v_servicio) and x.servicio_id = v_servicio for update;
  r := app.guardado_repetido(p_clave, 'deshacer_asignacion',
    jsonb_build_object('pendiente', p_pendiente, 'quedo', p_quedo));
  if r is not null then
    return r || jsonb_build_object('repetido', true);
  end if;
  if p.estado <> 'abierto' then
    perform app.rechazar_ya_hecho(
      case when p.cierre_decision = 'anulado' then 'anulado' when p.estado = 'cancelado' then 'no_aplica'
           else 'cerrado' end, p.cerrado_por, p.cerrado_en, v_servicio);
  end if;
  if not app.es_jefe() and exists (select from public.pendiente_prioridades x
                                    where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.retirada_en is null) then
    raise exception 'Es prioritario del jefe: lo dirige el jefe' using errcode = '42501';
  end if;
  v_filas := app.pendiente_con_lo_deshecho(p);
  select * into a from public.pendiente_asignaciones x
   where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.retirada_en is null for update;
  -- La que estaba: la que se retiró en ese mismo cambio (no la que solo pasó a la fila que sigue al deshacer un cierre).
  select * into antes from public.pendiente_asignaciones x
   where x.servicio_id = v_servicio and x.pendiente_id = any (v_filas) and x.retirada_en is not null
     and (a.id is null or x.retirada_en = a.asignada_en)
     and not exists (select from public.pendiente_asignaciones y
                      where y.servicio_id = v_servicio and y.pendiente_id = any (v_filas) and y.id <> x.id
                        and y.asignada_a = x.asignada_a and y.asignada_en = x.asignada_en and y.creado_en > x.creado_en)
   order by x.retirada_en desc, x.asignada_en desc limit 1;
  v_en := coalesce(a.asignada_en, antes.retirada_en);
  v_por := case when a.id is null then antes.retirada_por else a.asignada_por end;
  if v_en is null or a.asignada_a is distinct from p_quedo or v_yo is distinct from v_por then
    perform app.rechazar_por_cambio(app.persona_breve(v_por, v_servicio), 'ya cambió a quién le toca: se queda como está');
  end if;
  if v_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; asígnalo de nuevo' using errcode = 'P0001';
  end if;
  -- Quien ya lo lleva, o ya dijo por qué no se pudo, lo hizo por esa asignación.
  select * into m from public.pendiente_tomas x
   where x.servicio_id = v_servicio and x.pendiente_id = any (v_filas) and x.origen = 'prioritario' and x.tomada_en > v_en
     and x.persona_id is distinct from v_yo order by x.tomada_en limit 1;
  if m.id is not null then
    perform app.rechazar_por_cambio(app.persona_breve(m.persona_id, v_servicio), 'ya dijo «Voy yo»: se queda como está');
  end if;
  select x.persona_id into v_por from public.prioridad_no_se_pudo x
    join public.pendiente_prioridades q on q.id = x.prioridad_id and q.servicio_id = x.servicio_id
   where x.servicio_id = v_servicio and q.pendiente_id = p.id and x.registrado_en > v_en
     and x.persona_id is distinct from v_yo
     -- La que vuelve al deshacer un egreso no es nueva.
     and not exists (select from public.prioridad_no_se_pudo y
                      where y.servicio_id = v_servicio and y.prioridad_id = x.prioridad_id and y.id <> x.id
                        and y.registrado_en = x.registrado_en and y.creado_en < x.creado_en)
   order by x.registrado_en limit 1;
  if found then
    perform app.rechazar_por_cambio(app.persona_breve(v_por, v_servicio), 'ya dijo que no se pudo: se queda como está');
  end if;
  -- Quien se fue del servicio ya no lo puede tener: queda para quien lo tome.
  if antes.id is not null and (app.residente_activo(v_servicio, antes.asignada_a)).id is null then
    antes := null;
  end if;
  if a.id is not null then
    update public.pendiente_asignaciones set retirada_en = now(), retirada_por = v_yo where id = a.id and servicio_id = v_servicio;
  end if;
  if antes.id is not null then
    insert into public.pendiente_asignaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, asignada_en, vista_en)
    values (p.unidad_id, v_servicio, p.id, p.estancia_id, antes.asignada_a, antes.asignada_por, antes.origen,
            antes.asignada_en, antes.vista_en);
  end if;
  -- Un prioritario que alguien ya llevaba: reasignarlo se lo soltó (0380). Vuelve a ser suyo.
  select * into m from public.pendiente_tomas x
   where x.servicio_id = v_servicio and x.pendiente_id = any (v_filas) and x.soltada_en = v_en and x.soltada_motivo = 'reasignada'
     and not exists (select from public.pendiente_tomas y
                      where y.servicio_id = v_servicio and y.pendiente_id = p.id and y.soltada_en is null)
   order by x.tomada_en desc limit 1;
  if m.id is not null then
    insert into public.pendiente_tomas
      (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, origen, tomada_en, ultimo_avance_en)
    values (m.unidad_id, m.servicio_id, p.id, m.estancia_id, m.persona_id, 'prioritario', m.tomada_en,
            m.ultimo_avance_en);
  end if;
  -- Reasignarlo atendió su «No se pudo»: vuelve a esperar al jefe.
  insert into public.prioridad_no_se_pudo (unidad_id, servicio_id, prioridad_id, persona_id, motivo, nota, registrado_en)
  select x.unidad_id, x.servicio_id, x.prioridad_id, x.persona_id, x.motivo, x.nota, x.registrado_en
    from public.prioridad_no_se_pudo x
    join public.pendiente_prioridades q on q.id = x.prioridad_id and q.servicio_id = x.servicio_id
   where x.servicio_id = v_servicio and q.pendiente_id = p.id and q.retirada_en is null
     and x.atendido_en = v_en and x.decision = 'reasignar'
  on conflict do nothing;
  return app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', p.id, 'asignada_a', antes.asignada_a))
         || jsonb_build_object('repetido', false);
end $$;
comment on function app.fn_deshacer_asignacion(uuid, uuid, uuid) is
  'guardado: solo regresa la asignación que hizo esa persona; si otra la cambió, no escribe y lo dice';

-- «Deshacer» de una foto recién guardada en un pendiente: se anula, no se borra. Después de 10 minutos, solo el jefe.
create function app.fn_deshacer_foto(p_archivo uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  j public.adjuntos;
  a public.archivos;
  p public.pendientes;
  v_motivo constant text := 'Se deshizo al guardarla';
begin
  select x.* into j from public.adjuntos x
   where x.archivo_id = p_archivo and x.servicio_id = v_servicio and x.pendiente_id is not null;
  if j.id is null then
    raise exception 'Foto no encontrada' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(j.estancia_id);
  select * into a from public.archivos x where x.id = p_archivo and x.servicio_id = v_servicio for update;
  if j.creado_por is distinct from v_yo then
    raise exception 'Solo quien la tomó puede deshacerla' using errcode = '42501';
  end if;
  if a.anulado_en is not null and a.anulado_motivo is distinct from v_motivo then
    perform app.rechazar_por_cambio(app.quien_lo_anulo('archivos', a.id), 'ya anuló esa foto');
  elsif a.anulado_en is not null then
    return jsonb_build_object('archivo_id', a.id, 'repetido', true);
  end if;
  if a.subido_en is null or a.subido_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; pídele al jefe que la anule' using errcode = 'P0001';
  end if;
  -- Con ella ya quedó hecho (o la pide, y es la única): primero se deshace el pendiente.
  select * into p from public.pendientes x where x.id = j.pendiente_id and x.servicio_id = v_servicio;
  if (app.pendiente_siguiente(p)).id is not null then
    p := app.pendiente_siguiente(p);
  end if;
  if p.estado = 'resuelto' and p.cerrado_en >= a.subido_en and p.cerrado_por is distinct from v_yo then
    perform app.rechazar_por_cambio(app.persona_breve(p.cerrado_por, v_servicio), 'ya lo completó con esta foto: se queda');
  elsif p.estado = 'resuelto' and p.cerrado_en >= a.subido_en then
    raise exception 'El pendiente ya quedó hecho con esta foto: se queda' using errcode = 'P0001';
  end if;
  update public.archivos set anulado_en = now(), anulado_motivo = v_motivo where id = a.id and servicio_id = v_servicio;
  return jsonb_build_object('archivo_id', a.id, 'repetido', false);
end $$;
comment on function app.fn_deshacer_foto(uuid) is
  'guardado: solo anula la foto que esa persona acaba de guardar; si el pendiente ya quedó hecho con ella, no';

-- ¿Este pendiente quedó hecho con algún número de esa captura? (los que pedía, o la que solo esperaba su foto).
create function app.pendiente_usa_captura(p public.pendientes, p_capturada_en timestamptz, p_labs text[]) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((p.datos ->> 'resultado_en')::timestamptz = p_capturada_en, false)
      or exists (select from jsonb_each(coalesce(p.datos -> 'capturados', '{}')) k
                  where k.value ->> 'laboratorio_id' = any (p_labs))
$$;

-- Hb, TP y plaquetas vigentes: lo que cierra «Laboratorios prequirúrgicos» (app.censo_capturar_fijos).
create function app.labs_prequirurgicos_completos(p_estancia uuid) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select v -> 'hb' <> 'null' and v -> 'tp' <> 'null' and v -> 'plaquetas' <> 'null'
    from app.censo_labs_vigentes(p_estancia) v
$$;

create function app.rechazar_captura_usada(p public.pendientes) returns void
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.rechazar_por_cambio(app.persona_breve(p.cerrado_por, p.servicio_id),
                                  'ya terminó «' || app.texto_breve_pendiente(p) || '» con estos números: se quedan');
end $$;

-- «Deshacer» de una captura de laboratorios: anula esos números y su hoja, y regresa los pendientes a como estaban.
create function app.fn_deshacer_bateria(p_bateria uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_motivo constant text := 'Se deshizo la captura';
  b public.baterias_laboratorio;
  x public.pendientes;
  v_labs text[];
  v_completos boolean;
  v_reabiertos uuid[] := '{}';
  v_quien jsonb;
  v_puso jsonb;
  v_id uuid;
begin
  select * into b from public.baterias_laboratorio y where y.id = p_bateria and y.servicio_id = v_servicio;
  if b.id is null then
    raise exception 'Captura no encontrada' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(b.estancia_id);
  if b.capturado_por is distinct from v_yo then
    raise exception 'Solo quien la capturó puede deshacerla' using errcode = '42501';
  end if;
  -- Ya la había deshecho ella (es la única que deja ese motivo).
  if exists (select from public.laboratorios l
              where l.bateria_id = b.id and l.servicio_id = v_servicio and l.anulado_motivo = v_motivo)
     or exists (select from public.laboratorios_personalizados l
                 where l.bateria_id = b.id and l.servicio_id = v_servicio and l.anulado_motivo = v_motivo) then
    for x in select * from public.pendientes y
              where y.servicio_id = v_servicio and y.estancia_id = b.estancia_id and y.estado = 'resuelto' and y.cerrado_por = v_yo
                and y.cerrado_en = b.creado_en order by y.creado_en, y.id loop
      perform app.rechazar_si_lo_rehicieron(x);
    end loop;
    return jsonb_build_object('bateria_id', b.id, 'repetido', true, 'reabiertos', '[]'::jsonb);
  end if;
  -- Alguien ya anuló alguno: lo que quedó no es lo que ella guardó.
  select app.quien_lo_anulo(l.tabla, l.id) into v_quien
    from (select 'laboratorios' as tabla, y.id, y.anulado_en from public.laboratorios y
           where y.bateria_id = b.id and y.servicio_id = v_servicio and y.anulado_en is not null
          union all
          select 'laboratorios_personalizados', y.id, y.anulado_en from public.laboratorios_personalizados y
           where y.bateria_id = b.id and y.servicio_id = v_servicio and y.anulado_en is not null) l
   order by l.anulado_en, l.id limit 1;
  if found and not coalesce((v_quien ->> 'tu')::boolean, false) then
    perform app.rechazar_por_cambio(v_quien, 'ya anuló esos números: se quedan como están. Corrígelo en Laboratorios');
  end if;
  if b.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; corrígelos en Laboratorios' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(l.id::text), '{}') into v_labs
    from public.laboratorios l where l.bateria_id = b.id and l.servicio_id = v_servicio;
  -- 1384: lo que otra persona ya terminó con estos números (los que faltaban, su foto o atender el valor) se queda, y
  -- con él los números.
  for x in select * from public.pendientes y
            where y.servicio_id = v_servicio and y.estancia_id = b.estancia_id and y.estado = 'resuelto'
              and y.cerrado_por <> v_yo
              and (y.datos ->> 'laboratorio_id' = any (v_labs) or app.pendiente_usa_captura(y, b.creado_en, v_labs))
              and (app.pendiente_siguiente(y)).id is null
            order by y.cerrado_en, y.id limit 1
  loop
    perform app.rechazar_captura_usada(x);
  end loop;
  -- La hoja que otra persona ya le puso a esta toma se quedaría sin sus números.
  select j.creado_por into v_id from public.adjuntos j
    join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
   where j.bateria_id = b.id and j.servicio_id = v_servicio and j.creado_por is distinct from v_yo
     and a.anulado_en is null and a.subido_en is not null
   order by a.subido_en limit 1;
  if found then
    perform app.rechazar_por_cambio(app.persona_breve(v_id, v_servicio), 'ya le puso su hoja a estos números: se quedan');
  end if;
  -- «Corregir Hb 6.5»: nació de estos números y sin ellos no tiene motivo. Si alguien ya lo atendió o le puso algo que se
  -- perdería (una foto, su solicitud, por qué no se pudo, que por eso no se programe), los números se quedan. Que esté
  -- asignado, sea prioritario o alguien diga «Voy yo» no lo impide: se cierra y ahí mismo dice por qué.
  for x in select * from public.pendientes y
            where y.servicio_id = v_servicio and y.estancia_id = b.estancia_id and y.datos ? 'lab_grave'
              and y.datos ->> 'laboratorio_id' = any (v_labs)
              and (y.estado = 'abierto' or y.estado = 'resuelto' and y.cerrado_por = v_yo
                                           and (app.pendiente_siguiente(y)).id is null)
            order by y.creado_en, y.id
  loop
    if x.estado = 'resuelto' then
      raise exception 'Ya marcaste hecho «%»: deshazlo primero', app.texto_breve_pendiente(x) using errcode = 'P0001';
    end if;
    v_puso := app.quien_le_puso_algo(x);
    if v_puso is not null then
      perform app.rechazar_por_cambio(v_puso -> 'por', 'ya le puso algo a «' || app.texto_breve_pendiente(x)
        || '», que salió de estos números: se quedan. Corrígelos en Laboratorios');
    end if;
  end loop;
  select l.corregido_por into v_id from public.laboratorios_personalizados l
   where l.bateria_id = b.id and l.servicio_id = v_servicio and l.corregido_por is distinct from v_yo and l.corregido_en is not null
   order by l.corregido_en limit 1;
  if found then
    perform app.rechazar_por_cambio(app.persona_breve(v_id, v_servicio), 'ya corrigió estos laboratorios: se quedan');
  end if;

  v_completos := app.labs_prequirurgicos_completos(b.estancia_id);
  update public.laboratorios set anulado_en = now(), anulado_motivo = v_motivo
   where bateria_id = b.id and servicio_id = v_servicio and anulado_en is null;
  update public.laboratorios_personalizados set anulado_en = now(), anulado_motivo = v_motivo, anulado_por = v_yo
   where bateria_id = b.id and servicio_id = v_servicio and anulado_en is null;
  update public.archivos a set anulado_en = now(), anulado_motivo = v_motivo
    from public.adjuntos j
   where j.bateria_id = b.id and j.servicio_id = v_servicio and a.id = j.archivo_id and a.servicio_id = v_servicio
     and j.creado_por = v_yo and a.anulado_en is null;
  perform app.censo_actualizar_hb(b.estancia_id);

  v_completos := v_completos and not app.labs_prequirurgicos_completos(b.estancia_id);

  -- Lo que se cerró con estos números vuelve a quedar abierto, si nadie siguió con él.
  for x in select * from public.pendientes y
            where y.servicio_id = v_servicio and y.estancia_id = b.estancia_id and y.estado = 'resuelto'
              and (y.cerrado_por = v_yo and y.cerrado_en = b.creado_en
                     and y.tipo = any (app.tipos_que_cierra_la_bateria() || 'lab_especial'::public.tipo_pendiente)
                   or y.cerrado_por = v_yo and app.pendiente_usa_captura(y, b.creado_en, v_labs)
                   -- Los prequirúrgicos los cierra la captura que los completa: sin estos números ya no lo están.
                   or v_completos and y.tipo = 'labs_prequirurgicos' and y.cerrado_en >= b.creado_en)
              and (app.pendiente_siguiente(y)).id is null
            order by y.creado_en, y.id
  loop
    if x.cerrado_por is distinct from v_yo then
      perform app.rechazar_captura_usada(x);
    end if;
    v_reabiertos := v_reabiertos || (app.pendiente_deshacer(v_servicio, x.id, null, false) -> 'pendiente' ->> 'id')::uuid;
  end loop;
  -- Los números que ya no valen dejan de contar en lo que sigue abierto.
  update public.pendientes y
     set datos = (y.datos - 'capturados' - 'resultado_en')
                 || case when y.datos ? 'capturados' and q.quedan <> '{}'
                         then jsonb_build_object('capturados', q.quedan) else '{}' end
                 || case when y.datos ? 'resultado_en' and (y.datos ->> 'resultado_en')::timestamptz <> b.creado_en
                         then jsonb_build_object('resultado_en', y.datos -> 'resultado_en') else '{}' end
    from (select z.id, coalesce(jsonb_object_agg(k.key, k.value)
                                  filter (where not k.value ->> 'laboratorio_id' = any (v_labs)), '{}') as quedan
            from public.pendientes z
            left join lateral jsonb_each(coalesce(z.datos -> 'capturados', '{}')) k on true
           where z.servicio_id = v_servicio and z.estancia_id = b.estancia_id and z.estado = 'abierto'
           group by z.id) q
   where y.id = q.id and y.servicio_id = v_servicio and (y.datos ? 'capturados' or y.datos ? 'resultado_en');
  -- «Corregir …»: se retira el que nació con esos números y vuelve el que ellos habían retirado. Queda como anulado, con
  -- su explicación, a la vista de quien lo tenía asignado: no cuenta como hecho.
  update public.pendientes y
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = v_yo, cierre_decision = 'anulado',
         cierre_nota = 'Se deshizo la captura: ese número ya no vale'
   where y.servicio_id = v_servicio and y.estancia_id = b.estancia_id and y.estado = 'abierto' and y.datos ? 'lab_grave'
     and y.datos ->> 'laboratorio_id' = any (v_labs);
  -- Los avisos con esos números se retiran; el siguiente número bajo vuelve a avisar.
  update public.notificaciones y
     set resuelta_en = coalesce(y.resuelta_en, now()), clave_dedupe = left(y.clave_dedupe || ':deshecho:' || b.id, 200)
   where y.servicio_id = v_servicio and y.recurso_tipo = 'estancia' and y.recurso_id = b.estancia_id
     and y.tipo in ('valorar_transfusion', 'labs_alterados_programado', 'hb_posquirurgica_baja') and y.creado_en = b.creado_en;
  for x in select * from public.pendientes y
            where y.servicio_id = v_servicio and y.estancia_id = b.estancia_id and y.estado = 'cancelado' and y.datos ? 'lab_grave'
              and y.cerrado_por is null and y.cerrado_en = b.creado_en and (app.pendiente_siguiente(y)).id is null
              -- Solo si el valor vigente sigue siendo grave: otra captura pudo corregirlo.
              and exists (select from jsonb_array_elements(app.labs_graves(app.config_censo(v_servicio),
                                                                           app.censo_labs_vigentes(b.estancia_id))) g
                           where g ->> 'clave' = y.datos ->> 'lab_grave')
            order by y.creado_en, y.id
  loop
    -- Otra captura ya dejó el suyo: vale ese, y volver al de antes lo escondería.
    select l.capturado_por into v_id from public.pendientes z
      join public.laboratorios l on l.id::text = z.datos ->> 'laboratorio_id' and l.servicio_id = z.servicio_id
     where z.servicio_id = v_servicio and z.estancia_id = b.estancia_id and z.estado = 'abierto'
       and z.datos ->> 'lab_grave' = x.datos ->> 'lab_grave' limit 1;
    if found then
      perform app.rechazar_por_cambio(app.persona_breve(v_id, v_servicio),
                                      'ya capturó otro número después: estos se quedan. Corrígelos en Laboratorios');
    end if;
    perform app.pendiente_reabrir(x.id, v_servicio, null);
  end loop;
  perform app.permisos_vuelven(b.estancia_id, v_servicio, b.creado_en);
  perform app.recalcular_estado(b.estancia_id);
  return jsonb_build_object('bateria_id', b.id, 'repetido', false, 'reabiertos', to_jsonb(v_reabiertos));
end $$;
comment on function app.fn_deshacer_bateria(uuid) is
  'guardado: solo anula los números que esa persona acaba de capturar; si otra los anuló, los corrigió o ya los usó, no escribe y dice quién';

-- Capturar resultados desde una fila que ya se deshizo cierra la que sigue abierta.
CREATE OR REPLACE FUNCTION app.fn_capturar_bateria(p_estancia uuid, p_tomado_en timestamp with time zone, p_clave_idempotencia uuid, p_fijos jsonb DEFAULT '{}'::jsonb, p_otros jsonb DEFAULT '[]'::jsonb, p_con_hora boolean DEFAULT false, p_contexto contexto_laboratorio DEFAULT NULL::contexto_laboratorio, p_cirugia uuid DEFAULT NULL::uuid, p_pendiente uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  -- 1384: si ese cierre se deshizo, el que sigue abierto.
  v_pendiente uuid := coalesce(app.pendiente_de_ahora(p_pendiente, e.servicio_id), p_pendiente);
  b public.baterias_laboratorio;
  f jsonb := coalesce(p_fijos, '{}'::jsonb);
  o jsonb := coalesce(p_otros, '[]'::jsonb);
  v_hb numeric;
  v_tp numeric;
  v_plt numeric;
  v_glu numeric;
  v_tsh numeric;
  v_nuevos numeric;
  r jsonb := null;
  x jsonb;
  v_nombre text;
  v_valor text;
  v_unidad text;
  v_vistos text[] := '{}';
  v_ids jsonb := '[]'::jsonb;
  lp public.laboratorios_personalizados;
  v_p public.pendientes;
  v_ya jsonb := null;
  v_contexto public.contexto_laboratorio := p_contexto;
  v_cierra boolean;
  v_ampliado uuid;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de la captura' using errcode = '22023';
  end if;
  -- El pendiente que se recaba: de esta estancia (y por ella, del servicio de la sesión).
  if v_pendiente is not null then
    select * into v_p from public.pendientes x
     where x.id = v_pendiente and x.servicio_id = e.servicio_id and x.estancia_id = e.id for update;
    if v_p.id is null then
      raise exception 'Pendiente no encontrado' using errcode = 'P0002';
    end if;
    if not (v_p.tipo = any (app.tipos_que_cierra_la_bateria())
            or (v_p.tipo = 'lab_especial' and v_p.datos ? 'estudios')) then
      raise exception 'Ese pendiente no se cierra capturando laboratorios' using errcode = '22023';
    end if;
    if v_p.tipo = 'hb_posquirurgica' then
      v_contexto := coalesce(v_contexto, 'posquirurgico');
    end if;
  end if;
  -- 0962: lo que se capture aquí cuenta para el laboratorio con estudios que se recaba.
  perform set_config('argus.lab_de_pendiente', coalesce(v_p.id::text, ''), true);
  select * into b from public.baterias_laboratorio where clave_idempotencia = p_clave_idempotencia and servicio_id = e.servicio_id;
  if found then
    if b.estancia_id <> e.id then
      raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'bateria_id', b.id, 'repetido', true, 'tomado_en', b.tomado_en, 'contexto', b.contexto,
      'cirugia_id', b.cirugia_id,
      'laboratorio_id', (select l.id from public.laboratorios l where l.bateria_id = b.id and l.servicio_id = e.servicio_id
                          order by l.secuencia limit 1),
      'otros', (select coalesce(jsonb_agg(l.id order by l.secuencia), '[]'::jsonb)
                  from public.laboratorios_personalizados l where l.bateria_id = b.id and l.servicio_id = e.servicio_id),
      'alertas', '[]'::jsonb, 'estado', e.estado,
      'pendiente', app.lab_pendiente_respuesta(e, v_pendiente, null),
      'labs_abiertos', app.labs_abiertos(e, v_pendiente));
  end if;

  if jsonb_typeof(f) <> 'object' or jsonb_typeof(o) <> 'array' then
    raise exception 'Formato de la batería no reconocido' using errcode = '22023';
  end if;
  if exists (select from jsonb_object_keys(f) k
              where k not in ('hb', 'tp_seg', 'plaquetas', 'glucosa', 'tsh',
                              'inr', 'ttpa_seg', 'creatinina', 'pcr', 'procalcitonina')) then
    raise exception 'Laboratorio fijo desconocido (hb, tp_seg, plaquetas, glucosa, tsh, inr, ttpa_seg, creatinina, pcr, procalcitonina)'
      using errcode = '22023';
  end if;
  if exists (select from jsonb_each(f) k where jsonb_typeof(k.value) not in ('number', 'null')) then
    raise exception 'Los valores de los laboratorios fijos son números' using errcode = '22023';
  end if;
  v_hb := (f ->> 'hb')::numeric;
  v_tp := (f ->> 'tp_seg')::numeric;
  v_plt := (f ->> 'plaquetas')::numeric;
  v_glu := (f ->> 'glucosa')::numeric;
  v_tsh := (f ->> 'tsh')::numeric;
  v_nuevos := coalesce((f ->> 'inr')::numeric, (f ->> 'ttpa_seg')::numeric, (f ->> 'creatinina')::numeric,
                       (f ->> 'pcr')::numeric, (f ->> 'procalcitonina')::numeric);
  if v_plt is not null and v_plt <> trunc(v_plt) then
    raise exception 'Las plaquetas van en número entero' using errcode = '22023';
  end if;
  if jsonb_array_length(o) > 30 then
    raise exception 'Una batería lleva hasta 30 laboratorios agregados' using errcode = '22023';
  end if;
  if coalesce(v_hb, v_tp, v_plt, v_glu, v_tsh, v_nuevos) is null and jsonb_array_length(o) = 0 then
    raise exception 'Captura al menos un valor de laboratorio' using errcode = '22023';
  end if;

  -- Fecha primero (obligatoria, no futura, del internamiento), luego cada renglón agregado.
  perform app.censo_validar_toma(p_tomado_en, e.ingreso_en);
  for x in select value from jsonb_array_elements(o) loop
    if jsonb_typeof(x) <> 'object' then
      raise exception 'Formato de la batería no reconocido' using errcode = '22023';
    end if;
    v_nombre := app.texto_corto(x ->> 'nombre');
    v_valor := app.texto_corto(x ->> 'valor');
    v_unidad := app.texto_corto(x ->> 'unidad');
    perform app.lab_personalizado_validar(v_nombre, v_valor, v_unidad, p_tomado_en, e.ingreso_en);
    perform app.lab_otro_nuevo_valido(v_nombre, v_valor);
    if lower(v_nombre) = any (v_vistos) then
      raise exception '% está dos veces en la misma toma', v_nombre using errcode = '22023';
    end if;
    v_vistos := v_vistos || lower(v_nombre);
  end loop;

  -- Ya lo cerró otra persona (0591): los valores sí se guardan (son del paciente) y se dice quién.
  if v_p.id is not null and v_p.estado <> 'abierto' and v_p.cerrado_por is distinct from app.personal_actual() then
    v_ya := jsonb_build_object('por', app.persona_breve(v_p.cerrado_por, e.servicio_id), 'en', v_p.cerrado_en,
                               'estado', v_p.estado);
  end if;

  b := app.censo_nueva_bateria(e, p_tomado_en, p_con_hora, v_contexto, p_cirugia, p_clave_idempotencia);
  if coalesce(v_hb, v_tp, v_plt, v_glu, v_tsh) is not null then
    r := app.censo_capturar_fijos(e, b, v_hb, v_tp, v_plt::integer, v_glu, v_tsh, null,
                                    case when v_p.tipo = 'hb_posquirurgica' then v_p.id end);
  end if;
  v_ampliado := app.censo_capturar_ampliados(e, b, f);
  for x in select value from jsonb_array_elements(o) loop
    insert into public.laboratorios_personalizados
      (unidad_id, servicio_id, estancia_id, nombre, valor, unidad, tomado_en, capturado_por, capturado_sesion,
       bateria_id)
    values (e.unidad_id, e.servicio_id, e.id, app.texto_corto(x ->> 'nombre'), app.texto_corto(x ->> 'valor'),
            app.texto_corto(x ->> 'unidad'), b.tomado_en, app.personal_actual(), auth.uid(), b.id)
    returning * into lp;
    v_ids := v_ids || to_jsonb(lp.id);
  end loop;

  -- El pendiente que se recababa se cierra con lo suyo, aunque la regla por tipo no lo alcance.
  if v_p.id is not null then
    select * into v_p from public.pendientes where id = v_p.id and servicio_id = e.servicio_id;
    v_cierra := case v_p.tipo
      when 'hb_posquirurgica' then v_hb is not null
      when 'tomar_tsh' then v_tsh is not null
      when 'actualizar_labs' then true
      when 'labs_tomados' then true
      else false end;
    if v_p.estado = 'abierto' and v_cierra then
      update public.pendientes
         set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'hecho', cierre_nota = 'Resultados capturados'
       where id = v_p.id and servicio_id = e.servicio_id;
    end if;
  end if;

  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = p_estancia and servicio_id = b.servicio_id;
  return jsonb_build_object(
    'bateria_id', b.id, 'repetido', false, 'tomado_en', b.tomado_en, 'contexto', b.contexto,
    'cirugia_id', b.cirugia_id, 'laboratorio_id', coalesce(r ->> 'laboratorio_id', v_ampliado::text), 'otros', v_ids,
    'alertas', coalesce(r -> 'alertas', '[]'::jsonb), 'estado', e.estado,
    'pendiente', app.lab_pendiente_respuesta(e, v_pendiente, v_ya),
    'labs_abiertos', app.labs_abiertos(e, v_pendiente));
end $function$
;
comment on function app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid) is
  'guardado: agrega números, no reescribe los de nadie; si otra persona ya cerró el pendiente, los guarda y dice quién lo cerró';

CREATE OR REPLACE FUNCTION app.fn_capturar_valoracion(p_estancia uuid, p_tipo tipo_valoracion, p_resultado resultado_valoracion, p_fecha date DEFAULT NULL::date, p_riesgo text DEFAULT NULL::text, p_nota text DEFAULT NULL::text, p_clave_idempotencia uuid DEFAULT NULL::uuid, p_pendiente uuid DEFAULT NULL::uuid)
 RETURNS valoraciones
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v public.valoraciones;
  m public.pendientes;
  q public.pendientes;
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
  -- El pendiente que se cierra (0591): ya cerrado por otro → rechazo; por mí → mi valoración.
  if p_pendiente is not null then
    select * into q from public.pendientes x
     where x.id = app.pendiente_de_ahora(p_pendiente, v_servicio) and x.servicio_id = v_servicio and x.estancia_id = e.id
       and x.tipo::text = p_tipo::text
       for update;
    if q.id is null then
      raise exception 'Pendiente no encontrado' using errcode = 'P0002';
    end if;
    if app.pendiente_ya_cerrado_por_mi(q) then
      select * into v from public.valoraciones x
       where x.servicio_id = v_servicio and x.estancia_id = e.id and x.tipo = p_tipo
         and x.capturado_por = app.personal_actual() and x.anulado_en is null
       order by x.creado_en desc limit 1;
      if v.id is not null then
        return v;
      end if;
      raise exception 'Ese pendiente ya se cerró' using errcode = 'P0001';
    end if;
  end if;
  insert into public.valoraciones
    (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha, riesgo, nota, clave_idempotencia, capturado_por,
     valoro)
  values (e.unidad_id, e.servicio_id, e.id, p_tipo, p_resultado, v_fecha,
          left(nullif(trim(p_riesgo), ''), 60), v_nota, p_clave_idempotencia, app.personal_actual(),
          app.hilo_dueno(e.id, p_tipo))
  returning * into v;
  select * into m from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo::text = p_tipo::text and x.estado = 'abierto'
   for update;
  if m.id is not null then
    perform app.hilo_contestar_solicitud(m.id);
  end if;
  if p_resultado <> 'no_apto' then
    perform app.censo_cerrar_pendientes(e.id, array[p_tipo::text::public.tipo_pendiente], 'resuelto',
      'Valoración capturada: ' || case p_resultado when 'apto' then 'apto' else 'apto con recomendaciones' end);
    -- «Revisar si ya está en condiciones» era para esta revaloración: ya no hace falta.
    update public.pendientes h
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Ya lo revaloraron'
     where h.estado = 'abierto' and h.tipo = 'en_condiciones' and h.servicio_id = v_servicio
       and h.id in (select x.hijo_id from public.valoracion_pedidos x
                     where x.madre_id = m.id and x.servicio_id = v_servicio and x.retirado_en is null);
  elsif m.id is null and e.egreso_en is null then
    -- El no apto no se pierde: sin madre abierta (llegó con la valoración), se abre aquí.
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, datos, creado_por)
    values (e.unidad_id, e.servicio_id, e.id, p_tipo::text::public.tipo_pendiente, 'manual',
            jsonb_build_object('reabre', 'no_apto', 'valoracion_id', v.id), app.personal_actual())
    on conflict do nothing;
  end if;
  perform app.recalcular_estado(e.id);
  if m.id is not null then
    perform app.hilo_anotar_pelota(m.id);
  end if;
  return v;
end $function$
;
comment on function app.fn_capturar_valoracion(uuid, public.tipo_valoracion, public.resultado_valoracion, date, text, text, uuid, uuid) is
  'guardado: agrega una valoración; si otra persona ya cerró ese pendiente, no guarda y dice quién';

-- «Deshacer» de una valoración: además de anularla, el pendiente vuelve con lo suyo y su solicitud sigue esperando
-- respuesta (una copia: la contestada no se toca), sin imprimirla otra vez. Si no cerró ninguno, no abre ninguno.
create or replace function app.fn_deshacer_valoracion(p_valoracion uuid) returns public.valoraciones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_motivo constant text := 'Se deshizo';
  v public.valoraciones;
  w public.valoraciones;
  n public.pendientes;
  c public.pendientes;
  s public.pendiente_solicitudes;
  v_puso jsonb;
  v_cerro uuid[];
begin
  select * into v from public.valoraciones where id = p_valoracion and servicio_id = v_servicio;
  if not found then
    raise exception 'Valoración no encontrada' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(v.estancia_id);
  select * into v from public.valoraciones where id = p_valoracion and servicio_id = v_servicio for update;
  if v.capturado_por is distinct from v_yo and not app.es_jefe() then
    raise exception 'Solo quien la capturó (o el jefe) puede deshacerla' using errcode = '42501';
  end if;
  if v.anulado_en is not null then
    v_puso := app.quien_lo_anulo('valoraciones', v.id);
    if v.anulado_motivo = v_motivo and coalesce((v_puso ->> 'tu')::boolean, false) then
      for c in select y.* from public.pendiente_resultados z
                 join public.pendientes y on y.id = z.pendiente_id and y.servicio_id = z.servicio_id
                where z.servicio_id = v_servicio and z.valoracion_id = v.id order by y.creado_en, y.id loop
        perform app.rechazar_si_lo_rehicieron(c);
      end loop;
      return v;
    end if;
    perform app.rechazar_por_cambio(v_puso, 'ya anuló esa valoración: se queda como está');
  end if;
  if v.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; corrígela desde la ficha' using errcode = 'P0001';
  end if;
  select * into w from public.valoraciones x
   where x.servicio_id = v_servicio and x.estancia_id = v.estancia_id and x.tipo = v.tipo and x.secuencia > v.secuencia
     and x.anulado_en is null order by x.secuencia limit 1;
  if w.id is not null then
    perform app.rechazar_por_cambio(app.persona_breve(w.capturado_por, v_servicio), 'ya capturó otra valoración después: esta se queda como está');
  end if;

  -- Lo que cerró: el pendiente ligado a ella, y «Revisar si ya está en condiciones» («Ya lo revaloraron»).
  select coalesce(array_agg(x.id order by x.creado_en, x.id), '{}') into v_cerro
    from public.pendientes x
   where x.servicio_id = v_servicio and x.estancia_id = v.estancia_id and x.estado = 'resuelto' and x.cerrado_en = v.creado_en
     and (x.tipo::text = v.tipo::text
            and (exists (select from public.pendiente_resultados r
                          where r.servicio_id = v_servicio and r.pendiente_id = x.id and r.valoracion_id = v.id)
                 or (app.pendiente_siguiente(x)).id is null)
          or x.tipo = 'en_condiciones' and x.cierre_nota = 'Ya lo revaloraron' and (app.pendiente_siguiente(x)).id is null);
  -- El que seguía abierto (no apto) y ya se volvió a pedir.
  select * into n from public.pendientes x
   where x.servicio_id = v_servicio and x.estancia_id = v.estancia_id and x.tipo::text = v.tipo::text and x.estado = 'abierto'
   order by x.creado_en desc, x.id limit 1;
  s := app.solicitud_vigente(n.id);
  if s.heredada_de is null and s.creado_en > v.creado_en then
    perform app.rechazar_por_cambio(app.persona_breve(s.registrada_por, v_servicio), 'ya la volvió a pedir: esta se queda como está');
  end if;
  -- El que abrió ella misma, porque el «No apto» llegó sin que nadie lo hubiera pedido: se retira, si nadie lo ha tocado.
  if coalesce(n.datos ->> 'reabria', n.datos ->> 'reabre') = 'no_apto' and n.datos ->> 'valoracion_id' = v.id::text then
    v_puso := app.quien_le_puso_algo(n);
    if v_puso is not null then
      perform app.rechazar_por_cambio(v_puso -> 'por', 'ya le puso ' || (v_puso ->> 'que') || ' a «' || app.texto_breve_pendiente(n)
                                                       || '»: esta valoración se queda como está');
    end if;
    update public.pendientes set estado = 'cancelado', cerrado_en = now(), cerrado_por = v_yo, cierre_decision = 'anulado',
           cierre_nota = 'Se deshizo la valoración que lo abrió'
     where id = n.id and servicio_id = v_servicio;
  end if;

  update public.valoraciones set anulado_en = now(), anulado_motivo = v_motivo
   where id = v.id and servicio_id = v_servicio returning * into v;
  -- Al anular un «No apto» con otra que vale, el abierto se cierra solo (app.valoracion_anulada_no_apto): también vuelve.
  v_cerro := v_cerro || array(
    select x.id from public.pendientes x
     where x.servicio_id = v_servicio and x.estancia_id = v.estancia_id and x.tipo::text = v.tipo::text and x.estado = 'resuelto'
       and x.id = n.id and x.cierre_nota = 'Se anuló el «No apto»: vale la valoración anterior');
  for c in select x.* from unnest(v_cerro) with ordinality z (id, orden)
             join public.pendientes x on x.id = z.id and x.servicio_id = v_servicio order by z.orden loop
    perform app.pendiente_reabrir(c.id, v_servicio, null);
  end loop;
  perform app.permisos_vuelven(v.estancia_id, v_servicio, v.creado_en);
  perform app.recalcular_estado(v.estancia_id);

  select * into n from public.pendientes x
   where x.servicio_id = v_servicio and x.estancia_id = v.estancia_id and x.tipo::text = v.tipo::text and x.estado = 'abierto'
   order by x.creado_en desc, x.id limit 1;
  if n.id is not null then
    insert into public.pendiente_solicitudes
      (unidad_id, servicio_id, pendiente_id, estancia_id, modo, formato_emitido_id, folio, desde, heredada_de, registrada_por)
    select x.unidad_id, x.servicio_id, n.id, x.estancia_id, x.modo, x.formato_emitido_id, x.folio, x.desde, x.id,
           x.registrada_por
      from public.pendiente_solicitudes x
     where x.servicio_id = v_servicio and x.pendiente_id = any (app.pendiente_con_lo_deshecho(n)) and x.contestada_en = v.creado_en
       and x.deshecha_en is null and (app.solicitud_vigente(n.id)).id is null
     order by x.desde desc, x.creado_en desc, x.id limit 1;
    perform app.hilo_anotar_pelota(n.id);
  end if;
  return v;
end $$;
comment on function app.fn_deshacer_valoracion(uuid) is
  'guardado: solo si nada cambió después; si otra persona ya la anuló, capturó otra o pidió otra, no escribe y dice quién';

-- «Deshacer» de una respuesta de la valoración: lo que pidió se retira, si nadie más lo ha tocado.
CREATE OR REPLACE FUNCTION app.fn_deshacer_vuelta(p_vuelta uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  u public.valoracion_vueltas;
  e public.estancias;
  n public.pendientes;
  n2 public.pendientes;
  h public.pendientes;
  pd public.valoracion_pedidos;
  s0 public.pendiente_solicitudes;
  s1 public.pendiente_solicitudes;
  w public.valoracion_vueltas;
  k public.valoracion_decisiones;
  v_puso jsonb;
  cancelados jsonb := '[]'::jsonb;
  quedan jsonb := '[]'::jsonb;
  r uuid;
begin
  select * into u from public.valoracion_vueltas x where x.id = p_vuelta and x.servicio_id = v_servicio;
  if u.id is null then
    raise exception 'Respuesta no encontrada' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(u.estancia_id);
  select * into u from public.valoracion_vueltas x where x.id = p_vuelta and x.servicio_id = v_servicio for update;
  if u.anulada_en is not null and u.anulada_por is distinct from app.personal_actual() then
    perform app.rechazar_por_cambio(app.persona_breve(u.anulada_por, v_servicio), 'ya deshizo esa respuesta');
  elsif u.anulada_en is not null then
    return jsonb_build_object('repetida', true, 'cancelados', '[]'::jsonb, 'quedan', '[]'::jsonb);
  end if;
  if u.creado_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien la capturó (o el jefe) puede deshacerla' using errcode = '42501';
  end if;
  if u.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer' using errcode = 'P0001';
  end if;
  -- 1384: lo que alguien cambió después de esta respuesta.
  select * into w from public.valoracion_vueltas x
   where x.servicio_id = v_servicio and x.nodo_id = u.nodo_id and x.orden > u.orden and x.anulada_en is null
   order by x.orden limit 1;
  if w.id is not null then
    perform app.rechazar_por_cambio(app.persona_breve(w.creado_por, v_servicio), 'ya capturó otra respuesta después: esta se queda como está');
  end if;
  select * into k from public.valoracion_decisiones x
   where x.servicio_id = v_servicio and x.vuelta_id = u.id and x.anulada_en is null and x.decidida_por is distinct from app.personal_actual()
     and x.decidida_en is not null limit 1;
  if k.id is not null then
    perform app.rechazar_por_cambio(app.persona_breve(k.decidida_por, v_servicio), 'ya decidió qué sigue: esta respuesta se queda como está');
  end if;
  if exists (select from public.valoraciones x where x.id = u.valoracion_id and x.servicio_id = v_servicio and x.anulado_en is not null) then
    perform app.rechazar_por_cambio(app.quien_lo_anulo('valoraciones', u.valoracion_id), 'ya anuló esa valoración: se queda como está');
  end if;
  select * into n from public.pendientes x where x.id = app.pendiente_de_ahora(u.nodo_id, v_servicio) and x.servicio_id = v_servicio for update;
  s1 := app.solicitud_vigente(n.id);
  if s1.heredada_de is null and s1.creado_en > u.creado_en then
    perform app.rechazar_por_cambio(app.persona_breve(s1.registrada_por, v_servicio), 'ya lo volvió a pedir: esta respuesta se queda como está');
  end if;
  if n.estado <> 'abierto' and n.cerrado_en <> u.creado_en then
    perform app.rechazar_ya_hecho(case when n.cierre_decision = 'anulado' then 'anulado' when n.estado = 'cancelado' then 'no_aplica'
                                       else 'cerrado' end, n.cerrado_por, n.cerrado_en, v_servicio);
  end if;
  update public.valoracion_vueltas
     set anulada_en = now(), anulada_por = app.personal_actual(), anulada_motivo = 'Se deshizo'
   where id = u.id and servicio_id = v_servicio;
  if u.valoracion_id is not null then
    update public.valoraciones set anulado_en = now(), anulado_motivo = 'Se deshizo'
     where id = u.valoracion_id and servicio_id = v_servicio and anulado_en is null;
  end if;
  -- Lo que pidió: se retira; lo que nació con ella y sigue por pedir se cancela; lo ya pedido queda.
  for pd in select * from public.valoracion_pedidos x where x.vuelta_id = u.id and x.servicio_id = v_servicio and x.retirado_en is null
             order by x.creado_en, x.id loop
    update public.valoracion_pedidos set retirado_en = now(), retirado_por = app.personal_actual() where id = pd.id and servicio_id = v_servicio;
    select * into h from public.pendientes x where x.id = pd.hijo_id and x.servicio_id = v_servicio for update;
    -- 1384: si nació con esta respuesta y otra persona ya lo hizo o le puso algo, la respuesta se queda. La foto de quien
    -- deshace tampoco se esconde: ese sigue abierto.
    if h.creado_en >= u.creado_en and h.cerrado_por is not null and h.cerrado_por <> app.personal_actual() then
      perform app.rechazar_por_cambio(app.persona_breve(h.cerrado_por, v_servicio),
        'ya cerró «' || app.texto_breve_pendiente(h) || '», que salió de esta respuesta: se queda como está');
    end if;
    v_puso := case when h.estado = 'abierto' and h.creado_en >= u.creado_en then app.quien_le_puso_algo(h) end;
    if v_puso is not null then
      perform app.rechazar_por_cambio(v_puso -> 'por', 'ya le puso ' || (v_puso ->> 'que') || ' a «' || app.texto_breve_pendiente(h)
                                                       || '», que salió de esta respuesta: se queda como está');
    end if;
    if h.estado = 'abierto' and h.creado_en >= u.creado_en
       and (app.solicitud_vigente(h.id)).id is null
       and not exists (select from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
                        where j.servicio_id = v_servicio and j.pendiente_id = h.id and a.anulado_en is null and a.subido_en is not null)
       and not exists (select from public.valoracion_pedidos y
                        where y.hijo_id = h.id and y.servicio_id = v_servicio and y.retirado_en is null) then
      update public.pendientes
         set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'anulado', cierre_nota = 'Se deshizo la respuesta que lo pidió'
       where id = h.id and servicio_id = v_servicio;
      cancelados := cancelados || to_jsonb(coalesce(h.descripcion, h.tipo::text));
    elsif h.estado = 'abierto' then
      quedan := quedan || to_jsonb(coalesce(h.descripcion, h.tipo::text));
    end if;
  end loop;
  -- El nodo vuelve a «Revisar si ya valoró / contestó»: si esta respuesta lo cerró, se reabre (con su antigüedad y lo que
  -- colgaba de él); su solicitud vuelve a estar vigente (una copia: la contestada no se toca).
  n2 := n;
  if n.estado <> 'abierto' then
    n2 := app.pendiente_reabrir(n.id, v_servicio, null);
  end if;
  if u.solicitud_id is not null and (app.solicitud_vigente(n2.id)).id is null then
    select * into s0 from public.pendiente_solicitudes x where x.id = u.solicitud_id and x.servicio_id = v_servicio;
    insert into public.pendiente_solicitudes
      (unidad_id, servicio_id, pendiente_id, estancia_id, modo, formato_emitido_id, folio, desde, heredada_de,
       registrada_por)
    values (s0.unidad_id, s0.servicio_id, n2.id, s0.estancia_id, s0.modo, s0.formato_emitido_id, s0.folio, s0.desde,
            s0.id, s0.registrada_por);
  end if;
  perform app.permisos_vuelven(e.id, v_servicio, u.creado_en);
  perform app.recalcular_estado(e.id);
  for r in select app.pendiente_de_ahora(u.madre_id, v_servicio)
           union select x.madre_id from public.valoracion_pedidos x
            where x.hijo_id = n2.id and x.servicio_id = v_servicio and x.retirado_en is null loop
    perform app.hilo_anotar_pelota(r);
  end loop;
  return jsonb_build_object('repetida', false, 'nodo_id', n2.id, 'cancelados', cancelados, 'quedan', quedan);
end $function$
;
comment on function app.fn_deshacer_vuelta(uuid) is
  'guardado: solo si nada cambió después de esa respuesta; si otra persona ya siguió con ella, no escribe y dice quién';

-- «Deshacer» de una decisión de Jefatura, de «ya está en condiciones» y de «se va sin operarse»: la misma regla.
CREATE OR REPLACE FUNCTION app.fn_deshacer_decision(p_decision uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  d public.valoracion_decisiones;
  m public.pendientes;
  s public.pendiente_solicitudes;
  v_cuando timestamptz;
  v_quien uuid;
  r uuid;
begin
  select * into d from public.valoracion_decisiones x where x.id = p_decision and x.servicio_id = v_servicio;
  if d.id is null then
    raise exception 'Decisión no encontrada' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(d.estancia_id);
  select * into d from public.valoracion_decisiones x where x.id = p_decision and x.servicio_id = v_servicio for update;
  if d.anulada_en is not null and d.anulada_por is distinct from app.personal_actual() then
    perform app.rechazar_por_cambio(app.persona_breve(d.anulada_por, v_servicio), 'ya deshizo esa decisión');
  elsif d.anulada_en is not null then
    return jsonb_build_object('repetida', true, 'decision_id', d.id);
  end if;
  v_cuando := coalesce(d.decidida_en, d.a_jefatura_en);
  v_quien := coalesce(d.decidida_por, d.a_jefatura_por);
  if v_cuando is null then
    raise exception 'No hay nada que deshacer' using errcode = 'P0001';
  end if;
  if v_quien is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien lo decidió (o el jefe) puede deshacerlo' using errcode = '42501';
  end if;
  if v_cuando < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer' using errcode = 'P0001';
  end if;
  -- 1384: con esa decisión ya se volvió a pedir la valoración.
  s := app.solicitud_vigente(app.pendiente_de_ahora(d.madre_id, v_servicio));
  if s.heredada_de is null and s.creado_en > v_cuando then
    perform app.rechazar_por_cambio(app.persona_breve(s.registrada_por, v_servicio), 'ya lo pidió con esa decisión: se queda como está');
  end if;
  update public.valoracion_decisiones
     set anulada_en = now(), anulada_por = app.personal_actual(), anulada_motivo = 'Se deshizo'
   where id = d.id and servicio_id = v_servicio;
  -- La pregunta vuelve a estar viva (la de «no se pudo» sigue con la jefatura si se le había pasado
  -- y lo que se deshace es su decisión).
  insert into public.valoracion_decisiones
    (unidad_id, servicio_id, estancia_id, tipo, madre_id, sobre, vuelta_id, hijo_id, tras_orden, a_jefatura,
     a_jefatura_en, a_jefatura_por)
  values (d.unidad_id, d.servicio_id, d.estancia_id, d.tipo, d.madre_id, d.sobre, d.vuelta_id, d.hijo_id, d.tras_orden,
          d.sobre = 'no_candidato' or (d.a_jefatura and d.decision is not null),
          case when d.sobre = 'no_se_pudo' and d.a_jefatura and d.decision is not null then d.a_jefatura_en end,
          case when d.sobre = 'no_se_pudo' and d.a_jefatura and d.decision is not null then d.a_jefatura_por end);
  if d.decision = 'se_va_sin_operarse' then
    perform app.fn_deshacer_sin_operarse(d.estancia_id);
  elsif d.decision = 'se_opera_con_riesgo' then
    select * into m from public.pendientes x where x.id = app.pendiente_de_ahora(d.madre_id, v_servicio) and x.servicio_id = v_servicio;
    perform app.pendiente_reabrir(m.id, v_servicio, (m.datos - 'urgencia_jefatura') || jsonb_build_object('reabre', 'urgencia_deshecha'));
  end if;
  perform app.permisos_vuelven(d.estancia_id, v_servicio, v_cuando);
  perform app.recalcular_estado(d.estancia_id);
  for r in select x.id from public.pendientes x
            where x.estancia_id = d.estancia_id and x.servicio_id = v_servicio and x.tipo::text = d.tipo::text and x.estado = 'abierto' loop
    perform app.hilo_anotar_pelota(r);
  end loop;
  return jsonb_build_object('repetida', false, 'decision_id', d.id, 'decision', d.decision,
                            'estado', (select e.estado from public.estancias e where e.id = d.estancia_id and e.servicio_id = v_servicio));
end $function$
;
comment on function app.fn_deshacer_decision(uuid) is
  'guardado: solo si nada cambió después de esa decisión; si otra persona ya siguió con ella, no escribe y dice quién';

CREATE OR REPLACE FUNCTION app.fn_deshacer_en_condiciones(p_actualizacion uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  r jsonb;
  h public.pendientes;
  v_estancia uuid;
  n integer := 0;
  x uuid;
begin
  select u.estancia_id into v_estancia from public.pendiente_actualizaciones u
   where u.id = p_actualizacion and u.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Actualización no encontrada' using errcode = 'P0002';
  end if;
  -- Quién y cuándo los revisa la anulación de siempre (10 min, quien la registró o el jefe).
  r := app.fn_anular_actualizacion(p_actualizacion);
  if (r ->> 'repetida')::boolean and r #>> '{actualizacion,anulada_por}' is distinct from app.personal_actual()::text then
    perform app.rechazar_por_cambio(app.persona_breve((r #>> '{actualizacion,anulada_por}')::uuid, v_servicio), 'ya deshizo esa actualización');
  elsif (r ->> 'repetida')::boolean then
    return jsonb_build_object('repetida', true, 'reabiertos', 0);
  end if;
  for h in select * from public.pendientes x
            where x.estancia_id = v_estancia and x.servicio_id = v_servicio and x.tipo = 'en_condiciones'
              and x.estado = 'resuelto' and x.datos ->> 'por_actualizacion' = p_actualizacion::text
            order by x.creado_en, x.id loop
    perform app.pendiente_reabrir(h.id, v_servicio, (h.datos - 'por_actualizacion') || jsonb_build_object('deshace', h.id));
    n := n + 1;
  end loop;
  perform app.recalcular_estado(v_estancia);
  for x in select m.id from public.pendientes m
            where m.estancia_id = v_estancia and m.servicio_id = v_servicio and m.estado = 'abierto' and m.tipo in ('vpo', 'vpa') loop
    perform app.hilo_anotar_pelota(x);
  end loop;
  return jsonb_build_object('repetida', false, 'reabiertos', n);
end $function$
;
comment on function app.fn_deshacer_en_condiciones(uuid) is
  'guardado: reabre lo que cerró esa actualización, si nadie lo ha tocado; si no, no escribe y dice quién';

CREATE OR REPLACE FUNCTION app.fn_deshacer_sin_operarse(p_estancia uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  v_en timestamptz;
  v_puso boolean;
  n integer := 0;
  c public.pendientes;
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(e.id);
  -- El último cierre «se va sin operarse» que no se ha reabierto.
  select max(x.cerrado_en) into v_en
    from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'cancelado'
     and x.datos ? 'sin_cirugia'
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.servicio_id = x.servicio_id and s.tipo = x.tipo);
  if v_en is null then
    return jsonb_build_object('estancia_id', e.id, 'reabiertos', 0, 'estado', e.estado);
  end if;
  -- 1384: si alguien ya volvió a abrir alguno, o le anotó algo, no se toca nada y se dice quién.
  for c in select * from public.pendientes y
            where y.estancia_id = e.id and y.servicio_id = v_servicio and y.estado = 'cancelado' and y.datos ? 'sin_cirugia'
              and y.cerrado_en = v_en and (app.pendiente_siguiente(y)).id is null
            order by y.creado_en, y.id loop
    perform app.rechazar_si_cambio(c);
  end loop;
  v_puso := e.estado = 'en_evolucion' and e.estado_motivo in (
    select app.texto_sin_cirugia(x.datos ->> 'sin_cirugia') from public.pendientes x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cerrado_en = v_en
       and x.datos ? 'sin_cirugia');
  -- Vuelve a pedir protocolo; el estado regresa a «recién ingresado» solo si sigue en el que puso
  -- el cierre (en evolución con ese motivo); si no, quien deshace ya regresó el suyo.
  update public.estancias
     set requiere_protocolo = true,
         estado = case when v_puso then 'recien_ingresado' else estado end,
         estado_manual = case when v_puso then false else estado_manual end,
         estado_motivo = case when v_puso then null else estado_motivo end
   where id = e.id and servicio_id = v_servicio;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                 datos, creado_por, del_jefe)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
         (x.datos - 'sin_cirugia') || jsonb_build_object('reabre', 'sin_cirugia_deshecho'),
         app.personal_actual(), x.del_jefe
    from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'cancelado'
     and x.datos ? 'sin_cirugia' and x.cerrado_en = v_en
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.servicio_id = x.servicio_id and s.tipo = x.tipo);
  get diagnostics n = row_count;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias y where y.id = p_estancia and y.servicio_id = v_servicio;
  return jsonb_build_object('estancia_id', e.id, 'reabiertos', n, 'estado', e.estado);
end $function$
;
comment on function app.fn_deshacer_sin_operarse(uuid) is
  'guardado: reabre todo lo que cerró «se va sin operarse», o nada; si alguien ya cambió algo, dice quién';

CREATE OR REPLACE FUNCTION app.fn_deshacer_respuesta_de_imagen(p_pendiente uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  v public.pendientes;
  a public.pendientes;
  t public.pendiente_asignaciones;
  v_antes text;
begin
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio and x.tipo in ('rx_lesion', 'rx_control');
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio for update;
  v := app.estudio_vigente(p);
  -- Doble toque: ya se deshizo.
  if v.datos ->> 'deshizo' = p.id::text then
    return jsonb_build_object('pendiente_id', v.id, 'estado', v.estado, 'repetido', true);
  end if;
  v_antes := p.datos #>> '{respuesta,antes}';
  if v.id <> p.id or v_antes is null then
    raise exception 'Alguien más cambió esta respuesta. Revisa cómo quedó' using errcode = 'P0001', hint = 'ya_cambio';
  end if;
  if v_antes not in ('nada', 'abierto') then
    select * into a from public.pendientes x where x.id = v_antes::uuid and x.servicio_id = v_servicio;
  end if;

  if p.estado <> 'abierto' then
    perform app.rechazar_si_otra_persona_anoto(p);
  end if;
  if p.estado = 'abierto' then
    -- «Sí aplica» lo había dejado abierto: se cierra como estaba.
    update public.pendientes
       set estado = a.estado, cerrado_en = a.cerrado_en, cerrado_por = a.cerrado_por,
           cierre_decision = a.cierre_decision, cierre_nota = a.cierre_nota,
           datos = (a.datos - 'respuesta') || jsonb_build_object('deshace', a.id, 'deshizo', p.id)
     where id = p.id and servicio_id = v_servicio returning * into v;
  else
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                   datos, creado_por, estado, cerrado_en, cerrado_por, cierre_decision, cierre_nota)
    values (p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
            (coalesce(a.datos, p.datos) - 'respuesta') || jsonb_build_object('deshace', p.id, 'deshizo', p.id),
            app.personal_actual(),
            case v_antes when 'nada' then 'cancelado' when 'abierto' then 'abierto' else a.estado end,
            case v_antes when 'nada' then now() when 'abierto' then null else a.cerrado_en end,
            case v_antes when 'nada' then app.personal_actual() when 'abierto' then null else a.cerrado_por end,
            case v_antes when 'nada' then 'anulado' when 'abierto' then null else a.cierre_decision end,
            case v_antes when 'nada' then 'Se deshizo la respuesta' when 'abierto' then null else a.cierre_nota end)
    on conflict do nothing
    returning * into v;
    if v.id is null then
      raise exception 'Ya hay otro estudio igual pendiente. Contéstalo ahí' using errcode = 'P0001', hint = 'ya_cambio';
    end if;
    -- Abierto otra vez, sigue asignado a quien lo tenía (el prioritario del jefe ya lo pasa su disparador, 0380).
    if v.estado = 'abierto' then
      for t in
        update public.pendiente_asignaciones x set retirada_en = now(), retirada_por = x.asignada_por
         where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.retirada_en is null
        returning x.*
      loop
        insert into public.pendiente_asignaciones
          (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, asignada_en, vista_en)
        values (t.unidad_id, t.servicio_id, v.id, t.estancia_id, t.asignada_a, t.asignada_por, t.origen, t.asignada_en, t.vista_en);
      end loop;
    end if;
  end if;
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('pendiente_id', v.id, 'estado', v.estado, 'repetido', false);
end $function$
;

-- «Deshacer» desde un pendiente ya hecho de la lista (al completar varios seguidos, cada uno el suyo): deshace lo que
-- lo cerró. Si fue una captura, la captura; si fue una respuesta o una valoración, esa; si no, el pendiente.
create function app.fn_deshacer_hecho(p_pendiente uuid, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  p public.pendientes;
begin
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(p.estancia_id);
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio for update;
  if app.pendiente_se_cierra_haciendo(p) is not null or p.tipo = 'en_condiciones'
     or p.tipo = 'material_osteosintesis' and not app.material_es_llegada(p) then
    raise exception 'Se corrige donde se hizo' using errcode = 'P0001';
  end if;
  if p.tipo in ('vpo', 'vpa') and p.estado = 'resuelto' and p.cerrado_por = app.personal_actual()
     and (app.pendiente_siguiente(p)).id is null
     and not exists (select from public.valoraciones v
                      where v.servicio_id = v_servicio and v.estancia_id = p.estancia_id and v.tipo::text = p.tipo::text
                        and v.creado_en = p.cerrado_en)
     and not exists (select from public.valoracion_vueltas u
                      where u.servicio_id = v_servicio and u.nodo_id = p.id and u.creado_en = p.cerrado_en) then
    raise exception 'Se corrige en la ficha, en su valoración' using errcode = 'P0001';
  end if;
  return app.fn_deshacer_pendiente(p.id, p_clave);
end $$;
comment on function app.fn_deshacer_hecho(uuid, uuid) is
  'guardado: deshace lo que cerró ese pendiente (la captura, la respuesta o el pendiente), solo si lo hizo esa persona';

-- Las fotos vivas de un pendiente, de la primera a la última; también las de antes de un «Deshacer».
create function app.fotos_del_pendiente(p_pendiente uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en, j.id), '[]'::jsonb)
            from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
           where j.servicio_id = v_servicio
             and j.pendiente_id = any (app.serie_cadena_de_pendiente(p_pendiente, v_servicio))
             and a.subido_en is not null and a.anulado_en is null);
end $$;

create or replace function app.pendientes_del_servicio_en(p_ahora timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_zona text;
  v_hoy date;
  v_desde timestamptz;
  v_resultado jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_zona := app.zona_horaria_servicio(v_servicio);
  v_hoy := app.fecha_local(p_ahora - interval '7 hours', v_zona);
  v_desde := (v_hoy::timestamp + interval '7 hours') at time zone v_zona;

  with lista as materialized (
    select x.*,
           coalesce(x.guardia_dia, app.fecha_local(x.creado_en - interval '7 hours', v_zona)) as dia_guardia,
           exists (select from public.pendientes a where a.id = x.anterior_id and a.servicio_id = v_servicio and a.tipo = x.tipo) as reabierto
      from public.pendientes x
      join public.estancias e on e.id = x.estancia_id and e.servicio_id = v_servicio and e.invalidada_en is null
     where x.servicio_id = v_servicio
       and ((x.estado = 'abierto' and e.egreso_en is null)
            or (x.estado <> 'abierto' and x.cerrado_en >= v_desde and x.cerrado_en <= p_ahora
                and not (x.cerrado_por is null and coalesce(x.cierre_nota, '') like 'Retirado: %')
                -- Lo automático que el sistema canceló solo (sin persona) no es trabajo de la guardia.
                and not (x.cerrado_por is null and x.estado = 'cancelado' and x.origen <> 'manual')
                and not exists (select from public.pendientes s
                                 where s.anterior_id = x.id and s.tipo = x.tipo and s.servicio_id = v_servicio)))
  ),
  guardias_de as (
    -- La guardia que lo dejó: la anotada (0973) o, en filas de antes, la de su día según la rotación.
    select d.dia, (select g.nombre from app.guardia_del_dia(v_servicio, d.dia) g) as nombre
      from (select distinct l.dia_guardia as dia from lista l where l.guardia_id is null) d
  ),
  asignaciones as (
    select distinct on (a.pendiente_id) a.pendiente_id, a.asignada_a
      from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.retirada_en is null
       and a.pendiente_id in (select l.id from lista l)
     order by a.pendiente_id, a.asignada_en desc
  ),
  personas as (
    select m.id, m.nombre_completo, m.tipo::text as tipo, re.grado
      from public.personal m
      left join public.residentes re on re.personal_id = m.id and re.servicio_id = v_servicio
     where m.servicio_id = v_servicio
       and m.id in (select l.creado_por from lista l union select l.cerrado_por from lista l
                    union select a.asignada_a from asignaciones a
                    union select s.registrada_por from public.pendiente_solicitudes s
                     where s.servicio_id = v_servicio and s.deshecha_en is null
                       and (s.pendiente_id in (select l.id from lista l)
                            or s.contestada_en is not null and s.pendiente_id in (select l.anterior_id from lista l where l.reabierto)))
  )
  select jsonb_build_object(
    'fecha', v_hoy,
    'generado_en', p_ahora,
    'zona', v_zona,
    'yo', app.personal_actual(),
    'servicio', (select jsonb_build_object('id', s.id, 'nombre', s.nombre)
                   from public.servicios s where s.id = v_servicio),
    'guardia', jsonb_build_object('dia', v_hoy,
                                  'nombre', (select g.nombre from app.guardia_del_dia(v_servicio, v_hoy) g)),
    'pacientes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
               'espera', (select jsonb_build_object('lugar', w.lugar, 'detalle', w.detalle)
                            from public.esperas_de_cama w
                           where w.estancia_id = e.id and w.servicio_id = v_servicio and w.hasta is null),
               'tratante_id', e.medico_tratante_id, 'grave', e.grave,
               'egresado', e.egreso_en is not null)
             order by e.cama nulls last, e.ingreso_en)
        from public.estancias e
        join public.pacientes pa on pa.id = e.paciente_id and pa.unidad_id = e.unidad_id
       where e.servicio_id = v_servicio and e.id in (select l.estancia_id from lista l)), '[]'::jsonb),
    'pedidos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pedido_id', l.id, 'id', l.id, 'estancia_id', l.estancia_id,
               'dia', l.dia_guardia, 'tipo', l.tipo, 'descripcion', l.descripcion, 'origen', l.origen,
               'pedido_en', l.creado_en, 'del_jefe', l.del_jefe,
               'prioritario', exists (select from public.pendiente_prioridades pr
                                       where pr.pendiente_id = l.id and pr.servicio_id = v_servicio
                                         and pr.retirada_en is null),
               'pedido_por', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                       'tipo', q.tipo, 'grado', q.grado)
                                from personas q where q.id = l.creado_por),
               'asignado_a', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                       'tipo', q.tipo, 'grado', q.grado)
                                from asignaciones a join personas q on q.id = a.asignada_a
                               where a.pendiente_id = l.id),
               'guardia', jsonb_build_object(
                  'dia', l.dia_guardia,
                  'nombre', coalesce((select g.nombre from public.guardias g
                                       where g.id = l.guardia_id and g.servicio_id = v_servicio),
                                     (select d.nombre from guardias_de d where d.dia = l.dia_guardia))),
               'datos', l.datos,
               'estado', l.estado, 'decision', l.cierre_decision, 'cerrado_en', l.cerrado_en,
               'cerrado_por', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                        'tipo', q.tipo, 'grado', q.grado)
                                 from personas q where q.id = l.cerrado_por),
               'nota', app.nota_vigente(l.estancia_id, l.tipo::text, l.cierre_decision::text, l.cierre_nota), 'reabierto', l.reabierto,
               'serie', app.serie_de_pendiente(l.id, v_servicio),
               'resultado', case when l.estado <> 'abierto' then app.resultado_de_pendiente_id(l.id, v_servicio) end,
               -- 1384: fotos vivas, también las de antes de un «Deshacer».
               'fotos', (select count(*) from public.adjuntos j
                           join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
                          where j.servicio_id = v_servicio and a.subido_en is not null and a.anulado_en is null
                            and j.pendiente_id = any (case when l.anterior_id is null then array[l.id]
                                                           else app.serie_cadena_de_pendiente(l.id, v_servicio) end)),
               'solicitud', (select jsonb_build_object(
                                      'modo', s.modo, 'folio', s.folio, 'desde', s.desde,
                                      'por', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                                        'tipo', q.tipo, 'grado', q.grado)
                                                from personas q where q.id = s.registrada_por))
                               from public.pendiente_solicitudes s
                              where s.servicio_id = v_servicio and s.deshecha_en is null
                                -- 1384: la que ya se contestó sigue con el pendiente que se deshizo.
                                and (s.pendiente_id = l.id or s.contestada_en is not null and l.reabierto and s.pendiente_id = any (app.serie_cadena_de_pendiente(l.id, v_servicio)))
                              -- La que espera respuesta; si ninguna espera, la más reciente.
                              order by (s.contestada_en is null) desc, s.desde desc, s.creado_en desc, s.id
                              limit 1),
               -- Abierto y sin ninguna que espere: la de arriba ya se contestó (1303).
               'solicitud_contestada', l.estado = 'abierto'
                 and exists (select from public.pendiente_solicitudes s
                              where s.servicio_id = v_servicio and s.deshecha_en is null and s.contestada_en is not null
                                and (s.pendiente_id = l.id or s.contestada_en is not null and l.reabierto and s.pendiente_id = any (app.serie_cadena_de_pendiente(l.id, v_servicio))))
                 and not exists (select from public.pendiente_solicitudes s
                                  where s.servicio_id = v_servicio and s.pendiente_id = l.id
                                    and s.deshecha_en is null and s.contestada_en is null))
             order by l.creado_en, l.id)
        from lista l), '[]'::jsonb)
  ) into v_resultado;
  return v_resultado;
end $function$;

-- La clave de una actualización diaria vale dentro de su servicio.
alter table public.pendiente_actualizaciones
  drop constraint pendiente_actualizaciones_clave_idempotencia_key,
  add constraint pendiente_actualizaciones_clave_idempotencia_key unique (servicio_id, clave_idempotencia);

CREATE OR REPLACE FUNCTION app.fn_actualizacion_diaria(p_estancia uuid, p_valor valor_actualizacion, p_nota text DEFAULT NULL::text, p_clave_idempotencia uuid DEFAULT NULL::uuid, p_origen text DEFAULT 'embudo'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_nota text := left(nullif(trim(p_nota), ''), 1000);
  v_origen text := coalesce(p_origen, 'embudo');
  -- Día de guardia (corte de las 07:00) en la zona de la unidad del servicio.
  v_hoy date := app.fecha_local(now() - interval '7 hours', app.zona_horaria_servicio(v_servicio));
  p public.pendientes;
  a public.pendiente_actualizaciones;
begin
  if p_valor is null then
    raise exception 'Indica cómo sigue el paciente' using errcode = '22023';
  end if;
  if v_origen not in ('embudo', 'un_toque') then
    raise exception 'Origen desconocido (embudo, un_toque)' using errcode = '22023';
  end if;
  if v_origen = 'un_toque' and p_valor <> 'sigue_igual' then
    raise exception 'De un toque solo se marca «Sigue igual»' using errcode = '22023';
  end if;
  if p_clave_idempotencia is not null then
    select * into a from public.pendiente_actualizaciones
     where clave_idempotencia = p_clave_idempotencia and servicio_id = v_servicio;
    if found then
      return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = 'a_cargo_otro_servicio'
     and x.estado = 'abierto' for update;
  if p.id is null and e.estado not in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada')
     and not exists (select from public.manejos_conjuntos mc
                      where mc.estancia_id = e.id and mc.servicio_id = v_servicio and mc.concluido_en is null)
     and not app.no_apto_vigente(e) then
    raise exception 'La actualización diaria es para pacientes en evolución o a cargo de otro servicio'
      using errcode = 'P0001';
  end if;
  if p_valor = 'regresa_ortopedia' then
    raise exception 'Para regresar a Ortopedia indica la cama («Regresa a Ortopedia»)' using errcode = '22023';
  end if;
  -- De un toque: si ya está actualizado hoy (y no se deshizo), no se duplica.
  if v_origen = 'un_toque' then
    select * into a from public.pendiente_actualizaciones u
     where u.estancia_id = e.id and u.servicio_id = v_servicio and u.anulada_en is null
       and u.fecha_bitacora = v_hoy
     order by u.secuencia desc limit 1;
    if found then
      return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', true);
    end if;
  end if;
  insert into public.pendiente_actualizaciones
    (unidad_id, servicio_id, pendiente_id, estancia_id, fecha_bitacora, valor, texto, clave_idempotencia,
     creado_por, origen)
  values (e.unidad_id, e.servicio_id, p.id, e.id, v_hoy, p_valor, v_nota,
          p_clave_idempotencia, app.personal_actual(), v_origen)
  returning * into a;
  if p_valor = 'puede_irse' and p.id is not null then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Ya puede irse'
     where id = p.id and servicio_id = v_servicio;
  end if;
  -- 0422: «Empeoró» regresa a en evolución a quien ya podía irse.
  if p_valor = 'empeoro' and e.estado in ('prealta', 'listo_para_alta', 'alta_demorada') then
    update public.estancias
       set estado = 'en_evolucion', estado_manual = true, estado_motivo = 'Empeoró (actualización diaria)'
     where id = e.id and servicio_id = v_servicio returning * into e;
  end if;
  if p_valor = 'puede_irse' and e.estado not in ('listo_para_alta', 'alta_demorada') then
    update public.estancias
       set estado = 'listo_para_alta', estado_manual = true, estado_motivo = 'Ya puede irse (actualización diaria)'
     where id = e.id and servicio_id = v_servicio returning * into e;
  end if;
  return jsonb_build_object('actualizacion', to_jsonb(a), 'estado', e.estado, 'repetida', false);
end $function$
;

CREATE OR REPLACE FUNCTION app.fn_regresa_ortopedia(p_estancia uuid, p_cama text DEFAULT NULL::text, p_misma boolean DEFAULT false, p_nota text DEFAULT NULL::text, p_clave_idempotencia uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_cama text := upper(nullif(trim(p_cama), ''));
  p public.pendientes;
  m public.manejos_conjuntos;
  c public.cambios_de_servicio;
  v_actualizacion uuid;
  antes public.estancias := e;
begin
  if p_clave_idempotencia is not null then
    select x.* into c from public.cambios_de_servicio x
      join public.pendiente_actualizaciones u on u.id = x.actualizacion_id and u.servicio_id = x.servicio_id
     where u.clave_idempotencia = p_clave_idempotencia and x.servicio_id = v_servicio and x.estancia_id = e.id;
    if c.id is not null then
      return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'estado', e.estado, 'cama', e.cama,
                                'cama_ajena', e.cama_ajena, 'repetida', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = 'a_cargo_otro_servicio' and x.estado = 'abierto' for update;
  select * into m from public.manejos_conjuntos x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.concluido_en is null for update;
  if p.id is null and m.id is null and not e.cama_ajena then
    raise exception 'Ya está a cargo de Ortopedia en su cama' using errcode = 'P0001';
  end if;
  if coalesce(p_misma, false) then
    if e.cama_ajena then
      raise exception 'Su cama es de otro servicio: elige una cama de Ortopedia' using errcode = '22023';
    end if;
  else
    -- Cama de Ortopedia: el disparador censo_cama valida que esté libre (cama única).
    update public.estancias set cama_ajena = false, cama = v_cama where id = e.id and servicio_id = v_servicio;
  end if;
  -- La actualización del día (bitácora), como siempre: «Regresa a Ortopedia» (con el pendiente de
  -- antes de 0556 o con la marca; el check que exigía el pendiente se relaja arriba).
  if p.id is not null or m.id is not null then
    insert into public.pendiente_actualizaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, fecha_bitacora, valor, texto, clave_idempotencia, creado_por)
    values (e.unidad_id, e.servicio_id, p.id, e.id,
            -- Día de guardia (corte de las 07:00) en la zona de la unidad del servicio.
            app.fecha_local(now() - interval '7 hours', app.zona_horaria_servicio(e.servicio_id)),
            'regresa_ortopedia',
            left(nullif(trim(p_nota), ''), 1000), p_clave_idempotencia, app.personal_actual())
    returning id into v_actualizacion;
  end if;
  if p.id is not null then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Regresa a Ortopedia'
     where id = p.id and servicio_id = v_servicio;
  end if;
  if m.id is not null then
    update public.manejos_conjuntos
       set concluido_en = now(), concluido_por = app.personal_actual(), conclusion = 'regresa'
     where id = m.id and servicio_id = v_servicio;
  end if;
  if p.id is not null or m.id is not null then
    update public.estancias set estado_motivo = 'Regresó a Ortopedia'
     where id = e.id and servicio_id = v_servicio and estado = 'en_evolucion';
  end if;
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  insert into public.cambios_de_servicio
    (unidad_id, servicio_id, estancia_id, sentido, servicio_destino, cama_anterior, cama_ajena_anterior,
     cama_nueva, cama_ajena_nueva, estado_anterior, estado_motivo_anterior, estado_manual_anterior,
     pendiente_id, manejo_id, actualizacion_id, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, 'regresa',
          coalesce(m.servicio_conjunto, left(nullif(trim(p.datos ->> 'servicio'), ''), 100),
                   case when e.via_ingreso = 'otro_servicio' then left(e.via_ingreso_detalle, 100) end),
          antes.cama, antes.cama_ajena, e.cama, e.cama_ajena,
          antes.estado, antes.estado_motivo, antes.estado_manual, p.id, m.id,
          v_actualizacion, app.personal_actual())
  returning * into c;
  return jsonb_build_object('cambio_id', c.id, 'estancia_id', e.id, 'estado', e.estado, 'cama', e.cama,
                            'cama_ajena', e.cama_ajena, 'repetida', false, 'version', e.version);
end $function$
;


-- ── Lo que se deshizo ya no se cuenta ni se enseña como hecho ───────────────────────────────────────────────────
create or replace function app.entradas_de_estancia(p_estancia uuid, p_desde timestamp with time zone DEFAULT NULL::timestamp with time zone, p_contar boolean DEFAULT false)
 RETURNS TABLE(clave text, en timestamp with time zone, dato jsonb)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  e public.estancias;
begin
  if v_servicio is null then
    return;
  end if;
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  if e.id is null then
    return;
  end if;
  return query
  with nombres as (
    select m.id, m.nombre_completo as nombre from public.personal m where m.unidad_id = e.unidad_id
  ), cerrados as (
    select p.* from public.pendientes p
     where p.servicio_id = v_servicio and p.estancia_id = e.id
       and p.estado <> 'abierto' and p.cerrado_en is not null
       and p.cierre_decision is distinct from 'anulado'
  ), ligados as (
    select r.bateria_id, r.valoracion_id from public.pendiente_resultados r
      join cerrados c on c.id = r.pendiente_id and c.servicio_id = r.servicio_id
     where r.servicio_id = v_servicio
  ), tomas as (
    -- Una toma: la batería; lo de antes de las baterías, por su instante (como el histórico).
    select coalesce(l.bateria_id::text, 'legado:' || l.tomado_en::text) as toma, l.bateria_id, l.tomado_en,
           l.capturado_por, l.creado_en, 'fijo' as de, jsonb_build_object(
             'id', l.id, 'bateria_id', l.bateria_id, 'tomado_en', l.tomado_en,
             'con_hora', coalesce(b.con_hora, true), 'contexto', l.contexto, 'secuencia', l.secuencia,
             'valores', jsonb_strip_nulls(jsonb_build_object(
               'hb', l.hb, 'tp', l.tp_seg, 'inr', l.inr, 'ttpa', l.ttpa_seg, 'plaquetas', l.plaquetas,
               'glucosa', l.glucosa, 'creatinina', l.creatinina, 'pcr', l.pcr,
               'procalcitonina', l.procalcitonina, 'tsh', l.tsh)),
             'pcr_unidad', l.pcr_unidad, 'anulado_en', null, 'anulado_motivo', null) as fila
      from public.laboratorios l
      left join public.baterias_laboratorio b on b.id = l.bateria_id and b.servicio_id = v_servicio
     where l.servicio_id = v_servicio and l.estancia_id = e.id and l.anulado_en is null
    union all
    select coalesce(l.bateria_id::text, 'legado:' || l.tomado_en::text), l.bateria_id, l.tomado_en,
           l.capturado_por, l.creado_en, 'otro',
           app.lab_personalizado_json(l) || jsonb_build_object(
             'bateria_id', l.bateria_id, 'secuencia', l.secuencia, 'con_hora', coalesce(b.con_hora, true),
             'clave', app.lab_clave_de_nombre(l.nombre),
             'unidad_normal', app.lab_unidad_de(app.lab_clave_de_nombre(l.nombre), l.unidad))
      from public.laboratorios_personalizados l
      left join public.baterias_laboratorio b on b.id = l.bateria_id and b.servicio_id = v_servicio
     where l.servicio_id = v_servicio and l.estancia_id = e.id and l.anulado_en is null
  ), tomas_sueltas as (
    select t.toma, min(t.tomado_en) as en,
           (array_agg(t.capturado_por order by t.creado_en) filter (where t.capturado_por is not null))[1] as por,
           coalesce(jsonb_agg(t.fila order by t.tomado_en) filter (where t.de = 'fijo'), '[]'::jsonb) as fijos,
           coalesce(jsonb_agg(t.fila order by t.tomado_en) filter (where t.de = 'otro'), '[]'::jsonb) as otros
      from tomas t
     where t.bateria_id is null or t.bateria_id not in (select g.bateria_id from ligados g where g.bateria_id is not null)
     group by t.toma
  ), movimientos as (
    -- El ingreso.
    select 'm:ingreso' as clave, e.ingreso_en as en, jsonb_build_object(
             'que', 'ingreso', 'cama', e.cama, 'via', e.via_ingreso,
             'por', (select n.nombre from nombres n where n.id = e.ingresado_por)) as dato
    union all
    -- Cambios de estado (el primero ya lo dice el ingreso).
    select 'm:estado:' || s.id, s.desde, jsonb_build_object(
             'que', 'estado', 'estado', s.estado, 'motivo', s.motivo, 'manual', s.manual)
      from public.estancia_estados s
     where s.servicio_id = v_servicio and s.estancia_id = e.id
       and s.desde > e.ingreso_en + interval '1 minute'
       -- 1384: un estado que cambió y regresó al deshacer no es novedad (en el historial sí queda).
       and not (p_contar and s.desde = any (app.instantes_deshechos(e.id, v_servicio)))
    union all
    -- Pasa a otro servicio o regresa (lo deshecho no).
    select 'm:servicio:' || c.id, c.creado_en, jsonb_build_object(
             'que', case c.sentido when 'regresa' then 'regresa' else 'otro_servicio' end,
             'servicio', c.servicio_destino, 'motivo', c.motivo,
             'cama_anterior', c.cama_anterior, 'cama_nueva', c.cama_nueva,
             'por', (select n.nombre from nombres n where n.id = c.creado_por))
      from public.cambios_de_servicio c
     where c.servicio_id = v_servicio and c.estancia_id = e.id and c.deshecho_en is null
    union all
    -- Sale de la unidad (a un estudio, interconsulta…) y regresa.
    select 'm:salida:' || u.id, u.salio_en, jsonb_build_object(
             'que', 'salida', 'destino', u.destino, 'motivo', u.motivo, 'detalle', u.motivo_texto,
             'por', (select n.nombre from nombres n where n.id = u.creado_por))
      from public.salidas_de_unidad u
     where u.servicio_id = v_servicio and u.estancia_id = e.id and u.salio_en is not null
    union all
    select 'm:regreso:' || u.id, u.cerrada_en, jsonb_build_object(
             'que', 'regreso', 'destino', u.destino, 'cama', u.cama_al_regresar,
             'por', (select n.nombre from nombres n where n.id = u.cerrada_por))
      from public.salidas_de_unidad u
     where u.servicio_id = v_servicio and u.estancia_id = e.id and u.cierre = 'regreso' and u.cerrada_en is not null
    union all
    -- Alta iniciada (y si se canceló).
    select 'm:alta:' || a.id, a.iniciada_en, jsonb_build_object(
             'que', 'alta_iniciada', 'fecha', a.fecha,
             'por', (select n.nombre from nombres n where n.id = a.iniciada_por))
      from public.altas_iniciadas a
     where a.servicio_id = v_servicio and a.estancia_id = e.id and a.iniciada_en is not null
    union all
    select 'm:alta_cancelada:' || a.id, a.cancelada_en, jsonb_build_object(
             'que', 'alta_cancelada',
             'por', (select n.nombre from nombres n where n.id = a.cancelada_por))
      from public.altas_iniciadas a
     where a.servicio_id = v_servicio and a.estancia_id = e.id and a.cancelada_en is not null
    union all
    -- El egreso.
    select 'm:egreso', e.egreso_en, jsonb_build_object(
             'que', 'egreso', 'tipo', e.egreso_tipo, 'destino', e.egreso_destino,
             'por', (select n.nombre from nombres n where n.id = e.egreso_registrado_por))
     where e.egreso_en is not null
  )
  -- Pendientes cerrados (también los que renacieron después: cada cierre es historia).
  select 'p:' || c.id::text, c.cerrado_en, jsonb_build_object(
           'clase', 'pendiente',
           'renglon', case when not p_contar
                           then app.pendiente_historial_json(c) || jsonb_build_object('guardia_dia', c.guardia_dia)
                                -- 1384: se hizo y se deshizo. Se dice así, sin su nota, su número ni su foto (la
                                -- foto sigue en el pendiente que se reabrió).
                                || case when d.deshecho then jsonb_build_object(
                                          'se_deshizo', app.pendiente_se_deshizo_json(c), 'cierre_nota', null,
                                          'resultado', null, 'fotos', '[]'::jsonb) else '{}'::jsonb end end)
    from cerrados c
    cross join lateral (select app.pendiente_se_deshizo(c) as deshecho) d
   where (p_desde is null or c.cerrado_en > p_desde) and not (p_contar and d.deshecho)
     -- Una respuesta que regresó tal cual (1314) ya está con su misma hora.
     and not exists (select from public.pendientes s
                      where s.servicio_id = v_servicio and s.anterior_id = c.id and s.tipo = c.tipo and s.cerrado_en = c.cerrado_en)
  union all
  -- Estudios y documentos sueltos.
  select 'a:' || j.id::text, coalesce(a.subido_en, j.creado_en), jsonb_build_object(
           'clase', 'adjunto', 'adjunto', case when not p_contar then app.adjunto_json(j, a) end)
    from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = v_servicio
   where j.servicio_id = v_servicio and j.estancia_id = e.id and a.subido_en is not null and a.anulado_en is null
     and j.pendiente_id is null and j.bateria_id is null
     and (p_desde is null or coalesce(a.subido_en, j.creado_en) > p_desde)
  union all
  -- Tomas de laboratorio sueltas.
  select 'l:' || t.toma, t.en, jsonb_build_object(
           'clase', 'toma', 'toma', t.toma, 'fijos', t.fijos, 'otros', t.otros,
           'por', (select n.nombre from nombres n where n.id = t.por))
    from tomas_sueltas t
   where p_desde is null or t.en > p_desde
  union all
  -- Valoraciones sin pendiente.
  select 'v:' || v.id::text, v.creado_en, jsonb_build_object(
           'clase', 'valoracion', 'tipo', v.tipo, 'resultado', v.resultado, 'riesgo', v.riesgo,
           'nota', v.nota, 'fecha', v.fecha, 'valoro', v.valoro,
           'por', (select n.nombre from nombres n where n.id = v.capturado_por))
    from public.valoraciones v
   where v.servicio_id = v_servicio and v.estancia_id = e.id and v.anulado_en is null
     and v.id not in (select g.valoracion_id from ligados g where g.valoracion_id is not null)
     and (p_desde is null or v.creado_en > p_desde)
  union all
  -- Cirugías realizadas y su cierre.
  select 'q:' || q.id::text, coalesce(q.entrada_quirofano, q.salida_quirofano, q.cerrada_en), jsonb_build_object(
           'clase', 'cirugia',
           'texto', coalesce(app.procedimiento_de_cirugia(q.procedimiento_realizado_texto, q.procedimiento_realizado_id, q.procedimiento_realizado_cie9),
                            app.procedimiento_de_cirugia(q.procedimiento_planeado_texto, q.procedimiento_planeado_id, q.procedimiento_planeado_cie9)),
                            'procedimiento_cie9', app.cie9_de_cirugia_mostrada(q.procedimiento_realizado_texto, q.procedimiento_realizado_id, q.procedimiento_realizado_cie9,
                              q.procedimiento_planeado_cie9, q.procedimiento_planeado_id),
           'fue_la_planeada', q.fue_la_planeada, 'notas', q.notas,
           'cirujano', (select n.nombre from nombres n where n.id = q.cirujano_id),
           'cerrada_en', q.cerrada_en,
           'por', (select n.nombre from nombres n where n.id = q.cerrada_por))
    from public.cirugias q
   where q.servicio_id = v_servicio and q.estancia_id = e.id and q.estado = 'realizada'
     and coalesce(q.entrada_quirofano, q.salida_quirofano, q.cerrada_en) is not null
     and (p_desde is null or coalesce(q.entrada_quirofano, q.salida_quirofano, q.cerrada_en) > p_desde)
  union all
  -- Suspensiones de sus cirugías.
  select 's:' || x.id::text, x.registrada_en, jsonb_build_object(
           'clase', 'suspension', 'causa', x.causa, 'detalle', x.detalle, 'grupo', x.grupo,
           'texto', app.procedimiento_de_cirugia(q.procedimiento_planeado_texto, q.procedimiento_planeado_id, q.procedimiento_planeado_cie9), 'procedimiento_cie9', app.cie9_de_cirugia(q.procedimiento_planeado_cie9, q.procedimiento_planeado_id),
           'por', (select n.nombre from nombres n where n.id = x.registrada_por))
    from public.cirugia_suspensiones x
    join public.cirugias q on q.id = x.cirugia_id and q.servicio_id = v_servicio and q.estancia_id = e.id
   where x.servicio_id = v_servicio and x.anulada_en is null and x.registrada_en is not null
     and (p_desde is null or x.registrada_en > p_desde)
  union all
  select m.clave, m.en, m.dato || jsonb_build_object('clase', 'movimiento')
    from movimientos m
   where m.en is not null and (p_desde is null or m.en > p_desde);
end $function$;

create or replace function app.pase_de_visita_en(p_ahora timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
  v_zona text;
  v_hoy date;
  v_inicio timestamptz;
  v_resultado jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  v_zona := app.zona_horaria_servicio(v_servicio);
  v_hoy := app.fecha_local(p_ahora - interval '7 hours', v_zona);
  select min(v.visto_en) into v_inicio from public.pase_vistos v
   where v.servicio_id = v_servicio and v.fecha = v_hoy and v.persona_id = v_yo and v.anulado_en is null;

  with
  activos as materialized (
    select e.id, e.ingreso_en from public.estancias e
     where e.servicio_id = v_servicio and e.egreso_en is null and e.invalidada_en is null
  ),
  hoy as materialized (
    select v.* from public.pase_vistos v
     where v.servicio_id = v_servicio and v.fecha = v_hoy and v.anulado_en is null
  ),
  hechos as (
    -- Pendientes cerrados (no anulados) de los últimos 14 días y vistos del pase (cualquier día).
    select x.id, x.estancia_id, x.cerrado_en as en, 'pendiente' as clase, x.tipo::text as tipo, x.descripcion,
           x.cierre_decision::text as decision, p.nombre_completo as por,
           app.resultado_de_pendiente(x) as resultado
      from public.pendientes x
      join activos a on a.id = x.estancia_id
      left join public.personal p on p.id = x.cerrado_por and p.servicio_id = v_servicio
     where x.servicio_id = v_servicio and x.estado <> 'abierto'
       and x.cierre_decision is distinct from 'anulado'
       and x.cerrado_en > p_ahora - interval '14 days'
       and not app.pendiente_se_deshizo(x)
    union all
    select v.id, v.estancia_id, v.visto_en, 'visto', null, null, null, p.nombre_completo, null::jsonb
      from public.pase_vistos v
      join activos a on a.id = v.estancia_id
      left join public.personal p on p.id = v.persona_id and p.servicio_id = v_servicio
     where v.servicio_id = v_servicio and v.anulado_en is null and v.visto_en > p_ahora - interval '14 days'
  ),
  ultimos as (
    select h.*, row_number() over (partition by h.estancia_id order by h.en desc, h.id) as n from hechos h
  ),
  ayer as (
    -- Los que ya estaban internados ayer (ingresaron antes del fin de ese día de guardia) y nadie
    -- marcó en el pase de ayer.
    select a.id from activos a
     where app.fecha_local(a.ingreso_en - interval '7 hours', v_zona) < v_hoy
       and not exists (select from public.pase_vistos v
                        where v.servicio_id = v_servicio and v.estancia_id = a.id
                          and v.fecha = v_hoy - 1 and v.anulado_en is null)
  )
  select jsonb_build_object(
    'fecha', v_hoy,
    'generado_en', p_ahora,
    -- Zona de la unidad: la pantalla dice «Hoy 08:12» con la hora de pared de la unidad.
    'zona', v_zona,
    'yo', v_yo,
    'vistos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', h.id, 'estancia_id', h.estancia_id, 'persona_id', h.persona_id,
               'nombre', p.nombre_completo, 'visto_en', h.visto_en, 'mio', h.persona_id = v_yo)
             order by h.visto_en, h.id)
        from hoy h
        join activos a on a.id = h.estancia_id
        left join public.personal p on p.id = h.persona_id and p.servicio_id = v_servicio), '[]'::jsonb),
    'mi_inicio', v_inicio,
    -- Pendientes que agregó a mano quien mira desde su primer visto de hoy (aproximación de «nació
    -- en el pase» mientras el pendiente no traiga su origen; ver el reporte p2).
    'agregados', case when v_inicio is null then 0 else (
      select count(*) from public.pendientes x
       where x.servicio_id = v_servicio and x.creado_por = v_yo and x.origen = 'manual'
         and x.cierre_decision is distinct from 'anulado'
         and x.creado_en >= v_inicio) end,
    -- Del servicio, para la línea del jefe: pacientes vistos hoy por alguien y pendientes agregados a
    -- mano hoy (desde el inicio del día de guardia).
    'vistos_servicio', (select count(distinct h.estancia_id) from hoy h join activos a on a.id = h.estancia_id),
    'agregados_servicio', (
      select count(*) from public.pendientes x
       where x.servicio_id = v_servicio and x.origen = 'manual'
         and x.cierre_decision is distinct from 'anulado'
         and app.fecha_local(x.creado_en - interval '7 hours', v_zona) = v_hoy),
    'ultimos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'estancia_id', u.estancia_id, 'en', u.en, 'clase', u.clase, 'tipo', u.tipo,
               'descripcion', u.descripcion, 'decision', u.decision, 'por', u.por, 'resultado', u.resultado)
             order by u.estancia_id, u.en desc, u.id)
        from ultimos u where u.n <= 10), '[]'::jsonb),
    'ayer_sin_ver', coalesce((select jsonb_agg(y.id) from ayer y), '[]'::jsonb),
    'hubo_pase_ayer', exists (select from public.pase_vistos v
                               where v.servicio_id = v_servicio and v.fecha = v_hoy - 1 and v.anulado_en is null)
  ) into v_resultado;
  return v_resultado;
end $function$;

create or replace function app.modo_estado()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
  v_ajustes jsonb := app.modo_ajustes();
  v_desde timestamptz;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  v_desde := app.guardia_desde();
  return jsonb_build_object(
    'generado_en', now(),
    'yo', v_yo,
    'soy_residente', v_yo is not null and (app.residente_activo(v_servicio, v_yo)).id is not null,
    'ajustes', v_ajustes,
    'tomas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pendiente_id', t.pendiente_id, 'estancia_id', t.estancia_id, 'tanda', t.tanda_clave,
               'persona', jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'grado', re.grado),
               'tomada_en', t.tomada_en, 'ultimo_avance_en', t.ultimo_avance_en,
               'soltada_en', t.soltada_en, 'soltada_motivo', t.soltada_motivo,
               'vigente', t.soltada_en is null and x.estado = 'abierto'
                          and not app.modo_toma_caduca(v_servicio, t))
             order by t.tomada_en, t.pendiente_id)
        from public.pendiente_tomas t
        join public.pendientes x on x.id = t.pendiente_id and x.servicio_id = v_servicio
        join public.personal p on p.id = t.persona_id and p.servicio_id = v_servicio
        left join public.residentes re on re.personal_id = p.id and re.servicio_id = v_servicio
       where t.servicio_id = v_servicio and t.origen = 'modo'
         and (t.soltada_en is null or t.tomada_en >= least(v_desde, now() - interval '12 hours'))),
      '[]'::jsonb),
    'aplazamientos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pendiente_id', x.id, 'estancia_id', a.estancia_id, 'clase', a.clase,
               'motivo', a.motivo, 'nota', a.nota, 'en', a.creado_en,
               'persona', jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'grado', re.grado))
             order by a.creado_en, a.id)
        from public.pendientes x
        -- 1384: lo que se deshizo y sigue abierto conserva lo que otra persona dijo de él.
        join public.pendiente_aplazamientos a on a.servicio_id = v_servicio
         and a.pendiente_id = any (case when app.pendiente_deshecho(x) then app.pendiente_con_lo_deshecho(x) else array[x.id] end)
        join public.personal p on p.id = a.persona_id and p.servicio_id = v_servicio
        left join public.residentes re on re.personal_id = p.id and re.servicio_id = v_servicio
       where x.servicio_id = v_servicio and x.estado = 'abierto'), '[]'::jsonb),
    'presencias', coalesce((
      select jsonb_agg(jsonb_build_object(
               'persona', jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'grado', re.grado),
               'dispositivo', pr.dispositivo, 'activa_desde', pr.activa_desde, 'visto_en', pr.visto_en)
             order by pr.activa_desde, p.id)
        from public.pendientera_presencias pr
        join public.personal p on p.id = pr.persona_id and p.servicio_id = v_servicio
        left join public.residentes re on re.personal_id = p.id and re.servicio_id = v_servicio
       where pr.servicio_id = v_servicio
         and pr.visto_en > now() - make_interval(mins => (v_ajustes ->> 'presencia_min')::int)), '[]'::jsonb),
    'hechos_hoy', case when v_yo is null then 0 else
        (select count(*) from public.pendientes x
          where x.servicio_id = v_servicio and x.estado = 'resuelto' and x.cerrado_por = v_yo
            and x.cerrado_en >= v_desde and not app.pendiente_se_deshizo(x))
      + (select count(*) from public.pendiente_solicitudes s
          where s.servicio_id = v_servicio and s.registrada_por = v_yo and s.heredada_de is null
            and s.deshecha_en is null and s.creado_en >= v_desde) end);
end $function$;

create or replace function app.protocolo_propuesto_de(e estancias)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  regla text[] := app.protocolo_tipos_regla(e, true);
  labs jsonb := app.censo_labs_vigentes(e.id);
  vig jsonb := app.vigencia_labs(e);
  requeridos text[] := array['hb', 'tp', 'plaquetas']
                       || case when 'diabetes' = any (e.comorbilidades) then array['glucosa'] else '{}'::text[] end;
  renglones jsonb := '[]'::jsonb;
  t text;
  r jsonb;
  ab public.pendientes;
  hecho public.pendientes;
  v jsonb;
  vencidos jsonb;
  desde timestamptz;
  completos boolean;
begin
  foreach t in array app.protocolo_renglones() loop
    -- TSH: solo para el tiroideo (es lo único que la regla pide de laboratorio aparte).
    if t = 'tomar_tsh' and not ('tiroides' = any (e.comorbilidades)) then
      continue;
    end if;
    -- Ya pedido (abierto en cualquier tiempo): nunca se duplica. Los laboratorios cuentan con
    -- «Actualizar laboratorios» y el «¿Ya se tomaron?» de antes.
    select * into ab from public.pendientes x
     where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'abierto'
       and (x.tipo::text = t
            or (t = 'labs_prequirurgicos' and x.tipo in ('labs_tomados', 'actualizar_labs')))
     order by x.creado_en limit 1;
    if ab.id is not null then
      r := jsonb_build_object('tipo', t, 'estado', 'abierto', 'marcado', false, 'pendiente_id', ab.id,
                              'desde', coalesce(ab.nacio_en, ab.creado_en));
    elsif t = 'labs_prequirurgicos' then
      completos := not exists (select from unnest(requeridos) k
                                where coalesce(jsonb_typeof(labs -> k), '') <> 'object');
      vencidos := coalesce(vig -> 'vencidos', '[]'::jsonb);
      desde := (select min((labs -> k ->> 'tomado_en')::timestamptz) from unnest(requeridos) k
                 where jsonb_typeof(labs -> k) = 'object');
      if completos and jsonb_array_length(vencidos) = 0 then
        r := jsonb_build_object('tipo', t, 'estado', 'ya_tiene', 'marcado', false, 'desde', desde);
      elsif jsonb_array_length(vencidos) > 0 then
        r := jsonb_build_object('tipo', t, 'estado', 'vencido', 'marcado', true, 'desde', desde,
                                'detalle', vencidos);
      else
        r := jsonb_build_object('tipo', t, 'estado', 'falta', 'marcado', true);
      end if;
    elsif t in ('vpo', 'vpa') then
      v := app.censo_valoracion_vigente(e.id, t::public.tipo_valoracion);
      if v ->> 'resultado' in ('apto', 'condicionada', 'apto_con_recomendaciones') then
        r := jsonb_build_object('tipo', t, 'estado', 'ya_tiene', 'marcado', false, 'desde', v ->> 'fecha',
                                'detalle', jsonb_build_object('resultado', v ->> 'resultado', 'valoro', v ->> 'valoro'));
      elsif t = any (regla) then
        r := jsonb_build_object('tipo', t, 'estado', 'falta', 'marcado', true);
      else
        r := jsonb_build_object('tipo', t, 'estado', 'no_la_pide', 'marcado', false,
                                'detalle', jsonb_build_object('edad', cfg ->> 'edad_valoracion'));
      end if;
    elsif t = 'material_osteosintesis' then
      r := jsonb_build_object('tipo', t, 'estado', 'opcional', 'marcado', false);
    else
      -- ECG, tele de tórax, radiografía de la lesión, TSH: el último hecho en esta estancia.
      select * into hecho from public.pendientes x
       where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.tipo::text = t
         and x.estado = 'resuelto' and x.cierre_decision = 'hecho' and not app.pendiente_se_deshizo(x)
       order by x.cerrado_en desc limit 1;
      if t = 'tomar_tsh' and exists (select from public.laboratorios l
                                      where l.servicio_id = e.servicio_id and l.estancia_id = e.id and l.anulado_en is null and l.tsh is not null) then
        r := jsonb_build_object('tipo', t, 'estado', 'ya_tiene', 'marcado', false,
                                'desde', (select max(l.tomado_en) from public.laboratorios l
                                           where l.servicio_id = e.servicio_id and l.estancia_id = e.id and l.anulado_en is null and l.tsh is not null));
      elsif hecho.id is not null then
        r := jsonb_build_object('tipo', t, 'estado', 'ya_tiene', 'marcado', false, 'desde', hecho.cerrado_en);
      else
        r := jsonb_build_object('tipo', t, 'estado', 'falta', 'marcado', true);
      end if;
    end if;
    renglones := renglones || r;
    ab := null;
    hecho := null;
  end loop;
  return jsonb_build_object(
    'estancia_id', e.id,
    'en_protocolo', e.requiere_protocolo,
    'estado', e.estado,
    'operado', exists (select from public.cirugias c
                        where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada'),
    'renglones', renglones);
end $function$;

create or replace function app.fotos_de_pendientes(p_estancia uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'pendiente_id', p.id, 'tipo', p.tipo, 'estado', p.estado, 'creado_en', p.creado_en,
      'cerrado_en', p.cerrado_en,
      'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en desc), '[]'::jsonb)
                  from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                 where j.pendiente_id = any (case when p.tipo in ('rx_lesion', 'rx_control')
                                                  then app.cadena_de_estudio(p) else app.pendiente_con_lo_deshecho(p) end)
                   and a.subido_en is not null))
    order by p.creado_en, p.id), '[]'::jsonb)
    from public.pendientes p
   where p.estancia_id = p_estancia and p.estado <> 'cancelado' and not app.pendiente_se_deshizo(p)
     and p.tipo in ('vpo', 'vpa', 'ecg', 'rx_lesion', 'rx_torax', 'rx_control')
     -- Un estudio de imagen al que ya siguió otra fila se lee en la vigente.
     and not (p.tipo in ('rx_lesion', 'rx_control')
              and exists (select from public.pendientes s
                           where s.anterior_id = p.id and s.tipo = p.tipo and s.servicio_id = p.servicio_id))
$function$;

create or replace function app.resultado_de_pendiente(p pendientes)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_labs jsonb := '[]'::jsonb;
  v_vals jsonb := '[]'::jsonb;
  v_ligado text := null;
  b public.baterias_laboratorio;
  v public.valoraciones;
begin
  if p.id is null or p.estado = 'abierto' then
    return null;
  end if;
  -- Por id (0630).
  select coalesce(jsonb_agg(app.bateria_resultado_json(x) order by x.tomado_en, x.secuencia), '[]'::jsonb)
    into v_labs
    from public.baterias_laboratorio x
   where x.id in (select r.bateria_id from public.pendiente_resultados r
                   where r.pendiente_id = p.id and r.servicio_id = p.servicio_id and r.bateria_id is not null)
     and x.servicio_id = p.servicio_id;
  select coalesce(jsonb_agg(jsonb_build_object('tipo', x.tipo, 'resultado', x.resultado, 'riesgo', x.riesgo,
                                               'nota', x.nota, 'fecha', x.fecha, 'anulada', x.anulado_en is not null)
                            order by x.creado_en), '[]'::jsonb)
    into v_vals
    from public.valoraciones x
   where x.id in (select r.valoracion_id from public.pendiente_resultados r
                   where r.pendiente_id = p.id and r.servicio_id = p.servicio_id and r.valoracion_id is not null)
     and x.servicio_id = p.servicio_id;
  if jsonb_array_length(v_labs) > 0 or jsonb_array_length(v_vals) > 0 then
    v_ligado := 'id';
  elsif p.estado = 'resuelto' and p.cerrado_en < app.resultados_ligados_desde() then
    -- Regla de lectura de lo cerrado antes de 0630 (2).
    if p.tipo = any (app.tipos_con_resultado_de_laboratorio()) then
      select x.* into b from public.baterias_laboratorio x
       where x.servicio_id = p.servicio_id and x.estancia_id = p.estancia_id
         and x.creado_en <= p.cerrado_en and (x.creado_en = p.cerrado_en or x.creado_en >= p.creado_en)
         and app.bateria_sirve_a(x, p.tipo)
       order by (x.creado_en = p.cerrado_en) desc, x.creado_en desc, x.secuencia desc
       limit 1;
      if b.id is not null then
        v_labs := jsonb_build_array(app.bateria_resultado_json(b));
        v_ligado := case when b.creado_en = p.cerrado_en then 'misma_captura' else 'aproximado' end;
      end if;
    elsif p.tipo in ('vpo', 'vpa') then
      select x.* into v from public.valoraciones x
       where x.servicio_id = p.servicio_id and x.estancia_id = p.estancia_id and x.tipo::text = p.tipo::text
         and x.creado_en = p.cerrado_en
       order by x.secuencia desc limit 1;
      if v.id is not null then
        v_vals := jsonb_build_array(jsonb_build_object('tipo', v.tipo, 'resultado', v.resultado, 'riesgo', v.riesgo,
                                                       'nota', v.nota, 'fecha', v.fecha,
                                                       'anulada', v.anulado_en is not null));
        v_ligado := 'misma_captura';
      end if;
    end if;
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'ligado', v_ligado,
    'labs', nullif(v_labs, '[]'::jsonb),
    'valoraciones', nullif(v_vals, '[]'::jsonb),
    -- El primer tiempo de un pendiente de solicitud (hoja impresa con su folio, o entregada sin hoja).
    'solicitud', (select jsonb_build_object('modo', s.modo, 'folio', s.folio, 'desde', s.desde)
                    from public.pendiente_solicitudes s
                   where s.servicio_id = p.servicio_id and s.pendiente_id = p.id and s.deshecha_en is null
                   order by s.desde desc limit 1),
    -- El material que se eligió en su panel (1295): su folio y, si se imprimió, cuándo.
    'material', case when p.tipo = 'material_osteosintesis' and p.estado = 'resuelto' and p.cierre_decision = 'hecho'
                          and not app.material_es_llegada(p) then (
                  select jsonb_build_object('folio', x.folio, 'impreso_en', x.impreso_en)
                    from public.solicitudes_material m
                    join public.solicitud_material_pedidos x on x.solicitud_id = m.id and x.servicio_id = m.servicio_id
                   where m.servicio_id = p.servicio_id and m.anulada_en is null and x.anulado_en is null
                     and (m.estancia_id = p.estancia_id
                          or m.cirugia_id in (select c.id from public.cirugias c
                                               where c.estancia_id = p.estancia_id and c.servicio_id = p.servicio_id))
                     and p.cerrado_en >= x.creado_en
                   order by x.creado_en desc, x.id limit 1) end,
    'llegada', case when app.material_es_llegada(p) then true end,
    -- La nota con que se cerró (para las listas que no la traen, como «Lo último» del pase).
    'nota', nullif(trim(app.nota_vigente(p.estancia_id, p.tipo::text, p.cierre_decision::text, p.cierre_nota)), ''),
    -- Vuelta de una serie (0599, 0672): la app decide si su cierre sin nada dice solo «Hecho».
    'serie', case when jsonb_typeof(p.datos -> 'serie') = 'object' then true end,
    -- Un «otro» que nació de lo que pidió una valoración (0691; app.hilo_crear_pedidos: «Actualizar
    -- indicaciones: …» o el texto libre «Otro»): cerrado sin nada dice solo «Hecho».
    'de_valoracion', case when p.tipo = 'otro' and jsonb_typeof(p.datos -> 'para') = 'string'
                               and exists (select from public.valoracion_pedidos vp
                                            where vp.hijo_id = p.id and vp.servicio_id = p.servicio_id)
                          then true end,
    -- Lo que se agregó después de cerrarlo (0671), con quién y cuándo, en orden.
    'agregados', (select jsonb_agg(jsonb_build_object(
                           'texto', g.texto, 'en', g.creado_en,
                           'por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo)
                                     from public.personal m
                                    where m.id = g.creado_por and m.servicio_id = g.servicio_id))
                         order by g.creado_en, g.id)
                    from public.pendiente_resultados_agregados g
                   where g.servicio_id = p.servicio_id and g.pendiente_id = p.id),
    -- Cuántas fotos vivas tiene ligadas (para las listas que no traen las fotos).
    'fotos', nullif((select count(*) from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                      where j.pendiente_id = any (app.pendiente_con_lo_deshecho(p)) and j.estancia_id = p.estancia_id
                        and j.servicio_id = p.servicio_id and a.servicio_id = p.servicio_id
                        and a.subido_en is not null and a.anulado_en is null), 0),
    -- Paciente a cargo de otro servicio: la última actualización diaria.
    'actualizacion', (select jsonb_build_object('texto', a.texto, 'en', a.creado_en)
                        from public.pendiente_actualizaciones a
                       where a.servicio_id = p.servicio_id and a.pendiente_id = p.id
                       order by a.secuencia desc limit 1)));
end $function$;

create or replace function app.programar_json_de(e estancias, p_ahora jsonb)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE
AS $function$
  with linaje as (
    select p.*, coalesce(p.nacio_de, p.id) as raiz,
           app.instantes_deshechos(e.id, e.servicio_id) as deshechos  -- 1384: cambió y regresó; no cuenta
      from public.pendientes p
     where p.servicio_id = e.servicio_id and p.estancia_id = e.id and p.tipo = 'programar_cirugia' and p.estado = 'abierto')
  select jsonb_build_object(
    'pendiente_id', p.id,
    -- Su nacimiento (0141): se conserva al volver tras cerrarse sin operarse.
    'desde', p.nacio_en,
    'condicion', coalesce(p.datos ->> 'condicion', 'listo'),
    'motivos', coalesce(p.datos -> 'motivos', '[]'::jsonb),
    -- En vivo (lo que vence con el reloj se ve antes de la sincronización de cada hora).
    'ahora', p_ahora,
    -- Desde cuándo está listo / le falta: el último evento de cada clase en su linaje (los
    -- 'condicionado' de antes de 0451 cuentan como «le falta»).
    'listo_desde', (
      select max(v.creado_en) from public.programar_eventos v
       where v.servicio_id = e.servicio_id and v.estancia_id = e.id and v.creado_en <> all (p.deshechos) and v.tipo in ('nace', 'listo')
         and v.pendiente_id in (select y.id from public.pendientes y
                                 where y.servicio_id = e.servicio_id and y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                   and coalesce(y.nacio_de, y.id) = p.raiz)),
    'le_falta_desde', (
      select max(v.creado_en) from public.programar_eventos v
       where v.servicio_id = e.servicio_id and v.estancia_id = e.id and v.creado_en <> all (p.deshechos) and v.tipo in ('le_falta', 'condicionado')
         and v.pendiente_id in (select y.id from public.pendientes y
                                 where y.servicio_id = e.servicio_id and y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                   and coalesce(y.nacio_de, y.id) = p.raiz)),
    'detenciones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'motivo', d.motivo, 'texto', d.texto, 'desde', d.creado_en,
               'por', (select m.nombre_completo from public.personal m where m.id = d.creado_por and m.servicio_id = e.servicio_id),
               'pendiente_id', d.pendiente_id,
               'bloquea', d.motivo in ('piel_infeccion', 'otro'),
               'puede_deshacer', d.creado_en > now() - interval '10 minutes' and app.es_mio_o_jefe(d.creado_por))
             order by d.creado_en, d.id)
        from public.programar_detenciones d
       where d.servicio_id = e.servicio_id and d.estancia_id = e.id and d.programar_id = p.raiz and d.terminada_en is null), '[]'::jsonb))
    from linaje p
$function$;

revoke all on function app.pendiente_siguiente(public.pendientes), app.pendiente_deshecho(public.pendientes),
  app.pendiente_de_ahora(uuid, uuid), app.tomas_vuelven(uuid[], uuid, uuid, timestamptz), app.permisos_vuelven(uuid, uuid, timestamptz),
  app.pendiente_pasar_quien_lo_tiene(uuid, uuid, uuid), app.pendiente_usa_captura(public.pendientes, timestamptz, text[]),
  app.labs_prequirurgicos_completos(uuid), app.rechazar_captura_usada(public.pendientes), app.fn_deshacer_pendiente(uuid, uuid),
  app.pendiente_se_deshizo(public.pendientes), app.pendiente_se_deshizo_json(public.pendientes),
  app.pendiente_con_lo_deshecho(public.pendientes),
  app.instantes_deshechos(uuid, uuid), app.pendientes_deshechos(uuid),
  app.pendiente_vuelve_lo_que_cerro(uuid, uuid, uuid), app.rechazar_si_otra_persona_anoto(public.pendientes),
  app.rechazar_por_cambio(jsonb, text), app.quien_lo_anulo(text, uuid), app.quien_le_puso_algo(public.pendientes),
  app.rechazar_si_cambio(public.pendientes), app.rechazar_si_lo_rehicieron(public.pendientes), app.pendiente_reabrir(uuid, uuid, jsonb),
  app.pendiente_deshacer_su_origen(public.pendientes), app.pendiente_deshacer(uuid, uuid, uuid, boolean),
  app.fn_deshacer_asignacion(uuid, uuid, uuid), app.fn_deshacer_foto(uuid), app.fn_deshacer_bateria(uuid), app.fn_deshacer_hecho(uuid, uuid),
  app.fotos_del_pendiente(uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_deshacer_pendiente(uuid, uuid), app.fn_deshacer_asignacion(uuid, uuid, uuid),
  app.fn_deshacer_foto(uuid), app.fn_deshacer_bateria(uuid), app.fn_deshacer_hecho(uuid, uuid), app.fotos_del_pendiente(uuid) to authenticated;
-- Las usan lecturas con los permisos de quien mira (la política de cada tabla limita al servicio).
grant execute on function app.pendiente_deshecho(public.pendientes), app.pendiente_se_deshizo(public.pendientes),
  app.pendiente_con_lo_deshecho(public.pendientes),
  app.instantes_deshechos(uuid, uuid), app.pendientes_deshechos(uuid)
  to authenticated;
