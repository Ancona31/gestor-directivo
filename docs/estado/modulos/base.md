# Base · actualizado 26-dic-2026

Comprobado leyendo `develop` (98b1aea) y con dos personas a la vez en una base local con las 405 migraciones. No se abrió la app ni se corrieron sus pruebas. Lo marcado **[doc]** solo lo dicen documentos.

## Qué funciona hoy
- **Separación:** casi todas las tablas llevan unidad y servicio, y el servicio sale de la sesión. En la auditoría del 30-nov un hospital no pudo ver ni tocar lo de otro **[doc]**.
- **Bitácora** (`auditoria.cambios`): guarda qué cambió, quién y cuándo, encadenada por servicio. Cubre todas las tablas revisadas para la fase 1.
- **En vivo** (`src/lib/en-vivo`): cada cambio avisa a las pantallas del servicio, y estas releen.
- **Guardado sin respuesta** (`src/lib/navegacion/acciones.ts`): si se perdió la respuesta, lo dice y deja reintentar.
- **La pestaña es de su persona** (`src/lib/navegacion/pestana.ts`): al salir o cambiar de persona se borra lo guardado y se carga completo. Si se bloquea o la sesión termina sola, se queda para esa persona y nada lo lee hasta que vuelva; si entra otra, se borra. Salir en una pestaña borra lo a medias de las otras y ellas lo dicen (`escrito` en `llaves.ts`). Lo que se guarde en el navegador va por `casilla()` y se anota en `llaves.ts` (de la persona o del equipo); salir es `dejarPestana()`; terminó sola, `soltarPestana()`.
- **Las barras son una sola de cada una** (`src/componentes/navegacion/BarrasDeNavegacion.tsx`, en el layout de `(personal)`): la lateral y la de módulos (arriba desde 768 px; píldora en el teléfono, siempre a 16 px de la orilla y 12 px bajo la franja del sistema). No se mueven al bajar, girar ni cambiar de pantalla.
  - Una pantalla nueva con marco se anota en `src/lib/navegacion/barra-modulos.ts` (la prueba avisa si falta). La pantalla no pinta barras: `MarcoBloques` les deja su lugar y `HuecoDePildora`, el de la píldora. Donde va «‹ volver» no hay píldora.
  - Lo que saben las barras vive en `estado-del-marco.tsx`, un almacén: su contexto nunca cambia de valor. Si cambiara mientras una pantalla llega del servidor, React la tiraría y la armaría otra vez.
  - Todo lo de una pantalla queda debajo de las barras. Lo que deba ir encima va en el `body` o en la capa superior (`dialog`, `popover`).
  - La lateral: un módulo es un segmento que se abre y se cierra; se recuerda por persona en ese aparato (`modulos-cerrados.ts`). El jefe ve todos los módulos; los demás, los suyos con lo autorizado. Un módulo nuevo se declara en `BLOQUES`.
- **Choque de versión:** 52 funciones lo avisan con `PT409` (1307). Nunca con `40001`: PostgREST anterior a la 16 lo repite sin fin. Lo cuida la prueba 1307.
- **Revisiones automáticas del CI:** aislamiento, capas, frontera, secretos, migraciones y guardados.
- **La hora de un hospital no se cambia con pacientes** (1392): solo se corrige mientras la unidad no tenga ningún paciente ni cirugía, en ninguno de sus servicios; después la base lo impide a todos (`23514`, `unidades_zona_fija`, pista `zona_fija`). En una prueba, pon la zona antes del primer paciente.
- **Separación entre hospitales, revisada sola** (1486 a 1488, en `supabase/tests`): toda función que recibe un id se llama con los de otro hospital y los de otro servicio del mismo, y todas se comparan con el vecino presente y sin él. La 1487 lee el código de cada función: cada tabla que lee o cambia compara su servicio. Lo pendiente va contado, sin nombres; el número solo baja. Si tu función falla ahí, el mensaje dice qué hacer.
- **Dos hospitales para cualquier prueba SQL:** `\ir lib/dos_hospitales.sql`, `pg_temp.entrar('b', 'residente')`, `pg_temp.agregar(…)`. Cada uno trae dos servicios con los mismos textos y claves. Una tabla nueva entra sola.

## Cómo usa la regla cada módulo
1. **Pantalla:** `const { visto, clave, trasChoque } = useVisto(abierta ? id : null, { cama })`. Manda solo lo que se toca: `{ nuevo, visto, clave: clave(nuevo) }`. Muestra: `/muestra/guardados`.
2. **`src/lib/datos`:** si la base falla, `choqueDeError(error)` (`dominio/guardado.ts`) dice qué hay, quién y cuándo; pásalo a la pantalla. Si es null, es un error común.
3. **Tarjeta:** `<ChoqueDeGuardado>`. «Poner lo mío» vuelve a guardar con `trasChoque(choque)`. «Guardar los dos» (`alJuntar`, `juntarTextos`), solo en textos. «Dejar…» (`alDejar`) quita de la ficha lo que no se guardó; la X solo cierra la tarjeta.
4. **Función de la base,** con parámetros nuevos opcionales al final (`p_visto jsonb`, `p_clave uuid`) y el renglón ya apartado con `for update`:
   - `r := app.guardado_repetido(p_clave, 'cama', datos)`; si no es nulo, contesta `r` si lo suyo sigue (abajo). Al final, `app.guardado_listo(p_clave, resultado)`, solo con ids.
   - Un dato: `app.revisar_guardado('piso', 'public.estancias', id, p_visto, ahora, nuevo)`; si contesta «igual», no escribas.
   - Una lista: `app.lista_protegida(…)`. Si quitar exige confirmar (alergias): `app.lista_por_confirmar(…)`.
   - El paciente egresó: `app.avisar_egreso(id)`.
   - **Repetir enseña el choque** (1367): si se pierde la respuesta, otra persona cambia el dato y la primera repite, ve lo que hay ahora; nunca «listo» si lo suyo ya no está, encendido o apagado. Por eso, si `r` no es nulo (o la clave ya está en tu tabla), aparta el renglón y compara **antes** de contestar: un dato, `app.revisar_repetido('public.estancias', id, ahora, nuevo)` (`nuevo` es lo que de verdad quedó escrito, no lo que se mandó); una lista, `app.lista_sigue(visto, ahora, nueva)` (`visto` en null si no se sabe); se retiró o se canceló, `app.repetido_ya_no(ya_no, por, en)` (en la pantalla, `quienLoCambio(error)`), y también si la función exige la versión: ahí «Poner lo mío» no entraría sin releer. «Poner lo mío» va con `trasChoque(choque)` o `soltarClave(choque)`: es otro guardado y lleva otra clave. Con `app.repetido_ya_no` (`conflicto_version`) no hay choque: la pantalla llama a `soltarClave()` ella misma; si no, cada toque se rechaza.
   - Todas son internas y toman unidad, servicio y persona de la sesión. **Antes** de llamarlas, comprueba que el renglón es de quien guarda.
5. **Deshacer** es lo mismo: lo visto es lo que la persona dejó. Regresa a lo que ese guardado reemplazó, en su lugar, y no se ofrece si ya estaba igual.
6. En el mismo PR, quita la función de `scripts/guardados-permitidos.json` y el caso de `lib/guardados_pendientes.txt`. Si no puede chocar: `comment on function … is 'guardado: solo agrega un renglón'`.
7. **Encender o apagar:** `select app.proteger_guardados(<servicio>, 'piso', true)`, solo quien opera la base. Quirófano, en todos los servicios del hospital a la vez.

## Registro de cambios: cómo lo usa cada módulo
La base anota qué cambió, sin datos del paciente, y cada pantalla relee solo lo suyo. Encendido en el piso y en Quirófano de todos los servicios, y en los nuevos (1565). Diseño y reparto: `docs/propuestas/fase-3-registro-de-cambios.md`.
1. **Tabla nueva:** en su migración, los disparadores por instrucción `anotar_nuevas`, `anotar_cambiadas` y `anotar_borradas` (y `anotar_antes` si el renglón puede cambiar de día, de paciente o de dueño) con una función `app.anotar_*` de la 1547: la que llega a su sujeto (`anotar_por_estancia`, `anotar_por_persona`, `anotar_la_clase`…). Copia los de una tabla parecida con `pg_get_triggerdef`. Anótala en la prueba 1547; si no se ve en ninguna pantalla, ahí mismo, con su razón. Sin eso, el CI queda en rojo.
2. **Clase:** usa una que ya exista. Una nueva va en el `check` de `privado.registro_cambios`, que se reescribe con la lista completa, y en `CLASES` (`src/lib/en-vivo/cursor.ts`); una prueba compara las dos. Lo que es de todo el hospital (`cirugia`, `operado`, `sala`, `junta`) relee a todos sus servicios: solo si otro servicio lo ve. Un tipo de pendiente que Quirófano no enseña se anota como `tarea` y no lo despierta: lo dice `app.clase_del_pendiente` (1569), y la prueba 1569 lee todo Quirófano para comprobarlo. Un tipo nuevo lo despierta mientras nadie lo agregue ahí.
3. **Pantalla:** declara lo que le importa en `CLASES_DE` (`src/lib/en-vivo/por-cambios.ts`) y pásalo en `enVivo={{ pantalla: "…" }}` de `MarcoPiso`. Sin declarar, relee con todo. De más cuesta una lectura; de menos, la pantalla no se entera. Una lista corta que acompaña a otras pantallas mira solo a sus pacientes, y lo que entra a ella se anota aparte: muestra, `asignado` y `serie` (1556).
4. **Leer solo lo que cambió:** una pantalla del piso usa `usePorPaciente` (`_piso/por-paciente.ts`) con su lectura en `lecturas-aparte.ts`: los renglones del censo de esos pacientes (`leerPorPaciente`) y lo demás suyo, completo y con la misma función que usa la página (`src/lib/datos/piso.ts`). Lo que depende de todos sale de una función pura (`censoDeTodos`, `loDelCenso`). Si falla, no cuadra o no se sabe qué se leyó después, se relee la página.
5. **El cursor se pide antes que los datos,** y una lectura parcial no mueve el de la página: no trae lo que otros cambiaron en medio.
6. **Lo que cambia con la hora** no escribe nada: la pantalla conserva su reloj.
7. **Probarlo:** las de navegador corren con el registro encendido; `E2E_POR_CAMBIOS=0` las repite con él apagado. Cada prueba del en vivo debe pasar de las dos formas.
8. **Apagar,** solo quien opera la base: `select app.leer_por_cambios('<servicio>', 'piso', false);` en un servicio, o con `'quirofano'` en todo su hospital. En todos: `select app.leer_por_cambios(s.id, m, false) from public.servicios s, unnest(array['piso', 'quirofano']) m;`. Con `true`, se enciende otra vez. Las pantallas abiertas cambian solas. Quirófano necesita también «piso». Los avisos de antes siguen saliendo hasta la fase 10.

## Qué falta o falla
- **Se pierden guardados** cuando dos personas cambian lo mismo, y varios «Deshacer» borran lo de otra. La regla común ya existe, apagada; falta que cada módulo la use. Plan: `docs/propuestas/fase-1-guardados.md`. Lo que hoy se pierde: `supabase/tests/lib/guardados_pendientes.txt`.
- **Rechazos falsos:** la versión es de la fila entera; cambiar la cama hace fallar «grave» y el diagnóstico.
- **Fase 2:** hora fija de Mérida en pantallas, funciones y tareas; las listas están en los documentos de cada módulo. **Fase 3:** con 50 personas no aguanta, porque cada guardado hace que todas las pantallas relean casi todo (`rendimiento.md`). La solución ya existe, apagada (arriba).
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

## RELEVO 26-dic-2026, 05:20 UTC
- **Esperan al PM, que es quien une:** 249 (migración 1317, tras el 238; Rendimiento ya lo revisó), 258 (`alDejar` en la tarjeta; avisar en verde), 259 (zona del hospital, 1480 a 1484: **las migraciones van antes que la app**), 260 (candados, 1391 a 1392, después del 249) y el de la pestaña (`base/pestana-de-su-persona`, este). El 250 ya está unido con las respuestas de Ángel (§7): el bloqueo de la zona va en el 260 (1392) y el pie de los PDF, cada dueña en su PR.
- **252:** no se une solo. Rendimiento lo mete en otro PR (pedido 2026-12-26-37); al unirse ese, cerrar el 252 y revisarlo. Mientras, `ci.yml` es de Rendimiento.
- **Sigue:** vigilar el CI de esos PR, corregir y avisar al PM los que queden en verde. El 251 de Acceso ya pasó mi revisión.
- **Pregunta abierta:** si en la base de la nube hay un dispositivo vivo con ámbito `quirofano`; si lo hay, se corrige en el 249.
- **Decidido:** el tablero del jefe es de Quirófano hasta que abra Indicadores. «Cerrar sesión» y «Terminar» borran la pestaña; bloquear, no. Lo reservado está con el PM, nunca en GitHub; en PR, commits y pruebas va solo la regla.
- **Trampas:** `next build` no acepta `node_modules` como enlace: `cp -al`. Dos pruebas SQL a la vez en la misma base se bloquean entre sí: `createdb -T` por prueba. Tipos sin Supabase local: `supabase gen types --db-url`, solo la diferencia contra `develop`. Postgres y Docker se apagan si el contenedor descansa. Ramas `-avance`: respaldos, se pueden borrar al unirse sus PR.
