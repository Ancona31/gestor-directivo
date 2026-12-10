-- 0817 · Acceso: arreglos de auditoría de los códigos de 8 números (0816). Origen: auditoría de la
-- tanda «acceso-telegram-base» y la tanda de pantallas «acceso-telegram-pantallas»
-- (docs/especificacion/origen/acceso.md «Códigos por Telegram (10 dic 2026)»).
--
-- 1. app.comprobar_codigo (parte de 0816): al quinto fallo de una persona se registra
--    'codigo_anulado_fallos' y se avisa (a la jefatura y, si tiene un equipo abierto, a la persona)
--    SOLO si de verdad se anuló algún código vigente. Antes avisaba «Anulamos el código de X» aunque
--    X no tuviera código: cualquiera que supiera un nombre podía llenar de avisos a la jefatura. La
--    respuesta sigue siendo la misma ('anulado', restantes 0) para todos: nunca dice si la persona
--    tenía código.
-- 2. Las cuentas de fallos caducan cada día (UTC), igual para la persona que existe
--    (privado.codigo_fallos: cuenta desde el primer fallo del día) y para la que no
--    (privado.limites_intentos, clave 'codigo_persona:<unidad>:<persona>', ventana = el día; antes
--    'epoch', que nunca caducaba). Así las respuestas siguen siendo iguales entre la persona con
--    código, la sin código y la inexistente. Las filas 'epoch' que ya había se borran.
-- 3. app.mantener_accesos_servicio (parte de 0808; la tarea diaria, servicio por servicio): además
--    borra las cuentas 'codigo_persona:' de la unidad del servicio de días anteriores.
-- 4. app.accesos_del_servicio() y app.personas_de_la_colegiada() (partes de 0816, MISMA firma):
--    estado nuevo 'codigo_anulado' para quien aún no tiene PIN que sirva (sin PIN o con el PIN
--    apagado), no tiene código vigente y su último código se anuló por 5 intentos fallidos. En la
--    pantalla: «Código anulado: mándale otro». Es como el moderador se entera (no tiene bandeja de
--    avisos); la jefatura del anfitrión recibe además el aviso.

-- ── 1 y 2. Comprobar el código ─────────────────────────────────────────────────
create or replace function app.comprobar_codigo(p_unidad uuid, p_persona uuid, p_huella bytea,
                                                out resultado text, out codigo_id uuid,
                                                out nombre text, out tipo text, out restantes integer)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
  k privado.codigos_acceso;
  v_fallos integer;
  v_anulados integer;
  v_clave text;
  v_dia timestamptz := date_trunc('day', now(), 'UTC');
  v_marca text := to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISSMS');
begin
  if p_unidad is null then
    resultado := 'incorrecto';
    restantes := 4;
    return;
  end if;
  if p_persona is not null then
    select x.* into p from public.personal x
     where x.id = p_persona and x.unidad_id = p_unidad and x.activo
       and app.persona_de_entrada(x.id, p_unidad)
       and (app.fin_de_acceso(x.id) is null or app.fin_de_acceso(x.id) >= app.hoy_del_servicio(x.servicio_id));
  end if;
  if p.id is not null then
    -- Solo los de ESA persona. El vigente si lo hay; si no, el más reciente con esa huella.
    select c.* into k from privado.codigos_acceso c
     where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.unidad_id = p_unidad
       -- 0815: la huella de la pimienta vigente y, rotando, la de la anterior detrás.
       and c.huella in (substring(p_huella from 1 for 32), substring(p_huella from 33 for 32))
     order by (c.usado_en is null and c.anulado_en is null) desc, c.creado_en desc
     limit 1;
  end if;

  if k.id is not null then
    if k.anulado_en is not null then
      resultado := case when k.anulado_motivo = 'fallos' then 'anulado' else 'vencido' end;
    elsif k.usado_en is not null or (k.tipo = 'alta' and app.tiene_pin_v2(p.id)) then
      resultado := 'usado';
    elsif k.vence_en <= now() then
      resultado := 'vencido';
    else
      resultado := 'ok';
      codigo_id := k.id;
      nombre := p.nombre_completo;
      tipo := k.tipo;
      delete from privado.codigo_fallos f where f.personal_id = p.id;
    end if;
    if resultado = 'anulado' then
      restantes := 0;
    end if;
    return;
  end if;

  -- Fallo: cuenta contra esa persona (con candado de su fila: cinco a la vez anulan una vez). La
  -- cuenta de un día anterior empieza de nuevo.
  if p.id is not null then
    insert into privado.codigo_fallos as f (personal_id, unidad_id, servicio_id, fallos)
    values (p.id, p.unidad_id, p.servicio_id, 1)
    on conflict (personal_id) do update
      set fallos = case when f.actualizado_en >= v_dia then f.fallos + 1 else 1 end,
          actualizado_en = now()
    returning f.fallos into v_fallos;
    perform app.registrar_evento_acceso(p.servicio_id, 'codigo_fallido', p.id, null,
                                        format('intento %s de 5', v_fallos));
    if v_fallos >= 5 then
      update privado.codigo_fallos f set fallos = 0, actualizado_en = now() where f.personal_id = p.id;
      update privado.codigos_acceso c set anulado_en = now(), anulado_motivo = 'fallos'
       where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.unidad_id = p.unidad_id
         and c.usado_en is null and c.anulado_en is null;
      get diagnostics v_anulados = row_count;
      -- Solo si había algo que anular: un nombre sin código no llena de avisos a nadie.
      if v_anulados > 0 then
        perform app.registrar_evento_acceso(p.servicio_id, 'codigo_anulado_fallos', p.id, null,
                                            '5 intentos fallidos con su código');
        perform app.fn_notificar(p.servicio_id, 'codigo_anulado', 'atencion',
          format('Anulamos el código de %s', p.nombre_completo),
          'codigo_anulado:jefatura:' || p.id::text || ':' || v_marca,
          'Hubo 5 intentos fallidos con su código. Mándale uno nuevo.', null, 'personal', p.id);
        if exists (select from public.sesiones_dispositivo s
                    where s.personal_declarado_id = p.id and s.servicio_id = p.servicio_id
                      and s.nombre_fijo and s.revocada_en is null) then
          perform app.fn_notificar(p.servicio_id, 'codigo_anulado', 'atencion',
            'Anulamos tu código para entrar',
            'codigo_anulado:persona:' || p.id::text || ':' || v_marca,
            'Hubo 5 intentos fallidos con tu código. ¿No fuiste tú? Avisa a la jefatura.', p.id,
            'personal', p.id);
        end if;
      end if;
      resultado := 'anulado';
      restantes := 0;
      return;
    end if;
  else
    v_clave := 'codigo_persona:' || p_unidad::text || ':' || coalesce(p_persona::text, '-');
    delete from privado.limites_intentos l where l.clave = v_clave and l.ventana < v_dia;
    insert into privado.limites_intentos as l (clave, ventana, conteo)
    values (v_clave, v_dia, 1)
    on conflict on constraint limites_intentos_pkey do update set conteo = l.conteo + 1
    returning l.conteo into v_fallos;
    if v_fallos >= 5 then
      update privado.limites_intentos l set conteo = 0 where l.clave = v_clave and l.ventana = v_dia;
      resultado := 'anulado';
      restantes := 0;
      return;
    end if;
  end if;
  resultado := 'incorrecto';
  restantes := 5 - v_fallos;
end $$;

-- Las de 0816 no caducaban.
delete from privado.limites_intentos l
 where l.clave like 'codigo_persona:%' and l.ventana = 'epoch'::timestamptz;

-- ── 3. Tarea diaria (parte de 0808) ────────────────────────────────────────────
create or replace function app.mantener_accesos_servicio(p_servicio uuid)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  hoy date := app.hoy_del_servicio(p_servicio);
  v_unidad uuid := (select s.unidad_id from public.servicios s where s.id = p_servicio);
  r record;
  n integer := 0;
begin
  for r in
    select s.* from public.sesiones_dispositivo s
     where s.servicio_id = p_servicio and s.revocada_en is null and app.estado_de_sesion(s) = 'cerrada'
  loop
    update public.sesiones_dispositivo set revocada_en = now() where id = r.id and revocada_en is null;
    perform app.registrar_evento_acceso(r.servicio_id,
      case when r.nombre_fijo and exists (select from public.personal p
                                           where p.id = r.personal_declarado_id and app.fin_de_acceso(p.id) < hoy)
           then 'acceso_vencido' else 'sesion_inactiva_cerrada' end,
      r.personal_declarado_id, r.id);
    n := n + 1;
  end loop;

  -- Transición terminada: los teléfonos de enlace personal sin migrar y las sesiones sin nombre
  -- del ámbito personal se cierran, y sus enlaces se apagan. La computadora del piso y los
  -- dispositivos compartidos de otros ámbitos siguen.
  if not app.transicion_vigente(p_servicio) then
    for r in
      select s.* from public.sesiones_dispositivo s
       where s.servicio_id = p_servicio and s.revocada_en is null and s.origen = 'enlace'
         and not s.compartida and s.migrada_en is null and (s.nombre_fijo or s.ambito = 'personal')
    loop
      update public.sesiones_dispositivo set revocada_en = now() where id = r.id and revocada_en is null;
      perform app.registrar_evento_acceso(r.servicio_id, 'sesion_inactiva_cerrada', r.personal_declarado_id,
                                          r.id, 'los enlaces se apagaron');
      n := n + 1;
    end loop;
    update privado.enlaces_acceso e set revocado_en = now()
     where e.servicio_id = p_servicio and e.revocado_en is null and not e.para_piso
       and (e.personal_id is not null or e.ambito = 'personal');
  end if;

  update privado.enlaces_acceso e set revocado_en = now()
    from public.personal p
   where e.personal_id = p.id and e.servicio_id = p_servicio and p.servicio_id = p_servicio
     and e.revocado_en is null and app.fin_de_acceso(p.id) < hoy;

  for r in
    select p.* from public.personal p
     where p.servicio_id = p_servicio and p.activo and app.fin_de_acceso(p.id) between hoy and hoy + 7
  loop
    perform app.fn_notificar(r.servicio_id, 'rotante_por_vencer', 'atencion',
      format('El acceso de %s termina el %s', r.nombre_completo, to_char(app.fin_de_acceso(r.id), 'DD/MM/YYYY')),
      'rotante_por_vencer:' || r.id::text || ':' || app.fin_de_acceso(r.id)::text,
      'Si sigue en el servicio, cambia su fecha de fin en la plantilla.', null, 'personal', r.id);
  end loop;

  -- 0817: las cuentas de fallos con código de personas que no existen en esta unidad, de días
  -- anteriores (app.comprobar_codigo ya no las usa).
  if v_unidad is not null then
    delete from privado.limites_intentos l
     where l.clave like 'codigo_persona:' || v_unidad::text || ':%'
       and l.ventana < date_trunc('day', now(), 'UTC');
  end if;
  return n;
end $$;

-- ── 4. Lecturas con «Código anulado» (partes de 0816, misma firma) ─────────────
create or replace function app.accesos_del_servicio()
returns table (personal_id uuid, nombre text, grupo text, estado text, tiene_pin boolean,
               codigo_tipo text, codigo_vence_en timestamptz, fin_acceso date,
               ultimo_ingreso timestamptz, equipos integer, falta_foto boolean,
               codigo_vencio_en timestamptz, tiene_telefono boolean, telefono_tapado text,
               envio_canal text, envio_estado text, envio_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return query
    with personas as (
      select p.id, p.nombre_completo, p.tipo::text as tipo, app.fin_de_acceso(p.id) as fin
        from public.personal p
       where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.activo
         and p.tipo in ('medico_base', 'residente')
    ), datos as (
      select x.*,
             k.hash is not null and k.version = 2 as con_v2,
             k.apagado_en is not null as apagado,
             cv.id as c_id, cv.tipo as c_tipo, cv.vence_en as c_vence,
             (select case when a.vence_en < now() then a.vence_en end from privado.codigos_acceso a
               where a.personal_id = x.id and a.servicio_id = v_servicio and a.tipo = 'alta'
                 and a.anulado_en is null and a.usado_en is null
               order by a.creado_en desc limit 1) as alta_vencio,
             (select a.anulado_motivo = 'fallos' from privado.codigos_acceso a
               where a.personal_id = x.id and a.servicio_id = v_servicio and a.unidad_id = v_unidad
               order by a.creado_en desc limit 1) as anulado_fallos,
             (select max(greatest(s.ultimo_uso_en, s.creado_en, act.actividad_en, act.desbloqueada_en))
                from public.sesiones_dispositivo s
                left join privado.actividad_sesiones act on act.sesion_id = s.id
               where s.personal_declarado_id = x.id and s.servicio_id = v_servicio and s.nombre_fijo) as uso_equipos,
             (select max(e.ocurrido_en) from public.eventos_acceso e
               where e.personal_id = x.id and e.servicio_id = v_servicio and e.tipo = 'desbloqueo_piso') as uso_piso,
             (select count(*)::integer from public.sesiones_dispositivo s
               where s.personal_declarado_id = x.id and s.servicio_id = v_servicio and s.nombre_fijo
                 and s.recordado and s.revocada_en is null and app.estado_de_sesion(s) <> 'cerrada') as n_equipos,
             exists (select from public.fotos_perfil f
                      where f.servicio_id = v_servicio and f.unidad_id = v_unidad and f.personal_id = x.id
                        and f.confirmada_en is not null and f.retirada_en is null) as con_foto,
             (select t.telefono from privado.telefonos_personal t
               where t.personal_id = x.id and t.servicio_id = v_servicio and t.unidad_id = v_unidad) as tel
        from personas x
        left join privado.pines k on k.personal_id = x.id
        left join lateral (
          select a.id, a.tipo, a.vence_en from privado.codigos_acceso a
           where a.personal_id = x.id and a.servicio_id = v_servicio
             and a.usado_en is null and a.anulado_en is null and a.vence_en > now()
           order by a.creado_en desc limit 1) cv on true
    )
    select d.id, d.nombre_completo, d.tipo,
           case when d.c_id is null and coalesce(d.anulado_fallos, false)
                     and not (coalesce(d.con_v2, false) and not d.apagado) then 'codigo_anulado'
                when coalesce(d.con_v2, false) and d.apagado then 'pin_apagado'
                when not coalesce(d.con_v2, false) and d.alta_vencio is not null then 'codigo_vencido'
                when not coalesce(d.con_v2, false) then 'falta_pin'
                when d.fin is not null then 'termina_rotacion'
                else 'activo' end,
           coalesce(d.con_v2, false) and not coalesce(d.apagado, false),
           d.c_tipo, d.c_vence, d.fin,
           nullif(greatest(coalesce(d.uso_equipos, '-infinity'), coalesce(d.uso_piso, '-infinity')), '-infinity'),
           d.n_equipos, d.tipo = 'residente' and not d.con_foto,
           case when not coalesce(d.con_v2, false) then d.alta_vencio end,
           d.tel is not null, app.telefono_tapado(d.tel),
           ev.canal, ev.estado, ev.creado_en
      from datos d
      left join lateral (
        select e.canal, e.estado, e.creado_en from public.envios_codigo e
         where e.codigo_id = d.c_id and e.servicio_id = v_servicio
         order by e.creado_en desc limit 1) ev on true
     order by d.nombre_completo, d.id;
end $$;

create or replace function app.personas_de_la_colegiada()
returns table (personal_id uuid, nombre text, grupo text, servicio_origen_nombre text, referencia uuid,
               activo boolean, estado text, tiene_pin boolean, codigo_tipo text,
               codigo_vence_en timestamptz, ultimo_ingreso timestamptz, equipos integer,
               codigo_vencio_en timestamptz, tiene_telefono boolean, telefono_tapado text,
               envio_canal text, envio_estado text, envio_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
begin
  return query
    with datos as (
      select p.id, p.nombre_completo, p.tipo::text as tipo, c.servicio_origen_nombre as origen,
             c.referencia_externa as ref, p.activo as act,
             k.hash is not null and k.version = 2 as con_v2,
             k.apagado_en is not null as apagado,
             cv.id as c_id, cv.tipo as c_tipo, cv.vence_en as c_vence,
             (select case when a.vence_en < now() then a.vence_en end from privado.codigos_acceso a
               where a.personal_id = p.id and a.servicio_id = v_anfitrion and a.tipo = 'alta'
                 and a.anulado_en is null and a.usado_en is null
               order by a.creado_en desc limit 1) as alta_vencio,
             (select a.anulado_motivo = 'fallos' from privado.codigos_acceso a
               where a.personal_id = p.id and a.servicio_id = v_anfitrion and a.unidad_id = m.unidad_id
               order by a.creado_en desc limit 1) as anulado_fallos,
             (select max(greatest(s.ultimo_uso_en, s.creado_en, act.actividad_en, act.desbloqueada_en))
                from public.sesiones_dispositivo s
                left join privado.actividad_sesiones act on act.sesion_id = s.id
               where s.personal_declarado_id = p.id and s.servicio_id = v_anfitrion and s.nombre_fijo) as uso,
             (select count(*)::integer from public.sesiones_dispositivo s
               where s.personal_declarado_id = p.id and s.servicio_id = v_anfitrion and s.nombre_fijo
                 and s.recordado and s.revocada_en is null and app.estado_de_sesion(s) <> 'cerrada') as n_equipos,
             (select t.telefono from privado.telefonos_personal t
               where t.personal_id = p.id and t.servicio_id = v_anfitrion and t.unidad_id = m.unidad_id) as tel
        from public.colegiada_miembros c
        join public.personal p on p.id = c.personal_id and p.servicio_id = c.servicio_id
                               and p.unidad_id = c.unidad_id
        left join privado.pines k on k.personal_id = p.id
        left join lateral (
          select a.id, a.tipo, a.vence_en from privado.codigos_acceso a
           where a.personal_id = p.id and a.servicio_id = v_anfitrion
             and a.usado_en is null and a.anulado_en is null and a.vence_en > now()
           order by a.creado_en desc limit 1) cv on true
       where c.servicio_id = v_anfitrion and c.unidad_id = m.unidad_id
    )
    select d.id, d.nombre_completo, d.tipo, d.origen,
           case when d.ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then d.ref::uuid end,
           d.act,
           case when not d.act then 'baja'
                when d.c_id is null and coalesce(d.anulado_fallos, false)
                     and not (coalesce(d.con_v2, false) and not d.apagado) then 'codigo_anulado'
                when coalesce(d.con_v2, false) and d.apagado then 'pin_apagado'
                when not coalesce(d.con_v2, false) and d.alta_vencio is not null then 'codigo_vencido'
                when not coalesce(d.con_v2, false) then 'falta_pin'
                else 'activo' end,
           coalesce(d.con_v2, false) and not coalesce(d.apagado, false),
           d.c_tipo, d.c_vence, d.uso, d.n_equipos,
           case when d.act and not coalesce(d.con_v2, false) then d.alta_vencio end,
           d.tel is not null, app.telefono_tapado(d.tel),
           ev.canal, ev.estado, ev.creado_en
      from datos d
      left join lateral (
        select e.canal, e.estado, e.creado_en from public.envios_codigo e
         where e.codigo_id = d.c_id and e.servicio_id = v_anfitrion
         order by e.creado_en desc limit 1) ev on true
     order by d.act desc, d.nombre_completo, d.id;
end $$;

-- ── Ejecución (misma lista en 999; sin cambios: mismas firmas) ──────────────────
revoke all on function app.comprobar_codigo(uuid, uuid, bytea) from public, anon, authenticated, service_role;
revoke all on function app.mantener_accesos_servicio(uuid) from public, anon, authenticated, service_role;
revoke all on function app.accesos_del_servicio() from public, anon, authenticated, service_role;
revoke all on function app.personas_de_la_colegiada() from public, anon, authenticated, service_role;
grant execute on function app.accesos_del_servicio() to authenticated;
grant execute on function app.personas_de_la_colegiada() to authenticated;
