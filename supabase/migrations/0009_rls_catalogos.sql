-- Políticas y permisos de los catálogos clínicos (0007) según MODELO-DE-DATOS §8, y
-- mínimo privilegio en personal: auth_user_id deja de ser legible para authenticated.
--
-- · cat_diagnosticos (global, CIE-10): lo leen el jefe y los ámbitos personal/quirófano de
--   cualquier servicio; nadie escribe desde la app (se carga por migración).
-- · cat_procedimientos, estancia_esperada, metas_tiempo, cat_servicios_interconsulta:
--   lectura para jefe y ámbitos personal/quirófano del mismo servicio; alta y edición solo
--   del jefe de ese servicio; sin delete (lo que se retira usa activo).
-- · kiosko y pantalla no leen ningún catálogo. Nada para anon.

revoke all on public.cat_diagnosticos, public.cat_procedimientos, public.estancia_esperada,
  public.metas_tiempo, public.cat_servicios_interconsulta
  from anon, authenticated;

-- ── Diagnósticos (global) ──────────────────────────────────────────────────────
grant select on public.cat_diagnosticos to authenticated;

create policy diagnosticos_leer on public.cat_diagnosticos for select to authenticated
  using ((select app.ambito()) in ('jefe', 'personal', 'quirofano'));

-- ── Catálogos por servicio ─────────────────────────────────────────────────────
-- Las columnas generadas, version, sellos de tiempo, servicio y unidad no se editan.
grant select on public.cat_procedimientos to authenticated;
grant insert (unidad_id, servicio_id, nombre, sinonimos, cie9mc, region_anatomica, complejidad,
              duracion_estimada_min, activo)
  on public.cat_procedimientos to authenticated;
grant update (nombre, sinonimos, cie9mc, region_anatomica, complejidad, duracion_estimada_min, activo)
  on public.cat_procedimientos to authenticated;

grant select on public.estancia_esperada to authenticated;
grant insert (unidad_id, servicio_id, cie10_prefijo, dias) on public.estancia_esperada to authenticated;
grant update (cie10_prefijo, dias) on public.estancia_esperada to authenticated;

grant select on public.metas_tiempo to authenticated;
grant insert (unidad_id, servicio_id, nombre, cie10_prefijos, horas_amarillo, horas_rojo, activo)
  on public.metas_tiempo to authenticated;
grant update (nombre, cie10_prefijos, horas_amarillo, horas_rojo, activo)
  on public.metas_tiempo to authenticated;

grant select on public.cat_servicios_interconsulta to authenticated;
grant insert (unidad_id, servicio_id, nombre, activo) on public.cat_servicios_interconsulta to authenticated;
grant update (nombre, activo) on public.cat_servicios_interconsulta to authenticated;

-- Mismas cuatro políticas en cada tabla por servicio.
do $$
declare t text;
begin
  foreach t in array array['cat_procedimientos', 'estancia_esperada', 'metas_tiempo',
                           'cat_servicios_interconsulta'] loop
    execute format($p$
      create policy %1$s_leer on public.%1$I for select to authenticated
        using (servicio_id = (select app.servicio_id())
               and (select app.ambito()) in ('jefe', 'personal', 'quirofano'))
    $p$, t);
    execute format($p$
      create policy %1$s_alta_jefe on public.%1$I for insert to authenticated
        with check (servicio_id = (select app.servicio_id())
                    and unidad_id = (select app.unidad_id())
                    and (select app.es_jefe()))
    $p$, t);
    execute format($p$
      create policy %1$s_editar_jefe on public.%1$I for update to authenticated
        using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()))
        with check (servicio_id = (select app.servicio_id()))
    $p$, t);
  end loop;
end $$;

-- ── personal: auth_user_id fuera de lo legible ─────────────────────────────────
-- Nada de la app lo necesita: app.jefe()/app.es_jefe() y los disparadores son security
-- definer. El jefe sabe cuál es su fila con (app.jefe()).id.
-- Se revoca la lista completa por columnas (un revoke de tabla no quita los de columna) y se
-- vuelve a conceder sin auth_user_id ni telegram_usuario.
revoke select on public.personal from authenticated;
revoke select (id, unidad_id, servicio_id, tipo, nombre_completo, matricula, grado, turno, activo,
               auth_user_id, telegram_usuario, version, creado_en, actualizado_en)
  on public.personal from authenticated;
grant select (id, unidad_id, servicio_id, tipo, nombre_completo, matricula, grado, turno, activo,
              version, creado_en, actualizado_en)
  on public.personal to authenticated;
