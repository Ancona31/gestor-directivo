-- 1463 · En la colegiada, quien no es de un servicio de Argus ve y toca lo que el jefe de ese servicio ya subió (pedido
-- 2026-12-29-125; docs/especificacion/quirofano-colegiada.md). Ángel, 29-dic: un médico de la colegiada ve y toca solo lo que su
-- jefe ya subió. La que tiene lugar en la mesa cuenta como subida mientras lo conserve; la de una sala propia, que se programa en
-- «Mi servicio», no.
--
-- La regla queda en cuatro funciones y las de la mesa la preguntan:
--  · app.mesa_de_su_servicio: la cirugía es del servicio de la sesión, también en Argus. Contesta siempre sí o no.
--  · app.mesa_subida: su jefe la subió o tiene lugar en la mesa (de un internado, la que está programada).
--    Las pendientes de la colegiada nacen a la vista.
--  · app.mesa_la_toca: es suya, o es de su servicio del hospital y ya se subió.
--  · app.mesa_ve: si se enseña con nombre a quien mira la mesa.
-- Quien modera ve los requisitos, los cambia o adelanta en lo subido y en lo que ya tiene lugar en la mesa; para apartar y completar
-- el código ya se pedía. Subir y quitar de la colegiada sigue siendo del jefe.
--
-- Varias unidades: la unidad y el servicio salen de la sesión (app.mesa_sesion); las cuatro son internas, sin permiso de llamada.

create function app.mesa_de_su_servicio(s jsonb, p_sh uuid, p_servicio_argus uuid) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(p_sh::text = s ->> 'sh' and (p_servicio_argus is null or p_servicio_argus::text = s ->> 'argus'), false)
$$;

create or replace function app.mesa_es_suyo(c jsonb, p_sh uuid, p_servicio_argus uuid) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(c ->> 'rol' = 'jefe', false) and app.mesa_de_su_servicio(c, p_sh, p_servicio_argus)
$$;

create function app.mesa_subida(p_unidad uuid, p_ref_tipo text, p_ref_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(p_ref_tipo = 'pendiente', false)
      or exists (select from public.mesa_cirugia_datos d
                  where d.unidad_id = p_unidad and d.subida_en is not null and p_ref_tipo in ('cirugia', 'estancia')
                    and (d.ref_tipo, d.ref_id) in (
                      select r ->> 'tipo', (r ->> 'id')::uuid from app.mesa_ref_normal(p_unidad, p_ref_tipo, p_ref_id) r
                       where p_ref_id is not null))
      or exists (select from public.programaciones_quirofano p
                   join public.cirugias x on x.id = p.cirugia_id and x.servicio_id = p.servicio_id
                  where p.unidad_id = p_unidad and p.liberada_en is null and (p.origen <> 'mi_servicio' or p.ciclo_id is not null)
                    and case p_ref_tipo when 'cirugia' then x.id = p_ref_id
                                         when 'estancia' then x.estancia_id = p_ref_id and x.estado = 'programada' end)
$$;

create function app.mesa_la_toca(c jsonb, p_sh uuid, p_servicio_argus uuid, p_ref_tipo text, p_ref_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.mesa_es_suyo(c, p_sh, p_servicio_argus)
      or (c ->> 'argus' is null and app.mesa_es_suyo(c, p_sh, null)
          and app.mesa_subida((c ->> 'unidad')::uuid, p_ref_tipo, p_ref_id))
$$;

-- Con «lector», el servicio de la sesión es el suyo en Argus: ve los nombres de lo de su servicio, como antes.
create function app.mesa_ve(s jsonb, p_sh uuid, p_ref_tipo text, p_ref_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((s ->> 'moderador')::boolean, false)
      or (app.mesa_ve_nombre(s, p_sh)
          and (s ->> 'argus' is not null or s ->> 'rol' = 'lector' or p_ref_id is null
               or app.mesa_subida((s ->> 'unidad')::uuid, p_ref_tipo, p_ref_id)))
$$;

revoke all on function app.mesa_de_su_servicio(jsonb, uuid, uuid), app.mesa_subida(uuid, text, uuid),
  app.mesa_la_toca(jsonb, uuid, uuid, text, uuid), app.mesa_ve(jsonb, uuid, text, uuid) from public, anon, authenticated;

-- Cada función conserva su versión viva: solo cambia el renglón que decide.
do $$
declare
  x record;
  def text;
begin
  for x in select * from (values
    -- ── Tocar ──
    ('app.mesa_tomar(jsonb, uuid, integer)',
     $a$not app.mesa_es_suyo(c, p.servicio_hospital_id, case when p.cirugia_id is not null then p.servicio_id end)$a$,
     $d$not app.mesa_la_toca(c, p.servicio_hospital_id, case when p.cirugia_id is not null then p.servicio_id end, 'cirugia', p.cirugia_id)$d$),
    ('app.fn_mesa_responder_peticion(uuid, boolean)',
     $a$not app.mesa_es_suyo(c, p.servicio_hospital_id, case when p.cirugia_id is not null then p.servicio_id end)$a$,
     $d$not app.mesa_la_toca(c, p.servicio_hospital_id, case when p.cirugia_id is not null then p.servicio_id end, 'cirugia', p.cirugia_id)$d$),
    ('app.fn_mesa_responder_propuesta(uuid, boolean)',
     $a$not app.mesa_es_suyo(c, p.servicio_hospital_id, case when p.cirugia_id is not null then p.servicio_id end)$a$,
     $d$not app.mesa_la_toca(c, p.servicio_hospital_id, case when p.cirugia_id is not null then p.servicio_id end, 'cirugia', p.cirugia_id)$d$),
    ('app.fn_mesa_pedir_lugar(uuid, text, uuid, uuid)',
     $a$not app.mesa_es_suyo(c, (pr ->> 'servicio_hospital_id')::uuid,
                             case when r ->> 'tipo' <> 'pendiente' then (pr ->> 'servicio_id')::uuid end)$a$,
     $d$not app.mesa_la_toca(c, (pr ->> 'servicio_hospital_id')::uuid,
                             case when r ->> 'tipo' <> 'pendiente' then (pr ->> 'servicio_id')::uuid end, r ->> 'tipo', (r ->> 'id')::uuid)$d$),
    ('app.mesa_apartar_interno(jsonb, text, uuid, uuid, date, public.turno_quirurgico, integer, boolean, integer, boolean, uuid, jsonb)',
     $a$not app.mesa_es_suyo(c, v_sh, case when r ->> 'tipo' <> 'pendiente' then (pr ->> 'servicio_id')::uuid end)$a$,
     $d$not app.mesa_la_toca(c, v_sh, case when r ->> 'tipo' <> 'pendiente' then (pr ->> 'servicio_id')::uuid end, r ->> 'tipo', (r ->> 'id')::uuid)$d$),
    ('app.mesa_apartar_interno(jsonb, text, uuid, uuid, date, public.turno_quirurgico, integer, boolean, integer, boolean, uuid, jsonb)',
     $a$if r ->> 'tipo' <> 'pendiente' and v_sh::text is distinct from c ->> 'sh'$a$,
     $d$if r ->> 'tipo' <> 'pendiente' and not app.mesa_de_su_servicio(c, v_sh, (pr ->> 'servicio_id')::uuid)$d$),
    ('app.fn_mesa_completar_codigo(text, uuid, text, text, text, text, jsonb, uuid)',
     $a$not app.mesa_es_suyo(c, v_sh, (pr ->> 'servicio_id')::uuid)$a$,
     $d$not app.mesa_la_toca(c, v_sh, (pr ->> 'servicio_id')::uuid, r ->> 'tipo', (r ->> 'id')::uuid)$d$),
    ('app.fn_mesa_completar_codigo(text, uuid, text, text, text, text, jsonb, uuid)',
     $a$if v_sh::text is distinct from c ->> 'sh'
       and not exists$a$,
     $d$if not app.mesa_de_su_servicio(c, v_sh, (pr ->> 'servicio_id')::uuid)
       and not exists$d$),
    ('app.fn_mesa_requisitos(text, uuid, jsonb, integer, jsonb, uuid)',
     $a$  v_suyo := app.mesa_es_suyo(c, (pr ->> 'servicio_hospital_id')::uuid,
                             case when r ->> 'tipo' <> 'pendiente' then (pr ->> 'servicio_id')::uuid end);
  if not v_suyo and not coalesce((c ->> 'moderador')::boolean, false) then$a$,
     $d$  v_suyo := app.mesa_la_toca(c, (pr ->> 'servicio_hospital_id')::uuid,
                             case when r ->> 'tipo' <> 'pendiente' then (pr ->> 'servicio_id')::uuid end, r ->> 'tipo', (r ->> 'id')::uuid);
  if not v_suyo and not (coalesce((c ->> 'moderador')::boolean, false)
                         and (pr ->> 'estado' = 'programada' or app.mesa_subida(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid)
                              or app.mesa_de_su_servicio(c, (pr ->> 'servicio_hospital_id')::uuid, (pr ->> 'servicio_id')::uuid))) then$d$),
    ('app.fn_mesa_adelantar(text, uuid, boolean, jsonb, uuid)',
     $a$if not coalesce((pr ->> 'existe')::boolean, false) or pr ->> 'servicio_hospital_id' is null then$a$,
     $d$if not coalesce((pr ->> 'existe')::boolean, false) or pr ->> 'servicio_hospital_id' is null
     or not (pr ->> 'estado' = 'programada' or app.mesa_subida(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid)
             or app.mesa_de_su_servicio(c, (pr ->> 'servicio_hospital_id')::uuid, (pr ->> 'servicio_id')::uuid)) then$d$),

    -- ── Ver ──
    ('app.mesa_cola(uuid)', $a$    v_propia := h.id::text = s ->> 'sh';
    v_ver := v_mod or v_propia;$a$,
     $d$    v_propia := app.mesa_de_su_servicio(s, h.id, h.servicio_argus_id);
    v_ver := v_mod or h.id::text = s ->> 'sh';$d$),
    ('app.mesa_cirugias(date)', $a$(v_moderador or p.servicio_hospital_id = v_sh)$a$,
     $d$(v_moderador or p.servicio_hospital_id = v_sh and app.mesa_ve(s, v_sh, 'cirugia', p.cirugia_id))$d$),
    ('app.mesa_semana(date)', $a$app.mesa_ve_nombre(s, p.servicio_hospital_id)$a$,
     $d$app.mesa_ve(s, p.servicio_hospital_id, 'cirugia', p.cirugia_id)$d$),
    ('app.mesa_turno_json_1155_con(jsonb, uuid, date, public.turno_quirurgico, jsonb, jsonb, boolean)',
     $a$app.mesa_ve_nombre(s, p.servicio_hospital_id)$a$, $d$app.mesa_ve(s, p.servicio_hospital_id, 'cirugia', p.cirugia_id)$d$),
    ('app.mesa_peticion_json(jsonb, public.mesa_peticiones)', $a$app.mesa_ve_nombre(s, k.pide_servicio_hospital_id)$a$,
     $d$app.mesa_ve(s, k.pide_servicio_hospital_id, k.ref_tipo, k.ref_id)$d$),
    ('app.mesa_bandeja()', $a$k.estado = 'pendiente' and p.servicio_hospital_id::text = s ->> 'sh')$a$,
     $d$k.estado = 'pendiente' and p.servicio_hospital_id::text = s ->> 'sh'
         and app.mesa_ve(s, p.servicio_hospital_id, 'cirugia', p.cirugia_id))$d$),
    ('app.mesa_bandeja()', $a$p.aceptacion = 'pendiente'
         and p.servicio_hospital_id::text = s ->> 'sh')$a$,
     $d$p.aceptacion = 'pendiente'
         and p.servicio_hospital_id::text = s ->> 'sh' and app.mesa_ve(s, p.servicio_hospital_id, 'cirugia', p.cirugia_id))$d$)
  ) v (f, antes, despues) loop
    def := pg_get_functiondef(x.f::regprocedure);
    if strpos(def, x.antes) = 0 then
      raise exception '1463: % cambió: %', x.f, x.antes;
    end if;
    execute replace(def, x.antes, x.despues);
  end loop;
end $$;

-- El tablero y el panel de antes ya no los usa ninguna pantalla: quedan sin permiso de llamada.
revoke execute on function app.tablero_colegiado(date, date), app.panel_colegiada(uuid) from authenticated;
