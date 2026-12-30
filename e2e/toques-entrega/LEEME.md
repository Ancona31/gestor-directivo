# Toques mientras otra persona cambia la lista
Solo para repetir la medición; no se une. Datos ficticios y base local aislada.
- `e2e/racha.spec.ts`: el guion. `PANT=fondo` corre la lista bajada hasta el final (y a 150 px del final), en Pendientes y Censo, teléfono, con toque real.
- `correr.sh nuevo|antes` y `montar.sh`: cómo se armó aquí. Las rutas y los puertos son de mi equipo; cámbialos por los tuyos.
- Variables: `PANT`, `COPIA` (etiqueta) y `RACHA_SALIDA` (archivo de resultados). Ejemplo: `PANT=fondo COPIA=x RACHA_SALIDA=/tmp/f.jsonl npx playwright test racha.spec.ts -g fondo --retries=0`.
- Falla si `completo` o `abrio` trae un paciente distinto de `era`.
