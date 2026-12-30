-- 1528 · Una cirugía suspendida no se repite ni se queda abierta cuando ya se operó (Ángel, 30-dic).
--
--  · Al ingresar a quien traía una de consulta externa suspendida, se ofrece entre las que se ligan (app.cirugias_ligables)
--    y se reprograma esa misma, desde «Suspendidas».
--  · Si el internamiento tiene una suspendida abierta, programar por el paciente no crea otra: pide reprogramar esa.
--  · Al cerrar una urgencia, la suspendida del mismo paciente con el mismo código y el mismo lado sale de «Suspendidas». Si el
--    código o el lado difieren, falta el lado, o hay más de una que coincida, no se toca ninguna.
--  · La suspensión no se edita: conserva motivo, fecha y quién, y sigue contando. Solo se anota con cuál se operó.
--  · Se cancela solo el material pedido para ella. «Deshacer» y «Anular cierre» regresan la cirugía y su material; si ya se pidió
--    otro, ese vale.

alter table public.cirugia_suspensiones add column operada_en_id uuid;
alter table public.cirugia_suspensiones
  add constraint cirugia_suspensiones_operada_en_fkey foreign key (operada_en_id, servicio_id) references public.cirugias (id, servicio_id),
  add constraint cirugia_suspensiones_operada_en check (operada_en_id is null
    or (tipo = 'suspendida' and resuelta_en is not null and reprogramada_en_id is null and operada_en_id <> cirugia_id));
create index cirugia_suspensiones_operada_en on public.cirugia_suspensiones (servicio_id, operada_en_id) where operada_en_id is not null;
comment on column public.cirugia_suspensiones.operada_en_id is
  'La urgencia con la que se operó lo mismo: la suspendida deja de esperar fecha sin reprogramarse (1528).';

-- Una función vigente con unos cambios; cada texto debe estar una sola vez.
create function pg_temp.cambiar_1528(f regprocedure, variadic pares text[]) returns void language plpgsql as $$
declare v text := pg_get_functiondef(f);
begin
  for i in 1 .. array_length(pares, 1) by 2 loop
    if length(v) - length(replace(v, pares[i], '')) <> length(pares[i]) then
      raise exception '1528: % ya no es la que se esperaba: %', f, pares[i];
    end if;
    v := replace(v, pares[i], pares[i + 1]);
  end loop;
  execute v;
end $$;

-- ── De qué lado es ───────────────────────────────────────────────────────────────────────────────────────────────────────────
-- El de la cirugía, el que se escribió en la operación o el diagnóstico y, con el mismo diagnóstico, el de su internamiento.
-- Si se contradicen o ninguno lo dice, null: no se adivina.
create function app.lado_de_cirugia(c public.cirugias) returns public.lado_diagnostico
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when count(distinct x.lado) = 1 then min(x.lado)
              when count(x.lado) = 0 and exists (select from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10 and not d.admite_lado)
                then 'no_aplica' end
    from (values
      (nullif(c.lado, 'no_aplica')),
      (app.lado_de_texto(case when c.fue_la_planeada is false then c.procedimiento_realizado_texto else c.procedimiento_planeado_texto end)),
      (app.lado_de_texto(c.diagnostico_texto)),
      ((select nullif(e.lado, 'no_aplica') from public.estancias e
         where e.id = c.estancia_id and e.servicio_id = c.servicio_id and e.diagnostico_cie10 = c.diagnostico_cie10))) x (lado)
$$;

-- La suspendida que se operó con esta urgencia. Dos que coinciden: no se sabe cuál, ninguna.
create function app.suspendida_que_se_opero(u public.cirugias) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when count(*) = 1 then min(c.id::text)::uuid end
    from public.cirugias c
    join public.cirugia_suspensiones s on s.cirugia_id = c.id and s.servicio_id = c.servicio_id and s.unidad_id = c.unidad_id
   where u.origen = 'urgencia' and u.estado = 'realizada'
     and c.servicio_id = u.servicio_id and c.unidad_id = u.unidad_id and c.paciente_id = u.paciente_id
     and c.id <> u.id and c.estado = 'suspendida' and (c.estancia_id is null or c.estancia_id = u.estancia_id)
     and s.tipo = 'suspendida' and s.resuelta_en is null and s.anulada_en is null
     and s.egreso_estancia_id is null and s.salida_estancia_id is null
     and s.registrada_en <= coalesce(u.salida_quirofano, u.cerrada_en)
     and c.procedimiento_planeado_cie9 = u.procedimiento_realizado_cie9
     and app.lado_de_cirugia(c) = app.lado_de_cirugia(u)
     and (app.lado_de_cirugia(u) <> 'no_aplica' or c.diagnostico_cie10 = u.diagnostico_cie10)
$$;

-- Lo que se dice de ella al cerrar y al volver a abrir la urgencia ya cerrada.
create function app.suspendida_operada_json(u public.cirugias) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
           'cirugia_id', c.id, 'fecha', app.fecha_local(s.registrada_en, app.zona_horaria_unidad(s.unidad_id)),
           'material', (select m.nombre from public.solicitudes_material m
                         where m.servicio_id = s.servicio_id and m.unidad_id = s.unidad_id and m.cirugia_id = c.id and m.apartada_en is not null))
    from public.cirugia_suspensiones s
    join public.cirugias c on c.id = s.cirugia_id and c.servicio_id = s.servicio_id
   where s.operada_en_id = u.id and s.servicio_id = u.servicio_id and s.unidad_id = u.unidad_id and s.anulada_en is null
   order by s.resuelta_en desc, s.id limit 1
$$;

-- ── Al cerrar la urgencia ────────────────────────────────────────────────────────────────────────────────────────────────────
create function app.suspendida_ya_operada(u public.cirugias, p_quien uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_id uuid;
  m public.solicitudes_material;
begin
  if u.servicio_id <> v_servicio or u.unidad_id <> v_unidad then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  v_id := app.suspendida_que_se_opero(u);
  if v_id is null then
    return null;
  end if;
  -- Otra persona pudo reprogramarla mientras tanto: se vuelve a mirar ya apartada.
  perform from public.cirugias x where x.id = v_id and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  if app.suspendida_que_se_opero(u) is distinct from v_id then
    return null;
  end if;
  -- Su pedido se hizo después de salir de la urgencia: alguien todavía la espera, y sigue pendiente.
  if exists (select from public.solicitudes_material x
              left join public.pendientes p on p.id = x.pendiente_id and p.servicio_id = x.servicio_id
             where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.cirugia_id = v_id and x.anulada_en is null
               and greatest(x.creado_en, p.creado_en) > app.material_salida(u)) then
    return null;
  end if;
  -- El que se pidió en Piso y la esperaba también es suyo; el de después de salir es para lo que sigue.
  m := (app.material_destino(v_servicio, v_unidad, v_id, null)).m;
  if m.creado_en > app.material_salida(u)
     or exists (select from public.pendientes p where p.id = m.pendiente_id and p.servicio_id = v_servicio and p.creado_en > app.material_salida(u)) then
    m := null;
  end if;
  update public.solicitudes_material x set cirugia_id = v_id
   where x.id = m.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.cirugia_id is null and x.anulada_en is null;
  perform app.material_al_quitar_cirugia(v_id);
  update public.cirugia_suspensiones set resuelta_en = now(), operada_en_id = u.id
   where cirugia_id = v_id and servicio_id = v_servicio and unidad_id = v_unidad and tipo = 'suspendida'
     and resuelta_en is null and anulada_en is null;
  update public.cirugias set estado = 'cancelada' where id = v_id and servicio_id = v_servicio and unidad_id = v_unidad;
  -- Ya sin ella por hacer: su pendiente de material tampoco se pide.
  perform app.material_al_operar(u, p_quien);
  perform app.quirofano_enviar(v_unidad, null, null, null);  -- «Suspendidas», en vivo
  return app.suspendida_operada_json(u);
end $$;

-- ── «Deshacer» y «Anular cierre» ─────────────────────────────────────────────────────────────────────────────────────────────
-- Todo como si no se hubiera cerrado sola. null: no había ninguna. Anular el cierre nunca se detiene por ella (`p_callado`).
create function app.suspendida_operada_regresa(u public.cirugias, p_callado boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  s public.cirugia_suspensiones;
  c public.cirugias;
  d public.programaciones_directas;
  v_pedido boolean;
  v_material text;
begin
  select * into s from public.cirugia_suspensiones x
   where x.operada_en_id = u.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.anulada_en is null
   order by x.resuelta_en desc, x.id limit 1;
  if s.id is null then
    return null;
  end if;
  select * into c from public.cirugias x
   where x.id = s.cirugia_id and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  if c.estado <> 'cancelada' then
    if p_callado then
      return null;
    end if;
    raise exception 'Otra persona ya la cambió: se quedó como está' using errcode = 'P0001', hint = 'otra_persona';
  end if;
  if exists (select from public.estancias e where e.id = c.estancia_id and e.servicio_id = v_servicio
                                              and (e.egreso_en is not null or e.invalidada_en is not null)) then
    if p_callado then
      return null;
    end if;
    raise exception 'El paciente ya egresó: esa cirugía ya no se reprograma' using errcode = 'P0001', hint = 'paciente_egresado';
  end if;
  v_pedido := exists (select from public.solicitudes_material m where m.cirugia_id = c.id and m.servicio_id = v_servicio
                                                                  and m.unidad_id = v_unidad and m.apartada_en is not null);
  perform set_config('app.suspension_regresa', s.id::text, true);
  update public.cirugia_suspensiones set resuelta_en = null, operada_en_id = null
   where id = s.id and servicio_id = v_servicio and unidad_id = v_unidad;
  perform set_config('app.suspension_regresa', '', true);
  update public.cirugias set estado = 'suspendida' where id = c.id and servicio_id = v_servicio and unidad_id = v_unidad;
  -- Primero su pendiente: el pedido que regresa apunta al que renace.
  if u.estancia_id is not null then
    perform app.material_al_anular_cierre(v_servicio, u.estancia_id, u.id);
  end if;
  if v_pedido then
    v_material := coalesce(app.material_al_regresar_cirugia(c.id), 'otro');
  end if;
  -- Vuelve a haber otra cirugía abierta: el pendiente que renació ya no se cancela por cerrar otra vez la urgencia (1343), salvo
  -- que otra vez sea la misma operación y esta se cierre con ella.
  if u.estancia_id is not null then
    update public.pendientes x set datos = x.datos - 'regreso_al_anular'
     where x.estancia_id = u.estancia_id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
       and x.tipo = 'material_osteosintesis' and x.estado = 'abierto' and x.datos ->> 'regreso_al_anular' = u.id::text;
  end if;
  if c.estancia_id is not null then
    -- La autorización de programarlo sin protocolo que se terminó con ella; si hay otra vigente, esa vale.
    select * into d from public.programaciones_directas x
     where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.estancia_id = c.estancia_id and x.cirugia_id = c.id
       and x.terminada_en = s.resuelta_en for update;
    if d.id is not null and not exists (select from public.programaciones_directas x
         where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.estancia_id = c.estancia_id
           and x.deshecha_en is null and x.terminada_en is null) then
      perform set_config('app.directa_regresa', d.id::text, true);
      update public.programaciones_directas set terminada_en = null, cirugia_id = null
       where id = d.id and servicio_id = v_servicio and unidad_id = v_unidad;
      perform set_config('app.directa_regresa', '', true);
    end if;
  end if;
  perform app.quirofano_enviar(v_unidad, null, null, null);
  return jsonb_build_object('cirugia_id', c.id, 'material', v_material);
end $$;

create function app.fn_deshacer_suspendida_operada(p_cirugia uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  u public.cirugias;
  r jsonb;
begin
  -- Primero el internamiento y al final la cirugía, como al cerrar.
  perform app.apartar_internamiento(v_unidad, 'cirugia', p_cirugia, v_servicio);
  select * into u from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  if u.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  r := app.suspendida_operada_regresa(u, false);
  return coalesce(r, '{"cirugia_id": null, "material": null}') || jsonb_build_object('repetido', r is null);
end $$;
comment on function app.fn_deshacer_suspendida_operada(uuid) is
  'guardado: repetido, contesta que ya estaba; solo regresa lo que cerró la urgencia y lo que otra persona pidió después se queda';

-- ── Lo que ya existía ────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.cambiar_1528('app.programacion_directa_fija()',
    $a$     or old.deshecha_en is not null or old.terminada_en is not null then$a$,
    $b$     or old.deshecha_en is not null
     or (old.terminada_en is not null
         -- 1528: la reabre «Deshacer» de la suspendida que se cerró sola.
         and not (new.terminada_en is null and new.cirugia_id is null and new.deshecha_en is null
                  and coalesce(current_setting('app.directa_regresa', true), '') = old.id::text)) then$b$);

  perform pg_temp.cambiar_1528('app.fn_cerrar_cirugia(uuid, jsonb, text, uuid)',
    $a$  v_como public.salida_operado;
begin$a$, $b$  v_como public.salida_operado;
  v_suspendida jsonb;  -- 1528
begin$b$,
    $a$                                'estancia_id', c.estancia_id);
    end if;
    -- 1262: el reintento$a$, $b$                                'estancia_id', c.estancia_id, 'suspendida', app.suspendida_operada_json(c));
    end if;
    -- 1262: el reintento$b$,
    $a$                                'estancia_id', c.estancia_id);
    end if;
  end if;
  c := app.cirugia_para_cerrar$a$, $b$                                'estancia_id', c.estancia_id, 'suspendida', app.suspendida_operada_json(c));
    end if;
  end if;
  c := app.cirugia_para_cerrar$b$,
    $a$  perform app.material_al_operar(c, v_quien);
$a$, $b$  perform app.material_al_operar(c, v_quien);
  -- 1528: la suspendida que se operó con esta urgencia.
  if c.origen = 'urgencia' then
    v_suspendida := app.suspendida_ya_operada(c, v_quien);
  end if;
$b$,
    $a$                            'estancia_id', c.estancia_id);
end$a$, $b$                            'estancia_id', c.estancia_id, 'suspendida', v_suspendida);
end$b$);

  perform pg_temp.cambiar_1528('app.fn_anular_cierre(uuid, text)',
    $a$  -- Ya estaba internado: lo que el cierre disparó en Piso.$a$,
    $b$  -- 1528: la suspendida que se cerró con esta urgencia.
  if c.origen = 'urgencia' then
    perform app.suspendida_operada_regresa(c, true);
  end if;

  -- Ya estaba internado: lo que el cierre disparó en Piso.$b$);

  -- «Otro» también es el que se pidió en Piso mientras tanto; y su pendiente puede haber renacido aquí.
  perform pg_temp.cambiar_1528('app.material_al_regresar_cirugia(uuid)',
    $a$x.cirugia_id = c.id and x.anulada_en is null);$a$,
    $b$x.anulada_en is null
                       and (x.cirugia_id = c.id  -- 1528
                            or (x.cirugia_id is null and x.estancia_id = c.estancia_id and x.creado_en > antes.apartada_en)));$b$,
    $a$and y.datos ->> 'del_egreso' = x.id::text;$a$,
    $b$and x.id::text in (y.datos ->> 'del_egreso', case when y.datos ? 'regreso_al_anular' then y.datos ->> 'deshace' end);  -- 1528$b$);

  -- Al ingresar.
  perform pg_temp.cambiar_1528('app.cirugia_es_ligable(public.cirugias)',
    $a$          or (c.estado = 'realizada'$a$,
    $b$          or (c.origen = 'externa' and (app.suspension_abierta(c.unidad_id, 'cirugia', c.id)).id is not null)  -- 1528
          or (c.estado = 'realizada'$b$);
  perform pg_temp.cambiar_1528('app.cirugia_ligable_json(public.cirugias)',
    $a$    'cerrada_en', c.cerrada_en,$a$,
    $b$    'suspendida', (select jsonb_build_object('fecha', app.fecha_local(s.registrada_en, app.zona_horaria_unidad(c.unidad_id)),
                                                'causa', app.causa_texto(s.causa), 'lado', app.lado_de_cirugia(c),
                                                -- Lo lleva y no está pedido (se canceló con ella): el ingreso lo vuelve a preguntar.
                                                'falta_material', c.requiere_material and not exists (
                                                  select from public.solicitudes_material m
                                                   where m.cirugia_id = c.id and m.servicio_id = c.servicio_id
                                                     and m.unidad_id = c.unidad_id and m.anulada_en is null))
                     from app.suspension_abierta(c.unidad_id, 'cirugia', c.id) s where s.id is not null),  -- 1528
    'cerrada_en', c.cerrada_en,$b$);
  -- La que tiene fecha va primero.
  perform pg_temp.cambiar_1528('app.cirugias_ligables(text, text)',
    $a$order by c.estado desc,$a$, $b$order by (c.estado = 'suspendida'), c.estado desc,$b$);

  -- No se crea otra.
  perform pg_temp.cambiar_1528('app.programar_paciente(uuid, uuid, uuid, uuid, uuid, uuid, jsonb, boolean, boolean, text, text, text, text)',
    $a$    if c.id is null then
      insert into public.cirugias$a$,
    $b$    if c.id is null then
      perform app.exigir_sin_suspendida(e, v_op ->> 'codigo', v_op ->> 'texto');  -- 1528
      insert into public.cirugias$b$);
  perform pg_temp.cambiar_1528('app.mesa_crear_programacion(uuid, text, uuid, uuid, uuid, date, public.turno_quirurgico, integer, boolean, timestamptz, timestamptz, public.estado_programacion, text, text, text, boolean, uuid, uuid, uuid)',
    $a$        v_mat := app.material_de_estancia(e);
$a$, $b$        perform app.exigir_sin_suspendida(e);  -- 1528
        v_mat := app.material_de_estancia(e);
$b$);
  perform pg_temp.cambiar_1528('app.fn_mesa_completar_codigo(text, uuid, text, text, text, text, jsonb, uuid)',
    $a$    if x.id is null then
      v_mat := app.material_de_estancia(e);
$a$, $b$    if x.id is null then
      perform app.exigir_sin_suspendida(e, v_op ->> 'codigo', v_op ->> 'texto');  -- 1528
      v_mat := app.material_de_estancia(e);
$b$);

  -- «Resuelta» ya no es siempre «reprogramada».
  perform pg_temp.cambiar_1528('app.cierre_de_cirugia(uuid)',
    $a$'resuelta', s.resuelta_en is not null,$a$,
    $b$'resuelta', s.resuelta_en is not null and s.operada_en_id is null,
                    'operada_el', app.suspension_operada_el(s),$b$,
    $a$    'puede_anular', c.estado$a$,
    $b$    'suspendida_operada', app.suspendida_operada_json(c),
    'puede_anular', c.estado$b$);
  perform pg_temp.cambiar_1528('app.colegiada_acta_datos(uuid)',
    $a$'que_paso', case when x.resuelta_en$a$,
    $b$'que_paso', case when x.operada_en_id is not null then 'Se operó de urgencia' when x.resuelta_en$b$);
  perform pg_temp.cambiar_1528('app.panel_colegiada(uuid)',
    $a$'reprogramada', x.resuelta_en is not null)$a$, $b$'reprogramada', x.resuelta_en is not null and x.operada_en_id is null)$b$);
  perform pg_temp.cambiar_1528('app.cirugia_de_qr(text)',
    $a$        when c.estado = 'cancelada' then$a$,
    $b$        when c.estado = 'cancelada' and exists (
               select from public.cirugia_suspensiones s
                where s.cirugia_id = c.id and s.servicio_id = v_servicio and s.unidad_id = v_unidad and s.operada_en_id is not null)
          then 'Esta cirugía ya se hizo de urgencia'  -- 1528
        when c.estado = 'cancelada' then$b$);
  perform pg_temp.cambiar_1528('app.solicitudes_servicio_detalle(date, date, uuid[], boolean)',
    $a$su.registrada_en as s_en,$a$, $b$su.registrada_en as s_en, su.operada_el as s_operada,$b$,
    $a$app.suspension_salio_en(s) as salio_en from$a$, $b$app.suspension_salio_en(s) as salio_en, app.suspension_operada_el(s) as operada_el from$b$,
    $a$                when b.estado_cirugia = 'cancelada' and b.s_tipo = 'cancelada' then$a$,
    $b$                when b.estado_cirugia = 'cancelada' and b.s_operada is not null then b.s_operada  -- 1528
                when b.estado_cirugia = 'cancelada' and b.s_tipo = 'cancelada' then$b$,
    $a$              when k.est in ('suspendida', 'cancelada') and k.s_causa is not null$a$,
    $b$              when k.est = 'cancelada' and k.s_operada is not null then 'Se operó de urgencia'
              when k.est in ('suspendida', 'cancelada') and k.s_causa is not null$b$,
    $a$'. Dejó de esperar fecha: el paciente egresó'$a$,
    $b$'. Dejó de esperar fecha: el paciente egresó' when s.operada_en_id is not null then '. Después se operó de urgencia'$b$);
  perform pg_temp.cambiar_1528('app.solicitudes_servicio_cierres(boolean)',
    $a$case when u.tipo = 'cancelada' then$a$, $b$case when u.operada_el is not null then u.operada_el when u.tipo = 'cancelada' then$b$,
    $a$(select s.tipo, s.registrada_en from$a$, $b$(select s.tipo, s.registrada_en, app.suspension_operada_el(s) as operada_el from$b$);
end $$;
drop function pg_temp.cambiar_1528(regprocedure, text[]);

-- El día de la urgencia con la que se operó.
create function app.suspension_operada_el(s public.cirugia_suspensiones) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.fecha_local(coalesce(u.entrada_quirofano, u.cerrada_en), app.zona_horaria_unidad(u.unidad_id)) from public.cirugias u
   where u.id = s.operada_en_id and u.servicio_id = s.servicio_id and u.unidad_id = s.unidad_id
$$;

-- La suya; o la de consulta externa que se dejó sin ligar al ingresar, si lo que se programa es lo mismo: mismo código (sin
-- código, mismo diagnóstico) y sin decir el otro lado. Vale también ya reprogramada, o de vuelta en la cola.
create function app.exigir_sin_suspendida(e public.estancias, p_cie9 text default null, p_texto text default null) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_lado public.lado_diagnostico := coalesce(app.lado_de_texto(p_texto), nullif(e.lado, 'no_aplica'));
  v_estado public.estado_cirugia;
begin
  select c.estado into v_estado from public.cirugias c
              where c.paciente_id = e.paciente_id and c.servicio_id = e.servicio_id and c.unidad_id = e.unidad_id
                and (c.estancia_id = e.id
                     or c.estancia_id is null
                        and case when p_cie9 is not null and c.procedimiento_planeado_cie9 is not null then c.procedimiento_planeado_cie9 = p_cie9
                                 else c.diagnostico_cie10 = e.diagnostico_cie10 end
                        and coalesce(nullif(app.lado_de_cirugia(c), 'no_aplica') = v_lado, true))
                and ((app.suspension_abierta(e.unidad_id, 'cirugia', c.id)).id is not null
                     or c.estancia_id is null and c.origen = 'externa' and c.veces_suspendida > 0 and c.estado in ('en_cola', 'programada'))
              order by c.estado = 'suspendida' desc, c.estado = 'programada' desc limit 1;
  if v_estado = 'programada' then
    raise exception 'Ya está programado' using errcode = 'P0001', hint = 'estado';
  elsif v_estado = 'en_cola' then
    raise exception 'Este paciente ya está en la cola de consulta externa del servicio' using errcode = 'P0001', hint = 'estado';
  elsif v_estado = 'suspendida' then
    raise exception 'Ya tiene una cirugía suspendida: reprográmala en Suspendidas' using errcode = 'P0001', hint = 'suspendida';
  end if;
end $$;

revoke all on function app.lado_de_cirugia(public.cirugias), app.suspendida_que_se_opero(public.cirugias),
  app.suspendida_operada_json(public.cirugias), app.suspendida_ya_operada(public.cirugias, uuid),
  app.suspendida_operada_regresa(public.cirugias, boolean), app.fn_deshacer_suspendida_operada(uuid),
  app.suspension_operada_el(public.cirugia_suspensiones), app.exigir_sin_suspendida(public.estancias, text, text)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_deshacer_suspendida_operada(uuid) to authenticated;
