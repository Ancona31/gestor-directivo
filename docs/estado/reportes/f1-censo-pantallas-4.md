# f1-censo-pantallas-4 — lote corto de ajustes

Rama `f1-censo-pantallas-4` (desde `foundation`). Manda `docs/decisiones/2026-11-30-entrevista-2.md`.

## Qué cambió

1. **"Nuevo" por persona** (migración `0090_censo_nuevo_por_persona.sql`).
   - Tabla `public.pendientes_vistos` (quién abrió qué pendiente y cuándo): solo inserción, `unique (pendiente_id, personal_id)`, RLS activo y forzado; cada quien lee solo sus vistos de su servicio; sin insert/update/delete directos.
   - `app.pendiente_nuevo(pendiente)`: manual, abierto, no creado por quien mira y no visto por él.
   - `app.fn_marcar_pendientes_vistos` ahora registra el visto *para quien abre la ficha* (ya no escribe `pendientes.visto_en`).
   - `censo_fila` y `hoy_en_el_piso` cuentan "nuevos" para quien mira. Quien creó el pendiente (residente o jefe) nunca lo ve nuevo.
   - Transición: lo que ya tenía `visto_en` con la regla anterior queda visto para todos.
   - La ficha no cambió: sigue tomando la foto de "nuevos al abrir" y llamando a marcar vistos.
   - Pruebas: `supabase/tests/090_censo_nuevo_por_persona.sql` (nuevo); `076` ajustado a la regla por persona; `999` con la función y la tabla en las listas blancas.
2. **Sobreocupación en naranja** (`naranja-suave` / `naranja-texto`, nunca rojo): en Hoy en el piso (píldora "Sobreocupación +N %"), en el pie del censo de escritorio, y en "Ocupación" de Jefatura y Jefatura › Servicio cuando pasa de 100 %.
3. **Laboratorio personalizado: hora opcional.** La fecha sigue obligatoria (hoy por omisión). "Agregar hora" despliega un campo de hora discreto. Con hora se guarda esa hora real de Mérida (UTC−6). Sin hora: hoy = la hora actual; otro día = 08:00 como antes. Al corregir se muestra la hora guardada, y si no se toca se conserva el instante original. Regla en `instanteDeToma` (`src/lib/dominio/censo/laboratorios.ts`), con pruebas; una hora futura la rechaza la validación de siempre.
4. Lo confirmado (deshacer 10 min, ausentes al reasignar, corregir/anular labs, íconos de adjuntos, valoraciones en "Más") no se tocó.

## Verificación

`lint`, `tipos`, `pruebas` (441), `build`, `BASE_REF=foundation npm run verificar`, `BD_LOCAL=f1_censo_ui npm run bd:todo` ×2 (incluye `semilla_guardas.sh`) y `e2e --workers 1` (71 pasan, 5 omitidas), todo en verde. El e2e del pendiente del jefe revisa ahora `pendientes_vistos` (y que `visto_en` queda nulo y el jefe no lo ve nuevo). El de ocupación pide naranja, y el de laboratorios guarda una hora dada.
