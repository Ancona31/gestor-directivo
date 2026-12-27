-- Pedido 98 · Lo que pide quien valora y el laboratorio escrito a mano se guardan como laboratorio
-- (pedido 98; Ángel, 26 dic: «Sí, propuesta 3»: docs/especificacion/origen/labs-por-pendiente-y-listo.md).
--
-- Una glucosa de 260 pedida al aceptar la VPO se cerraba con texto: nunca llegaba a Laboratorios, no detenía al
-- paciente y el jefe lo programaba sin aviso. Cambia lo del 6 dic («no entra a la pestaña de laboratorios»).
--
--  · Al nacer, TODO «Laboratorio» (lab_especial) sabe qué pide: lo que se reconoce con seguridad va a
--    `datos.estudios` y lo demás a `datos.raro` (separado por comas). Si salió del texto y no de los botones, lleva
--    `datos.del_texto`. Los que ya estaban abiertos se completan aquí igual; lo cerrado no se toca.
--  · Un estudio sin renglón propio (proBNP) se captura por la misma app.fn_capturar_bateria: entra a
--    public.laboratorios_personalizados, queda anotado en `datos.raro_capturados` ({lo pedido: [{nombre, valor, unidad,
--    laboratorio_id, en}]}) y cierra su pendiente en el mismo guardado. Cada renglón puede decir a qué parte de lo
--    pedido contesta (`de`): lo dudoso lo contesta la persona, no se adivina.
--  · Ya no se cierra solo con texto. Con pura foto sí (lo del texto), y la nota dice que no cuenta para los avisos.
--    Lo marcado con botón sigue pidiendo su número (Ángel, 11 dic).
--  · «Deshacer» regresa también los estudios sin renglón propio.
--
-- Varias unidades: sin tablas nuevas. Todo sale de app.fn_capturar_bateria y app.fn_deshacer_bateria, que toman el
-- servicio de la sesión; cada búsqueda filtra por la estancia y su servicio.

-- ── Reconocer lo pedido ────────────────────────────────────────────────────────
-- Espejo: src/lib/dominio/censo/estudios-pendiente.ts (estudioSeguro, piezasDelPedido, estudiosDePieza).
create function app.estudio_de_nombre(p text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case
    when n in ('hb', 'hgb', 'hemoglobina', 'hemoglobina serica', 'bh', 'biometria', 'biometria hematica',
               'biometria hematica completa', 'citometria hematica') then 'hb'
    when n in ('tp', 'tiempo de protrombina', 'protrombina') then 'tp'
    when n in ('plaquetas', 'plt') then 'plaquetas'
    when n in ('glucosa', 'glucosa central', 'glucosa serica', 'glucemia', 'glicemia', 'glucemia central') then 'glucosa'
    when n in ('tsh', 'hormona estimulante de tiroides', 'perfil tiroideo') then 'tsh'
    -- «Proteína C» también es de coagulación: se pregunta.
    when n = 'proteina c' then null
    else app.lab_clave_de_nombre(n) end
    from (select app.lab_nombre_normal(p)) x (n)
$$;

-- Sin las palabras que acompañan («nueva», «tomar», «de control», «urgente»).
create function app.lab_sin_relleno(p text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select nullif(regexp_replace(trim(regexp_replace(regexp_replace(coalesce(app.lab_nombre_normal(p), ''),
    '\m(nueva|nuevo|otra|otro|control|tomar|toma|pedir|solicitar|repetir|hoy|manana|urgente|en|ayunas|ayuno|labs|laboratorio|laboratorios)\M',
    ' ', 'g'), '\s+', ' ', 'g')), '^((de|del|la|el)( |$))+|( (de|del|la|el))+$', '', 'g'), '')
$$;

-- Las partes de lo escrito: «proBNP, ferritina; sodio». La coma entre números no separa («1,25»).
create function app.lab_piezas(p text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(t order by o), '{}')
    from (select distinct on (lower(t)) t, o
            from (select trim(regexp_replace(x, '\s+', ' ', 'g')) as t, o
                    from regexp_split_to_table(regexp_replace(coalesce(p, ''), '^\s*(labs?|laboratorios?)\s*:', '', 'i'),
                                               ',(?![0-9])|;|·|\n') with ordinality r (x, o)) y
           where t <> '' order by lower(t), o) z
$$;

-- Los estudios con renglón de una parte, solo si TODA ella son estudios con renglón; si no, vacío.
create function app.estudios_de_pieza(p text) returns text[]
language plpgsql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
declare
  n text := app.lab_sin_relleno(p);
  t text;
  k text;
  r text[] := '{}';
begin
  if n in ('quimica sanguinea', 'qs') then
    return '{glucosa,creatinina}';
  elsif n in ('tiempos de coagulacion', 'tiempos') then
    return '{tp,ttpa}';
  end if;
  foreach t in array regexp_split_to_array(lower(coalesce(p, '')), '\s+[ye]\s+|/|\+') loop
    t := app.lab_sin_relleno(t);
    continue when t is null;
    k := app.estudio_de_nombre(t);
    if k is null then
      return '{}';
    end if;
    r := r || k;
  end loop;
  return r;
end $$;

-- Los datos de un «Laboratorio» con lo que pide: `estudios` y `raro`. Lo marcado con botón no cambia.
create function app.lab_pedido_completo(p_datos jsonb, p_descripcion text) returns jsonb
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v_marcado constant boolean := p_datos ? 'estudios' and not p_datos ? 'del_texto';
  v_estudios text[] := '{}';
  v_raros text[] := '{}';
  v_de text[];
  v_partes text[];
  t text;
begin
  if v_marcado then
    if not p_datos ? 'raro' then
      return p_datos;
    end if;
    v_estudios := array(select jsonb_array_elements_text(p_datos -> 'estudios'));
  end if;
  foreach t in array app.lab_piezas(case when v_marcado then p_datos ->> 'raro' else p_descripcion end) loop
    v_de := app.estudios_de_pieza(t);
    if v_de = '{}' then
      -- «glucosa y HbA1c»: lo seguro a su renglón y lo demás aparte. Sin nada seguro («factor V y VIII») no se parte.
      v_partes := regexp_split_to_array(t, '\s+[ye]\s+|\s*\+\s*', 'i');
      if exists (select from unnest(v_partes) x where app.estudios_de_pieza(x) <> '{}') then
        select v_estudios || coalesce(array_agg(k) filter (where k is not null), '{}') into v_estudios
          from unnest(v_partes) x cross join lateral unnest(app.estudios_de_pieza(x)) k;
        v_raros := v_raros || array(select x from unnest(v_partes) with ordinality y (x, o)
                                     where app.estudios_de_pieza(x) = '{}' and app.lab_sin_relleno(x) is not null order by o);
      else
        v_raros := v_raros || t;
      end if;
    else
      v_estudios := v_estudios || v_de;
    end if;
  end loop;
  return (p_datos - 'estudios' - 'raro' - 'del_texto')
      || case when v_estudios <> '{}' then jsonb_build_object('estudios',
           (select jsonb_agg(k order by array_position(app.estudios_de_pendiente(), k))
              from (select distinct unnest(v_estudios)) x (k))) else '{}' end
      || case when v_raros <> '{}' then jsonb_build_object('raro', array_to_string(v_raros, ', ')) else '{}' end
      || case when v_marcado then '{}' else '{"del_texto": true}'::jsonb end;
end $$;

-- Va después de datos_pedido (que valida lo que mandó la persona) y antes de solicitud_sigue. Sin condición: también lo que
-- vuelve con el regreso de un egreso.
create function app.lab_especial_que_pide() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  -- Lo ya capturado va con el nombre que se pidió: al reabrir no se vuelve a repartir.
  if jsonb_typeof(new.datos) = 'object' and not new.datos ? 'raro_capturados' then
    new.datos := app.lab_pedido_completo(new.datos, new.descripcion);
  end if;
  return new;
end $$;
create trigger lab_especial_que_pide before insert on public.pendientes
  for each row when (new.tipo = 'lab_especial') execute function app.lab_especial_que_pide();

-- ── Lo que falta y lo que ya está ──────────────────────────────────────────────
create function app.raros_faltantes(p_datos jsonb) returns text[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(t order by o), '{}')
    from unnest(app.lab_piezas(p_datos ->> 'raro')) with ordinality x (t, o)
   where not coalesce(p_datos -> 'raro_capturados', '{}'::jsonb) ? t
$$;

create function app.lab_especial_completo(p_datos jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select (p_datos ? 'estudios' or p_datos ? 'raro')
     and app.estudios_faltantes(p_datos) = '{}' and app.raros_faltantes(p_datos) = '{}'
$$;

-- «glucosa 260 mg/dL · proBNP 1450 pg/mL»: la nota de cierre.
create function app.lab_especial_resumen(p_datos jsonb) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select nullif(concat_ws(' · ', app.estudios_resumen(p_datos),
    (select string_agg(concat_ws(' ', v ->> 'nombre', v ->> 'valor', v ->> 'unidad'), ' · ' order by t.o, r.n)
       from unnest(app.lab_piezas(p_datos ->> 'raro')) with ordinality t (t, o)
      cross join lateral jsonb_array_elements(coalesce(p_datos -> 'raro_capturados' -> t.t, '[]')) with ordinality r (v, n))), '')
$$;

-- El mismo estudio con otro nombre («NT-proBNP», «hemoglobina glicosilada») y lo que trae un paquete.
create function app.lab_canonico(p text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case
    when n in ('probnp', 'pro bnp', 'nt probnp', 'nt pro bnp', 'ntprobnp') then 'probnp'
    when n in ('hba1c', 'hemoglobina glucosilada', 'hemoglobina glicosilada', 'hemoglobina glicada', 'hb glucosilada',
               'hb glicosilada', 'hb a1c', 'hemoglobina a1c') then 'hba1c'
    when n in ('na', 'sodio', 'sodio serico') then 'sodio'
    when n in ('k', 'potasio', 'potasio serico') then 'potasio'
    when n in ('cl', 'cloro', 'cloro serico') then 'cloro'
    when n in ('electrolitos', 'electrolitos sericos') then 'electrolitos'
    when n in ('enzimas cardiacas', 'enzimas') then 'enzimas cardiacas'
    when n in ('ck mb', 'cpk mb', 'ckmb') then 'ck mb'
    else n end
    from (select app.lab_sin_relleno(p)) x (n)
$$;

create function app.lab_responde_a(p_nombre text, p_pedido text) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(n = q
      or q = 'electrolitos' and n in ('sodio', 'potasio', 'cloro', 'calcio', 'magnesio', 'fosforo')
      or q = 'enzimas cardiacas' and (n like 'troponina%' or n in ('ck mb', 'cpk', 'ck', 'mioglobina')), false)
    from (select app.lab_canonico(p_nombre), app.lab_canonico(p_pedido)) x (n, q)
$$;

-- Después de guardar una toma: cada «Laboratorio» abierto anota los estudios sin renglón que esa toma le contesta y, con
-- todo, se cierra. Cuenta lo capturado desde él (con lo que cada renglón dijo contestar) y, por su nombre, cualquier toma
-- tomada después de que se pidió, como los estudios con renglón (0962).
create function app.lab_especial_con_otros(b public.baterias_laboratorio, p_pendiente uuid, p_de jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.pendientes;
  t text;
  cap jsonb;
  v jsonb;
begin
  for p in select * from public.pendientes x
            where x.estancia_id = b.estancia_id and x.servicio_id = b.servicio_id and x.tipo = 'lab_especial'
              and x.estado = 'abierto' and x.datos ? 'raro' and (x.id = p_pendiente or b.tomado_en >= x.creado_en)
            order by x.creado_en, x.id for update loop
    cap := '{}'::jsonb;
    foreach t in array app.raros_faltantes(p.datos) loop
      select jsonb_agg(y.j order by y.n) into v from (
        select l.secuencia as n, jsonb_build_object('nombre', l.nombre, 'valor', l.valor, 'unidad', l.unidad,
                                                    'laboratorio_id', l.id, 'en', l.tomado_en) as j
          from public.laboratorios_personalizados l
         where l.bateria_id = b.id and l.servicio_id = b.servicio_id and l.anulado_en is null
           and case when p.id = p_pendiente and p_de ? l.id::text then p_de ->> l.id::text = t
                    else app.lab_responde_a(l.nombre, t) end
        union all
        -- La persona dijo que lo pedido era un estudio con renglón («Hb pre»: es la Hb).
        select -1, jsonb_build_object('nombre', app.estudio_etiqueta(f.key), 'valor', app.num_corto(app.estudio_valor(l, f.key)),
                 'unidad', case f.key when 'hb' then 'g/dL' when 'glucosa' then 'mg/dL' end, 'laboratorio_id', l.id, 'en', l.tomado_en)
          from public.laboratorios l
          join jsonb_each_text(coalesce(p_de -> 'fijos', '{}'::jsonb)) f on f.value = t and app.estudio_valor(l, f.key) is not null
         where p.id = p_pendiente and l.bateria_id = b.id and l.servicio_id = b.servicio_id and l.anulado_en is null) y;
      if v is not null then
        cap := cap || jsonb_build_object(t, v);
      end if;
    end loop;
    continue when cap = '{}'::jsonb;
    p.datos := p.datos || jsonb_build_object('raro_capturados', coalesce(p.datos -> 'raro_capturados', '{}'::jsonb) || cap);
    if app.lab_especial_completo(p.datos) then
      update public.pendientes
         set datos = p.datos, estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'hecho', cierre_nota = left(app.lab_especial_resumen(p.datos), 300)
       where id = p.id and servicio_id = b.servicio_id;
    else
      update public.pendientes set datos = p.datos where id = p.id and servicio_id = b.servicio_id;
    end if;
  end loop;
end $$;

-- Los estudios con renglón: la de 0962; con estudio sin renglón, también se cierra si ese ya estaba.
create or replace function app.lab_especial_progreso() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.pendientes;
  k text;
  v numeric;
  cap jsonb;
  de_pendiente text := nullif(current_setting('argus.lab_de_pendiente', true), '');
begin
  if new.anulado_en is not null then
    return null;
  end if;
  for p in select * from public.pendientes x
            where x.estancia_id = new.estancia_id and x.servicio_id = new.servicio_id
              and x.tipo = 'lab_especial' and x.estado = 'abierto' and x.datos ? 'estudios'
              and (x.id::text = de_pendiente or new.tomado_en >= x.creado_en)
            order by x.creado_en, x.id
            for update loop
    cap := coalesce(p.datos -> 'capturados', '{}'::jsonb);
    foreach k in array app.estudios_faltantes(p.datos) loop
      v := app.estudio_valor(new, k);
      continue when v is null;
      cap := cap || jsonb_build_object(k, jsonb_build_object('valor', v, 'laboratorio_id', new.id, 'en', new.tomado_en));
    end loop;
    continue when cap = coalesce(p.datos -> 'capturados', '{}'::jsonb);
    p.datos := p.datos || jsonb_build_object('capturados', cap);
    if app.lab_especial_completo(p.datos) then
      update public.pendientes
         set datos = p.datos, estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'hecho', cierre_nota = left(app.lab_especial_resumen(p.datos), 300)
       where id = p.id and servicio_id = new.servicio_id;
    else
      update public.pendientes set datos = p.datos where id = p.id and servicio_id = new.servicio_id;
    end if;
  end loop;
  return null;
end $$;

-- ── El cierre a mano ───────────────────────────────────────────────────────────
create or replace function app.lab_especial_pide_resultado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_faltan text[] := app.estudios_faltantes(new.datos);
  -- 1315: el egreso se reconoce por su marca (0670), no por el texto de la nota.
  v_egreso constant boolean := current_setting('argus.cierre_al_egreso', true)
    is not distinct from new.estancia_id::text || '@' || statement_timestamp()::text;
begin
  if coalesce(new.cierre_decision, 'hecho') <> 'hecho' or v_egreso then
    return new;
  end if;
  if app.lab_especial_completo(new.datos) then
    new.cierre_nota := coalesce(nullif(trim(new.cierre_nota), ''), left(app.lab_especial_resumen(new.datos), 300));
    return new;
  end if;
  -- Lo marcado con botón pide su número, con foto o sin ella (Ángel, 11 dic).
  if v_faltan <> '{}' and not new.datos ? 'del_texto' then
    raise exception 'Falta capturar: %', (select string_agg(app.estudio_etiqueta(k), ', ') from unnest(v_faltan) k)
      using errcode = 'P0001', hint = 'faltan_estudios';
  end if;
  if not exists (select from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                  where j.pendiente_id = new.id and j.servicio_id = new.servicio_id
                    and j.estancia_id = new.estancia_id
                    and a.subido_en is not null and a.anulado_en is null) then
    raise exception 'Captura el resultado con el día de la toma, o toma foto del reporte'
      using errcode = 'P0001', hint = 'falta_resultado';
  end if;
  new.cierre_nota := left(concat_ws(' · ', app.lab_especial_resumen(new.datos), nullif(trim(new.cierre_nota), '')), 240);
  new.cierre_nota := concat_ws(' · ', nullif(new.cierre_nota, ''), 'Solo foto: no cuenta para los avisos');
  return new;
end $$;

-- Lo que le falta, con sus nombres (la captura y los laboratorios abiertos).
do $$
declare
  c record;
  d text;
begin
  for c in select * from (values
    ('app.lab_pendiente_falta(public.estancias, public.pendientes)',
     $v$  if p.tipo = 'lab_especial' and p.datos ? 'estudios' then
    f := array(select app.estudio_etiqueta(x) from unnest(app.estudios_faltantes(p.datos)) x);
    if p.datos ? 'raro' then
      f := f || (p.datos ->> 'raro');
    end if;
    return f;$v$,
     $n$  if p.tipo = 'lab_especial' then
    return array(select app.estudio_etiqueta(x) from unnest(app.estudios_faltantes(p.datos)) x)
           || app.raros_faltantes(p.datos);$n$),
    ('app.labs_abiertos(public.estancias, uuid)',
     $v$          or (p.tipo = 'lab_especial' and p.datos ? 'estudios'))$v$,
     $n$          or p.tipo = 'lab_especial')$n$),
    -- La foto que se pidió se espera también cuando lo capturado no tiene renglón propio.
    ('app.exige_su_foto()',
     $v$       or new.datos -> 'capturados' is distinct from old.datos -> 'capturados' then$v$,
     $n$       or new.datos -> 'capturados' is distinct from old.datos -> 'capturados'
       or new.datos -> 'raro_capturados' is distinct from old.datos -> 'raro_capturados' then$n$),
    -- El pedido: lo que salió del texto se vuelve a sacar de él, y lo capturado lo anota la base.
    ('app.pendiente_datos_pedido()',
     $v$  if new.datos ? 'estudios' or new.datos ? 'raro' then
    if new.tipo$v$,
     $n$  if new.datos ? 'raro_capturados'
     and not exists (select from public.pendientes x
                      where x.id = new.anterior_id and x.servicio_id = new.servicio_id and x.tipo = new.tipo
                        and x.datos -> 'raro_capturados' = new.datos -> 'raro_capturados'
                        and x.datos -> 'raro' = new.datos -> 'raro') then
    raise exception 'Lo capturado lo anota la base' using errcode = '22023';
  end if;
  if new.datos ? 'del_texto' then
    if new.tipo <> 'lab_especial' or new.anterior_id is null then
      raise exception 'Lo que pide su texto lo anota la base' using errcode = '22023';
    end if;
  elsif new.datos ? 'estudios' or new.datos ? 'raro' then
    if new.tipo$n$),
    -- Un número escrito a mano con el nombre de un estudio con renglón va en su renglón: ahí sí cuenta.
    ('app.lab_otro_nuevo_valido(text, text)',
     $v$  if app.lab_clave_de_nombre(p_nombre) is not null$v$,
     $n$  if coalesce(app.estudio_de_nombre(p_nombre), app.lab_clave_de_nombre(p_nombre)) is not null$n$),
    -- «Deshacer»: también lo capturado sin renglón propio.
    ('app.pendiente_usa_captura(public.pendientes, timestamptz, text[])',
     $v$                  where k.value ->> 'laboratorio_id' = any (p_labs))$v$,
     $n$                  where k.value ->> 'laboratorio_id' = any (p_labs))
      or exists (select from jsonb_each(coalesce(p.datos -> 'raro_capturados', '{}')) k
                  cross join lateral jsonb_array_elements(k.value) x
                  where x ->> 'laboratorio_id' = any (p_labs))$n$),
    ('app.fn_deshacer_bateria(uuid)',
     $v$    from public.laboratorios l where l.bateria_id = b.id and l.servicio_id = v_servicio;
$v$,
     $n$    from (select y.id from public.laboratorios y where y.bateria_id = b.id and y.servicio_id = v_servicio
          union all
          select y.id from public.laboratorios_personalizados y where y.bateria_id = b.id and y.servicio_id = v_servicio) l;
$n$),
    ('app.fn_deshacer_bateria(uuid)',
     $v$  -- «Corregir …»: se retira el que nació con esos números y vuelve$v$,
     $n$  update public.pendientes y
     set datos = (y.datos - 'raro_capturados')
                 || case when q.quedan <> '{}' then jsonb_build_object('raro_capturados', q.quedan) else '{}' end
    from (select z.id, coalesce(jsonb_object_agg(k.key, k.value) filter (where not exists (
                   select from jsonb_array_elements(k.value) w where w ->> 'laboratorio_id' = any (v_labs))), '{}') as quedan
            from public.pendientes z cross join lateral jsonb_each(z.datos -> 'raro_capturados') k
           where z.servicio_id = v_servicio and z.estancia_id = b.estancia_id and z.estado = 'abierto'
           group by z.id) q
   where y.id = q.id and y.servicio_id = v_servicio and y.datos -> 'raro_capturados' is distinct from q.quedan;
  -- «Corregir …»: se retira el que nació con esos números y vuelve$n$),
    -- La captura: cualquier «Laboratorio», y a qué parte de lo pedido contesta cada renglón.
    ('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)',
     $v$            or (v_p.tipo = 'lab_especial' and v_p.datos ? 'estudios')) then$v$,
     $n$            or v_p.tipo = 'lab_especial') then$n$),
    ('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)',
     $v$  f jsonb := coalesce(p_fijos, '{}'::jsonb);$v$,
     $n$  f jsonb := case when jsonb_typeof(p_fijos) = 'object' then p_fijos - 'de' else coalesce(p_fijos, '{}'::jsonb) end;
  -- pedido 98: a qué parte de lo pedido contesta cada renglón ({"fijos": {"hb": "Hb pre"}, <id del otro>: "…"}).
  v_de jsonb := jsonb_build_object('fijos', coalesce(p_fijos -> 'de', '{}'::jsonb));$n$),
    ('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)',
     $v$  if exists (select from jsonb_object_keys(f) k$v$,
     $n$  if jsonb_typeof(v_de -> 'fijos') <> 'object'
     or exists (select from (select value as t from jsonb_each_text(v_de -> 'fijos')
                             union all select x.value ->> 'de' from jsonb_array_elements(o) x where jsonb_typeof(x.value) = 'object') y
                 where y.t is not null and (v_p.tipo is distinct from 'lab_especial'
                                            or y.t <> all (app.lab_piezas(v_p.datos ->> 'raro')))) then
    raise exception 'Ese resultado no es de lo que se pidió: vuelve a abrir el pendiente' using errcode = '22023';
  end if;
  if exists (select from jsonb_object_keys(f) k$n$),
    ('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)',
     $v$    v_ids := v_ids || to_jsonb(lp.id);
  end loop;$v$,
     $n$    v_ids := v_ids || to_jsonb(lp.id);
    if x ->> 'de' is not null then
      v_de := v_de || jsonb_build_object(lp.id::text, x ->> 'de');
    end if;
  end loop;
  perform app.lab_especial_con_otros(b, v_p.id, v_de);$n$),
    ('app.fn_agregar_laboratorio(uuid, text, text, text, timestamptz, uuid)',
     $v$  returning * into l;
  return l;$v$,
     $n$  returning * into l;
  perform app.lab_especial_con_otros(b, null, '{}');
  return l;$n$),
    -- La revaloración lleva los resultados que pidió, no solo «se cumplió».
    ('app.hilos_nodos(uuid[])',
     $v$                   'decision', app.hilo_decision_json(m),$v$,
     $n$                   'decision', app.hilo_decision_json(m),
                   'resultados', coalesce((
                     select jsonb_agg(z.t order by z.en, z.id)
                       from (select distinct x.id, x.cerrado_en as en, app.lab_especial_resumen(x.datos) as t
                               from app.hilo_descendientes(m.id) d
                               join public.pendientes x on x.id = d.hijo_id and x.servicio_id = v_servicio
                              where x.tipo = 'lab_especial' and x.estado = 'resuelto') z
                      where z.t is not null), '[]'::jsonb),$n$)
  ) x (f, viejo, nuevo) loop
    d := pg_get_functiondef(c.f::regprocedure);
    if (length(d) - length(replace(d, c.viejo, ''))) / length(c.viejo) <> 1 then
      raise exception 'pedido 98: % cambió; revisa el resultado del valorador', c.f;
    end if;
    execute replace(d, c.viejo, c.nuevo);
  end loop;
end $$;

-- ── Los que ya estaban abiertos ────────────────────────────────────────────────
-- Solo aprenden qué piden; lo cerrado se queda como está.
update public.pendientes
   set datos = app.lab_pedido_completo(datos, descripcion)
 where tipo = 'lab_especial' and estado = 'abierto'
   and datos is distinct from app.lab_pedido_completo(datos, descripcion);

-- ── Privilegios ────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.estudio_de_nombre(text)', 'app.lab_sin_relleno(text)', 'app.lab_piezas(text)',
                           'app.estudios_de_pieza(text)', 'app.lab_pedido_completo(jsonb, text)', 'app.raros_faltantes(jsonb)',
                           'app.lab_especial_completo(jsonb)', 'app.lab_especial_resumen(jsonb)', 'app.lab_canonico(text)',
                           'app.lab_responde_a(text, text)', 'app.lab_especial_que_pide()',
                           'app.lab_especial_con_otros(public.baterias_laboratorio, uuid, jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
