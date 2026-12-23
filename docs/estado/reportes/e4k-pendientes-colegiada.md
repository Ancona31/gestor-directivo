# E4K · Cirugías pendientes del médico de la colegiada (17 dic 2026)

Rama `e4k-pendientes-colegiada` desde `origin/develop`, con `e4j-cie9-colegiada` y luego
`origin/develop` (`d68032a8`: 1120 y «sugerencias en dos pasos») fusionadas. Maqueta aceptada por
Ángel el 17-dic («Mis cirugías, colegiada»). Stack propio `argus-e4k` (57510/57511), base simple
`gestor_e4k`.

## Base de datos · `1121_colegiada_pendientes.sql` (1122–1125 sin usar)

- `colegiada_pendientes`: unidad + anfitrión (`servicio_id`) + `servicio_hospital_id` dueño, quién
  la anotó, el formulario corto, `estado` (pendiente / programada / quitada), `programacion_id`,
  `solicitud_id`; llaves compuestas a servicios, servicios del hospital, programación y solicitud;
  únicos con unidad; RLS activa y forzada, sin grant (todo por funciones), auditada, en vivo y en la
  huella (`app.quirofano_version` recreada con la tabla).
- `app.colegiada_cirugia_corta` (misma firma): NSS de exactamente 10 dígitos, agregado con año
  posible y edad calculada del agregado si no llega. Aplica también a `fn_cargar_colegiada` y a la
  solicitud «agregar».
- Funciones (sesión en su primera línea, médico de la colegiada con servicio del hospital):
  `fn_anotar_pendiente`, `fn_editar_pendiente`, `fn_quitar_pendiente`, `fn_restaurar_pendiente`,
  `fn_programar_pendiente` (misma ruta que el formulario corto: `colegiada_cirugia_corta`,
  `colegiada_lugar`, `colegiada_crear_corta`), `fn_solicitar_pendiente` (tras el cierre, por
  `fn_solicitar_cambio`; un disparador marca la pendiente al aprobar o la libera al rechazar),
  `fn_regresar_a_pendientes` (por `fn_cancelar_colegiada`); lecturas `colegiada_mis_pendientes`
  y `colegiada_pendientes_de_todos` (solo moderador).
- Prueba `1121_colegiada_pendientes.sql`: dos unidades, Urología y Cirugía general, moderador,
  asistente, proveedor, kiosko, sin sesión. Guarda 12 y vaciar (`vaciar`) al día.

## Aplicación

- `/colegiada` (solo el bloque de Quirófano de la vista de Acceso): `InicioMedicoColegiada`.
- `/colegiada/anotar` (`?editar=`): `EmbudoPendiente`, tres pasos, `BuscadorCie` de siempre.
- Tablero colegiado: botón «Mis pendientes (n)» y cajón (`CajonPendientes`, mismo `qy-cajon` y el
  mismo `arrastre.ts`), hoja «Programar», «Elegir hueco» en teléfono, «Regresar a mis pendientes» en
  el detalle; el moderador ve «Pendientes» de todos, solo consulta.
- Formulario corto del tablero: NSS de 10 con contador y agregado que calcula la edad.
- Capas: `lib/datos/quirofano/colegiada-pendientes-operaciones.ts` + acciones en
  `lib/servidor/quirofano/colegiada-pendientes.ts`.

## Verificación

lint, tipos, formato, build: sin errores · `npm run pruebas`: 243 archivos, 2 526 pruebas ·
`BASE_REF=origin/develop npm run verificar`: en verde · `BD_LOCAL=gestor_e4k npm run bd:todo`:
210 de 210 · `probar-vaciar.sh`: en verde · `tipos:bd` al día · e2e (build): los diez pedidos, 47
pasan, 3 omitidas (capturas) y 1 falla corregida (el embudo se reiniciaba con un refresco); tras
fusionar develop, `quirofano-colegiada-pendientes` y `quirofano-colegiada-tablero`: 10 de 10.

## Diferencias con la maqueta

1. El saludo y «Mi acceso» son las piezas de Acceso sin tocar (saludo centrado; avisos; «Entrar»,
   «Mis equipos», «Bloquear» debajo). La fila «Mi acceso» de la columna derecha lleva a ellas.
2. La barra del tablero es la del tablero colegiado ya aceptado (Hoy, Filtros, Agregar,
   Compromisos, ⋯; «Resaltar mi servicio» está en Filtros); sin la línea de leyenda.
3. Sin «Notas» en el embudo: el formulario corto real no las tiene y no llegarían a la junta.
4. Sangre con «Otro» (5 a 10 paquetes), como el formulario corto real.
5. El cajón no reutiliza el componente `ColaPorProgramar` (sus pestañas Piso/Externa/Suspendidas
   no aplican); sí su cajón, sus estilos y el arrastre.
6. Colores: los del servicio en la paleta del hospital (Urología sale naranja, no turquesa).
