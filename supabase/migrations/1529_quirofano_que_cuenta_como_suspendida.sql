-- 1529 · Qué cuenta como suspendida (Ángel, 30-dic).
--
-- Una sola regla, que decide la base al suspender o cancelar y guarda en `cuenta_en_estadistica`.
--  · Cuenta la que tenía lugar y se cae en su día o después, por QR o a mano, llegara o no a quirófano; también la cancelada.
--  · No cuenta la que se cae antes de su día, la que quita el egreso (sea del día que sea), la defunción ni la urgencia.
--  · El estado, «Suspendidas» y «Reprogramar» no cambian. Deshacer anula el registro, y con él deja de contar.
--
-- Al egresar, la que tenía sala y hora ya no queda suspendida: queda cancelada, con su «Egresó: …», y se libera su lugar y sale de los tableros.
-- «Deshacer egreso» la regresa igual que antes.

alter table public.cirugia_suspensiones add column cuenta_en_estadistica boolean not null default false;
comment on column public.cirugia_suspensiones.cuenta_en_estadistica is
  'Se cayó en su día o después, y no fue urgencia, defunción ni egreso. La pone la base (app.suspension_cuenta) y todo conteo la lee (1529).';
create index cirugia_suspensiones_cuenta on public.cirugia_suspensiones (servicio_id, programacion_id)
  where cuenta_en_estadistica and anulada_en is null;

create function pg_temp.cambiar_1529(f regprocedure, variadic pares text[]) returns void language plpgsql as $$
declare v text := pg_get_functiondef(f);
begin
  for i in 1 .. array_length(pares, 1) by 2 loop
    if length(v) - length(replace(v, pares[i], '')) <> length(pares[i]) then
      raise exception '1529: % ya no es la que se esperaba: %', f, pares[i];
    end if;
    v := replace(v, pares[i], pares[i + 1]);
  end loop;
  execute v;
end $$;

-- ── Qué cuenta ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
create function app.suspension_cuenta(s public.cirugia_suspensiones) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select s.egreso_estancia_id is null and s.causa <> 'defuncion' and exists (
    select from public.programaciones_quirofano p
      join public.cirugias c on c.id = p.cirugia_id and c.servicio_id = p.servicio_id
     where p.id = s.programacion_id and p.servicio_id = s.servicio_id and p.unidad_id = s.unidad_id and c.origen <> 'urgencia'
       and app.fecha_local(s.registrada_en, coalesce(app.zona_horaria_servicio(s.servicio_id), app.zona_horaria_de_fabrica())) >= p.fecha)
$$;

create function app.suspension_poner_cuenta() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  new.cuenta_en_estadistica := app.suspension_cuenta(new);
  return new;
end $$;
create trigger cuenta before insert on public.cirugia_suspensiones for each row execute function app.suspension_poner_cuenta();

-- Lo ya registrado, con la misma regla. No es un cambio de nadie: ni bitácora ni versión.
alter table public.cirugia_suspensiones disable trigger user;
update public.cirugia_suspensiones s set cuenta_en_estadistica = true where app.suspension_cuenta(s);
alter table public.cirugia_suspensiones enable trigger user;

-- ── El egreso cancela ────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Las que un egreso anterior dejó suspendidas se quedan como están: tampoco cuentan, y «Deshacer» las regresa.
alter table public.cirugia_suspensiones drop constraint cirugia_suspensiones_check;
alter table public.cirugia_suspensiones add constraint cirugia_suspensiones_check check (
  case when causa = 'defuncion' or egreso_estancia_id is null then causa = any (app.causas_de(tipo))
       when causa = 'egreso_registro_error' then tipo = 'cancelada'
       else causa in ('egreso_no_quiere', 'egreso_alta_voluntaria', 'egreso_no_necesita', 'egreso_traslado', 'egreso_cambio_servicio', 'egreso_otra') end);

-- ── Lo que ya existía ────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.cambiar_1529('app.suspension_fija()',
    $a$new.via, new.clave_idempotencia,
      new.creado_en)$a$, $b$new.via, new.clave_idempotencia,
      new.creado_en, new.cuenta_en_estadistica)$b$,
    $a$                       old.clave_idempotencia, old.creado_en)$a$,
    $b$                       old.clave_idempotencia, old.creado_en, old.cuenta_en_estadistica)$b$);

  -- Los conteos: por el lugar que tenía, no por cuándo se registró.
  perform pg_temp.cambiar_1529('app.cirugias_de_la_guardia(date)',
    $a$        from public.cirugia_suspensiones s
       where s.servicio_id = v_servicio and s.tipo = 'suspendida' and s.anulada_en is null
         and s.registrada_en >= v_desde and s.registrada_en < v_hasta$a$,
    $b$        from public.cirugia_suspensiones s
        join public.programaciones_quirofano p on p.id = s.programacion_id and p.servicio_id = v_servicio
       where s.servicio_id = v_servicio and s.cuenta_en_estadistica and s.anulada_en is null  -- 1529
         and p.inicio >= v_desde and p.inicio < v_hasta$b$);
  perform pg_temp.cambiar_1529('app.solicitudes_servicio_detalle(date, date, uuid[], boolean)',
    $a$cx.veces_suspendida::integer as veces_suspendida,$a$,
    $b$(select count(*)::integer from public.cirugia_suspensiones s
                             where s.cirugia_id = cx.id and s.servicio_id = v_servicio and s.unidad_id = v_unidad
                               and s.cuenta_en_estadistica and s.anulada_en is null) as veces_suspendida,  -- 1529$b$,
    $a$             when b.estado_cirugia = 'cancelada' or b.s_salio is not null then 'quirofano'$a$,
    $b$             when b.estado_cirugia = 'cancelada' and b.s_operada is not null then 'urgencia'  -- 1529
             when b.estado_cirugia = 'cancelada' or b.s_salio is not null then 'quirofano'$b$);
  perform pg_temp.cambiar_1529('app.colegiada_acta_datos(uuid)',
    $a$x.anulada_en is null and x.tipo = 'suspendida'
             and p.fecha$a$, $b$x.anulada_en is null and x.cuenta_en_estadistica
             and p.fecha$b$,
    $a$when coalesce(x.egreso_estancia_id, x.salida_estancia_id) is not null then 'Ya no se reprograma'$a$,
    $b$when x.tipo = 'cancelada' or coalesce(x.egreso_estancia_id, x.salida_estancia_id) is not null then 'Ya no se reprograma'$b$);
  perform pg_temp.cambiar_1529('app.panel_colegiada(uuid)',
    $a$x.anulada_en is null and x.tipo = 'suspendida'$a$, $b$x.anulada_en is null and x.cuenta_en_estadistica$b$);

  -- El egreso cancela también la que tenía lugar.
  perform pg_temp.cambiar_1529('app.egreso_quitar_cirugias(uuid, text, text)',
    $a$    -- 1475 · Sin lugar no hay nada que suspender: se cancela.
    v_tipo := case when p_motivo = 'defuncion' or v_error or p.id is null then 'cancelada' else 'suspendida' end;$a$,
    $b$    v_tipo := 'cancelada';  -- 1529: tuviera lugar o no$b$,
    $a$else 'La cirugía se suspendió' end$a$, $b$else 'La cirugía se canceló' end$b$);
  -- «Deshacer» regresa también la autorización de programarlo sin protocolo que terminó con ella; si hay otra vigente, esa vale.
  perform pg_temp.cambiar_1529('app.egreso_regresar_cirugias(uuid)',
    $a$  v_ligadas jsonb := '[]';
begin$a$, $b$  v_ligadas jsonb := '[]';
  d public.programaciones_directas;  -- 1529
begin$b$,
    $a$       where id = s.id and servicio_id = v_servicio;
      update public.cirugias$a$,
    $b$       where id = s.id and servicio_id = v_servicio;
      -- 1529: antes que la cirugía, para que su estado se recalcule ya con ella.
      select * into d from public.programaciones_directas x
       where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.estancia_id = e.id and x.cirugia_id = c.id
         and x.terminada_en = s.registrada_en for update;
      if d.id is not null and not exists (select from public.programaciones_directas x
           where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.estancia_id = e.id
             and x.deshecha_en is null and x.terminada_en is null) then
        perform set_config('app.directa_regresa', d.id::text, true);
        update public.programaciones_directas set terminada_en = null, cirugia_id = null
         where id = d.id and servicio_id = v_servicio and unidad_id = v_unidad;
        perform set_config('app.directa_regresa', '', true);
      end if;
      update public.cirugias$b$);
  -- Y sale de los tableros: ahí solo queda lo que se cayó sin que el paciente egresara.
  perform pg_temp.cambiar_1529('app.tablero_servicio(date, date)',
    $a$x.unidad_id = v_unidad and x.anulada_en is null$a$, $b$x.unidad_id = v_unidad and x.anulada_en is null and x.egreso_estancia_id is null$b$);
  perform pg_temp.cambiar_1529('app.tablero_colegiado(date, date)',
    $a$x.unidad_id = ses.unidad and x.anulada_en is null$a$, $b$x.unidad_id = ses.unidad and x.anulada_en is null and x.egreso_estancia_id is null$b$);
  -- En su historial se lee cuál fue: suspendida o cancelada.
  perform pg_temp.cambiar_1529('app.entradas_de_estancia(uuid, timestamptz, boolean)',
    $a$'clase', 'suspension', 'causa'$a$, $b$'clase', 'suspension', 'tipo', x.tipo, 'causa'$b$);
end $$;
drop function pg_temp.cambiar_1529(regprocedure, text[]);

revoke all on function app.suspension_cuenta(public.cirugia_suspensiones), app.suspension_poner_cuenta()
  from public, anon, authenticated, service_role;
