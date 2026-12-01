# Indicadores — decisiones de Ángel (1 dic)

Base de conocimiento: `docs/indicadores/` (manual metodológico 2019–2024, vigente). Una sesión Fable aparte («Argus · Indicadores») es la especialista y auditora: revisa contra el manual cada indicador que se construya.

## Tipo de unidad
- El jefe elige en Configuración el **tipo de hospital** (HGZ, HGR, HGS, UMAE…); de ahí salen el nivel, el juego de indicadores (CAISN en segundo nivel, CUMAE en tercero) y las metas del manual, que el jefe puede ajustar.
- Los embudos son los mismos en ambos niveles. «Envíos a tercer nivel» pasa a «Traslados a otra unidad».

## Espera de cama en urgencias
- El umbral (aviso e indicador) **se asigna solo según el tipo de unidad**: 12 h en segundo nivel, 8 h en tercero.
- El reloj corre **desde que el paciente llega a urgencias** (hora que anota quien lo ingresa).
- Se guarda cuándo se le asigna cama, para el porcentaje mensual.

## Cálculo
- Ocupación: **dos números**, carga real (todos los pacientes a cargo ÷ camas censables) y camas propias ocupadas.
- Semáforo en tercer nivel: dos colores (cumple / no cumple).
- Corte de mes: lo configura el jefe (por omisión, mes de calendario).
- Día estadístico: 0 a 24 h.

## Quirófano (para la especificación de ese bloque)
- Suspendida = la que se cae el mismo día, con causa; mover la fecha con anticipación es reprogramación.
- Al solicitar cirugía se marca concertada / no concertada (un toque).
- Salas por turno y días festivos: los captura el jefe en Configuración.
- Datos que el bloque debe capturar para los indicadores: ver `docs/indicadores/mapa-argus.md`.

## Infección de sitio quirúrgico
- Argus lleva la vigilancia interna del servicio; la anota el **médico tratante**; seguimiento 30 días, 90 con implante.

## Pendiente de construir que salió del manual
- Permitir capturar la hora real del egreso (hoy la pone el servidor al capturar y alarga la estancia si se registra tarde).

## Añadidos del 1 dic (tarde)
- **Regla:** todo indicador que se pueda calcular con lo que ya está en Argus se calcula solo; la captura a mano (calculadoras con la fórmula del manual) es solo para lo que la app no puede saber. Cada indicador se clasifica en automático, mixto o manual.
- **Reloj de fractura de cadera:** cuenta desde que el paciente llega a urgencias (cambia la decisión del 28 nov, «desde ingreso a piso»).
- **Censo de infecciones nosocomiales:** abarca todas las infecciones de los pacientes del servicio; el registro lleva tipo de infección.
- **Tipo de herida** al cierre de cirugía: un toque, precargado «limpia con implante» si lleva material.
- **Indicadores de consulta externa: quedan fuera de la plataforma** (ni automáticos, ni calculadora, ni conteo diario). Cambia lo dicho en planeación (Administrativo §9).
- Clasificación completa en `docs/indicadores/clasificacion.md`.
