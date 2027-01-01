-- Registro de cambios, PR 5 (fase 3, docs/propuestas/fase-3-registro-de-cambios.md): con qué se pinta una pantalla del piso.
--
--  · Con el módulo «piso» encendido en su servicio, el cursor de la libreta: la pantalla sabe después qué cambió y relee solo si
--    le importa. Apagado, o con un servicio del hospital en pausa, la huella de siempre (app.en_vivo_version).
--  · Es una sola consulta en los dos casos, y se pide antes de leer los datos.
create function app.huella_de_la_pantalla() returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v jsonb := app.cambios_de_la_sesion();
begin
  return case when (v -> 'modulos') ? 'piso' and app.servicio_id() is not null then v ->> 'cursor' else app.en_vivo_version() end;
end $$;

revoke all on function app.huella_de_la_pantalla() from public, anon, authenticated, service_role;
grant execute on function app.huella_de_la_pantalla() to authenticated;

-- Encender o apagar la página de familiares también se anota: es la única tabla privada que una pantalla ve cambiar.
create trigger anotar_nuevas after insert on privado.atencion_pagina referencing new table as filas
  for each statement execute function app.anotar_la_clase('servicio', 'atencion');

-- Lo que se anota para todo el hospital lo oyen también los demás servicios: ahí solo va lo que Quirófano enseña (cirugia, sala y junta)
-- y el acceso a la colegiada. El piso no mira esas clases; por eso lo suyo le llega aparte, con alcance de su servicio:
--  · una cirugía sin internamiento, como «paciente» sin decir de quién (antes, un aviso sin internamiento);
--  · el nombre de una persona, como «persona» en su servicio y «junta» en el hospital. Las personas de la colegiada, «junta».
create or replace function app.anotar_lo_de_la_cirugia(p_cirugias uuid[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct c.unidad_id, c.servicio_id, 'servicio', 'paciente', coalesce(c.estancia_id, c.servicio_id) from public.cirugias c
   where c.id = any (p_cirugias)
  on conflict do nothing;
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, empresa_id, clase, sujeto)
  select distinct k.unidad_id, k.servicio_id, 'empresa', k.empresa_id, 'material', k.solicitud_id
    from public.solicitudes_material s join public.solicitud_material_claves k on k.solicitud_id = s.id and k.servicio_id = s.servicio_id
   where s.cirugia_id = any (p_cirugias) and k.empresa_id is not null
  on conflict do nothing;
end $$;

create or replace function app.anotar_persona() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, a.alcance, a.clase, f.id from filas f, (values ('servicio', 'persona'), ('hospital', 'junta')) a (alcance, clase)
  on conflict do nothing;
  perform app.anotar_su_cuenta(f.unidad_id, f.servicio_id, f.id) from filas f;
  return null;
end $$;

do $$
declare
  t text;
  d text[];
begin
  foreach t in array array['colegiada_miembros', 'colegiada_personas', 'moderadores_colegiada'] loop
    foreach d slice 1 in array array[['nuevas', 'insert', 'new'], ['cambiadas', 'update', 'new'], ['borradas', 'delete', 'old'], ['antes', 'update', 'old']] loop
      execute format('drop trigger anotar_%s on public.%I', d[1], t);
      execute format('create trigger anotar_%s after %s on public.%I referencing %s table as filas for each statement execute function app.anotar_por_persona(%L, %L)',
                     d[1], d[2], t, d[3], 'hospital', 'junta');
    end loop;
  end loop;
end $$;
