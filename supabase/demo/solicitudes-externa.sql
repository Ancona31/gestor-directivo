-- Demo de STAGING · la cola de consulta externa del servicio («Mi servicio» y «Solicitudes») con DATOS
-- FICTICIOS. Lo incluyen mesa-colegiada.sql (al final) y mesa.sql con `accion=solicitudes` (SOLO esto: no
-- toca salas, semana, pendientes ni nada más). Usa el contexto de la demo (demo_ctx, pg_temp.demo_c/demo_clave).
--
-- Diez cirugías FICTICIAS (dos con el protocolo vencido, para ver el aviso: una del jefe y una de otro
-- médico; una larga). Tres las manda el jefe y las demás, cuatro médicos de base de la demo (matrícula
-- 998000NN, bloque 3 de sembrar.sql), para que «Solicitudes» se pueda filtrar por médico; la de un médico
-- que no esté activo no se agrega. No se programa ninguna ni se presta nada: eso se prueba en la pantalla.
-- NSS 99 CC 9 NNNNN. Solo agrega: la que ya está (de esta corrida, en cualquier estado, o viva de una
-- anterior) queda como esté.
do $$
declare
  c demo_ctx := pg_temp.demo_c();
  v_anf uuid := (select a.servicio_id from privado.colegiada_anfitrion a where a.unidad_id = c.unidad);
  v_hoy date := app.hoy_de_la_unidad(c.unidad);
  v_jefe_personal uuid := (select jefe from demo_ctx);
  v_n int := 0;
  v_id uuid;
  v_pa uuid;
  v_manda uuid;
  x jsonb;
  -- Cola de consulta externa del servicio: paciente, edad, dx (CIE-10, texto), operación (CIE-9, texto), minutos,
  -- días desde sus laboratorios, y quién la mandó: la matrícula del médico de la demo; "" = el jefe.
  v_propias jsonb := '[
    ["Consuelo Baas Tamay", 63, "M17.1", "Gonartrosis derecha", "81.54", "Rodilla derecha", 150, 12, ""],
    ["Rodolfo Canché Uitz", 34, "M23.2", "Lesión meniscal izquierda", "80.6", "Rodilla izquierda, artroscópica", 90, 9, "99800001"],
    ["Patricia Tun Ek", 51, "M75.1", "Lesión del manguito rotador", "83.63", "Hombro derecho", 120, 15, "99800002"],
    ["Gaspar Uc Chi", 28, "S62.6", "Fractura de falange", "79.33", "Mano derecha, clavillos", 60, 5, ""],
    ["Efraín Cetina Uc", 69, "T84.0", "Aflojamiento de prótesis", "81.53", "Revisión de cadera izquierda", 300, 20, "99800003"],
    ["Leticia Pech Moo", 45, "M23.5", "Inestabilidad de rodilla", "81.45", "Ligamento cruzado anterior izquierdo", 120, 900, ""],
    ["Marcelino Poot Dzib", 57, "M16.1", "Coxartrosis izquierda", "81.51", "Cadera izquierda, total", 150, 18, "99800001"],
    ["Yolanda Chuc Pool", 48, "G56.0", "Síndrome del túnel del carpo", "04.43", "Muñeca derecha, abierta", 45, 200, "99800002"],
    ["Irene Balam Koh", 62, "M20.1", "Hallux valgus derecho", "77.51", "Pie derecho, en cuña", 90, 7, "99800003"],
    ["Darío Ek Tzab", 39, "S83.2", "Desgarro de menisco", "80.6", "Rodilla derecha, artroscópica", 90, 11, "99800005"]
  ]';
begin
  if v_anf is null then
    raise warning 'Demo · solicitudes omitidas: el quirófano todavía no se estrena';
    return;
  end if;
  for x in select * from jsonb_array_elements(v_propias) loop
    v_n := v_n + 1;
    v_id := pg_temp.demo_clave('mi-servicio:externa:' || v_n);
    v_pa := pg_temp.demo_clave('mi-servicio:paciente:' || v_n);
    v_manda := case when x ->> 8 = '' then v_jefe_personal
                    else (select p.id from public.medicos_base b
                            join public.personal p on p.id = b.personal_id and p.servicio_id = b.servicio_id
                           where b.servicio_id = v_anf and b.matricula = x ->> 8 and p.activo) end;
    -- Ese médico no está en el servicio o está de baja: su solicitud no se agrega (ni a nombre del jefe).
    continue when v_manda is null;
    continue when exists (select from public.cirugias k join public.pacientes p on p.id = k.paciente_id
                           where k.servicio_id = v_anf and p.nombre_completo = x ->> 0
                             and p.nss ~ '^99[0-9]{2}9[0-9]{5}$' and k.estado in ('en_cola', 'programada', 'suspendida'));
    insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
    values (v_pa, c.unidad, v_anf, '99' || lpad(c.corrida::text, 2, '0') || '9' || lpad(v_n::text, 5, '0'),
            '1M1970OR', x ->> 0)
    on conflict (id) do nothing;
    insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, solicitante_id, diagnostico_cie10,
                                 diagnostico_texto, procedimiento_planeado_cie9, procedimiento_planeado_texto)
    values (v_id, c.unidad, v_anf, v_pa, 'externa', v_manda, x ->> 2, x ->> 3, x ->> 4, x ->> 5)
    on conflict (id) do nothing;
    insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha,
                                            declarado_por, declarado_en, enviada_el, clave_idempotencia)
    select c.unidad, v_anf, v_id, (x ->> 1)::int, v_hoy - (x ->> 7)::int, v_hoy - 10, v_hoy - 8, v_manda,
           now(), v_hoy, pg_temp.demo_clave('mi-servicio:solicitud:' || v_n)
     where not exists (select from public.solicitudes_externa k where k.cirugia_id = v_id);
    insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, duracion_min)
    select c.unidad, v_anf, 'cirugia', v_id, h.id, (x ->> 6)::int
      from public.servicios_hospital h
     where h.unidad_id = c.unidad and h.servicio_argus_id = v_anf and h.quitado_en is null
    on conflict do nothing;
  end loop;
end $$;
