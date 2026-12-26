# Acceso · actualizado 26-dic-2026

Comprobado leyendo el código de `develop` (a99701e) y corriendo 34 pruebas SQL en una base local (32 de acceso y 2 del PIN del jefe): pasan. No se abrió la app ni se corrieron sus pruebas de pantalla. Lo marcado **[doc]** solo lo dicen documentos o la sesión anterior.

## Qué funciona hoy
- **Entrada del personal:** dirección del hospital (`/h/<código>`) → nombre + PIN de 6, o huella o cara (`/entrada`). Igual para médicos de base, residentes, colegiada y proveedores.
- **Entrada con cuenta** (`/entrar`): jefe, suplente y moderador, con contraseña y huella; el jefe puede confirmar con su PIN de 4 o 6 (`/jefatura/mi-pin`).
- **Registro con enlace o QR** (`/r/<código>` → `/registro`): la persona crea su PIN y espera. Autorizan jefe o suplente en `/configuracion/personas`; a la colegiada, también el moderador. Vale el primero.
- **Alta por el jefe:** códigos de 4 de un solo uso, por Telegram (si está configurado), «Compartir» u hoja impresa.
- **Personas y acceso** (`/configuracion/personas`): solicitudes, médicos, residentes, colegiada, proveedores y equipos, con ficha por persona. `/jefatura/accesos`, `/jefatura/plantilla` y `/jefatura/residentes` siguen en su ruta.
- **Mi acceso:** foto, PIN, huella y equipos (`/mi-acceso`; la colegiada, `/colegiada/mi-acceso`).
- **Primer arranque** (`/instalar`) y recuperación de emergencia del jefe (`/recuperar-jefe`).
- «No se pudo comprobar» ya se distingue de «sesión terminada» en Acceso (PR 211).

## Qué falta o falla
- **Solo se da de alta un hospital desde la app:** `/instalar` se apaga cuando ya hay una cuenta (`servidor/primer-arranque.ts:56`). Hace falta otro camino para el segundo y el tercero.
- **Autorizar después de haber dicho que no** exige un código: su PIN ya se borró **[doc]**.
- **Telegram** sigue apagado mientras no haya clave **[doc]**; todo funciona con «Compartir» y la hoja.
- **Sin probar [doc]:** el aviso «no se pudo comprobar» con una falla real y a mano; «Compartir» en un teléfono real; el cartel impreso; el registro en modo oscuro; `/colegiada/mi-acceso` en pantalla grande y en oscuro.
- `docs/especificacion/acceso.md` está atrasada: no describe el registro con enlace ni Personas y acceso, y pide solo 0800–0849.
- Hay un punto reservado con el PM.

## Hora fija (fase 2)
La parte de la base y del servidor ya está en `develop` (PR 289, 1372 a 1375); la de las pantallas va en otro PR (ver «Falta», 4).
- **Fuera a propósito:** el freno de PIN y los avisos «una vez al día» de `entrar_con_pin` cuentan en UTC. El marco y el tablero son de Piso.

## Archivos y tablas que son suyos (reparto propuesto; confirmar con Base)
- **Pantallas:** `src/app/(publico)/{h,entrada,entrar,r,registro,e,enlace-apagado,instalar,recuperar-jefe,sin-acceso}`; en `(personal)`: `_acceso`, `bienvenida`, `desbloquear`, `proteger`, `elige-nombre`, `mi-acceso`, `configuracion/{personas,cuenta}`, `jefatura/{accesos,dispositivos,mi-pin,plantilla,residentes}`.
- **Lógica:** `src/lib/acceso`; `src/lib/datos/{acceso,sesion,exigir-sesion,mis-equipos}.ts`; en `src/lib/servidor`, lo de entrada, códigos, PIN, huella, registro y arranque, y sus pares en `privilegiado/`.
- **Tablas públicas:** `personal`, `medicos_base`, `residentes`, `sesiones_dispositivo`, `eventos_acceso`, `envios_codigo`, `fotos_perfil`, `suplencias_jefatura`, `moderadores_colegiada`, `colegiada_miembros`, `proveedores_miembros`. **Privadas:** PIN, códigos, huellas, teléfonos, invitaciones, solicitudes, direcciones y límites de intentos.
- **Migraciones:** 0800–0827, 1003, 1004, 1101, 1310, 1311, 1320–1333, 1336–1338 y 1358 (antes, 0004, 0080–0083, 0597 y 0603). **Pruebas:** SQL `*acceso*`; e2e `acceso-*`, `configuracion-personas`, `pin-del-jefe`, `primer-arranque`.

## Reglas que no se ven en el código y por qué
- **Un solo flujo, PIN de 6 y códigos de 4 para todos** (Ángel, 10-dic). No se proponen variantes por grupo.
- **Nada del acceso depende de un paso manual que se pueda olvidar:** se hace solo, o `/api/salud` y Accesos dicen qué falta.
- **PIN olvidado sin teléfono:** solo jefe o suplente (a la colegiada, el moderador), para que un residente no suplante a un médico de base.
- **Los datos de un jefe y su baja los cambia un titular** (Ángel, 25-dic: «Solo el titular»). El suplente lleva a médicos de base y residentes.
- **La colegiada solo ve colegiada; el proveedor, solo lo suyo.** «Pasarlo a Piso» quedó fuera a propósito.
- **Códigos por Telegram sin bot.** No volver a proponerlo. Los enlaces viejos no tienen fecha tope hasta que alguien estrene el acceso nuevo.
- **Una corrección y una revisión:** lo nuevo que salga se anota y se pregunta; no se encadenan auditorías (Ángel, 11-dic).

## Trampas conocidas
- Fallar cerrado: «no se pudo comprobar» deja reintentar, pero no muestra nada ni toca la sesión (`src/proxy.ts`).
- `esModerador` lanza error si no puede leer; quien la llame debe atraparlo **[doc]**. `/mi-acceso` no abre desde la colegiada **[doc]**.
- El PIN va atado al id de la persona: la solicitud y la persona comparten id. Cambiar uno deja el PIN sin servir.
- Una migración con número menor al último la rechaza el ambiente de pruebas; una tabla nueva debe clasificarse en `supabase/demo/vaciar-pacientes.sql` **[doc]**.
- La rama `acceso-arranque` (0828) no se usa, por orden de Ángel.

## Qué usa de otros módulos y qué usan de él
- **Usa:** marco y formato de Piso; `colegiada_personas` y bandeja del moderador de Quirófano; empresas de Material; envío de Telegram.
- **Lo usan todos:** sesión, `src/proxy.ts`, bloqueo y `app.contexto_acceso()` (persona, unidad y grupo).

## RELEVO 26-dic-2026
- **Primer paso al retomar:** leer el índice de `mando` y seguir en «Falta», en orden.
- **Terminado y unido:** 2026-12-25-3 y -4 (PR 231 y 232); 2026-12-26-20, fase 1 completa (PR 251 y 262, migraciones 1320–1333 y 1336–1338; las últimas entran a staging con el 268 y, sin ellas publicadas, la protección de Acceso no se enciende). **Revisiones entregadas:** 2026-12-26-29, 2026-12-26-36 y, del 2026-12-26-44, los PR 265 (pasa) y 261 (no pasa; el detalle lo tienen el Project Manager y Base).
- **Falta, en orden**
  1. **Regla nueva de Ángel (26-dic):** para unir basta `cambios`, `guardas`, `verificar` y, si toca SQL, `base-de-datos` en verde, más la revisión. e2e, `supabase` y `base-de-datos-horas` corren de noche: no se esperan ni se repiten; las de navegador de lo que se tocó se prueban aquí. Al Project Manager se le avisa en cuanto estén las rápidas.
  2. **PR 281 de Piso, completar con el círculo** (pedido 2026-12-26-65): revisado el 26-dic (4be7a443), no pasa; el detalle lo tienen el Project Manager y Piso. Si llega la corrección, comprobar solo eso. El 286 de Quirófano: revisado, pasa, unido.
  3. **Pedido 2026-12-26-80** (PR 291 de Base, 1366): revisado el 26-dic, pasa; entregado. **Pedido 2026-12-26-68** (PR 282 de Base, pase del teléfono): segunda vuelta, pasa; entregado. **Pedido 2026-12-26-91:** maqueta entregada el 26-dic (https://claude.ai/artifact/EtBmf8VLimWBunTnyP5wEh), espera el sí de Ángel: de una sola pieza de zoom para las cuatro pantallas de fotos y del lector de PDF; no se construye hasta que Ángel la apruebe; después, dos PR (fotos y luego PDF). Las medidas las mandó Rendimiento por mensaje. **Orden:** la corrección del 281 si llega, la maqueta y luego lo demás. **PR 273:** unido el 26-dic (migración 1358). El 261, 259, 275, 276 y 279 también.
  4. **PR 289, unido el 26-dic** (rama `acceso-hora-propia`, migraciones 1372 a 1375, número dado por el Project Manager; no se vuelve a renumerar; lo revisa Base): hora propia en la base y el servidor, los menores del 273 y el enlace «Jefatura» en `/sin-acceso`. Un menor de Base va en la parte B; llegó por mensaje (`descartar-canje.ts`, enlace de piso). El bloqueo de la hora (se corrige solo sin pacientes ni cirugías) lo pone Base. **Parte B: PR 296, abierto** (rama `acceso-pantallas-con-zona`, sin SQL; pruebas en verde; conviene unirlo antes del pedido 88 de Base, que toca las mismas páginas; el menor de Base necesita SQL y va aparte): las 19 pantallas con `useZona`, más `accesos-jefatura.ts`, `colegiada.ts`, `mensaje-codigo.ts`, `envio-codigos.ts` y `sello-codigo.ts` (versión completa en la rama `acceso-fase-2-pantallas`); quitar sus entradas de `scripts/zona-fija-permitida.json`, con `useChoqueDeCambios`, `useTarjetaDeChoque` y `BandejaSolicitudes`; «hoy» en `AgregarPersonas.tsx` y `AltaPersonal.tsx` sale de la hora del servidor con `RelojDelHospital.tsx` de Piso. Si toca `autor_quien` o `solicitud_como_esta`, partir de la 1351. **Contestado:** la hora de un hospital nuevo se elige al darlo de alta, en la fase 6, con aviso importante y maqueta (la lleva Base con Acceso); `primer_arranque` se queda como está; lo de Piso en hora de Mérida va en sus PR.
  5. **Quitar la escritura directa** en `personal`, `medicos_base`, `residentes` y `asignaciones_semanales` (`acceso-sin-escritura-directa`, construida, sin PR): se une cuando el 262 lleve un tiempo publicado; su número lo da el Project Manager.
  6. **Al unirse el 260 de Base:** la prueba 1487 falla si una función nueva no compara el servicio en cada tabla que lee o cambia; si se corrige algo de Acceso, se baja su número ahí. Base puso los datos de prueba de lo del 262.
  7. **Menores anotados al revisar el 273** (sin pedido, salvo lo de la segunda vuelta): `/desbloquear` con la sesión cerrada dice «No se pudo comprobar»; las tres pantallas de instalar y recuperar borran lo escrito con cada error; «Mis equipos · 0 de 2» si falla su lectura; límites llenos que no se dicen en `/r` y `/h`; «Usar mi PIN» desaparece si falla su lectura; código de alta con la respuesta perdida. Los cuatro de la segunda vuelta ya están en el PR 289: «Reactivar» no mueve a las que siguen fuera (1375), `/e/[token]` descarta la sesión sin terminar (`descartar-canje.ts`), queda registrada la sesión anterior que no se cerró, y la primera instalación entra si ya quedó hecha. **PR 295, unido el 26-dic.** Sus cuatro menores y el de `fn_alta_moderador` van en un PR aparte con la **1389** (número dado; se abre cuando entren el 281 de Piso, 1386, y el 260 de Base, 1387 y 1388; mientras, rama `acceso-menores-295` con número provisional); el de la lista vacía es obligatorio antes de encender la protección: a `lista_sigue` se le pasa lo que quedó, no lo que mandó (el detalle de los demás, en el mensaje de Base del 26-dic). (Pedido 60; rama `acceso-repetir-ensena-el-choque`, migración 1385, número dado; lo revisa Base; avisar al Project Manager con las rápidas en verde. El aviso con quién y cuándo está aprobado): si se pierde la respuesta de un guardado, otra persona cambia el dato y la primera repite, se le enseña el choque; son 23 funciones con clave y 11 pruebas SQL (1320, 1322 a 1331 menos 1321, 1336 y 1337). Partir de la 1375 en `fn_guardia_activa`; cambiar el último caso de la prueba 1323; soltar la clave también con `conflicto_version` (`Guardias.tsx:356`) (`soltarClave()` sin choque; acordado con Base). La pieza común de Base ya está en `develop` (1367, PR 290) (`p_repetido`, `app.lista_sigue`, `app.repetido_ya_no`), que avisa al unirse: se quita el `return` temprano, se compara con `p_repetido` y se contesta después; en `plantilla.ts:66`, `:110` y `:247`, leer el choque.
- **Cómo funciona «Dejar…» en la tarjeta de choque** (PR 258 de Base): la X o Escape conservan lo escrito; «Dejar…» quita solo el dato que chocó y cierra la pregunta; la pregunta sigue abierta detrás de la tarjeta. Prueba: `e2e/choque-dejar-y-conservar.spec.ts`. Con la protección apagada la tarjeta no sale.
- **Decidido al construir** (por la sesión, no por Ángel):
  - En el rol y la rotación, lo que otro agregó se suma y solo choca el orden. Al autorizar varias solicitudes se hacen las que siguen como se vieron, se dice cuántas, y solo choca si no queda ninguna.
  - Con la protección apagada se ve distinto: la bandeja dice si una solicitud no se resolvió, «Deshacer» en el rol enseña el orden que quedó, deshacer el tipo de hospital regresa la espera de cama, y quitar todas las marcas de prequirúrgicos ya se guarda.
  - Si los datos del primer arranque se rechazan, el texto es el de siempre, sin decir la causa; si falló el sistema, solo «Vuelve a intentarlo».
- **Decidido por el Project Manager, 26-dic:** logo y foto (`fn_registrar_logo`, `fn_quitar_logo`, `fn_quitar_foto`) se quedan como están si dos personas los cambian a la vez; dos suplencias de la misma persona pueden encimarse a sabiendas; `fn_guardar_apariencia` es de Base; la lista de mensajes se aprobó menos el «Demasiados intentos. Entra con tu teléfono.» del PIN del jefe, que toca un freno en pausa. Quedan en la lista congelada `fn_actualizar_envio` (Base), `fn_turno_jefe` y las de PIN, en pausa desde el 11-dic.
- **Trampas:**
  - `revisar_guardado` va sola en su paso: dentro de un `and` el planificador puede quitarla. «Admin» de la fase 6 tendrá que ponerse también en `app.solicitud_como_esta`.
  - Si cambian los argumentos de una acción del servidor, cambia su nombre, para que la versión anterior pida recargar. Tras agregar funciones, regenerar `src/tipos/bd.ts` (`npm run tipos:bd`, necesita Docker).
  - **Ningún commit de un PR lleva `[skip ci]`** (Project Manager, 26-dic): al unirse, `develop` se salta sus pruebas y migraciones. Solo en la rama del relevo, que no se une.
  - `develop` une en un solo commit: al traerlo a una rama que nació de otra ya unida salen choques falsos. Se junta con `git merge-tree --merge-base=<commit del PR unido>`.
  - No se tocan `datos/jefatura/configuracion.ts`, `useCambios`, `Pregunta`, la salida del jefe ni la limpieza de la pestaña (de Base).
  - En este contenedor, que se reinicia seguido (todo falla con «Connection refused»): `service postgresql start`, borrar `/var/run/docker.pid` y encender `dockerd`; Docker y no se apaga (lo usan otros ayudantes); falta WebKit.
- **Contestado por el Project Manager, 26-dic:** iniciar las guardias a la vez con «Poner las mías» y las dos tarjetas de proveedor se quedan. **Deshacer «Desactivar» debe regresar la guardia a su lugar en la rotación, no al final: va en el PR de mensajes.** **En el reporte del PR de mensajes:** `/instalar` y `/recuperar-jefe` siguen diciendo «no está disponible» si falla su lectura previa; la recuperación por correo dice «enviado» si falla su freno; `contextoAcceso` no distingue la caída del servicio de cuentas (lo comparte con Quirófano).
- **Preguntas abiertas, se espera a Ángel** (las lleva el Project Manager; ninguna urge): (1) ¿el no autorizado sigue a la vista 30 días en la bandeja?; (2) ¿el jefe que también modera ve en su bandeja las solicitudes de otros servicios, o solo en la colegiada, como hoy?; (3) ¿el registro de la colegiada pide el cargo? Hoy no. Hay además puntos reservados que lleva el Project Manager; no se escriben aquí.
- **Decisiones que no están escritas en otro lado:** «Sí, lo del catálogo de procedimientos lo decidí yo» (17-dic: la colegiada puede leerlo); «Si está bien» (17-dic: «Mi acceso» en una sola fila). Las demás, en `docs/especificacion/origen/acceso.md` y en `docs/mando/DECISIONES.md`.
- **Cómo se trabaja** (Ángel, 26-dic): una sola sesión hasta terminar la aplicación; lo pesado lo hacen ayudantes que regresan 15 renglones o menos; lo decidido se anota al momento aquí. Al Project Manager se le escribe solo al terminar en verde, al detenerse o si hace falta una decisión.
