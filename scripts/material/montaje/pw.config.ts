const arbol = process.env.MONTAJE_ARBOL!;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const base = require(`${arbol}/playwright.config`).default;
export default {
  ...base,
  testDir: `${arbol}/e2e`,
  outputDir: `${process.env.MONTAJE_ESTADO}/salida`,
  webServer: undefined, // la app ya la levantó montar.sh
};
