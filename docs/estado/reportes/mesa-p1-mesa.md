# Mesa de la colegiada · P1 Mesa (19-dic-2026)

Rama `mesa-p1` (desde `mesa-colegiada`, P0). Sin SQL nuevo.

## Qué quedó
- La mesa para el moderador (proyección) y el jefe en PC en `/quirofano/colegiada` y `/colegiada/tablero`
  (reemplaza al tablero viejo; sus archivos se retiran en P6): Semana (por defecto), Día, Mes, Todos y el
  hueco de Compromisos (P3). Rejilla por renglones (salas × días × turnos), chip sólido con icono y siglas,
  «+» verde, aro de apartado / punteado de propuesto / rayado de por autorizar / candado, marcas de esquina
  (aviso naranja, P, hora fija), encabezados y salas fijos y desplazamiento propio.
- Apartar tocando «+» (un paso, qué cabe, «Falta: …», turno completo, extra, «− / +» de 15 min en Argus),
  tomar de la cola → resaltar → colocar, mover, liberar, tiempo de sala, regla de la suma (jefe bloqueado;
  moderador confirma «Terminaría a las HH:MM»), «Pedir este lugar», Me piden, propuestas (aceptar / prefiero
  otro), desacuerdo y «ya no está lista» (se queda / cambiar por otra / liberar).
- Orden del día del moderador: pasos 1–5 en la barra; 2 «Lo apartado» + Equilibrio y 3 «Acomodo» (servicio
  en turno, «Proponer espacios» → borrador → «Enviar al jefe»). Auto-presente al abrir en la junta.
- Enganches para P2–P5 en `mesa-plan.md` («CAMBIOS AL CONTRATO · P1»).

## Verificación
lint, tipos, formato, `npm run pruebas` (272 archivos), build, `verificar` y `e2e/mesa-colegiada.spec.ts`
(4 pruebas, dos pasadas en verde; sin desborde a 1280 y 1920, claro y oscuro).
