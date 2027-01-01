# Base · actualizado 26-dic-2026

Comprobado leyendo `develop` (98b1aea) y con dos personas a la vez en una base local con las 405 migraciones. No se abrió la app ni se corrieron sus pruebas. Lo marcado **[doc]** solo lo dicen documentos.

## Qué funciona hoy
- **Separación:** casi todas las tablas llevan unidad y servicio, y el servicio sale de la sesión. En la auditoría del 30-nov un hospital no pudo ver ni tocar lo de otro **[doc]**.
- **Bitácora** (`auditoria.cambios`): guarda qué cambió, quién y cuándo, encadenada por servicio. Cubre todas las tablas revisadas para la fase 1.
- **En vivo** (`src/lib/en-vivo`): cada cambio avisa a las pantallas del servicio, y estas releen.
- **Guardado sin respuesta** (`src/lib/navegacion/acciones.ts`): si se perdió la respuesta, lo dice y deja reintentar.
- **La pestaña es de su persona** (`src/lib/navegacion/pestana.ts`): al salir o cambiar de persona se borra lo guardado y se carga completo; al bloquearse, no. Lo que se guarde en el navegador va por `casilla()` y se anota en `llaves.ts` (de la persona o del equipo); salir es `dejarPestana()`.
- **Choque de versión:** 52 funciones lo avisan con `PT409` (1307). Nunca con `40001`: PostgREST anterior a la 16 lo repite sin fin. Lo cuida la prueba 1307.
- **Revisiones automáticas del CI:** aislamiento, capas, frontera, secretos, migraciones y guardados.

## Cómo usa la regla cada módulo
1. **Pantalla:** `const { visto, clave, trasChoque } = useVisto(abierta ? id : null, { cama })`. Manda solo lo que se toca: `{ nuevo, visto, clave: clave(nuevo) }`. Muestra: `/muestra/guardados`.
2. **`src/lib/datos`:** si la base falla, `choqueDeError(error)` (`dominio/guardado.ts`) dice qué hay, quién y cuándo; pásalo a la pantalla. Si es null, es un error común.
3. **Tarjeta:** `<ChoqueDeGuardado>`. «Poner lo mío» vuelve a guardar con `trasChoque(choque)`. «Guardar los dos» (`alJuntar`, `juntarTextos`), solo en textos.
4. **Función de la base,** con parámetros nuevos opcionales al final (`p_visto jsonb`, `p_clave uuid`) y el renglón ya apartado con `for update`:
   - `r := app.guardado_repetido(p_clave, 'cama', datos)`; si no es nulo, contesta `r`. Al final, `app.guardado_listo(p_clave, resultado)`, solo con ids.
   - Un dato: `app.revisar_guardado('piso', 'public.estancias', id, p_visto, ahora, nuevo)`; si contesta «igual», no escribas.
   - Una lista: `app.lista_protegida(…)`. Si quitar exige confirmar (alergias): `app.lista_por_confirmar(…)`.
   - El paciente egresó: `app.avisar_egreso(id)`.
   - Las cuatro son internas y toman unidad, servicio y persona de la sesión. **Antes** de llamarlas, comprueba que el renglón es de quien guarda.
5. **Deshacer** es lo mismo: lo visto es lo que la persona dejó. Regresa a lo que ese guardado reemplazó, en su lugar, y no se ofrece si ya estaba igual.
6. En el mismo PR, quita la función de `scripts/guardados-permitidos.json` y el caso de `lib/guardados_pendientes.txt`. Si no puede chocar: `comment on function … is 'guardado: solo agrega un renglón'`.
7. **Encender o apagar:** `select app.proteger_guardados(<servicio>, 'piso', true)`, solo quien opera la base. Quirófano, en todos los servicios del hospital a la vez.

## Qué falta para cerrar las fases 1 y 2, por módulo (27-dic, `develop` 78f44a709; sin contratos)
Ningún módulo está encendido. Fuentes: `scripts/guardados-permitidos.json`, `supabase/tests/lib/guardados_pendientes.txt` y `scripts/zona-fija-permitida.json`.
- **Material.** Guardados: listo en código; faltan la medición de Rendimiento y la orden del PM. Hora: `configuracion/material/proveedores/page.tsx`, `DiscrepanciasResueltas.tsx`, y reciben la zona `ChoqueNoRequiere`, `ChoqueDeMaterial`, `TarjetaDeChoque` y `FichaClave`.
- **Acceso.** Guardados: listo en código; falta una corrida completa en verde. Las 13 funciones que faltaban salen de la lista con el 395 (1472, 392069320: pasa, dictamen enviado). Quedan 4 escrituras directas (`datos/jefatura/acceso.ts` y `servidor/acceso-personal.ts`, 2 y 2). Hora: `rol_del_servicio` (la revisa Piso).
- **Quirófano.** Guardados: 370, 371 y 378; después medir y encender en todos los servicios del hospital a la vez. Hora: `jefatura/datos-tablero-servicio.ts`, `dominio/tablero.ts`, `FormularioCierre`, `Registrado`, `Concentrado`, `FranjaColegiada`; y reciben la zona `FichaTelefono`, `HojaPresentes`, `BandejaPorAutorizar` y `dominio/quirofano/cierre.ts`.
- **Piso.** Guardados: 18 casos y 125 funciones (17 y 122 con el 361): renombrar cama, cirugía mayor, columnas, cuota de adjuntos, diagnóstico y grave tras la cama, diferir alta, egreso pendiente, fecha de alta, otro servicio, requiere cirugía, salida del operado, traslado, unidades de destino y vigilar. Hora, en la app: `_piso/formato.ts` y quien lo usa, `AnularPendiente`, `HistorialPendientes`, `CensoServicio`, `EmbudoIngreso`, `cartilla/procesar.ts`, `datos/censo/impreso.ts`, `dominio/censo/*`, `hoy/*`, `antecedentes`, `PaginaSalida`, `reporte-del-piso.ts`. En la base: `adjuntos_de_estancia`, `carga_por_medico`, `censo_tratante_cama`, `fn_asignar_tratante_rol`, `fn_editar_adjunto`, `fn_preparar_cirugia`, `fn_reservar_hoja_laboratorio`, `lab_dias_restantes`, `vigencia_labs_de`.
- **Base.** Pie de los PDF (387) y mis llaves (1612, provisional). Al final: quitar el camino viejo, el PR 11 (zona por omisión de `unidades`, `fechas.ts`, `corte-guardia.ts`) y repetir todos los casos con otro revisor.
- **Separación:** el detalle fue a cada dueño por mensaje el 27-dic (Quirófano, Piso, Acceso, Material y Administrativo); no se escribe aquí. Cada uno avisa con su sha y Base dice al PM cuando estén cerradas. **Acceso: cerrada** (27-dic, sin cambios que hacer). Material cierra con el 392 y Base con el 389. Administrativo cierra con el 393 (1467, 8d79016c7: pasa, dictamen enviado). Faltan Quirófano y Piso.

## Qué falta o falla
- **Se pierden guardados** cuando dos personas cambian lo mismo, y varios «Deshacer» borran lo de otra. La regla común ya existe, apagada; falta que cada módulo la use. Plan: `docs/propuestas/fase-1-guardados.md`. Lo que hoy se pierde: `supabase/tests/lib/guardados_pendientes.txt`.
- **Rechazos falsos:** la versión es de la fila entera; cambiar la cama hace fallar «grave» y el diagnóstico.
- **Fase 2:** hora fija de Mérida en pantallas, funciones y tareas; las listas están en los documentos de cada módulo. **Fase 3:** con 50 personas no aguanta, porque cada guardado hace que todas las pantallas relean casi todo (`rendimiento.md`).
- **Solo se da de alta un hospital desde la app** y no existe la cuenta del dueño. Fase 6; manda `DECISIONES.md` (rama `mando`), no `docs/propuestas/multiunidad-auditoria-app.md`.
- **Renombrar una cama le borra su orden** en el catálogo (`P/jefatura/servicio/censo-acciones.ts:75`); reproducido en la base. Es de Piso.

## Archivos y tablas que son suyos
Reparto confirmado por el Project Manager el 24-dic. `P` = `src/app/(personal)`, `D` = `src/lib/datos`.
- **Código de Base:** `src/lib/en-vivo`, `src/lib/navegacion`, `src/lib/archivos`, `D/{errores,cookies,entorno,navegador,servidor,en-vivo,lecturas-fallidas}.ts`, `src/lib/dominio/{fechas,pistas}.ts`, `src/lib/servidor/privilegiado/cliente.ts`, `src/tipos/bd.ts`, `src/app/api/{salud,version,actividad}`, `src/lib/dominio/guardado.ts`, `src/componentes/ui/{ChoqueDeGuardado.tsx,useVisto.ts}`, `scripts/verificar-*` y `scripts/bd-*`.
- **Tablas de Base:** `proteccion_guardados`, `privado.guardados_recibidos`, `unidades`, `servicios`, `configuracion_servicio`, `configuracion_historial`, `archivos`, `notificaciones`, `mensajes_salientes`, `telegram_*`, `metas_tiempo`, `preferencias_apariencia` y los esquemas `auditoria` y `privado` (en `privado`, lo de entrada es de Acceso). Los avisos y Telegram pasan a la sesión Telegram en la fase 15; `metas_tiempo`, a Indicadores.

### Lo que los módulos habían dejado por confirmar
| Qué | Dueña | Por qué |
|---|---|---|
| Lo que cada módulo listó como suyo | Ese módulo | Se confirma tal cual, con los cambios de abajo |
| `P/_piso/MarcoPiso.tsx` y `P/_piso/datos.ts` | Base | Los usan todos los módulos. Moverlos a un lugar común, en otro pedido |
| `pacientes` y `estancias` | Piso | Casi todo lo que las cambia es suyo; los demás llaman a sus funciones |
| `altas_*`, `salidas_operado`, `manejos_conjuntos`, `protocolo_*`, `programar_*`, `entrega_vigilar`, `entregas_pedidas`, `acuses_entrega`, `cambios_de_servicio`, `estancia_*`, `prioridad_*`, `pendientes_vistos`, `pendientera_presencias`, `baterias_laboratorio`, `laboratorios_personalizados`, `labs_alterados_excepciones`, `pacientes_agregados_cambiados`, `depuraciones_censos`, `exportaciones_censos`, `vistas_de_censo`, `fotos_ocupacion`, `formatos_emitidos` | Piso | Nadie las nombró; salen de sus pantallas |
| `cirugias` y `cirugia_material_usado` | Quirófano | Nacen ahí; Material usa la nueva, `material_usado` |
| `solicitudes_material` y `P/_piso/PanelMaterial.tsx` | Material | Es el pedido, aunque se abra desde Piso |
| `P/quirofano/cierre/_cierre/MaterialTrasCerrar.tsx` | Quirófano | Es un paso del cierre |
| `proveedores_miembros`, `colegiada_miembros`, `moderadores_colegiada` | Acceso | Son personas con acceso |
| `guardias` | Piso la tabla; Acceso la pantalla de configuración | La entrega depende de ella |
| `guardia_*`, `rol_tratante`, `asignaciones_semanales`, `ausentismos`, `P/jefatura/{rol,guardias,identidad}`, `D/jefatura/{plantilla,acceso,guardias}.ts` | Acceso | Son datos de las personas |
| `P/jefatura/_componentes/{useCambios,Pregunta}.tsx`, `D/jefatura/configuracion.ts` | Base | Los usa toda la configuración |
| `P/jefatura/servicio` | Piso, salvo `TipoHospital.tsx` y `Servicio.tsx`, de Acceso | Ajustes del censo |
| `cat_diagnosticos`, `cat_procedimientos`, `cat_servicios_interconsulta` | Quirófano los dos primeros; Piso el tercero | Quien los busca y mantiene |
| `turnos`, `turnos_jornadas`, `incapacidades`, `P/jefatura/turnos` | Acceso, hasta que abra Administrativo (fase 12) | Hoy cuelgan de Jefatura |
| Tablero de Jefatura (`P/jefatura/_tablero`) | Quirófano, provisional | Hoy junta datos de todos; no se revisó a fondo |

## Reglas que no se ven en el código y por qué
- **El candado no basta.** `for update` solo pone en fila: el segundo espera y luego borra lo del primero.
- **Tener versión no es estar protegido:** hay que ver de qué fila es, si la pantalla la manda y si es la de cuando se abrió.
- **El detalle del choque lleva el valor de ahora** y queda en el registro de errores de Postgres, como los mensajes de hoy.
- **Las migraciones se unen en orden de número**, aunque se construyan a la vez: el ambiente de pruebas rechaza un número menor al último.
- **Cuenta del dueño** (Ángel, 24-dic): ve y corrige todo, un hospital a la vez; el historial dice «Admin»; al jefe no le llega aviso.

## Trampas conocidas
- Las funciones se reemplazan entre migraciones: la vigente se lee en una base migrada (`pg_get_functiondef`), no en un archivo.
- `configuracion_servicio` es una sola fila que cambian Piso, Quirófano y Acceso: su versión sube con cualquier ajuste.
- Base local en un contenedor nuevo: `service postgresql start` y ponerle a `postgres` la clave que espera `scripts/bd-local.sh`. Con `createdb -T` cada ayudante tiene su copia en segundos.

## Qué usa de otros módulos y qué usan de él
- **Usa:** la sesión y `app.contexto_acceso()` de Acceso. **Lo usan todos:** separación, en vivo, bitácora, errores y, cuando exista, la protección de guardados.

## Regla inviolable de Ángel (27-dic-2026): compatible con el conector MCP
«todas las contrucciones se deben hacer acorde para que sean compatibles con el conector mcp». Manda `CLAUDE.md`, «Listo para el conector MCP». Toda revisión lleva «Compatible con MCP: sí / no»; sin un sí no se une.
- **Pendiente en mi siguiente PR:** decir en esa sección de `CLAUDE.md` que Ángel la declaró regla inviolable el 27-dic-2026 y que lo que no cumple no se une.
- **Pedido 2026-12-27-126** (Base lleva la preparación para MCP): revisar todo lo construido contra esas reglas. **No empezar** hasta que el PM avise: entra cuando todas las sesiones entreguen al 100 %.
- 385 y 389: sí cumplen (avisado al PM; lo confirma Acceso).

## AHORA: 1-ene-2027, 16:10 UTC, duodécima nota (manda sobre las de abajo)
**Dos pedidos del PM a la par; si chocan, va primero 162.** Todo PR lleva «Compatible con MCP». Sin cambio visible.
- **162, seguridad.** El detalle lo mandó Seguridad (`session_01SFKuRX1NSi3heAFafdgJFj`) por mensaje y es reservado: aquí y en GitHub solo la regla nueva; si falta después de resumir, pedírselo. Un PR por punto, en orden: 3, 8 y 9. Migraciones 1532 a 1534. Revisa Acceso; al terminar cada uno, avisar a Seguridad con la rama: lo repite y contesta. Usar los avisos que ya existen; texto nuevo, captura para Ángel antes de unir. El número del tope del punto 9 lo dice el PM.
  - **Punto 3, en curso:** rama `base/guardado-de-quien-lo-hizo`, carpeta `firma` (solo local todavía). Regla: un guardado solo queda a nombre de quien lo hizo; si en el equipo ya está otra persona, se rechaza con «Tu sesión terminó. Vuelve a entrar para seguir.» (ya existía), SQLSTATE 42501, pista `otra_persona`.
    - Cómo: el navegador agrega `x-persona-de-la-pestana` a todo lo que no es GET (`navegacion/persona-de-la-peticion.ts`, puesto en `instrumentation-client.ts`) con la persona del **documento** (`personaDelDocumento()`), nunca la de la cookie. `clienteServidor()` la pasa a la base; `clienteServidor({ entrando: true })` no (PIN, elegir nombre, entrada). No se pasa al pintar (`rsc` sin `next-action`). Una acción sin el dato manda `sin-decir`, que solo se rechaza en equipo compartido.
    - Base: `app.revisar_persona(persona, compartida)` dentro de `app.sesion()`, `app.jefe()` y `app.moderador()` (1532). Se revisa cada vez que se pregunta quién es, así que cubre el cambio a media transacción. El dato solo rechaza, nunca firma.
    - `proxy.ts`: si la cookie no dice quién abrió la computadora del piso, lo pregunta a la base.
    - **Hecho:** código, migración aplicada en la base local `libreta`, tipos en verde. **Falta:** prueba SQL 1532 con `lib/dos_hospitales.sql` (la sesión 8, «computadora», es compartida y está abierta a nombre de la persona 5), prueba `.sh` con dos conexiones y cambio de persona a la mitad, unitarias de `persona-de-la-peticion` y de `sesionVigente`, prueba de navegador con dos personas en la computadora del piso (base: `pestana-de-su-persona.spec.ts`), que una función nueva que lea quién es sin pasar por esas tres se note, medir cuánto cuesta en una lectura del censo, `bd:todo` y ensayo sin superusuario.
    - Decir al PM: lo escrito se conserva mientras la pantalla siga viva; al entrar otra persona se borra de ese equipo, que es la regla de Ángel.
- **163, fase 3 (velocidad).** Plan `docs/propuestas/fase-3-registro-de-cambios.md`, 8 PR, migraciones desde la 1540. Revisa Rendimiento, con 50 personas antes y después. Falta mandar al PM media página: qué cambió contra `develop`, si algo de las fases 1 y 2 la detiene y el orden; si nada la detiene, empezar sin esperar. Rama `base/fase-3-libreta`, carpeta `fase3`, vacía.
  - Visto hasta ahora: nada de las fases 1 y 2 la detiene. Cambió desde el plan: las lecturas automáticas ya van por `/api/lecturas` (462), así que la pregunta de cambios puede ser una más ahí; hay tablas nuevas de Administrativo y Atención por clasificar.
  - Rendimiento (`session_01SFKuRXx8FkDXqgZiQSLRDy`) midió el 1-ene: 50 personas, abrir 10 a 11 s, ver lo ajeno 9 a 10 s. Cómo repetirlo: rama `rendimiento-guiones-339`, `scripts/rendimiento/fase3/LEEME.md`. Avisarle antes del PR que cambie que todos releen todo.
  - Piso (`session_01SFKuRTpUWrqjzvWLP2onoG`, pedido 165) aligera censo, pase y valoraciones (1535 a 1537) y mandará su diseño. Acordado por mío: las funciones de sesión las toca Base, también para que se llamen menos; Piso hace que su lectura reciba una lista de internamientos (`uuid[]`, nulo = todos) y devuelva la misma forma, y el PR 7 la usa.
- Disco: 4 GB libres. Base local: `service postgresql start`; `libreta` tiene todo `develop` y la 1532.

## AHORA: 1-ene-2027, undécima nota (manda sobre las de abajo)
**Pedido 126: entregado al PM por mensaje** (revisión contra las reglas de MCP, solo lectura, `develop` 75a15bf1d). Nada en curso: espero orden. Base no corrige nada de esa lista; va a Ángel y corrige el dueño de cada módulo. Lo que construyó Base lo revisa Rendimiento.
Orden propuesto: 1) tablero del jefe y lista de personas armados en la pantalla; 2) altas y códigos atados al navegador; 3) limpieza y pasos en acciones de Piso; 4) los 14 archivos de la lista `base` de `capas-permitidas.json`; 5) errores comparados a mano, al tocar cada archivo. Aparte: consultas por periodo que no existen y la identidad del conector (§6.1, decide Ángel).

## AHORA: 1-ene-2027, 12:40 UTC, décima nota (manda sobre las de abajo)
- **Pedido en curso: 126**, orden del PM del 1-ene 12:02 UTC. Revisar todo lo construido contra las reglas del conector MCP (`CLAUDE.md` y `docs/auditoria-arquitectura.md` §6). **Solo lectura: no corregir ni abrir PR de código.** Lo de Base lo revisa Rendimiento. Una falla de seguridad va solo por mensaje.
- **Entrega:** reporte de una página por mensaje al PM: los cinco primeros en orden; lo que no cumple, por módulo y causa (qué es, dónde, qué impide, tamaño, quién lo corrige, si cambia algo visible); qué ya cumple; qué no se pudo revisar. Nada que sea solo gusto. Escribir solo al terminar.
- **Cómo se mide:** copia de `develop` (75a15bf1d) en `mcp126`, `fn.cjs`/`fn.json` (firma y tamaño de cada función) y `sql.pkl` (última definición de cada función de la base) en la carpeta de trabajo. 9,259 funciones; en `src/lib`, 505 de 601 con base reciben `cliente` o la sesión.
- **Ya cumple:** el verificador de capas pasa; `src/lib` no importa pantallas; ingreso, egreso y salidas, jefatura (30 acciones), Quirófano (acciones de 3 líneas), Material y Administrativo son envoltorios; las reglas de ingreso y valoraciones están en la base.
- **No cumple, hasta ahora:**
  1. Jefatura: el Tablero del servicio se arma en la pantalla (`jefatura/datos-tablero-servicio.ts`, 400 líneas; también `datos-tablero.ts` y `configuracion/personas/_personas/datos.ts`).
  2. Acceso: `src/lib/servidor/` (`colegiada`, `proveedores`, `envio-codigos`, `mi-acceso`, `acceso-personal`, `codigos-jefatura`, `apariencia`) crea su cliente con cookies dentro de la función; no recibe `cliente`.
  3. 14 archivos de pantalla con consulta directa (lista `base` de `scripts/capas-permitidas.json`): Piso 4, Acceso y Jefatura el resto.
  4. Piso: limpieza y validación en la acción (`_piso/acciones-ciclo.ts`, `acciones-series.ts`, `acciones-pedir*.ts`); «agregar pendiente del jefe» junta dos pasos (crear y asignar) en la acción. La base ya valida, así que es de peso medio o bajo.
  5. Errores de la base comparados con su código crudo en unos 25 archivos de `src/lib/servidor`, Jefatura y Piso.
- **Falta revisar:** Quirófano (`personas-colegiada.ts`, `mesa/util.ts`, `calendario/ocupacion.ts` y si repiten reglas de la base), rutas `/api` de impresos, `_piso/datos.ts` y los `datos.ts` de las páginas, consultas que no existen (§6, punto 6), y la identidad del conector (§6.1, decisión del dueño).

## AHORA: 31-dic, 17:05 UTC, novena nota (manda sobre las de abajo)
- **158 cerrado:** 462 y 464 unidos (9343159f8). Sin pedido en curso: esperar al PM. Lo que sigue solo con su orden: 126, «En vivo» caído, fase 3.

## AHORA: 31-dic, 12:30 UTC, octava nota (manda sobre las de abajo)
- **158:** Rendimiento pasó el 464 en 5eb803babfe3cd52e47e739e5261b1296eaa30e4, MCP sí, en verde. Reporte final mandado al PM. Solo falta el sí de Ángel al lugar; lo une el PM. Sin otro pedido en curso.
- **Menores, a la lista, sin tocar:** la lista del Censo en teléfono no baja de gasto; al deslizarla con equipo lento hay tareas de hasta 109 ms.

## AHORA: 31-dic, 11:40 UTC, séptima nota (manda sobre las de abajo)
- **158:** el lugar nuevo del aviso ya está en el 464 y Rendimiento lo pasó (b4e32b68d, MCP sí). El PM pidió bajar el gasto de procesador sin cambiar el lugar: sha 5eb803babfe3cd52e47e739e5261b1296eaa30e4; Rendimiento repite solo eso, con 60 pacientes y equipo lento.
- **Al pasar:** mandar al PM el sha en verde y revisado. No se une hasta el sí de Ángel al lugar. Límite ya dicho al PM y puesto en la página: con el Censo lleno en teléfono a veces no hay hueco y cubre un renglón.
- **Trampa:** `pacienteEn` abre un dispositivo por paciente y el enlace se agota; para sembrar 60, un solo `dispositivoDe`.

## AHORA: 31-dic, 10:05 UTC, sexta nota (manda sobre las de abajo)
- **Pedido en curso (158), detenido por una respuesta:** Rendimiento pidió en el 464 cambiar solo el lugar del aviso. La corrección está en la rama `base/aviso-lugar-libre` (b4e32b68d), encima de 528e02fa7, sin subir al 464 porque cambia algo visible. Pregunta hecha al PM a las 10:02 UTC con la página de capturas.
- **Con el sí:** adelantar `base/aviso-sigue-guardando` a esa rama, esperar `cambios`, `guardas` y `verificar`, ajustar el cuerpo del PR, mandar el sha a Rendimiento (repite solo el lugar) y, al pasar, un reporte al PM con el sha. No unir.
- **Hecho:** `lugar-libre.ts` y `PildoraLibre.tsx`; «Guardando» sigue la misma regla; `capas-permitidas.json` ya confirmado al PM.

## AHORA: 31-dic, 09:10 UTC, quinta nota (manda sobre las de abajo)
- **Pedido en curso (158):** el 462 está unido (56c5493b7). Queda el 464, sha final 528e02fa757cb58d054b400a2417eec74c2f04a4, con el 462 adentro: `cambios`, `guardas` y `verificar` en verde, 9 de 9 en navegador. Rendimiento ya tiene ese sha y lo prueba en vivo.
- **Lo que sigue:** cuando Rendimiento diga «pasa» y «Compatible con MCP», mandar al PM un solo reporte con el sha y que `scripts/capas-permitidas.json` solo bajó con el 462 (salió `_piso/acciones-en-vivo.ts`, ninguna subió). No contestarle antes. No unir nada.
- **Decidido:** Ángel aprobó el aviso a los 5 s; texto y aspecto no se tocan. Lo menor va a la lista del PM, sin PR; ya se le mandó: «adelante» en la mesa, la prueba de la colegiada, el «No se pudo» lento sin aviso y Quirófano con más de 8 s por viaje.
- **Después, solo con orden del PM:** 126 (preparación MCP), «En vivo» caído con servidor lento, fase 3. Al final: PR 11 de la fase 2 y quitar el camino viejo de guardar.
- **Trampas:** una prueba que cae sola con el equipo cargado se repite muchas veces con y sin el cambio antes de culpar a nadie; en Quirófano la pantalla se relee por GET o por la acción `releerPantalla`, y una prueba debe mirar lo que se ve, no por dónde llegó; las corridas en segundo plano se cortan a las 2 horas; tras un reinicio del equipo, `service postgresql start` y `levantar.sh`.

## AHORA: 31-dic, 07:35 UTC, cuarta nota (anterior)
- **Orden del PM (07:01 UTC):** 462 a Rendimiento, luego el 464; «Solo eso. Mándame cada sha en verde y revisado». Los dos, cerrados en su alcance: solo adaptarlos al 460 y corregir lo grave que causen; lo menor, a la lista, sin PR. Lo de quién queda como autor de un guardado, si Rendimiento lo pide: detenido, es de Seguridad.
- **462:** 3b91b66df, con el 460 adentro, en verde y mandado a Rendimiento; 508 de 508 en navegador. **Rendimiento: pasa** (08:55 UTC), MCP sí; reportado al PM, falta que lo una. Menor para la lista: en Quirófano, con más de 8 s por viaje, lo de otra persona no se ve ni se avisa hasta que mejora la red.
- **464:** d43bb66cd, con el 460, en verde, 26 de 26 y mandado a Rendimiento. Tras unirse el 462, traer `develop` otra vez, repetir `sigue-guardando` y mandar el sha final. Nada visible cambia.
- **09:10 UTC: el 462 ya está unido.** 464 final: 528e02fa7, con el 462 adentro, 9 de 9 en navegador. Falta el dictamen de Rendimiento; entonces, al PM: el sha y que `capas-permitidas.json` solo bajó (una entrada menos, `acciones-en-vivo.ts`; ninguna subió).
- **Corrida larga del 462:** de las fallas que no piden WebKit, ninguna es de la app por el 462.
- **Para la lista del PM (no corregir):** (1) la mesa de Quirófano, «adelante» después de «atrás»: a veces se queda en «Todos» en vez del mes, 2 de 50 con el equipo cargado, igual sin el 462; (2) `quirofano-colegiada-dos-personas:295` cambia la base mientras la pantalla relee: es la prueba, de Quirófano, y cae igual sin el 462; (3) un «No se pudo» lento (460) no enseña «Guardando» ni «Sigue guardando».

## AHORA: 31-dic, 05:00 UTC, tercera nota (manda sobre las de abajo)
- **Aviso, PR 464** (81136826145c): en verde y reportado al PM. Sale a los 5 s; con el 462 un guardado normal tarda 0.2 s y con 2 s por viaje, 5.1 a 6.2. Capturas: https://claude.ai/artifact/AXj9G1du8HADPqfXeB5ATo. **Ángel lo aprobó a las 05:45 UTC: «Sí, dejar el aviso así».** No cambiar texto ni aspecto; si al adaptarlo cambia algo visible, decirlo antes. Orden: 460, 462, 464. Falta la revisión de Rendimiento. No contestar al PM hasta tener el sha final en verde y revisado.
- **La del pase** (`completar-con-circulo`): es la prueba, reportado. Corregida en el commit local 5343e0f58 del árbol del 462, **sin subir**: medir alturas y `data-quieto` antes de `cadena(ids[i])`. Sube al adaptar el 462 al 460.
- **Sigue:** al unirse el 460, traer `develop` al 462 y al 464, adaptar, probar (también `entrega-todo-lo-operado`) y avisar los sha. Corrida larga del 462 en marcha: `columnas-tipo-hospital:625` cae solo porque aquí no hay WebKit.

## AHORA: 31-dic, 04:35 UTC, segunda nota (manda sobre todo lo de abajo; la de «05:30» es anterior a esta)
- **Pedido 158, PR 1: abierto, 462** (`base/guardados-sin-espera`, 603570ad4; árbol `scratchpad/boton`). CI en verde. Suscrito. Tres commits: A (lecturas), B («atrás») y una prueba de antecedentes. **Todavía no se mandó el sha al PM**: falta terminar la corrida larga y lo que diga Rendimiento.
  - Rendimiento lo leyó sin falla grave a la vista; lo prueba después del 460. Se cruza con el 460 en `HojaDonadores`, `acciones-prioritarios`, `ModoPendientes`, `pendientes/acciones` (y `sin-errores-mudos.test.ts`): **entra primero el 460**; al unirse, traigo `develop`, adapto (lo suyo pasa por `enOrden(accion)(…)`) y Rendimiento ve la mezcla.
  - Cambió desde la nota anterior: `lectura` se llama `soloLeer`. La marca en los argumentos **no servía** (Next quita los que la acción no usa): ahora el tope va por el id de la acción, que da `src/id-de-accion.ts` con `encodeReply` interno de Next, puesto desde `instrumentation-client.ts`. Una acción que pase por `soloLeer` nunca debe escribir.
  - Se quedan con aviso a la vista, a propósito (decirlo al PM): `CicloPendiente` y `EnlaceYActas`.
  - `AlVolver` devuelve la relectura si la pantalla cambia su dirección antes de pedirla (sospecha de Piso, confirmada en el código).
- **Corrida larga** (2822 pruebas, lista en `scratchpad/lista.txt`, resultado en `todo.log`): fallan las de WebKit (no hay aquí). Por aclarar, repitiéndolas solas: `completar-con-circulo:524` (pase, teléfono; pasó con la máquina muy cargada) y `entrega-todo-lo-operado:330` («Cirugías hoy» sin «1 suspendida»; ver si también cae en `develop` con el árbol `aviso`). Al terminar, marcar la casilla del PR 462.
- **PR 2 (el aviso), construido, sin PR** (`base/aviso-sigue-guardando`, árbol `scratchpad/aviso`, sale de `develop`; correrlo con `e2ea.sh`, puerto 3490). `esperandoDesde()` en `acciones.ts` y `useSigueGuardando` en `AvisosDeGuardado.tsx`; `e2e/sigue-guardando.spec.ts` 3 de 3. Propuesta: **5 segundos**. Falta: medir otra vez con el 462 cuánto tarda un guardado con 1 s y 3 s por viaje (antes: normal 0.6 s, 1 s por viaje 4.9 s, 3 s por viaje 16.6 s, casi todo fila) y con eso sostener o cambiar los 5; capturas al doble de resolución de teléfono y computadora en una sola página para Ángel; PR; revisión de Rendimiento. **No se une sin el sí de Ángel.**
- **460 (Piso):** les permití `antesDeMandar` en `en-camino.ts` (que siempre termine, con prueba, y nada de la persona anterior) y que `sin-errores-mudos` reconozca `enOrden`. Cuando manden el sha, ver solo esa diferencia.

## AHORA: 31-dic, 05:30 UTC (anterior)
- **Pedido 158, PR 1 en obra** (`scratchpad/boton`, rama `base/guardados-sin-espera`, subida; todavía sin PR ni CI). El pedido completo está en la sección de abajo.
- **Hecho (parte A, primera mitad):** `src/lib/navegacion/fila.ts` (`leerAparte`, `lectura`, `conTope`, `vigilarFila`), `ruta-de-lectura.ts`, `src/lib/servidor/lecturas-aparte.ts` (la lista de lecturas, con el cliente como primer parámetro) y `src/app/api/lecturas/[cual]/route.ts`. Ya cambiadas todas las lecturas automáticas; tipos en verde.
- **Decidido:**
  - `leerAparte` espera a los guardados en camino y repite (hasta 3 veces) si uno terminó mientras leía: se pinta lo mismo que cuando iba en la fila. El canal no espera.
  - El canal y el latido, por POST (uno trae el token, el otro anota); lo demás, por GET. Siempre contesta `{ valor }`; 404 si la ruta ya no existe (sale «versión nueva»).
  - En `useDatosMs` y `useSemana` se agregó un turno: la lectura que salió antes no pisa a la que salió después.
  - `releerMsAccion`, `leerPeriodoMsAccion`, la semana y la cola de `conComprobacion` y `releerPantalla` se quedan en la fila, con tope.
- **Falta:**
  1. Borrar las acciones que ya nadie usa (lista: la de abajo; `node ../usos.cjs` en `boton` dice quién usa cada una) y bajar `capas-permitidas.json` (`acciones-en-vivo.ts`).
  2. `lectura(accion, …)` en las lecturas de un toque que se quedan (hojas, buscadores, material, mesa, calendario); `conTope(accion)` a nivel de módulo para los buscadores que se pasan como propiedad. No ponerlo a lo que escribe ni a la entrada, huellas y códigos.
  3. Callar el aviso en `PedirPendiente`, `PedirDelJefe`, `MarcarPrioritario`, `CicloPendiente`, `PedidoConPreguntas`, `FotoDelPendiente`, `HojaFotoAlRecabar` y `PanelDePendiente` (`fallaDeAccion` → `fallaDeAccionCallada`), solo donde la pantalla ya sigue sin él.
  4. `sin-errores-mudos.test.ts`: que también mire lo que va dentro de `lectura(…)`. Usa `misAsignadosAccion` en su caso sembrado.
  5. Pruebas viejas por poner al día porque cuentan esas acciones: `e2e/apoyo/dos-personas.ts` y `e2e/al-instante.spec.ts`; `hoy/pase/page.tsx` la nombra en un comentario.
  6. Pruebas: unitarias de `fila.ts` (tope, marca, espera, repetición) y de la ruta (GET y POST, nombre desconocido); comprobar que ninguna lectura devuelve `Date`, `Map` ni `Set` (ahora viaja en JSON); de navegador, con red colgada y lenta: guardado una vez y en orden, también en Jefatura y Administrativo.
  7. Commit B («atrás») y sus ocho pasos. Después, verificar, traer el 460 si ya entró, PR y revisión de Rendimiento.
- Luego el PR 2 (el aviso).

## AHORA: 31-dic, 03:45 UTC (anterior; el pedido sigue vigente)
- **458 unido** (b25c8146a). **1529 instalada** y reportada. **460 de Piso** ya no es borrador (35f3c0cb6); le di el sí en f256f4740 a `_piso/en-camino.ts` y `_piso/AvisosDeGuardado.tsx`: ver solo lo que cambió en esos dos.
- **Pedido 158, a construir** (PM, 31-dic 03:24; Ángel dijo que sí a las tres cosas). **Dos PR, sin SQL.** Revisa Rendimiento (red colgada y lenta, «Compatible con MCP»). Mandar al PM el sha en verde de cada uno. Si coincide con el 460 en un archivo, entra primero el 460 (coincide en `Prioritarios.tsx`, `acciones-prioritarios.ts`, `pendientes/acciones.ts`, `ModoPendientes.tsx` y `AvisosDeGuardado.tsx`).
  1. **PR 1, dos commits, ningún texto nuevo.** A: las lecturas automáticas salen de la fila de guardados en todas las pantallas (también Jefatura y Administrativo, que faltó probar); tope de 8 s a las que se queden; callar el «No se pudo completar…» junto a un guardado bueno. Los guardados conservan fila, clave y orden. B: «atrás» casi en el acto relee; con prueba en los ocho pasos del censo.
  2. **PR 2, el aviso:** «Sigue guardando. No cierres la app.», solo cuando de verdad tarda, sin toques, se quita al guardarse. Proponer desde cuántos segundos y por qué. Capturas en una sola página, teléfono y computadora. No se une sin el sí de Ángel.
- **Cómo lo hago (carpeta `scratchpad/boton`, rama `base/guardados-sin-espera`, desde b25c8146a; aún sin cambios):**
  - Las que corren solas (sondeo, en vivo, al montar la pantalla) pasan a rutas GET con `leerApi` y `AbortSignal.timeout(8_000)`, con funciones de `src/lib/datos` que reciben el cliente; el servicio sale de la sesión. `/api` no pasa por el proxy (no marca actividad). Conservar lo que contesta hoy cada una: null si el servidor no la tiene, undefined si no llegó.
  - Lista: canal y huella del piso, `pacientesEnQuirofano`, `misAsignados`, `versionPrioritarios`, `seriesDelPiso`, `leerDetallesPersonal`, los dos historiales del pase, la ventana de entrega, canal y huella de Quirófano, `releerMiServicio`, el mes de Mi servicio, avisos y bandeja de la mesa, estado de la colegiada, compromisos, presentes, cirugías de la mesa. El latido de Modo pendientes escribe: por POST, no por GET. `node ../auto.cjs` (en `boton`) lista las acciones que se llaman desde un efecto.
  - Las que se quedan (abrir una hoja, `releerPantalla`): cortar el `fetch`, no `Promise.race`: Next no suelta la fila con eso. El cliente no da el id de la acción; idea: un argumento de más al final, con los que falten en `undefined`, que el `fetch` envuelto en `sin-red.ts` reconoce en el cuerpo. Solo lo ponen las lecturas: un guardado nunca se corta.
  - La comprobación tras perder la respuesta en Mi servicio (`conComprobacion.ts`) se queda en la fila.
  - B, ya ensayada: `scratchpad/atras-arreglo.diff`, `orden-ensayo.test.ts` y `tmpatras.spec.ts`. Mirar también el caso que avisó Piso: que el efecto de `AlVolver.tsx` se repita antes de pedir la lectura.
- Guion para navegador: `scratchpad/e2e.sh <log> <args>` (base 56322 en la 1529).

## AHORA: 30-dic, 23:10 UTC (anterior)
Instaladas en staging: hasta la **1528** (1527: PR 439, 7b5ee86d4, corrida 52837077676; 1528: PR 455, 1c7a6ca26, corrida 52841503518; ya reportadas; sin 1518, 1520, 1522, 1524 ni 1525, que no se usan). Una con número menor que la última instalada, staging la rechaza: comprobado.
- **Unidos:** 446 (325a83649) y 448 de Quirófano, que trae lo de «fin de mes» (444, cerrado).
- Menor de la 1528, avisado a Quirófano: el «No requiere» del ingreso son dos llamadas; convendría una sola función.
- **1529** (155, Quirófano, PR 457, b82c150a0): pasa; ensayada sobre la 1528 con la demo y 45 suspendidas sembradas (`scratchpad/siembra1529.sql` con `ANTES=… ensayo2.sh`); dictamen y reporte enviados. Si cambia la migración, repetir solo la diferencia. Al unirse, leer la corrida.
- **Trampa:** no correr a la vez dos tandas de pruebas sobre la misma base: las `.sh` dejan funciones temporales y candados, y hacen caer la 999 y otras.
- **Ensayo en un paso:** `scratchpad/ensayo.sh <último instalado> <archivo.sql>...` (levanta las bases, deja `sb430` hasta ese número, demo y `db push`). Carpeta `scratchpad/r1516` para las pruebas SQL (`BD_LOCAL=b1523`). La 1527 está en `scratchpad/aparte19`.
- **445 unido** (37850a7dd).
- **Al unirse la 1529:** leer la corrida de staging y decirle al PM.
- **Menor, por corregir con el próximo cambio de navegación** (aviso de Piso, 30-dic): en `direccion-de-la-pantalla.ts`, si se toca «atrás» antes de que corra el efecto de la llegada anterior, `anotarLlegada()` gasta el aviso de releer y la pantalla a la que se vuelve se queda con lo de antes. Solo en las que no tienen en vivo; en navegador no salió en 250 vueltas. Arreglo: con `regreso`, no gastarlo si `vigente(verPuesta(), normal(deNext))` no es la de la barra. No basta comparar `deNext` con la barra: una pantalla puede haberla cambiado al montar (`ponerDireccion`). Con prueba unitaria de ese orden.
- **No empezar hasta que lo diga el PM:** «en vivo» caído con servidor lento, y el 126.
- **Trampa:** la máquina se reinicia sola cada rato; si algo dice «Connection refused», es eso. Tras reiniciarse, `supabase_db_alinst` puede quedar apagado aunque `levantar.sh` termine («auth 503»): `docker start supabase_db_alinst` y esperar «auth 200».

## AHORA: 30-dic, 08:35 UTC (anterior)
- **Unidos y aplicados en staging:** bloque A (423), 426 (la 1485 corregida), bloque B (425) y Piso (427, 1500 a 1504). develop 33bf3bb6. **125 cerrado**; separación de claves y llaves completa. 399 cerrado.
- **PR 428 unido** (los dos menores del 399). Rendimiento anotó un menor, sin corregir: si el dedo baja antes de los 0.8 s y se levanta después, ese clic pasa.
- **1513 de Quirófano** (02f8f0375): pasa, enviado a Quirófano y a Administrativo.
- **`bloque-lista`** (Administrativo, 5806c186d): el ensayo sin superusuario pasa (1505 a 1515 sobre la 1504, carpeta `scratchpad/sb1504`). Si cambia una migración (quizá la 1508), repetirlo. Al unirse, leer la corrida de staging.
- **Falla ajena avisada al PM:** 3 de `donadores-cuantos.spec.ts` caen en develop (de Piso; la :113 es la prueba, la :143 por aclarar).
- **`HojaImprimirPDF.tsx` cedido a Material** (rama `material-vale-misma-persona`, ede8e1058): pasa, enviado. Un límite aceptado: si la regeneración falla, «Imprimir» sigue con el PDF anterior y la base no lo anota. su migración (era 1516, será **1517**) ensayada como en staging sobre la 1515: pasa. Va después de `bloque-lista`; al unirse, leer la corrida.
- **430 unido e instalado en staging** (a542ef87b, corrida 52752668296: 1505 a 1515, sin errores, 30-dic 12:45 UTC).
- **30-dic, 13:40 UTC. Fila de migraciones ensayada** como en staging, desde la 1515, con la demo y sin superusuario, en este orden: **1516** (PR 438, 8cc993cae; desde el visto solo cambió `bd.ts`), **1517** (Material, PR 436, abb748c6e), **1518** (Piso, PR 439, 57f460f85, borrador), **1519** (Quirófano, f05ce9736) y **1520** (Administrativo, `adm-piso-ya-programada`, 7f94096db). Las cinco entran. Al unirse cada una: leer la corrida de staging y decirle al PM; quien entre después trae `develop` y junta 999, 1486 y `separacion_por_grupo.sql` (1487).
- **1520** (d18bf7e0d): pasa y ensayada sobre 1517, 1518 y 1519. Puede cambiar por la frase de la urgencia sin sala que decide Ángel: si se mueve la migración, repetir el ensayo; si solo la pantalla, no.
- **1522** (el 97 de Piso, PR 439, 839d9b11c, 30-dic 15:30 UTC): pasa en lo de Base, enviado a Piso y al PM; ensayada con la 1521 delante. Faltan la prueba de Ángel, Quirófano, el navegador de Piso y el CI. Al unirse, leer su corrida. Repetir el ensayo solo si cambia la migración.
- **Orden vigente (PM, 30-dic 14:41 UTC):** 1518 sin usar. **1519 instalada en staging** (440, cefa9d9e2, corrida 52772470980). **1521 instalada** (441, 674b3917f, corrida 52777519249). Luego 1522 (el 97 de Piso, PR 439): ensayar con su sha nuevo. La **1520 está detenida por Ángel** y se renumera al retomarla, con un número mayor que el último instalado (staging rechaza uno menor; comprobado). `sb430` está en la 1522, sin la 1521.
- **PR 439 de Piso** (8028da1b2, 30-dic 14:40 UTC): pasa en lo de Base, enviado a Piso y al PM. La 1518 nueva ensayada como en staging sobre la 1517, con la 1519 y la 1520 encima. Faltan el dictamen de Quirófano sobre lo que creció la 1518, la tanda de navegador de Piso y el CI. Repetir el ensayo solo si cambia la migración.
- **1516 instalada en staging** (438 unido en 2bf78ac3c, corrida 52760297112). **1517 instalada** (436 unido en c7f6806bf, corrida 52763900190). Sigue la 1518 (439).
- **430 instalado** (1505 a 1515). «En vivo» y el 126: no empezar hasta que lo diga el PM.
- **1519 de Quirófano** (pedido 148): pasa. El texto de `PanelPersonas.tsx` sí está pedido por el PM.
- **127 d de Piso** (1cebb257b): pasa, enviado; ellos agregan una espera en su prueba.
- **Ensayo como en staging** (antes de cada bloque): carpeta con `supabase/` hasta el número ya aplicado, `supabase db reset`, `scripts/demo.sh simular|sembrar|mesa` contra 56322 y luego `supabase db push --db-url`. Tras unir, leer la corrida de «Migraciones a staging» y decirle al PM.
- **Trampas:** con PostgreSQL local apagado, buscar «ERROR» en la salida de psql da pruebas buenas falsas: mirar el código de salida. La máquina se reinicia: `service postgresql start` y `scratchpad/levantar.sh`. Tras `db reset` falta `supabase/local/rol_pruebas_e2e.sql`.

## AHORA: 30-dic, 05:50 UTC (anterior)
**Pedido en curso: BLOQUE A** (Project Manager, 05:20). La fila entra en dos bloques, cada uno con un solo PR; Ángel quiere que esté dentro a las 12:00 UTC. Yo armo el A; Quirófano, el B encima (`bloque-b`).
- **PR 423**, rama `bloque-a` (1bbb6fbf6), carpeta `scratchpad/bloque`, sobre develop 3f2b1421e. Trae 1476, 1477 (413), 1478 (407), 1479, 1480 (409), 1481, 1482, 1483, 1484 (412), 1485 (410), el 399 y el 420 (b273b9647).
- A mano solo se resolvió `tests/lib/separacion_por_grupo.sql` (renglones de la 1487, sacados de la base). Dos cambios de número: 1470 a 1479 y 1479 a 1485. `bd.ts` se volvió a sacar.
- Hecho: SQL 386 de 386, 5333 unitarias, tipos, lint, formato, `verificar` y build.
- **Falta:** navegador (registro `scratchpad/e2e-bloque.log`, corre solo); poner sus resultados en el cuerpo del PR (`scratchpad/pr-a.md`); pedir a Rendimiento que vea solo lo resuelto a mano; mandar a Quirófano el sha nuevo; y avisar al PM en verde con el sha y la lista.
- Reglas del pedido: si una prueba cae, decir primero si es la prueba o la app; ninguna se salta ni se apaga. Una pieza atorada más de 30 minutos se saca y su número se recorre al final. No reescribir la rama: solo agregar commits. Lo revisado no se vuelve a revisar completo.
- Quirófano corre en el B la franja y la programación oficial con el 399; si cae algo del A, avisa. Los PR sueltos los cierra cada dueño cuando entre el bloque.
- **Trampa:** hacer `sed` de un número de migración también cambia claves de catálogo y estados viejos; acotarlo a lo propio.

### Lo demás
- **411, unido** (quedó como 1463). 411, 407 y 409 juntos: 368 de 368 SQL.
- **Segundo PR de Quirófano del 125** (rama `qx-candado-de-su-servicio`, 038f4f7de, 1477): pasa, enviado. El detalle va solo por mensaje.
- **Acceso:** 409 (a260128ff), 415 (d80aacf99) y 418 (ffba11be4, 1493): pasan, enviados. Orden: 407, 409, 418.
- **Base de navegador (56322):** recreada con el bloque A (hasta la 1485). Se recrea en menos de un minuto: copiar `migrations`, `demo`, `local` y `seed` a `scratchpad/alinst-sb/supabase`, `npx supabase@3.4.0 db reset` ahí y luego `supabase/local/rol_pruebas_e2e.sql`.
- **1487:** ese PR, el 407, el 409 y el 418 mueven la misma tabla de grupos; quien entre después la vuelve a sacar.
- **385, unido** (1460). **392:** pasa, enviado.
- **389, unido** (1461).
- **399** (03aecbd9a, con develop): pasa con Rendimiento, 209 de navegador y CI en verde; avisado al PM; entra con el bloque A. «Deshacer» de algo recién programado para hoy (regla 25 bis): pregunta para Ángel enviada al PM; no cambiar la app.
  - Menores para un PR siguiente: en `programar-la-ultima`, «y se abre sin elegir a nadie» también sale con «atrás» en computadora y en iPad acostado (hoy sale con el enlace y no vigila esos tamaños). Un doble toque muy rápido en «Deshacer» del aviso deja caer el segundo en lo que hay detrás (igual en develop); el PM ya dijo que sí, los dos en un PR chico después de unir el 399.
- **409 de Acceso** (f753702b3, 1480): pasa, enviado.
- **125:** cada dueño ya tiene su lista y yo reviso. **Nada de detalle en GitHub.** Números: grave de Quirófano 1477, Acceso 1478, Administrativo 1479.
  - Quirófano, lo grave: PR 411 (2bb775968, 1477), pasa, enviado.
  - Ángel decidió: lo que el jefe coloca directo en la mesa cuenta como subido mientras conserve ese lugar; lo de una sala propia, no.
  - Acceso, PR 407 (58c1b7428, 1478): pasa, enviado. La captura del texto nuevo va con el PM. Las SQL de 411, 407 y 409 juntos corren en la base `juntos3` (`scratchpad/sql-juntos3.log`); si algo falla, avisar al PM.
  - Administrativo (181a3d744): pasa.
  - Faltan: segundo PR de Quirófano (puntos 4 a 7), Piso y Material.
- **Prueba 1424 en la rama del 408 de Piso:** falló una vez y pasó en 28 repeticiones. No es por la 1461.
- **Pedido 127 (Piso):** pueden cambiar solo la línea de «Agregar» en `PaseDeVisita.tsx`, con la maqueta aprobada; lo reviso (cancelar regresa el texto, sobrevive a «atrás», no guarda dos veces).
- **Falta después:** separación de Quirófano y Piso; el 126 y «en vivo» caído, solo cuando avise el PM.
- **Trampas:** `scripts/bd-local.sh` tarda de 2 a 6 minutos y todas las SQL unos 15; los choques («deadlock detected») salen por correr a la vez y se repiten solos. Leer las notificaciones antes de cada mensaje.

## Antes: 27-dic, 22:20 UTC
- **385** (8f6575183, con la **1460**, CI en verde): subido a las 22:05 UTC, antes de leer que el PM lo quería en local; ya se le dijo. **No subir nada más ahí hasta que avise** (entra después de los números menores); entonces ponerlo al día una sola vez. Acceso lo vuelve a ver: la 1460 ya no reescribe `canjear_enlace` ni `estado_de_sesion`, les agrega la regla.
- **Trampa:** varias migraciones (1434, 1440, 1446, 1447, 1450, 1451, 1454) modifican funciones con `pg_get_functiondef`; una posterior que escriba la función completa borra esas reglas sin avisar. Agregar, no reescribir.
- **399** (02e822c20): página de capturas y textos enviada al PM, él se la enseña a Ángel: https://claude.ai/artifact/UR6eXXWudkfgnc3SpGs518 . Falta el dictamen de Rendimiento y el sí de Ángel.
- **«En vivo» caído con servidor lento: no empezarlo** (PM, 21:41); espera a que todas entreguen lo que está en curso.
- **Después del 385:** 389 (1464; ajustar la 1487), revisiones de separación de Quirófano y Piso, pedido 125. El 126 solo cuando avise el PM.
- **Base de navegador (56322):** al día hasta la 1455, más la 1611 vieja.

## Antes: 27-dic, 21:50 UTC
- **376 unido.** **395 y 393: pasan** (dictámenes enviados).
- **PR 399** (02e822c20, `base/mi-servicio-menores`, carpeta `scratchpad/menores`): cuatro menores del 376, regla del conector MCP en `CLAUDE.md`, la prueba de «Mi servicio» y `bd-local.sh`. CI en verde. Lo revisa Rendimiento; no se une sin el visto bueno de Ángel a la captura (`scratchpad/mi-servicio-antes-despues.png`, ya enviada).
- **En curso: 385** (carpeta `persona`). Ya entraron 370, 371 y 378: traer `develop`, renombrar 1611 a **1460** (migración, prueba, menciones), pasar las pruebas SQL nuevas a `lib/computadora_del_piso.sql`, correr todo el SQL, subir y avisar al PM. Después, 389.
- **Propuesto al PM, tras el 385 y el 389: «en vivo» caído con servidor lento.** Medido: con el canal caído y 3 s por respuesta, elegir a otra persona tardó más de 40 s en 4 de 5 veces (con canal, menos de 4 s). 63 peticiones en 183 s sin hueco: `canalQuirofanoAccion`, `canalEnVivoAccion`, `versionQuirofanoAccion`, `versionEnVivoAccion` y `versionPrioritariosAccion`. La espera entre reintentos ya crece de 1 a 30 s (`src/lib/en-vivo/conexion.ts`); falta ver quién más pide: probablemente `token()` en cada intento de realtime-js cuando `actual` es null, y el sondeo de 6 s. Medición: `scratchpad/zz-medir.spec.ts` (se copia a `e2e/`, no se sube).
- **Después:** revisiones de separación de Quirófano y Piso, pedido 125; el 126 solo cuando avise el PM.
- **Base de navegador (56322):** al día hasta la 1454, más la 1611. **Trampa:** si se corta Playwright con `timeout`, su servidor sigue vivo en ese puerto y la siguiente corrida no arranca: cerrarlo o usar otro.

## RELEVO 27-dic-2026, 06:00 UTC
- **Límite de Ángel, levantado** (PM, 27-dic 00:57): los tokens ya no son motivo para pausar; se termina todo lo empezado o pedido. Orden: 314, 321 (espera al 305), refuerzos de pruebas. En local, solo las pruebas de lo tocado. La fase 3 sigue sin empezar. Contestar al PM solo si algo detiene.
- **Web en teléfono** (Ángel): se queda solo funcional; el pulido va en las apps nativas. Se corrige lo que impida usarla o pierda información. El botón de módulo se queda solo con su ícono.
- **Unidos:** 267, 308, 309 (pedido 88), 313 (pedido 66) y los de antes.
- **PR 314** (pedido 89, `base/direccion-sin-recargar`, b65d39d5): ya trae el 309 y el 313; en navegador, 33 de 33 junto con lo del 313. Lo revisa Rendimiento; al quedar en verde, sha al PM. Quirófano y Material ya saben que toca archivos suyos.
- **En navegador con develop hasta el 306:** 309, 66 de 66; 313, 61 de 61; 314, 34 de 34.
- **PR 321, menores** (`base/menores-de-candados`, 34f8fa12, carpeta `menores`): en verde y pasa con Rendimiento. Para el alta de un hospital: confirmar su hora antes de estrenar el quirófano, porque las semanas de la colegiada se abren solas y con una abierta la hora ya no se corrige. Entra después del 310 (1399) y del 305 (1403, Piso). Esperar el aviso del PM con el número final (hoy 1400, provisional) y entonces, una sola vez: traer `develop`, renombrar la migración y sus menciones, volver a sacar las tres funciones de una base al día si otra migración las cambió, y ajustar la 1487.
  - Medido: con los datos de la barra retrasados 6 s, lo guardado en la ficha se ve en 0.2 s; no se cambió nada. Sin medir en Configuración.
- **Refuerzos de separación, hechos** (`base/refuerzos-de-separacion`, carpeta `menores`, sale del 321; sin PR todavía): 1486 mira también lo del otro servicio y trae altas; 1487 cuenta por grupo con huella (`lib/separacion_por_grupo.sql`); `1488_tareas_en_un_servicio.sql` corre cada tarea en un solo servicio. Con contraprueba, y las que siembran con la hora actual, a 12 horas y días distintos. Al entrar el 321: unir develop, poner los renglones que dé la 1487, abrir el PR (sin migración; revisa Rendimiento).
- **Trampa:** una prueba que siembra con `now()` puede pasar solo a cierta hora. Se comprueba con un Postgres aparte bajo `libfaketimeMT` (`FAKETIME=+13h`).
- **321 (1407) y 336 (refuerzos de separación), unidos.** La 1488 avisa si una tarea programada no se corre en un solo servicio (`SIN_CORRER=3`).
  - Menor para mi siguiente PR: que la 1488 note también los filtros sobre `servicios` y de la colegiada que hoy no revisa.
- **Revisiones hechas:** 322 y 324, unidos; 351 (0736eb82, Quirófano) y 354 (cc8723a9, Acceso) pasan. 357 (Rendimiento, solo una prueba): pasa, unido.
- **PR 360 de Acceso** (e92ae0e68, pedido 120, fin de la rotación): pasa en base y sesiones; dictamen a Acceso y al PM. Ya no hay nada que hacer salvo que suba otro sha. El PM pidió (09:52) un conteo de solo lectura sobre el punto reservado, sin prisa, después del 333 y solo por mensaje; no cambiar nada. El 333 entra sin esperar turno: subirlo en cuanto Rendimiento termine.
- **314, unido.** Sus menores:
  - **PR 333, pedido 119, urgente** (`base/menor-programar-una-vez`, carpeta `direccion`): «Programar» toma siempre a la última elegida y suelta a la anterior, aunque Mi servicio ya estuviera abierto (Next conserva la pantalla armada). `MiServicioConectado` cuenta cada llegada; las dos vistas se ponen al día con ella. Prueba nueva `e2e/programar-la-ultima.spec.ts`: computadora, iPad acostado y de pie, y teléfono. Lo revisa Rendimiento; Quirófano comprueba que no cambie nada más. Avisar al PM en verde.
    - Pedido del PM (04:50): también si ya estaba abierto, y desde Solicitudes, el censo o un enlace; probar en computadora, iPad y teléfono, con «atrás» y con otra persona a la vez. Quirófano no la toca.
    - Decidido: la pantalla no se vuelve a montar (perdería avisos de guardados y el «Deshacer»); se suelta lo tomado y se cierran las hojas y preguntas de la anterior. Lo que quedó a medio preguntar no se programa. Al girar la tableta no se retoma la cancelada. Con «atrás» no se llega de nuevo (`volviendo`, en `direccion-propia.ts`).
    - **Subido: 4039e542.** Local: 4676 unitarias, 43 de 43 en navegador con la versión final y 170 de Mi servicio y Quirófano; con develop, la prueba nueva falla. CI en verde y avisado al PM. Quirófano: pasa. Falta la revisión de Rendimiento.
    - **Falla media que halló Rendimiento (27-dic 08:03), arreglada sin subir al PR:** con el código de la anterior guardándose, al llegar la respuesta se programaba (iPad de pie y teléfono). Arreglo y pruebas en `base/menor-programar-una-vez-respaldo` (**2df3c761**, con develop unido; ya avisado). Pidió esperar su dictamen completo: entonces, adelantar la rama del PR a lo último de esa rama con lo demás que halle, y avisar al PM en verde.
    - **Grave que halló Rendimiento (ya en develop), corregida en la misma rama:** Next arma la pantalla oculta con la que se dejó cargando; al verse por primera vez con otra, quedaba tomada la primera. Prueba «la primera termina de cargar ya fuera de la pantalla»: 12 de 12 fallan antes y pasan después. Falta que Rendimiento la vuelva a pasar.
    - Ajena al PR, media (Rendimiento): en iPad de pie y teléfono, mientras se guarda, «atrás» y «Solicitudes» no responden hasta que contesta. Sin tocar.
    - **333, 10:45 UTC: subido al PR en d81c8acbb** (2df3c761 más develop, archivos del PR idénticos); Rendimiento: pasa. Unido (11:03). Para después: el aviso «No quedó guardado» no dice de quién es si ya se tomó a otra, y en teléfono tapa los días; «atrás» con la primera cargando y luego «adelante» no toma a nadie; y la media de «atrás» sin responder mientras se guarda.
    - **PR 376, abierto** (3e90eacda, `base/menor-programar-afinar`, carpeta `menores`; orden del PM, 10:38): 1) en iPad de pie y teléfono se puede salir mientras se guarda (`useEnCurso` en vez de una transición de React); 2) el aviso de lo que no quedó dice de quién es y en teléfono, con alguien por colocar, sale abajo en su propio lugar; 3) «atrás» y «adelante» mientras carga dejan tomada a quien estaba (`sinAtender`). Pruebas nuevas 12 de 12; sin el arreglo fallan 10. Lo revisa Rendimiento; falta el CI. Después, en espera: la fase 3 no se empieza.
      - **27-dic 11:50, dictamen de Rendimiento por lectura (3e90eacda, CI en verde), seis puntos ciertos.** Corregidos en `base/menor-programar-afinar-respaldo` (d9236918b): mover y «Deshacer» ya no preguntan si llegó otra de «Programar», y las preguntas dicen de quién son; `sinAtender` caduca al tocar cualquier otro enlace; si el código falla con la hoja cerrada, avisa con nombre (`alFallar` en `CapturaCodigo.tsx`); un doble toque a «Deshacer» deshace uno; `useEnCurso` avisa el error en vez de tirar la pantalla; todos los avisos llevan nombre y en teléfono salen abajo mientras hay alguien por colocar, sin saltar al soltarla.
      - **Subido al PR: 9325f3397** (con `develop` unido; 213 de 213 en navegador; 7 pruebas nuevas en 4 equipos). Falta que Rendimiento corra sus guiones y el CI. El aviso que se va solo sigue arriba: abajo, a 360×640, no cabía el calendario.
      - Aceptado y por decirle: si el código choca con el que puso otra persona y la hoja ya se cerró, no hay aviso (nada se pierde: queda el de la otra). Trampa: en `menores`, no compilar con pruebas corriendo; puertos usados hasta el 4010. Revisar el 376 a las 12:37 UTC (tarea programada).
    - **Revisados el 27-dic:** 372 de Acceso (fbd60af36, solo el renglón de `funciones-concedidas`) y 374 de Quirófano (e2db475bd, `vacuum (parallel 0)`): pasan. La 1386 tiene un `vacuum analyze` en paralelo que podría fallar igual; dicho a Quirófano y al PM.
    - **376, 14:30 UTC:** CI en verde en 9325f3397. Rendimiento va a la mitad y pidió no subir todavía; sus tres primeros puntos están corregidos o contestados en `base/menor-programar-afinar-respaldo` (13eaa2836, probado: 125 de navegador). Al llegar el resto: corregir, unir `develop`, probar y subir todo junto a `base/menor-programar-afinar`.
    - **Pedido del PM, 14:51 UTC, para después del 376 (adelantado mientras Rendimiento revisa; sin PR todavía):** una ventana abierta sobre otra queda debajo al salir y volver con «atrás» (visto en Material: el pedido desde la ficha de una cirugía; tapa «Guardar material»). Corregir en la pieza común sin cambiar cómo se ve; probar también en Piso y Acceso, teléfono y computadora. Sin migración; revisa Material (mandará los pasos); avisar al PM al estar en verde.
      - Causa: al volver, cada ventana corre su efecto en el orden del código (los hijos primero) y la de abajo se abre al final. Corrección, compilada y sin probar en navegador, en `base/ventanas-al-volver` (carpeta `direccion`): `src/componentes/ui/orden-de-dialogos.ts` (`mostrarDialogo`, `olvidarTurno`), usado en `useDialogo`, `Hoja`, `EmbudoGuiado`, `TarjetaModal` y `_piso/TarjetaPaciente.tsx` (de Piso: avisarle en el PR). `CubiertaSesion` no se tocó.
      - 15:15 UTC: `e2e/ventanas-al-volver.spec.ts` lista (Mi servicio, Piso y Acceso, a 1440 y 390); en `develop` fallan Mi servicio y Piso, con el cambio pasan las seis. Material ya mandó los pasos. Falta: el resultado de las hojas vecinas (`scratchpad/e2e-ventanas.log`), poner en la prueba un texto en Observaciones y comprobar que sigue, abrir el PR y mandar el sha a Material y al PM. Un menú (`Popover`) abierto en una ventana no se cubrió.
    - **PEDIDO 2026-12-27-122 (PM, 15:12 UTC; después del 376, junto o antes que las ventanas):** todo acceso lleva una persona elegida; lo exige la base, no solo la pantalla. Siguen igual, con prueba de cada uno: nombre y PIN, enlace de Piso, el de la programación, los dos de la colegiada, QR de cirugía, proveedores y la dirección de la tele de turnos. Sin borrar tablas ni historial; si algo dependía de lo que se quita, detenerse y decirlo. Lo revisa Acceso; el número lo da el PM al estar listo. En GitHub, solo la regla, sin el caso. Mandar a Acceso, por mensaje, lo que debe confirmarse en producción (fase 17); el detalle está en mi mensaje al PM de las 11:46 UTC, punto 3. Hay que cambiar cómo siembran sesiones unas 35 pruebas SQL y `e2e/pestana-de-su-persona.spec.ts`.
      - **16:30 UTC, en construcción:** `base/acceso-con-persona` (carpeta `persona`, sale de `develop` 9f89c2499; subida). Migración provisional `1611_acceso_con_persona.sql`: regla en `privado.enlaces_acceso`, la misma en `canjear_enlace` y `estado_de_sesion`, y se retira `app.crear_enlace(uuid, ambito_acceso)` (quedan la de persona y la de Piso). Ninguna de las entradas que deben seguir usa esa tabla salvo la de Piso y la de persona: no hay que detenerse.
      - Pruebas SQL: unas 150 pasaron a la computadora del piso con `supabase/tests/lib/computadora_del_piso.sql` (`entrar_al_piso`, `entrar_alguien_al_piso`; `enlace_sin_persona` y `abrir_sin_persona`, para comprobar que no leen). Base `bd_persona`; `p122/correr.sh` corre las que se le den. Faltan por ajustar: 002, 009, 011, 012, 013, 030, 031, 040, 050, 080, 186, 252, 680, 801, 850, 880, 999, 1120, 1243, 1265, 1271, 1304, 1339, 1372, 1387, 1434; luego las `concurrencia_*.sh` (acceso, censo, clínico, doble trabajo, turnos), correr todas, una prueba 1611 nueva (dos unidades, cada entrada que sigue y contraprueba), `src/tipos/bd.ts`, `src/lib/acceso/canje.ts` (comentario), `e2e/apoyo/supabase.ts` y las de navegador que llaman `crearEnlace` (pestana-de-su-persona, acceso, capturas-marca-autoria).
      - Decir al PM: `app.fn_tomar_turno` (tableta de turnos, sin pantalla) queda sin quien la llame, porque Atención usa `app.tomar_turno`; `/elige-nombre` y `app.declarar_personal` quedan sin uso, para que Acceso los quite después; y los PR abiertos que siembren con `crear_enlace` deben usar la ayuda nueva.
      - **Ventanas:** la base local quedó al día con la 1438 y se repite la corrida de vecinas (`scratchpad/e2e-ventanas.log`, puerto 4167); la prueba ya comprueba lo escrito en Observaciones (sin confirmar en commit). Lo que falle mientras se corre SQL a la vez puede ser por lentitud: repetirlo solo.
      - Se borraron del equipo 23 carpetas de trabajo viejas, ya subidas; `alinst-sb` y `levantar.sh` siguen.
      - **27-dic, después:** ventanas es el **PR 383** (551df522b, en verde; lo revisa Material; avisado al PM). Las 5 de «Personas y acceso» en `choque-dejar-y-conservar` fallan igual en `develop`: ajenas, avisado al PM.
      - **383, unido.** **122: PR 385** (8076d1978, `base/acceso-con-persona`), con `develop` hasta el 363; enviado a Acceso con lo de la fase 17. SQL, unitarias y 132 de navegador pasan; `acceso-sin-telegram` falla a veces (2 de 16; 0 de 10 sin el cambio; paso solo de pantalla). Falta: CI en verde, avisar al PM y pedir número; al darlo, renombrar la 1611 y su prueba y traer `develop`. Si entran antes el 370, 371 o 378 de Quirófano, sus pruebas SQL usan la siembra vieja: pasarlas a `lib/computadora_del_piso.sql`. Decir al PM que `app.fn_tomar_turno`, `/elige-nombre` y `app.declarar_personal` quedan sin uso.
      - **385, 16:39 UTC: CI en verde (8076d1978), reportado al PM.** Lleva la **1460** y entra **después** del 370, 371 y 378 de Quirófano; el PM avisa cuando sea mi turno. Entonces, una sola vez: traer `develop`, renombrar la 1611 y su prueba a 1460 (y sus menciones), pasar las pruebas SQL de esos tres a `lib/computadora_del_piso.sql`, correr todas las SQL y avisar al PM en verde. Falta el dictamen de Acceso.
    - **PEDIDO del PM, 27-dic 16:39 UTC (solo lectura, reporte corto):** «qué falta para cerrar las fases 1 y 2. Compara `PLAN.md` y los dos planes, renglón por renglón, con lo que hay en `develop` y en los PR abiertos: qué módulo ya se puede encender, cuál no y por qué, y qué pantallas, PDF o funciones todavía no usan la hora de su hospital. Lista por módulo, con dueño. Sin contratos: están en espera. Si algo de lo que falta es tuyo y no choca con los PR en fila, empiézalo y dímelo. El 376 sigue con Rendimiento.»
      - **Reporte enviado y contestado por el PM.** Encargó: 1) el **PR 387** (4bc44baa7, `base/pdf-hora-del-hospital`, carpeta `piepdf`) lo revisa **Material**: mandarle el sha en verde y averiguar antes qué unitaria falló una vez (4 corridas completas con detalle en `scratchpad/u1..u4.json`); 2) mandar a cada dueño su separación (hecho); 3) guardar aquí la lista por módulo (hecho). `rol_del_servicio`, de Acceso. El PR 11 y el camino viejo, al final.
      - **387: unido** (17:32 UTC), Material lo pasó; la unitaria que falló era `verificar-aislamiento.test.mjs` y era por mis pruebas, que aún llevaban una zona escrita a mano; corregido antes de subir. Enviado a Material (4bc44baa7).
      - **Llaves mías: PR 389** (9624d9714, `base/avisos-de-su-hospital`, carpeta `scratchpad/llaves`, base `bd_llaves`), con la **1464** definitiva. **CI en verde el 27-dic, 17:36 UTC.** **Acceso lo pasó** (17:55 UTC). El 392 de Material (1466) también baja «llave»: juntos, 77; el segundo lo ajusta. El PM pidió (18:07 UTC) una sola consulta de solo lectura con las 82 llaves de todos los módulos; mandada y probada (`scratchpad/consulta.sql`, lee las llaves del catálogo). **Ángel la corrió (18:11 UTC): «Todo bien», 82 llaves y 4 tablas.** El 389 y el 392 quedan libres, en su turno; avisados Quirófano, Piso y Administrativo. Si alguna de sus migraciones tarda y conviene repetirla, decírselo al PM. Entra después del 385 (1460): entonces traer `develop`, y en la 1487 quedan juntos «recibe» 9 (del 385) y «llave» 79 y «servicio» 2 (del 389); correr las SQL y avisar al PM.
      - **Cola ahora:** 385 (Acceso lo pasó; espera que entren 370, 371 y 378 y el aviso del PM) → 389 → pedido 125. **376: Rendimiento lo pasó (19:52 UTC) y ya está subido en 13eaa2836;** CI en verde y avisado al PM; espera que lo una. Menores que no detienen, para corregir después si el PM lo pide: (a) con red lenta el segundo «Deshacer» no cuenta y en iPad de pie y teléfono el botón se ve activo; (b) ahí mismo, confirmar «¿Desprogramar?» y salir deja al volver una alerta vacía e invisible, que un lector de pantalla podría encontrar; (c) ahí mismo, si otra persona ya programó a la tomada, el aviso no dice de quién es; (d) si ya llegó otra, el aviso de festivo dice «confírmalo» sin dónde. Hay un recordatorio para las 18:10 UTC que revisa el 385, 389 y 376; si nada cambió, se reprograma en unas 4 horas.
      - **Separación por dueño** (listas mandadas por mensaje): Acceso cerrada; Quirófano, Piso, Material y Administrativo deben contestar con su sha. Si piden un único con su servicio en `archivos`, ya va en la 1464.
      - **Trampas nuevas:** el puerto 4190 está prohibido para el navegador (usar 4185 u otro); las pruebas unitarias incluyen `verificar-aislamiento`, así que una zona escrita a mano en una prueba nueva las pone en rojo; tras reiniciarse el equipo, `bash scratchpad/levantar.sh`; correr las SQL de 3 en 3 da «deadlock detected» en unas pocas: repetirlas solas.
    - **PEDIDO 2026-12-27-125 del PM (17:18 UTC), para después de cerrar el 385, el 387 y el 389:** «revisa una por una las funciones de esa cuenta [las que la prueba 1487 cuenta sin dueño: no comparan el servicio en cada tabla que leen]. Primero solo lectura; separa las que están bien, con su razón, de las que hay que corregir, y manda las segundas a su dueño por mensaje. Si alguna deja ver o tocar datos de otro servicio u hospital, avísame de inmediato. Sin detalles en GitHub.» La lista sale en local con `PRUEBAS_LISTA=1`.
      - **PR 386 de Acceso** (b31b47084): pasa; dictamen enviado. **PR 385:** Acceso lo pasó (8076d1978); falta solo su turno.
    - **377 de Acceso** (7940017c3): pasan sus renglones de `funciones-concedidas` y `capas-permitidas`; la 1603 la revisó Piso. 13:15 UTC: su SQL a bec5db8a5 (1436, 1603 y `cierre_de_periodo`) pasa; y la última diferencia, 5daa3c8fe (la 1603 ya es 1437, con `suple_ese_dia`), también pasa. Enviado a Acceso. **Menor mío, para el siguiente PR** (lo halló Piso): en `useCambios.tsx`, si «Deshacer» se rechaza porque ya no se puede, el aviso lo sigue ofreciendo.
    - **Punto reservado:** mandada al PM la consulta de solo lectura (sin acceso al ambiente de pruebas desde aquí); la corre Ángel y el PM pasa los números. No apagar nada hasta su sí, y nada en GitHub.
    - **Falla ajena, de Piso, avisada al PM:** las 2 de «atrás» a la cama en `atras-al-dia` fallan en `develop`; llegó con el 338 y Piso la corrige en el 364: no hacer nada.
    - Historia, 09:45 UTC: en 2df3c761, 167 de 167 en navegador (Mi servicio, Quirófano y `programar-la-ultima`; las dos fallas ajenas ya no salen con develop unido). Rendimiento: las dos graves y lo del código, bien (24 de 24 y 96 de 96); le faltan una sola «Programar», abrir sin elegir, recargar, girar, «adelante», red caída, festivo en teléfono y las de navegador. **No subir al PR hasta su visto bueno**; entonces: traer develop, adelantar `base/menor-programar-una-vez` a la de respaldo, actualizar el cuerpo del PR (código guardándose, pantalla armada oculta, pruebas nuevas) y avisar al PM en verde. Después, borrar la rama de respaldo solo si el PM lo pide.
    - Decidido: al verse por primera vez, `MiServicioConectado` solo hace caso a la barra; si no trae a nadie, no queda nadie tomado. Si la primera ya se vio tomada y se vuelve sin elegir, sigue tomada, como antes.
    - Fallas ajenas, ya en develop (avisar al PM, no corregir): `mi-servicio-cola-y-avisos` a 820 px («Indicadores» encimado con «Deshacer») y `mi-servicio-integracion`, «Teléfono 390».
    - Trampa: `networkidle` no sirve tras «atrás»: `/api/version` queda sin terminar para Playwright. Cada corrida usa el puerto dado y el siguiente.
  - **De Quirófano, no tocar** (PM): en la mesa y en Oficial la barra dice una cosa y se ve otra. **Solo anotado:** «atrás/adelante» cada 30 ms.
- **Trampa:** las pruebas de navegador corren lo compilado (`next start`): `npm run build` antes de cada una.
- **Navegador local:** la base 56322 está al día con `develop` del 27-dic, 12:40 UTC; tras un reinicio, `levantar.sh` (carpeta de trabajo) la enciende.
- **Menores de teléfono del 309, solo anotados:** con el menú de la píldora abierto, «Atrás» cambia la pantalla y el menú se queda encima; cada `refresh()` suma consultas de la barra.
- **«Marcar grave»** pierde lo escrito al ir y volver con «atrás»: ya venía; el PM lo pasa a Piso.
- **Regla de Ángel:** para unir bastan `cambios`, `guardas`, `verificar` y, con SQL, `base-de-datos` en verde, más la revisión. Las grandes corren de noche: no esperarlas; las de navegador de lo tocado, en local.
- **Fase 3:** plan unido (PR 308): `docs/propuestas/fase-3-registro-de-cambios.md`. No se construye hasta que cierren las fases 1 y 2; avisar la fecha a Rendimiento, que cambia `gentio.mjs` antes del PR 4. Los PR 5, 6 y 7 se avisan antes a Piso y Quirófano. Ángel: al quitar un acceso la pantalla se cierra en ese momento, sin dejar nada en el equipo, y lo dice en una línea. Al construir: el retraso al azar de la reconexión, 5 s como máximo. Decidido: el enlace público puede tardar 20 s. La nube de pruebas es de pago, tamaño Micro.
- **293, de Rendimiento:** unido. Falta ver la primera corrida completa de la noche.
- **Pieza de guardados repetidos (1367):** Material cambia sus llamadas y quita `material_revisar_repetido` cuando entre lo suyo. Ningún módulo se enciende hasta que el PM lo pida.
- **En mi siguiente PR:** si falta la zona, `useConsultaMedia.ts` usa la de Mérida sin avisar; cerrarlo antes de que el calendario salga en una pantalla real.
- **Después:** PR de `capas-permitidas.json` (lo revisa Rendimiento), y dejar este archivo en 80 renglones.
- **Trampa:** `npm run bd:todo` tarda más de 10 minutos en este equipo: correrlo en segundo plano y comparar lo que corrió con `ls supabase/tests`.
- **Trampa:** la base de navegador local (56322, proyecto `alinst-sb`) se comparte entre ayudantes. Se reconstruye con `p267b.sh`, solo sin pruebas en marcha: `db reset`, el rol `pruebas_e2e` y la semilla. Está en la 1394; para subirla sin reconstruir: copiar las migraciones nuevas a `alinst-sb` y `supabase migration up`.
- **Trampa:** el equipo puede reiniciarse solo: levantar `service postgresql start`, `dockerd` y `docker start` de los `*_alinst`, y esperar cerca de un minuto a que la API deje de contestar 503; las bases conservan sus datos.
