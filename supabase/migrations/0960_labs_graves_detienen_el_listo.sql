-- 0960 · Hb menor de 10 (corte hb_baja) o glucosa mayor del corte de descontrol sacan al paciente
-- de «Listo para programar» (t1; Ángel, 11 dic: docs/especificacion/origen/labs-por-pendiente-y-listo.md).
--
-- Lo que encontró Ángel: un paciente «Listo para programar» con Hb 13; la Hb nueva salió en 8 y el
-- paciente siguió «listo» porque desde 0640 toda analítica fuera de rango AVISA y no bloquea. Ángel
-- lo cambió (11 dic) para dos valores graves; lo demás sigue como lo dejó el 6 dic:
--
--   · DETIENEN el camino normal (regresa a «En protocolo» y dice por qué): Hb MENOR del corte de
--     Hb baja del servicio (hb_baja, 10 de fábrica; Ángel aclaró el 11 dic: «programar con menos de
--     10 de hemoglobina, esa es la regla, no menos de 8») y glucosa MAYOR del corte de
--     descontrol (glucosa_no_operable, 190 de fábrica). Con el laboratorio vigente (el más reciente
--     por analito, app.censo_labs_vigentes) y los cortes del servicio (app.config_censo), nunca
--     números fijos. Venga el valor de donde venga (pendiente, batería, captura suelta, ingreso): es
--     el semáforo, que lee lo vigente.
--     Una sola clave por la Hb (hb_baja); debajo del corte de transfusión (8) el texto añade
--     «anemia severa», y «Valorar transfusión» (0961) sigue en ese corte.
--   · SIGUEN COMO AVISO: TP prolongado, plaquetas
--     bajas, TSH (elevada, baja o crítica). La hipoglucemia (< 60) nunca entró al semáforo (0711) y
--     sigue igual: se pinta en la gráfica y en las alertas del censo, no detiene.
--   · Regresa a «listo» solo: llega una Hb ≥ corte o una glucosa ≤ corte y el juicio ya no la ve.
--   · «Programar de todos modos» (extiende el camino 2 de 0641): jefe y médicos de base, NO el
--     residente (los mismos de 0641; a nadie se le quitan permisos), motivo obligatorio de un toque
--     (los mismos cuatro motivos de 0641) y queda registrado con el valor alterado («Hb 9.9»,
--     «Glucosa 210»). Si además le falta protocolo, la misma decisión pone las dos marcas.
--
-- Cambios:
--  1. app.labs_graves(cfg, labs): LA lista de valores graves con su número ({clave, nivel, texto,
--     valor, laboratorio_id, tomado_en}): hb_baja y glucosa_alta. El semáforo (app.semaforo_de,
--     parche en sitio como 0464/0467/0598) la usa en lugar de su glucosa_alta de antes, y su Hb baja
--     amarilla desaparece (ahora es roja, con su número). Espejo: src/lib/dominio/censo/semaforo.ts.
--  2. app.protocolo_es_aviso: sin hb_baja ni glucosa_alta; app.protocolo_es_grave: hb_baja y glucosa_alta.
--     app.protocolo_detalle salta los graves (no son «falta del protocolo»: la excepción de 0641 no
--     los cubre); el juicio y «Programar» (app.protocolo_de) los agregan aparte, primero.
--  3. public.labs_alterados_excepciones: «Programar de todos modos» con laboratorios alterados (quién,
--     cuándo, motivo y los valores). Cubre las claves que tenía al ponerse; una clave grave nueva
--     vuelve a detener. Termina sola cuando ya ninguna de sus claves es grave.
--  4. app.protocolo_juicio (contrato con Quirófano: estado, `listo`, `motivos` [{texto…}] y la llave
--     `sin_protocolo_completo` no cambian): los graves sin cubrir van en `motivos` con su texto
--     («Corregir Hb 9.9, menor de 10», «Glucosa 210 mg/dL, mayor de 190»); con la excepción vigente,
--     los cubiertos van en la llave NUEVA `labs_alterados`
--     ({origen, id, motivo, motivo_texto, nota, en, por, puede_deshacer, registrado:[{clave, valor,
--     texto}], valores:[{clave, nivel, texto}]}) y no detienen.
--  5. app.labs_alterados_de(estancia) → {alterado, motivos:[{clave, texto}], desde}: para Quirófano y
--     para el letrero rojo del programado en Piso (app.censo_filas lo trae en `labs_alterados` solo
--     para el programado). Toma el servicio de la sesión; de otra unidad no devuelve nada.
--
-- El paciente ya PROGRAMADO no se desprograma (app.estado_derivado no cambia: «Programado» es un
-- hecho). Su aviso urgente va en 0961; su letrero rojo, en la app.
--
-- Varias unidades: la tabla nueva lleva unidad y servicio con llaves compuestas, RLS forzado por
-- app.servicio_id(), unique de idempotencia y vigente por servicio. Las funciones de escritura toman
-- el servicio de la sesión en su primera línea (app.exigir_captura); las de lectura reciben la estancia
-- ya leída con RLS (como 0641) o toman el servicio de la sesión (app.labs_alterados_de). Los parches
-- en sitio buscan el texto vigente: si cambió, la migración falla.

-- ── 1. Los valores graves ──────────────────────────────────────────────────────
-- Un número sin ceros de más («8», «7.5»), como lo escribe la app.
create or replace function app.num_corto(v numeric) returns text
language sql immutable parallel safe set search_path = pg_catalog as $$
  select trim_scale(v)::text
$$;

-- Los valores vigentes que detienen el camino normal (Ángel, 11 dic), en su orden: Hb y glucosa.
create or replace function app.labs_graves(cfg jsonb, labs jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  g jsonb := '[]'::jsonb;
  v numeric;
  corte numeric;
begin
  v := (labs #>> '{hb,valor}')::numeric;
  corte := (cfg ->> 'hb_baja')::numeric;
  if v < corte then
    -- Una sola clave por la Hb (hb_baja); debajo del corte de transfusión el texto lo dice.
    g := g || jsonb_build_object('clave', 'hb_baja', 'nivel', 'rojo',
      'texto', format('Corregir Hb %s, menor de %s', app.num_corto(v), app.num_corto(corte))
               || case when v < (cfg ->> 'hb_transfusion')::numeric then ' · anemia severa' else '' end,
      'valor', v, 'laboratorio_id', labs #>> '{hb,laboratorio_id}', 'tomado_en', labs #> '{hb,tomado_en}');
  end if;
  v := (labs #>> '{glucosa,valor}')::numeric;
  corte := (cfg ->> 'glucosa_no_operable')::numeric;
  if v > corte then
    g := g || jsonb_build_object('clave', 'glucosa_alta', 'nivel', 'rojo',
      'texto', format('Glucosa %s mg/dL, mayor de %s', app.num_corto(v), app.num_corto(corte)),
      'valor', v, 'laboratorio_id', labs #>> '{glucosa,laboratorio_id}',
      'tomado_en', labs #> '{glucosa,tomado_en}');
  end if;
  return g;
end $$;

-- Lo mismo con la forma de un motivo del semáforo ({clave, nivel, texto}).
create or replace function app.labs_graves_motivos(cfg jsonb, labs jsonb) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('clave', m ->> 'clave', 'nivel', m ->> 'nivel', 'texto', m ->> 'texto')
                            order by o), '[]'::jsonb)
    from jsonb_array_elements(app.labs_graves(cfg, labs)) with ordinality x (m, o)
$$;

-- El semáforo: la glucosa no operable y la Hb menor de hb_baja salen de app.labs_graves (rojo, con su
-- número); la Hb baja amarilla de antes desaparece.
do $$
declare
  d text := pg_get_functiondef('app.semaforo_de(public.estancias, jsonb, jsonb, jsonb, jsonb, jsonb, text[])'::regprocedure);
  viejo1 text := $v$  v := (labs #>> '{glucosa,valor}')::numeric;
  if v > (cfg ->> 'glucosa_no_operable')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'glucosa_alta', 'nivel', 'rojo',
      'texto', format('Glucosa mayor de %s mg/dL', cfg ->> 'glucosa_no_operable'));
  end if;$v$;
  nuevo1 text := $v$  -- 0960 (Ángel, 11 dic): Hb menor de hb_baja y glucosa no operable, con su número.
  motivos := motivos || app.labs_graves_motivos(cfg, labs);$v$;
  viejo2 text := $v$  elsif v < (cfg ->> 'hb_baja')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'hb_baja', 'nivel', 'amarillo',
      'texto', format('Hb menor de %s g/dL', cfg ->> 'hb_baja'));
$v$;
  nuevo2 text := $v$  -- 0960: la Hb menor de hb_baja ya no es amarillo: sale de app.labs_graves (rojo, con su número).
$v$;
begin
  if (length(d) - length(replace(d, viejo1, ''))) / length(viejo1) <> 1
     or (length(d) - length(replace(d, viejo2, ''))) / length(viejo2) <> 1 then
    raise exception '0960: app.semaforo_de cambió; revisa la Hb y la glucosa';
  end if;
  execute replace(replace(d, viejo1, nuevo1), viejo2, nuevo2);
end $$;

-- ── 2. Aviso y grave ───────────────────────────────────────────────────────────
-- 0640 con el cambio de Ángel (11 dic): la glucosa no operable deja de ser aviso. Espejo:
-- AVISOS_DEL_PROTOCOLO en src/lib/dominio/censo/motivos-protocolo.ts.
create or replace function app.protocolo_es_aviso(p_clave text) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(p_clave in ('tp_prolongado', 'plaquetas_bajas',
                              'tsh_elevada', 'tsh_baja', 'tsh_critica'), false)
$$;

-- Los valores graves (Ángel, 11 dic): detienen, pero no son «falta del protocolo»; su salida es
-- «Programar de todos modos». Espejo: GRAVES_DEL_PROTOCOLO (motivos-protocolo.ts).
create or replace function app.protocolo_es_grave(p_clave text) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(p_clave in ('hb_baja', 'glucosa_alta'), false)
$$;

-- Los graves del semáforo, en su orden ({clave, nivel, texto}).
create or replace function app.protocolo_graves(p_semaforo jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('clave', m ->> 'clave', 'nivel', m ->> 'nivel',
                                               'texto', m ->> 'texto') order by o), '[]'::jsonb)
    from jsonb_array_elements(coalesce(p_semaforo -> 'motivos', '[]'::jsonb)) with ordinality x (m, o)
   where app.protocolo_es_grave(m ->> 'clave')
$$;

-- El detalle (lo que FALTA) salta los graves: van aparte.
do $$
declare
  d text := pg_get_functiondef('app.protocolo_detalle(public.estancias, jsonb, text[])'::regprocedure);
  viejo text := $v$    continue when app.protocolo_es_aviso(m ->> 'clave');$v$;
  nuevo text := $v$    continue when app.protocolo_es_aviso(m ->> 'clave');
    -- 0960: los graves (Hb para transfundir, glucosa no operable) van aparte en el juicio.
    continue when app.protocolo_es_grave(m ->> 'clave');$v$;
begin
  if (length(d) - length(replace(d, viejo, ''))) / length(viejo) <> 1 then
    raise exception '0960: app.protocolo_detalle cambió; revisa los graves';
  end if;
  execute replace(d, viejo, nuevo);
end $$;

-- ── 3. «Programar de todos modos» con laboratorios alterados ────────────────────
create table public.labs_alterados_excepciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  motivo text not null check (motivo in ('urgencia', 'indicacion', 'sin_especialista', 'otro')),
  nota text check (nota is null or length(trim(nota)) between 1 and 300),
  -- Los valores alterados al ponerla ({clave, valor, texto, laboratorio_id, tomado_en}), de app.labs_graves.
  valores jsonb not null check (jsonb_typeof(valores) = 'array' and jsonb_array_length(valores) > 0),
  puesta_por uuid not null,
  puesta_en timestamptz not null default now(),
  deshecha_en timestamptz,
  deshecha_por uuid,
  terminada_en timestamptz,
  terminada_nota text check (terminada_nota is null or length(trim(terminada_nota)) between 1 and 120),
  clave_idempotencia uuid,
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (puesta_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (deshecha_por, servicio_id) references public.personal (id, servicio_id),
  constraint labs_alterados_excepciones_id_servicio unique (id, servicio_id),
  check (motivo <> 'otro' or nota is not null),
  check ((deshecha_en is null) = (deshecha_por is null)),
  check (deshecha_en is null or terminada_en is null)
);
comment on table public.labs_alterados_excepciones is
  'Programar de todos modos con laboratorios alterados (0960; Ángel, 11 dic): quién, cuándo, motivo y los valores (Hb menor del corte hb_baja, glucosa no operable). Vigente = sin deshacer ni terminar; termina sola cuando se corrigen.';
create unique index labs_alterados_excepciones_vigente on public.labs_alterados_excepciones (servicio_id, estancia_id)
  where deshecha_en is null and terminada_en is null;
create unique index labs_alterados_excepciones_clave on public.labs_alterados_excepciones (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;

create trigger tocar before update on public.labs_alterados_excepciones
  for each row execute function app.tocar_fila();
-- Fija como la de 0641: solo se deshace o se termina, una vez.
create trigger fija before update on public.labs_alterados_excepciones
  for each row execute function app.protocolo_excepcion_fija();

alter table public.labs_alterados_excepciones enable row level security;
alter table public.labs_alterados_excepciones force row level security;
revoke all on public.labs_alterados_excepciones from anon, authenticated, service_role;
grant select on public.labs_alterados_excepciones to authenticated;
create policy labs_alterados_excepciones_leer on public.labs_alterados_excepciones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.labs_alterados_excepciones', '{version}');
-- En vivo (0690/0701): ponerla o deshacerla cambia el estado del paciente en las demás pantallas.
create trigger en_vivo after insert or update on public.labs_alterados_excepciones
  for each row execute function app.en_vivo_avisar('estancia_id');
do $$
declare
  d text := pg_get_functiondef('app.en_vivo_version()'::regprocedure);
  viejo text := $v$    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.protocolo_excepciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),$v$;
begin
  if (length(d) - length(replace(d, viejo, ''))) / length(viejo) <> 1 then
    raise exception '0960: app.en_vivo_version cambió; revisa la huella';
  end if;
  execute replace(d, viejo, viejo || $v$
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.labs_alterados_excepciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),$v$);
end $$;

-- La excepción vigente de la estancia. Lectura: la estancia ya llegó leída con RLS (como 0641);
-- busca dentro de su servicio.
create or replace function app.labs_excepcion_vigente(e public.estancias) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x public.labs_alterados_excepciones;
begin
  select * into x from public.labs_alterados_excepciones p
   where p.estancia_id = e.id and p.servicio_id = e.servicio_id
     and p.deshecha_en is null and p.terminada_en is null;
  if x.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'origen', 'excepcion', 'id', x.id, 'motivo', x.motivo,
    'motivo_texto', app.motivo_sin_protocolo_texto(x.motivo), 'nota', x.nota, 'en', x.puesta_en,
    'por', (select p.nombre_completo from public.personal p where p.id = x.puesta_por and p.servicio_id = e.servicio_id),
    'puede_deshacer', x.puesta_por = app.personal_actual() or app.es_jefe(),
    'registrado', (select coalesce(jsonb_agg(jsonb_build_object('clave', v ->> 'clave', 'valor', v -> 'valor',
                                                                'texto', v ->> 'texto') order by o), '[]'::jsonb)
                     from jsonb_array_elements(x.valores) with ordinality y (v, o)),
    'claves', (select coalesce(jsonb_agg(v ->> 'clave'), '[]'::jsonb) from jsonb_array_elements(x.valores) v));
end $$;

-- Los graves de la estancia partidos en los que detienen (sin cubrir) y los que cubre la excepción
-- vigente: {sin_cubrir, cubiertos, excepcion}. Solo con protocolo (sin «Programar» no hay excepción).
create or replace function app.protocolo_graves_de(e public.estancias, p_semaforo jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  g jsonb := app.protocolo_graves(p_semaforo);
  ex jsonb;
begin
  if jsonb_array_length(g) = 0 then
    return jsonb_build_object('sin_cubrir', '[]'::jsonb, 'cubiertos', '[]'::jsonb, 'excepcion', null);
  end if;
  ex := case when e.requiere_protocolo then app.labs_excepcion_vigente(e) end;
  if ex is null then
    return jsonb_build_object('sin_cubrir', g, 'cubiertos', '[]'::jsonb, 'excepcion', null);
  end if;
  return jsonb_build_object(
    'sin_cubrir', (select coalesce(jsonb_agg(m order by o), '[]'::jsonb)
                     from jsonb_array_elements(g) with ordinality x (m, o)
                    where not (ex -> 'claves') ? (m ->> 'clave')),
    'cubiertos', (select coalesce(jsonb_agg(m order by o), '[]'::jsonb)
                    from jsonb_array_elements(g) with ordinality x (m, o)
                   where (ex -> 'claves') ? (m ->> 'clave')),
    'excepcion', ex - 'claves');
end $$;

-- ── 4. El juez y «Programar» ───────────────────────────────────────────────────
-- La de 0641 y, además, los graves: los sin cubrir detienen (primero, con su texto); los cubiertos
-- por «Programar de todos modos» van en `labs_alterados`. Contrato con Quirófano intacto.
create or replace function app.protocolo_juicio(e public.estancias, p_semaforo jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  d jsonb;
  faltan jsonb;
  ex jsonb;
  g jsonb;
begin
  if e.requiere_protocolo is false then
    -- Sin protocolo: no hay «Programar»; el estado lo fija «Sin protocolo» (en evolución, a mano).
    -- Si algo lo dejó en recién ingresado o listo, manda el semáforo sin sus avisos, como antes (los
    -- graves cuentan: no son aviso).
    return jsonb_build_object('listo', not exists (
                                select from jsonb_array_elements(coalesce(p_semaforo -> 'motivos', '[]'::jsonb)) m
                                 where not app.protocolo_es_aviso(m ->> 'clave')),
                              'requiere', false,
                              'motivos', app.protocolo_graves(p_semaforo) || app.protocolo_detalle(e, p_semaforo, '{}'),
                              'avisos', app.protocolo_avisos(p_semaforo));
  end if;
  d := app.protocolo_detalle(e, p_semaforo, app.protocolo_labs_abiertos(e));
  faltan := app.protocolo_faltas_de(d);
  ex := case when jsonb_array_length(faltan) > 0 then app.protocolo_excepcion_vigente(e) end;
  if ex is not null then
    -- Camino 2: lo que falta ya no detiene el paso; se dice aparte, con la misma lista.
    d := (select coalesce(jsonb_agg(m order by o), '[]'::jsonb)
            from jsonb_array_elements(d) with ordinality x (m, o) where m ->> 'clave' = 'estado');
  end if;
  -- 0960: Hb para transfundir y glucosa no operable detienen, primero (Ángel, 11 dic).
  g := app.protocolo_graves_de(e, p_semaforo);
  d := (g -> 'sin_cubrir') || d || app.protocolo_detenciones(e);
  return jsonb_build_object('listo', jsonb_array_length(d) = 0, 'requiere', true, 'motivos', d,
                            'avisos', app.protocolo_avisos(p_semaforo))
         || case when ex is not null
                 then jsonb_build_object('sin_protocolo_completo', ex || jsonb_build_object('faltan', faltan))
                 else '{}'::jsonb end
         || case when jsonb_array_length(g -> 'cubiertos') > 0
                 then jsonb_build_object('labs_alterados', (g -> 'excepcion') || jsonb_build_object('valores', g -> 'cubiertos'))
                 else '{}'::jsonb end;
end $$;
comment on function app.protocolo_juicio(public.estancias, jsonb) is
  'El juez del protocolo (0640, 0641, 0960): listo ⇔ sin motivos (Hb menor del corte hb_baja y glucosa no operable sin «Programar de todos modos», lo que falta, «no apto», grave, laboratorios por recabar, lo que detiene a «Programar»). Las demás analíticas fuera de rango van en avisos. Con el camino 2, lo que falta va en sin_protocolo_completo; con «Programar de todos modos», los graves cubiertos van en labs_alterados.';

-- «Programar» (su condición) con la misma regla: estado y «Programar» no se separan.
create or replace function app.protocolo_de(e public.estancias, p_semaforo jsonb, p_labs_abiertos text[])
returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  d jsonb := app.protocolo_detalle(e, p_semaforo, p_labs_abiertos);
begin
  -- Camino 2 (0641): con la excepción vigente, lo que falta no detiene a «Programar» (sí el estado).
  if e.requiere_protocolo and jsonb_array_length(app.protocolo_faltas_de(d)) > 0
     and app.protocolo_excepcion_vigente(e) is not null then
    d := (select coalesce(jsonb_agg(m order by o), '[]'::jsonb)
            from jsonb_array_elements(d) with ordinality x (m, o) where m ->> 'clave' = 'estado');
  end if;
  -- 0960: los graves sin «Programar de todos modos» también lo detienen.
  if e.requiere_protocolo then
    d := (app.protocolo_graves_de(e, p_semaforo) -> 'sin_cubrir') || d;
  end if;
  return jsonb_build_object(
    'cumple', jsonb_array_length(d) = 0,
    'motivos', coalesce((select jsonb_agg(x ->> 'texto' order by o) from jsonb_array_elements(d) with ordinality y (x, o)),
                        '[]'::jsonb));
end $$;

-- La excepción termina sola cuando ninguna de sus claves sigue grave (si después vuelve a salir,
-- el camino normal se detiene otra vez y hace falta otra).
create or replace function app.labs_excepcion_terminar(p_estancia uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  x public.labs_alterados_excepciones;
  g jsonb;
begin
  select * into e from public.estancias where id = p_estancia;
  if e.id is null then
    return;
  end if;
  select * into x from public.labs_alterados_excepciones p
   where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.deshecha_en is null and p.terminada_en is null;
  if x.id is null then
    return;
  end if;
  g := app.labs_graves(app.config_censo(e.servicio_id), app.censo_labs_vigentes(e.id));
  if not exists (select from jsonb_array_elements(g) m, jsonb_array_elements(x.valores) v
                  where m ->> 'clave' = v ->> 'clave') then
    update public.labs_alterados_excepciones
       set terminada_en = now(), terminada_nota = 'Se corrigieron los laboratorios'
     where id = x.id;
  end if;
end $$;

do $$
declare
  d text := pg_get_functiondef('app.recalcular_estado(uuid)'::regprocedure);
  viejo text := $v$  perform app.protocolo_excepcion_terminar(e.id);$v$;
  nuevo text := $v$  perform app.protocolo_excepcion_terminar(e.id);
  -- 0960: «Programar de todos modos» termina solo cuando se corrigen los laboratorios.
  perform app.labs_excepcion_terminar(e.id);$v$;
begin
  if (length(d) - length(replace(d, viejo, ''))) / length(viejo) <> 1 then
    raise exception '0960: app.recalcular_estado cambió; revisa el parche';
  end if;
  execute replace(d, viejo, nuevo);
end $$;

-- ── Escritura ──────────────────────────────────────────────────────────────────
-- «Programar de todos modos»: jefe y médicos de base (los de 0641), motivo obligatorio de un toque.
-- Si además le falta protocolo, pone también la marca de 0641 con el mismo motivo (una decisión).
create or replace function app.fn_programar_con_labs_alterados(p_estancia uuid, p_motivo text, p_nota text default null,
                                                               p_clave_idempotencia uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_quien uuid := app.personal_actual();
  e public.estancias;
  x public.labs_alterados_excepciones;
  g jsonb;
  faltan jsonb;
  nota text := nullif(trim(coalesce(p_nota, '')), '');
  v_protocolo boolean := false;
begin
  if not app.es_jefe() and not exists (select from public.personal p
                                        where p.id = v_quien and p.servicio_id = v_servicio
                                          and p.tipo in ('medico_base', 'jefe')) then
    raise exception 'Solo el jefe y los médicos de base programan con laboratorios alterados'
      using errcode = '42501', hint = 'solo_jefe_o_base';
  end if;
  if p_clave_idempotencia is not null then
    select * into x from public.labs_alterados_excepciones
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
    if x.id is not null then
      return jsonb_build_object('excepcion_id', x.id, 'repetido', true, 'valores', x.valores,
                                'estado', (select estado from public.estancias where id = x.estancia_id and servicio_id = v_servicio));
    end if;
  end if;
  if p_motivo is null or p_motivo not in ('urgencia', 'indicacion', 'sin_especialista', 'otro') then
    raise exception 'Elige el motivo' using errcode = '22023', hint = 'motivo';
  end if;
  if p_motivo = 'otro' and nota is null then
    raise exception 'Escribe el motivo' using errcode = '22023', hint = 'motivo';
  end if;
  if length(coalesce(nota, '')) > 300 then
    raise exception 'El motivo es muy largo (300 letras como máximo)' using errcode = '22023';
  end if;
  select * into e from public.estancias
   where id = p_estancia and servicio_id = v_servicio and egreso_en is null and invalidada_en is null
   for update;
  if e.id is null then
    raise exception 'No está en el censo de este servicio' using errcode = '42501';
  end if;
  if not e.requiere_protocolo or e.estado not in ('recien_ingresado', 'listo_para_programar') then
    raise exception 'Solo para quien está en «Completar protocolo»' using errcode = '22023';
  end if;
  if exists (select from public.labs_alterados_excepciones p
              where p.estancia_id = e.id and p.servicio_id = v_servicio
                and p.deshecha_en is null and p.terminada_en is null) then
    raise exception 'Ya está marcado «Programar con laboratorios alterados»' using errcode = '22023';
  end if;
  g := app.labs_graves(app.config_censo(v_servicio), app.censo_labs_vigentes(e.id));
  if jsonb_array_length(g) = 0 then
    raise exception 'No tiene laboratorios alterados que lo detengan' using errcode = '22023';
  end if;
  -- Le falta además protocolo: la misma decisión pone la marca de 0641 (si no la tiene ya).
  faltan := app.protocolo_faltas_de(app.protocolo_detalle(e, app.semaforo_prequirurgico(e),
                                                          app.protocolo_labs_abiertos(e)));
  if jsonb_array_length(faltan) > 0 and app.protocolo_excepcion_vigente(e) is null then
    perform app.fn_programar_sin_protocolo(e.id, p_motivo, nota, p_clave_idempotencia);
    v_protocolo := true;
  end if;
  insert into public.labs_alterados_excepciones (unidad_id, servicio_id, estancia_id, motivo, nota, valores, puesta_por,
                                                 clave_idempotencia)
  values (e.unidad_id, v_servicio, e.id, p_motivo, nota,
          (select jsonb_agg(m - 'nivel' order by o) from jsonb_array_elements(g) with ordinality y (m, o)),
          v_quien, p_clave_idempotencia)
  returning * into x;
  return jsonb_build_object('excepcion_id', x.id, 'repetido', false, 'valores', x.valores,
                            'sin_protocolo', v_protocolo, 'estado', app.recalcular_estado(e.id));
end $$;

create or replace function app.fn_deshacer_labs_alterados(p_excepcion uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  x public.labs_alterados_excepciones;
begin
  select * into x from public.labs_alterados_excepciones
   where id = p_excepcion and servicio_id = v_servicio for update;
  if x.id is null then
    raise exception 'No existe en este servicio' using errcode = '42501';
  end if;
  if x.puesta_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien la puso o el jefe la deshace' using errcode = '42501';
  end if;
  if x.deshecha_en is not null or x.terminada_en is not null then
    return jsonb_build_object('excepcion_id', x.id, 'repetido', true,
                              'estado', (select estado from public.estancias where id = x.estancia_id and servicio_id = v_servicio));
  end if;
  update public.labs_alterados_excepciones set deshecha_en = now(), deshecha_por = app.personal_actual()
   where id = x.id;
  return jsonb_build_object('excepcion_id', x.id, 'repetido', false, 'estado', app.recalcular_estado(x.estancia_id));
end $$;

-- ── 5. El dato para Quirófano y para el letrero rojo ───────────────────────────
-- Con la estancia ya leída (RLS o servicio de la sesión).
create or replace function app.labs_alterados_con(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'alterado', jsonb_array_length(g) > 0,
    'motivos', coalesce((select jsonb_agg(jsonb_build_object('clave', m ->> 'clave', 'texto', m ->> 'texto') order by o)
                           from jsonb_array_elements(g) with ordinality x (m, o)), '[]'::jsonb),
    'desde', (select to_jsonb(min((m ->> 'tomado_en')::timestamptz)) from jsonb_array_elements(g) m))
    from (select app.labs_graves(app.config_censo(e.servicio_id), app.censo_labs_vigentes(e.id)) as g) s
$$;

-- Para Quirófano (solo lectura): {alterado, motivos:[{clave, texto}], desde}. El servicio sale de la
-- sesión; una estancia de otra unidad o servicio da «sin alteración» (nada de ella).
create or replace function app.labs_alterados_de(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  e public.estancias;
begin
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio;
  if v_servicio is null or e.id is null then
    return jsonb_build_object('alterado', false, 'motivos', '[]'::jsonb, 'desde', null);
  end if;
  return app.labs_alterados_con(e);
end $$;
comment on function app.labs_alterados_de(uuid) is
  '0960 (Ángel, 11 dic): ¿la estancia tiene Hb menor del corte hb_baja o glucosa no operable vigentes? {alterado, motivos:[{clave, texto}], desde}. Servicio de la sesión; de otra unidad no devuelve nada.';

-- El renglón del censo: el programado lleva su letrero (los demás ya lo dicen en su estado).
do $$
declare
  d text := pg_get_functiondef('app.censo_filas(uuid[])'::regprocedure);
  viejo text := $v$'labs_ultimos', app.labs_ultimos(e.id),$v$;
begin
  if (length(d) - length(replace(d, viejo, ''))) / length(viejo) <> 1 then
    raise exception '0960: app.censo_filas cambió; revisa el parche de labs_alterados';
  end if;
  execute replace(d, viejo, viejo || $v$
    'labs_alterados', case when e.estado = 'programado' then app.labs_alterados_con(e) end,$v$);
end $$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  -- Lecturas que usan el estado, el semáforo y la lectura del censo (como 0640/0641).
  foreach f in array array['app.num_corto(numeric)',
                           'app.labs_graves(jsonb, jsonb)',
                           'app.labs_graves_motivos(jsonb, jsonb)',
                           'app.protocolo_es_grave(text)',
                           'app.protocolo_graves(jsonb)',
                           'app.labs_excepcion_vigente(public.estancias)',
                           'app.protocolo_graves_de(public.estancias, jsonb)',
                           'app.labs_alterados_con(public.estancias)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach f in array array['app.fn_programar_con_labs_alterados(uuid, text, text, uuid)',
                           'app.fn_deshacer_labs_alterados(uuid)',
                           'app.labs_alterados_de(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  execute 'revoke all on function app.labs_excepcion_terminar(uuid) from public, anon, authenticated, service_role';
end $$;
