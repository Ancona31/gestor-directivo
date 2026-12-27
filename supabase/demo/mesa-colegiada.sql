-- Demo de STAGING · la mesa de la colegiada (1150–1180) con DATOS FICTICIOS. No es una migración:
-- lo incluyen supabase/demo/sembrar.sql (bloque 7f) y supabase/demo/mesa.sql (`accion=mesa`, solo
-- esto), que ya dejaron el contexto de la demo (demo_ctx, pg_temp.demo_c/demo_clave) y la sesión
-- del jefe.
--
-- Para probar la mesa: el quirófano estrenado (si el jefe no lo había hecho), cuatro salas de la
-- demo (una fija de su servicio, dos colegiadas y una con lista de servicios permitidos), la carga
-- de la siguiente semana abierta (si no lo estaba) y cirugías pendientes FICTICIAS de seis
-- servicios del hospital, unas con el protocolo completo y otras no, con donadores variados; varias
-- ya apartadas (un turno completo y dos cortas que abren el espacio extra). Todo como el jefe (que
-- de fábrica modera) por las funciones de la app; las pendientes y sus palomitas se escriben
-- directo (en la app las anota el médico de cada servicio con su PIN). NSS 99 CC 8 NNNNN.
-- Para «Mi servicio» por bloques (S6): la Sala demo 1 nace como sala propia de su servicio (un solo
-- chip) y su cola de consulta externa trae diez cirugías FICTICIAS (dos con el protocolo vencido, para
-- ver el aviso: una del jefe y una de otro médico; una larga). Tres las manda el jefe y las demás, cuatro
-- médicos de base de la demo (matrícula 998000NN, bloque 3 de sembrar.sql), para que «Solicitudes» se
-- pueda filtrar por médico; la de un médico que no esté activo no se agrega. No se programa ninguna ni
-- se presta nada: eso se prueba en la pantalla.
-- NSS 99 CC 9 NNNNN. Una corrida nueva no repite las pendientes de una anterior que sigan vivas.
-- Sus propios pacientes de Piso listos para programar salen solos en su cola. Si algo de esto no
-- se puede (p. ej. el jefe no es el titular de la colegiada), el bloque se salta con un aviso y lo
-- demás de la demo queda igual. Idempotente: salas por nombre, pendientes con id por corrida,
-- solo se aparta lo que sigue pendiente.
do $$
declare
  c demo_ctx := pg_temp.demo_c();
  v_anf uuid;
  v_ciclo public.colegiada_ciclos;
  v_lunes date;
  v_hoy date;
  v_sala uuid;
  v_salas uuid[] := '{}';
  v_sh uuid;
  v_id uuid;
  v_n int := 0;
  v_jefe_personal uuid := (select jefe from demo_ctx);
  v_pa uuid;
  v_manda uuid;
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
  r record;
  -- abreviatura, paciente, edad, diagnóstico (CIE-10, texto), operación (CIE-9, texto), minutos, listo
  v_pend jsonb := '[
    ["URO", "Rosalía Canché Poot", 58, "N20.0", "Lito renal derecho", "55.04", "Nefrolitotomía percutánea derecha", 150, true],
    ["URO", "Ernesto Tun Chan", 67, "N40.X", "Crecimiento prostático", "60.29", "Resección transuretral de próstata", 120, true],
    ["URO", "Fidel Uc Pech", 44, "N13.2", "Hidronefrosis por lito", "56.0X", "Ureteroscopia con láser", 90, false],
    ["CG", "Marisol Pool Ek", 39, "K80.2", "Colelitiasis", "51.23", "Colecistectomía laparoscópica", 120, true],
    ["CG", "Andrés Couoh May", 52, "K40.9", "Hernia inguinal derecha", "53.00", "Plastía inguinal con malla", 90, true],
    ["CG", "Teresa Ek Cauich", 61, "K57.3", "Diverticulosis de colon", "45.73", "Hemicolectomía derecha", 240, true],
    ["CG", "Hugo Chablé Tec", 9, "K35.8", "Apendicitis", "47.01", "Apendicectomía laparoscópica", 75, true],
    ["GyO", "Leticia Chi Huchim", 45, "D25.9", "Miomatosis uterina", "68.49", "Histerectomía total abdominal", 150, true],
    ["GyO", "Sandra Kú Dzib", 33, "N83.2", "Quiste de ovario", "65.29", "Quistectomía laparoscópica", 90, false],
    ["NCX", "Ramiro Pat Canul", 55, "D32.0", "Meningioma frontal", "01.51", "Resección de meningioma", 300, true],
    ["NCX", "Elsa Cauich Puc", 48, "M51.1", "Hernia discal L4-L5", "80.51", "Discectomía lumbar", 150, true],
    ["OFT", "Josefina May Balam", 72, "H25.9", "Catarata senil", "13.41", "Facoemulsificación con lente", 30, true],
    ["OFT", "Pedro Euán Noh", 69, "H25.9", "Catarata senil", "13.41", "Facoemulsificación con lente", 30, true],
    ["OFT", "Carmen Dzul Itzá", 75, "H40.1", "Glaucoma", "12.64", "Trabeculectomía", 60, true],
    ["ORL", "Joaquín Aké Moo", 7, "J35.3", "Hipertrofia amigdalina", "28.3", "Amigdalectomía con adenoidectomía", 60, true],
    ["ORL", "Brenda Tzec Ucán", 41, "J34.2", "Desviación septal", "21.5", "Septoplastía", 90, false]
  ]';
  x jsonb;
  -- Lo que queda apartado: índice de la pendiente (de arriba), sala (1..4), día (0..6), turno, espacio, completo.
  v_lugares jsonb := '[
    [1, 2, 0, "matutino", 1, false], [2, 2, 0, "matutino", 2, false],
    [4, 3, 0, "matutino", 1, false], [5, 3, 1, "matutino", 1, false],
    [8, 2, 1, "vespertino", 1, false], [10, 4, 2, "matutino", 1, true],
    [12, 2, 3, "matutino", 1, false], [13, 2, 3, "matutino", 2, false],
    [11, 2, 4, "vespertino", 1, false]
  ]';
begin
  -- El quirófano y la colegiada (como el jefe titular). Devuelve el servicio anfitrión.
  begin
    v_anf := app.fn_estrenar_quirofano();
  exception when others then
    raise warning 'Demo · mesa de la colegiada omitida (no se pudo estrenar el quirófano): %', sqlerrm;
    return;
  end;
  v_hoy := app.hoy_de_la_unidad(c.unidad);

  -- Salas de la demo.
  for r in
    select * from (values
      (1, 'Sala demo 1', jsonb_build_object('turnos', '["matutino","vespertino"]'::jsonb,
          'fija', (select h.id from public.servicios_hospital h where h.unidad_id = c.unidad
                    and h.servicio_argus_id = v_anf and h.quitado_en is null),
          'admite', 'lista', 'permitidos', (select jsonb_agg(h.id) from public.servicios_hospital h
                    where h.unidad_id = c.unidad and h.servicio_argus_id = v_anf and h.quitado_en is null))),
      (2, 'Sala demo 2', jsonb_build_object('turnos', '["matutino","vespertino","nocturno"]'::jsonb)),
      (3, 'Sala demo 3', jsonb_build_object('turnos', '["matutino","vespertino"]'::jsonb, 'admite', 'lista',
          'permitidos', (select jsonb_agg(h.id) from public.servicios_hospital h where h.unidad_id = c.unidad
                          and h.quitado_en is null and h.abreviatura in ('CG', 'GyO')))),
      (4, 'Sala demo 4', jsonb_build_object('turnos', '["matutino"]'::jsonb))
    ) as t(orden, nombre, datos)
    order by orden
  loop
    select s.id into v_sala from public.salas s
     where s.unidad_id = c.unidad and s.quitada_en is null and s.nombre = r.nombre;
    if v_sala is null then
      begin
        v_sala := app.fn_guardar_sala(null, r.datos || jsonb_build_object('nombre', r.nombre), null);
      exception when others then
        raise warning 'Demo · mesa: no se creó %: %', r.nombre, sqlerrm;
      end;
    end if;
    v_salas := v_salas || v_sala;
    v_sala := null;
  end loop;

  -- La carga de la siguiente semana: la que ya esté abierta o la que abre el moderador ahora.
  select * into v_ciclo from public.colegiada_ciclos k
   where k.unidad_id = c.unidad and k.cerrada_en is null and upper(k.rango) > v_hoy
   order by lower(k.rango) limit 1;
  if v_ciclo.id is null then
    begin
      perform app.fn_abrir_ciclo();
    exception when others then
      raise warning 'Demo · mesa: no se abrió la carga: %', sqlerrm;
    end;
    select * into v_ciclo from public.colegiada_ciclos k
     where k.unidad_id = c.unidad and k.cerrada_en is null and upper(k.rango) > v_hoy
     order by lower(k.rango) limit 1;
  end if;
  v_lunes := coalesce(lower(v_ciclo.rango), app.lunes_de(v_hoy) + 7);

  -- Pendientes de la colegiada (ficticias) y sus palomitas.
  for x in select * from jsonb_array_elements(v_pend) loop
    v_n := v_n + 1;
    v_sh := (select h.id from public.servicios_hospital h where h.unidad_id = c.unidad
              and h.quitado_en is null and h.abreviatura = x ->> 0);
    continue when v_sh is null;
    v_id := pg_temp.demo_clave('mesa:pendiente:' || v_n);
    -- La misma ficticia de una corrida anterior, todavía viva: no se repite.
    continue when exists (select from public.colegiada_pendientes k
                           where k.unidad_id = c.unidad and k.id <> v_id and k.paciente_nombre = x ->> 1
                             and k.nss ~ '^99[0-9]{2}8[0-9]{5}$' and k.estado <> 'quitada');
    insert into public.colegiada_pendientes (id, unidad_id, servicio_id, servicio_hospital_id, anotada_por,
             paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto, procedimiento_cie9,
             procedimiento_texto, cirujano_nombre, duracion_min, creado_en)
    values (v_id, c.unidad, v_anf, v_sh, v_jefe_personal, x ->> 1,
            '99' || lpad(c.corrida::text, 2, '0') || '8' || lpad(v_n::text, 5, '0'),
            case when (x ->> 2)::int < 18 then '2M2017OR' else '1F1970OR' end, (x ->> 2)::int,
            x ->> 3, x ->> 4, x ->> 5, x ->> 6, 'Dr. Cirujano Ficticio ' || (x ->> 0), (x ->> 7)::int,
            now() - make_interval(days => v_n))
    on conflict (id) do nothing;
    insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id,
                                           vpo, vpa, labs, donadores)
    values (c.unidad, v_anf, 'pendiente', v_id, v_sh, (x ->> 8)::boolean, true, (x ->> 8)::boolean, v_n % 3)
    on conflict do nothing;
  end loop;

  -- «Mi servicio»: la cola de consulta externa del servicio (nadie las programa aquí).
  v_n := 0;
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
                             and p.nss ~ '^99[0-9]{2}9[0-9]{5}$' and k.estado in ('en_cola', 'programada'));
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

  -- Lo apartado (solo si sigue pendiente y la sala existe).
  for x in select * from jsonb_array_elements(v_lugares) loop
    v_id := pg_temp.demo_clave('mesa:pendiente:' || (x ->> 0));
    v_sala := v_salas[(x ->> 1)::int];
    continue when v_sala is null
               or not exists (select from public.colegiada_pendientes k
                               where k.id = v_id and k.unidad_id = c.unidad and k.estado = 'pendiente');
    begin
      perform app.fn_mesa_apartar('pendiente', v_id, v_sala, v_lunes + (x ->> 2)::int,
                                  (x ->> 3)::public.turno_quirurgico, (x ->> 4)::smallint,
                                  (x ->> 5)::boolean, null, false, pg_temp.demo_clave('mesa:apartar:' || (x ->> 0)));
    exception when others then
      raise warning 'Demo · mesa: no se apartó la pendiente %: %', x ->> 0, sqlerrm;
    end;
  end loop;
end $$;
