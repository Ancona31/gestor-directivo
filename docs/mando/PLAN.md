# Plan de obra

**Aprobado por Ángel el 24-dic-2026.** El detalle está en el documento «Argus: plan para que todas las pantallas estén al día». El alcance de la app sigue en `docs/planes/plan-maestro.md`.

| Fase | Qué se hace | Dueña | Termina cuando |
|---|---|---|---|
| 1 | Proteger los guardados que pierden información, empezando por alergias | Base hace la regla; Piso, Quirófano, Material y Acceso la aplican | Dos equipos guardan lo mismo a la vez y no se pierde nada |
| 2 | Candados entre hospitales y hora propia de cada uno | Base | Con dos hospitales en distinta hora, ninguno ve lo del otro y cada uno cambia de día a su hora |
| 3 | Registro de cambios, grupos por hospital y reconexión | Base | Ningún cambio se pierde ni llega a otro hospital |
| 4 | Piso: leer solo lo que cambió | Piso | Coincide con la lectura completa y cumple la meta con 50 y 100 personas |
| 5 | Accesos, personas y configuración | Acceso | Quitar un acceso cierra sus pantallas |
| 6 | Cuenta del dueño, consola, alta y apagado de hospitales | Base, con Acceso | Se crea un hospital y su jefe entra sin tocar la base a mano. El dueño entra a un hospital a la vez, ve y corrige; el historial dice «Admin», al jefe no le llega aviso y solo el dueño ve sus entradas. Recuperar a un jefe es acción del dueño, no un código que sirve para todos |
| 7 | Quirófano y Mi servicio | Quirófano | Una cirugía movida llega a Piso, Material y Proveedores |
| 8 | Mesa, colegiada, moderador y programación oficial | Quirófano | Funciona también para quien entra con PIN |
| 9 | Material y Proveedores | Material | El proveedor ve su pedido al momento y nunca el de otra empresa |
| 10 | Avisos y retiro de lo viejo | Base | No queda ninguna consulta repetida del sistema anterior |
| 11 | Administrativo: calendario del servicio completo, vacaciones y suplencias de médicos de base y residentes | Administrativo | Festivos, eventos, guardias, cirugías y ausencias se ven en un solo calendario, y avisa si alguien ausente tiene cirugía |
| 11 B | Lo que falta de Piso: registro de infecciones con su tipo, también después del egreso; buscador de egresados; registro rápido de atenciones de urgencias; línea de tiempo del paciente | Piso | Una infección se anota en un paciente internado o ya egresado y queda lista para el censo de infecciones |
| 12 | Administrativo: conflictos y canales de contacto con pacientes (enlace o QR), COCOIT, turnos de jefatura, incapacidades, reportes, carpeta de respaldo por caso y entrega de jefatura | Administrativo | Un paciente consulta su cirugía o saca turno, un conflicto queda registrado con su documento y el censo de infecciones sale completo |
| 13 | Lo que falta de Material: avance de los contratos, hoja de consumo de enfermería y su foto al cerrar la cirugía | Material, con Quirófano | Lo que anota el médico se descuenta y se ve cuánto queda del contrato; la hoja de enfermería sirve para cotejar |
| 14 | Indicadores: tablero con gráficas del manual metodológico, mapa de calor de suspensiones, resumen semanal, estadística por cirujano, expediente del médico y junta rápida | Indicadores | Cada gráfica coincide con la cuenta hecha a mano sobre los datos de prueba |
| 15 | Telegram, correo y centro de avisos; aviso al paciente de su cirugía con ayuno e instrucciones | Telegram | Cada aviso llega a quien le toca y nunca a otro hospital; el paciente recibe el suyo |
| 16 | Configuración inicial del servicio | Configuración inicial | Un jefe nuevo deja listo su servicio sin ayuda |
| 17 | Dirección de internet definitiva, comprada y conectada antes de que alguien real registre su huella; producción y prueba final con tres hospitales | Producción y piloto, con Rendimiento | Cumple la meta y se recupera un respaldo de prueba |
| 18 | Piloto: entra un hospital y luego los otros dos | Producción y piloto | El primero trabaja sin fallas graves antes de abrir el siguiente |

**Cuando todas las sesiones hayan entregado su trabajo al 100 %, terminado y validado:** Base revisa todo lo construido contra las reglas para el conector MCP (pedido 126) y cada módulo corrige lo suyo.

**Después de terminar la aplicación:** apps nativas para iPhone y Android, y el conector MCP.

**Meta:** 95 de cada 100 cambios se ven en el otro equipo en 2 segundos o menos; 95 de cada 100 pantallas abren en 1 segundo o menos; sin peticiones fallidas.

## Reglas del plan

- Las fases 1 a 3 van en orden. De la 4 a la 9 pueden ir a la vez si no tocan los mismos archivos; la 7 se cierra después de la 4 y la 9. La 10 va cuando están cerradas de la 4 a la 9. De la 11 a la 13 empiezan con la 10 cerrada y pueden ir a la vez, pero la 12 se cierra después de la 11 B. La 14 y la 15 van después de la 13; la 16, después de la 15.
- Cada fase cierra con el revisor independiente. Rendimiento mide al cerrar cada una (sección siguiente).
- Estética revisa todo cambio visual desde la fase 1.
- Ningún hospital real entra antes de terminar la fase 17.
- En la cuenta del dueño manda `DECISIONES.md`, no `docs/propuestas/multiunidad-auditoria-app.md`, que propone solo lectura y avisar al jefe.
- Lo nuevo convive con lo viejo y cada módulo tiene un interruptor para regresar.

## Rendimiento: va en todas las fases

**Objetivo de Ángel:** que la app se sienta instantánea, también con muchas personas a la vez.

**Metas al usarla:** responder al toque en 0.1 s, mostrar lo ya visto en 0.3 s y lo nuevo en 1 s. Fotos: miniatura al momento y la completa detrás. Documentos y archivos: se muestran conforme llegan y subirlos no bloquea la pantalla. Con muchas personas rige la meta general de arriba.

| Cuándo | Qué se hace | Quién construye |
|---|---|---|
| Antes de la fase 1 | Medir otra vez cada acción de la auditoría del 23-dic-2026, para tener el punto de partida | Nadie: solo se mide |
| 1 y 2 | Comprobar que las protecciones nuevas no vuelvan lento guardar ni abrir | Base |
| 3 | Que un guardado ya no obligue a todas las pantallas a releer todo. Es la causa de la lentitud con 50 y 100 personas | Base |
| 4 | Piso lee solo lo que cambió y abre más ligero | Piso |
| 5 y 6 | Abrir configuración y consola dentro de la meta | Acceso y Base |
| 7 y 8 | Lo mismo en Quirófano, mesa y colegiada | Quirófano |
| 9 | Lo mismo en Material y Proveedores | Material |
| 10 | Retirar las consultas repetidas del sistema anterior | Base |
| 11 a 16, con la 11 B | Cada módulo nuevo nace con estas metas; no se optimiza al final | La dueña de cada módulo |
| 17 | Prueba en la nube con 300 personas en tres hospitales, con teléfonos reales, y elección del tamaño de Supabase | Producción y piloto |

- Rendimiento mide y dice qué está lento y por qué. Lo corrige la sesión dueña.
- Al cerrar cada fase se mide lo que cambió. Al cerrar la 3, la 4, la 8, la 9, la 10 y la 16 se repite la prueba con 50 y 100 personas.
- **Una fase no se cierra si no cumple las metas de lo que tocó o si dejó más lento algo que ya estaba bien.** Si falta por una pieza de otra fase, se anota cuál y Ángel lo sabe.
- Las correcciones de la auditoría del 23-dic-2026 ya están en `develop`: lecturas de la base, fotos y miniaturas, cambio de pantalla y en vivo. Falta la medición de después.

## Inventario de lo que falta por módulo

Cotejado con el código de `develop` el 24-dic-2026 (`12dd06df`). «Nada» quiere decir que no se encontró en el código.

| Módulo | Pieza | Cómo está |
|---|---|---|
| Administrativo | Calendario del servicio | Existe el resumen del tablero del jefe (hoy y 14 días). Falta la agenda completa y capturar eventos |
| Administrativo | Vacaciones y suplencias | Se captura una ausencia a la vez. Falta el reparto, el mínimo por guardia y el suplente |
| Administrativo | Turnos de jefatura | Hay horario, cupo y turno fuera de cupo. Falta lo que usa el paciente y la pantalla de llamado |
| Administrativo | Conflictos y autoconsulta del paciente | Nada |
| Administrativo | Incapacidades prolongadas | Se marcan en la cola de consulta externa. Faltan los avisos y su apartado |
| Administrativo | Acuerdos del COCOIT | Nada |
| Administrativo | Reportes para la autoridad | Hay reporte del piso en PDF. Faltan los concentrados en Excel y los informes de programación |
| Administrativo | Carpeta de respaldo por caso, entrega de jefatura y junta rápida | Nada |
| Administrativo | Expediente del médico con su estadística | Está la ficha. Falta la estadística |
| Material | Avance de los contratos | Se guardan los datos. Falta la pantalla |
| Material | Hoja de consumo de enfermería | Nada |
| Indicadores | Tablero con gráficas, metas y comparación de periodos | Especificado. Falta construirlo |
| Piso | Registro de infecciones, que Indicadores necesita | Nada |
| Piso | Registro rápido de atenciones de urgencias y línea de tiempo del paciente | No se encontraron |
| Piso | Buscar pacientes egresados | Los datos se conservan. Falta el buscador |
| Quirófano | Mapa de calor de suspensiones, resumen semanal y estadística por cirujano | No se encontraron. Van en Indicadores |
| Quirófano | Foto de la hoja de consumo al cerrar la cirugía | Existe el tipo de archivo. Falta la pantalla |
| Telegram | Aviso al paciente de su cirugía | Nada |
| Telegram | Bot, correo y centro de avisos | El programa está escrito a medias. Falta ponerlo en marcha y su pantalla |
| Configuración inicial | Guía para arrancar el servicio | Nada |
| Producción | Respaldo diario | Nada |

Reglas de este inventario:

- Antes de construir cada módulo se leen `docs/especificacion/origen/` y sus decisiones, y se resuelven con Ángel las preguntas abiertas y las maquetas. Las del calendario están en `docs/especificacion/quirurgico.md`, preguntas P4 y P64 a P70; las de estadística e infecciones, P77 a P80; las de Administrativo, en `docs/especificacion/origen/administrativo.md` §12. La maqueta del calendario es anterior al tablero actual y no consta aprobada.
- Indicadores no captura nada, ni a mano (decisión del 24-dic-2026, que cambia la captura manual del 1-dic): muestra lo que ya se registró. Si le falta un dato, el PM se lo pide al módulo dueño.
- Lo marcado como descartado en `docs/especificacion/origen/` no se construye.
