# Entrevista del 30 nov (segunda) — decisiones de Ángel

- **Deshacer un pendiente:** 10 minutos, solo quien lo marcó.
- **"Nuevo" en pendientes:** por persona (cada quien lo ve nuevo hasta que abre la ficha).
- **Sobreocupación:** en naranja.
- **Reasignar tratante:** los médicos ausentes aparecen, marcados "ausente hoy".
- **Laboratorios personalizados:** los corrige o anula cualquiera del servicio, con registro. Fecha obligatoria y hora opcional.
- **Ráfaga de cambios:** aviso a partir de 60 cambios en 10 minutos.
- **Segundo factor del jefe:** se pide cada 12 horas.
- **Computadora del piso sin PIN:** mensaje claro ("Aún no tienes PIN; créalo desde tu teléfono").
- **Adjuntos:** en la lista, ícono (no miniatura); al tocar se abre la imagen. Se valorará en uso.
  - **23-dic-2026 (sustituye a lo anterior):** la lista «Estudios y documentos» muestra miniaturas en vez de íconos. Ver una miniatura se registra en la bitácora como acción propia («miniatura»), aparte de «ver», que sigue significando abrir la imagen completa. Los PDF siguen con ícono.
- **Valoraciones:** se quedan dentro de "Más" en la ficha.

## Panel de Supabase (staging), hecho por Ángel el 30 nov

- Esquema `app` expuesto (3 de 5; `auditoria` y `privado` no).
- Inicios anónimos activos; límite 300/h.
- `pg_cron` activo. Buckets `evidencia`, `snapshots`, `temporal`, `respaldos` presentes con sus políticas.
- Región: us-east-1 (Norte de Virginia). Pendiente de Ángel: confirmar si el hospital exige residencia de datos en México antes de crear producción.
- En Data API → "Exposed tables" no se marca nada: las tablas tienen permisos a la medida y marcarlas los reemplazaría por los estándar.
