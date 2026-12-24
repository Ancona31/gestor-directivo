# Tablero

Solo escribe el PM. Lo terminado se queda hasta cerrar la fase; luego se borra de aquí y vive en el estado del módulo.

**Fase actual:** montaje del método (pasos en `ARRANQUE.md`). · **Actualizado:** 24-dic-2026

## Sesiones

| Sesión | Qué cuida | Situación | Siguiente paso | Id |
|---|---|---|---|---|
| Base | Separación entre hospitales, avisos en vivo, protección de guardados, cuenta del dueño | Falta crear | Fase 1 | — |
| Piso | Pacientes, pendientes, guardias, pase de visita, infecciones y egresados | Existe, nueva | Esperar pedido | `session_01SFKuRTpUWrqjzvWLP2onoG` (anterior, sin trabajo nuevo: `session_01SFKuRXH9DBpd3CVnVuTb31`) |
| Quirófano | Programación, mesa, colegiada, moderador | Existe | Escribir su relevo | `session_01SFKuRV82jVAox9jgV5VHiQ` |
| Material | Pedidos, proveedores, contratos y hoja de consumo | Existe | Escribir su relevo | `session_01SFKuRUgfVKUJ9E6H4w4WyE` |
| Acceso | Entradas, códigos, permisos, configuración de personas | Existe | Escribir su relevo | `session_01SFKuRTot3azC5UUBE1FMtK` |
| Administrativo | Calendario del servicio, vacaciones, conflictos y contacto con pacientes, incapacidades, reportes | Falta crear | Fase 11 | — |
| Indicadores | Tablero con gráficas del manual metodológico | En espera | Fase 14 | `session_01SFKuRYBiZcGUvjX99YFA5v` |
| Telegram | Telegram, correo y centro de avisos | En espera | Fase 15 | `session_01SFKuRTt6JRRoKQJhGKnaqz` |
| Configuración inicial | Guía para arrancar un servicio | En espera hasta que la app esté completa | Fase 16 | `session_01SFKuRVpbGN38z97m3zVaho` |
| Estética | Que web y apps sigan las mismas reglas de diseño | Falta crear | Reunir las reglas actuales | — |
| Apps nativas | iPhone y Android con Expo | Falta crear, al terminar la app | Nada | — |
| Rendimiento | Mide cada fase: velocidad al usarla y con 50, 100 y 300 personas | Existe | Escribir su relevo y medir el punto de partida | `session_01SFKuRVoDQqTGgsLZfjVSi9` |
| Revisor independiente | Busca fallas e intenta cruzar de hospital; uno nuevo por fase | Falta crear | Cierre de la fase 1 | — |
| Producción y piloto | Ambiente real, respaldos, entrada de hospitales | Falta crear | Fase 17 | — |

Las que hoy existen se cambian por una nueva cuando entregan su relevo (pasos en `ARRANQUE.md`). Las demás sesiones viejas de Argus no reciben trabajo. Si tienen algo sin entregar, el PM lo pasa a la sesión que corresponde.

## En curso

| Pedido | Sesión | Desde | Situación | Espera a |
|---|---|---|---|---|
| 2026-12-24-1 · Estado y relevo de Piso (ensayo) | Piso anterior | 24-dic-2026 | Retirado: no lo empezó porque el cambio de mando solo le llegó por otra sesión y tenía pedido no escribir documentos sin que Ángel lo pidiera | — |
| 2026-12-24-2 · Estado y relevo de Piso (ensayo) | Piso | 24-dic-2026 | Terminado y unido (PR 219). **Ensayo:** salió bien con la sesión nueva; la anterior no aceptó el pedido. El candado detuvo el cambio en `src/` | — |

## Esperando a Ángel

| Qué | De quién | Desde |
|---|---|---|
| Seguir con el paso 6 de `ARRANQUE.md`: activar el mando para todas y pedir los relevos | Todas | 24-dic-2026 |
| Quitar o no del repaso uno por uno las interconsultas en espera | Piso | 24-dic-2026 |
| Si al suspender una cirugía por falta de material el paciente queda en «Espera material». Hoy no queda. Sin prisa | Piso y Quirófano | 24-dic-2026 |
| Si los días de un paciente que pasa a cargo de otro servicio siguen contando para Ortopedia | Indicadores | 1-dic-2026 |
| Primera tanda de decisiones de Telegram | Telegram | 17-dic-2026 |
| Si los hospitales exigen que los datos estén en México. Se necesita antes de la fase 17 | Producción | 30-nov-2026 |
| Entregar el formato oficial de la hoja de consumo y los Excel que pide la autoridad. Se necesitan en las fases 12 y 13 | Material y Administrativo | 24-dic-2026 |

## Números de migración apartados

La última en `develop` es la 1306.

| Del | Al | Sesión | Pedido |
|---|---|---|---|
