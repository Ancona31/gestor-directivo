# Telegram y correo — origen de cada punto (inventario único)

Abierto el 10 dic 2026 por la sesión de Telegram. Reúne todo lo que la app debe **mandar** o
**contestar** por Telegram o correo, con quién lo decidió, dónde está escrito y si ya está
construido. Marcas: **[Ángel]** lo dijo él · **[Aceptada]** propuesta que aprobó · **[Criterio]**
decisión de un orquestador, sin confirmar · **[No se habló]** · **[En pausa]** · **[Descartado]**.
La especificación final irá en `docs/especificacion/telegram.md`.

## 1. Lo que Ángel quiere (10 dic 2026, al abrir esta sesión)

- [Ángel] «Que Telegram sea el **canal de comunicación global de la aplicación**.»
- [Ángel] Para **familiares de los pacientes** («cuando lleguemos a construir esa parte»): que el bot
  les responda consultando la base, «obviamente con ciertas restricciones».
- [Ángel] Para **los médicos**: preguntarle al bot si ya hay algún paciente programado, por los
  pacientes de piso, qué pacientes están listos, etc. «El bot es como la secretaria virtual.»
- [Ángel] «La API sirve para mandar los mensajes de recuperación, etcétera» (códigos, contraseñas).
- [Ángel] «También vamos a levantar envíos por **correo electrónico**.»
- [Ángel] Una sola sesión lleva todo lo de Telegram y conoce todas las decisiones.

Dos piezas: (1) envíos automáticos de la app a personas y (2) un bot que contesta consultando la
base con permisos.

## 2. Decisiones anteriores (en orden)

| Fecha | Qué | Marca | Dónde |
|---|---|---|---|
| Planeación | Un solo bot para todo (avisos al jefe, aviso de cirugía al paciente, autoconsulta). Vive en un servidor siempre encendido (Railway). La app y el bot se dejan recados en la base. | [Ángel/plan] | `planes/plan-maestro.md` §3.2, §11.5 |
| Planeación | El bot «nunca manda datos clínicos detallados, solo fechas y estados». | [Plan, Parte XI] | `plan-maestro.md` §11.5 |
| Planeación | Pacientes: abren el bot y mandan afiliación + CURP; sin coincidencia, el bot no dice nada. | [Plan, Parte XI] | `plan-maestro.md` §11.5 |
| Planeación | WhatsApp no; Telegram sí. | [Ángel] | `origen/quirurgico.md` §14 |
| 29 nov | Enviar a cada persona su enlace de acceso con un toque. | [Ángel] — **superado**: hoy se entra con nombre y PIN; los enlaces viejos se apagan | `decisiones/2026-11-29-telegram.md`, `especificacion/acceso.md` |
| 29 nov | Avisos globales de la jefatura a dos grupos separados (médicos de base con la secretaria; residentes). Nunca mezclados. | [Ángel] | `decisiones/2026-11-29-telegram.md` |
| 29 nov | La app no muestra ni controla el chat; solo envía y registra. | [Ángel] | ídem |
| 29 nov | Canal con pacientes: ellos escriben primero; el bot «es un agente»; buscar una base ya hecha en vez de empezar de cero. | [Ángel] | ídem |
| 29 nov | «Por Telegram no viaja ningún dato de pacientes; solo qué hay que ver y el enlace.» | [Criterio, por confirmar] — **choca con §1** (ver §5) | ídem |
| 29 nov | Telegram se construye al final, pensado a fondo para todas las ramas. | [Ángel] | ídem |
| 30 nov | Compartir un PDF de un paciente por Telegram: se decide en este módulo; con aviso de privacidad y registro de quién envió qué a quién. | [Ángel] | `decisiones/2026-11-30-salidas-labs-adjuntos.md` |
| 10 dic | Códigos de alta y de PIN nuevo: por el servicio de códigos de Telegram, por acción directa de la jefatura; **sin bot** (dicho tres veces). Compartir a mano y hoja impresa como respaldo. | [Ángel] | `origen/acceso.md` |
| 10 dic | Códigos de 4 números; PIN de 6; todos entran igual. | [Ángel] | ídem |
| 10 dic | Acceso: «sin correo, SMS ni WhatsApp». | [Criterio de Acceso] — **por revisar** con «también correo» de §1 | `especificacion/acceso.md` |

Descartado (no se construye): bot para mandar códigos; automatizar una cuenta personal de Telegram;
aviso automático al paciente por segunda suspensión; avisar al paciente de piso tras una suspensión.

## 3. Inventario de envíos (la app escribe)

| # | Qué se manda | A quién | Medio dicho | Origen | Estado |
|---|---|---|---|---|---|
| E1 | Código de alta (4 números, 7 días) | Personal, colegiada, proveedores | Servicio de códigos de Telegram | [Ángel] `origen/acceso.md` | **Construido por Acceso** (0816–0820); falta la cuenta con saldo |
| E2 | Código de PIN nuevo (10 min) | Ídem | Ídem | [Ángel] ídem | **Construido por Acceso** |
| E3 | Avisos de acceso: equipo nuevo, PIN restablecido, PIN apagado, código anulado | Jefe y afectado | Hoy dentro de la app | [Aceptada] `acceso.md` §avisos; `decisiones/2026-11-30-acceso.md` | En la app sí; por Telegram no |
| E4 | Aviso al jefe: ráfaga de cambios; egreso por alta | Jefe | Dentro de la app; Telegram después | [Ángel] `decisiones/2026-11-30-acceso.md` | En la app; por Telegram no |
| E5 | Pendiente prioritario del jefe y su realerta, **sin datos clínicos** | Guardia de hoy | Telegram | [Criterio] `especificacion/pendientera-inteligente.md` | No |
| E6 | Avisos tipo Spinus (incapacidad cerca de 90 días, vacaciones la próxima quincena, etc.) | Jefe | App y Telegram | [Ángel] `origen/administrativo.md` §3 | No (bloque administrativo) |
| E7 | Recordatorio de cirugías sin cierre | Médicos | Telegram | [Plan] §11.5 | Plantilla en la cola; sin uso |
| E8 | Avisos globales de la jefatura | Grupo de base y grupo de residentes | Telegram (grupos) | [Ángel] 29 nov | No |
| E9 | Enlace público semanal de la colegiada, al cerrar la junta | Personas del directorio, cada una con correo, Telegram, ambos o ninguno | Correo o Telegram | [Ángel] `origen/colegiada.md` §12 (rama `quirofano`) | Directorio en Quirófano; envío no |
| E10 | Aviso a servicios afectados por un cambio posterior al cierre | Servicios de la colegiada | No se dijo el medio | [Aceptada] `origen/colegiada.md` | No |
| E11 | Aviso al moderador si no cierra la colegiada | Moderador | No se dijo | [Aceptada] ídem | No |
| E12 | Proveedor: solicitudes de material (solo cirugías a un mes o menos) y reconfirmar si cambia la fecha | Proveedor | Antes «correo con enlace»; hoy entra con nombre y PIN | [Ángel] `origen/proveedor-de-material.md` | Página en Quirófano; aviso no. **Medio por decidir** |
| E13 | «Sin existencia» del proveedor | Jefe | No se dijo | [Aceptada] ídem | No |
| E14 | Aviso al paciente de su cirugía, con ayuno y qué suspender | Paciente | Telegram o correo | [Aceptada] `origen/quirurgico.md` §14 | Plantilla en la cola; sin uso. Texto y anticipación [No se habló] |
| E15 | Suspensión a pacientes de consulta externa, «con una razón leve» | Paciente de externa | Telegram o correo | **[En pausa]** por Ángel | No se construye ni se propone |
| E16 | Compartir un PDF de un paciente | Cualquier usuario de Telegram | Telegram | [Ángel] 30 nov, «se decide en este módulo» | No |

## 4. Inventario de consultas (la app contesta)

| # | Quién pregunta | Qué | Origen | Estado |
|---|---|---|---|---|
| C1 | Médicos y residentes | ¿Ya hay paciente programado? ¿Cuáles de piso están listos? | [Ángel] 10 dic | No |
| C2 | Familiares | Estado de su paciente «con ciertas restricciones». Cirugía suspendida: **sin motivo**, «acuda con su médico tratante»; programada: fecha tentativa «sujeta a cambios» | [Ángel] 10 dic; [Decidido 28 nov] `especificacion/quirurgico.md` | No (depende del bloque administrativo) |
| C3 | Pacientes | Llegar a la jefatura (quejas, turnos agotados) | [Ángel] `origen/administrativo.md`, 29 nov | No |

## 5. Choques entre fuentes (se le preguntan a Ángel)

1. **Datos de pacientes por el chat.** El 29 nov quedó propuesto «ningún dato de pacientes»; el plan
   dice «solo fechas y estados»; el 10 dic pide que el bot diga qué pacientes están programados o
   listos. Hay que fijar qué puede decir y cómo nombra al paciente.
2. **Correo en Acceso.** Acceso quedó «sin correo»; el 10 dic dijo «también correo». ¿El correo es
   solo para avisos o también para códigos?
3. **El servicio de códigos solo manda números.** No puede mandar avisos, enlaces ni texto. Todo lo
   demás por Telegram necesita el bot, y la persona debe abrirlo una vez. «Sin bot» vale para los
   códigos; el resto sí lo usa.
4. **Familiares:** el plan dice afiliación + CURP; el encargo de esta sesión habla de un vínculo
   dado en el hospital. Se decide cuando llegue esa etapa.
5. **Proveedor:** correo con enlace (planeación) contra nombre y PIN (10 dic). El acceso ya está
   decidido; falta por dónde le llega el aviso.

## 6. Lo que ya está construido

- **Cola de envíos y avisos internos** (migraciones 0010–0011, en `develop`): avisos dentro de la
  app, cola de mensajes con textos de catálogo cerrado (sin texto libre), reintentos, sin
  duplicados, vínculo de chat del personal por invitación de un solo uso, registro de entrantes sin
  guardar el texto. Hoy ningún módulo la usa.
- **Proceso que atiende al bot y manda correo** (`worker/`): probado solo en simulado, sin
  desplegar. Pensado para Railway; escucha a Telegram sin dirección pública; correo por Resend.
- **Códigos por el servicio de códigos de Telegram** (Acceso, 0816–0820, rama `acceso`): teléfono
  por persona, envío directo desde la app (fuera de la cola), bitácora, compartir a mano, hoja.
  Falta la cuenta con saldo y su clave en el servidor.
- No hay bot creado, ni dominio de correo, ni nada desplegado.
