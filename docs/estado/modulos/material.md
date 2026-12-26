# Material · actualizado 26-dic-2026

Comprobado leyendo el código de `develop` (a99701e); no se corrió la app ni sus pruebas. Lo marcado **[doc]** solo lo dicen documentos o la sesión anterior. `P` = `src/app/(personal)`, `L` = `src/lib`.

## Qué funciona hoy
- **Configuración › Material** (`/configuracion/material`), solo jefe y suplente: proveedores y contratos (extensiones, precios, subir el Excel, cotejarlo, aplicarlo y deshacerlo), claves y sistemas. Antes de aplicar enseña qué pedidos cambian.
- **Pedir material:** de 1 a 3 opciones, observaciones y vale PDF con folio. Se pide en la ficha y el pendiente de Piso, Mi servicio, la mesa, la solicitud externa y la urgencia.
- **Quién lo cambia** (lo decide la base, 1293): internado sin fecha, cualquiera del servicio; ya pedido y con fecha, externa enviada o urgencia ya pedida, solo jefatura.
- **Jefatura** ve quién trae cada opción y confirma a mano. Los demás no ven empresa ni precio. «Sin contrato» solo sale en Configuración › Material (Ángel, 25-dic); la base lo sigue mandando a la jefatura en `pedido_material`, sin pantalla que lo use.
- **Ya operado** (1318): su material se ve en solo lectura y no se pide elegir. Otra cirugía por hacer pide el suyo, sin heredar el de la anterior. El cierre cancela el pendiente de material de esa cirugía («Ya se operó») y le liga a la urgencia el pedido que esperaba en Piso (`app.material_al_operar`).
- **Proveedor** (`/proveedor`): cirugías de hoy a un mes, concentrado y próximos sin fecha. Contesta hasta el día anterior; lo de hoy y las urgencias solo los ve. La base filtra por su empresa.
- **Guardados de proveedores y contratos** (1357; interruptor apagado): extensión, precio, datos de la empresa, ligar persona, datos del contrato y mover clave usan la regla de Base, dato por dato, con la tarjeta de choque (`proveedores/TarjetaDeChoque.tsx`). Apagado, siguen con la versión de la fila; la clave contra repetidos vale siempre. Ligar persona pasa por `app.fn_ligar_proveedor_material`, que llama a la función de Acceso. Quitar, reponer o agregar claves y grupos sigue con la versión del contrato.
- **Guardados del catálogo** (1450, provisional; apagado): los renglones de un sistema o juego se mezclan con los de ahora (`app.mezclar_renglones_material`); chocan la misma pieza y el orden. Otros nombres se suman; nombre corto y equivalencia, uno por uno. Quitar un grupo avisa si trae claves que no se vieron. Activar, quitar o reponer una clave, agregar grupos y anular una extensión no pueden chocar: lo dice su comentario en la base. Escribir quedó en `app.guardar_{sistema,juego,clave}_material`, internas. En la pantalla, lo visto de un sistema viaja en su borrador.
- **Pedido, marca a mano, material usado y Excel** (1455, provisional; apagado): usan la regla de Base. Aun apagado: un pedido en texto confirmado sin fecha vuelve a «Solicitado» («ya tiene fecha») al programarse, y al cerrar tarde una nota no se cancela el pendiente si después de salir se repitió «Sí requiere», se inició el protocolo o se pidió material (criterio de 1342).
- **Material usado:** se anota al cerrar la cirugía o después: opción usada o «No se usó», longitudes y cuántas. No detiene el cierre. El precio del día queda guardado, solo para jefatura.

## Qué falta o falla
- **Hoja de consumo de enfermería** (fase 13): no existe. Faltan la hoja, su impresión, su foto (hay tipo de archivo `hoja_consumo`, sin pantalla) y el cotejo con lo que anotó el médico. El formato oficial no está en el repositorio.
- **Avance de los contratos** (fase 13): el costo se guarda en `material_usado_costos`, pero ninguna pantalla lo lee.
- **Falla al corregir lo usado:** si se anula el cierre, jefatura cambia el pedido y se vuelve a cerrar, el borrador conserva la opción anulada (`L/material/usado.ts:148`) y la base la rechaza (1288:289). Se sale eligiendo otra opción. Hallada por lectura, sin reproducir.
- **Varios pedidos vivos** (1344): la ficha enseña todos; el que no va de principal sale como «Otro pedido», con sus piezas, y ahí no se cambia ni se imprime. A la siguiente cirugía le toca el primero que se pidió (Project Manager, 26-dic). Pasar de una cirugía hecha a la siguiente es un cambio de día: lo confirmado a mano se borra, el pedido vuelve a «Solicitado» desde que pasa y el proveedor contesta otra vez. Lo elegido desde una cirugía es de ella (`elegida_en_cirugia`). Con dos cirugías por hacer (la suya y una urgencia), cada una con su pedido: ninguna toma, cambia ni cuenta como suyo el de la otra (`app.material_apartados`).
- **Pendientes de operados de antes** (1342): se cierra solo el creado antes de una salida de quirófano registrada, sin otra cirugía por hacer y sin que después de esa salida alguien contestara, iniciara el protocolo o pidiera material. Ante la duda, sigue abierto.
- **Anular un cierre** (1343) regresa los pendientes de material que ese cierre canceló, y solo esos; cerrar otra vez los vuelve a cancelar.
- **Repetir por mala señal** (1341): contesta lo mismo solo si sigue lo que esa persona dejó; si alguien lo cambió, choca. La clave incluye lo visto (`L/material/repetir.ts`).
- **Límite conocido de la 1318** (Project Manager, 26-dic): cirugía retrasada, ya con pedido, y se agrega otro pendiente que era para ella. Queda como pedido aparte, «Por programar»: los dos a la vista, pero el proveedor no ve el segundo para hoy.
- **`/proveedor` no se actualiza en vivo**, solo al volver a la app (`VistaProveedor.tsx:41`). Fue a propósito, para no impedir el bloqueo de la sesión **[doc]**; la fase 9 pide «ve su pedido al momento».
- **`material_usado` no avisa en vivo:** otro equipo puede seguir viendo «Falta material usado» hasta releer.
- **Sin aviso si se cae la red:** 8 llamadas (`AltaContrato.tsx` 2, `SubirExcel.tsx` 6), anotadas en `sin-errores-mudos.test.ts:213`.
- La base sugiere la equivalente de una clave sin contrato (`equivalentes_contratadas`), pero ninguna pantalla la usa. Jefatura tampoco puede marcar «Sin existencia» a mano, ni ocultar una clave.
- La ficha de la clave no enseña proveedor, precio ni sistemas que la llevan; la especificación (§5) lo pide.
- **Sin probar [doc]:** teléfono físico, Safari, vale en papel, un Excel real en la app y un proveedor real con su PIN. Ninguna prueba e2e entra a `/configuracion/material`.
- **Documentos atrasados:** `material-de-osteosintesis.md` dice «Falta Piso» y migraciones hasta 1290; `agregar-pendiente.md:68` no recoge «Confirmar que llegó» (1295).

## Hora fija (para Base, fase 2)
Buscado en el código de Material, en sus imports y en las funciones vigentes de una base local con las 405 migraciones.
- **`"America/Merida"`, `-06:00` o `ZONA_HORARIA` directo en archivos de Material:** ninguno.
- **Con ayudantes de zona fija (2):** `P/configuracion/material/proveedores/page.tsx:33` (`fechaMerida`: el «hoy» que propone fechas en `AltaContrato.tsx:65,69` y `FichaEmpresa.tsx:821`, y el «desde hoy» de `AvisoCambios.tsx:64`) y `DiscrepanciasResueltas.tsx:24` (`fechaHoraMerida`).
- **Ya usan la zona de la unidad, con Mérida de respaldo** (`paredEnZona` sin zona): `L/material/proveedor.ts:206`, `L/servidor/material/vale.ts:32,35`, `L/material/pedido.ts:670,703`, `L/servidor/formatos.ts:179`.
- **De Acceso, en pantallas de proveedores:** `L/acceso/colegiada.ts:140-150` (por `P/proveedor/AvisosDeAcceso.tsx`), `L/acceso/accesos-jefatura.ts:111-168`, `P/_acceso/AgregarYEnviar.tsx:97`, `P/_acceso/HojaCodigos.tsx:85`; en `P/jefatura/accesos/`: `Accesos.tsx:139,140`, `FichaAcceso.tsx:269` (y `:120`, hora del aparato), `AgregarPersonas.tsx:47`, `BandejaSolicitudes.tsx:69,384`.
- **Base, de Material:** ninguna función, valor por omisión, política ni índice con zona fija o con la zona de la sesión. Usan `hoy_del_servicio` y `fecha_local`, que heredan la zona de `unidades.zona_horaria` (nace con Mérida).
- **Base, de otros, que Material alcanza:** `vigencia_labs_de` y `lab_dias_restantes` (Piso; solo vigencia de laboratorios) y `colegiada_cirugia_corta` (1244; año con la zona de la sesión).
- **Tareas programadas:** ninguna propia. `mantener_accesos` (Acceso) corre a las 06:05 UTC. **Pruebas SQL con `current_date`:** 1265, 1280 y 1295. No se revisaron semillas ni SQL armado como texto.

## Archivos y tablas que son suyos
- **Código:** `P/{_material,configuracion/material,proveedor}`, `src/componentes/material`, `L/{material,datos/material,servidor/material}`, `L/pdf/plantillas/vale-material.tsx`, `src/app/api/material`, `scripts/material`.
- **Tablas (23):** `claves_material_nacional`, `claves_material`, `claves_equivalentes`, `empresas_proveedoras`, `contratos_material`, `contrato_{extensiones,grupos,claves,discrepancias}`, `juegos_material`, `juego_claves`, `sistemas_material`, `sistema_renglones`, `importaciones_contrato`, `importacion_renglones`, `material_cambios_proveedor`, `solicitud_material_{pedidos,opciones,renglones,claves}`, `material_usado`, `material_usado_{renglones,costos}`. Todas con unidad y servicio, salvo la primera, que es el catálogo nacional de solo lectura.
- **Dueño por confirmar con Base:** `solicitudes_material` y `cirugia_material_usado` (nacieron en Quirófano), `proveedores_miembros` (Acceso), `P/_piso/PanelMaterial.tsx`, `P/quirofano/cierre/_cierre/MaterialTrasCerrar.tsx`.
- **Migraciones:** 1265 a 1294 y 1318; la 1295 es de Piso sobre material. **Pruebas:** SQL 1265 a 1295 y `concurrencia_material.sh`; e2e `quirofano-material`, `material-al-dia`, `piso-elegir-material`, `acceso-proveedor*`.

## Reglas que no se ven en el código y por qué
Palabras de Ángel, en `docs/especificacion/origen/material-de-osteosintesis.md`, salvo donde se indica.
- **Las cantidades del sistema solo sugieren:** «La plantilla no tiene por qué mandar sobre el médico». **No hay piezas fuera del catálogo:** «si no se hará un desmadre».
- **Siempre se puede pedir, aunque se acabe el contrato:** «es la evidencia de que las cirugías siguen faltando».
- **El cotejo compara clave y descripción:** «cobran una clave con otra descripción y así cobran más».
- **Lo usado no detiene el cierre:** «No bloquea, queda pendiente». **El proveedor** «solamente tiene que clicar» (`proveedor-de-material.md`).
- **Primero «Guardar» y luego «Imprimir»**, en toda la app (23-dic). La maqueta autorizada aún dice «Pedir e imprimir vale».

## Trampas conocidas
- Lo de una cirugía y lo de la siguiente se separa por la salida de quirófano (`app.material_desde`), no por cuándo se cerró la nota: lo agregado entre una y otra ya es de la siguiente. Con la nota abierta la base no sabe si ya entró: ni la hora programada ni `entrada_en` de la urgencia lo dicen. Por eso cuenta si la cirugía ya tiene su pedido: sin él, lo que se elija es de ella (y al cerrar pasa a la siguiente si el pendiente se agregó después de salir); con él y pasada su hora, otro pendiente abre un pedido aparte.
- 1290, 1293, 1294, 1295 y 1318 cambian funciones reemplazando su texto: la versión vigente se lee en una base migrada, no en un archivo.
- Al guardar, la base cierra el pendiente: el panel no puede vivir dentro de ese renglón, o se pierde «Imprimir».
- `material_usado` (nueva) y `cirugia_material_usado` (0940) conviven; anular un cierre conserva la nueva. Cambiar el día borra confirmaciones; cambiar hora o sala, no.
- Dos personas a la vez dejan «Guardando…» sin fin con PostgREST menor a 16; en local, usar 16 o posterior **[doc]**. `BD_LOCAL` no acepta guiones **[doc]**.

## Qué usa de otros módulos y qué usan de él
- **Usa:** estancias y pendientes (Piso); cirugías, urgencias y cierre (Quirófano); sesión, PIN y alta de proveedores (Acceso); en vivo, impresión y hora (común).
- **Lo usan:** Piso y Quirófano para pedir y para lo usado. Administrativo usará los costos **[doc]**.

## RELEVO 26-dic-2026 (04:20 UTC)
Ángel, 26-dic: esta sesión sigue hasta terminar la aplicación, guarda su relevo y se limpia sola. Construir, buscar, probar y leer archivos largos lo hacen ayudantes que regresan 15 renglones o menos. Al Project Manager se le escribe solo al terminar en verde, al detenerse o si hace falta una decisión.
- **Carpeta principal:** rama `material-carpeta` (238 + `develop` + este relevo). No lleva PR: es solo para guardar el relevo sin reiniciar pruebas.
- **PR 238** (`material-operado-solo-lectura`; pedido 2026-12-26-4; migración 1318; se une después del 249 de Base). Cuarta vuelta de Rendimiento corregida: cirugía retrasada, «No requiere» al primer toque y el cruce entre cerrar la nota y cambiar el pedido. **Falta:** verde en GitHub, su revisión y el REPORTE.
- **Fase 1** (pedido 2026-12-26-21, interruptor apagado): cuatro ramas construidas y subidas, sin PR. En cadena, cada una sobre la anterior: `material-guardados-clinicos` (1440 proveedor y sí/no; 1441 cierra pendientes viejos de operados y conserva lo confirmado a mano al ligar un pedido; 1442 regresa el pendiente si se corrige la hora de salida) → `-contratos` (1357) → `-catalogo` (1450) → `-pedido` (1455: pedido, marca a mano, material usado y Excel). Números provisionales.
- **Cadena lista y subida** (clinicos `d0160d49`, contratos `626b0459`, catalogo `23ddc7ed`, pedido `bb1a4c1e`): en la última, 281 pruebas SQL, 3816 unitarias y build. El build necesita `node_modules` de verdad, no un enlace. **Falta:** verla en pantalla con el interruptor encendido y dos personas (un ayudante lo hace en `/home/user/wt/v238`), abrir cuatro PR chicos en ese orden y reportar.
- **Para el reporte de la fase 1:** a) Piso debe mandar `p_visto` y `p_clave` a `fn_contestar_material`; mientras, desde ingreso y salida gana el último. b) Quirófano, en `FormularioCierre.tsx`: estado `const [vistoUsado] = useState(() => (vistaUsado ? congelar(usadoVisto(vistaUsado)) : undefined));` y `vistoUsado` como quinto argumento de `guardarMaterialUsado`. c) Pregunta: si un precio cambió después del cotejo, el Excel no se aplica completo; ¿basta? d) Caso leído, sin reproducir: si por una hora mal capturada se ligó a la cirugía el pedido de la siguiente, no se corrige. e) `fn_marcar_material` y `fn_pedir_material_simple` no tienen pantalla: conviene retirarlas. f) Faltan los números finales. g) Se ve aun apagado: el precio no se guarda si no cambió; repetir «Crear» un sistema devuelve el mismo; la opción anulada ya no traba el material usado.
- **Trampas de este contenedor:** Postgres se apaga entre órdenes (`service postgresql start`); en las pruebas SQL hay que creerle al código de salida, no buscar «ERROR»; `mat_base` es la base local con migraciones hasta la 1306. En las pruebas todo pasa en una transacción y `now()` no avanza: usar `pg_temp.pasa_una_hora()`. No separar cirugías por la hora en que se cerró la nota.
- **Decisiones de Ángel aún no escritas en otro lado:** el alambre del cerclaje obenque no se le vuelve a preguntar: «es para que te des una idea de a que es a lo que me refiero» (23-dic; `origen` aún lo da por preguntado).
- **Decisiones de los agentes que no consta que Ángel conozca:** en el 238, «Se operó sin pedido de material» y «Ya se operó. Si va a otra cirugía, inicia su protocolo o agrega su pendiente de material.»; en el 236, quitar «Sin proveedor» de la tarjeta de la jefatura. De antes **[doc]**: el médico ve la nota del proveedor solo si explica un «no tengo»; «Guardar como sistema» borra la respuesta de esa opción; sin conexión al revisar un Excel se ofrece «Aplicar sin revisar»; «Falta material usado» también cuenta lo pedido solo en texto.
- **Preguntas abiertas, se espera a Ángel (las lleva el Project Manager):** 1) entregar el formato oficial de la hoja de consumo; 2) revisar nombres cortos, piezas de los 141 sistemas y los 20 con CIE-9 dudoso; 3) subir su Excel real e imprimir un vale; 4) si a un juego completo le falta una pieza, ¿cuenta como que el proveedor no lo tiene? Hoy sí **[doc]**.
- **Primer paso al retomar:** ver si el 238 está en verde o unido, y si las cuatro ramas de la fase 1 ya se encadenaron.
