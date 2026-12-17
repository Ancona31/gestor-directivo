# E4D · Concentrado de solicitudes de cirugía

Rama `e4d-concentrado-solicitudes` (desde `origin/etapa4`). Maqueta aprobada:
`docs/maquetas/quirofano-solicitudes-concentrado.html` (incluida).

## Qué quedó
- **Pantalla** `/quirofano/solicitudes` («Solicitudes», solo jefe y suplente; quien no es jefatura
  vuelve a «Mi servicio»). Tabla con Paciente, Estado, Médico que solicita, Solicitada · espera
  (semáforo), Incapacidad (RT/EG, roja si prolongada), Diagnóstico CIE-10, Cirugía CIE-9, Protocolo
  (Lab/VPO/VPA con las vigencias del servicio; «vence antes» de la cirugía programada) y Material ·
  sangre. Filtros: médico (chips con conteo, «Mis solicitudes» primero), estado, patología (selector
  con búsqueda y grupos de tres caracteres CIE-10), RT, EG, vigencia por vencer; orden; buscador;
  resumen. La tabla se desplaza por dentro (encabezado y Paciente fijos), la página no; barras solo al
  desplazar. Teléfono: tarjetas, filtros en una hoja, etiquetas del filtro activo.
- **Detalle** (panel a la derecha; hoja desde abajo en el teléfono): estado, solicitante, espera,
  incapacidad, diagnóstico y cirugía con el complemento del médico, protocolo, material y sangre,
  archivos (mecanismo de Q2B), historial. Acciones: «Programar»/«Reprogramar», «Ver en el tablero»,
  «Quitar de la cola» con motivo (fijos de la maqueta + «Otro»).
- **Lectura nueva** `app.solicitudes_del_servicio(p_desde date default null, p_hasta date default
  null)` (0995): todas las solicitudes del servicio con su estado final derivado (`en_cola`,
  `programada`, `suspendida`, `operada`, `retirada`, `cancelada`) y `cerrada_por` (`medico`,
  `jefatura`, `quirofano`), médico y cirujano, fechas (solicitada, programada, de la cirugía, operada,
  suspendida, cerrada), espera y semáforo, incapacidad, CIE-10 con su categoría, CIE-9, vencimientos,
  material, sangre e historial. Rango por día de envío para paginar si crece.
- **`?programar=`** ahora toma también una cirugía de consulta externa en cola o suspendida (busca el
  id en Piso, Consulta externa y Suspendidas, y abre esa pestaña).
- **`app.fn_retirar_externa`** (0995): la jefatura también quita de la cola una suspendida.

## Diferencias con la maqueta
- Semáforo de espera: el del servicio (`app.semaforo_espera` con el umbral configurado; rojo desde
  umbral − 2, naranja desde 60 %), igual que la cola del tablero, no 15/20 fijos.
- Sin «Deshacer» al quitar de la cola: el retiro no se deshace en la base (0891).
- «Mis solicitudes» sigue en la barra del jefe (cambio mínimo en `bloques.ts`).

## Verificación
lint, tipos, formato, build, `npm run pruebas` (219 archivos, 2342 pruebas), `verificar`; e2e propio
(8/8), `encabezados-sin-colisiones` (6/6), `quirofano-programar-desde-censo` (1/1); SQL 995, 891,
890, 940 y 999 sueltas en verde. `bd:todo` completo no terminó: el disco de la máquina se llenó
(«No space left on device»), no por el cambio.
