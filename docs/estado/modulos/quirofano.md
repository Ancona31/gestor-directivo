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
- **Tareas:** `colegiada_al_dia` (cada minuto) y `quirofano_sin_cierre` (cada 15). **Última migración:** 1334, de Quirófano. El número siguiente lo da el Project Manager al unir.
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
- **Pedido en curso y en qué paso va:** 2026-12-26-7, el enlace público del día: PR 244, con lo que pidió la revisión de Rendimiento. La franja (2026-12-26-6) ya se unió (PR 243).
- **Rama y PR, y qué falta subir:** `qx-enlace-del-dia`, PR 244. Nada sin subir. Cuando entre el PR 234 debe pasar `verificar:guardados`: la función nueva ya lleva su «guardado: …». Otras ramas fuera de `develop`: `quirofano` (no borrarla: tiene decisiones de Ángel, abajo), `qx-maqueta-ingreso` y `etapa45-base`, `q4a`, `q4b`, `q4c` y `q5a` (11-dic, parecen superadas; no se compararon a fondo).
- **Decisiones que no están en `develop`:** las del 12 al 17-dic, con las palabras de Ángel, solo están en la rama `quirofano`, `docs/especificacion/quirofano.md`: «Piso no tiene nada que ver con el cierre quirúrgico»; un QR por cirugía («Quisiera que fuera uno por evento»); material al programar («no me debe bloquear»); si se anula el ingreso de urgencia, «la cirugía se quita también». Del 23 y 24-dic **[doc]**: el Mes de la colegiada cuenta «Igual que la semana»; motivos para anular un cierre («Paciente equivocado», «Datos mal capturados», «No se operó»), aceptados con «Sí, súbelas»; solicitudes cerradas de los últimos 3 meses con «Ver más» (relatado por otra sesión, no literal).
- **Lo que se intentó y no sirvió:** subir archivos antes de enviar la solicitud externa dejaría documentos sin solicitud **[doc]**. Dejar la franja mientras se coloca una cirugía por toques en el celular tapaba el último espacio: ahí se quita.
- **Preguntas abiertas, se espera a Ángel (las lleva el Project Manager):** (1) lo que la sesión anterior decidió por él y no contestó: al prestar un espacio, la cirugía posterior se recorre; con un solo espacio prestado nadie toma el turno completo, salvo que la sala ofrezca sus huecos; solo quien mandó la solicitud externa actualiza un estudio vencido, ni el jefe. (2) Suspender por falta de material, ¿deja «Espera material»? Hoy vuelve lista. (3) Los supuestos de `quirofano-mi-servicio.md` §6 y `quirofano-colegiada-mesa.md` §10.
- **PR abiertos (26-dic). Los une el Project Manager, en este orden: 251, 244, 265, 262, alergias de Piso, 266 de Material y 257; después Ajustes y el 247:**
  - **244** enlace del día, 2f7ff681, migración 1334 (número final). En verde y aprobado por Rendimiento: no subirle nada. Dos menores para el PR de Ajustes, cuando ya tenga el 244 de `develop`: (1) en la ruta `api/quirofano/dia`, las mismas dos cabeceras que el proxy pone a `/dia`; (2) en `adelanto.ts`, si el programa no carga y el enlace está apagado o no hay datos, un texto claro en vez del bloque de espera. Con su prueba.
  - **257** fase 1, primero de 5: ficha, códigos y cola. En verde (93f1f3da); lo revisa Material. Cuando el Project Manager avise que entró el 244, en un solo commit: números finales 1345 a 1347 (hoy 1460 a 1462, sin reemplazar a ciegas) y el choque de `ProgramacionOficial.tsx`. Quien modera con su cuenta guarda como antes, sin comparar, hasta que entre el 265 de Base; hace falta antes de encender.
  - **Ajustes**, segundo de 5: rama `qx-fase1-ajustes` (5592ead9), carpeta `wt-ajustes`, subida sin PR: se abre cuando se una el 257. Horario y reglas (1463), servicios y vigencias (1464), días de sala y festivos (1465) y el mensaje del QR cuando falla la lectura. Terminado y probado. En Festivos la tarjeta aún no dice la hora: pasar la zona cuando se una el 247.
  - **247** Configuración en vivo: Material lo revisó y no pasa. Corregir después de unir 244 y 257, con lo mismo que usa Mi servicio: (1) no borrar un horario a medias, ya resuelto en Ajustes; (2) Colegiada no relee nombres de servicio ni iconos; (3) si la relectura falla, el cambio se pierde; (4) si la comparación falla no se reintenta, ni compara al volver a la pestaña; (5) Servicios relee de más al reconectar; (6) sin cambios, una sola lectura. Mandar el commit a Material. Sus arreglos de `mesa-arrastre` y `mi-servicio-bloques` ya van en el 257.
- **Pedido en curso, 2026-12-26-22 (fase 1):** orden y decisiones en `docs/propuestas/fase-1-quirofano.md`; interruptor apagado; provisionales hasta 1479. Siguen tres PR: Colegiada (piezas 6, 7, 8 y resto de la 12, más el hueco en vivo de su encabezado; la 7 espera a `fn_cambiar_datos_colegiada`, de Acceso), mover y deshacer (9 y 10), y decisiones de una vez con permisos (13 y 14).
- **En marcha:** en Ajustes, un ayudante separa «Dejar…» de la X en todas las tarjetas (Base ya lo unió, PR 258). El tercer PR, Colegiada, lo hace un ayudante en `wt-colegiada`, rama `qx-fase1-colegiada`, encima de Ajustes (1466 a 1468); sube la rama por pieza, sin PR.
- **Decidido por el Project Manager (26-dic):** toda rama se sube en cada punto estable, sin preguntar; abrir el PR espera turno. «Poner el mío» corrige un código ya puesto, tras ver el aviso con su nombre del catálogo; en la mesa, solo el servicio de la cirugía (se lo cuenta a Ángel antes de encender). «Deshacer» regresa a lo que ese guardado reemplazó, en su mismo lugar, y no se ofrece si ya estaba igual; se prueba con dos personas. A las 20 funciones sin pantalla se les quita el permiso, sin borrarlas. «Dejar…» aparte de la X lo agrega Base.
- **Piezas para reutilizar en la fase 1:** `useChoque.tsx`, `dominio/quirofano/choque*.ts`, `app.quirofano_{con_regla,protegido,repetido,listo}` (1460; no llamar directo a las de Base), `supabase/tests/lib/quirofano_dos_personas.sql` y `e2e/apoyo/dos-personas.ts`. Cada pieza prueba también a quien modera sin ser jefe.
- **Revisiones hechas a Piso:** 241, 248 y 263 pasan. Esperan a Ángel: dos cirugías del mismo paciente en una guardia, la urgencia nunca ligada y el operado que no se interna.
- **Por hacer cuando avisen:** revisar el PR 266 de Material, con un ayudante y formato REVISIÓN.
- **Trampas:** el CI ordena textos en en_US y la base local en C: usar `collate "C"` si el orden se ve o se compara, y probar también en la imagen `postgres:16`. La base de Docker la comparten mis ramas y tiene migraciones aplicadas a mano, algunas viejas: comprobar 999 y tipos en una base limpia del Postgres del sistema (5432, `BD_LOCAL`). Al cambiar un número de migración no reemplazar a ciegas: también aparece en NSS ficticios. Tras unir `develop`, buscar marcas de choque también en los `.sh`. Al medir la página pública, tomar el tiempo dentro de ella: `waitFor` de Playwright suma hasta medio segundo.
- **Cómo se trabaja:** lo pesado, con ayudantes que reportan en 15 renglones o menos y se comprueban en el código; al Project Manager solo se le escribe al terminar en verde, al detenerse o por una decisión. Este relevo se actualiza en la rama `qx-relevo` y se lleva a `develop` en el siguiente PR.
- **Primer paso al retomar:** ver el CI de 244 y 257 y el reporte del ayudante de Colegiada. Después de la fase 1: el texto del enlace semanal que dice que se manda solo y llevar a `develop` las decisiones de la rama `quirofano`.
