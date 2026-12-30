-- 1504 · Piso: las claves de guardado, las llaves entre tablas y las tareas van por servicio.
--
--  · La clave de un guardado se busca y se cuida dentro de su servicio.
--  · Una llave entre tablas de Piso incluye el servicio; la que va al paciente, que es de todo el hospital, la unidad.
--    La nueva reemplaza a la que había, con su mismo nombre. Si algún renglón no la cumple, la migración se detiene, no cambia
--    nada y ese renglón se revisa a mano.
--  · Cambiar el agregado busca al paciente en el servicio y, si no se puede cambiar, pide revisar la credencial.
--  · Las dos tareas de Piso que faltaban van servicio por servicio: el error de uno no detiene a los demás.
--
-- Ninguna función cambia de argumentos. Usa el único (id, paciente_id, servicio_id) de cirugías, de la 1467.

-- ── Funciones ──────────────────────────────────────────────────────────────────
-- Cada una parte de su versión vigente. Si el texto que cambia ya no está, o está dos veces, la migración se detiene.
do $$
declare
  c record;
  v text;
begin
  for c in select * from (values
    ('fn_capturar_laboratorios',
     'public.laboratorios where clave_idempotencia = p_clave_idempotencia;',
     'public.laboratorios where servicio_id = e.servicio_id and clave_idempotencia = p_clave_idempotencia;'),
    ('fn_agregar_laboratorio',
     'public.laboratorios_personalizados where clave_idempotencia = p_clave_idempotencia;',
     'public.laboratorios_personalizados where servicio_id = e.servicio_id and clave_idempotencia = p_clave_idempotencia;'),
    ('fn_ingresar_paciente',
     'public.estancias where clave_idempotencia = p_clave_idempotencia;
  if found then
    if v_e.servicio_id <> v_servicio then
      raise exception ''Clave de idempotencia ya usada'' using errcode = ''22023'';
    end if;
',
     'public.estancias where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
  if found then
'),
    ('fn_actualizar_agregado',
     '  select p.id, p.servicio_id into v_paciente, v_dueno from public.pacientes p
   where p.unidad_id = v_unidad and p.nss = v_nss and p.agregado = v_anterior
     and p.fusionado_en_id is null
     for update;
  if v_paciente is null or (v_dueno <> v_servicio and not exists (
       select from public.estancias e
        where e.paciente_id = v_paciente and e.servicio_id = v_servicio and e.invalidada_en is null)) then
',
     '  select p.id into v_paciente from public.pacientes p
   where p.unidad_id = v_unidad and p.nss = v_nss and p.agregado = v_anterior
     and p.fusionado_en_id is null
     and (p.servicio_id = v_servicio or exists (
          select from public.estancias e
           where e.paciente_id = p.id and e.servicio_id = v_servicio and e.invalidada_en is null))
     for update;
  if v_paciente is null then
'),
    ('fn_actualizar_agregado', '  v_dueno uuid;
', ''),
    ('fn_actualizar_agregado',
     '                and p.fusionado_en_id is null and p.id <> v_paciente) then
',
     '                and p.fusionado_en_id is null and p.id <> v_paciente
                and (p.servicio_id = v_servicio or exists (
                     select from public.estancias e
                      where e.paciente_id = p.id and e.servicio_id = v_servicio and e.invalidada_en is null))) then
'),
    ('fn_actualizar_agregado',
     '  update public.pacientes p set agregado = v_nuevo where p.id = v_paciente;
',
     '  begin
    update public.pacientes p set agregado = v_nuevo where p.id = v_paciente;
  exception when unique_violation then
    raise exception ''No se pudo cambiar el agregado. Revisa el NSS y el agregado en su credencial.'' using errcode = ''22023'';
  end;
')) x (funcion, antes, despues) loop
    select pg_get_functiondef(p.oid) into strict v from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = c.funcion;
    if (length(v) - length(replace(v, c.antes, ''))) / length(c.antes) <> 1 then
      raise exception '1504: app.% cambió; revisa dónde entra el servicio', c.funcion;
    end if;
    execute replace(v, c.antes, c.despues);
  end loop;
end $$;

-- ── Claves de guardado: una vez por servicio ───────────────────────────────────
alter table public.laboratorios
  drop constraint laboratorios_clave_idempotencia_key,
  add constraint laboratorios_clave_idempotencia_key unique (servicio_id, clave_idempotencia);
alter table public.laboratorios_personalizados
  drop constraint laboratorios_personalizados_clave_idempotencia_key,
  add constraint laboratorios_personalizados_clave_idempotencia_key unique (servicio_id, clave_idempotencia);
alter table public.baterias_laboratorio
  drop constraint baterias_laboratorio_clave_idempotencia_key,
  add constraint baterias_laboratorio_clave_idempotencia_key unique (servicio_id, clave_idempotencia);
alter table public.estancias
  drop constraint estancias_clave_idempotencia_key,
  add constraint estancias_clave_idempotencia_key unique (servicio_id, clave_idempotencia);
alter table public.salidas_de_unidad
  drop constraint salidas_de_unidad_clave_salida_key,
  add constraint salidas_de_unidad_clave_salida_key unique (servicio_id, clave_salida),
  drop constraint salidas_de_unidad_clave_regreso_key,
  add constraint salidas_de_unidad_clave_regreso_key unique (servicio_id, clave_regreso);

-- ── A lo que apuntan las llaves ────────────────────────────────────────────────
alter table public.pendientes add constraint pendientes_id_estancia_servicio unique (id, estancia_id, servicio_id);
alter table public.baterias_laboratorio add constraint baterias_laboratorio_id_estancia_servicio unique (id, estancia_id, servicio_id);
alter table public.pendiente_actualizaciones add constraint pendiente_actualizaciones_id_servicio unique (id, servicio_id);
alter table public.pendiente_prioridades add constraint pendiente_prioridades_id_servicio unique (id, servicio_id);
alter table public.manejos_conjuntos add constraint manejos_conjuntos_id_servicio unique (id, servicio_id);
alter table public.programar_eventos add constraint programar_eventos_id_servicio unique (id, servicio_id);

-- ── Las llaves ─────────────────────────────────────────────────────────────────
do $$
declare k record;
begin
  for k in select tabla, nombre, columnas, destino, suyas from (values
    ('adjuntos', 'adjuntos_archivo_id_fkey', 'archivo_id, servicio_id', 'archivos', 'id, servicio_id'),
    ('adjuntos', 'adjuntos_bateria_misma_estancia', 'bateria_id, estancia_id, servicio_id', 'baterias_laboratorio', 'id, estancia_id, servicio_id'),
    ('adjuntos', 'adjuntos_paciente_id_fkey', 'paciente_id, unidad_id', 'pacientes', 'id, unidad_id'),
    ('adjuntos', 'adjuntos_pendiente_misma_estancia', 'pendiente_id, estancia_id, servicio_id', 'pendientes', 'id, estancia_id, servicio_id'),
    ('baterias_laboratorio', 'baterias_laboratorio_cirugia_id_fkey', 'cirugia_id, servicio_id', 'cirugias', 'id, servicio_id'),
    ('cambios_de_servicio', 'cambios_de_servicio_actualizacion_id_fkey', 'actualizacion_id, servicio_id', 'pendiente_actualizaciones', 'id, servicio_id'),
    ('cambios_de_servicio', 'cambios_de_servicio_manejo_id_fkey', 'manejo_id, servicio_id', 'manejos_conjuntos', 'id, servicio_id'),
    ('cambios_de_servicio', 'cambios_de_servicio_pendiente_id_fkey', 'pendiente_id, servicio_id', 'pendientes', 'id, servicio_id'),
    ('estancia_egresos_deshechos', 'estancia_egresos_deshechos_estancia_id_fkey', 'estancia_id, servicio_id', 'estancias', 'id, servicio_id'),
    ('estancia_egresos_deshechos', 'estancia_egresos_deshechos_personal_declarado_id_fkey', 'personal_declarado_id, servicio_id', 'personal', 'id, servicio_id'),
    ('estancia_egresos_deshechos', 'estancia_egresos_deshechos_servicio_id_fkey', 'servicio_id, unidad_id', 'servicios', 'id, unidad_id'),
    ('estancia_estados', 'estancia_estados_estancia_id_fkey', 'estancia_id, servicio_id', 'estancias', 'id, servicio_id'),
    ('estancia_estados', 'estancia_estados_servicio_id_fkey', 'servicio_id, unidad_id', 'servicios', 'id, unidad_id'),
    ('estancias', 'estancias_ingreso_de_cirugia_paciente', 'ingreso_de_cirugia_id, paciente_id, servicio_id', 'cirugias', 'id, paciente_id, servicio_id'),
    ('estancias', 'estancias_reingreso_de_id_paciente_id_fkey', 'reingreso_de_id, paciente_id, servicio_id', 'estancias', 'id, paciente_id, servicio_id'),
    ('laboratorios', 'laboratorios_bateria_misma_estancia', 'bateria_id, estancia_id, servicio_id', 'baterias_laboratorio', 'id, estancia_id, servicio_id'),
    ('laboratorios', 'laboratorios_cirugia_id_fkey', 'cirugia_id, servicio_id', 'cirugias', 'id, servicio_id'),
    ('laboratorios_personalizados', 'laboratorios_personalizados_bateria_misma_estancia', 'bateria_id, estancia_id, servicio_id', 'baterias_laboratorio', 'id, estancia_id, servicio_id'),
    ('manejos_conjuntos', 'manejos_conjuntos_pendiente_origen_id_fkey', 'pendiente_origen_id, servicio_id', 'pendientes', 'id, servicio_id'),
    ('pacientes', 'pacientes_fusionado_en_id_fkey', 'fusionado_en_id, unidad_id', 'pacientes', 'id, unidad_id'),
    ('pendiente_actualizaciones', 'pendiente_actualizaciones_pendiente_id_fkey', 'pendiente_id, servicio_id', 'pendientes', 'id, servicio_id'),
    ('pendiente_asignaciones', 'pendiente_asignaciones_pendiente_id_fkey', 'pendiente_id, servicio_id', 'pendientes', 'id, servicio_id'),
    ('pendiente_prioridades', 'pendiente_prioridades_pendiente_id_fkey', 'pendiente_id, servicio_id', 'pendientes', 'id, servicio_id'),
    ('pendiente_resultados', 'pendiente_resultados_bateria_id_estancia_id_fkey', 'bateria_id, estancia_id, servicio_id', 'baterias_laboratorio', 'id, estancia_id, servicio_id'),
    ('pendiente_resultados', 'pendiente_resultados_pendiente_id_estancia_id_fkey', 'pendiente_id, estancia_id, servicio_id', 'pendientes', 'id, estancia_id, servicio_id'),
    ('pendiente_resultados_agregados', 'pendiente_resultados_agregados_pendiente_id_estancia_id_fkey', 'pendiente_id, estancia_id, servicio_id', 'pendientes', 'id, estancia_id, servicio_id'),
    ('pendiente_tomas', 'pendiente_tomas_pendiente_id_fkey', 'pendiente_id, servicio_id', 'pendientes', 'id, servicio_id'),
    ('pendientes', 'pendientes_anterior_id_fkey', 'anterior_id, servicio_id', 'pendientes', 'id, servicio_id'),
    ('pendientes', 'pendientes_nacio_de_fkey', 'nacio_de, servicio_id', 'pendientes', 'id, servicio_id'),
    ('pendientes_vistos', 'pendientes_vistos_pendiente_id_fkey', 'pendiente_id, servicio_id', 'pendientes', 'id, servicio_id'),
    ('prioridad_avisos_vistos', 'prioridad_avisos_vistos_prioridad_id_fkey', 'prioridad_id, servicio_id', 'pendiente_prioridades', 'id, servicio_id'),
    ('prioridad_no_se_pudo', 'prioridad_no_se_pudo_prioridad_id_fkey', 'prioridad_id, servicio_id', 'pendiente_prioridades', 'id, servicio_id'),
    ('programar_eventos', 'programar_eventos_deshace_id_fkey', 'deshace_id, servicio_id', 'programar_eventos', 'id, servicio_id'),
    ('programar_eventos', 'programar_eventos_pendiente_id_fkey', 'pendiente_id, servicio_id', 'pendientes', 'id, servicio_id'),
    ('salidas_operado', 'salidas_operado_cirugia_id_fkey', 'cirugia_id, servicio_id', 'cirugias', 'id, servicio_id')
  ) x (tabla, nombre, columnas, destino, suyas) loop
    execute format('alter table public.%I drop constraint %I, add constraint %2$I foreign key (%s) references public.%I (%s)',
                   k.tabla, k.nombre, k.columnas, k.destino, k.suyas);
  end loop;
end $$;

-- ── Tareas programadas ─────────────────────────────────────────────────────────
create function app.avanzar_prealtas_del_servicio(p_servicio uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n integer;
begin
  update public.estancias e
     set estado = 'listo_para_alta', estado_manual = true,
         estado_motivo = case
                           when exists (select from public.altas_iniciadas a
                                         where a.estancia_id = e.id and a.servicio_id = e.servicio_id
                                           and a.cancelada_en is null and a.terminada_en is null)
                             then e.estado_motivo
                           else 'Prealta cumplida (24 h)'
                         end
   where e.servicio_id = p_servicio and e.estado = 'prealta' and e.prealta_hasta <= now() and e.egreso_en is null;
  get diagnostics n = row_count;
  return n;
end $$;
comment on function app.avanzar_prealtas_del_servicio(uuid) is 'Las prealtas de ese servicio que ya cumplieron sus 24 horas quedan listas para alta';

create or replace function app.avanzar_prealtas() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  n integer := 0;
begin
  for s in select x.id from public.servicios x order by x.id loop
    begin
      n := n + app.avanzar_prealtas_del_servicio(s.id);
    exception when others then
      raise warning 'Prealtas del servicio %: % (%)', s.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;

create function app.sincronizar_programar_del_servicio(p_servicio uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x record;
  n integer := 0;
begin
  for x in select e.id from public.estancias e
            where e.servicio_id = p_servicio and e.egreso_en is null and e.invalidada_en is null and e.requiere_protocolo loop
    perform app.recalcular_estado(x.id);
    n := n + 1;
  end loop;
  return n;
end $$;
comment on function app.sincronizar_programar_del_servicio(uuid) is 'Pone al día «Programar» y el estado de los pacientes de ese servicio que están en protocolo';

create or replace function app.sincronizar_programar_todos() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  n integer := 0;
begin
  for s in select x.id from public.servicios x order by x.id loop
    begin
      n := n + app.sincronizar_programar_del_servicio(s.id);
    exception when others then
      raise warning '«Programar» del servicio %: % (%)', s.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;
revoke all on function app.avanzar_prealtas_del_servicio(uuid), app.sincronizar_programar_del_servicio(uuid)
  from public, anon, authenticated, service_role;
