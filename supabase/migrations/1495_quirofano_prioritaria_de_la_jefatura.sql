-- 1495 · La jefatura marca una solicitud de consulta externa como prioritaria (pedido 2026-12-29-128;
-- docs/especificacion/quirofano-servicio.md). Ángel, 29 y 30-dic: aparte de la prioridad que pone el médico al solicitar; la
-- marcada sube sola al principio de consulta externa, y Piso sigue antes.
--
--  · public.solicitudes_externa.prioritaria_en y prioritaria_por: cuándo y quién. Vacías: sin marcar. La auditoría guarda cada cambio.
--  · app.fn_prioritaria_externa(cirugía, sí o no): solo la jefatura (titular o suplente), mientras siga viva. Repetirla no cambia nada.
--    Al marcarla pierde el lugar que tuviera a mano, para que suba; si después la acomodan a mano, vale ese lugar.
--  · app.cola_externa: las marcadas, primero en el orden sugerido. app.ms_cola: «prioritaria» en cada renglón de externa.
--  · app.concentrado_solicitudes y app.concentrado_buscar traen «prioritaria_en», solo a la jefatura: en «Mis solicitudes», vacía.
--
-- Varias unidades: la función toma el servicio de la sesión y busca con él; los renglones ya son de su servicio y unidad.

alter table public.solicitudes_externa
  add column prioritaria_en timestamptz,
  add column prioritaria_por uuid,
  add constraint solicitudes_externa_prioritaria check ((prioritaria_en is null) = (prioritaria_por is null)),
  add constraint solicitudes_externa_prioritaria_por foreign key (prioritaria_por, servicio_id)
    references public.personal (id, servicio_id);
create index on public.solicitudes_externa (prioritaria_por, servicio_id) where prioritaria_por is not null;
comment on column public.solicitudes_externa.prioritaria_en is
  'Cuándo la marcó la jefatura como prioritaria; vacía, sin marcar. No es la prioridad del médico (cirugias.prioridad_solicitada).';

create function app.fn_prioritaria_externa(p_cirugia uuid, p_prioritaria boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  c public.cirugias;
  se public.solicitudes_externa;
begin
  if not coalesce(app.es_jefe(), false) then
    raise exception 'Solo la jefatura marca una solicitud como prioritaria' using errcode = '42501';
  end if;
  if p_prioritaria is null then
    raise exception 'Revisa los datos' using errcode = '22023';
  end if;
  select x.* into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.origen = 'externa'
     for update;
  select x.* into se from public.solicitudes_externa x
   where x.cirugia_id = c.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
     for update;
  if se.id is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  if (se.prioritaria_en is not null) = p_prioritaria then
    return jsonb_build_object('prioritaria_en', se.prioritaria_en);
  end if;
  if c.estado not in ('en_cola', 'programada', 'suspendida') then
    raise exception 'Esta solicitud ya se cerró' using errcode = 'P0001', hint = 'cerrada';
  end if;
  update public.solicitudes_externa
     set prioritaria_en = case when p_prioritaria then now() end, prioritaria_por = case when p_prioritaria then v_yo end
   where id = se.id
  returning * into se;
  if p_prioritaria then
    update public.cola_orden set anulado_en = now()
     where servicio_id = v_servicio and unidad_id = v_unidad and cola = 'externa' and cirugia_id = c.id and anulado_en is null;
  end if;
  return jsonb_build_object('prioritaria_en', se.prioritaria_en);
end $$;
revoke all on function app.fn_prioritaria_externa(uuid, boolean) from public, anon;
grant execute on function app.fn_prioritaria_externa(uuid, boolean) to authenticated;

do $$
declare
  x record;
  def text;
begin
  for x in select * from (values
    ('app.cola_externa()', $a$           se.enviada_el, se.declarado_en as enviada_en, cx.prioridad_solicitada as prioritaria,$a$,
     $d$           se.enviada_el, se.declarado_en as enviada_en, cx.prioridad_solicitada as prioritaria,
           se.prioritaria_en is not null as de_la_jefatura,$d$),
    ('app.cola_externa()', $a$         (row_number() over (order by
$a$, $d$         (row_number() over (order by k.de_la_jefatura desc,
$d$),
    ('app.ms_cola()', $a$'urgente', coalesce(r.prioritaria, false));$a$,
     $d$'urgente', coalesce(r.prioritaria, false),
      'prioritaria', exists (select from public.solicitudes_externa se
                              where se.id = r.solicitud_id and se.unidad_id = v_unidad and se.prioritaria_en is not null));$d$),
    ('app.concentrado_solicitudes(integer, boolean)', $a$jsonb_build_object('observaciones', ($a$, $d$jsonb_build_object('prioritaria_en', (
                select se.prioritaria_en from public.solicitudes_externa se where se.id = d.solicitud_id and se.servicio_id = v_servicio
                   and not p_mias), 'observaciones', ($d$),
    ('app.concentrado_buscar(text, integer, boolean)', $a$jsonb_build_object('observaciones', ($a$, $d$jsonb_build_object('prioritaria_en', (
                select se.prioritaria_en from public.solicitudes_externa se where se.id = d.solicitud_id and se.servicio_id = v_servicio
                   and not p_mias), 'observaciones', ($d$)
  ) v (f, antes, despues) loop
    def := pg_get_functiondef(x.f::regprocedure);
    if (length(def) - length(replace(def, x.antes, ''))) <> length(x.antes) then
      raise exception '1495: % cambió: %', x.f, x.antes;
    end if;
    execute replace(def, x.antes, x.despues);
  end loop;
end $$;

comment on function app.fn_prioritaria_externa(uuid, boolean) is
  'guardado: manda lo contrario de lo que se ve; si otra persona ya la dejó así, no cambia nada';
