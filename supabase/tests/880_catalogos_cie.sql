-- Pruebas de Q2C (0880–0885): catálogos CIE-10 y CIE-9 completos y orden del buscador.
-- 1. Conteos de la DGIS: 14 497 diagnósticos (12 551 válidos) y 4 962 procedimientos (3 968
--    válidos; la hoja trae 4 978 renglones, 16 son encabezados de capítulo repetidos con clave 00).
-- 2. Los 126 de ortopedia (0008) siguen intactos: descripción, región, sinónimos y lado.
-- 3. Idempotencia: volver a correr las migraciones de datos no agrega ni cambia ninguna fila.
-- 4. Buscador de Piso (app.buscar_diagnosticos): el primer resultado de cada búsqueda de
--    ortopedia de hoy (cada sinónimo y cada descripción de 0008 y las del plan) es el mismo que
--    con el catálogo de 126; las causas externas no se cuelan arriba; tope de 100 ms por búsqueda
--    (el mínimo de siete corridas; el porqué del tope, en pg_temp.tope_ms).
-- 5. app.buscar_cie9: palabras en cualquier orden y sin acentos, código tecleado, primero los del
--    servicio de la sesión; la unidad vecina no ve el catálogo del servicio; kiosko y anon nada.
-- 6. Nadie escribe los catálogos desde la app; la llave de cirugías a cat_cie9 si existe la columna.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.debe_fallar(consulta text, motivo text) returns void
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return;
  end;
  raise exception 'Debió fallar: %', motivo;
end $$;
-- Huella de un catálogo: todas las columnas que importan, en orden de código.
create or replace function pg_temp.huella_dx() returns text language sql as $$
  select count(*) || ':' || md5(string_agg(format('%s|%s|%s|%s|%s|%s|%s', cie10, descripcion,
         descripcion_oficial, valido, region_anatomica, sinonimos, admite_lado), ',' order by cie10))
    from public.cat_diagnosticos
$$;
create or replace function pg_temp.huella_cie9() returns text language sql as $$
  select count(*) || ':' || md5(string_agg(format('%s|%s|%s|%s|%s|%s|%s', codigo, descripcion,
         descripcion_oficial, valido, tipo, sexo, sinonimos), ',' order by codigo))
    from public.cat_cie9
$$;
-- Tiempo de una búsqueda: el MÍNIMO de siete corridas separadas por 10 ms de pausa. El mínimo es lo
-- que cuesta la búsqueda misma: la carga de la máquina solo puede sumar, nunca restar; y la pausa
-- reparte las muestras en varios turnos del planificador, para que alguna caiga en un núcleo libre
-- aunque haya otros procesos (antes: la mejor de tres seguidas, que bajo carga caían todas en la
-- misma ráfaga: «colles» midió 74.9 y 57.8 ms con vitest y la e2e al lado, y 25 ms sola).
create or replace function pg_temp.ms_minimo(consulta text) returns numeric language plpgsql as $$
declare t0 timestamptz; mejor numeric := 1e9;
begin
  for i in 1..7 loop
    if i > 1 then perform pg_sleep(0.01); end if;
    t0 := clock_timestamp();
    execute consulta;
    mejor := least(mejor, extract(epoch from clock_timestamp() - t0) * 1000);
  end loop;
  return mejor;
end $$;
create or replace function pg_temp.ms_dx(texto text) returns numeric language sql as $$
  select pg_temp.ms_minimo(format('select count(*) from app.buscar_diagnosticos(%L, 8)', texto))
$$;
create or replace function pg_temp.ms_cie9(texto text) returns numeric language sql as $$
  select pg_temp.ms_minimo(format('select count(*) from app.buscar_cie9(%L, 8)', texto))
$$;
-- Tope por búsqueda: 100 ms. Qué protege: que el buscador siga usando sus índices y se sienta
-- instantáneo. Por qué 100: (1) la pantalla espera 220 ms tras la última tecla; 100 ms es menos de
-- la mitad de esa espera, así que el resultado sigue sin notarse; (2) en reposo lo más lento
-- («colles») tarda ~25 ms: el margen es ×4, lo que una máquina compartida de 4 núcleos muy cargada
-- llegó a inflar el mínimo de tres (×3, 74.9 ms); (3) las regresiones que importan quedan muy
-- arriba aun en reposo: sin el índice de trigramas «colles» tarda ~240 ms y sin el de texto
-- completo ~185 ms (medido en Postgres 16 local, I2, 11-dic-2026). La carga solo sube los tiempos,
-- así que una regresión nunca pasa por estar la máquina ocupada.
create or replace function pg_temp.tope_ms() returns numeric language sql immutable as $$ select 100::numeric $$;
create or replace function pg_temp.primero_dx(texto text) returns text language sql as $$
  select b.cie10 from app.buscar_diagnosticos(texto, 8) b limit 1
$$;
create or replace function pg_temp.primero_cie9(texto text) returns text language sql as $$
  select b.codigo from app.buscar_cie9(texto, 8) b limit 1
$$;

-- ── 1. Conteos ─────────────────────────────────────────────────────────────────
do $$
begin
  assert (select count(*) from public.cat_diagnosticos) = 14497,
    'CIE-10: ' || (select count(*) from public.cat_diagnosticos);
  assert (select count(*) from public.cat_diagnosticos where valido) = 12551;
  assert (select count(*) from public.cat_diagnosticos where length(cie10) = 3) = 1811;
  assert (select count(*) from public.cat_diagnosticos where descripcion_oficial is null) = 0,
    'todo diagnóstico (también los 126) trae el texto de la DGIS';
  assert (select count(*) from public.cat_cie9) = 4962, 'CIE-9: ' || (select count(*) from public.cat_cie9);
  assert (select count(*) from public.cat_cie9 where valido) = 3968;
  assert (select count(*) from public.cat_cie9 where valido and tipo = 'Q') = 2686;
  -- Formato canónico y extensiones mexicanas.
  assert (select descripcion from public.cat_diagnosticos where cie10 = 'I10.X') = 'Hipertensión esencial (primaria)';
  assert (select not valido from public.cat_diagnosticos where cie10 = 'S72');
  assert (select descripcion from public.cat_cie9 where codigo = '79.35')
         = 'Reducción abierta de fractura con fijación interna, fémur';
  assert (select descripcion_oficial from public.cat_cie9 where codigo = '79.35')
         = 'REDUCCIÓN ABIERTA DE FRACTURA CON FIJACIÓN INTERNA. FÉMUR';
  assert exists (select from public.cat_cie9 where codigo = '00.A1' and valido);
  assert exists (select from public.cat_cie9 where codigo = '01.6X' and valido);
  assert (select not valido and tipo is null from public.cat_cie9 where codigo = '79.3');
  assert (select sexo from public.cat_cie9 where codigo = '99.98') = 'mujer';
  assert app.normalizar_cie9('7935') = '79.35' and app.normalizar_cie9('00a1') = '00.A1'
     and app.normalizar_cie9('79') = '79' and app.normalizar_cie9(' 79.3 ') = '79.3';
  -- El lado se pide igual que en 0045 para los códigos nuevos de extremidades.
  assert (select admite_lado from public.cat_diagnosticos where cie10 = 'S40.0');
  assert (select admite_lado from public.cat_diagnosticos where cie10 = 'M16.0');
  assert (select not admite_lado from public.cat_diagnosticos where cie10 = 'A00.0');
end $$;

-- ── 2. Los 126 de ortopedia, intactos ──────────────────────────────────────────
-- Huella sacada del catálogo de 126 (0008 + 0045) antes de Q2C.
do $$
begin
  assert (select count(*) || ':' || md5(string_agg(format('%s|%s|%s|%s|%s', cie10, descripcion,
                 region_anatomica, sinonimos, admite_lado), ',' order by cie10))
            from public.cat_diagnosticos where cardinality(sinonimos) > 0)
         = '126:0cb4309b96590687b2057413350970a4', 'los 126 de ortopedia cambiaron';
  assert (select descripcion from public.cat_diagnosticos where cie10 = 'S72.0') = 'Fractura del cuello del fémur';
  assert 'fractura de Colles' = any (select unnest(sinonimos) from public.cat_diagnosticos where cie10 = 'S52.5');
end $$;

-- ── 3. Idempotencia ────────────────────────────────────────────────────────────
create temp table antes as select pg_temp.huella_dx() as dx, pg_temp.huella_cie9() as cie9,
  (select max(actualizado_en) from public.cat_diagnosticos) as dx_tocado,
  (select max(actualizado_en) from public.cat_cie9) as cie9_tocado;
\ir ../migrations/0881_cie10_completo_a_w.sql
\ir ../migrations/0882_cie10_completo_x_z.sql
\ir ../migrations/0883_cie9_completo.sql
\ir ../migrations/0884_cirugias_cie9_llave.sql
do $$
begin
  assert pg_temp.huella_dx() = (select dx from antes), 'la CIE-10 cambió al correrla otra vez';
  assert pg_temp.huella_cie9() = (select cie9 from antes), 'la CIE-9 cambió al correrla otra vez';
  -- Ni una fila reescrita (el disparador tocar_fila movería actualizado_en).
  assert (select max(actualizado_en) from public.cat_diagnosticos) = (select dx_tocado from antes);
  assert (select max(actualizado_en) from public.cat_cie9) = (select cie9_tocado from antes);
end $$;

-- ── 6. Escritura y llave ───────────────────────────────────────────────────────
do $$
begin
  assert not has_table_privilege('authenticated', 'public.cat_cie9', 'insert, update, delete, truncate');
  assert not has_any_column_privilege('anon', 'public.cat_cie9', 'select');
  assert has_table_privilege('authenticated', 'public.cat_cie9', 'select');
  assert not has_any_column_privilege('authenticated', 'public.cat_diagnosticos', 'insert, update');
  assert not has_function_privilege('anon', 'app.buscar_cie9(text, integer)', 'execute');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.cat_cie9'::regclass);
  -- Si Q0 ya agregó la columna, tiene su llave a cat_cie9.
  assert not exists (
    select from unnest(array['procedimiento_planeado_cie9', 'procedimiento_realizado_cie9']) c
     where exists (select from pg_attribute a where a.attrelid = 'public.cirugias'::regclass
                     and a.attname = c and not a.attisdropped)
       and not exists (select from pg_constraint k
                        where k.conrelid = 'public.cirugias'::regclass and k.contype = 'f'
                          and k.confrelid = 'public.cat_cie9'::regclass
                          and k.conkey = array[(select a.attnum from pg_attribute a
                                                 where a.attrelid = 'public.cirugias'::regclass
                                                   and a.attname = c)])), 'columna CIE-9 sin llave';
end $$;
select pg_temp.debe_fallar($q$insert into public.cat_cie9 (codigo, descripcion) values ('7935', 'Mal')$q$,
  'código CIE-9 sin punto');
select pg_temp.debe_fallar($q$insert into public.cat_cie9 (codigo, descripcion) values ('79.355', 'Mal')$q$,
  'código CIE-9 demasiado largo');

-- ── 4. Buscador de Piso ────────────────────────────────────────────────────────
-- Primer resultado de hoy (catálogo de 126, app.buscar_diagnosticos de 0007) para cada sinónimo y
-- cada descripción de 0008 y para búsquedas frecuentes del servicio. Con la CIE-10 completa y el
-- orden de 0885 debe salir el mismo. (Generado contra la base antes de Q2C.)
create temp table esperados (texto text primary key, cie10 text not null);
insert into esperados values
  ('Artritis piógena, no especificada', 'M00.9'),
  ('Artrosis, no especificada', 'M19.9'),
  ('Capsulitis adhesiva del hombro', 'M75.0'),
  ('Complicación mecánica de dispositivo de fijación interna de huesos de un miembro', 'T84.1'),
  ('Complicación mecánica de dispositivo de fijación interna de otros huesos', 'T84.2'),
  ('Complicación mecánica de otros dispositivos óseos, implantes e injertos', 'T84.3'),
  ('Complicación mecánica de prótesis articular interna', 'T84.0'),
  ('Complicación no especificada de dispositivo protésico, implante e injerto ortopédico interno', 'T84.9'),
  ('Consolidación defectuosa de fractura', 'M84.0'),
  ('Consolidación retardada de fractura', 'M84.2'),
  ('Coxartrosis primaria, bilateral', 'M16.0'),
  ('Coxartrosis, no especificada', 'M16.9'),
  ('De Quervain', 'M65.4'),
  ('Dedo en gatillo', 'M65.3'),
  ('Desgarro de meniscos, presente', 'S83.2'),
  ('Dupuytren', 'M72.0'),
  ('Epicondilitis lateral', 'M77.1'),
  ('Escoliosis, no especificada', 'M41.9'),
  ('Esguinces y torceduras de la articulación del hombro', 'S43.4'),
  ('Esguinces y torceduras de la columna cervical', 'S13.4'),
  ('Esguinces y torceduras de la columna lumbar', 'S33.5'),
  ('Esguinces y torceduras del tobillo', 'S93.4'),
  ('Esguinces y torceduras que comprometen el ligamento cruzado (anterior) (posterior) de la rodilla', 'S83.5'),
  ('Esguinces y torceduras que comprometen los ligamentos laterales (externo) (interno) de la rodilla', 'S83.4'),
  ('Espondilolistesis', 'M43.1'),
  ('Estenosis espinal', 'M48.0'),
  ('Falta de consolidación de fractura [seudoartrosis]', 'M84.1'),
  ('Fibromatosis de la aponeurosis palmar [Dupuytren]', 'M72.0'),
  ('Fractura de costilla', 'S22.3'),
  ('Fractura de hueso del metatarso', 'S92.3'),
  ('Fractura de la clavícula', 'S42.0'),
  ('Fractura de la diáfisis de la tibia', 'S82.2'),
  ('Fractura de la diáfisis del cúbito', 'S52.2'),
  ('Fractura de la diáfisis del cúbito y del radio', 'S52.4'),
  ('Fractura de la diáfisis del fémur', 'S72.3'),
  ('Fractura de la diáfisis del húmero', 'S42.3'),
  ('Fractura de la diáfisis del radio', 'S52.3'),
  ('Fractura de la epífisis inferior de la tibia', 'S82.3'),
  ('Fractura de la epífisis inferior del cúbito y del radio', 'S52.6'),
  ('Fractura de la epífisis inferior del fémur', 'S72.4'),
  ('Fractura de la epífisis inferior del húmero', 'S42.4'),
  ('Fractura de la epífisis inferior del radio', 'S52.5'),
  ('Fractura de la epífisis superior de la tibia', 'S82.1'),
  ('Fractura de la epífisis superior del cúbito', 'S52.0'),
  ('Fractura de la epífisis superior del húmero', 'S42.2'),
  ('Fractura de la epífisis superior del radio', 'S52.1'),
  ('Fractura de la pierna, parte no especificada', 'S82.9'),
  ('Fractura de la primera vértebra cervical', 'S12.0'),
  ('Fractura de la rótula', 'S82.0'),
  ('Fractura de la segunda vértebra cervical', 'S12.1'),
  ('Fractura de los huesos de otro(s) dedo(s) del pie', 'S92.5'),
  ('Fractura de los huesos del dedo gordo', 'S92.4'),
  ('Fractura de otras partes de la pierna', 'S82.8'),
  ('Fractura de otras partes del antebrazo', 'S52.8'),
  ('Fractura de otras partes del fémur', 'S72.8'),
  ('Fractura de otras vértebras cervicales especificadas', 'S12.2'),
  ('Fractura de otro dedo de la mano', 'S62.6'),
  ('Fractura de otro(s) hueso(s) del carpo', 'S62.1'),
  ('Fractura de otro(s) hueso(s) del tarso', 'S92.2'),
  ('Fractura de otros metacarpianos', 'S62.3'),
  ('Fractura de vértebra lumbar', 'S32.0'),
  ('Fractura de vértebra torácica', 'S22.0'),
  ('Fractura del acetábulo', 'S32.4'),
  ('Fractura del antebrazo, parte no especificada', 'S52.9'),
  ('Fractura del astrágalo', 'S92.1'),
  ('Fractura del calcáneo', 'S92.0'),
  ('Fractura del cuello del fémur', 'S72.0'),
  ('Fractura del cuello, parte no especificada', 'S12.9'),
  ('Fractura del cóccix', 'S32.2'),
  ('Fractura del esternón', 'S22.2'),
  ('Fractura del fémur, parte no especificada', 'S72.9'),
  ('Fractura del hombro y del brazo, parte no especificada', 'S42.9'),
  ('Fractura del hueso escafoides [navicular] de la mano', 'S62.0'),
  ('Fractura del hueso ilíaco', 'S32.3'),
  ('Fractura del maléolo externo', 'S82.6'),
  ('Fractura del maléolo interno', 'S82.5'),
  ('Fractura del omóplato', 'S42.1'),
  ('Fractura del peroné solamente', 'S82.4'),
  ('Fractura del primer metacarpiano', 'S62.2'),
  ('Fractura del pubis', 'S32.5'),
  ('Fractura del pulgar', 'S62.5'),
  ('Fractura del sacro', 'S32.1'),
  ('Fractura pertrocanteriana', 'S72.1'),
  ('Fractura subtrocanteriana', 'S72.2'),
  ('Fracturas múltiples de columna cervical', 'S12.7'),
  ('Fracturas múltiples de columna torácica', 'S22.1'),
  ('Fracturas múltiples de costillas', 'S22.4'),
  ('Fracturas múltiples de huesos metacarpianos', 'S62.4'),
  ('Fracturas múltiples de la clavícula, del omóplato y del húmero', 'S42.7'),
  ('Fracturas múltiples de la columna lumbar y de la pelvis', 'S32.7'),
  ('Fracturas múltiples de la pierna', 'S82.7'),
  ('Fracturas múltiples de los dedos de la mano', 'S62.7'),
  ('Fracturas múltiples del antebrazo', 'S52.7'),
  ('Fracturas múltiples del fémur', 'S72.7'),
  ('Ganglión', 'M67.4'),
  ('Gonartrosis primaria, bilateral', 'M17.0'),
  ('Gonartrosis, no especificada', 'M17.9'),
  ('Hallux valgus (adquirido)', 'M20.1'),
  ('ISQ', 'T81.4'),
  ('Infección consecutiva a procedimiento, no clasificada en otra parte', 'T81.4'),
  ('Infección y reacción inflamatoria debidas a dispositivo de fijación interna [cualquier sitio]', 'T84.6'),
  ('Infección y reacción inflamatoria debidas a otros dispositivos protésicos, implantes e injertos ortopédicos internos', 'T84.7'),
  ('Infección y reacción inflamatoria debidas a prótesis articular interna', 'T84.5'),
  ('Isquemia traumática del músculo', 'T79.6'),
  ('Lumbago no especificado', 'M54.5'),
  ('Luxación de la articulación acromioclavicular', 'S43.1'),
  ('Luxación de la articulación del hombro', 'S43.0'),
  ('Luxación de la articulación del tobillo', 'S93.0'),
  ('Luxación de la articulación esternoclavicular', 'S43.2'),
  ('Luxación de la cabeza del radio', 'S53.0'),
  ('Luxación de la cadera', 'S73.0'),
  ('Luxación de la muñeca', 'S63.0'),
  ('Luxación de la rodilla', 'S83.1'),
  ('Luxación de la rótula', 'S83.0'),
  ('Luxación del codo, no especificada', 'S53.1'),
  ('M17', 'M17.0'),
  ('Osteomielitis hematógena aguda', 'M86.0'),
  ('Osteomielitis, no especificada', 'M86.9'),
  ('Osteonecrosis, no especificada', 'M87.9'),
  ('Otra coxartrosis primaria', 'M16.1'),
  ('Otras complicaciones de dispositivos protésicos, implantes e injertos ortopédicos internos', 'T84.8'),
  ('Otras gonartrosis primarias', 'M17.1'),
  ('Otras osteomielitis agudas', 'M86.1'),
  ('Otras osteomielitis crónicas', 'M86.6'),
  ('Quiste sinovial del hueco poplíteo [de Baker]', 'M71.2'),
  ('S72', 'S72.0'),
  ('S72.0', 'S72.0'),
  ('S82', 'S82.0'),
  ('STC', 'G56.0'),
  ('Síndrome del manguito rotatorio', 'M75.1'),
  ('Síndrome del túnel carpiano', 'G56.0'),
  ('T84', 'T84.0'),
  ('Tenosinovitis de estiloides radial [de Quervain]', 'M65.4'),
  ('Traumatismo de tendón del manguito rotatorio del hombro', 'S46.0'),
  ('Traumatismo del tendón de Aquiles', 'S86.0'),
  ('aflojamiento de material', 'T84.1'),
  ('aflojamiento de prótesis', 'T84.0'),
  ('aplastamiento vertebral dorsal', 'S22.0'),
  ('aplastamiento vertebral lumbar', 'S32.0'),
  ('artritis infecciosa', 'M00.9'),
  ('artritis septica', 'M00.9'),
  ('artritis séptica', 'M00.9'),
  ('artrosis', 'M19.9'),
  ('artrosis de cadera', 'M16.1'),
  ('artrosis de cadera bilateral', 'M16.0'),
  ('artrosis de rodilla', 'M17.1'),
  ('artrosis de rodilla bilateral', 'M17.0'),
  ('atrapamiento del nervio mediano', 'G56.0'),
  ('cadera', 'S73.0'),
  ('cadera luxada', 'S73.0'),
  ('canal lumbar estrecho', 'M48.0'),
  ('capsulitis adhesiva', 'M75.0'),
  ('cervicalgia postraumática', 'S13.4'),
  ('codo de niñera', 'S53.0'),
  ('codo de tenista', 'M77.1'),
  ('codo luxado', 'S53.1'),
  ('colles', 'S52.5'),
  ('complicación de implante ortopédico', 'T84.9'),
  ('consolidación viciosa', 'M84.0'),
  ('contractura de Dupuytren', 'M72.0'),
  ('coxartrosis', 'M16.1'),
  ('coxartrosis bilateral', 'M16.0'),
  ('dedo en resorte', 'M65.3'),
  ('desgarro del supraespinoso', 'S46.0'),
  ('dolor lumbar', 'M54.5'),
  ('dolor por material de osteosíntesis', 'T84.8'),
  ('enfermedad de Dupuytren', 'M72.0'),
  ('epicondilitis', 'M77.1'),
  ('escoliosis', 'M41.9'),
  ('esguince cervical', 'S13.4'),
  ('esguince de hombro', 'S43.4'),
  ('esguince de rodilla', 'S83.4'),
  ('esguince de tobillo', 'S93.4'),
  ('esguince lumbar', 'S33.5'),
  ('esguince tobillo', 'S93.4'),
  ('espondilolistesis lumbar', 'M43.1'),
  ('estenosis de canal', 'M48.0'),
  ('falla de injerto óseo', 'T84.3'),
  ('falla de material de columna', 'T84.2'),
  ('falla de material de osteosíntesis', 'T84.1'),
  ('falla de material de pelvis', 'T84.2'),
  ('falla de prótesis', 'T84.0'),
  ('fra', 'S32.1'),
  ('fract', 'S32.1'),
  ('fractura acetabular', 'S32.4'),
  ('fractura bimaleolar', 'S82.8'),
  ('fractura cadera', 'S72.0'),
  ('fractura cervical', 'S12.0'),
  ('fractura costal', 'S22.3'),
  ('fractura de Barton', 'S52.5'),
  ('fractura de Bennett', 'S62.2'),
  ('fractura de Colles', 'S52.5'),
  ('fractura de Galeazzi', 'S52.3'),
  ('fractura de Jefferson', 'S12.0'),
  ('fractura de Jones', 'S92.3'),
  ('fractura de Lisfranc', 'S92.2'),
  ('fractura de Monteggia', 'S52.0'),
  ('fractura de Rolando', 'S62.2'),
  ('fractura de Smith', 'S52.5'),
  ('fractura de ala ilíaca', 'S32.3'),
  ('fractura de ambos huesos del antebrazo', 'S52.4'),
  ('fractura de anillo pélvico', 'S32.7'),
  ('fractura de antebrazo', 'S52.8'),
  ('fractura de astrágalo', 'S92.1'),
  ('fractura de atlas', 'S12.0'),
  ('fractura de axis', 'S12.1'),
  ('fractura de brazo', 'S42.9'),
  ('fractura de cabeza de radio', 'S52.1'),
  ('fractura de cabeza radial', 'S52.1'),
  ('fractura de cadera', 'S72.0'),
  ('fractura de calcáneo', 'S92.0'),
  ('fractura de codo', 'S52.0'),
  ('fractura de columna dorsal', 'S22.0'),
  ('fractura de cotilo', 'S32.4'),
  ('fractura de coxis', 'S32.2'),
  ('fractura de cuboides', 'S92.2'),
  ('fractura de cuello femoral', 'S72.0'),
  ('fractura de cuello quirúrgico del húmero', 'S42.2'),
  ('fractura de cóndilos femorales', 'S72.4'),
  ('fractura de cúbito proximal', 'S52.0'),
  ('fractura de dedo de la mano', 'S62.6'),
  ('fractura de dedo del pie', 'S92.5'),
  ('fractura de escafoides', 'S62.0'),
  ('fractura de escápula', 'S42.1'),
  ('fractura de falange', 'S62.5'),
  ('fractura de falange del pulgar', 'S62.5'),
  ('fractura de fémur', 'S72.0'),
  ('fractura de fémur distal', 'S72.4'),
  ('fractura de ganchoso', 'S62.1'),
  ('fractura de hallux', 'S92.4'),
  ('fractura de hombro', 'S42.9'),
  ('fractura de húmero', 'S42.3'),
  ('fractura de húmero distal', 'S42.4'),
  ('fractura de húmero proximal', 'S42.2'),
  ('fractura de ilíaco', 'S32.3'),
  ('fractura de maléolo lateral', 'S82.6'),
  ('fractura de maléolo medial', 'S82.5'),
  ('fractura de maléolo peroneo', 'S82.6'),
  ('fractura de maléolo tibial', 'S82.5'),
  ('fractura de meseta tibial', 'S82.1'),
  ('fractura de metacarpiano', 'S62.2'),
  ('fractura de metacarpiano del pulgar', 'S62.2'),
  ('fractura de metatarsiano', 'S92.3'),
  ('fractura de muñeca', 'S52.5'),
  ('fractura de navicular del pie', 'S92.2'),
  ('fractura de odontoides', 'S12.1'),
  ('fractura de olécranon', 'S52.0'),
  ('fractura de omoplato', 'S42.1'),
  ('fractura de ortejo', 'S92.4'),
  ('fractura de patela', 'S82.0'),
  ('fractura de pelvis', 'S32.5'),
  ('fractura de peroné', 'S82.4'),
  ('fractura de pierna', 'S82.8'),
  ('fractura de pilón tibial', 'S82.3'),
  ('fractura de platillo tibial', 'S82.1'),
  ('fractura de primer ortejo', 'S92.4'),
  ('fractura de quinto metatarsiano', 'S92.3'),
  ('fractura de radio distal', 'S52.5'),
  ('fractura de radio distal y estiloides cubital', 'S52.6'),
  ('fractura de radio proximal', 'S52.1'),
  ('fractura de radio y cúbito distal', 'S52.6'),
  ('fractura de rama iliopúbica', 'S32.5'),
  ('fractura de ramas púbicas', 'S32.5'),
  ('fractura de semilunar', 'S62.1'),
  ('fractura de talo', 'S92.1'),
  ('fractura de tibia', 'S82.2'),
  ('fractura de tibia distal', 'S82.3'),
  ('fractura de tibia izquierda', 'S82.2'),
  ('fractura de tibia proximal', 'S82.1'),
  ('fractura de tibia y peroné', 'S82.7'),
  ('fractura de tobillo', 'S82.5'),
  ('fractura de troquíter', 'S42.2'),
  ('fractura del boxeador', 'S62.3'),
  ('fractura del carpo', 'S62.1'),
  ('fractura del tarso', 'S92.2'),
  ('fractura diafisaria de cúbito', 'S52.2'),
  ('fractura diafisaria de fémur', 'S72.3'),
  ('fractura diafisaria de húmero', 'S42.3'),
  ('fractura diafisaria de radio', 'S52.3'),
  ('fractura diafisaria de tibia', 'S82.2'),
  ('fractura dorsal', 'S22.0'),
  ('fractura extracapsular de cadera', 'S72.1'),
  ('fractura humero', 'S42.3'),
  ('fractura intertrocantérica', 'S72.1'),
  ('fractura intracapsular de cadera', 'S72.0'),
  ('fractura lumbar', 'S32.0'),
  ('fractura mal consolidada', 'M84.0'),
  ('fractura pertrocantérica', 'S72.1'),
  ('fractura subcapital', 'S72.0'),
  ('fractura subtrocantérica', 'S72.2'),
  ('fractura supracondílea de fémur', 'S72.4'),
  ('fractura supracondílea de húmero', 'S42.4'),
  ('fractura torácica', 'S22.0'),
  ('fractura transcervical', 'S72.0'),
  ('fractura transtrocantérica', 'S72.1'),
  ('fractura trimaleolar', 'S82.8'),
  ('fracturas cervicales múltiples', 'S12.7'),
  ('fracturas costales múltiples', 'S22.4'),
  ('fracturas de falanges múltiples', 'S62.7'),
  ('fracturas de metacarpianos múltiples', 'S62.4'),
  ('fracturas dorsales múltiples', 'S22.1'),
  ('fracturas múltiples de antebrazo', 'S52.7'),
  ('fracturas múltiples de fémur', 'S72.7'),
  ('fracturas múltiples de hombro', 'S42.7'),
  ('fx', 'S32.1'),
  ('fx C1', 'S12.0'),
  ('fx C2', 'S12.1'),
  ('fx MTC', 'S62.2'),
  ('fx MTT', 'S92.3'),
  ('fx cadera', 'S72.0'),
  ('fx calcaneo', 'S92.0'),
  ('fx calcáneo', 'S92.0'),
  ('fx clavicula', 'S42.0'),
  ('fx clavícula', 'S42.0'),
  ('fx columna', 'S32.0'),
  -- 1005: la relevancia se mide por raíces; «Fracturas múltiples de columna cervical» trae las dos
  -- palabras de «columna cervical» y queda arriba de «otras vértebras cervicales» (era S12.2).
  ('fx columna cervical', 'S12.7'),
  ('fx columna lumbar', 'S32.0'),
  ('fx costal', 'S22.3'),
  ('fx coxis', 'S32.2'),
  ('fx cúbito', 'S52.2'),
  ('fx de cadera derecha', 'S72.0'),
  ('fx diafisis femur', 'S72.3'),
  ('fx escafoides', 'S62.0'),
  ('fx esternón', 'S22.2'),
  ('fx femur', 'S72.0'),
  ('fx fémur', 'S72.0'),
  ('fx humero proximal', 'S42.2'),
  ('fx húmero', 'S42.3'),
  ('fx mano', 'S62.6'),
  ('fx meseta tibial', 'S82.1'),
  ('fx metacarpiano', 'S62.2'),
  ('fx muneca', 'S52.5'),
  ('fx pelvis', 'S32.5'),
  ('fx peroné', 'S82.4'),
  ('fx radio', 'S52.3'),
  ('fx radio distal', 'S52.5'),
  ('fx radio y cúbito', 'S52.4'),
  ('fx rotula', 'S82.0'),
  ('fx rótula', 'S82.0'),
  ('fx sacro', 'S32.1'),
  ('fx tibia', 'S82.2'),
  ('fx tobillo', 'S82.5'),
  ('fx vertebra', 'S32.0'),
  ('ganglion', 'M67.4'),
  ('gonartrosis', 'M17.1'),
  ('gonartrosis bilateral', 'M17.0'),
  ('hallux valgus', 'M20.1'),
  ('herida infectada posquirúrgica', 'T81.4'),
  ('hombro congelado', 'M75.0'),
  ('hombro luxado', 'S43.0'),
  ('humero', 'S42.3'),
  ('infeccion de herida', 'T81.4'),
  ('infección de herida quirúrgica', 'T81.4'),
  ('infección de implante ortopédico', 'T84.7'),
  ('infección de material de osteosíntesis', 'T84.6'),
  ('infección de osteosíntesis', 'T84.6'),
  ('infección de prótesis', 'T84.5'),
  ('infección de sitio quirúrgico', 'T81.4'),
  ('infección periprotésica', 'T84.5'),
  ('infección ósea', 'M86.9'),
  ('juanete', 'M20.1'),
  ('latigazo cervical', 'S13.4'),
  ('lesion ligamento cruzado', 'S83.5'),
  ('lesión de Aquiles', 'S86.0'),
  ('lesión de LCA', 'S83.5'),
  ('lesión de ligamento colateral', 'S83.4'),
  ('lesión de ligamento cruzado', 'S83.5'),
  ('lesión de menisco', 'S83.2'),
  ('lesión del colateral medial', 'S83.4'),
  ('lesión del manguito rotador', 'M75.1'),
  ('listesis', 'M43.1'),
  ('lumbalgia', 'M54.5'),
  ('lumbalgia postraumática', 'S33.5'),
  ('luxacion de cadera', 'S73.0'),
  ('luxacion hombro', 'S43.0'),
  ('luxación AC', 'S43.1'),
  ('luxación acromioclavicular', 'S43.1'),
  ('luxación de cabeza radial', 'S53.0'),
  ('luxación de cadera', 'S73.0'),
  ('luxación de codo', 'S53.1'),
  ('luxación de hombro', 'S43.0'),
  ('luxación de patela', 'S83.0'),
  ('luxación de prótesis', 'S73.0'),
  ('luxación de prótesis de cadera', 'S73.0'),
  ('luxación de rodilla', 'S83.1'),
  ('luxación de rótula', 'S83.0'),
  ('luxación de tobillo', 'S93.0'),
  ('luxación del carpo', 'S63.0'),
  ('luxación esternoclavicular', 'S43.2'),
  ('luxación glenohumeral', 'S43.0'),
  ('luxación perilunar', 'S63.0'),
  ('mala unión', 'M84.0'),
  ('manguito rotador', 'M75.1'),
  ('material infectado', 'T84.6'),
  ('menisco', 'S83.2'),
  ('menisco roto', 'S83.2'),
  ('migración de material', 'T84.1'),
  ('necrosis aséptica', 'M87.9'),
  ('necrosis avascular', 'M87.9'),
  ('necrosis avascular de cabeza femoral', 'M87.9'),
  ('no unión', 'M84.1'),
  ('osteoartritis', 'M19.9'),
  ('osteoartrosis', 'M19.9'),
  ('osteomielitis', 'M86.1'),
  ('osteomielitis aguda', 'M86.1'),
  ('osteomielitis crónica', 'M86.6'),
  ('pronación dolorosa', 'S53.0'),
  ('protesis infectada', 'T84.5'),
  ('prótesis infectada', 'T84.5'),
  ('pseudoartrosis', 'M84.1'),
  ('quiste de Baker', 'M71.2'),
  ('quiste poplíteo', 'M71.2'),
  ('quiste sinovial', 'M71.2'),
  ('quiste sinovial de muñeca', 'M67.4'),
  ('quiste sinovial de rodilla', 'M71.2'),
  ('retardo de consolidación', 'M84.2'),
  ('rodilla', 'S83.1'),
  ('rodilla luxada', 'S83.1'),
  ('ruptura de clavo', 'T84.1'),
  ('ruptura de ligamento cruzado anterior', 'S83.5'),
  ('ruptura de manguito rotador', 'S46.0'),
  ('ruptura de menisco', 'S83.2'),
  ('ruptura de placa', 'T84.1'),
  ('ruptura del tendón de Aquiles', 'S86.0'),
  ('s720', 'S72.0'),
  ('seudoartrosis', 'M84.1'),
  ('sindrome compartimental', 'T79.6'),
  ('síndrome compartimental', 'T79.6'),
  ('síndrome compartimental traumático', 'T79.6'),
  ('síndrome del manguito rotador', 'M75.1'),
  ('tendinitis del supraespinoso', 'M75.1'),
  ('tenosinovitis de De Quervain', 'M65.4'),
  ('tenosinovitis estenosante', 'M65.3'),
  ('tobillo', 'S93.0'),
  ('torcedura de tobillo', 'S93.4'),
  ('tunel carpo', 'G56.0'),
  ('tórax inestable', 'S22.4'),
  ('túnel carpal', 'G56.0'),
  ('túnel del carpo', 'G56.0')
;

do $$
declare culpables text;
begin
  select string_agg(format('«%s» → %s (era %s)', e.texto, coalesce(pg_temp.primero_dx(e.texto), 'nada'), e.cie10),
                    '; ' order by e.texto)
    into culpables
    from esperados e
   where pg_temp.primero_dx(e.texto) is distinct from e.cie10;
  assert culpables is null, 'Cambió el primer resultado de búsquedas de ortopedia: ' || culpables;
  assert (select count(*) from esperados) >= 400;
end $$;

-- Las siete búsquedas del plan (§6): primer resultado y tope de tiempo con el catálogo completo.
do $$
declare
  r record;
  ms numeric;
begin
  for r in select * from (values ('fractura humero', 'S42.3'), ('fx cadera', 'S72.0'), ('colles', 'S52.5'),
                                 ('S72', 'S72.0'), ('diabetes', null), ('fra', 'S32.1'),
                                 ('gonartrosis', 'M17.1')) v (texto, primero) loop
    if r.primero is not null then
      assert pg_temp.primero_dx(r.texto) = r.primero,
        format('«%s» → %s, se esperaba %s', r.texto, pg_temp.primero_dx(r.texto), r.primero);
    end if;
    ms := pg_temp.ms_dx(r.texto);
    assert ms < pg_temp.tope_ms(), format('«%s» tardó %s ms (tope %s)', r.texto, round(ms, 1), pg_temp.tope_ms());
  end loop;
  -- «diabetes»: ya sale (con 126 no salía nada) y lo primero es una diabetes válida.
  assert (select descripcion from app.buscar_diagnosticos('diabetes', 8) limit 1) ilike 'diabetes%';
  -- «colles» ya no trae «calles y carreteras» (causas externas) en los ocho primeros.
  assert not exists (select from app.buscar_diagnosticos('colles', 8) b where b.cie10 ~ '^[V-Y]'),
    'colles trae causas externas';
  -- Nada se excluye: las causas externas siguen saliendo si se buscan.
  assert exists (select from app.buscar_diagnosticos('calles y carreteras', 8) b where b.cie10 ~ '^[V-Y]');
  assert exists (select from app.buscar_diagnosticos('W19', 8) b where b.cie10 like 'W19%');
  -- Código tecleado: los válidos primero; la categoría de tres caracteres no va arriba.
  assert pg_temp.primero_dx('s720') = 'S72.0';
  assert exists (select from app.buscar_diagnosticos('S72', 50) b where b.cie10 = 'S72');
  -- Lo nuevo se encuentra sin acentos y en cualquier orden.
  assert exists (select from app.buscar_diagnosticos('apendicitis aguda', 8) b where b.cie10 like 'K35%');
  assert exists (select from app.buscar_diagnosticos('tipo 2 diabetes mellitus', 8) b where b.cie10 like 'E11%');
  -- La función de Piso conserva su firma.
  assert (select pg_get_function_result('app.buscar_diagnosticos(text, integer)'::regprocedure))
         = 'TABLE(cie10 text, descripcion text, region_anatomica region_anatomica, relevancia real)';
end $$;

-- ── 5. app.buscar_cie9 con dos unidades ────────────────────────────────────────
-- Unidad A con su catálogo de procedimientos de ortopedia; unidad B sin catálogo propio.
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000880a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000880a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000880b1', '00000000-0000-0000-0000-0000000880a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000880b2', '00000000-0000-0000-0000-0000000880a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values
  ('00000000-0000-0000-0000-0000000880b1', '00000000-0000-0000-0000-0000000880a1', 20),
  ('00000000-0000-0000-0000-0000000880b2', '00000000-0000-0000-0000-0000000880a2', 20);
select app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000880b1');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000880d1', true), ('00000000-0000-0000-0000-0000000880d2', true),
  ('00000000-0000-0000-0000-0000000880d3', true);
create temp table tok as
  select app.crear_enlace_piso('00000000-0000-0000-0000-0000000880b1') as a,
         app.crear_enlace_piso('00000000-0000-0000-0000-0000000880b2') as b,
         pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000880b1', 'kiosko') as k;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000880d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000880d2', null, null)).id;
select (pg_temp.abrir_sin_persona((select k from tok), '00000000-0000-0000-0000-0000000880d3', null, null)).id;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;

-- Sin sesión: nada.
select pg_temp.como(null);
do $$
begin
  assert not exists (select from app.buscar_cie9('fijacion interna femur', 8));
  assert not exists (select from public.cat_cie9);
end $$;

-- Unidad A: primero lo del servicio (con su código), luego el catálogo global.
select pg_temp.como('00000000-0000-0000-0000-0000000880d1');
select pg_temp.entrar_alguien_al_piso();
do $$
declare ms numeric;
begin
  assert app.servicio_id() = '00000000-0000-0000-0000-0000000880b1';
  assert (select count(*) from public.cat_cie9) = 4962, 'personal lee el catálogo';
  assert (select b.del_servicio and b.codigo = '81.52' and b.descripcion = 'Hemiartroplastia de cadera'
            from app.buscar_cie9('thompson', 8) b limit 1), 'sinónimo del servicio';
  assert (select b.del_servicio from app.buscar_cie9('DHS', 8) b limit 1);
  -- El código tecleado trae lo del servicio con ese código y después el global.
  assert (select bool_and(b.codigo = '79.35') from (select * from app.buscar_cie9('7935', 8) limit 2) b);
  assert exists (select from app.buscar_cie9('79.35', 8) b where not b.del_servicio and b.codigo = '79.35');
  -- Sin acentos y en cualquier orden.
  assert exists (select from app.buscar_cie9('femur fijacion interna reduccion abierta', 8) b
                  where not b.del_servicio and b.codigo = '79.35');
  -- Los del servicio sin código CIE-9 no salen (aquí se elige un código).
  assert not exists (select from app.buscar_cie9('clavo gamma', 8) b where b.del_servicio);
  ms := pg_temp.ms_cie9('reduccion abierta femur');
  assert ms < pg_temp.tope_ms(), format('buscar_cie9 tardó %s ms (tope %s)', round(ms, 1), pg_temp.tope_ms());
end $$;

-- Unidad B: solo el catálogo global; nada del servicio de A, ni con su texto ni con su código.
select pg_temp.como('00000000-0000-0000-0000-0000000880d2');
select pg_temp.entrar_alguien_al_piso();
do $$
begin
  assert app.servicio_id() = '00000000-0000-0000-0000-0000000880b2';
  assert not exists (select from app.buscar_cie9('thompson', 8) b where b.del_servicio);
  assert not exists (select from app.buscar_cie9('7935', 8) b where b.del_servicio);
  assert not exists (select from app.buscar_cie9('hemiartroplastia', 8) b
                      where b.procedimiento_id in (select id from public.cat_procedimientos));
  assert not exists (select from public.cat_procedimientos
                      where servicio_id = '00000000-0000-0000-0000-0000000880b1'), 'B no lee el catálogo de A';
  -- Global: código tecleado, válidos primero (el título 79.3 después de 79.30…79.39).
  assert pg_temp.primero_cie9('7935') = '79.35';
  assert pg_temp.primero_cie9('79.3') = '79.30';
  assert exists (select from app.buscar_cie9('79.3', 50) b where b.codigo = '79.3');
  -- Los títulos no salen por palabras.
  assert not exists (select from app.buscar_cie9('reduccion abierta fractura fijacion interna', 50) b
                      where b.codigo = '79.3');
  assert pg_temp.primero_cie9('artroplastia total rodilla') like '81.5%';
  assert not exists (select from app.buscar_cie9('', 8));
end $$;
select pg_temp.debe_fallar($q$insert into public.cat_cie9 (codigo, descripcion) values ('99.99', 'x')$q$,
  'authenticated no escribe la CIE-9');
select pg_temp.debe_fallar($q$update public.cat_cie9 set descripcion = 'x' where codigo = '79.35'$q$,
  'authenticated no edita la CIE-9');

-- Kiosko: no busca ni lee.
select pg_temp.como('00000000-0000-0000-0000-0000000880d3');
do $$
begin
  assert not exists (select from app.buscar_cie9('femur', 8));
  assert not exists (select from public.cat_cie9);
end $$;

reset role;
set local role anon;
select pg_temp.debe_fallar($q$select * from app.buscar_cie9('femur', 8)$q$, 'anon no busca');
select pg_temp.debe_fallar($q$select * from public.cat_cie9$q$, 'anon no lee');
reset role;

rollback;
