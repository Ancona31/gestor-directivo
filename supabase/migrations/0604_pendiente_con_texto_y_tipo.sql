-- 0604 · «Agregar pendiente» con un solo camino: todo tipo lleva su texto (n1; Ángel, 6 dic;
-- docs/especificacion/origen/agregar-pendiente-ordenado.md, «Segunda vuelta»).
--
-- Ángel: «se crea el pendiente de actualizar laboratorios, pero no se dice ni cuál, ni cómo, ni bajo
-- qué condiciones… No nos sirve de nada un pendiente aplicado rápido si los demás no saben qué es».
-- Se quitan los rápidos: se escribe el pendiente y se elige su «Tipo» de la lista completa (Pendiente
-- simple, Laboratorio, Hb posquirúrgica, Estudio de imagen, Valoración o interconsulta, Transfundir,
-- Curación, Material de osteosíntesis, Envío a otra unidad, Donadores).
--
-- Modelo: ningún tipo ni columna nueva. Cada tipo de la lista se guarda con el tipo que ya tenía su
-- comportamiento (ciclo, hoja, captura, foto, serie) y el texto como su nombre, con la marca
-- `datos.escrito` de 0565. Hasta hoy esa marca solo valía para 5 tipos (otro, lab_especial,
-- rx_control, interconsulta, otra_unidad); ahora también para hb_posquirurgica, transfundir,
-- curacion, material_osteosintesis y donadores.
--
--  1. app.pendiente_datos_pedido (antes de insertar; misma función que 0565, sin grant):
--     · `escrito` se admite para los 10 tipos de la lista (lo demás, igual que 0565).
--     · Los tipos que solo admiten uno abierto por paciente (los que no son «por texto»,
--       app.tipos_por_texto, 0461) siguen igual: uno abierto. Antes un segundo pedido se fundía en
--       silencio con el abierto (on conflict do nothing en app.crear_pendiente_manual); con texto,
--       eso perdería lo escrito. Un pedido ESCRITO a mano (origen manual, sin anterior, fuera de una
--       serie) de uno de esos tipos con OTRO texto se rechaza con un mensaje claro (23505). El mismo
--       texto (un doble toque) sigue devolviendo el que ya estaba.
--  2. Los pendientes de antes (sin texto) no cambian: se siguen leyendo por su tipo.
--
-- Reglas de varias unidades: la búsqueda del abierto va por la estancia del pendiente que se inserta
-- y su servicio (ya tomados en app.censo_tomar_estancia con el servicio de la sesión); nada llega del
-- cliente sin pasar por ahí. Sin tablas nuevas.

create or replace function app.pendiente_datos_pedido() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio text;
  v_ambito text;
  v_n numeric;
  v_abierto public.pendientes;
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
  -- Escrito a mano con su tipo: el texto es su nombre (0565; n1: los 10 tipos de la lista).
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
    -- Uno abierto por paciente (como cuando era rápido): otro texto no se funde en silencio.
    if not (new.tipo = any (app.tipos_por_texto()))
       and new.origen = 'manual' and new.anterior_id is null and not new.datos ? 'serie' then
      select * into v_abierto from public.pendientes x
       where x.estancia_id = new.estancia_id and x.servicio_id = new.servicio_id
         and x.tipo = new.tipo and x.estado = 'abierto'
       limit 1;
      if v_abierto.id is not null
         and coalesce(lower(trim(v_abierto.descripcion)), '') <> lower(trim(new.descripcion)) then
        raise exception 'Ya hay un pendiente de ese tipo abierto: «%». Complétalo o elige otro tipo.',
          app.texto_breve_pendiente(v_abierto)
          using errcode = '23505', hint = 'tipo_ya_abierto';
      end if;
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
comment on function app.pendiente_datos_pedido() is
  'Valida y completa los datos del pedido de un pendiente al nacer (0565; 0604: el texto escrito vale para los 10 tipos de «Agregar pendiente» y uno abierto por paciente no se funde con otro texto).';
