# Cierre de Piso: qué probar y qué queda por decidir (4 dic)

Entregas 35 a 41. Reportes de cada escritor en esta misma carpeta (m1, m2, v1, a1, v2, s1, p2, v3, q1). Decisiones: `docs/decisiones/2026-12-03-*.md`.

## Qué probar, por rol

### Como jefe

1. **Resumen de piso:** secciones plegadas (se recuerda cómo las dejas), «Cómo va la guardia» con «Pase de hoy: X de N vistos».
2. **Lo atorado:** abrir la lista, entrar a un paciente; agregar un pendiente y asignarlo o hacerlo prioritario en el mismo paso.
3. **Valoraciones:** registrar un «no apto» (por qué, qué sigue, qué pidió); ver «En evolución · no apto» y la espera de revaloración.
4. **«No es candidato»:** decidir «se va sin operarse», «pedir otra opinión» y «se opera aceptando el riesgo»; deshacer dentro de 10 minutos.
5. **Tablero:** «Valoraciones detenidas» y «Decisiones de cirugía».
6. **Pase de visita** en computadora: lista de camas, tarjeta grande y atajos.
7. **Ingresar:** reingreso por NSS (carga datos), aviso de otros agregados y cambio de régimen.

### Como residente

1. **Modo pendientes** (menú o tarjeta «Ahora»): aceptar la tanda, completar uno por uno, «Más tarde», «No se pudo» con motivo, «Ver todos». Que un prioritario del jefe interrumpa.
2. **Pase de visita** en teléfono: «Visto», «Deshacer», «Sigue igual», completar un pendiente desde la tarjeta, «＋ Pendiente», salir y «Continuar en la cama X».
3. **Valoración no apta** desde la ficha: capturar lo que pidió el servicio, marcar «Ya está en condiciones de revalorar».
4. **Programar con recomendaciones:** el botón no pregunta; las recomendaciones se ven en «Se operan hoy».
5. **Ingresar** después de un alta, sin recargar: ya no se cuelga.

### Como médico de base

1. **Pase de visita:** abre en «Mis pacientes»; «Visto».
2. **Ficha:** quién tiene la pelota y cuánto lleva; asignar un pendiente (no completarlo).
3. **Modo pendientes:** no debe aparecer en el menú.

## Decisiones tomadas por el orquestador o los escritores (confirmar)

- En el modo pendientes, lo pedido que espera resultado sigue como «recabar», al final.
- Dentro de la ventana de entrega, la tarjeta «Ahora» muestra la entrega; al modo se entra por el menú.
- Tras lo urgente, el modo propone primero las impresiones de quienes esperan cama en urgencias.
- En el pase, un paciente grave muestra «Grave» en lugar de la pelota.

## Preguntas abiertas para Ángel

**Valoraciones**
1. «Que decida el jefe» en un «no se pudo»: ¿debe crear un prioritario?
2. «Se va sin operarse»: ¿se cierran solos los pendientes que no son del protocolo?
3. «Se opera aceptando el riesgo»: ¿debe pedir al menos los laboratorios prequirúrgicos?
4. El ingreso pregunta por qué no fue apto, pero no «¿qué sigue?» ni «¿qué pidió?» (se completa desde la ficha). ¿Basta así?
5. Nombre «Completar protocolo» para el paciente no operable; plazos de 12 h y 24 h configurables.

**Pase de visita**
6. Leucocitos y creatinina no existen en el catálogo de laboratorios. ¿Se agregan?
7. ¿«Sigue igual» también para el médico de base?
8. ¿Indicador con los pendientes que tenía el paciente al marcarlo visto?

**Modo pendientes**
9. Horarios reales del hospital (laboratorio, ventanilla, rayos X): sin ellos no hay cuentas regresivas.
10. Al tercer «No se pudo» el jefe debería verlo como atorado: los datos ya se guardan, falta la vista.
11. Prioritario sin asignar: hoy solo aparece «Voy yo»; la maqueta mostraba también «No se pudo».

**Otros**
12. Reingreso: quién puede cambiar el agregado; aviso con gemelos.
13. Un prioritario asignado sigue «atorado» hasta que alguien toca «Voy yo».
14. Secciones: qué pendientes pintan de rojo el título; corte de las 18:00.

## Pendiente técnico conocido

- «Programado» con fecha pasada no caduca.
- En la ficha a 390 px, el título de la tarjeta de espera se parte en dos renglones.
- El reingreso no está en la demo.
- Rama `f2-festivos-y-dominio-quirofano` sigue sin integrar (Quirófano en espera).
