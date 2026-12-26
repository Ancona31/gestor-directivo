# Material · actualizado 26-dic-2026

Comprobado leyendo el código de `develop` (a99701e); no se corrió la app ni sus pruebas. Lo marcado **[doc]** solo lo dicen documentos o la sesión anterior. `P` = `src/app/(personal)`, `L` = `src/lib`.

## Qué funciona hoy
- **Configuración › Material** (`/configuracion/material`), solo jefe y suplente: proveedores y contratos (extensiones, precios, subir el Excel, cotejarlo, aplicarlo y deshacerlo), claves y sistemas. Antes de aplicar enseña qué pedidos cambian.
- **Pedir material:** de 1 a 3 opciones, observaciones y vale PDF con folio. Se pide en la ficha y el pendiente de Piso, Mi servicio, la mesa, la solicitud externa y la urgencia.
- **Quién lo cambia** (lo decide la base, 1293): internado sin fecha, cualquiera del servicio; ya pedido y con fecha, externa enviada o urgencia ya pedida, solo jefatura.
- **Jefatura** ve quién trae cada opción y confirma a mano. Los demás no ven empresa ni precio. «Sin contrato» solo sale en Configuración › Material (Ángel, 25-dic); la base lo sigue mandando a la jefatura en `pedido_material`, sin pantalla que lo use.
- **Ya operado** (1312): su material se ve en solo lectura y no se pide elegir. Otra cirugía por hacer pide el suyo, sin heredar el de la anterior. El cierre cancela el pendiente de material de esa cirugía («Ya se operó») y le liga a la urgencia el pedido que esperaba en Piso (`app.material_al_operar`).
- **Proveedor** (`/proveedor`): cirugías de hoy a un mes, concentrado y próximos sin fecha. Contesta hasta el día anterior; lo de hoy y las urgencias solo los ve. La base filtra por su empresa.
- **Guardados de proveedores y contratos** (1445, provisional; interruptor apagado): extensión, precio, datos de la empresa, ligar persona, datos del contrato y mover clave usan la regla de Base, dato por dato, con la tarjeta de choque (`proveedores/TarjetaDeChoque.tsx`). Apagado, siguen con la versión de la fila; la clave contra repetidos vale siempre. Ligar persona pasa por `app.fn_ligar_proveedor_material`, que llama a la función de Acceso.
- **Guardados del catálogo** (1450, provisional; apagado): los renglones de un sistema o juego se mezclan con los de ahora (`app.mezclar_renglones`); chocan la misma pieza y el orden. Otros nombres se suman; nombre corto y equivalencia, uno por uno. Quitar un grupo avisa si trae claves que no se vieron. Activar, quitar o reponer una clave, agregar grupos y anular una extensión no pueden chocar: lo dice su comentario en la base. Escribir quedó en `app.guardar_{sistema,juego,clave}_material`, internas. En la pantalla, lo visto de un sistema viaja en su borrador.
- **Material usado:** se anota al cerrar la cirugía o después: opción usada o «No se usó», longitudes y cuántas. No detiene el cierre. El precio del día queda guardado, solo para jefatura.

- **Dos personas a la vez** (1440, apagado hasta encender «material»): la respuesta del proveedor se protege por clave y la nota aparte; «¿Requiere material?» y «No requiere» no pisan el «Sí» de otra persona ni un pedido. La tarjeta dice quién y cuándo, y deja elegir.
- **Lo mismo en el pedido y lo usado** (1455, también apagado): el pedido choca si alguien cambió sus opciones u observaciones, o si se confirmó una opción que el cambio quita, no si contestó el proveedor; el material usado se guarda pieza por pieza; el Excel no pisa un precio puesto después del cotejo. El cierre de Quirófano todavía no manda lo visto: ahí manda la versión, como antes.

## Qué falta o falla
- **Piso aún no manda lo visto** a `fn_contestar_material` (`p_visto`, `p_clave`, opcionales al final): desde el ingreso y la salida sigue ganando el último. Con lo visto, su «No» se rechaza si ya hay pedido (`P0001`, `estado`).
- **Hoja de consumo de enfermería** (fase 13): no existe. Faltan la hoja, su impresión, su foto (hay tipo de archivo `hoja_consumo`, sin pantalla) y el cotejo con lo que anotó el médico. El formato oficial no está en el repositorio.
- **Avance de los contratos** (fase 13): el costo se guarda en `material_usado_costos`, pero ninguna pantalla lo lee.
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
- **Migraciones:** 1265 a 1294 y 1312; la 1295 es de Piso sobre material. **Pruebas:** SQL 1265 a 1295 y `concurrencia_material.sh`; e2e `quirofano-material`, `material-al-dia`, `piso-elegir-material`, `acceso-proveedor*`.

## Reglas que no se ven en el código y por qué
Palabras de Ángel, en `docs/especificacion/origen/material-de-osteosintesis.md`, salvo donde se indica.
- **Las cantidades del sistema solo sugieren:** «La plantilla no tiene por qué mandar sobre el médico». **No hay piezas fuera del catálogo:** «si no se hará un desmadre».
- **Siempre se puede pedir, aunque se acabe el contrato:** «es la evidencia de que las cirugías siguen faltando».
- **El cotejo compara clave y descripción:** «cobran una clave con otra descripción y así cobran más».
- **Lo usado no detiene el cierre:** «No bloquea, queda pendiente». **El proveedor** «solamente tiene que clicar» (`proveedor-de-material.md`).
- **Primero «Guardar» y luego «Imprimir»**, en toda la app (23-dic). La maqueta autorizada aún dice «Pedir e imprimir vale».

## Trampas conocidas
- Lo de una cirugía y lo de la siguiente se separa por la salida de quirófano (`app.material_desde`), no por cuándo se cerró la nota: lo agregado entre una y otra ya es de la siguiente. Con la nota abierta solo se sabe cuándo empezó (`app.material_empezo`): un pendiente de material agregado después abre un pedido nuevo y nunca cambia el de la que se está haciendo.
- 1290, 1293, 1294, 1295 y 1312 cambian funciones reemplazando su texto: la versión vigente se lee en una base migrada, no en un archivo.
- Al guardar, la base cierra el pendiente: el panel no puede vivir dentro de ese renglón, o se pierde «Imprimir».
- `material_usado` (nueva) y `cirugia_material_usado` (0940) conviven; anular un cierre conserva la nueva. Cambiar el día borra confirmaciones; cambiar hora o sala, no.
- Dos personas a la vez dejan «Guardando…» sin fin con PostgREST menor a 16; en local, usar 16 o posterior **[doc]**. `BD_LOCAL` no acepta guiones **[doc]**.

## Qué usa de otros módulos y qué usan de él
- **Usa:** estancias y pendientes (Piso); cirugías, urgencias y cierre (Quirófano); sesión, PIN y alta de proveedores (Acceso); en vivo, impresión y hora (común).
- **Lo usan:** Piso y Quirófano para pedir y para lo usado. Administrativo usará los costos **[doc]**.

## RELEVO 26-dic-2026
Ángel, 26-dic: esta sesión sigue hasta terminar la aplicación; guarda su relevo y se limpia sola. Lo pesado lo hacen ayudantes que regresan 15 renglones o menos.
- **Pedido en curso y en qué paso va:** 2026-12-26-4. PR A (236, «sin contrato») unido. PR B (238, a un operado no se le pide material) construido y probado en local; la primera revisión pidió tres correcciones, ya hechas; faltan sus pruebas de GitHub y que Rendimiento las compruebe.
- **Sigue:** pedido 2026-12-26-21, fase 1 en Material: cada guardado con la regla de Base (`base.md`, «Cómo usa la regla cada módulo»). Primero lo que pierde información; PR chicos en rama aparte; migraciones provisionales 1440 a 1459; interruptor apagado.
- **Rama y PR, y qué falta subir:** todo está en `material-operado-solo-lectura` (PR 238). Su migración es la 1312 (número final); se une después de los PR 234, 231 y 232, que llevan de la 1308 a la 1311. `src/tipos/bd.ts` se editó a mano; el CI lo comprueba.
- **De otros módulos, tocado con permiso del Project Manager:** una línea en `app.fn_cerrar_cirugia` (Quirófano) y, en Piso, `llevaMaterial`, una línea de `Ficha.tsx` y una columna más en `quirofano-en-piso.ts`: la ficha enseña la sección también a quien pidió su material en consulta externa, y no a quien se operó sin requerirlo. Los pendientes de material de cirugías cerradas antes de la 1312 los cancela la 1441, con «Ya se operó». Si se corrige la hora de salida, la 1442 regresa el que se canceló de más (`datos.ya_se_opero` dice qué cirugía lo canceló).
- **Decisiones de Ángel aún no escritas en otro lado:** el alambre del cerclaje obenque no se le vuelve a preguntar: «es para que te des una idea de a que es a lo que me refiero» (23-dic; `origen` aún lo da por preguntado).
- **Decisiones de los agentes que no consta que Ángel conozca:** en el 238, «Se operó sin pedido de material» y «Ya se operó. Si va a otra cirugía, inicia su protocolo o agrega su pendiente de material.»; en el 236, quitar «Sin proveedor» de la tarjeta de la jefatura. De antes **[doc]**: el médico ve la nota del proveedor solo si explica un «no tengo»; «Guardar como sistema» borra la respuesta de esa opción; sin conexión al revisar un Excel se ofrece «Aplicar sin revisar»; «Falta material usado» también cuenta lo pedido solo en texto.
- **Lo que se intentó y no sirvió:** separar una cirugía de la siguiente por la hora en que se cerró la nota: cancelaba lo que se agregó para la reintervención antes de cerrarla. En las pruebas SQL todo pasa en una transacción y `now()` no avanza: usar `pg_temp.pasa_una_hora()`. `origin/q5a-pedido-material` es un avance viejo: no se une.
- **Preguntas abiertas, se espera a Ángel (las lleva el Project Manager):** 1) entregar el formato oficial de la hoja de consumo; 2) revisar nombres cortos, piezas de los 141 sistemas y los 20 con CIE-9 dudoso; 3) subir su Excel real e imprimir un vale; 4) si a un juego completo le falta una pieza, ¿cuenta como que el proveedor no lo tiene? Hoy sí **[doc]**.
- **Primer paso al retomar:** comprobar si el 238 ya se unió y seguir con el pedido 2026-12-26-21.
