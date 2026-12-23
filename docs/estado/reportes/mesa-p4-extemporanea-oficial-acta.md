# Mesa de la colegiada · P4 Extemporánea, programación oficial y acta (19-dic-2026)

Rama `mesa-p4` (desde `mesa-colegiada`, P0). Piezas propias; P6 las monta en la mesa (P1).

## Qué quedó

- **Migración 1175** (`1175_mesa_acta_avisos.sql`, prueba `supabase/tests/1175_mesa_acta_avisos.sql` con
  dos unidades): el acta nueva se congela al cerrar en `colegiada_actas.contenido.mesa` (asistentes con
  cómo se registraron, compromisos pasados, cirugías por servicio, la semana en bloques, cesiones,
  desacuerdos, compromisos nuevos por servicio responsable, lo que quedó fuera, firmas; sin
  suspendidas); `mesa_acta_datos` da la vista previa en vivo o lo congelado (y ya no truena en
  PostgREST); imprimir el acta, solo moderadores; `mesa_oficial` con la zona; avisos de la mesa en la
  app (`mesa_avisos`, `fn_mesa_avisos_vistos`).
- **PDF**: `programacion_oficial` (solo moderadores; registra cada impresión, sin cambios es la misma)
  y el acta de la mesa (`acta-mesa.tsx`). 403 a quien no modera.
- **Componentes**: `BandejaPorAutorizar`, `AccionesExtemporaneas`, `AvisosMesa`, `MarcaExtemporanea`
  (señales rayado + aro ámbar y flecha), `BotonOficial`, `VistaPreviaOficial`, `VistaPreviaActa`,
  `PasoCierre`; ruta `/colegiada/autorizar` para el moderador.
- **e2e** `e2e/mesa-extemporanea-oficial.spec.ts` (1440 y 390, claro y oscuro).

Detalle del contrato en `mesa-plan.md` («CAMBIOS AL CONTRATO · P4»).
