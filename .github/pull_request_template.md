## Qué cambia

<!-- Una o dos frases: qué hace este PR y por qué. Enlaza la tarea del backlog (p. ej. F0-06, A-03). -->

## Cómo se probó

<!-- Comandos que corriste y qué comprobaste a mano. Borra lo que no aplique. -->

- [ ] `npm run lint` · `npm run tipos` · `npm run pruebas`
- [ ] `npm run build` · `npm run e2e` (el CI del PR no corre e2e: corre aquí las de tu pantalla)
- [ ] `npm run verificar` (secretos, frontera, migraciones)
- [ ] `npm run bd:todo` (si toca SQL)
- [ ] Revisado a mano en el navegador (indica pantalla y ancho)

## Conteo de toques (si es flujo de médico o residente)

<!-- Desde que abre la pantalla hasta terminar la tarea. Si cambia un flujo existente, antes → después. -->

| Flujo | Antes | Después |
| ----- | ----- | ------- |
|       |       |         |

## Lista de RLS (si crea o cambia tablas)

- [ ] La migración es nueva y está numerada después de la última fusionada, con el prefijo del equipo (`a_`, `b_`, `c_`, `d_`) si es rama de equipo.
- [ ] No modifica migraciones ya fusionadas.
- [ ] Toda tabla nueva de `public` tiene `enable row level security` **y** `force row level security`.
- [ ] Las políticas usan `app.servicio_id()` / `app.ambito()` / `app.es_jefe()`; ninguna da acceso a `anon` sin sesión.
- [ ] No hay `delete` desde la app; las bajas son lógicas.
- [ ] Hay prueba en `supabase/tests/` con lectura cruzada (servicio A no ve B) y sin sesión (no ve nada).
- [ ] Solo escribe en tablas propias del equipo; lo ajeno se lee por vistas `v_*` y se escribe por funciones `fn_*`.
- [ ] Si usa la clave de servicio, es desde `src/lib/servidor/privilegiado/` y está justificado aquí.

## Frontera y datos

- [ ] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [ ] Solo datos ficticios; ningún dato real de pacientes.
- [ ] Sin secretos ni archivos `.env` (salvo `.env.example`).
