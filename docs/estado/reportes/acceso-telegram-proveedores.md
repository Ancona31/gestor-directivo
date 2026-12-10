# Acceso — Telegram, códigos de 4 y Proveedores (10 dic 2026)

Reporte de las tandas del 10 dic sobre Acceso: códigos por Telegram (base y pantallas, 0816–0817),
códigos de 4 números, Proveedores (base, 0818–0819) y, en esta rama, **las pantallas de Proveedores
en Jefatura, «Entregar códigos a los N que faltan» y la estandarización del acceso** (0820). Rama
local `acceso-proveedores-pantallas` desde `origin/acceso`, sin push. Especificación al día:
`docs/especificacion/acceso.md`; detalle técnico: `docs/propuestas/acceso-plan-tecnico.md` §9.1–§9.5.

## Lo construido en las tandas del 10 dic

| Tanda | Qué quedó |
|---|---|
| Telegram, base (0816) | Códigos atados a la persona (nombre primero), anulados al quinto fallo; teléfono por persona (solo jefatura y moderador, tapado en listas); alta en bloque con teléfono; bitácora de envíos; envío por Telegram Gateway (sin bot, sin reintentos automáticos); sello cifrado para «No le llegó: ver el código». |
| Telegram, pantallas (0817) | Formulario por persona con revisión al escribir, «Revisa antes de enviar», «Enviando…» y resultado (Entregados / Faltan por entregar, compartir, reintentar, hoja de los que faltan); «Mandar código…», «Teléfono», «Código anulado: mándale otro». |
| Códigos de 4 | Alta (7 días) y PIN nuevo (10 min) de 4 números, «0000»; PIN de 6 definitivo. |
| Proveedores, base (0818–0819) | Grupo `proveedor` aislado como la colegiada, `/proveedor` con el hueco de Quirófano, contrato (`referencia`, `empresa`, `app.servicio_proveedor()`), alta, datos y baja solo de jefe o suplente. |
| **Esta rama (0820)** | Proveedores en Jefatura › Accesos (lista, «Agregar proveedores», menú, ficha, «Cambiar datos», baja) y en Dispositivos; «Entregar códigos a los N que faltan»; estandarización. |

## Esta rama

- **Jefatura › Accesos, sección «Proveedores»** (maqueta acceso-telegram.html, 9A) debajo del
  personal, con encabezado «Personal» arriba de los filtros. Mismo renglón que el personal (nombre,
  empresa, insignias debajo del nombre, estado del envío); vacío «Aún no hay proveedores con acceso.»;
  pie «Solo ven su página de solicitudes de material. No ven Piso ni la colegiada.»; «Agregar
  proveedores». No cuentan en «N de M» ni en filtros o búsqueda del personal.
- **«Agregar proveedores»** (9B): campo «Empresa · La misma para toda la lista» con las empresas del
  servicio sugeridas al escribir (sin acentos ni mayúsculas); al elegir o escribir una existente se
  usan su nombre y su referencia de Quirófano. Después, el mismo formulario por persona, revisión
  («3 proveedores de …»), envío y resultado que el personal. Acción `agregarProveedoresYEnviar`.
- **Menú «⋯» y ficha** iguales al personal más «Cambiar datos» (nombre y empresa, «Verá las
  solicitudes de material de esa empresa.»); «Dar de baja» con «Lo que confirmó se conserva.» y
  aviso «Dado de baja.». Sin foto.
- **Jefatura › Dispositivos:** el proveedor con su nombre y «Proveedor · empresa» (0820,
  `app.nombres_de_proveedores_con_equipo`).
- **«Entregar códigos a los N que faltan»** en lugar de «Imprimir códigos para los N»: confirmación
  («Se mandará un código nuevo a N personas; su código anterior deja de servir.»), luego la misma
  hoja de «Enviando códigos…» y resultado («N códigos nuevos», compartir por persona, «Imprimir hoja
  (N)»). Quiénes faltan lo decide el servidor (`entregarCodigosFaltantes`). Sin Telegram configurado,
  no se manda nada y todos quedan en «Faltan por entregar».

## Decisiones tomadas (sin preguntar, anotadas)

1. Los proveedores se modelan en pantalla como `PersonaAcceso` de grupo `proveedor` para reutilizar
   renglón, menú y ficha (nada duplicado). Se muestran solo los activos (como el personal).
2. Mismos estados y tonos que el personal (antes `ESTADOS_PROVEEDOR` tenía otros tonos y no tenía
   «Código anulado»; 0820 lo agrega a `app.proveedores_del_servicio`).
3. Cambiar la empresa a otra existente toma su referencia; a una nueva, la deja sin referencia
   (Quirófano la vuelve a ligar). Sin cambios, no se llama a la base.
4. Las sugerencias de empresa no se cierran al perder el foco (se movían bajo el dedo y el toque se
   perdía); se cierran al elegir una.
5. Las casillas de nombre y empresa dan vuelta (textarea que crece) para que un nombre largo nunca se
   recorte.
6. Iniciales sin tratamiento: «Lic.», «Ing.», «Enf.» y demás ya no cuentan («Lic. Pablo
   Representante Demo» → «PD»; la maqueta dice «PR», la app siempre usa primera y última palabra).
7. Título de la baja del proveedor con el nombre corto («¿Dar de baja a Lic. Pablo Representante?»),
   como la maqueta; el personal conserva el nombre completo.
8. «Entregar códigos» solo para el personal (médicos de base y residentes); proveedores y colegiada
   se atienden desde su renglón.
9. Se retiró `nuevosCodigosAlta` (sin uso).

## Diferencias con la maqueta

- «Cambiar datos» y la ficha viven dentro de la hoja de la persona (como «Teléfono»), con «Guardar» y
  «Cancelar» abajo, no con «‹ Cancelar» arriba.
- En «Cambiar datos» la empresa va en una tarjeta con su casilla (para mostrar debajo las
  sugerencias); los rótulos «NOMBRE» y «EMPRESA» van arriba como en la maqueta.
- Avatares: «PD» en lugar de «PR» (decisión 6).
- La ficha de un proveedor dice «Proveedor · empresa» bajo el avatar; en la lista, solo la empresa
  (como la maqueta).

## Estandarización (regla del jefe: todos entran igual)

Recorridos los flujos de médico de base, residente, colegiada y proveedor: misma dirección del
hospital y `/entrada` (nombre primero, PIN de 6 en casillas, código de 4 con `LARGO_CODIGO`),
misma `/bienvenida`, mismo `/desbloquear` y `/mi-acceso`, mismos textos de la hoja y del mensaje
para compartir.

Corregido:
1. «Mi acceso» decía a la colegiada y al proveedor «Tu PIN… te sirve… en la computadora del piso» (no
   la usan); ahora dice lo mismo que su bienvenida.
2. Proveedores con otros tonos de estado y sin «Código anulado» (ahora iguales al personal).
3. Iniciales con el tratamiento (decisión 6).

Diferencias que quedan, todas aprobadas: cuenta con contraseña (jefe, suplente, moderador); foto
(obligatoria residentes, opcional médicos de base, sin foto colegiada y proveedores); PIN anterior de
4 durante la transición (en su teléfono y, como ya estaba, en la computadora del piso). Consecuencias
de no usar Piso (no variantes de acceso): colegiada y proveedor sin computadora del piso; el proveedor
sin «Tema» (no abre `/tema`).

**Por preguntar a Ángel:** la cuenta del jefe conserva su **PIN de 4** (0597, `jefatura/mi-pin`) para
confirmar en la computadora. No es la entrada de los cuatro grupos revisados, pero choca con «Dejen
todo en 6». No se cambió.

## Verificación (10 dic)

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | al día |
| `npm run pruebas` | 172 archivos, 1816 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | migraciones, frontera, secretos y aislamiento en verde |
| `npm run build` | compila |
| `BD_LOCAL=acceso_fin npm run bd:todo` | todas las baterías SQL (incl. 818, 820 y 999) y guiones de concurrencia en verde |
| `npm run supabase:probar` (base recién reiniciada) | todas en verde |
| `npm run tipos:bd:verificar` | `src/tipos/bd.ts` al día |
| `scripts/probar-vaciar.sh` | en verde |
| e2e nuevas (`acceso-proveedores-jefatura`) | 2 de 2 |
| Capturas (`CAPTURAS_ACCESO=1`) | 20 de 20 (5 de proveedores + 15 de las demás) |
| e2e completa (Chromium, `--trace off`) | 550 pasan, 164 saltadas (capturas sin `CAPTURAS_ACCESO`), 24 fallan: 23 son de WebKit (no instalado aquí) y 1 intermitente (`lector-configurando:46`, tiempo agotado con carga; pasa sola, 3 de 3) |

Capturas (WebP): `docs/especificacion/origen/capturas/acceso-proveedores/` (17 estados × 360/390
claro y oscuro y 1280 claro; la regla de colisiones se revisa en cada una con `e2e/apoyo/colisiones.ts`:
recortes, palabras partidas, palabras encimadas, casillas recortadas y desborde) y las demás de Acceso
regeneradas (`acceso-jefatura`, `acceso-colegiada` ya con códigos de 4; `acceso-mi-acceso`,
`acceso-t2b`, `acceso-telegram`). Se borró `acceso-foto/` (sin spec que la generara ni referencias).

## Para ponerlo en producción

1. `ACCESO_PIMIENTA` en Vercel (producción y preview, distintas).
2. `TELEGRAM_GATEWAY_TOKEN`: cuenta de Telegram Gateway con saldo (0.01 USD por código entregado) y
   consentimiento de cada persona. Sin él, compartir y hoja.
3. Código del hospital de cada unidad en `privado.codigos_hospital`.
4. Fecha real de fin de los enlaces por servicio en `privado.transicion_acceso.enlaces_hasta`.
5. Probar en iPhone/Safari (WebKit no está instalado aquí).

## Riesgos

- El envío sin Telegram configurado no tiene e2e propia (las pruebas siempre corren con el
  simulador); se cubre por el camino de código (`porTelegram` falso y `no_configurado`).
- `entregarCodigosFaltantes` crea los códigos uno por uno (hasta 200) en una sola acción: con
  muchas personas tarda; si una falla, devuelve las que alcanzó y el error.
- Sin WebKit, Safari queda sin probar.
