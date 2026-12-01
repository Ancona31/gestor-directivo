# Entrevista 4 — decisiones de Ángel (1 dic)

## Laboratorios y programación
- La TSH vence a los 30 días, igual que los demás.
- La programación condicionada va en la misma tarjeta «Programación», en sección aparte.
- El pendiente «Pedir laboratorios» que renace por vencimiento cuenta su antigüedad desde el vencimiento.
- Paciente ya programado al que se le vencen los laboratorios: se diseña en el bloque de Quirófano.

## Fuera de la unidad
- La sección de la entrega aparece solo si alguien salió.
- «Sale de la unidad» solo desde la ficha.
- Si un paciente fuera pasa a cama de otro servicio, la salida **se cierra sola** (cambio por construir).
- Umbral de fábrica: 8 h.

## Personal, residentes y guardias
- Médico de base sin fecha de fin de acceso; se le da de baja (se desactiva, nunca se borra) y pierde sus accesos.
- La entrega registra qué guardia entregó y cuál recibió.
- Grados de R1 a R8.
- Residentes existentes: basta el aviso «sin guardia asignada»; conservan su acceso.
- Turnos: se permite «24:00» como cierre (cambio por construir).

## Acceso y pendientes
- «Cerrar sesión» del personal bloquea, no desconecta.
- Reabrir el enlace en el mismo teléfono pide huella de nuevo.
- «No aplica» exige motivo y se ve en la ficha.
- Ingreso anulado tras 10 min no hereda; el reingreso sí hereda los pendientes abiertos con su fecha original.

## Apariencia
- Efectos: tres niveles (Completos, Sencillos, Mínimos); automático baja a Sencillos con ≤4 GB y a Mínimos con ≤2 GB.
- Confirmados: complemento diagnóstico obligatorio, azul de enlaces más oscuro, destinos de salida desde la lista de traslado.

## Varias unidades
- Primero se termina la aplicación; el diseño de varias unidades (superadministrador, consola, alta de unidades) queda para después, con su ronda de planeación.
- Desde hoy: reglas de construcción en `CLAUDE.md` y guardas automáticas de aislamiento.

## Siguen abiertas (dependen de que Ángel pruebe en su equipo)
- Safari sin deslizamiento al cambiar de pantalla (solo fundido).
- Recorrido corto del cambio de paso en los formularios.
