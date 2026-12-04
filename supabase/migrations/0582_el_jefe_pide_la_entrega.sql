-- 0582 · El jefe pide la entrega con un toque (Ángel, 4 dic; docs/especificacion/origen/
-- recien-ingresado-y-guardia.md, punto C). Sobre 0380 (prioritarios del jefe) y 0581.
--
--   «Que el jefe, desde la nota, mande con un toque un prioritario: "Entregar la guardia · la pidió
--    el jefe", que vean todos los residentes y que se cierre solo cuando la guardia entregue.»
--
-- Un prioritario de 0380 cuelga de un pendiente de un paciente (pendiente_prioridades.pendiente_id y
-- estancia_id obligatorios, con sus tomas, asignaciones y «no se pudo»). Pedir la entrega no es de un
-- paciente: se ancla al RELEVO. Para no aflojar esa tabla (sus disparadores, su versión y sus
-- lecturas suponen un pendiente), el pedido vive en su propia tabla y se lee por el MISMO camino de
-- los prioritarios: app.prioritarios_en() lo trae en 'entrega_pedida' (la franja y la hoja de aviso
-- de todos los residentes) y app.prioritarios_version() lo incluye para que la vigía lo note.
--
-- · Uno por relevo y servicio (único). Solo el jefe (o su suplente), solo con la guardia atrasada
--   (pasado el corte, sin entregar) y con residentes (sin residentes no se reclama a nadie: el jefe
--   la da por entregada, 0581). El texto es editable (1 a 140), por omisión el de Ángel.
-- · Se cierra solo: vigente mientras el relevo sea el de ahora, sin entrega y antes de la hora de
--   corte; al entregar la guardia, al darla por entregada el jefe o al cerrarse sola (hora de corte),
--   desaparece. Nada se borra.

create table if not exists public.entregas_pedidas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  relevo date not null,
  nota text not null check (char_length(nota) between 1 and 140),
  pedida_por uuid not null,
  pedida_en timestamptz not null default now(),
  clave_idempotencia uuid not null,
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (pedida_por, servicio_id) references public.personal (id, servicio_id),
  unique (servicio_id, relevo),
  unique (servicio_id, clave_idempotencia)
);
comment on table public.entregas_pedidas is
  'El jefe pidió que la guardia entregue (0582): uno por relevo. Vigente mientras el relevo sea el de ahora y no tenga entrega. Solo se insertan filas.';

drop trigger if exists inmutable on public.entregas_pedidas;
create trigger inmutable before update on public.entregas_pedidas
  for each row execute function app.impedir_cambios();

alter table public.entregas_pedidas enable row level security;
alter table public.entregas_pedidas force row level security;
revoke all on public.entregas_pedidas from anon, authenticated, service_role;
grant select on public.entregas_pedidas to authenticated;
drop policy if exists entregas_pedidas_leer on public.entregas_pedidas;
create policy entregas_pedidas_leer on public.entregas_pedidas for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.entregas_pedidas');

-- ── El pedido ──────────────────────────────────────────────────────────────────
create or replace function app.fn_pedir_entrega(p_nota text, p_clave_idempotencia uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_prioritarios();
  v_yo uuid := app.personal_actual();
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_relevo record;
  v_hecha public.entregas_guardia;
  r public.entregas_pedidas;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave' using errcode = '22023';
  end if;
  select * into r from public.entregas_pedidas
   where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
  if r.id is not null then
    return jsonb_build_object('id', r.id, 'relevo', r.relevo, 'nota', r.nota, 'pedida_en', r.pedida_en);
  end if;
  v_nota := coalesce(v_nota, 'Entregar la guardia · la pidió el jefe');
  if char_length(v_nota) > 140 then
    raise exception 'La nota va de 1 a 140 caracteres' using errcode = '22023';
  end if;
  if v_yo is null then
    raise exception 'El jefe no tiene ficha de personal en el servicio' using errcode = '42501';
  end if;
  select * into v_relevo from app.relevo_de_entrega(v_servicio, now());
  v_hecha := app.entrega_del_relevo(v_servicio, v_relevo.corte);
  if v_hecha.id is not null then
    raise exception 'La guardia ya se entregó' using errcode = 'P0001', hint = 'ya_entregada';
  end if;
  if now() < app.inicio_de_guardia(v_servicio, v_relevo.corte) then
    raise exception 'La guardia que va todavía no termina' using errcode = 'P0001', hint = 'antes_de_hora';
  end if;
  if now() > app.limite_entrega(v_servicio, v_relevo.corte) then
    raise exception 'Pasó la hora de corte: queda como no entregada' using errcode = 'P0001', hint = 'fuera_de_hora';
  end if;
  if not app.relevo_con_residentes(v_servicio, v_relevo.corte, v_relevo.entrega, v_relevo.recibe) then
    raise exception 'Sin residentes en la guardia: dala por entregada' using errcode = 'P0001',
      hint = 'sin_residentes';
  end if;
  select * into r from public.entregas_pedidas where servicio_id = v_servicio and relevo = v_relevo.corte;
  if r.id is null then
    begin
      insert into public.entregas_pedidas (unidad_id, servicio_id, relevo, nota, pedida_por, clave_idempotencia)
      select s.unidad_id, s.id, v_relevo.corte, v_nota, v_yo, p_clave_idempotencia
        from public.servicios s where s.id = v_servicio
      returning * into r;
    exception when unique_violation then
      select * into r from public.entregas_pedidas where servicio_id = v_servicio and relevo = v_relevo.corte;
    end;
  end if;
  return jsonb_build_object('id', r.id, 'relevo', r.relevo, 'nota', r.nota, 'pedida_en', r.pedida_en);
end $$;
revoke all on function app.fn_pedir_entrega(text, uuid) from public, anon, service_role;
grant execute on function app.fn_pedir_entrega(text, uuid) to authenticated;

-- El pedido vigente del relevo de ahora (o null). Interna: la llama app.prioritarios_en.
create or replace function app.entrega_pedida_en(p_servicio uuid, p_ahora timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_relevo record;
  r public.entregas_pedidas;
begin
  if p_servicio is null then
    return null;
  end if;
  select * into v_relevo from app.relevo_de_entrega(p_servicio, p_ahora);
  select * into r from public.entregas_pedidas where servicio_id = p_servicio and relevo = v_relevo.corte;
  if r.id is null or (app.entrega_del_relevo(p_servicio, v_relevo.corte)).id is not null
     or p_ahora > app.limite_entrega(p_servicio, v_relevo.corte) then
    return null;
  end if;
  return jsonb_build_object(
    'id', r.id, 'relevo', r.relevo, 'nota', r.nota, 'pedida_en', r.pedida_en,
    'pedida_por', (select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo) from public.personal p
                    where p.id = r.pedida_por and p.servicio_id = p_servicio),
    'entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                 where g.id = v_relevo.entrega and g.servicio_id = p_servicio));
end $$;
revoke all on function app.entrega_pedida_en(uuid, timestamptz) from public, anon, authenticated, service_role;

-- app.prioritarios_en la trae (sobre la definición vigente).
do $$
declare
  def text := pg_get_functiondef('app.prioritarios_en(timestamptz, boolean)'::regprocedure);
  nueva text;
begin
  if position('entrega_pedida' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$'avisos', v_avisos) || v_extra;$v$,
                   $v$'avisos', v_avisos,
    'entrega_pedida', app.entrega_pedida_en(v_servicio, p_ahora)) || v_extra;$v$);
  if nueva = def then
    raise exception 'app.prioritarios_en cambió: revisa dónde agregar entrega_pedida';
  end if;
  execute nueva;
end $$;

-- La vigía nota el pedido (y su cierre): su id entra en la versión.
do $$
declare
  def text := pg_get_functiondef('app.prioritarios_version()'::regprocedure);
  nueva text;
begin
  if position('entrega_pedida_en' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$  return md5(coalesce(($v$,
                   $v$  return md5(coalesce(app.entrega_pedida_en(v_servicio, now()) ->> 'id', '') || coalesce(($v$);
  if nueva = def then
    raise exception 'app.prioritarios_version cambió: revisa dónde agregar el pedido de entrega';
  end if;
  execute nueva;
end $$;
