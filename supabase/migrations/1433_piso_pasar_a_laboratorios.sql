-- Pedido 98, segunda parte · «Pasar a laboratorios»: lo que ya se había cerrado como texto
-- (Ángel, 26 dic: «Sí, propuesta 3»: docs/especificacion/origen/labs-por-pendiente-y-listo.md).
--
-- Lo cerrado con texto o con pura foto se ve donde se buscan los laboratorios y dice que no cuenta para los avisos. Nada se
-- convierte solo ni en masa: una persona revisa estudio, número, unidad y día de la toma, y entonces entra por
-- app.fn_capturar_bateria, con los mismos efectos que uno nuevo.
--
--  · El pendiente cerrado no se toca. `laboratorios_del_texto` dice de qué parte del texto, y de cuál de las veces que se anotó
--    (`anotado_en`), salió cada laboratorio; lo mismo anotado dos días son dos resultados. Una parte
--    está pasada mientras ese laboratorio valga. Por eso «Deshacer» (app.fn_deshacer_bateria) o anularlo la regresa sola.
--  · Dos personas a la vez: la estancia se toma con candado y a la segunda se le dice quién la pasó.
--  · La misma clave (1308): con los mismos datos no repite; con otros se rechaza; y si lo que guardó ya se deshizo, se anuló o se
--    corrigió, lo dice en vez de contestar que ya está.
--  · Egresados: se ve, no se pasa (app.censo_tomar_estancia lo rechaza).

alter table public.laboratorios add constraint laboratorios_id_servicio unique (id, servicio_id);
alter table public.laboratorios_personalizados add constraint laboratorios_personalizados_id_servicio unique (id, servicio_id);

create table public.laboratorios_del_texto (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  pendiente_id uuid not null,
  anotado_en timestamptz not null,
  parte text not null check (length(parte) between 1 and 300),
  laboratorio_id uuid,
  personalizado_id uuid,
  pasado_por uuid not null,
  creado_en timestamptz not null default now(),
  constraint laboratorios_del_texto_uno check (num_nonnulls(laboratorio_id, personalizado_id) = 1),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (pendiente_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (laboratorio_id, servicio_id) references public.laboratorios (id, servicio_id),
  foreign key (personalizado_id, servicio_id) references public.laboratorios_personalizados (id, servicio_id),
  foreign key (pasado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.laboratorios_del_texto is
  'De qué parte del texto de un «Laboratorio» ya cerrado salió cada laboratorio (pedido 98). Inmutable: cuenta mientras el laboratorio no esté anulado.';
create index laboratorios_del_texto_pendiente on public.laboratorios_del_texto (pendiente_id);
create index laboratorios_del_texto_laboratorio on public.laboratorios_del_texto (laboratorio_id) where laboratorio_id is not null;
create index laboratorios_del_texto_personalizado on public.laboratorios_del_texto (personalizado_id) where personalizado_id is not null;
create trigger inmutable before update or delete on public.laboratorios_del_texto
  for each row execute function app.impedir_cambios();
alter table public.laboratorios_del_texto enable row level security;
alter table public.laboratorios_del_texto force row level security;
revoke all on public.laboratorios_del_texto from public, anon, authenticated, service_role;
grant select on public.laboratorios_del_texto to authenticated;
create policy laboratorios_del_texto_leer on public.laboratorios_del_texto for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.laboratorios_del_texto');

-- Lo que escribió la persona al cerrar: sin el resumen de lo que ya era laboratorio ni las notas que pone la app.
create function app.lab_texto_de_cierre(p_datos jsonb, p_nota text) returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  n text := trim(regexp_replace(coalesce(p_nota, ''), '(^| · )Solo foto: no cuenta para los avisos$', ''));
  r text;
begin
  if n = 'Resultados capturados' or starts_with(n, 'Al egreso: ') then
    return null;
  end if;
  foreach r in array array[left(app.lab_especial_resumen(p_datos), 300), left(app.estudios_resumen(p_datos), 300)] loop
    if r is not null and starts_with(n, r) then
      n := trim(regexp_replace(substr(n, length(r) + 1), '^ · ', ''));
      exit;
    end if;
  end loop;
  return nullif(n, '');
end $$;

-- Las partes de un «Laboratorio» cerrado que solo están como texto o como foto, pasadas o no. Lo deshecho no cuenta.
create function app.lab_partes_en_texto(p public.pendientes)
  returns table (parte text, anotado_en timestamptz, anotado_por uuid, solo_foto boolean, orden int)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with texto as (select app.lab_texto_de_cierre(p.datos, p.cierre_nota) as t),
  fuentes as (
    select x.parte, p.cerrado_en as en, p.cerrado_por as por, false as foto, x.o
      from texto, unnest(app.lab_piezas(texto.t)) with ordinality x (parte, o)
    union all
    select x.parte, r.creado_en, r.creado_por, false, 1000 + x.o
      from public.pendiente_resultados_agregados r, unnest(app.lab_piezas(r.texto)) with ordinality x (parte, o)
     where r.pendiente_id = p.id and r.servicio_id = p.servicio_id
    union all
    -- Con pura foto: lo que se pidió y no se capturó.
    select x.parte, p.cerrado_en, p.cerrado_por, true, x.o
      from texto, unnest(case when app.lab_especial_completo(p.datos) then '{}'
                              when p.datos ? 'estudios' or p.datos ? 'raro'
                              then array(select app.estudio_etiqueta(k) from unnest(app.estudios_faltantes(p.datos)) k)
                                   || app.raros_faltantes(p.datos)
                              else app.lab_piezas(coalesce(nullif(trim(p.descripcion), ''), 'Laboratorio')) end)
             with ordinality x (parte, o)
     where texto.t is null
       and exists (select from public.adjuntos j
                     join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
                    where j.pendiente_id = p.id and j.servicio_id = p.servicio_id
                      and a.subido_en is not null and a.anulado_en is null))
  -- Lo mismo escrito dos veces en una nota es uno; anotado en otro momento, otro.
  select distinct on (f.en, lower(f.parte)) f.parte, f.en, f.por, f.foto, f.o::int
    from fuentes f
   where p.tipo = 'lab_especial' and p.estado = 'resuelto' and p.cierre_decision = 'hecho' and not app.pendiente_se_deshizo(p)
   order by f.en, lower(f.parte), f.o
$$;

-- Quién pasó esa parte de esa anotación, si su laboratorio sigue valiendo.
create function app.lab_parte_pasada_por(p_pendiente uuid, p_servicio uuid, p_anotado_en timestamptz, p_parte text) returns uuid
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select t.pasado_por from public.laboratorios_del_texto t
   where t.pendiente_id = p_pendiente and t.servicio_id = p_servicio and t.anotado_en = p_anotado_en
     and lower(t.parte) = lower(p_parte)
     and (exists (select from public.laboratorios l
                   where l.id = t.laboratorio_id and l.servicio_id = t.servicio_id and l.anulado_en is null)
          or exists (select from public.laboratorios_personalizados l
                      where l.id = t.personalizado_id and l.servicio_id = t.servicio_id and l.anulado_en is null))
   order by t.creado_en desc limit 1
$$;

-- Lo que falta por pasar en un internamiento: un renglón por cada vez que se anotó. Con la sesión de quien mira (RLS).
create function app.labs_en_texto(p_estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(g.j order by g.en desc, g.id), '[]'::jsonb)
    from (select p.id, x.anotado_en as en, jsonb_build_object(
                   'pendiente_id', p.id, 'pedido', p.descripcion, 'para', p.datos ->> 'para',
                   'anotado_en', x.anotado_en,
                   'por', (select m.nombre_completo from public.personal m where m.id = x.anotado_por and m.servicio_id = p.servicio_id),
                   'solo_foto', x.solo_foto,
                   'partes', jsonb_agg(x.parte order by x.orden),
                   'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en), '[]'::jsonb)
                               from public.adjuntos j
                               join public.archivos a on a.id = j.archivo_id and a.servicio_id = j.servicio_id
                              where j.pendiente_id = p.id and j.servicio_id = p.servicio_id
                                and a.subido_en is not null and a.anulado_en is null)) as j
            from public.pendientes p cross join lateral app.lab_partes_en_texto(p) x
           where p.estancia_id = p_estancia and p.servicio_id = app.servicio_id() and p.tipo = 'lab_especial'
             and p.estado = 'resuelto' and app.lab_parte_pasada_por(p.id, p.servicio_id, x.anotado_en, x.parte) is null
           group by p.id, p.descripcion, p.datos, p.servicio_id, x.anotado_en, x.anotado_por, x.solo_foto) g
$$;

-- `p_anotado_en`: de cuál de las veces que se anotó en ese pendiente.
-- `p_fijos` y `p_otros` son los de app.fn_capturar_bateria; cada resultado dice de qué parte del texto salió (`de`).
create function app.fn_pasar_a_laboratorios(
  p_pendiente uuid, p_anotado_en timestamptz, p_tomado_en timestamptz, p_clave_idempotencia uuid, p_fijos jsonb default '{}',
  p_otros jsonb default '[]'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_zona text := app.zona_horaria_servicio(v_servicio);
  p public.pendientes;
  v_estancia uuid;
  v_de jsonb;
  v_partes text[];
  v_por uuid;
  v_bateria uuid;
  v_previo jsonb;
  v_sigue text;
  r jsonb;
  t text;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de la captura' using errcode = '22023';
  end if;
  if p_tomado_en is null then
    raise exception 'Falta el día de la toma' using errcode = '22023';
  end if;
  if jsonb_typeof(p_fijos) is distinct from 'object' or jsonb_typeof(p_otros) is distinct from 'array'
     or jsonb_typeof(coalesce(p_fijos -> 'de', '{}')) <> 'object'
     or exists (select from jsonb_array_elements(p_otros) x where jsonb_typeof(x) <> 'object') then
    raise exception 'Formato de la batería no reconocido' using errcode = '22023';
  end if;
  v_de := coalesce(p_fijos -> 'de', '{}'::jsonb);
  select x.estancia_id into v_estancia from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  -- El candado: dos personas a la vez pasan una tras otra. Al egresado no se le pone nada.
  perform app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio for share;

  -- La misma clave: el día cuenta, no la hora, que cambia sola en cada intento.
  v_previo := app.guardado_repetido(p_clave_idempotencia, 'pasar_a_laboratorios', jsonb_build_object(
    'pendiente', p.id, 'anotado', p_anotado_en, 'dia', app.fecha_local(p_tomado_en, v_zona), 'fijos', p_fijos, 'otros', p_otros));
  if v_previo is not null then
    -- Lo suyo sigue como lo guardó, o se dice que ya no (1367).
    perform app.repetido_se_retiro(true, y.tabla, y.id, y.columnas)
       from (select 'public.laboratorios' as tabla, l.id, array['anulado_en'] as columnas
               from public.laboratorios l
              where l.bateria_id = (v_previo ->> 'bateria_id')::uuid and l.servicio_id = v_servicio and l.anulado_en is not null
             union all
             select 'public.laboratorios_personalizados', l.id, array['anulado_en', 'nombre', 'valor', 'unidad', 'tomado_en']
               from public.laboratorios_personalizados l
              where l.bateria_id = (v_previo ->> 'bateria_id')::uuid and l.servicio_id = v_servicio
                and (l.anulado_en is not null or l.corregido_por is not null)
              limit 1) y;
    return app.fn_capturar_bateria(v_estancia, p_tomado_en, p_clave_idempotencia);
  end if;

  select array_agg(distinct x) into v_partes
    from (select value from jsonb_each_text(v_de) union all select x ->> 'de' from jsonb_array_elements(p_otros) x) y (x);
  if v_partes is null or array_position(v_partes, null) is not null then
    raise exception 'Falta decir de qué texto sale cada resultado' using errcode = '22023';
  end if;
  if app.pendiente_se_deshizo(p) then
    raise exception 'Ese pendiente se deshizo y sigue abierto: captúralo ahí' using errcode = 'P0001';
  end if;
  v_sigue := case when cardinality(v_partes) > 1 then '. Para guardar lo demás, quita su confirmación' else '. Revísalo ahí' end;
  foreach t in array v_partes loop
    v_por := app.lab_parte_pasada_por(p.id, v_servicio, p_anotado_en, t);
    if v_por = app.personal_actual() then
      raise exception 'Ya pasaste «%» a laboratorios%', t, v_sigue using errcode = 'P0001';
    elsif v_por is not null then
      perform app.rechazar_por_cambio(app.persona_breve(v_por, v_servicio), 'ya pasó «' || t || '» a laboratorios' || v_sigue);
    end if;
    if not exists (select from app.lab_partes_en_texto(p) x where x.parte = t and x.anotado_en = p_anotado_en) then
      raise exception 'Ese resultado no es de este pendiente: vuelve a abrir la ficha' using errcode = '22023';
    end if;
  end loop;
  if app.fecha_local(p_tomado_en, v_zona) > app.fecha_local(p_anotado_en, v_zona) then
    raise exception 'Se anotó el %: la toma no puede ser después', app.fecha_dia_mes(app.fecha_local(p_anotado_en, v_zona))
      using errcode = '22023', hint = 'fecha_toma';
  end if;

  -- Como uno nuevo: el semáforo, «Corregir…» y los avisos salen de aquí.
  r := app.fn_capturar_bateria(v_estancia, p_tomado_en, p_clave_idempotencia, p_fijos - 'de',
                               (select coalesce(jsonb_agg(x - 'de' order by o), '[]') from jsonb_array_elements(p_otros) with ordinality y (x, o)));
  v_bateria := (r ->> 'bateria_id')::uuid;
  if (r ->> 'repetido')::boolean then -- esa clave es de otra captura
    raise exception 'Esa clave ya se usó con otros datos' using errcode = '22023', hint = 'clave_usada';
  end if;
  if exists (select from public.laboratorios l cross join unnest(app.estudios_de_pendiente()) k
              where l.bateria_id = v_bateria and l.servicio_id = v_servicio
                and app.estudio_valor(l, k) is not null and not v_de ? k) then
    raise exception 'Falta decir de qué texto sale cada resultado' using errcode = '22023';
  end if;
  insert into public.laboratorios_del_texto (unidad_id, servicio_id, pendiente_id, anotado_en, parte, laboratorio_id, personalizado_id,
                                             pasado_por)
  select p.unidad_id, v_servicio, p.id, p_anotado_en, y.parte, y.fijo, y.otro, app.personal_actual()
    from (select d.value as parte, l.id as fijo, null::uuid as otro
            from jsonb_each_text(v_de) d
            join public.laboratorios l on l.bateria_id = v_bateria and l.servicio_id = v_servicio and app.estudio_valor(l, d.key) is not null
          union all
          select x.v ->> 'de', null, i.id::uuid
            from jsonb_array_elements(p_otros) with ordinality x (v, o)
            join jsonb_array_elements_text(r -> 'otros') with ordinality i (id, o) on i.o = x.o) y;
  -- Una parte sin su laboratorio se perdería de vista.
  foreach t in array v_partes loop
    if app.lab_parte_pasada_por(p.id, v_servicio, p_anotado_en, t) is null then
      raise exception 'Falta el resultado de «%»', t using errcode = '22023';
    end if;
  end loop;
  perform app.guardado_listo(p_clave_idempotencia, jsonb_build_object('bateria_id', v_bateria));
  return r;
end $$;
comment on function app.fn_pasar_a_laboratorios(uuid, timestamptz, timestamptz, uuid, jsonb, jsonb) is
  'guardado: crea laboratorios nuevos y no pisa nada; con la estancia tomada, la parte que otra persona ya pasó se rechaza diciendo quién.';

-- El histórico (ficha, pase y su PDF) lleva lo que sigue como texto.
do $$
declare
  c constant text := 'app.historico_laboratorios(uuid)';
  v constant text := $v$    'cirugias', coalesce(($v$;
  d text := pg_get_functiondef(c::regprocedure);
begin
  if (length(d) - length(replace(d, v, ''))) / length(v) <> 1 then
    raise exception 'pedido 98: % cambió; revisa lo anotado como texto', c;
  end if;
  execute replace(d, v, $n$    'en_texto', app.labs_en_texto(e.id),
$n$ || v);
end $$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.fn_pasar_a_laboratorios(uuid, timestamptz, timestamptz, uuid, jsonb, jsonb)', 'app.labs_en_texto(uuid)',
                           'app.lab_partes_en_texto(public.pendientes)', 'app.lab_parte_pasada_por(uuid, uuid, timestamptz, text)',
                           'app.lab_texto_de_cierre(jsonb, text)', 'app.lab_piezas(text)', 'app.raros_faltantes(jsonb)',
                           'app.lab_especial_completo(jsonb)', 'app.lab_especial_resumen(jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
