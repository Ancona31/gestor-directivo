# Quirófano · actualizado 26-dic-2026

Comprobado leyendo el código de `develop` (a99701e) y con sus pruebas SQL (unas 60, en verde) en una base local con las 405 migraciones. No se abrió la app ni se corrieron sus pruebas unitarias ni e2e. Lo marcado **[doc]** solo lo dicen documentos o la sesión anterior.

## Qué funciona hoy
- **Mi servicio** (`/quirofano`): Semana, Día y Mes de las salas propias, cola de pacientes, préstamos y urgencias. Lo ven jefe, médicos de base y residentes; programan jefe y suplente. Tiene versión de teléfono.
- **Mesa de la colegiada** (`/quirofano/colegiada` para jefatura, `/colegiada/tablero` para quien entra por la colegiada): apartar, pedir lugar y llevar la junta.
- **Programación oficial** (`…/oficial`): solo el moderador; libera desde las 14:00, imprime y guarda versiones. La franja «Liberar la de mañana», arriba de Mi servicio y de la Colegiada, lo hace en 2 toques (antes 3 en computadora y 4 en celular).
- **Enlace público del día** (`/dia/[token]`): la oficial liberada, con nombre completo y sin NSS, edad ni diagnóstico. Lo comparte, cambia o apaga un moderador; caduca al terminar el día. Especificación: `quirofano-colegiada-mesa.md` §11.
- **Consulta externa:** pedir (`/quirofano/solicitar`), ver las propias (`/mis-solicitudes`) y concentrado para jefatura (`/solicitudes`).
- **Urgencia** (`/quirofano/urgencia`) y **cierre** (`/quirofano/cierre/[cirugia]`, por QR o a mano): cierra, suspende o cancela, dice quién operó y a dónde va el paciente. Anular un cierre: solo jefe o suplente.
- **Colegiada** (`/colegiada`): pendientes del médico, compromisos de apoyo, ciclo, personas, actas y configuración del moderador.
- **Configuración** (`/configuracion/quirofano/*`): salas y horario, servicios, festivos, colegiada y vigencias. **Público:** programación autorizada (`/programacion/[token]`) y QR (`/q/[token]`).
- **PDF:** hoja del día, hoja quirúrgica, paquete de urgencia, acta con anexos y programación oficial.

## Qué falta o falla
- **El enlace de la programación no se envía solo, pero la pantalla dice que sí** («Se manda solo al cerrar la colegiada», `PanelPersonas.tsx:867`). `envio-enlace.ts:35` no manda nada: espera a Telegram, en pausa. Copiar y compartir a mano sí existen.
- **Funciones viejas por horas aún permitidas en la base:** `fn_programar`, `fn_mover_programacion`, `fn_reprogramar`. Por lectura, aceptarían una hora sin turno. Ninguna pantalla programa con ellas. No quitarlas a ciegas: `fn_reprogramar` llama a `fn_programar`.
- **Sin pantalla:** anotar a mano una suspendida de otro servicio (`fn_anotar_suspendida`), cambiar las horas de «sin cierre» (6 de fábrica) y corregir un solo dato de un cierre (hoy se anula y se cierra otra vez).
- **No se ven en el calendario [doc]:** suspendidas o canceladas sin turno; en computadora y plegable, tampoco las de un turno ya cerrado.
- **Menores [doc]:** si no se puede comprobar el acceso, la sección del enlace en Configuración desaparece sin explicación; entrar a Mes desde Semana hace 6 o 7 viajes (meta: 4); el Mes de la colegiada en teléfono no dice la ocupación por turno.
- **Configuración puede perder un cambio** hecho justo antes de que conecte su aviso en vivo (`_configuracion/en-vivo.ts`): al conectarse no vuelve a leer, a diferencia de las demás pantallas.
- **Nunca probado [doc]:** iPhone o Android real, Safari, impresión en papel, un acta antigua real y tiempos medidos en pruebas.
- **Documentos atrasados:** `quirofano.md` (orden de subida, etapas 1 y 3), `quirofano-servicio.md` §2, §5 y §6, `quirofano-colegiada.md` §3, §5.1 y §6 (hoy manda `quirofano-colegiada-mesa.md`). El código cita `mesa-decisiones`, `miservicio-decisiones` y `miservicio-plan`, que no están en el repositorio.

## Hora fija (para Base, fase 2)
Buscado en todo `src/` y en las 1,687 funciones vigentes de la base local. Ni un `"America/Merida"` ni `-06:00` a mano en las carpetas de Quirófano. `M` = `src/componentes/quirofano/mesa`, `P` = `src/app/(personal)`, `D` = `src/lib/dominio`.
- **Hoy de Mérida (`fechaMerida`):** `M/compromisos/HojaCompromiso.tsx:53`; `M/junta/AltaEnJunta.tsx:318`.
- **Ayudante sin pasarle la zona, cae en Mérida:** `M/autorizar/BandejaPorAutorizar.tsx:152`; `M/junta/HojaPresentes.tsx:170,205`; `M/telefono/FichaTelefono.tsx:121,122`.
- **Día en UTC:** `M/junta/AltaEnJunta.tsx:339,340` (falla hoy también en Mérida: un código que vence después de las 18:00 sale con el día siguiente); `src/lib/datos/quirofano/mesa/oficial.ts:149` (efecto mínimo).
- **Solo si la zona llega vacía:** hora del aparato o UTC en `P/quirofano/_solicitudes/Concentrado.tsx:104,116,120`, `_urgencias/FormularioUrgencia.tsx:102,759`, `_externa/MisSolicitudes.tsx:79`, `M/Mesa.tsx:217`, `D/quirofano/tablero/adaptador.ts:195`; Mérida en `servidor/quirofano/impresos.ts:80-88` y `datos/quirofano/mi-servicio/carga.ts:268`.
- **De Acceso o comunes, en pantallas de la colegiada:** `src/lib/acceso/{colegiada.ts:139-152,accesos-jefatura.ts:110-171,mensaje-codigo.ts:54}`; `D/tablero.ts:490-505`; `P/_acceso/{HojaCodigos.tsx:61,85,98; AgregarYEnviar.tsx:97; MandarCodigo.tsx:271; VigiladorSesion.tsx:179}`; `D/fechas.ts:69`. Se ven en `P/colegiada/{VistaColegiada,Moderadores,Moderacion}.tsx`. `src/componentes/calendario` está en Mérida, pero solo lo usa la muestra.
- **Base, propia:** `app.colegiada_cirugia_corta` (1121) toma el año en UTC; solo falla unas horas el 31 de diciembre.
- **Base, compartidas que le llegan:** `lab_dias_restantes` y `vigencia_labs_de` (deciden «listo para programar» en la cola, la mesa y Mi servicio: basta corregir esas dos), `insertar_archivo` (carpeta del archivo) y `fn_preparar_cirugia`. No está en la lista de Piso: el check `incapacidades_check1`.
- **Unidad nueva:** `app.primer_arranque` no pone zona y nace en Mérida; no se halló pantalla para cambiarla. Las funciones que sí leen la zona caen en Mérida (`zona_horaria_de_fabrica`) si no hallan la unidad.
- **Tareas:** ninguna de Quirófano tiene hora fija. Los horarios se leyeron de las migraciones, no de una base viva.

## Archivos y tablas que son suyos
- **Pantallas** (`src/app`): `(personal)/{quirofano,colegiada,configuracion/quirofano}`, `(publico)/{programacion,dia,q}`, `api/quirofano`. Componentes: `src/componentes/quirofano`.
- **Lógica** (`src/lib`): `{dominio,datos,servidor}/quirofano`, `datos/colegiada`, `servidor/privilegiado/{enlace-colegiada,enlace-del-dia,logos-colegiada,foto-acta}.ts`, `en-vivo/filtro-quirofano.ts`, `pdf/plantillas/quirofano`.
- **Tablas** (confirmar con Base): `cirugias` (compartida con Piso), `cirugias_otros_servicios`, `cirugia_*`, `solicitudes_externa`, `programaciones_quirofano`, `programacion_cambios`, `cola_orden`, `publicaciones_dia`, `impresos_quirofano`, `quirofano_*`, `salas`, `sala_*`, `servicios_hospital`, `festivos`, `cat_cie9`, `colegiada_*`, `mesa_*`, `privado.oficial_enlaces`. `colegiada_miembros` y `moderadores_colegiada` nacen en Acceso.
- **Tareas:** `colegiada_al_dia` (cada minuto) y `quirofano_sin_cierre` (cada 15). **Migraciones:** 1317 a 1320 apartadas para Quirófano; usada, 1317.
- **Pruebas:** SQL desde la 850 y `concurrencia_*.sh`; e2e `quirofano-*`, `mesa-*`, `mi-servicio-*`.

## Reglas que no se ven en el código y por qué
- **Sala propia = la que atiende a un solo servicio.** Las demás son de la colegiada.
- **Nadie publica a mano:** liberar la oficial publica el día. Un cambio de cama o de anestesiólogo no pide versión nueva.
- **Código y complemento van aparte:** el código da la estadística; las columnas `*_texto` guardan el complemento.
- **La causa decide el regreso:** del paciente o del protocolo, vuelve detenida; del hospital o del material, vuelve lista; la cancelada no vuelve (11-dic).
- **Sangrado, tipo de herida y quién operó nunca se precargan.** Un problema con el ingreso no impide cerrar. El festivo pregunta, no bloquea.
- **Un anfitrión por hospital:** en las tablas de la unidad, `servicio_id` es el del anfitrión, no el de quien opera.

## Trampas conocidas
- La cuenta de un turno vive en `app.mesa_horas`; varias reglas de `dominio/quirofano/{mesa,mi-servicio}` la repiten en TypeScript (`cadena`, `lleno`, `suma`, `permisos`, `prestamos`) y deben coincidir. Los casos de prueba también están repetidos.
- Respuesta perdida no es «no se guardó»: se relee antes de avisar. Mi servicio y la mesa oyen dos canales; dos `router.refresh()` juntos recargan la página, por eso existe `releerPantalla` **[doc]**.
- Sin fila en `publicaciones_dia` no significa «sin liberar»: usar `porLiberar` **[doc]**.
- Pruebas que a veces fallan sin causa hallada **[doc]**: `quirofano-en-vivo-dos-canales:67`, `mesa-telefono` («médico: entra directo»), `mesa-arrastre:392`, `mesa-prestamos-junta:199`. Con causa hallada: ver el relevo. Las e2e se saltan sin Supabase local: en verde pueden no haber corrido.

## Qué usa de otros módulos y qué usan de él
- **Usa:** de Piso, el marco, el ingreso, la espera de cama y la salida del operado; de Material, el pedido; de Acceso, códigos, PIN y personas. **Lo usan:** Piso (ingreso, programar, ficha, pase), el tablero de Jefatura y la configuración de personas.

## RELEVO 26-dic-2026
- **Pedido en curso y en qué paso va:** 2026-12-26-7, el enlace público del día: construido y probado, en revisión del Project Manager. La franja (2026-12-26-6) es el PR 243.
- **Rama y PR, y qué falta subir:** `qx-enlace-del-dia`, que ya trae la franja (`qx-franja-liberar`). Nada sin subir. La migración 1317 es provisional: el número final lo da el Project Manager al unir. Otras ramas fuera de `develop`: `quirofano` (no borrarla: tiene decisiones de Ángel, abajo), `qx-maqueta-ingreso` y `etapa45-base`, `q4a`, `q4b`, `q4c` y `q5a` (11-dic, parecen superadas; no se compararon a fondo).
- **Decisiones que no están en `develop`:** las del 12 al 17-dic, con las palabras de Ángel, solo están en la rama `quirofano`, `docs/especificacion/quirofano.md`: «Piso no tiene nada que ver con el cierre quirúrgico»; un QR por cirugía («Quisiera que fuera uno por evento»); material al programar («no me debe bloquear»); si se anula el ingreso de urgencia, «la cirugía se quita también». Del 23 y 24-dic **[doc]**: el Mes de la colegiada cuenta «Igual que la semana»; motivos para anular un cierre («Paciente equivocado», «Datos mal capturados», «No se operó»), aceptados con «Sí, súbelas»; solicitudes cerradas de los últimos 3 meses con «Ver más» (relatado por otra sesión, no literal).
- **Lo que se intentó y no sirvió:** subir archivos antes de enviar la solicitud externa dejaría documentos sin solicitud **[doc]**. Dejar la franja mientras se coloca una cirugía por toques en el celular tapaba el último espacio: ahí se quita.
- **Preguntas abiertas, se espera a Ángel (las lleva el Project Manager):** (1) lo que la sesión anterior decidió por él y no contestó: al prestar un espacio, la cirugía posterior se recorre; con un solo espacio prestado nadie toma el turno completo, salvo que la sala ofrezca sus huecos; solo quien mandó la solicitud externa actualiza un estudio vencido, ni el jefe. (2) Suspender por falta de material, ¿deja «Espera material»? Hoy vuelve lista. (3) Los supuestos de `quirofano-mi-servicio.md` §6 y `quirofano-colegiada-mesa.md` §10.
- **Pruebas inestables por corregir** (repetidas en `develop`; las corrige la siguiente sesión):
  - `mesa-arrastre:496`: es la prueba; al cerrar queda una petición interceptada en vuelo. Terminar con `page.unrouteAll({ behavior: "ignoreErrors" })`.
  - `mi-servicio-bloques:170`: es la prueba (por lectura, sin confirmar en captura); toca la cirugía mientras se guarda. Esperar a que ya no tenga `data-ms-guardando`.
  - `mesa-configuracion:203`: es la app; Configuración pierde un cambio hecho justo antes de que conecte su aviso. En `_configuracion/en-vivo.ts`, volver a leer al conectarse, como las demás pantallas.
- **Primer paso de la siguiente sesión:** ver si los dos PR ya se unieron y esperar pedido. La sesión anterior ya no toma otro: el Project Manager propone el cambio. Candidatos: el texto del enlace semanal que dice que se manda solo, las tres pruebas inestables y llevar a `develop` las decisiones de la rama `quirofano`.
