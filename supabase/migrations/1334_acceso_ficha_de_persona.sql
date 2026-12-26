-- 1334 · Acceso: cambiar un dato de la ficha (nombre, Telegram, matrícula, turno o grado) sigue la regla «esto es lo que
-- vi». Origen: docs/propuestas/fase-1-guardados.md §3. Sustituye la escritura directa de 0250.
--
-- app.fn_editar_persona cambia un solo dato y compara solo ese: lo que otra persona haya cambiado en lo demás no estorba.
--  · p_campo: el nombre de la columna. p_visto: {<campo>: <lo que decía al abrir>}. p_clave: repetir el mismo envío
--    contesta lo mismo sin guardar otra vez.
--  · Si ya dice eso, contesta «igual», sin escribir.
--  · Con el módulo apagado tampoco se pisa lo que otra persona puso en ese dato: se rechaza sin el detalle (PT409 con la
--    pista conflicto_version), como cuando se comparaba la versión de la fila.
--  · Telegram puede ser un teléfono: en el aviso va tapado, porque queda en el registro de errores; el completo se lee
--    con app.personal_telegram. Su valor tampoco está en la bitácora: quién y cuándo salen de los cambios de la fila que
--    no tocaron ningún dato que sí se anota.
-- Quién puede, igual que en 1310: el titular o su suplente vigente, a médicos de base y residentes de su servicio; los
-- datos de un jefe, solo un titular.
-- Varias unidades: la unidad y el servicio salen de la sesión.

-- La persona, apartada, si quien guarda puede cambiarla. La usan también la baja y reactivar (1335).
create function app.persona_de_la_jefatura(j public.personal, p_persona uuid) returns public.personal
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
begin
  select * into p from public.personal x
   where x.id = p_persona and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     and x.tipo in ('jefe', 'medico_base', 'residente')
     for no key update;
  if not found then
    raise exception 'Esa persona no es del servicio' using errcode = 'P0002';
  end if;
  if p.tipo = 'jefe' and j.tipo <> 'jefe' then
    raise exception 'Los datos de un jefe los cambia un jefe titular' using errcode = '42501', hint = 'solo_titular';
  end if;
  return p;
end $$;

create function app.fn_editar_persona(
  p_persona uuid, p_campo text, p_valor text, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  p public.personal;
  v_previo jsonb;
  v_valor text := nullif(btrim(p_valor), '');
  v_tabla text;
  v_antes text;
  v_ahora jsonb;
  v_nuevo jsonb;
  v_donde jsonb;
  v_igual boolean;
begin
  v_previo := app.guardado_repetido(p_clave, 'ficha', jsonb_build_object(
    'persona', p_persona, 'campo', p_campo, 'valor', p_valor, 'visto', p_visto));
  if v_previo is not null then
    return v_previo;
  end if;
  p := app.persona_de_la_jefatura(j, p_persona);

  v_tabla := case
    when p_campo in ('nombre_completo', 'telegram_usuario') then 'public.personal'
    when p.tipo = 'medico_base' and p_campo in ('matricula', 'turno') then 'public.medicos_base'
    when p.tipo = 'residente' and p_campo in ('matricula', 'grado') then 'public.residentes' end;
  if v_tabla is null then
    raise exception 'Ese dato no aplica a esta persona' using errcode = '22023';
  end if;
  case p_campo
    when 'nombre_completo' then
      v_valor := regexp_replace(v_valor, '\s+', ' ', 'g');
      if v_valor is null or length(v_valor) not between 3 and 120 then
        raise exception 'Escribe el nombre completo' using errcode = '22023';
      end if;
      v_antes := p.nombre_completo;
    when 'telegram_usuario' then
      if length(v_valor) > 64 then
        raise exception 'El usuario de Telegram es demasiado largo' using errcode = '22023';
      end if;
      v_antes := p.telegram_usuario;
    when 'matricula' then
      v_valor := nullif(regexp_replace(v_valor, '[\s.-]', '', 'g'), '');
      if v_valor is null and p.tipo = 'medico_base' then
        raise exception 'El médico de base lleva matrícula' using errcode = '22023';
      end if;
    else null;
  end case;
  if v_tabla = 'public.medicos_base' then
    select case p_campo when 'matricula' then m.matricula else m.turno::text end into v_antes
      from public.medicos_base m where m.personal_id = p.id for no key update;
  elsif v_tabla = 'public.residentes' then
    select case p_campo when 'matricula' then r.matricula else r.grado end into v_antes
      from public.residentes r where r.personal_id = p.id for no key update;
  end if;

  v_ahora := jsonb_build_object(p_campo, v_antes);
  v_nuevo := jsonb_build_object(p_campo, v_valor);
  if p_campo = 'telegram_usuario' then
    select jsonb_build_object('en', c.ocurrido_en, 'por', app.autor_quien(j, c.personal_declarado_id)) into v_donde
      from auditoria.cambios c
     where c.tabla = v_tabla and c.registro_id = p.id and c.unidad_id = p.unidad_id and c.campos = '{version}'
     order by c.ocurrido_en desc, c.id desc
     limit 1;
    perform app.autor_revisar(j, p.id, p_visto, v_ahora, v_nuevo,
      jsonb_build_object(p_campo, coalesce(v_donde, '{"por": null, "en": null}')),
      jsonb_build_object(p_campo, app.telefono_tapado(v_antes)));
  else
    perform app.revisar_guardado('acceso', v_tabla, p.id, p_visto, v_ahora, v_nuevo);
  end if;

  v_igual := v_antes is not distinct from v_valor;
  if not v_igual and p_visto is not null and p_visto -> p_campo <> v_ahora -> p_campo
     and not app.guardados_protegidos('acceso') then
    raise exception 'Alguien lo cambió mientras lo veías' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  if not v_igual then
    if v_tabla = 'public.personal' then
      update public.personal x
         set nombre_completo = case p_campo when 'nombre_completo' then v_valor else x.nombre_completo end,
             telegram_usuario = case p_campo when 'telegram_usuario' then v_valor else x.telegram_usuario end
       where x.id = p.id;
    elsif p_campo = 'matricula' and v_tabla = 'public.medicos_base' then
      update public.medicos_base m set matricula = v_valor where m.personal_id = p.id;
    elsif p_campo = 'matricula' then
      update public.residentes r set matricula = v_valor where r.personal_id = p.id;
    elsif p_campo = 'turno' then
      update public.medicos_base m set turno = v_valor::public.turno_laboral where m.personal_id = p.id;
    else
      update public.residentes r set grado = v_valor where r.personal_id = p.id;
    end if;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('igual', v_igual));
end $$;

revoke all on function app.persona_de_la_jefatura(public.personal, uuid),
  app.fn_editar_persona(uuid, text, text, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_editar_persona(uuid, text, text, jsonb, uuid) to authenticated;
