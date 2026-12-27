-- 1450 · En la guardia solo suple quien ese día está en su rotación, y quien ya la hizo alcanza a entregarla (pedido 117).
--
-- · Si al suplente le acortan la rotación, deja de contar en la agenda ese día y sale el aviso de siempre: falta gente en la
--   guardia. Nada se borra: si se la regresan, vuelve a contar. A quien está fuera de sus fechas ya no se le puede poner.
-- · Si Jefatura quita, o acorta, la ausencia de quien faltó cuando esa guardia ya empezó, el suplente la termina y la entrega:
--   conserva su acceso hasta la hora de corte. Es la regla que ya tenía cuando dan de baja a quien falta (1437).
--
-- Varias unidades: el servicio llega de la función que llama, que lo toma de la sesión; el día y la hora, del reloj de su hospital.

-- ¿Ese día está en su rotación, la de ahora o una anterior? Sin fechas, siempre.
create function app.rota_ese_dia(p_servicio uuid, p_persona uuid, p_dia date) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.residentes r
                  where r.personal_id = p_persona and r.servicio_id = p_servicio
                    and p_dia between coalesce(r.inicio_rotacion, '-infinity') and coalesce(r.fin_rotacion, 'infinity'))
      or exists (select from public.rotaciones_residente x
                  where x.residente_id = p_persona and x.servicio_id = p_servicio and x.anulado_en is null
                    and p_dia between coalesce(x.inicio, '-infinity') and x.fin)
$$;
revoke all on function app.rota_ese_dia(uuid, uuid, date) from public, anon, authenticated, service_role;

-- La jefatura no ve al suplente que ya no cuenta, pero su renglón sigue ahí. Quien vio «nadie» vio eso: con lo guardado chocaría
-- sin que nadie más lo hubiera cambiado. Regresa lo visto con ese suplente en su lugar; si vio a alguien, igual.
create function app.agenda_visto_de_guardia(p_servicio uuid, p_dia date, p_visto jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when p_visto = 'null' and app.agenda_guardia(p_servicio, p_dia, null, false) -> 'suplente' = 'null'
              then coalesce((select to_jsonb(s.residente_id) from public.suplencias_guardia s where s.servicio_id = p_servicio and s.dia = p_dia), p_visto)
              else p_visto end
$$;
revoke all on function app.agenda_visto_de_guardia(uuid, date, jsonb) from public, anon, authenticated, service_role;

do $$
declare
  c record;
  v text;
begin
  for c in select * from (values
    ('app.agenda_guardia(uuid, date, jsonb, boolean)',
     '     where s.servicio_id = p_servicio and s.dia = p_dia
',
     '     where s.servicio_id = p_servicio and s.dia = p_dia and app.rota_ese_dia(p_servicio, p.id, p_dia)
'),
    ('app.agenda_poner_suplente_guardia(public.personal, date, uuid, jsonb, boolean)',
     '  if p_residente is not null then
    v_guardia :=',
     '  if p_residente is not null then
    if not app.rota_ese_dia(j.servicio_id, p_residente, p_dia) then
      raise exception ''Ese día no está en su rotación'' using errcode = ''P0001'', hint = ''fuera_de_su_rotacion'';
    end if;
    v_guardia :='),
    -- Antes de mover la ausencia: es lo que se veía al abrir.
    ('app.fn_guardar_ausencia(uuid, uuid, jsonb, jsonb, jsonb, uuid)',
     '  -- El renglón de la persona pone en fila',
     '  if jsonb_typeof(p_visto -> ''guardias'') = ''object'' then
    p_visto := p_visto || jsonb_build_object(''guardias'', (select coalesce(jsonb_object_agg(x.key, app.agenda_visto_de_guardia(j.servicio_id, x.key::date, x.value)), ''{}'')
                                                            from jsonb_each(p_visto -> ''guardias'') x where p_guardias ? x.key));
  end if;
  -- El renglón de la persona pone en fila'),
    -- En la hoja de una ausencia que ya existe se puede cambiar solo el suplente de la guardia: de la ausencia no viene nada.
    ('app.fn_guardar_ausencia(uuid, uuid, jsonb, jsonb, jsonb, uuid)',
     '  perform app.agenda_exigir_datos(p_datos, ''{tipo,desde,hasta,suplente,cubre}'', p_id is null);
',
     '  if p_id is null or p_datos is distinct from ''{}'' or coalesce(p_guardias, ''{}'') = ''{}'' then
    perform app.agenda_exigir_datos(p_datos, ''{tipo,desde,hasta,suplente,cubre}'', p_id is null);
  end if;
'),
    ('app.fn_guardar_ausencia(uuid, uuid, jsonb, jsonb, jsonb, uuid)',
     'v_nuevo := (select jsonb_object_agg(k, v_todo -> k) from jsonb_object_keys(p_datos) k);',
     'v_nuevo := (select coalesce(jsonb_object_agg(k, v_todo -> k), ''{}'') from jsonb_object_keys(p_datos) k);'),
    ('app.fn_suplente_de_guardia(date, uuid, jsonb, uuid)',
     '  perform app.agenda_poner_suplente_guardia(',
     '  if p_visto ? ''residente'' then
    p_visto := p_visto || jsonb_build_object(''residente'', app.agenda_visto_de_guardia(j.servicio_id, p_dia, p_visto -> ''residente''));
  end if;
  perform app.agenda_poner_suplente_guardia('),
    -- Quien no cuenta ese día como suplente no detiene que se recorra su inicio.
    ('app.fn_cambiar_periodo(uuid, boolean, date, date, jsonb, uuid)',
     '         and app.suple_ese_dia(j.servicio_id, p_residente, s.dia))',
     '         and app.rota_ese_dia(j.servicio_id, p_residente, s.dia) and app.suple_ese_dia(j.servicio_id, p_residente, s.dia))')) x (funcion, antes, ahora)
  loop
    v := pg_get_functiondef(c.funcion::regprocedure);
    if length(v) - length(replace(v, c.antes, '')) <> length(c.antes) then
      raise exception '% ya no es la que se esperaba', c.funcion;
    end if;
    execute replace(v, c.antes, c.ahora);
  end loop;
end $$;

-- Una fecha de esa ausencia justo antes de un cambio: la que guardó él o el siguiente que la movió; si ninguno, la de ahora.
create function app.ausencia_antes_de(p_servicio uuid, p_ausencia uuid, p_cambio bigint, p_campo text, p_ahora date) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select b.antes ->> p_campo from auditoria.cambios b
                    where b.tabla = 'public.ausentismos' and b.registro_id = p_ausencia and b.servicio_id = p_servicio and b.operacion = 'U'
                      and b.id >= p_cambio and p_campo = any (b.campos) order by b.id limit 1)::date, p_ahora)
$$;
revoke all on function app.ausencia_antes_de(uuid, uuid, bigint, text, date) from public, anon, authenticated, service_role;

-- ¿Ese día falta, o faltaba cuando esa guardia ya había empezado y después le quitaron o le acortaron la ausencia? Si ese día
-- «la cubre», sí vino.
create function app.falto_ese_dia(p_servicio uuid, p_persona uuid, p_dia date) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (
    select from public.ausentismos x
     where x.personal_id = p_persona and x.servicio_id = p_servicio
       and ((x.anulado_en is null and p_dia between x.desde and x.hasta and p_dia <> all (x.cubre_dias))
            -- En lo que había antes de cada cambio solo viene lo que cambió; lo demás era lo que dice el cambio siguiente, o lo de ahora.
            or exists (select from auditoria.cambios b
                        where b.tabla = 'public.ausentismos' and b.registro_id = x.id and b.servicio_id = p_servicio and b.operacion = 'U'
                          and b.campos && '{desde,hasta,anulado_en}' and b.antes ->> 'anulado_en' is null
                          and app.dia_de_guardia_de(p_servicio, b.ocurrido_en) >= p_dia
                          and p_dia between app.ausencia_antes_de(p_servicio, x.id, b.id, 'desde', x.desde) and app.ausencia_antes_de(p_servicio, x.id, b.id, 'hasta', x.hasta)
                          and p_dia <> all (x.cubre_dias))))
$$;
revoke all on function app.falto_ese_dia(uuid, uuid, date) from public, anon, authenticated, service_role;

-- Igual que en la 1437, salvo quien falta.
create or replace function app.suple_ese_dia(p_servicio uuid, p_persona uuid, p_dia date) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return exists (select from public.suplencias_guardia s
                  where s.servicio_id = p_servicio and s.dia = p_dia and s.residente_id = p_persona)
     and not exists (select from public.ausentismos x
                      where x.personal_id = p_persona and x.servicio_id = p_servicio and x.anulado_en is null
                        and p_dia between x.desde and x.hasta)
     and exists (select from app.guardia_del_dia(p_servicio, p_dia) d
                   join public.guardia_asignaciones a on a.guardia_id = d.guardia_id and a.servicio_id = p_servicio
                    and a.anulado_en is null and a.desde <= p_dia and (a.hasta is null or a.hasta >= p_dia)
                   join public.personal p on p.id = a.residente_id and p.servicio_id = p_servicio
                   join public.residentes r on r.personal_id = p.id and r.servicio_id = p_servicio
                    and (r.fin_rotacion is null or r.fin_rotacion >= p_dia)
                  -- Activo, o dado de baja con esa guardia ya empezada.
                  where app.falto_ese_dia(p_servicio, p.id, p_dia)
                    and (p.activo or app.dia_de_guardia_de(p_servicio,
                          (select max(b.ocurrido_en) from auditoria.cambios b
                            where b.tabla = 'public.personal' and b.registro_id = p.id and b.servicio_id = p_servicio
                              and b.campos && '{activo}')) >= p_dia));
end $$;

-- Igual que en la 1409, salvo la guardia que ya empezó y aún no se entrega: ahí el suplente se queda.
create or replace function app.agenda_soltar_suplentes(j public.personal, p_desde date, p_hasta date) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  -- Siempre por día: dos guardados a la vez se esperan, no se traban.
  perform 1 from public.suplencias_guardia s
    where s.servicio_id = j.servicio_id and s.dia between p_desde and p_hasta order by s.dia for update;
  update public.suplencias_guardia s set residente_id = null
   where s.servicio_id = j.servicio_id and s.dia between p_desde and p_hasta and s.residente_id is not null
     and not (s.dia <= app.dia_de_guardia_de(j.servicio_id, now()) and now() < app.limite_entrega(j.servicio_id, s.dia + 1)
              and app.suple_ese_dia(j.servicio_id, s.residente_id, s.dia))
     and not exists (select from app.guardia_del_dia(j.servicio_id, s.dia) g
                      cross join lateral app.cobertura_personas(j.servicio_id, s.dia, g.guardia_id) c where c.ausente);
end $$;
