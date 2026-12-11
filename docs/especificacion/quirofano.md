# Especificación de Quirófano (índice y plan de construcción)

**Estado: aprobado por Ángel para construir (11-dic-2026):** «construir de jalón todos los pasos del
módulo de quirófano, lo que tenemos decidido», empezando por lo que no pise a Acceso. Este documento
manda sobre `quirurgico.md` (v2 del 1-dic, superada) y sobre las propuestas de `docs/propuestas/`
anteriores al 8-dic.

## Documentos que mandan

| Tema | Especificación | Origen (palabras de Ángel) | Maqueta aprobada |
|---|---|---|---|
| Tablero del servicio, colas, programar, mover, solicitud de consulta externa, material en la programación | `quirofano-servicio.md` | `origen/programacion-del-servicio.md` | `docs/maquetas/quirofano-servicio.html` |
| Publicar, hoja del día, hojas quirúrgicas con QR, cierre, causas, urgencias, festivos | `quirofano-dia.md` | `origen/dia-de-quirofano.md` | `docs/maquetas/quirofano-dia-y-hojas.html` |
| Modo colegiado, salas y turnos, personas, servicios, acta, enlace público | `quirofano-colegiada.md` | `origen/colegiada.md` | `docs/maquetas/quirofano-colegiada.html` |
| Solicitud de material y página del proveedor | `quirofano-servicio.md` («Material de osteosíntesis») | `origen/proveedor-de-material.md` | `quirofano-material.html` (boceto), `quirofano-proveedor.html` |
| Reglas de protocolo y «Programado» | — | `origen/fallas-de-fondo-6-dic.md` | — |
| Lo dicho en planeación (27-nov) | — | `origen/quirurgico.md` | — |

Catálogo de material, sistemas, partidas, proveedores y precios: lo planea la sesión «Argus ·
Material de osteosíntesis» (rama `material`). Avisos por Telegram y correo: sesión «Argus ·
Telegram». Entrada, grupos y PIN: Acceso (en `develop` desde el 10-dic).

## Etapas

1. **Salas, turnos y festivos** — salas del hospital (agregar, renombrar, quitar), turnos y
   preparación de sala, qué turnos opera cada sala, sala fija o de varios servicios, semana tipo y
   excepciones, catálogo de servicios del hospital, festivos.
2. **Tablero del servicio y programar** — colas (Piso, Consulta externa, Suspendidas) con orden y
   filtros, tablero Día / Semana / Mes, programar (duración al programar), mover al instante, nada se
   encima (en la base), solicitud de consulta externa (protocolo con fechas y vigencias,
   incapacidad), catálogos CIE-10 y CIE-9 completos, «Programado» con día, turno y hora en Piso.
3. **Día de quirófano** — publicar, hoja del día, hojas quirúrgicas con QR, cierre (QR o a mano),
   suspender y cancelar con causas oficiales, urgencias con su paquete, sin cierre registrado.
4. **Colegiada** — tablero global, ciclo semanal automático, panel del moderador, compromisos, acta,
   solicitudes de cambio, personas, enlace público.
5. **Material y proveedor** — solicitud con hasta tres opciones, estados, página del proveedor;
   catálogo según cierre la sesión de Material.

Después: agenda del servicio con ausencias y guardias, estadística por cirujano, informes.

## Reglas de obra

- Rama de integración `quirofano`; migraciones **0850 en adelante**. No se sube a `develop` hasta que
  las correcciones de Acceso (0822+) estén en `develop`: staging rechaza un número menor después de
  uno mayor.
- Etapas 1 a 3 no dependen de lo que Acceso corrige; 4 y 5 usan sus grupos (colegiada, proveedor) y
  se prueban en staging cuando Acceso termine.
- Pantallas y funciones de Piso no se tocan sin coordinarlo con Ángel: buscador del censo con CIE
  completo (etapa 2), paso al censo del paciente de externa que se interna (etapa 3, falta
  diseñar), vale de material por el panel nuevo (etapa 5).
- Plan técnico: `docs/propuestas/quirofano-plan-tecnico.md`.

## Decisiones sueltas

- Hb de control: se pide sola solo si el sangrado pasa de 100 ml. Urgencia de madrugada: cuenta en la
  guardia que empezó el día anterior a las 07:00. Laboratorios de urgencia con renglones en blanco;
  banco de sangre con tabla de cruce; sin sangre, paquete de dos hojas (Ángel, 11-dic).
- Hoja quirúrgica sin recuadro de «Anotaciones en quirófano» (Ángel, 11-dic).
- **Decisiones del 11-dic sobre las dudas del plan técnico** (mandan sobre sus recomendaciones):
  - El ajuste del buscador de diagnósticos para el catálogo completo lo hace Quirófano junto con la
    carga; el catálogo no entra a staging sin ese ajuste; se avisa a Piso.
  - El turno nocturno termina de fábrica a las **07:00** del día siguiente, con el cambio de guardia
    («a pesar de tu recomendación»).
  - Salas, turnos y festivos del hospital los configuran **el jefe y su suplente**. Los festivos del
    Seguro vienen de fábrica; se quitan o agregan.
  - La sangre de los pacientes de piso se captura **al programar**, con el tipo precargado del
    expediente.
- Pendientes de preguntar (plan técnico §8.1): una sola hoja quirúrgica (3), «sin cierre registrado»
  sin botón de entrada (3), cancelar a un hospitalizado (7).
