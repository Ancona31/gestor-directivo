## Qué cambia

Al pedir o programar una cirugía, lo que se escribe para buscar el código ya queda en el complemento, con el cursor al final. Se quita la pregunta «¿De qué lado?»: el lado se lee de lo escrito y, si falta en un código que lo amerita, avisa sin detener. Pedido de Ángel, 26-dic: «Propuesta 1 con aviso» y «Aprobar la lista».

- Vale en Solicitar, Programar, Urgencia, «No, fue otra», pendientes de la colegiada y la cirugía de urgencia que se registra desde Piso.
- Se acepta un complemento igual al nombre del código. `app.exigir_complemento` la comparten también el ingreso y la corrección de diagnóstico de Piso; las pantallas de Piso conservan su propia regla.
- 1276 códigos avisan, en 21 grupos: `docs/especificacion/quirofano-codigos-con-lado.md`. Es aparte de `admite_lado`, de Piso.
- `fn_solicitar_externa` ya no exige el lado; acepta el que mande una página vieja y, si no viene, llena `cirugias.lado` con lo escrito.
- La barra de abajo ya no tapa en computadora lo que se está escribiendo.
- Migración provisional 1487: el número definitivo lo da el Project Manager.

## Cómo se probó

- [x] `npm run lint` (0 errores, 1 aviso de antes) · `npm run tipos` · `npm run verificar` · `formato:verificar`, con develop unido
- [x] vitest: 4398 de 4399; la que falló (clasificar-cambios) se corrigió y su archivo pasó, 33 de 33
- [x] `1486_separacion_cruzada.sql` y `1487_separacion_reglas.sql` con esta migración, sin mover el conteo
- [x] e2e antes de unir develop: 127 pasaron, 2 omitidas, 1 falló (concentrado, filtro de médico) y pasó sola al repetirla
- [ ] **Falta** `bd:todo` hasta el final: se detuvo por la pausa, sin fallas hasta ahí. Incluye revisar `1488_tareas_por_servicio.sh`
- [ ] **Falta** build y e2e con develop y lo último de `qx-selector-medico` unidos
- [ ] **Falta** comprobar el lado en el enlace nuevo (`qx-enlace-publico`). En el enlace actual ya se ve; en el nuevo solo se leyó el código
- [ ] **Falta** e2e de la cirugía de urgencia desde Piso (solo tiene unitarias)

## Conteo de toques

**Falta medirlo en la app real** contra la de antes. No usar los números de la maqueta como si fueran medidos.

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| Solicitar: apendicitis, hernia, cadera | por medir | por medir |
| Programar, con la hoja abierta (según el e2e) | 3 toques | 2 toques |

## Lista de RLS

- [x] Migración nueva; no modifica las fusionadas ni crea tablas o políticas
- [x] Prueba SQL con dos unidades
- [x] Sin `delete` ni clave de servicio

## Frontera y datos

- [x] Sin integración con PHEDS ni otro sistema del IMSS
- [x] Solo datos ficticios
- [x] Sin secretos ni archivos `.env`

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRWs5cd9RVzFAgmdX45
