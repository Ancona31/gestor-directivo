-- Registro de cambios, PR 2 (fase 3, docs/propuestas/fase-3-registro-de-cambios.md): cada tabla anota lo que cambió en el
-- mismo guardado. Nadie lo lee todavía: las pantallas siguen con los avisos de hoy.
--
-- Cómo se lee una función de aquí:
--   · «filas» son los renglones que tocó la instrucción (los nuevos; al borrar, los que se fueron). Las tablas donde puede
--     cambiar a quién o a qué día pertenece el renglón llevan además el disparador «anotar_antes», que anota lo de antes.
--   · Va una función por forma de llegar al sujeto, con el SQL fijo: armarlo al vuelo sumaba de 7 a 10 ms por guardado.
--   · El servicio y la unidad salen siempre del renglón.
--   · Si el renglón no dice de quién es, el sujeto es el servicio: «cambió algo de esta clase, relee toda la clase».
-- Toda tabla de «public» anota o está declarada, con su razón, en supabase/tests/1547_cada_tabla_anota.sql.

-- La pausa se revisa en un solo lugar, para todo el que anote.
create function app.registro_sin_pausa() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if exists (select from privado.registro_estado e where e.servicio_id = new.servicio_id and e.en_pausa) then
    return null;
  end if;
  return new;
end $$;
create trigger sin_pausa before insert on privado.registro_cambios for each row execute function app.registro_sin_pausa();

-- ── Lo que arrastra un cambio ────────────────────────────────────────────────────

-- Un paciente cambió: en Quirófano, que es de todo el hospital, cambian su cirugía y su renglón de la junta si ya lo subieron.
-- De las cirugías cerradas, solo las de los últimos dos días.
create function app.anotar_en_quirofano(p_estancias uuid[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select c.unidad_id, c.servicio_id, 'hospital', 'cirugia', c.id from public.cirugias c
   where c.estancia_id = any (p_estancias) and c.estado <> 'cancelada' and (c.cerrada_en is null or c.cerrada_en > now() - interval '2 days')
  on conflict do nothing;
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select e.unidad_id, e.servicio_id, 'hospital', 'cirugia', e.id
    from public.estancias e join public.mesa_cirugia_datos d on d.unidad_id = e.unidad_id and d.ref_tipo = 'estancia' and d.ref_id = e.id
   where e.id = any (p_estancias) and d.subida_en is not null
  on conflict do nothing;
end $$;

-- Una cirugía cambió: cambia su paciente, y el pedido de material que ve cada empresa.
create function app.anotar_lo_de_la_cirugia(p_cirugias uuid[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select c.unidad_id, c.servicio_id, 'servicio', 'paciente', c.estancia_id from public.cirugias c
   where c.id = any (p_cirugias) and c.estancia_id is not null
  on conflict do nothing;
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, empresa_id, clase, sujeto)
  select distinct k.unidad_id, k.servicio_id, 'empresa', k.empresa_id, 'material', k.solicitud_id
    from public.solicitudes_material s join public.solicitud_material_claves k on k.solicitud_id = s.id and k.servicio_id = s.servicio_id
   where s.cirugia_id = any (p_cirugias) and k.empresa_id is not null
  on conflict do nothing;
end $$;

-- Un pedido de material cambió: para su servicio, para cada empresa que lleva algo y para la cirugía y el paciente que lo esperan.
create function app.anotar_pedidos(p_solicitudes uuid[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select s.unidad_id, s.servicio_id, x.alcance, x.clase, x.sujeto
    from public.solicitudes_material s left join public.cirugias c on c.id = s.cirugia_id and c.servicio_id = s.servicio_id,
         lateral (values ('servicio', 'material', s.id), ('servicio', 'paciente', coalesce(c.estancia_id, s.estancia_id)),
                         ('hospital', 'cirugia', coalesce(s.cirugia_id, s.cirugia_otro_id))) x (alcance, clase, sujeto)
   where s.id = any (p_solicitudes) and x.sujeto is not null
  on conflict do nothing;
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, empresa_id, clase, sujeto)
  select distinct k.unidad_id, k.servicio_id, 'empresa', k.empresa_id, 'material', k.solicitud_id
    from public.solicitud_material_claves k where k.solicitud_id = any (p_solicitudes) and k.empresa_id is not null
  on conflict do nothing;
end $$;

-- Lo mismo, desde sus opciones, renglones y claves. Al hacer un pedido se escriben muchos en el mismo guardado: con el primero basta.
create function app.anotar_pedidos_una_vez(p_solicitudes uuid[], p_servicio uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v uuid[] := array(select x from unnest(p_solicitudes) x
                     where not exists (select from privado.registro_cambios r where r.servicio_id = p_servicio and r.tx = pg_current_xact_id()
                                          and r.clase = 'material' and r.sujeto = x and r.alcance = 'servicio'));
begin
  if v <> '{}' then
    perform app.anotar_pedidos(v);
  end if;
end $$;

-- ── Una función por forma de llegar al sujeto ────────────────────────────────────
-- Una instrucción que no tocó ningún renglón también las llama: las que arrastran algo más lo miran primero y salen.

-- El renglón dice de qué internamiento es. Argumento: la clase.
create function app.anotar_por_estancia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select from filas) then
    return null;
  end if;
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'servicio', tg_argv[0], coalesce(f.estancia_id, f.servicio_id) from filas f
  on conflict do nothing;
  if tg_argv[0] = 'paciente' then
    perform app.anotar_en_quirofano(array(select distinct f.estancia_id from filas f where f.estancia_id is not null));
  end if;
  return null;
end $$;

-- El internamiento mismo.
create function app.anotar_estancia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select from filas) then
    return null;
  end if;
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'servicio', 'paciente', f.id from filas f
  on conflict do nothing;
  perform app.anotar_en_quirofano(array(select f.id from filas f));
  return null;
end $$;

-- La persona: cambia en cada uno de sus internamientos.
create function app.anotar_paciente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select from filas) then
    return null;
  end if;
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select e.unidad_id, e.servicio_id, 'servicio', 'paciente', e.id from filas f join public.estancias e on e.paciente_id = f.id and e.servicio_id = f.servicio_id
  on conflict do nothing;
  perform app.anotar_en_quirofano(array(select e.id from filas f join public.estancias e on e.paciente_id = f.id and e.servicio_id = f.servicio_id));
  return null;
end $$;

-- Un archivo: cambia el paciente que lo tiene adjunto. Sin adjunto no se ve en ninguna pantalla.
create function app.anotar_archivo() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct j.unidad_id, j.servicio_id, 'servicio', 'estudio', j.estancia_id from filas f join public.adjuntos j on j.archivo_id = f.id and j.servicio_id = f.servicio_id
   where j.estancia_id is not null
  on conflict do nothing;
  return null;
end $$;

-- El renglón dice de qué pendiente es. Argumento: la clase.
create function app.anotar_por_pendiente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct p.unidad_id, p.servicio_id, 'servicio', tg_argv[0], p.estancia_id from filas f join public.pendientes p on p.id = f.pendiente_id and p.servicio_id = f.servicio_id
  on conflict do nothing;
  return null;
end $$;

-- El renglón dice de qué prioridad es.
create function app.anotar_por_prioridad() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct p.unidad_id, p.servicio_id, 'servicio', 'pendiente', p.estancia_id from filas f join public.pendiente_prioridades p on p.id = f.prioridad_id and p.servicio_id = f.servicio_id
  on conflict do nothing;
  return null;
end $$;

-- La cirugía misma. Lo segundo alcanza al paciente de antes cuando la cirugía se separa de él.
create function app.anotar_cirugia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select from filas) then
    return null;
  end if;
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'hospital', 'cirugia', f.id from filas f
  on conflict do nothing;
  perform app.anotar_lo_de_la_cirugia(array(select distinct f.id from filas f where f.id is not null));
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'servicio', 'paciente', f.estancia_id from filas f where f.estancia_id is not null
  on conflict do nothing;
  return null;
end $$;

-- El renglón dice de qué cirugía es.
create function app.anotar_por_cirugia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select from filas) then
    return null;
  end if;
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'hospital', 'cirugia', coalesce(f.cirugia_id, f.servicio_id) from filas f
  on conflict do nothing;
  perform app.anotar_lo_de_la_cirugia(array(select distinct f.cirugia_id from filas f where f.cirugia_id is not null));
  return null;
end $$;

-- Una cirugía en su sala y su día.
create function app.anotar_programacion() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select from filas) then
    return null;
  end if;
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto, dia)
  select distinct f.unidad_id, f.servicio_id, 'hospital', 'cirugia', coalesce(f.cirugia_id, f.cirugia_otro_id, f.servicio_id), f.fecha from filas f
  on conflict do nothing;
  perform app.anotar_lo_de_la_cirugia(array(select distinct f.cirugia_id from filas f where f.cirugia_id is not null));
  return null;
end $$;

-- Una cirugía de un servicio que no usa la app.
create function app.anotar_cirugia_de_otro() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'hospital', 'cirugia', f.id from filas f
  on conflict do nothing;
  return null;
end $$;

-- Lo que la junta escribe de una cirugía, de un paciente por programar o de un pendiente suyo: el sujeto es ese.
create function app.anotar_cirugia_de_la_mesa() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'hospital', 'cirugia', f.ref_id from filas f
  on conflict do nothing;
  return null;
end $$;

-- El orden de la cola de un servicio: solo lo ve él.
create function app.anotar_en_la_cola() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'servicio', 'cirugia', coalesce(f.cirugia_id, f.estancia_id, f.servicio_id) from filas f
  on conflict do nothing;
  return null;
end $$;

-- Un estudio de una solicitud de consulta externa.
create function app.anotar_estudio_externo() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct x.unidad_id, x.servicio_id, 'hospital', 'cirugia', x.cirugia_id from filas f join public.solicitudes_externa x on x.id = f.solicitud_id and x.servicio_id = f.servicio_id
  on conflict do nothing;
  return null;
end $$;

-- Lo que es de un día completo del hospital. Argumento: la clase.
create function app.anotar_por_dia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto, dia)
  select distinct f.unidad_id, f.servicio_id, 'hospital', tg_argv[0], f.servicio_id, f.fecha from filas f
  on conflict do nothing;
  return null;
end $$;

-- Lo impreso de un día de Quirófano.
create function app.anotar_impreso_del_dia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto, dia)
  select distinct f.unidad_id, f.servicio_id, 'hospital', 'cirugia', coalesce(f.cirugia_id, f.servicio_id), f.fecha from filas f
  on conflict do nothing;
  return null;
end $$;

-- La sala misma.
create function app.anotar_sala() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'hospital', 'sala', f.id from filas f
  on conflict do nothing;
  return null;
end $$;

-- Lo de una sala, todos los días.
create function app.anotar_por_sala() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'hospital', 'sala', coalesce(f.sala_id, f.servicio_id) from filas f
  on conflict do nothing;
  return null;
end $$;

-- Lo de una sala en un día.
create function app.anotar_por_sala_y_dia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto, dia)
  select distinct f.unidad_id, f.servicio_id, 'hospital', 'sala', coalesce(f.sala_id, f.servicio_id), f.fecha from filas f
  on conflict do nothing;
  return null;
end $$;

-- El pedido de material mismo.
create function app.anotar_pedido() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.anotar_pedidos(array(select f.id from filas f));
  return null;
end $$;

-- El renglón dice de qué pedido es.
create function app.anotar_por_pedido() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.anotar_pedidos_una_vez(array_agg(distinct f.solicitud_id), f.servicio_id) from filas f group by f.servicio_id;
  return null;
end $$;

-- Una clave de un pedido y quién la lleva. Lo primero alcanza a la empresa de antes.
create function app.anotar_clave_de_pedido() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, empresa_id, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'empresa', f.empresa_id, 'material', f.solicitud_id from filas f where f.empresa_id is not null
  on conflict do nothing;
  perform app.anotar_pedidos_una_vez(array_agg(distinct f.solicitud_id), f.servicio_id) from filas f group by f.servicio_id;
  return null;
end $$;

-- Un renglón de una opción de un pedido.
create function app.anotar_renglon_de_pedido() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.anotar_pedidos_una_vez(array_agg(distinct x.solicitud_id), x.servicio_id)
     from filas f join public.solicitud_material_opciones x on x.id = f.opcion_id and x.servicio_id = f.servicio_id group by x.servicio_id;
  return null;
end $$;

-- El material usado: el sujeto es la cirugía.
create function app.anotar_material_usado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'servicio', 'material', f.cirugia_id from filas f
  on conflict do nothing;
  return null;
end $$;

-- Un renglón del material usado.
create function app.anotar_renglon_usado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct u.unidad_id, u.servicio_id, 'servicio', 'material', u.cirugia_id from filas f join public.material_usado u on u.id = f.registro_id and u.servicio_id = f.servicio_id
  on conflict do nothing;
  return null;
end $$;

-- El costo de un renglón del material usado.
create function app.anotar_costo_usado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct u.unidad_id, u.servicio_id, 'servicio', 'material', u.cirugia_id
    from filas f join public.material_usado_renglones r on r.id = f.renglon_id and r.servicio_id = f.servicio_id join public.material_usado u on u.id = r.registro_id and u.servicio_id = r.servicio_id
  on conflict do nothing;
  return null;
end $$;

-- Lo de un contrato de material.
create function app.anotar_por_contrato() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'servicio', 'catalogo_material', coalesce(f.contrato_id, f.servicio_id) from filas f
  on conflict do nothing;
  return null;
end $$;

-- Cambió algo de la cuenta de alguien: lo oye solo esa persona, para que su pantalla revise su sesión en el momento.
create function app.anotar_su_cuenta(p_unidad uuid, p_servicio uuid, p_persona uuid) returns void
language sql security definer set search_path = pg_catalog, pg_temp as $$
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select p_unidad, p_servicio, 'persona', 'acceso', p_persona where p_persona is not null
  on conflict do nothing
$$;

-- El renglón dice de qué persona es. Argumentos: el alcance y la clase.
create function app.anotar_por_persona() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, tg_argv[0], tg_argv[1], coalesce(f.personal_id, f.servicio_id) from filas f
  on conflict do nothing;
  perform app.anotar_su_cuenta(f.unidad_id, f.servicio_id, f.personal_id) from filas f;
  return null;
end $$;

-- La persona misma: su nombre se ve en Quirófano, en todo el hospital.
create function app.anotar_persona() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'hospital', 'persona', f.id from filas f
  on conflict do nothing;
  perform app.anotar_su_cuenta(f.unidad_id, f.servicio_id, f.id) from filas f;
  return null;
end $$;

-- Un aviso de la app: el de una persona, solo a ella; si no, a su servicio.
create function app.anotar_aviso() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, case when f.destinatario_id is null then 'servicio' else 'persona' end, 'aviso', coalesce(f.destinatario_id, f.servicio_id) from filas f
  on conflict do nothing;
  return null;
end $$;

-- El sujeto es el renglón mismo. Argumentos: el alcance y la clase.
create function app.anotar_por_id() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, tg_argv[0], tg_argv[1], f.id from filas f
  on conflict do nothing;
  return null;
end $$;

-- Una empresa proveedora: la ven el servicio, en su catálogo, y su propia gente.
create function app.anotar_empresa() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, empresa_id, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, a.alcance, case when a.alcance = 'empresa' then f.id end, 'catalogo_material', f.id
    from filas f, unnest(array['servicio', 'empresa']) a (alcance)
  on conflict do nothing;
  return null;
end $$;

-- Listas cortas que se releen completas. Argumentos: el alcance y la clase.
create function app.anotar_la_clase() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, tg_argv[0], tg_argv[1], f.servicio_id from filas f
  on conflict do nothing;
  return null;
end $$;

-- Los datos del hospital.
create function app.anotar_hospital() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select s.unidad_id, s.id, 'hospital', 'ajuste', s.id from filas f join public.servicios s on s.unidad_id = f.id
  on conflict do nothing;
  return null;
end $$;

-- El acceso de una persona en un equipo. Va por renglón y solo si cambió algo de fondo: la hora del último uso se escribe a
-- cada rato y no le importa a nadie. Lo oye ella; su servicio, por la lista de equipos; y el hospital solo si es de la
-- colegiada, porque quien la modera no oye a ningún servicio.
create function app.anotar_acceso() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct x.unidad_id, x.servicio_id, a.alcance, 'acceso', coalesce(x.personal_declarado_id, x.servicio_id)
    from (select old.unidad_id, old.servicio_id, old.personal_declarado_id, old.ambito where tg_op = 'UPDATE'
          union all select new.unidad_id, new.servicio_id, new.personal_declarado_id, new.ambito) x,
         unnest(array['persona', 'servicio', 'hospital']) a (alcance)
   where a.alcance = 'servicio' or (x.personal_declarado_id is not null and (a.alcance = 'persona' or x.ambito = 'colegiada'))
  on conflict do nothing;
  return null;
end $$;
create trigger anotar_nuevas after insert on public.sesiones_dispositivo for each row execute function app.anotar_acceso();
create trigger anotar_cambiadas after update on public.sesiones_dispositivo for each row
  when ((old.revocada_en, old.personal_declarado_id, old.etiqueta, old.compartida, old.nombre_fijo, old.recordado, old.equipo)
        is distinct from (new.revocada_en, new.personal_declarado_id, new.etiqueta, new.compartida, new.nombre_fijo, new.recordado, new.equipo))
  execute function app.anotar_acceso();

-- Una cuenta a la que se le quitó el segundo factor (al recuperarla): sus otros equipos dejan de entrar.
create function app.anotar_segundo_factor() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.anotar_su_cuenta(p.unidad_id, p.servicio_id, p.id) from public.personal p where p.auth_user_id = new.user_id;
  return null;
end $$;
create trigger anotar_cambiadas after update on privado.segundo_factor_sesiones for each row
  when (new.verificado_en = '-infinity' and old.verificado_en is distinct from new.verificado_en)
  execute function app.anotar_segundo_factor();

-- ── Qué tabla usa cuál ───────────────────────────────────────────────────────────

-- Pone los disparadores de una tabla. «p_antes»: sí, si el renglón puede cambiar de dueño, de día o de empresa.
create function app.anotar_tabla(p_tabla regclass, p_funcion text, p_antes boolean, variadic p_args text[] default '{}') returns void
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  v_llama text := format('for each statement execute function app.%I(%s)', p_funcion, (select string_agg(quote_literal(a), ', ') from unnest(p_args) a));
begin
  execute format('create trigger anotar_nuevas after insert on %s referencing new table as filas %s', p_tabla, v_llama);
  execute format('create trigger anotar_cambiadas after update on %s referencing new table as filas %s', p_tabla, v_llama);
  execute format('create trigger anotar_borradas after delete on %s referencing old table as filas %s', p_tabla, v_llama);
  if p_antes then
    execute format('create trigger anotar_antes after update on %s referencing old table as filas %s', p_tabla, v_llama);
  end if;
end $$;

do $$
declare
  t text;
begin
  -- Paciente
  perform app.anotar_tabla('public.estancias', 'anotar_estancia', false);
  -- La persona internada
  perform app.anotar_tabla('public.pacientes', 'anotar_paciente', false);
  -- Lo del internamiento
  foreach t in array array['altas_iniciadas', 'altas_diferidas', 'estancia_estados', 'estancia_egresos_deshechos', 'esperas_de_cama', 'camas_por_aclarar',
                             'salidas_de_unidad', 'salidas_operado', 'cambios_de_servicio', 'manejos_conjuntos',
                             'protocolo_inicios', 'protocolo_excepciones', 'programar_eventos', 'programar_detenciones',
                             'programaciones_directas', 'formatos_emitidos'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_estancia', false, 'paciente');
  end loop;
  -- Pendientes: el sujeto es el internamiento
  foreach t in array array['pendientes', 'pendiente_actualizaciones', 'pendiente_aplazamientos', 'pendiente_asignaciones', 'pendiente_donadores',
                             'pendiente_envios', 'pendiente_prioridades', 'pendiente_resultados',
                             'pendiente_resultados_agregados', 'pendiente_serie_cambios', 'pendiente_serie_vueltas',
                             'pendiente_series', 'pendiente_solicitudes', 'pendiente_tomas'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_estancia', false, 'pendiente');
  end loop;
  -- Un pendiente prioritario que no se pudo
  perform app.anotar_tabla('public.prioridad_no_se_pudo', 'anotar_por_prioridad', false);
  -- Pase de visita
  foreach t in array array['pase_vistos', 'entrega_vigilar'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_estancia', false, 'pase');
  end loop;
  -- Estudios
  foreach t in array array['baterias_laboratorio', 'laboratorios', 'laboratorios_personalizados', 'labs_alterados_excepciones', 'valoraciones',
                             'valoracion_decisiones', 'valoracion_pedidos', 'valoracion_pelotas', 'valoracion_vueltas', 'adjuntos'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_estancia', true, 'estudio');
  end loop;
  -- Lo que se leyó de un texto
  perform app.anotar_tabla('public.laboratorios_del_texto', 'anotar_por_pendiente', false, 'estudio');
  -- Archivos
  perform app.anotar_tabla('public.archivos', 'anotar_archivo', false);
  -- Cirugías
  perform app.anotar_tabla('public.cirugias', 'anotar_cirugia', true);
  -- Su lugar en la programación
  perform app.anotar_tabla('public.programaciones_quirofano', 'anotar_programacion', true);
  -- Lo de una cirugía
  foreach t in array array['cirugia_cierres_anulados', 'cirugia_material_usado', 'cirugia_preparacion', 'cirugia_suspensiones', 'cirugia_urgencias',
                             'incapacidades', 'procedimiento_correcciones', 'solicitudes_externa'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_cirugia', false);
  end loop;
  -- De servicios que no usan la app
  perform app.anotar_tabla('public.cirugias_otros_servicios', 'anotar_cirugia_de_otro', false);
  -- Lo que escribe la junta de cada una
  perform app.anotar_tabla('public.mesa_cirugia_datos', 'anotar_cirugia_de_la_mesa', false);
  -- La cola
  perform app.anotar_tabla('public.cola_orden', 'anotar_en_la_cola', true);
  -- Estudios de consulta externa
  perform app.anotar_tabla('public.solicitud_externa_estudios', 'anotar_estudio_externo', false);
  -- Lo publicado y lo impreso de un día
  foreach t in array array['publicaciones_dia', 'programaciones_guardadas'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_dia', true, 'cirugia');
  end loop;
  -- Hojas impresas
  perform app.anotar_tabla('public.impresos_quirofano', 'anotar_impreso_del_dia', false);
  -- Salas
  perform app.anotar_tabla('public.salas', 'anotar_sala', false);
  -- De una sala
  foreach t in array array['sala_semana_tipo', 'sala_servicios_permitidos', 'mesa_horarios'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_sala', true);
  end loop;
  -- De una sala en un día
  foreach t in array array['sala_excepciones', 'mesa_bloqueos', 'mesa_prestamos', 'mesa_anestesiologos'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_sala_y_dia', true);
  end loop;
  -- De un día, en todas las salas
  foreach t in array array['festivos', 'mesa_liberaciones'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_dia', true, 'sala');
  end loop;
  -- El hospital quirúrgico
  foreach t in array array['quirofano_unidad', 'quirofano_turnos', 'servicios_hospital'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_la_clase', false, 'hospital', 'sala');
  end loop;
  -- La junta
  foreach t in array array['colegiada_actas', 'colegiada_asistencias', 'colegiada_ciclos', 'colegiada_compromisos', 'colegiada_juntas', 'colegiada_pausas',
                             'colegiada_pendientes', 'colegiada_solicitudes_cambio', 'colegiada_suspendidas_mano',
                             'colegiadas_guardadas', 'mesa_impresiones', 'mesa_peticiones', 'mesa_registro'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_la_clase', false, 'hospital', 'junta');
  end loop;
  -- Guardias y entrega
  foreach t in array array['guardias', 'guardia_asignaciones', 'guardia_rotaciones', 'suplencias_guardia', 'entregas_guardia', 'acuses_entrega',
                             'entregas_pedidas', 'asignaciones_semanales', 'rol_tratante', 'decisiones_r1', 'reglas_residentes',
                             'eventos_servicio', 'fechas_sin_vacaciones'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_la_clase', false, 'servicio', 'guardia');
  end loop;
  -- Pedidos de material
  perform app.anotar_tabla('public.solicitudes_material', 'anotar_pedido', false);
  -- De un pedido
  foreach t in array array['solicitud_material_opciones', 'solicitud_material_pedidos'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_pedido', false);
  end loop;
  -- Cada clave y su empresa
  perform app.anotar_tabla('public.solicitud_material_claves', 'anotar_clave_de_pedido', true);
  -- Cada renglón
  perform app.anotar_tabla('public.solicitud_material_renglones', 'anotar_renglon_de_pedido', false);
  -- Material usado
  perform app.anotar_tabla('public.material_usado', 'anotar_material_usado', false);
  -- Sus renglones
  perform app.anotar_tabla('public.material_usado_renglones', 'anotar_renglon_usado', false);
  -- Sus costos
  perform app.anotar_tabla('public.material_usado_costos', 'anotar_costo_usado', false);
  -- Contratos
  foreach t in array array['contrato_claves', 'contrato_discrepancias', 'contrato_extensiones', 'contrato_grupos', 'importaciones_contrato'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_contrato', false);
  end loop;
  -- Catálogo de material
  foreach t in array array['contratos_material', 'claves_material', 'claves_material_propias', 'juegos_material', 'sistemas_material'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_id', false, 'servicio', 'catalogo_material');
  end loop;
  -- Empresas
  perform app.anotar_tabla('public.empresas_proveedoras', 'anotar_empresa', false);
  -- Listas del catálogo
  foreach t in array array['claves_equivalentes', 'juego_claves', 'sistema_renglones', 'material_cambios_proveedor'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_la_clase', false, 'servicio', 'catalogo_material');
  end loop;
  -- Personas
  perform app.anotar_tabla('public.personal', 'anotar_persona', false);
  -- Lo de una persona, en su servicio
  foreach t in array array['jefes', 'residentes', 'medicos_base', 'suplencias_jefatura', 'ausentismos', 'fotos_perfil', 'proveedores_miembros',
                             'telegram_vinculos'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_persona', false, 'servicio', 'persona');
  end loop;
  -- La junta y sus personas
  foreach t in array array['colegiada_miembros', 'colegiada_personas', 'moderadores_colegiada'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_por_persona', true, 'hospital', 'persona');
  end loop;
  -- Rotaciones
  perform app.anotar_tabla('public.rotaciones_residente', 'anotar_la_clase', false, 'servicio', 'persona');
  -- Ajustes del servicio
  foreach t in array array['configuracion_servicio', 'camas', 'cat_procedimientos', 'cat_servicios_interconsulta', 'estancia_esperada', 'metas_tiempo',
                             'vistas_de_censo'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_la_clase', false, 'servicio', 'ajuste');
  end loop;
  -- Datos del hospital
  perform app.anotar_tabla('public.unidades', 'anotar_hospital', false);
  -- Avisos de la app
  perform app.anotar_tabla('public.notificaciones', 'anotar_aviso', false);
  -- Turnos y atención a familiares
  foreach t in array array['turnos', 'turnos_jornadas', 'atencion_anuncios', 'atencion_casos', 'atencion_comprobantes', 'atencion_fechas_vistas',
                             'atencion_personas', 'atencion_quejas'] loop
    perform app.anotar_tabla(('public.' || t)::regclass, 'anotar_la_clase', false, 'servicio', 'atencion');
  end loop;
end $$;

drop function app.anotar_tabla(regclass, text, boolean, text[]);

revoke all on function app.registro_sin_pausa(), app.anotar_en_quirofano(uuid[]), app.anotar_lo_de_la_cirugia(uuid[]), app.anotar_pedidos(uuid[]), app.anotar_pedidos_una_vez(uuid[], uuid), app.anotar_por_estancia(),
  app.anotar_estancia(), app.anotar_paciente(), app.anotar_archivo(), app.anotar_por_pendiente(), app.anotar_por_prioridad(), app.anotar_cirugia(),
  app.anotar_por_cirugia(), app.anotar_programacion(), app.anotar_cirugia_de_otro(), app.anotar_cirugia_de_la_mesa(), app.anotar_en_la_cola(),
  app.anotar_estudio_externo(), app.anotar_por_dia(), app.anotar_impreso_del_dia(), app.anotar_sala(), app.anotar_por_sala(),
  app.anotar_por_sala_y_dia(), app.anotar_pedido(), app.anotar_por_pedido(), app.anotar_clave_de_pedido(), app.anotar_renglon_de_pedido(),
  app.anotar_material_usado(), app.anotar_renglon_usado(), app.anotar_costo_usado(), app.anotar_por_contrato(), app.anotar_por_persona(),
  app.anotar_persona(), app.anotar_aviso(), app.anotar_por_id(), app.anotar_la_clase(), app.anotar_hospital(), app.anotar_acceso(),
  app.anotar_su_cuenta(uuid, uuid, uuid), app.anotar_segundo_factor(), app.anotar_empresa()
  from public, anon, authenticated, service_role;
