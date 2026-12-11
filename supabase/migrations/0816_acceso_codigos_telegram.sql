-- 0816 · Acceso: códigos de 8 números atados a la persona, teléfono de la persona y bitácora de
-- envíos de códigos (Telegram, compartir a mano, hoja). Origen: docs/especificacion/origen/acceso.md
-- «Códigos por Telegram (10 dic 2026)»; maqueta docs/especificacion/origen/maquetas/acceso-telegram.html
-- (secciones 2, 4, 5 y 7); plan técnico docs/propuestas/acceso-plan-tecnico.md §9.
--
-- ═══ 1. Códigos de 8 números, atados a la persona ══════════════════════════════════════════════
-- · El servidor genera los dos códigos (alta, 7 días; PIN nuevo, 10 min) con 8 NÚMEROS (antes 8 y 6
--   letras y números). La huella NO cambia de fórmula: HMAC-SHA256(ACCESO_PIMIENTA, 'codigo:' ‖
--   CÓDIGO), 32 bytes (64 rotando la pimienta, 0815). Así el campo `huella` del contrato con
--   Quirófano (app.fn_alta_colegiada_en_bloque) y las funciones del jefe no cambian de forma.
-- · Lo que cambia es la búsqueda: el código ya no encuentra a la persona. Se elige primero a la
--   persona (búsqueda de nombre de la entrada) y el código se compara SOLO contra los de ESA
--   persona. Un número de 8 cifras suelto no dice nada (decidido en vez de meter la persona en el
--   HMAC: con la fórmula de siempre el contrato con Quirófano no se rompe y la protección es la
--   misma, porque la base nunca busca un código fuera de la persona elegida). La huella deja de ser
--   única por unidad (dos personas pueden tener el mismo número).
-- · Fallos por persona (privado.codigo_fallos): cada código equivocado cuenta contra esa persona; al
--   quinto se anulan sus códigos vigentes (anulado_motivo = 'fallos'), se registra
--   'codigo_anulado_fallos', se avisa a la jefatura (aviso sin destinatario sobre la persona) y a
--   la persona si tiene un equipo abierto. El contador vuelve a cero con un código correcto, con un
--   código nuevo (app.guardar_codigo) y tras anular. Una persona que no existe, de otra unidad o
--   sin acceso cuenta igual (en privado.limites_intentos, clave 'codigo_persona:…'), con las
--   mismas respuestas: nunca se dice si la persona tiene código.
-- · Los frenos de antes siguen: 20 / 10 min por equipo y unidad, 600 / h por unidad
--   (app.intento_de_codigo) y el de la IP en el servidor.
-- · Los códigos vigentes al aplicar esta migración eran de letras: ya no se pueden escribir y se
--   anulan (anulado_motivo = 'formato'); la jefatura manda otro.
--
--   app.revisar_codigo(p_hospital text, p_persona uuid, p_huella bytea, p_equipo bytea)
--     → (resultado text, nombre text, tipo text, restantes integer)       [solo service_role]
--     «Hola, [nombre]» antes de gastar el código. No lo gasta.
--   app.canjear_codigo(p_hospital text, p_persona uuid, p_huella bytea, p_equipo bytea,
--                      p_navegador text, p_ip inet)
--     → (resultado text, persona uuid, nombre text, tipo text, boleto text, restantes integer)
--                                                                         [solo service_role]
--     resultado (de las dos):
--       'ok'          código vigente de esa persona; nombre y tipo ('alta' | 'pin').
--       'incorrecto'  no es un código de esa persona (o la persona no existe, no es de este
--                     hospital o ya no tiene acceso): restantes = intentos que le quedan (1–4).
--       'anulado'     este intento fue el quinto (restantes = 0), o el código que escribió se anuló
--                     por 5 intentos fallidos.
--       'vencido'     el código es suyo pero venció, o la jefatura lo anuló o lo reemplazó.
--       'usado'       el código es suyo y ya se usó (o, el de alta, ya creó su PIN).
--     Errores: 22023 equipo o huella inválidos; 54000 demasiados intentos (equipo o unidad).
--   Se retiran app.revisar_codigo(text, bytea, bytea), app.canjear_codigo(text, bytea, bytea,
--   text, inet) y app.codigo_de(uuid, bytea).
--
-- ═══ 2. Teléfono de la persona ═════════════════════════════════════════════════════════════════
-- · privado.telefonos_personal: 10 dígitos (México; el +52 lo pone el servidor al enviar). Fuera de
--   public: ninguna política de personal lo deja ver. Un teléfono no puede estar en dos personas
--   activas del mismo servicio (se comprueba con candado por servicio y teléfono).
-- · Solo jefe o suplente (su gente de Piso) o el moderador (su colegiada):
--     app.telefono_de(p_persona uuid) → text                              [authenticated]
--       Completo, para la ficha y para el envío. Sin teléfono: nulo. Otro caso: 42501.
--     app.fn_poner_telefono(p_persona uuid, p_telefono text) → text       [authenticated]
--       Pone, cambia o (nulo o '') quita. Devuelve el tapado («···· 0177») o nulo. 22023 si no son
--       10 dígitos (acepta espacios, guiones, paréntesis y un +52 delante); 23505 si ya es de otra
--       persona activa del servicio. Registra 'telefono_cambiado' o 'telefono_quitado' (tapado).
-- · Alta en bloque con teléfono opcional:
--     app.fn_agregar_personas(p_nombres text[], p_huellas bytea[], p_grupo text, p_fin date,
--                             p_telefonos text[] default null) → la misma tabla de antes.
--       p_telefonos[i] es el del renglón i (nulo o '' = sin teléfono). Errores 22023 por renglón:
--       «Renglón 3: el teléfono lleva 10 números», «Renglones 2 y 5: el mismo teléfono»,
--       «Renglón 4: ese teléfono ya es de otra persona del servicio». Quien ya estaba no cambia.
--     app.fn_alta_colegiada_en_bloque(p_personas jsonb): MISMA firma y resultado (contrato con
--       Quirófano). Cada elemento admite el campo nuevo opcional "telefono" (texto); errores
--       22023 «Persona N: …» con las mismas reglas.
--
-- ═══ 3. Bitácora de envíos (public.envios_codigo) ══════════════════════════════════════════════
-- · Una fila por envío de un código: persona, tipo de código, canal ('telegram' | 'compartido' |
--   'hoja'), estado ('pendiente' | 'entregado' | 'sin_telegram' | 'fallo' | 'sin_saldo' |
--   'compartido'), identificador del proveedor, últimos 4 del teléfono, quién lo pidió y cuándo.
--   Nunca el código ni el teléfono completo. La lee la jefatura de su servicio (sin la
--   colegiada); el moderador, por función. Se escribe solo por función.
--     app.fn_registrar_envio(p_persona uuid, p_tipo text, p_canal text, p_estado text,
--                            p_proveedor_id text default null) → uuid      [authenticated]
--       Jefe/suplente o moderador. Ata el envío al código vigente de ese tipo (22023 si no hay).
--       Registra 'codigo_enviado'.
--     app.fn_actualizar_envio(p_envio uuid, p_estado text) → boolean       [authenticated]
--       Cambia el estado de un envío por Telegram (lo que diga después el proveedor).
--     app.envios_del_servicio(p_limite integer default 100)                 [authenticated]
--     app.envios_de_la_colegiada(p_limite integer default 100)              [authenticated]
--       → table (id, personal_id, nombre, tipo_codigo, canal, estado, telefono_final,
--                proveedor_id, pedido_por, creado_en, actualizado_en, vigente boolean)
-- · app.accesos_del_servicio() y app.personas_de_la_colegiada() agregan al final:
--   tiene_telefono boolean, telefono_tapado text, envio_canal text, envio_estado text,
--   envio_en timestamptz (el último envío del código vigente; nulos si no hay).

-- ── 0. Tipos de evento ─────────────────────────────────────────────────────────
do $$
declare
  v_tipos text[];
begin
  -- Desde 0810 la restricción es «tipo = any ('{…}'::text[])»: se leen los tipos del arreglo (o,
  -- si alguien la volvió a escribir como lista, de las comillas).
  select array_agg(distinct t order by t) into v_tipos
    from pg_constraint k
   cross join lateral (
     select unnest(string_to_array(substring(pg_get_constraintdef(k.oid) from '''\{([a-z0-9_,]+)\}'''), ',')) as t
     union
     select m[1] from regexp_matches(pg_get_constraintdef(k.oid), '''([a-z0-9_]+)''', 'g') m) x
   where k.conrelid = 'public.eventos_acceso'::regclass and k.conname = 'eventos_acceso_tipo_check'
     and t is not null;
  if v_tipos is null then
    raise exception 'eventos_acceso_tipo_check no existe' using errcode = 'P0001';
  end if;
  v_tipos := array(select distinct t from unnest(v_tipos || array[
    'codigo_fallido', 'codigo_anulado_fallos', 'codigo_enviado', 'telefono_cambiado',
    'telefono_quitado']) t order by 1);
  alter table public.eventos_acceso drop constraint eventos_acceso_tipo_check;
  execute format('alter table public.eventos_acceso add constraint eventos_acceso_tipo_check check (tipo = any (%L::text[]))',
                 v_tipos);
end $$;

-- ── 1. Códigos ─────────────────────────────────────────────────────────────────
alter table privado.codigos_acceso
  add column anulado_motivo text check (anulado_motivo in ('fallos', 'formato')),
  add constraint codigos_acceso_motivo_anulado check (anulado_motivo is null or anulado_en is not null);
update privado.codigos_acceso set anulado_en = now(), anulado_motivo = 'formato'
 where usado_en is null and anulado_en is null;
drop index privado.codigos_acceso_huella_vigente;
drop index privado.codigos_acceso_huella;
create index codigos_acceso_persona_huella on privado.codigos_acceso (personal_id, huella, creado_en desc);

create table privado.codigo_fallos (
  personal_id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  fallos integer not null default 0 check (fallos between 0 and 5),
  actualizado_en timestamptz not null default now(),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id) on update cascade,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
alter table privado.codigo_fallos enable row level security;
alter table privado.codigo_fallos force row level security;
revoke all on privado.codigo_fallos from public, anon, authenticated, service_role;

-- Parte de 0805: el código nuevo de una persona deja su cuenta de fallos en cero.
create or replace function app.guardar_codigo(p public.personal, p_tipo text, p_huella bytea, p_creado_por uuid)
returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_vence timestamptz := now() + case p_tipo when 'alta' then interval '7 days' else interval '10 minutes' end;
begin
  if p_huella is null or octet_length(p_huella) <> 32 then
    raise exception 'Código con formato inválido' using errcode = '22023';
  end if;
  update privado.codigos_acceso c set anulado_en = now()
   where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.tipo = p_tipo
     and c.usado_en is null and c.anulado_en is null;
  insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
  values (p.unidad_id, p.servicio_id, p.id, p_tipo, p_huella, p_creado_por, v_vence);
  delete from privado.codigo_fallos f where f.personal_id = p.id;
  return v_vence;
end $$;

-- El código escrito para esa persona, y su cuenta de fallos. Interna: quien la llama ya pasó por
-- app.intento_de_codigo (forma de la huella, equipo y frenos). Misma respuesta y el mismo trabajo
-- (una escritura) para una persona que no existe, de otra unidad o sin acceso.
create or replace function app.comprobar_codigo(p_unidad uuid, p_persona uuid, p_huella bytea,
                                                out resultado text, out codigo_id uuid,
                                                out nombre text, out tipo text, out restantes integer)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
  k privado.codigos_acceso;
  v_fallos integer;
  v_clave text;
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

  -- Fallo: cuenta contra esa persona (con candado de su fila: cinco a la vez anulan una vez).
  if p.id is not null then
    insert into privado.codigo_fallos as f (personal_id, unidad_id, servicio_id, fallos)
    values (p.id, p.unidad_id, p.servicio_id, 1)
    on conflict (personal_id) do update set fallos = f.fallos + 1, actualizado_en = now()
    returning f.fallos into v_fallos;
    perform app.registrar_evento_acceso(p.servicio_id, 'codigo_fallido', p.id, null,
                                        format('intento %s de 5', v_fallos));
    if v_fallos >= 5 then
      update privado.codigo_fallos f set fallos = 0, actualizado_en = now() where f.personal_id = p.id;
      update privado.codigos_acceso c set anulado_en = now(), anulado_motivo = 'fallos'
       where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.unidad_id = p.unidad_id
         and c.usado_en is null and c.anulado_en is null;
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
      resultado := 'anulado';
      restantes := 0;
      return;
    end if;
  else
    v_clave := 'codigo_persona:' || p_unidad::text || ':' || coalesce(p_persona::text, '-');
    insert into privado.limites_intentos as l (clave, ventana, conteo)
    values (v_clave, 'epoch', 1)
    on conflict on constraint limites_intentos_pkey do update set conteo = l.conteo + 1
    returning l.conteo into v_fallos;
    if v_fallos >= 5 then
      update privado.limites_intentos l set conteo = 0 where l.clave = v_clave and l.ventana = 'epoch';
      resultado := 'anulado';
      restantes := 0;
      return;
    end if;
  end if;
  resultado := 'incorrecto';
  restantes := 5 - v_fallos;
end $$;

drop function app.revisar_codigo(text, bytea, bytea);
drop function app.canjear_codigo(text, bytea, bytea, text, inet);
drop function app.codigo_de(uuid, bytea);

create function app.revisar_codigo(p_hospital text, p_persona uuid, p_huella bytea, p_equipo bytea,
                                   out resultado text, out nombre text, out tipo text,
                                   out restantes integer)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  c record;
begin
  perform app.intento_de_codigo(v_unidad, p_huella, p_equipo);
  c := app.comprobar_codigo(v_unidad, p_persona, p_huella);
  resultado := c.resultado;
  nombre := c.nombre;
  tipo := c.tipo;
  restantes := c.restantes;
end $$;

create function app.canjear_codigo(p_hospital text, p_persona uuid, p_huella bytea, p_equipo bytea,
                                   p_navegador text, p_ip inet,
                                   out resultado text, out persona uuid, out nombre text,
                                   out tipo text, out boleto text, out restantes integer)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  c record;
begin
  perform app.intento_de_codigo(v_unidad, p_huella, p_equipo);
  c := app.comprobar_codigo(v_unidad, p_persona, p_huella);
  resultado := c.resultado;
  restantes := c.restantes;
  if resultado <> 'ok' then
    return;
  end if;
  persona := p_persona;
  nombre := c.nombre;
  tipo := c.tipo;
  boleto := app.emitir_boleto(p_persona, 'codigo', p_equipo, p_navegador, p_ip, c.codigo_id);
end $$;

-- ── 2. Teléfono ────────────────────────────────────────────────────────────────
create table privado.telefonos_personal (
  personal_id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  telefono text not null check (telefono ~ '^[0-9]{10}$'),
  actualizado_por uuid not null references public.personal (id),
  actualizado_en timestamptz not null default now(),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id) on update cascade,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
create index telefonos_personal_servicio on privado.telefonos_personal (servicio_id, telefono);
alter table privado.telefonos_personal enable row level security;
alter table privado.telefonos_personal force row level security;
revoke all on privado.telefonos_personal from public, anon, authenticated, service_role;

-- 10 dígitos (México). Acepta espacios, guiones, puntos, paréntesis y un +52 delante. Si no, nulo.
create or replace function app.telefono_normalizado(p_texto text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when d ~ '^[0-9]{10}$' then d
              when d ~ '^52[0-9]{10}$' and btrim(coalesce(p_texto, '')) ~ '^\+' then substr(d, 3) end
    from (select regexp_replace(coalesce(p_texto, ''), '[\s().+-]', '', 'g') as d) x
$$;

-- «···· 0177».
create or replace function app.telefono_tapado(p_telefono text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_telefono is not null then '···· ' || right(p_telefono, 4) end
$$;

-- La persona sobre la que actúa quien llama, y quién es él: el moderador sobre su colegiada, o el
-- jefe/suplente sobre su gente de Piso (app.persona_para_codigo: activa, médico de base o
-- residente, con acceso vigente). Otro caso: 42501. Interna.
create or replace function app.persona_administrada(p_persona uuid, out persona public.personal,
                                                    out autor public.personal)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  j public.personal := app.jefe();
  m public.personal := app.moderador();
begin
  if m.id is not null then
    persona := app.persona_de_la_colegiada(p_persona, m.unidad_id);
    autor := m;
  end if;
  if persona.id is null then
    if v_servicio is null or j.id is null or j.servicio_id <> v_servicio then
      raise exception 'Solo el jefe del servicio, su suplente o el moderador' using errcode = '42501';
    end if;
    persona := app.persona_para_codigo(p_persona, v_servicio, v_unidad);
    autor := j;
  end if;
end $$;

-- Guarda (o quita, con nulo) el teléfono ya normalizado de esa persona. Un teléfono, una persona
-- activa por servicio: 23505. Interna (la persona ya comprobada).
create or replace function app.guardar_telefono(p public.personal, p_telefono text, p_autor uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_telefono is null then
    delete from privado.telefonos_personal t where t.personal_id = p.id;
    return;
  end if;
  if p_telefono !~ '^[0-9]{10}$' then
    raise exception 'El teléfono lleva 10 números' using errcode = '22023';
  end if;
  -- Dos personas con el mismo teléfono a la vez se forman en fila.
  perform pg_advisory_xact_lock(hashtextextended('telefono:' || p.servicio_id::text || ':' || p_telefono, 0));
  if exists (select from privado.telefonos_personal t
               join public.personal x on x.id = t.personal_id and x.servicio_id = t.servicio_id
              where t.servicio_id = p.servicio_id and t.unidad_id = p.unidad_id
                and t.telefono = p_telefono and t.personal_id <> p.id and x.activo) then
    raise exception 'Ese teléfono ya es de otra persona del servicio' using errcode = '23505';
  end if;
  insert into privado.telefonos_personal (personal_id, unidad_id, servicio_id, telefono, actualizado_por)
  values (p.id, p.unidad_id, p.servicio_id, p_telefono, p_autor)
  on conflict (personal_id) do update
    set telefono = excluded.telefono, actualizado_por = excluded.actualizado_por, actualizado_en = now();
end $$;

create or replace function app.telefono_de(p_persona uuid) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  a record;
begin
  -- persona_administrada usa el servicio de la sesión (jefe) o la unidad del moderador.
  a := app.persona_administrada(p_persona);
  return (select t.telefono from privado.telefonos_personal t
           where t.personal_id = (a.persona).id and t.servicio_id = (a.persona).servicio_id
             and t.unidad_id = (a.persona).unidad_id);
end $$;

create or replace function app.fn_poner_telefono(p_persona uuid, p_telefono text) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  a record;
  v_tel text := app.telefono_normalizado(p_telefono);
  v_antes text;
begin
  a := app.persona_administrada(p_persona);
  if nullif(btrim(coalesce(p_telefono, '')), '') is not null and v_tel is null then
    raise exception 'El teléfono lleva 10 números' using errcode = '22023';
  end if;
  select t.telefono into v_antes from privado.telefonos_personal t where t.personal_id = (a.persona).id;
  perform app.guardar_telefono(a.persona, v_tel, (a.autor).id);
  if v_tel is distinct from v_antes then
    perform app.registrar_evento_acceso((a.persona).servicio_id,
      case when v_tel is null then 'telefono_quitado' else 'telefono_cambiado' end,
      (a.persona).id, null,
      concat_ws(' · ', app.telefono_tapado(coalesce(v_tel, v_antes)),
                format('Por %s', (a.autor).nombre_completo)),
      auth.uid());
  end if;
  return app.telefono_tapado(v_tel);
end $$;

-- ── 3. Alta en bloque con teléfono ─────────────────────────────────────────────
-- Teléfonos de una lista: normalizados (nulo = sin teléfono), o 22023 con el renglón. Interna.
create or replace function app.telefonos_de_la_lista(p_telefonos text[], p_n integer, p_palabra text)
returns text[]
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v text[] := array_fill(null::text, array[p_n]);
  t text;
  j integer;
begin
  if p_telefonos is null then
    return v;
  end if;
  if cardinality(p_telefonos) <> p_n then
    raise exception 'Un teléfono (o vacío) por persona' using errcode = '22023';
  end if;
  for i in 1 .. p_n loop
    if nullif(btrim(coalesce(p_telefonos[i], '')), '') is null then
      continue;
    end if;
    t := app.telefono_normalizado(p_telefonos[i]);
    if t is null then
      raise exception '% %: el teléfono lleva 10 números', p_palabra, i using errcode = '22023';
    end if;
    j := array_position(v, t);
    if j is not null then
      raise exception '% % y %: el mismo teléfono',
        case p_palabra when 'Renglón' then 'Renglones' else p_palabra || 's' end, j, i using errcode = '22023';
    end if;
    v[i] := t;
  end loop;
  return v;
end $$;

drop function app.fn_agregar_personas(text[], bytea[], text, date);
create function app.fn_agregar_personas(p_nombres text[], p_huellas bytea[], p_grupo text, p_fin date,
                                        p_telefonos text[] default null)
returns table (orden integer, persona uuid, nombre text, ya_estaba boolean, vence_en timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  j public.personal := app.jefe();
  v_n integer := coalesce(cardinality(p_nombres), 0);
  v_nombres text[];
  v_tels text[];
  r record;
  p public.personal;
  v_existente uuid;
begin
  if v_servicio is null or j.id is null or j.servicio_id <> v_servicio then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  if p_grupo is null or p_grupo not in ('medico_base', 'residente') then
    raise exception 'Grupo inválido' using errcode = '22023';
  end if;
  if v_n not between 1 and 200 or coalesce(cardinality(p_huellas), 0) <> v_n then
    raise exception 'Entre 1 y 200 personas, cada una con su código' using errcode = '22023';
  end if;
  if p_fin is not null and (p_grupo <> 'residente' or p_fin < app.hoy_del_servicio(v_servicio)) then
    raise exception 'La fecha de fin es solo de residentes y no puede haber pasado' using errcode = '22023';
  end if;
  v_nombres := array(select btrim(regexp_replace(coalesce(x, ''), '\s+', ' ', 'g')) from unnest(p_nombres) x);
  if exists (select from unnest(v_nombres) x where length(x) not between 3 and 200) then
    raise exception 'Cada nombre lleva de 3 a 200 letras' using errcode = '22023';
  end if;
  if (select count(distinct app.nombre_normalizado(x)) from unnest(v_nombres) x) <> v_n then
    raise exception 'Hay nombres repetidos en la lista' using errcode = '22023';
  end if;
  v_tels := app.telefonos_de_la_lista(p_telefonos, v_n, 'Renglón');
  -- Dos altas en bloque del mismo servicio a la vez se forman en fila (no duplican a nadie).
  perform pg_advisory_xact_lock(hashtextextended('agregar_personas:' || v_servicio::text, 0));

  for r in select x.nombre, x.huella, x.i::integer as i
             from unnest(v_nombres, p_huellas) with ordinality as x (nombre, huella, i) loop
    v_existente := null;
    select x.id into v_existente from public.personal x
     where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.activo
       and x.tipo in ('jefe', 'medico_base', 'residente')
       and app.nombre_normalizado(x.nombre_completo) = app.nombre_normalizado(r.nombre)
     order by x.creado_en, x.id
     limit 1;
    orden := r.i;
    if v_existente is not null then
      persona := v_existente;
      nombre := (select x.nombre_completo from public.personal x where x.id = v_existente);
      ya_estaba := true;
      vence_en := null;
      return next;
      continue;
    end if;
    insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
    values (v_unidad, v_servicio, p_grupo::public.tipo_personal, r.nombre)
    returning * into p;
    if p_grupo = 'residente' then
      insert into public.residentes (personal_id, unidad_id, servicio_id, rotante, fin_rotacion)
      values (p.id, v_unidad, v_servicio, p_fin is not null, p_fin);
    else
      insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
      values (p.id, v_unidad, v_servicio, null);
    end if;
    if v_tels[r.i] is not null then
      begin
        perform app.guardar_telefono(p, v_tels[r.i], j.id);
      exception when unique_violation then
        raise exception 'Renglón %: ese teléfono ya es de otra persona del servicio', r.i using errcode = '22023';
      end;
    end if;
    persona := p.id;
    nombre := p.nombre_completo;
    ya_estaba := false;
    vence_en := app.guardar_codigo(p, 'alta', r.huella, j.id);
    perform app.registrar_evento_acceso(v_servicio, 'codigo_alta_creado', p.id, null, 'Agregar personas',
                                        auth.uid());
    return next;
  end loop;
end $$;

-- Parte de 0810: misma firma y resultado (contrato con Quirófano); "telefono" opcional.
create or replace function app.fn_alta_colegiada_en_bloque(p_personas jsonb)
returns table (referencia uuid, personal_id uuid, vence_en timestamptz, ya_existia boolean)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
  v_n integer;
  e jsonb;
  v_refs uuid[] := '{}';
  v_nombres text[] := '{}';
  v_grupos text[] := '{}';
  v_origenes text[] := '{}';
  v_huellas bytea[] := '{}';
  v_tels_crudos text[] := '{}';
  v_tels text[];
  p public.personal;
  v_existente uuid;
begin
  if p_personas is null or jsonb_typeof(p_personas) <> 'array' then
    raise exception 'Se espera un arreglo de personas' using errcode = '22023';
  end if;
  v_n := jsonb_array_length(p_personas);
  if v_n not between 1 and 200 then
    raise exception 'Entre 1 y 200 personas' using errcode = '22023';
  end if;
  -- Todo se valida antes de crear a nadie.
  for i in 0 .. v_n - 1 loop
    e := p_personas -> i;
    if jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'referencia', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(e ->> 'grupo', '') not in ('colegiada_medico', 'colegiada_asistente')
       or coalesce(e ->> 'huella', '') !~ '^[0-9a-f]{64}$'
       or length(btrim(regexp_replace(coalesce(e ->> 'nombre', ''), '\s+', ' ', 'g'))) not between 3 and 200
       or length(btrim(coalesce(e ->> 'servicio_origen_nombre', ''))) > 120
       or coalesce(jsonb_typeof(e -> 'telefono'), 'null') not in ('string', 'null') then
      raise exception 'Persona % con datos inválidos', i + 1 using errcode = '22023';
    end if;
    v_refs := v_refs || (e ->> 'referencia')::uuid;
    v_nombres := v_nombres || btrim(regexp_replace(e ->> 'nombre', '\s+', ' ', 'g'));
    v_grupos := v_grupos || (e ->> 'grupo');
    v_origenes := v_origenes
      || nullif(btrim(regexp_replace(coalesce(e ->> 'servicio_origen_nombre', ''), '\s+', ' ', 'g')), '');
    v_huellas := v_huellas || decode(e ->> 'huella', 'hex');
    v_tels_crudos := v_tels_crudos || (e ->> 'telefono');
  end loop;
  if (select count(distinct x) from unnest(v_refs) x) <> v_n then
    raise exception 'Hay referencias repetidas en la lista' using errcode = '22023';
  end if;
  v_tels := app.telefonos_de_la_lista(v_tels_crudos, v_n, 'Persona');
  -- Dos altas en bloque de la misma colegiada a la vez se forman en fila.
  perform pg_advisory_xact_lock(hashtextextended('alta_colegiada:' || v_anfitrion::text, 0));

  for i in 1 .. v_n loop
    referencia := v_refs[i];
    v_existente := null;
    select c.personal_id into v_existente from public.colegiada_miembros c
     where c.servicio_id = v_anfitrion and c.unidad_id = v_unidad and c.referencia_externa = v_refs[i]::text;
    if v_existente is not null then
      personal_id := v_existente;
      vence_en := null;
      ya_existia := true;
      return next;
      continue;
    end if;
    insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
    values (v_unidad, v_anfitrion, v_grupos[i]::public.tipo_personal, v_nombres[i])
    returning * into p;
    insert into public.colegiada_miembros
      (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre, referencia_externa, creado_por)
    values (p.id, v_unidad, v_anfitrion, p.tipo, v_origenes[i], v_refs[i]::text, m.id);
    if v_tels[i] is not null then
      begin
        perform app.guardar_telefono(p, v_tels[i], m.id);
      exception when unique_violation then
        raise exception 'Persona %: ese teléfono ya es de otra persona del servicio', i using errcode = '22023';
      end;
    end if;
    personal_id := p.id;
    vence_en := app.guardar_codigo(p, 'alta', v_huellas[i], m.id);
    ya_existia := false;
    perform app.registrar_evento_acceso(v_anfitrion, 'colegiada_alta', p.id, null, v_grupos[i], auth.uid());
    perform app.registrar_evento_acceso(v_anfitrion, 'codigo_alta_creado', p.id, null, 'Alta de la colegiada',
                                        auth.uid());
    return next;
  end loop;
end $$;

-- ── 4. Bitácora de envíos ──────────────────────────────────────────────────────
create table public.envios_codigo (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  personal_id uuid not null,
  codigo_id uuid not null references privado.codigos_acceso (id),
  tipo_codigo text not null check (tipo_codigo in ('alta', 'pin')),
  canal text not null check (canal in ('telegram', 'compartido', 'hoja')),
  estado text not null check (estado in ('pendiente', 'entregado', 'sin_telegram', 'fallo', 'sin_saldo',
                                         'compartido')),
  proveedor_id text check (length(proveedor_id) between 1 and 128),
  telefono_final text check (telefono_final ~ '^[0-9]{4}$'),
  pedido_por uuid not null references public.personal (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check ((canal = 'telegram') = (estado in ('pendiente', 'entregado', 'sin_telegram', 'fallo', 'sin_saldo'))),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id) on update cascade,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
create index envios_codigo_persona on public.envios_codigo (servicio_id, personal_id, creado_en desc);
create index envios_codigo_codigo on public.envios_codigo (codigo_id, creado_en desc);
alter table public.envios_codigo enable row level security;
alter table public.envios_codigo force row level security;
revoke all on public.envios_codigo from public, anon, authenticated, service_role;
grant select on public.envios_codigo to authenticated;
-- La jefatura de su servicio, sin la gente de la colegiada (esa la ve el moderador por función).
create policy envios_codigo_leer_jefe on public.envios_codigo for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe())
         and not exists (select from public.colegiada_miembros c where c.personal_id = envios_codigo.personal_id));
call auditoria.activar('public.envios_codigo');

create or replace function app.fn_registrar_envio(p_persona uuid, p_tipo text, p_canal text, p_estado text,
                                                  p_proveedor_id text default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  a record;
  k privado.codigos_acceso;
  v_tel text;
  v_id uuid;
begin
  a := app.persona_administrada(p_persona);
  if p_tipo is null or p_tipo not in ('alta', 'pin')
     or p_canal is null or p_canal not in ('telegram', 'compartido', 'hoja')
     or (p_canal = 'telegram' and coalesce(p_estado, '') not in ('pendiente', 'entregado', 'sin_telegram',
                                                                 'fallo', 'sin_saldo'))
     or (p_canal <> 'telegram' and p_estado is distinct from 'compartido')
     or length(p_proveedor_id) not between 1 and 128 then
    raise exception 'Envío inválido' using errcode = '22023';
  end if;
  select c.* into k from privado.codigos_acceso c
   where c.personal_id = (a.persona).id and c.servicio_id = (a.persona).servicio_id
     and c.unidad_id = (a.persona).unidad_id and c.tipo = p_tipo
     and c.usado_en is null and c.anulado_en is null and c.vence_en > now()
   order by c.creado_en desc
   limit 1;
  if k.id is null then
    raise exception 'No tiene un código vigente de ese tipo' using errcode = '22023';
  end if;
  if p_canal = 'telegram' then
    select t.telefono into v_tel from privado.telefonos_personal t where t.personal_id = (a.persona).id;
  end if;
  insert into public.envios_codigo
    (unidad_id, servicio_id, personal_id, codigo_id, tipo_codigo, canal, estado, proveedor_id,
     telefono_final, pedido_por)
  values ((a.persona).unidad_id, (a.persona).servicio_id, (a.persona).id, k.id, p_tipo, p_canal, p_estado,
          p_proveedor_id, right(v_tel, 4), (a.autor).id)
  returning id into v_id;
  perform app.registrar_evento_acceso((a.persona).servicio_id, 'codigo_enviado', (a.persona).id, null,
    concat_ws(' · ', p_tipo, p_canal, p_estado, app.telefono_tapado(v_tel),
              format('Por %s', (a.autor).nombre_completo)),
    auth.uid());
  return v_id;
end $$;

create or replace function app.fn_actualizar_envio(p_envio uuid, p_estado text) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  e public.envios_codigo;
  a record;
begin
  if p_estado is null or p_estado not in ('pendiente', 'entregado', 'sin_telegram', 'fallo', 'sin_saldo') then
    raise exception 'Estado inválido' using errcode = '22023';
  end if;
  select x.* into e from public.envios_codigo x where x.id = p_envio;
  if e.id is null then
    raise exception 'Envío inexistente' using errcode = '42501';
  end if;
  -- Quien llama administra a esa persona (si no, 42501), y el envío es de su servicio y unidad.
  a := app.persona_administrada(e.personal_id);
  if (a.persona).servicio_id <> e.servicio_id or (a.persona).unidad_id <> e.unidad_id then
    raise exception 'Envío inexistente' using errcode = '42501';
  end if;
  if e.canal <> 'telegram' then
    return false;
  end if;
  update public.envios_codigo x set estado = p_estado, actualizado_en = now()
   where x.id = e.id and x.estado is distinct from p_estado;
  return found;
end $$;

-- Lista de envíos de un servicio (para las dos lecturas de abajo). Interna.
create or replace function app.envios_de(p_servicio uuid, p_unidad uuid, p_colegiada boolean, p_limite integer)
returns table (id uuid, personal_id uuid, nombre text, tipo_codigo text, canal text, estado text,
               telefono_final text, proveedor_id text, pedido_por text, creado_en timestamptz,
               actualizado_en timestamptz, vigente boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select e.id, e.personal_id, p.nombre_completo, e.tipo_codigo, e.canal, e.estado, e.telefono_final,
         e.proveedor_id, j.nombre_completo, e.creado_en, e.actualizado_en,
         c.usado_en is null and c.anulado_en is null and c.vence_en > now()
    from public.envios_codigo e
    join public.personal p on p.id = e.personal_id and p.servicio_id = e.servicio_id
    join public.personal j on j.id = e.pedido_por
    join privado.codigos_acceso c on c.id = e.codigo_id
   where e.servicio_id = p_servicio and e.unidad_id = p_unidad
     and (exists (select from public.colegiada_miembros x where x.personal_id = e.personal_id)) = p_colegiada
   order by e.creado_en desc, e.id
   limit least(greatest(coalesce(p_limite, 100), 1), 500)
$$;

create or replace function app.envios_del_servicio(p_limite integer default 100)
returns table (id uuid, personal_id uuid, nombre text, tipo_codigo text, canal text, estado text,
               telefono_final text, proveedor_id text, pedido_por text, creado_en timestamptz,
               actualizado_en timestamptz, vigente boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return query select * from app.envios_de(v_servicio, v_unidad, false, p_limite);
end $$;

create or replace function app.envios_de_la_colegiada(p_limite integer default 100)
returns table (id uuid, personal_id uuid, nombre text, tipo_codigo text, canal text, estado text,
               telefono_final text, proveedor_id text, pedido_por text, creado_en timestamptz,
               actualizado_en timestamptz, vigente boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
begin
  return query select * from app.envios_de(app.anfitrion_de(m.unidad_id), m.unidad_id, true, p_limite);
end $$;

-- ── 5. Lecturas con teléfono y último envío (partes de 0814) ──────────────────
drop function app.accesos_del_servicio();
create function app.accesos_del_servicio()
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
           case when coalesce(d.con_v2, false) and d.apagado then 'pin_apagado'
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

drop function app.personas_de_la_colegiada();
create function app.personas_de_la_colegiada()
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

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.comprobar_codigo(uuid, uuid, bytea) from public, anon, authenticated, service_role;
revoke all on function app.revisar_codigo(text, uuid, bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function app.canjear_codigo(text, uuid, bytea, bytea, text, inet) from public, anon, authenticated, service_role;
revoke all on function app.telefono_normalizado(text) from public, anon, authenticated, service_role;
revoke all on function app.telefono_tapado(text) from public, anon, authenticated, service_role;
revoke all on function app.persona_administrada(uuid) from public, anon, authenticated, service_role;
revoke all on function app.guardar_telefono(public.personal, text, uuid) from public, anon, authenticated, service_role;
revoke all on function app.telefono_de(uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_poner_telefono(uuid, text) from public, anon, authenticated, service_role;
revoke all on function app.telefonos_de_la_lista(text[], integer, text) from public, anon, authenticated, service_role;
revoke all on function app.fn_agregar_personas(text[], bytea[], text, date, text[]) from public, anon, authenticated, service_role;
revoke all on function app.fn_registrar_envio(uuid, text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function app.fn_actualizar_envio(uuid, text) from public, anon, authenticated, service_role;
revoke all on function app.envios_de(uuid, uuid, boolean, integer) from public, anon, authenticated, service_role;
revoke all on function app.envios_del_servicio(integer) from public, anon, authenticated, service_role;
revoke all on function app.envios_de_la_colegiada(integer) from public, anon, authenticated, service_role;
revoke all on function app.accesos_del_servicio() from public, anon, authenticated, service_role;
revoke all on function app.personas_de_la_colegiada() from public, anon, authenticated, service_role;
grant execute on function app.revisar_codigo(text, uuid, bytea, bytea) to service_role;
grant execute on function app.canjear_codigo(text, uuid, bytea, bytea, text, inet) to service_role;
grant execute on function app.telefono_de(uuid) to authenticated;
grant execute on function app.fn_poner_telefono(uuid, text) to authenticated;
grant execute on function app.fn_agregar_personas(text[], bytea[], text, date, text[]) to authenticated;
grant execute on function app.fn_registrar_envio(uuid, text, text, text, text) to authenticated;
grant execute on function app.fn_actualizar_envio(uuid, text) to authenticated;
grant execute on function app.envios_del_servicio(integer) to authenticated;
grant execute on function app.envios_de_la_colegiada(integer) to authenticated;
grant execute on function app.accesos_del_servicio() to authenticated;
grant execute on function app.personas_de_la_colegiada() to authenticated;
