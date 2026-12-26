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
- **Migraciones:** 0800–0827, 1003, 1004, 1101, 1310, 1311, 1320–1333, 1336–1338 y 1350 (antes, 0004, 0080–0083, 0597 y 0603). **Pruebas:** SQL `*acceso*`; e2e `acceso-*`, `configuracion-personas`, `pin-del-jefe`, `primer-arranque`.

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
  0. **Pedido 2026-12-26-55, con prioridad (en curso):** `e2e/choque-dejar-y-conservar.spec.ts:333` (iniciar las guardias) falla a ratos en GitHub: tras cuatro Tab el foco sale de la tarjeta «Las guardias ya cambiaron». Hallar la causa, sin saltar ni alargar la prueba. Sospecha: `Guardias.tsx` vuelve a montar la tarjeta al pasar de «Aún no hay guardias» a la lista. Va en el PR 273 si no está en verde; si no, en uno chico que revisa Rendimiento. Decirle al Project Manager cuál y la causa en dos renglones; si es pieza común, avisar a Base.
  1. **PR 261 de Base, en comprobación (26-dic):** commit 2f5af82b, con la sonda que ya se había hecho; solo las ocho correcciones, más la de fotos subiendo al terminar la sesión, `bloquearAhora` (ahora falla si la base falla) y `destinoDePortada` (la computadora del piso abre `/hoy`). Leí el código: sin fallas graves. Un ayudante lo prueba en el navegador. Al terminar: REVISIÓN al Project Manager (pedido 2026-12-26-44, segunda vuelta). Decidido por Base: con la sesión terminada lo guardado queda oculto hasta que entre alguien; salir en una pestaña borra lo a medias de la otra y se dice.
  2. **PR 269 de Piso (pedido 2026-12-26-48):** revisión entregada, no pasa. Piso ya tiene el detalle y la prueba, y corrige todo en un commit; cuando lo mande, comprobar solo las seis fallas y que «Ninguna» o «No» no borre lo de otra persona aun apagada (lo pidió el Project Manager).
  3. **PR 273, mensajes y guardia** (2026-12-26-40, `acceso-mensajes-y-guardia`, migración 1350), abierto el 26-dic: mensajes de error y «Deshacer» una guardia desactivada a su lugar (`p_antes`). En local: 302 pruebas de la base, 3971 unitarias, 120 de navegador. Lo revisa Material. Al Project Manager se le avisa solo cuando esté revisado y en verde.
  4. **PR de la hora propia** (`acceso-fase-2`, 520491e8, subida, sin PR; provisionales 1500–1503): se abre al unirse el 259 de Base. En verde el 26-dic sobre el 273 y `base/f2-zona`: base 304 de 304, también a las 07:05, 00:10 y fin de mes; 3997 unitarias; 111 de navegador; Mérida y Tijuana en pantalla. Al abrirlo: `develop`, renumerar, regenerar `bd.ts`. Sus migraciones van antes que la app: sin la 1502, `/registro` falla a quien ya tiene solicitud. En su reporte: avisar a Base que la 1484 borra la nota de `fn_estado_sesion` (la repone la 1503); de Piso, `rol_del_servicio`, `carga_por_medico`, `fn_asignar_tratante_rol`, `censo_tratante_cama` y el tablero siguen en hora de Mérida; y preguntar dónde se elige la zona de un hospital nuevo (`primer_arranque` pone la de Mérida).
  5. **Quitar la escritura directa** en `personal`, `medicos_base`, `residentes` y `asignaciones_semanales` (`acceso-sin-escritura-directa`, construida, sin PR): se une cuando el 262 lleve un tiempo publicado; su número lo da el Project Manager.
  6. **Al unirse el 260 de Base:** la prueba 1487 falla si una función nueva no compara el servicio en cada tabla que lee o cambia; si se corrige algo de Acceso, se baja su número ahí. Base puso los datos de prueba de lo del 262.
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
  - En este contenedor: `service postgresql start`; Docker se puede encender y no se apaga (lo usan otros ayudantes); falta WebKit.
- **Contestado por el Project Manager, 26-dic:** iniciar las guardias a la vez con «Poner las mías» y las dos tarjetas de proveedor se quedan. **Deshacer «Desactivar» debe regresar la guardia a su lugar en la rotación, no al final: va en el PR de mensajes.** **En el reporte del PR de mensajes:** `/instalar` y `/recuperar-jefe` siguen diciendo «no está disponible» si falla su lectura previa; la recuperación por correo dice «enviado» si falla su freno; `contextoAcceso` no distingue la caída del servicio de cuentas (lo comparte con Quirófano).
- **Preguntas abiertas, se espera a Ángel** (las lleva el Project Manager; ninguna urge): (1) ¿el no autorizado sigue a la vista 30 días en la bandeja?; (2) ¿el jefe que también modera ve en su bandeja las solicitudes de otros servicios, o solo en la colegiada, como hoy?; (3) ¿el registro de la colegiada pide el cargo? Hoy no. Hay además puntos reservados que lleva el Project Manager; no se escriben aquí.
- **Decisiones que no están escritas en otro lado:** «Sí, lo del catálogo de procedimientos lo decidí yo» (17-dic: la colegiada puede leerlo); «Si está bien» (17-dic: «Mi acceso» en una sola fila). Las demás, en `docs/especificacion/origen/acceso.md` y en `docs/mando/DECISIONES.md`.
- **Cómo se trabaja** (Ángel, 26-dic): una sola sesión hasta terminar la aplicación; lo pesado lo hacen ayudantes que regresan 15 renglones o menos; lo decidido se anota al momento aquí. Al Project Manager se le escribe solo al terminar en verde, al detenerse o si hace falta una decisión.
