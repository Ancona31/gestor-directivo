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
- **Migraciones:** 0800–0827, 1003, 1004, 1101 y 1324 (antes, 0004, 0080–0083, 0597 y 0603). **Pruebas:** SQL `*acceso*`; e2e `acceso-*`, `configuracion-personas`, `pin-del-jefe`, `primer-arranque`.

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
- **Pedidos en curso y en qué paso van:** 2026-12-25-3 (los datos de un jefe los cambia un titular; PR 231, migración final 1310) y 2026-12-25-4 (el código de Telegram de un jefe titular lo genera un titular; PR 232, migración final 1311). El Project Manager ya revisó los dos y cumplen. No se unen hasta que él avise.
- **Qué falta, solo con su aviso** (después de los PR 233 y 234 de Base y del arreglo de Quirófano): traer `develop` a cada rama con unión normal; cambiar 1324 por 1310 y 1325 por 1311 en el nombre de la migración y de la prueba, en sus comentarios, sus ids de prueba y los documentos; correr también `verificar:guardados`, que llega con el 234 (se explica en `docs/estado/modulos/base.md`); subir todo en un solo envío por PR y reportar en verde. Los une el Project Manager.
- **Rama y PR:** `acceso-datos-de-jefe` (231) y `acceso-telegram-de-jefe` (232), independientes entre sí. Este relevo va en el 231.
- **Por qué están en rojo:** solo por `e2e/mesa-telefono.spec.ts:648`, de Quirófano. Falla desde el viernes a las 14:00 hasta que termina el domingo, porque no cuenta con el aviso de liberar el lunes. Lo arregla Quirófano; repetir la corrida no sirve.
- **Decisiones que no están escritas en otro lado:** «Sí, lo del catálogo de procedimientos lo decidí yo» (17-dic: la colegiada puede leerlo); «Si está bien» (17-dic: «Mi acceso» en una sola fila). Las demás, en `docs/especificacion/origen/acceso.md` y en `docs/mando/DECISIONES.md`.
- **Cómo se trabaja** (Ángel, 26-dic): construir, buscar, probar y leer archivos largos lo hacen ayudantes que regresan 15 renglones o menos; lo decidido se anota al momento aquí. Al Project Manager se le escribe solo al terminar en verde, al detenerse o si hace falta una decisión.
- **Lo que se intentó y no sirvió:** códigos de 8 números (Ángel los rechazó); la sexta ronda de auditoría quedó a medias y sin uso.
- **Preguntas abiertas, se espera a Ángel (las lleva el Project Manager; ninguna urge):** (1) ¿el no autorizado sigue a la vista 30 días en la bandeja?; (2) ¿el jefe que también modera ve en su bandeja las solicitudes de otros servicios, o solo en la colegiada, como hoy?; (3) ¿el registro de la colegiada pide el cargo? Hoy no. Hay además puntos reservados que lleva el PM; no se escriben aquí.
- **Esta misma sesión sigue hasta terminar la aplicación** (Ángel, 26-dic: «cada sesion debe preparar su relevo y hacerse auto limpieza»). Al resumirse la conversación: releer el índice de `mando`, este archivo y el pedido, y seguir.
- **Primer paso al retomar:** esperar el aviso del Project Manager y seguir «Qué falta».
