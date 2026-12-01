# Urgencias sin cama, cama al salir de la unidad y entrega por guardia — Ángel, 1 dic

## Pacientes en urgencias esperando cama
- Es cosa diaria: ortopedia se sobreocupa (180–200 %); se prestan camas de otros servicios y, cuando no hay, el paciente a cargo queda en Urgencias sin cama asignada.
- Estado propio «sin cama». Ubicación por omisión **URG**, con texto libre («Pasillo 1», «Cama 10 de choque»): los nombres son de costumbre, no oficiales.
- Contador de tiempo en urgencias y aviso al pasar **8 h** (indicador de estancia en urgencias; umbral configurable). Ángel pasará el manual operativo con el dato exacto.
- Sin sugerencias ni asignación automática: las camas las asignan los asistentes médicos; al jefe le basta ver quién lleva más tiempo para intervenir.
- La ocupación muestra la sobreocupación real (pacientes a cargo ÷ camas censables), con desglose en piso, prestadas y urgencias.

## Sale de la unidad: la cama
- El embudo pregunta si la cama **se guarda o se libera** (hay hospitales donde el paciente tarda 1–2 días en volver).
- Una cama guardada se puede liberar después a mano (desde la ficha y al chocar con ella en ingreso o cambio de cama). Puede liberarla cualquiera que pueda ingresar.
- Si regresa y no hay cama, queda sin cama hasta que se le asigne.

## Entrega de guardia
- Es de **guardia a guardia** (equipo a equipo), nunca de persona a persona. A→B→C→D→A, no se mueve ni se corrige.
- El jefe y los médicos de base no entregan guardia; la cierran los residentes. Jefe y base la ven en lectura.
- El registro dice «Guardia A → Guardia B».

## Datos de demostración
- Staging se llena con datos ficticios: camas 301–330, 10 médicos de base, 4 guardias de 5 residentes, ~30 pacientes variados y sobreocupación, para valorar la plataforma «en un servicio caótico». El objetivo del sistema: que no se escape nada.

## Cierre de Piso — decisiones del 1 dic (mañana)
- Vistas de tarjetas y tablero del censo: **se quitan** (Piso cierra con tabla y lista).
- Entrega: si nadie de la guardia que entrega puede cerrarla, **la cierra la guardia que recibe** (anotado); **una sola entrega por relevo**; **corte a las 09:00** (configurable); quien cambia de guardia «desde hoy» puede cerrar la de su guardia anterior si le tocó.
- Guardia reactivada: entra al final de la rotación; el jefe la reacomoda.
- Columnas: «#» apagada por omisión; el jefe define para el servicio el orden y qué columnas están prendidas, y **el impreso sale igual**; cada usuario puede ocultar columnas solo en su pantalla.
- Aviso «Datos de prueba» en teléfono: solo el ícono. Celda de estado como atajo a «Cambiar estado»: se queda. Bloqueo por inactividad: 15 min.
- Ocupación: el paciente **fuera de la unidad con cama liberada NO cuenta** en la carga real mientras esté fuera; una cama escrita fuera del catálogo cuenta como **prestada**.
- Reloj de cadera: marca en el censo y cifra en el tablero.
- Tablero: «el que más lleva esperando cama» enlaza a su ficha. «Liberar su cama» también desde Hoy en el piso.
- Hora real del egreso: marca discreta «registrado después»; hasta **72 h** hacia atrás.
- Tipo de hospital: al cambiarlo reasigna el umbral de urgencias; variantes de UMAE como están.
- Lector de cartilla: tope de 60 s con «Reintentar».

## Cierre de Piso — decisiones del 1 dic (segunda ronda)
- «Egresos de hoy»: filtro en el censo con hora real, tipo y marca «registrado después». Egreso con hora anterior: hasta 72 h también en pantalla.
- Entrega «No se entregó»: aviso en el tablero y conteo del mes por guardia. Opciones de corte 08:00, 09:00, 10:00, 12:00 o todo el relevo (09:00 de fábrica).
- «Nadie de la guardia estuvo» se mide por ausencias registradas ese día de guardia.
- El jefe no tiene casillas de columnas «solo para su pantalla»; el tipo de hospital es del hospital (unidad); los pendientes viejos que dicen «tercer nivel» conservan su texto.

## Abiertas (salieron de la auditoría de indicadores; mientras tanto, comportamiento actual)
- ¿Preguntar la hora de llegada a urgencias en TODO ingreso por urgencias, también con cama? (hoy solo si queda sin cama; afecta el indicador y el reloj de cadera).
- ¿Los días a cargo de otro servicio cuentan para ortopedia?
- ¿El aviso de espera de cama sigue ajustable por el jefe?
- ¿Ingreso y egreso el mismo día cuenta un día de estancia?

## Maquetas de Quirófano y Agenda (para aprobar)
- Agenda: https://claude.ai/artifact/1WWntgnPmpHzd5AnjSyBec · Cola y programación: https://claude.ai/artifact/CqkNg8FqM72wYn2rjL8tk1 · Día de quirófano y hoja: https://claude.ai/artifact/FXVQq67aFmo3PeRwAUAEit
