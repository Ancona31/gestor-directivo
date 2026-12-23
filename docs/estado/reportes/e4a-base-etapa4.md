# E4A · Base de la etapa 4 (16 dic 2026)

Rama `etapa4` desde `origin/develop` (`2494924d`), con el ciclo de la colegiada de Q4A
(`origin/q4a-ciclo-colegiada`, ver `q4a-ciclo-colegiada.md`) portado sobre el develop de hoy. Nada de
Material ni de otras ramas.

## Qué quedó

| Nº | Contenido |
|---|---|
| 0981 | (era 0970) `colegiada_juntas`, `colegiada_pausas`, `colegiada_ciclos`; RLS, `app.ve_colegiada()`, `programaciones_quirofano.ciclo_id` |
| 0982 | (era 0971) configurar juntas, pausa, controles manuales y `app.estado_colegiada()` |
| 0983 | (era 0972) tarea `colegiada_al_dia` (pg_cron cada minuto, unidad por unidad). Ya **no** toca la huella |
| 0984 | `app.quirofano_version` final = la vigente de 0954 completa + juntas, pausas y ciclos de la unidad |

Prueba `supabase/tests/981_colegiada_ciclo.sql` (era 970). Guardas de 999: lista blanca de Q4A sumada
a la de develop (0930–0980); guarda 22 en verde. Vaciar y `probar-vaciar.sh`: las tres tablas
«conservar». `src/tipos/bd.ts` regenerado con la CLI (solo adiciones).

- **pg_cron:** en el Supabase real conviven `colegiada_al_dia` con `quirofano_sin_cierre` (Q3B),
  `preparar_cirugias_de_manana`, `series_de_pendientes` y las de Piso; corren sin error.
- **Decisión (a):** en `/colegiada` el moderador (jefe o no) tiene, bajo el encabezado del ciclo,
  «Días y horas de la junta» plegado: la misma pantalla de Configuración › Colegiada
  (`CicloColegiada` con `plegable`). La base ya le deja guardar (`app.exigir_moderador`).
- **Decisión (b):** médicos de base y residentes no ven la colegiada: `app.ve_colegiada()` y
  `estado_colegiada` les dan 42501; `/colegiada` no los deja entrar y Configuración es solo de
  jefatura (la pestaña no les aparece en Vigencias).
- «Mi servicio» no se tocó: el ciclo no se pinta en el tablero (Q4A nunca lo puso ahí).

## Firmas vigentes (para Q4B y Q4C)

- `app.estado_colegiada() → jsonb` (authenticated): `{estrenado, ahora, hoy, zona, grupo, moderador,
  puede_configurar, pausa, juntas[], vigente <ciclo>, ciclos[], proximo, siguiente_cambio_en, fase,
  permisos {cargar, mover, solicitar_cambio, solo_ve, motivo, configurar, pausar, abrir, iniciar,
  mover_junta, cerrar}}`. Fases: `por_abrir · carga · en_sesion · congelada · cerrada · pausada`.
- `app.colegiada_permisos_de(fase, moderador boolean, grupo text, servicio uuid) → jsonb` (interna).
- `app.colegiada_regla_carga(p_unidad uuid, p_fecha date, p_moderador boolean) → jsonb {ciclo_id,
  fase, puede, motivo}` (interna, sin grant).
- `app.fn_cerrar_colegiada(p_ciclo uuid, p_version int default null) → jsonb {ciclo_id, cerrada_en,
  autorizadas, lote, siguiente_ciclo_id}` (authenticated, moderador).
- `app.colegiada_servicio_de_persona(p_unidad uuid, p_personal uuid) → uuid` (interna; **stub que
  devuelve nulo**).
- App: `src/lib/dominio/quirofano/ciclo.ts`, `src/lib/datos/quirofano/colegiada.ts`,
  `src/lib/servidor/quirofano/colegiada.ts`, `src/componentes/quirofano/EncabezadoCiclo.tsx`
  (`CicloVivo`, `useEstadoColegiada`).

## Costuras pendientes

- **Q4B (tablero colegiado):** `fn_programar` y `fn_mover_programacion` (sus últimas versiones en
  develop) aún no preguntan la fase: en tramos colegiados deben llamar
  `app.colegiada_regla_carga` y fijar `ciclo_id`. Puede recrear `fn_cerrar_colegiada` (misma firma)
  para resumen previo y acta. El tablero va en `/colegiada`: en la vista de la persona reemplaza el
  lugar reservado (`VistaColegiada`, prop `quirofano`); en la del moderador, entre el encabezado del
  ciclo y la moderación de Acceso. Si toca la huella, recrear `app.quirofano_version` desde 0984.
- **Q4C (personas, acta, enlace):** reemplazar `app.colegiada_servicio_de_persona` con la misma firma
  (hoy el médico de la colegiada solo ve); el acta del cierre; el enlace. `/colegiada` y sus vistas
  son de Acceso: solo se llena su lugar reservado.

## Verificación

lint, tipos, formato y build sin errores · `npm run pruebas` 218 archivos, 2 330 pruebas ·
`BD_LOCAL=gestor_e4a npm run bd:todo` 197 de 197 · `BASE_REF=origin/develop npm run verificar` en
verde · Supabase propio (`argus-e4a`) arranca con 0981–0984 y pg_cron · e2e
`quirofano-colegiada-ciclo` (con lo nuevo de `/colegiada`) y `encabezados-sin-colisiones`: 9 de 9
(una corrección en la prueba nueva y se repitió solo esa).
