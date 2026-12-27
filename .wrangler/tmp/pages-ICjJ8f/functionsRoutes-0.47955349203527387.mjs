import { onRequestPost as __api_pedidos_ts_onRequestPost } from "C:\\Users\\victo\\OneDrive\\Área de Trabalho\\Victor Programação\\Projetos\\D3llv\\functions\\api\\pedidos.ts"

export const routes = [
    {
      routePath: "/api/pedidos",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_pedidos_ts_onRequestPost],
    },
  ]