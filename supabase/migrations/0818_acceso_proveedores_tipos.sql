-- 0818 · Acceso, grupo «Proveedores» (1 de 2): valores nuevos de enum. Origen:
-- docs/especificacion/origen/acceso.md «Grupo «Proveedores» (10 dic 2026)»; plan técnico
-- docs/propuestas/acceso-plan-tecnico.md §9.2.
--
-- · public.tipo_personal.proveedor: la persona de una empresa proveedora de material de
--   osteosíntesis, dada de alta por el jefe (o su suplente) en SU servicio.
-- · public.ambito_acceso.proveedor: el ámbito propio de la sesión de su equipo (como 'colegiada'):
--   app.servicio_id() y app.unidad_id() nulos, sin una sola fila de Piso ni de la colegiada.
--
-- Postgres no deja USAR un valor de enum en la misma transacción que lo agrega (Supabase aplica
-- cada migración en una transacción): nada aquí los menciona más que el «add value». Los usa 0819.

alter type public.tipo_personal add value if not exists 'proveedor';
alter type public.ambito_acceso add value if not exists 'proveedor';
