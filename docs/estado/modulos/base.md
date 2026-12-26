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

## RELEVO 26-dic-2026, 23:30 UTC
- **Regla de Ángel:** para unir bastan `cambios`, `guardas`, `verificar` y, con SQL, `base-de-datos` en verde, más la revisión. Las grandes corren de noche: no esperarlas; las de navegador de lo tocado, en local.
- **Unidos:** 250, 282, 284, 288, 290 (1367), 291 (1366), 293, 295 (1385), 281 (1386), 296, 297 (1387), 298, 301 (1388), 260 (1391 y 1392) y los de antes. A los cuatro módulos ya se les avisó de `useZona`.
- **Orden del PM:** 88, 89, 260 y 66. No pedir cuentas ni secretos. Una falla ajena se le avisa antes de corregirla. Los números de migración los da el PM al ir a unir.
- **295, de Acceso:** unido. Sus cuatro menores van en otro PR de Acceso (1393); el de la lista vacía, antes de encender la protección en Acceso.
- **88, navegación** (PR 309, a180eced, rama `base/navegacion-fija`, carpeta `barra`): construido, 73 de 73 en navegador. Lo revisa Acceso; entra después del 267, cuyos cambios trae. Con las rápidas en verde, REPORTE al PM con la pregunta para Ángel: en el teléfono la píldora lleva solo el ícono, porque con el nombre no cabía igual en todas las pantallas (capturas en `barra-capturas/despues`).
- **89:** un ayudante (carpeta `direccion`, rama `base/direccion-sin-recargar`, sobre el 267) comprueba en cada pantalla la recarga entera por `history.replaceState(null, …)` y la corrige con una sola pieza. PR después del 267. Falta avisar a los dueños de lo que toque; revisa Rendimiento. Sigue en marcha; su cuerpo queda en `cuerpo89.md`. Dueñas a avisar: personas, Acceso; quirófano, Quirófano; proveedor, Material. Desde el 66 se sabe que mesa, Mi servicio, personas y proveedor le dan a Next una dirección cambiada por su cuenta: probar juntos el 66 y el 89.
- **267** (976ae9b6 = ea93b026 más `develop`; la revisión de ea93b026 vale): subido; suma que el toque que cae justo cuando entra alguien a la lista del pase no se pierda (`useLugarEnLista`). Lo comprueba Rendimiento: no cambiarle el sha salvo que choque. Rápidas en verde.
- **260:** unido. Todo PR con SQL trae `develop` y corre la 1486 y la 1487. El 304 de Acceso esperaba a este.
- **Fase 3:** plan en el PR 308 (aceptado por Rendimiento; el PM lo une; rama `base/plan-fase-3`), solo texto, ya con los cambios de Rendimiento. No se construye hasta que cierren las fases 1 y 2; avisar la fecha a Rendimiento, que cambia `gentio.mjs` antes del PR 4. Los PR 5, 6 y 7 se avisan antes a Piso y Quirófano. Ángel: al quitar un acceso la pantalla se cierra en ese momento, sin dejar nada en el equipo, y lo dice en una línea. Al construir: el retraso al azar de la reconexión, 5 s como máximo. Decidido: el enlace público puede tardar 20 s. La nube de pruebas es de pago, tamaño Micro.
- **Menores del 260:** PR chico después del 88, el 66 y el 89; el número se pide al PM. La lista la tiene Rendimiento, por mensaje, y está en `menores260.md` de la carpeta temporal.
- **Por venir:** el PM pidió revisar un PR reservado de Acceso (pedido 110, 1399) cuando mande el sha; en GitHub, solo la regla.
- **66** (carpeta `sinred`, rama `base/sin-red-no-pierde`, 8d338d08, en origin y sin PR): terminado y revisado; lo revisa Acceso. Cuando se una el 267: traer `develop`, repetir `sin-red-no-pierde` y abrir el PR con `cuerpo66.md`. Decisión para Ángel: si la sesión sí se bloqueó, se pide el PIN y lo escrito se pierde, como hoy.
- **293, de Rendimiento:** unido. Falta ver la primera corrida completa de la noche.
- **Pieza de guardados repetidos (1367):** Material cambia sus llamadas y quita `material_revisar_repetido` cuando entre lo suyo. Ningún módulo se enciende hasta que el PM lo pida.
- **En mi siguiente PR:** si falta la zona, `useConsultaMedia.ts` usa la de Mérida sin avisar; cerrarlo antes de que el calendario salga en una pantalla real.
- **Después:** PR de `capas-permitidas.json` (lo revisa Rendimiento), `bd:todo` que no pase en verde una migración con `begin;` sin `commit;`, y dejar este archivo en 80 renglones.
- **Trampa:** `npm run bd:todo` tarda más de 10 minutos en este equipo: correrlo en segundo plano y comparar lo que corrió con `ls supabase/tests`.
- **Trampa:** la base de navegador local (56322, proyecto `alinst-sb`) se comparte entre ayudantes. Se reconstruye con `p267b.sh`, solo sin pruebas en marcha: `db reset`, el rol `pruebas_e2e` y la semilla. Está en la 1385; `sube1386.sh` la pasa a la 1386 sin reconstruirla.
- **Trampa:** el equipo puede reiniciarse solo: levantar `service postgresql start` y `dockerd`; las bases conservan sus datos.
- **Orden al seguir:** al unirse el 267, traer `develop` al 309 y al 66, repetir sus pruebas y abrir el del 66 (lo revisa Acceso); luego el 89. Las revisiones se piden con el sha, por mensaje. Los cuerpos de los PR están en la carpeta temporal de la sesión (`cuerpo66.md`, `cuerpo88.md`): si se pierde, se rehacen con la plantilla.
- **Ramas:** `base/sin-red-no-pierde` (66) ya está en origin, sin PR; `base/direccion-sin-recargar` (89), solo en este equipo.
