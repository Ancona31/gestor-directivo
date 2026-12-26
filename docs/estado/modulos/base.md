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

## RELEVO 26-dic-2026, 15:55 UTC
- **Unidos hoy:** 262, 270 y 268 (con lo del 265). Las migraciones 1336 a 1340 ya entraron al ambiente de pruebas. Nombre, turno, baja y reactivar los prueba Ángel con su cuenta; no pedir cuentas ni secretos.
- **Unidos:** 277, 278, 269, 274 y 275 (ya en el ambiente de pruebas, hasta la 1356). El «hoy» del calendario espera el 276 de Piso. El 273 de Acceso lleva la 1358. El 275 lo sigue otra sesión: no volver a suscribirse.
- **Regla del PM:** una falla ajena se le avisa antes de corregirla; quizá otra sesión ya la tiene.
- **Orden de lo mío** (PM, 14:11): pedido 60, migración 1366 de lecturas, 66 y 282; al final, 260 (después de «completar» de Piso). El ambiente rechaza un número menor al último.
- **Lecturas del servicio, migración 1366** (carpeta `lecturas`, rama local `base/lecturas-solo-el-nombre`, con un ayudante): de una persona de otro servicio se da solo el nombre. La revisa Quirófano: mandarle el PR y el detalle por mensaje, no en GitHub.
- **275, base del 259:** listo. No detiene la instalación ni corrige zonas: solo avisa cuántas hay fuera de la lista.
- **259** (carpeta `zonaapp`, d6b4d148): solo la app, con el 261 adentro; CI en curso; lo revisa Rendimiento; avisar al PM en verde. La lista de zona fija sube de 212 a 219 por 7 usos que Acceso quita en su PR de la fase 2. Aparte, en un PR chico cuando se una el 276: «hoy» de `useConsultaMedia.ts:39` y `componentes/calendario/Calendario.tsx:209` (`RelojDelHospital`, `dominio/reloj.ts`). Rendimiento lo dio por bueno (medido en 5df95089). Antes del primer PR que use `useZona`, en un PR chico mío: que `/pendientes` abierta directo lleve la zona (falta en `RUTAS_PERSONAL`, `src/lib/acceso/canje.ts`, de Acceso: avisar al PM), comprobar que el 261 corrige la zona vieja al cambiar de persona en otra pestaña, y que en toda ruta la zona salga solo de la sesión.
- **261:** unido.
- **267** (carpeta `bdtodo`, 50b02b2c): tres pruebas corregidas, la app igual; no subirle nada más; avisar al PM en verde. Lo revisa Rendimiento.
- **282** (carpeta `pasevivo`, 149985bc): el pase ya no regresa al paciente anterior, y un doble toque en «Visto» no marca al que apenas entra. CI en curso; lo revisa Piso.
- **260** (`base/f2-candados`): no gasta otra vuelta de CI hasta su turno. Entonces: traer `develop` sin su migración 1485 (hoy es la 1340), agregar los datos de 262, 269, 257, 274 y Piso en `lib/dos_hospitales.sql` y en `valores` de la 1486, y ajustar los conteos de la 1487. Las listas por nombre nunca van a GitHub.
- **Protección de Acceso:** lista y apagada; el PM ya tiene cómo se enciende y se apaga. Espera la prueba de Ángel. **`piso`** se enciende cuando Piso avise que cama, estado, alta y traslado están unidos.
- **250:** espera dos respuestas de Ángel; no construir el bloqueo de la zona ni el pie de los PDF.
- **Pedido 2026-12-26-60:** revisado y repartido a Acceso y Piso; el PM tiene la lista y aceptó que ningún módulo se encienda hasta unir los cambios de su dueño. Falta mi PR con la pieza común: **migración 1367, antes que la 1366** (carpeta `p60`, rama local `base/repetir-ensena-el-choque`, con un ayudante).
  - Material ya unió la suya en el 279 (1357, `app.material_revisar_repetido`): partir de ella y dejar una sola, `app.revisar_repetido`, sin cambiar lo que contesta Material.
  - Debe alcanzar para laboratorios, ingreso, impresos y adjuntos; cada dueño los revisa en su PR.
  - También suelta la clave tras un choque (`useVisto`, `useChoqueDeCambios`, `useGuardadosDePersona`, `TipoHospital`), y la regla va aquí, en «Cómo usa la regla cada módulo».
  - Con el PR arriba: mandarlo a Material (`session_01SFKuRW25L3oviYkABm6fqp`), que lo revisa; mandar a Acceso y a Piso el ejemplo hecho de una función de cada uno (`p60-ejemplo-acceso.sql`, `p60-ejemplo-piso.sql`) con los nombres finales, porque les anuncié `p_repetido`; y hasta entonces contestar al PM. Todo en el scratchpad; el detalle, en `p60-detalle.md`.
- **Pedido 2026-12-26-66**, en curso con un ayudante (carpeta `sinred`, rama local `base/sin-red-no-pierde`): Piso vio que sin red la app pasa a «Sin conexión» y se pierde la hoja abierta; pasos: `next start` con el service worker activo, ficha de un paciente, abrir una hoja (egreso), escribir, cortar toda la red (`context.setOffline(true)`) y tocar algo que refresque o navegue. Causa probable, solo leída: al fallar la lectura, Next carga el documento entero y `public/sw.js` contesta `sin-conexion.html`. Un corte breve de una sola acción sí se comporta bien. Otro caso, de Quirófano: con un salto de 2 h o más en la hora del aparato, la app pide desbloquear a los 15 s; sin red eso deja una página de error y se pierde la hoja (sin aflojar el bloqueo). Confirmarlo en `develop` y, si pasa, que lo escrito no se pierda al volver la red. Tercer caso, del 261: en un equipo compartido, si se elige otro nombre y se pierde la respuesta, lo que dejó a medias la persona anterior sigue en la pestaña; al cargar, comparar el nombre actual con el de lo guardado (Acceso da los pasos).
- **`capas-permitidas.json`** (aprobado por el PM, sin prisa, después del 274, 261 y 267; revisa Rendimiento): que el CI compare la lista con `develop`, como la de guardados, y que `verificar-mensajes.mjs` quite los caracteres de control del asunto.
- **Después:** PR para `bd:todo` (una migración con `begin;` sin `commit;` sale en verde) y recortar este archivo a 80 renglones.
- **Trampas:** el mensaje de unión no debe llevar la marca que salta el CI: tampoco corren las migraciones. No arrancar a mano «Migraciones a staging». `next build` no acepta `node_modules` como enlace: `cp -al`. Pruebas SQL a la vez, cada una en su copia (`createdb -T`). La base local 54322 es compartida. Desde aquí no se pueden borrar ramas del remoto. Leer los avisos pendientes antes de reportar al PM. Pruebas de navegador: `response.finished()` puede no llegar en el CI; esperar lo que ve la persona. En el pase, tocar solo cuando ya quedó un único `[data-visto]`. Base de navegador compartida por los ayudantes: puerto 56322, con `E2E_PUERTO` propio.
- **Al quedar en verde:** avisar al PM del 267, el 259 y el 282. Hay una revisión programada a las 16:14 UTC.
