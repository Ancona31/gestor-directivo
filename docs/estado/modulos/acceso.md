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

## Hora fija (para Base, fase 2)
Buscado en `src/` y en las funciones y vistas de una base local con las 405 migraciones. **`"America/Merida"` a mano en archivos propios de Acceso: ninguno.** Todo pasa por los ayudantes de 6 horas fijas de `src/lib/dominio/fechas.ts`. `P` = `src/app/(personal)`.
- **Ayudantes propios que los envuelven:** `lib/acceso/accesos-jefatura.ts:111,113,137,138,166,168` (`diaCorto`, `horaODia`, `textoEnvio`, `cuandoFue`, `textoUltimoIngreso`) y `lib/acceso/colegiada.ts:140,146,149,150` (`diaCorto`, `hace`).
- **Uso directo:** `P/_acceso/`: `AgregarYEnviar.tsx:97`, `HojaCodigos.tsx:85`, `VigiladorSesion.tsx:179`; `P/jefatura/accesos/`: `Accesos.tsx:139,140`, `AgregarPersonas.tsx:47`, `BandejaSolicitudes.tsx:69,384`, `FichaAcceso.tsx:269`; `P/configuracion/personas/_personas/FichaPersona.tsx:543,566,608`; `P/jefatura/dispositivos/Dispositivos.tsx:110,116`; `P/jefatura/plantilla/Plantilla.tsx:744,798` y `[id]/ausencia/page.tsx:47`; `P/jefatura/turnos/Turnos.tsx:219`; `lib/datos/jefatura/lecturas.ts:93,519`.
- **Por los ayudantes propios:** `P/_acceso/{MandarCodigo,HojaCodigos}.tsx`, `lib/acceso/mensaje-codigo.ts:54`, `P/bienvenida/Bienvenida.tsx:73`, `P/colegiada/{Moderadores,Moderacion,VistaColegiada}.tsx`, `P/proveedor/AvisosDeAcceso.tsx:76,77`.
- **Por `cuandoCorto` y `fechaHoraCorta` (`lib/dominio/tablero.ts:454,494`) u `hora` (`_piso/formato.ts:9`):** `P/configuracion/personas/page.tsx:33,35`, `P/jefatura/accesos/page.tsx:39,41`, `acciones.ts:157`, `acciones-registro.ts:139`, `BandejaSolicitudes.tsx:299`, `(publico)/registro/Registro.tsx:193,262`.
- **Ya usan la zona de la unidad:** `lib/acceso/pin-jefe.ts` y «Mis equipos». Sin zona, `pin-jefe` cae en Mérida.
- **Base, con zona fija:** `fn_alta_residente`, `detalle_persona`, `tomar_turno`, `fn_tomar_turno`, `avisar_alta`; vistas `personal_lista` y `v_incapacidades_dias`; `unidades.zona_horaria` nace con Mérida. Son las comunes que ya listó Piso.
- **Día contado en UTC:** los avisos «una vez al día» de `entrar_con_pin`. **Tarea a hora fija:** `mantener_accesos`, 06:05 UTC para todos.

## Archivos y tablas que son suyos (reparto propuesto; confirmar con Base)
- **Pantallas:** `src/app/(publico)/{h,entrada,entrar,r,registro,e,enlace-apagado,instalar,recuperar-jefe,sin-acceso}`; en `(personal)`: `_acceso`, `bienvenida`, `desbloquear`, `proteger`, `elige-nombre`, `mi-acceso`, `configuracion/{personas,cuenta}`, `jefatura/{accesos,dispositivos,mi-pin,plantilla,residentes}`.
- **Lógica:** `src/lib/acceso`; `src/lib/datos/{acceso,sesion,exigir-sesion,mis-equipos}.ts`; en `src/lib/servidor`, lo de entrada, códigos, PIN, huella, registro y arranque, y sus pares en `privilegiado/`.
- **Tablas públicas:** `personal`, `medicos_base`, `residentes`, `sesiones_dispositivo`, `eventos_acceso`, `envios_codigo`, `fotos_perfil`, `suplencias_jefatura`, `moderadores_colegiada`, `colegiada_miembros`, `proveedores_miembros`. **Privadas:** PIN, códigos, huellas, teléfonos, invitaciones, solicitudes, direcciones y límites de intentos.
- **Migraciones:** 0800–0827, 1003, 1004, 1101, 1310, 1311 y 1320–1333 (antes, 0004, 0080–0083, 0597 y 0603). **Pruebas:** SQL `*acceso*`; e2e `acceso-*`, `configuracion-personas`, `pin-del-jefe`, `primer-arranque`.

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
- **Pedidos en curso:**
  1. 2026-12-25-3 y 2026-12-25-4 (migraciones 1310 y 1311): terminados y unidos, PR 231 y 232.
  2. 2026-12-26-20, fase 1 en Acceso (abajo).
  3. 2026-12-26-29 y 2026-12-26-36, revisiones de los PR 246 y 256: entregadas.
- **Fase 1, en los menos PR posibles** (Project Manager, 26-dic: cada vuelta de pruebas detiene a todos). Orden de unión: 251 → segundo PR. Números finales del 251: 1320–1333. Base lo revisó y pidió tres correcciones, ya hechas: deshacer una salida del rol la regresa a su lugar, deshacer la guardia regresa la que había en ese intento, y el rol no acepta una lista nula. Al avisar el verde, Base comprueba solo eso. **PR 251** (`acceso-guardados-rol`) lleva **A** (1320–1323: rotación y fin de acceso, solicitudes de registro, días y guardia del residente), **B** (1324–1326: rol, orden y arranque de guardias, crear, renombrar y activar), **C** (1327–1330: datos de colegiada, que Quirófano espera, y de proveedor, teléfono, identidad, formatos y tipo de hospital) y **D** (1331–1333: suplencia, altas y moderador, que no se dupliquen). El 253 se cerró porque el 251 ya lo contiene. **Segundo PR, E** (1334–1338, sin empezar): nombre, matrícula, turno, grado, baja y reactivar, que hoy rechazan de más y reintentar sin cerrar la hoja vuelve a fallar; las funciones que solo piden el comentario «guardado: <razón>»; y el cierre de los permisos directos en `residentes` y `asignaciones_semanales`. El turno fuera de cupo no se hizo: la clave tendría que mandarla `configuracion.ts`, de Base.
- **Cómo se construye:** cada parte en su árbol (`git worktree`), con un ayudante; la sesión revisa, corre `build`, junta y sube. E nace de `acceso-guardados-rol`. PostgreSQL local se apaga entre ratos: `service postgresql start`.
- **Decidido al construir** (por la sesión, no por Ángel): en el rol y la rotación lo que otro agregó se suma y solo choca el orden; al autorizar varias solicitudes se hacen las que siguen como se vieron, se dice cuántas y solo choca si no queda ninguna. Con la protección apagada se ve distinto: la bandeja dice si una solicitud no se resolvió, «Deshacer» en el rol enseña el orden que quedó, deshacer el tipo de hospital regresa la espera de cama, y quitar todas las marcas de prequirúrgicos ya se guarda.
- **Trampas:** `revisar_guardado` va sola en su paso (dentro de un `and` el planificador puede quitarla). `app.guardado_ambito()` no sirve al moderador sin jefatura: la 1321 lee `proteccion_guardados` directo; «Admin» de la fase 6 tendrá que ponerse también en `app.solicitud_como_esta`. No se tocan `datos/jefatura/configuracion.ts`, `useCambios` ni `Pregunta` (de Base). `app.fn_actualizar_envio` la cambia Base en la fase 2: no se toca ni su comentario. **La salida del jefe y la limpieza de la pestaña al cambiar de persona las cambia Base** (pedido 2026-12-26-30): Acceso no las toca.
- **Dudas para el Project Manager, van en el reporte de la fase 1:** (a) si dos inician las guardias por primera vez con distinto número, «Poner las mías» desactiva las que sobran, sin borrar nada: ¿está bien?; (b) deshacer «Desactivar» regresa la guardia al final de la rotación, como hoy. (d) Cerrar la tarjeta de choque, o «Dejar lo de ahora», descarta lo escrito en ese campo: la pieza de Base no distingue una cosa de la otra. (e) En proveedor, si chocan nombre y empresa salen dos tarjetas seguidas.
- **Decisiones que no están escritas en otro lado:** «Sí, lo del catálogo de procedimientos lo decidí yo» (17-dic: la colegiada puede leerlo); «Si está bien» (17-dic: «Mi acceso» en una sola fila). Las demás, en `docs/especificacion/origen/acceso.md` y en `docs/mando/DECISIONES.md`.
- **Cómo se trabaja** (Ángel, 26-dic): una sola sesión hasta terminar la aplicación; lo pesado lo hacen ayudantes que regresan 15 renglones o menos; lo decidido se anota al momento aquí. Al Project Manager se le escribe solo al terminar en verde, al detenerse o si hace falta una decisión.
- **Preguntas abiertas, se espera a Ángel (las lleva el Project Manager; ninguna urge):** (1) ¿el no autorizado sigue a la vista 30 días en la bandeja?; (2) ¿el jefe que también modera ve en su bandeja las solicitudes de otros servicios, o solo en la colegiada, como hoy?; (3) ¿el registro de la colegiada pide el cargo? Hoy no. Hay además puntos reservados que lleva el PM; no se escriben aquí.
- **Dónde va el cierre (E):** construido y comprobado en local, en `acceso-guardados-cierre`, PR 262. Migraciones 1334–1337 (confirmadas): `fn_editar_persona`, `fn_baja_persona` y `fn_reactivar_persona` (deshacer una u otra solo vale si sigue siendo el último cambio, `p_cambio`), sin escritura directa en `personal`, `medicos_base`, `residentes` ni `asignaciones_semanales`, 34 comentarios «guardado» y la prueba de navegador de «Deshacer» la guardia con dos personas. Su último commit lleva `[skip ci]` a propósito, para no gastar una vuelta: al unirse el 251 se trae `develop` y se sube sin esa marca. En este contenedor sí se puede encender Docker y correr las pruebas de navegador (falta WebKit).
- **262, correcciones de Base (26-dic, en curso; se suben con `[skip ci]` y se le manda el commit a Base, que comprueba solo eso):** nombre nuevo a las acciones `editarPersona` y `cambiarActivo` para que la versión anterior pida recargar; sin «Deshacer» al poner una matrícula donde no había, ni en días si los dos pusieron lo mismo; la ficha se prueba con dos servicios del mismo hospital. Números finales: 1335–1337 (ficha 1335, baja y reactivar 1336, comentarios 1337; la 1334 es de Quirófano, PR 244). Quitar la escritura directa sale a **un PR aparte** (`acceso-sin-escritura-directa`), que se une cuando el 262 lleve un tiempo publicado; su número lo da el Project Manager al unirlo. Esto manda sobre lo de arriba.
- **Quedan en la lista congelada a propósito:** `fn_actualizar_envio` (Base), `fn_turno_jefe`, y las de PIN en pausa desde el 11-dic. **Decidido por el Project Manager, 26-dic:** logo y foto (`fn_registrar_logo`, `fn_quitar_logo`, `fn_quitar_foto`) se quedan como están si dos personas los cambian a la vez; dos suplencias de la misma persona pueden encimarse a sabiendas. `fn_guardar_apariencia` es de Base.
- **Al publicar el cierre:** una versión vieja de la app abierta no podrá cambiar la ficha hasta recargar.
- **Pedido 2026-12-26-40, en curso; sus PR se abren hasta que se una el 262.** **PR de mensajes** (`acceso-mensajes`, nace del cierre): (a) los mensajes que culpan a la persona cuando la app no pudo leer algo; el Project Manager aprobó la lista el 26-dic, menos el «Demasiados intentos. Entra con tu teléfono.» del PIN del jefe, que toca un freno en pausa; el de la identidad del PIN del jefe, solo si no cambia nada de ese freno. Solo cambia el texto: se sigue sin dejar entrar, y sale igual exista o no la cuenta; cada falla se provoca en una prueba; (b) sin «Contratos y precios · Pronto» en Personas › Proveedores (hecho). **PR de la hora propia** (`acceso-mensajes-y-fase-2`, fase 2, PR 6 del plan del 250; provisionales 1500–1519): en construcción sobre `base/f2-zona` (PR 259); se une después de él. El mensaje del QR de Quirófano lo lleva el Project Manager.
- **Mensajes: construido** en `acceso-mensajes`; falta abrir su PR cuando se una el 262. Si los datos del primer arranque se rechazan (servicio de cuentas o base), el texto es el de siempre, sin decir la causa; si falló el sistema, solo «Vuelve a intentarlo». **Dudas que van en el reporte de ese PR** (sin tocar): `/instalar` y `/recuperar-jefe` siguen diciendo «no está disponible» si falla su lectura previa; la recuperación por correo dice «enviado» si falla su freno; `contextoAcceso` no distingue la caída del servicio de cuentas (lo comparte con Quirófano).
- **Primer paso al retomar:** leer el índice de `mando`. El PR 251 (7342d7f) pasó la revisión de Base: **no se le sube nada más**; el Project Manager lo une en su turno, después de la 1319. Avisarle solo cuando sus pruebas estén en verde. Ya unido, poner al día el PR del cierre.
