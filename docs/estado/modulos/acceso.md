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
- **Mensajes que culpan a lo que no es:** si falla la preparación de la huella dice «Desbloquea el dispositivo primero» (`servidor/passkeys.ts:108`); si no se puede leer el límite de intentos dice «Demasiados intentos» (`servidor/jefatura.ts:64`); si el servicio de cuentas cae al validar la contraseña del jefe sale el error genérico (`jefatura.ts:75`).
- **«Contratos y precios · Pronto»** en Personas › Proveedores (`configuracion/personas/proveedores/page.tsx`), aunque Material ya tiene esa pantalla.
- **Autorizar después de haber dicho que no** exige un código: su PIN ya se borró **[doc]**.
- **Telegram** sigue apagado mientras no haya clave **[doc]**; todo funciona con «Compartir» y la hoja.
- **Sin probar [doc]:** el aviso «no se pudo comprobar» con una falla real y a mano; «Compartir» en un teléfono real; el cartel impreso; el registro en modo oscuro; `/colegiada/mi-acceso` en pantalla grande y en oscuro.
- `docs/especificacion/acceso.md` está atrasada: no describe el registro con enlace ni Personas y acceso, y pide solo 0800–0849.
- Hay un punto reservado con el PM.

## Hora fija (fase 2)
Toda la lista de Acceso ya usa la zona del hospital en la rama `acceso-mensajes-y-fase-2` (1500–1503, sin unir); la lista completa quedó en la historia de este archivo. En `develop` sigue la hora de Mérida.
- **Fuera a propósito:** el freno de PIN y los avisos «una vez al día» de `entrar_con_pin` cuentan en UTC. El marco y el tablero son de Piso.

## Archivos y tablas que son suyos (reparto propuesto; confirmar con Base)
- **Pantallas:** `src/app/(publico)/{h,entrada,entrar,r,registro,e,enlace-apagado,instalar,recuperar-jefe,sin-acceso}`; en `(personal)`: `_acceso`, `bienvenida`, `desbloquear`, `proteger`, `elige-nombre`, `mi-acceso`, `configuracion/{personas,cuenta}`, `jefatura/{accesos,dispositivos,mi-pin,plantilla,residentes}`.
- **Lógica:** `src/lib/acceso`; `src/lib/datos/{acceso,sesion,exigir-sesion,mis-equipos}.ts`; en `src/lib/servidor`, lo de entrada, códigos, PIN, huella, registro y arranque, y sus pares en `privilegiado/`.
- **Tablas públicas:** `personal`, `medicos_base`, `residentes`, `sesiones_dispositivo`, `eventos_acceso`, `envios_codigo`, `fotos_perfil`, `suplencias_jefatura`, `moderadores_colegiada`, `colegiada_miembros`, `proveedores_miembros`. **Privadas:** PIN, códigos, huellas, teléfonos, invitaciones, solicitudes, direcciones y límites de intentos.
- **Migraciones:** 0800–0827, 1003, 1004, 1101, 1310, 1311, 1320–1333 y 1336–1338 (antes, 0004, 0080–0083, 0597 y 0603). **Pruebas:** SQL `*acceso*`; e2e `acceso-*`, `configuracion-personas`, `pin-del-jefe`, `primer-arranque`.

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
- **Terminado y unido:** 2026-12-25-3 y -4 (PR 231 y 232); 2026-12-26-20, primera parte (PR 251, migraciones 1320–1333). **Revisiones entregadas:** 2026-12-26-29, 2026-12-26-36 y, del 2026-12-26-44, los PR 265 (pasa) y 261 (no pasa; el detalle lo tienen el Project Manager y Base).
- **Falta**
  1. **PR 262, cierre de la fase 1** (`acceso-guardados-cierre`). Migraciones 1336 `fn_editar_persona`, 1337 baja y reactivar, 1338 comentarios «guardado». Ya trae `develop` con el 251 y el 244, y «Dejar…». En local, el 26-dic: 301 de 301 pruebas de la base, 3898 unitarias, tipos y `verificar` bien; `bd.ts` igual al generado. **Falta:** que un ayudante acabe las pruebas de navegador en ese árbol y agregue la ficha a `e2e/choque-dejar-y-conservar.spec.ts` (19 casos, ya pasó con el 251); compilar; traer aquí este archivo; subir sin `[skip ci]`; cambiar el cuerpo del PR (números 1336–1338, 301 pruebas); avisar al Project Manager en verde. Se une después del 265. Base revisa solo las cuatro correcciones y «Dejar…». La protección de Acceso no se enciende sin él.
  2. **Pedido 2026-12-26-48, en curso:** revisar el PR 269 de Piso (3837c4d4, migración 1339: alergias, crónicas y anticoagulante en su renglón), con el formato de revisión, apagada y encendida, con dos hospitales. En particular: dos personas a la vez no pierden nada; una alergia sin guardar no desaparece al cambiar de pantalla; «Deshacer» no borra lo que otra persona repuso; quitar la última deja «Sin preguntar» y nunca «Sin alergias conocidas»; menos toques, a 320, 390 y computadora; alergias se sigue viendo en ficha, quirófano, entrega y PDF. Un ayudante lo prueba en el navegador y corre aparte la batería de la base (el PR no la repitió completa tras traer el 244 y el 251). La migración ya la leí: sin fallas; su límite declarado es que, apagada, «Ninguna» y anticoagulante guardan como antes y gana el último. Falta leer las pantallas.
  3. **PR 261, después del 269:** Base ya tiene la prueba que provoca las ocho fallas; cuando mande el commit, comprobar solo eso.
  4. **PR de mensajes** (2026-12-26-40, `acceso-mensajes`, construido): se abre al unirse el 262.
  5. **PR de la hora propia** (`acceso-mensajes-y-fase-2`, provisionales 1500–1503, construido sobre `base/f2-zona`, PR 259): se une después del 259 y del 262. Al abrirlo: traer `develop`, renumerar y regenerar `bd.ts`. Sus migraciones van antes que la app: sin la 1502, `/registro` falla a quien ya tiene solicitud. La 1503 repone una nota que la 1484 de Base borra al recrear `fn_estado_sesion`: avisarle. Faltó probar pantallas en Tijuana y `bd-reloj.sh`.
  6. **Quitar la escritura directa** en `personal`, `medicos_base`, `residentes` y `asignaciones_semanales` (`acceso-sin-escritura-directa`, construida, sin PR): se une cuando el 262 lleve un tiempo publicado; su número lo da el Project Manager.
- **Cómo funciona «Dejar…» en la tarjeta de choque** (PR 258 de Base): la X o Escape conservan lo escrito; «Dejar…» quita solo el dato que chocó y cierra la pregunta; la pregunta sigue abierta detrás de la tarjeta. Prueba: `e2e/choque-dejar-y-conservar.spec.ts`. Con la protección apagada la tarjeta no sale.
- **Decidido al construir** (por la sesión, no por Ángel):
  - En el rol y la rotación, lo que otro agregó se suma y solo choca el orden. Al autorizar varias solicitudes se hacen las que siguen como se vieron, se dice cuántas, y solo choca si no queda ninguna.
  - Con la protección apagada se ve distinto: la bandeja dice si una solicitud no se resolvió, «Deshacer» en el rol enseña el orden que quedó, deshacer el tipo de hospital regresa la espera de cama, y quitar todas las marcas de prequirúrgicos ya se guarda.
  - Si los datos del primer arranque se rechazan, el texto es el de siempre, sin decir la causa; si falló el sistema, solo «Vuelve a intentarlo».
- **Decidido por el Project Manager, 26-dic:** logo y foto (`fn_registrar_logo`, `fn_quitar_logo`, `fn_quitar_foto`) se quedan como están si dos personas los cambian a la vez; dos suplencias de la misma persona pueden encimarse a sabiendas; `fn_guardar_apariencia` es de Base; la lista de mensajes se aprobó menos el «Demasiados intentos. Entra con tu teléfono.» del PIN del jefe, que toca un freno en pausa. Quedan en la lista congelada `fn_actualizar_envio` (Base), `fn_turno_jefe` y las de PIN, en pausa desde el 11-dic.
- **Trampas:**
  - `revisar_guardado` va sola en su paso: dentro de un `and` el planificador puede quitarla. «Admin» de la fase 6 tendrá que ponerse también en `app.solicitud_como_esta`.
  - Si cambian los argumentos de una acción del servidor, cambia su nombre, para que la versión anterior pida recargar. Tras agregar funciones, regenerar `src/tipos/bd.ts` (`npm run tipos:bd`, necesita Docker).
  - `develop` une en un solo commit: al traerlo a una rama que nació de otra ya unida salen choques falsos. Se junta con `git merge-tree --merge-base=<commit del PR unido>`.
  - No se tocan `datos/jefatura/configuracion.ts`, `useCambios`, `Pregunta`, la salida del jefe ni la limpieza de la pestaña (de Base).
  - En este contenedor: `service postgresql start`; Docker se puede encender y no se apaga (lo usan otros ayudantes); falta WebKit.
- **Dudas para el Project Manager, en el reporte de la fase 1:** (a) si dos inician las guardias por primera vez con distinto número, «Poner las mías» desactiva las que sobran, sin borrar nada: ¿está bien?; (b) deshacer «Desactivar» regresa la guardia al final de la rotación, como hoy; (c) en proveedor, si chocan nombre y empresa salen dos tarjetas seguidas. **En el reporte del PR de mensajes:** `/instalar` y `/recuperar-jefe` siguen diciendo «no está disponible» si falla su lectura previa; la recuperación por correo dice «enviado» si falla su freno; `contextoAcceso` no distingue la caída del servicio de cuentas (lo comparte con Quirófano).
- **Preguntas abiertas, se espera a Ángel** (las lleva el Project Manager; ninguna urge): (1) ¿el no autorizado sigue a la vista 30 días en la bandeja?; (2) ¿el jefe que también modera ve en su bandeja las solicitudes de otros servicios, o solo en la colegiada, como hoy?; (3) ¿el registro de la colegiada pide el cargo? Hoy no. Hay además puntos reservados que lleva el Project Manager; no se escriben aquí.
- **Decisiones que no están escritas en otro lado:** «Sí, lo del catálogo de procedimientos lo decidí yo» (17-dic: la colegiada puede leerlo); «Si está bien» (17-dic: «Mi acceso» en una sola fila). Las demás, en `docs/especificacion/origen/acceso.md` y en `docs/mando/DECISIONES.md`.
- **Cómo se trabaja** (Ángel, 26-dic): una sola sesión hasta terminar la aplicación; lo pesado lo hacen ayudantes que regresan 15 renglones o menos; lo decidido se anota al momento aquí. Al Project Manager se le escribe solo al terminar en verde, al detenerse o si hace falta una decisión.
