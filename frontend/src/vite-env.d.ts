/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** The same build that react-plotly.js loads. Its types are those of the package. */
declare module "plotly.js/dist/plotly" {
  import Plotly from "plotly.js";
  export default Plotly;
}
