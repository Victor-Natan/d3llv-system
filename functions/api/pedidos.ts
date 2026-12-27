import { createOrderDependencies, getOrderConfig, type OrderEnvironment } from '../_lib/adapters';
import { handleCreateOrder } from '../_lib/pedidos';

interface PagesFunctionContext {
  request: Request;
  env: OrderEnvironment;
}

export async function onRequestPost({ request, env }: PagesFunctionContext): Promise<Response> {
  const config = getOrderConfig(env);
  if (!config) {
    return new Response(
      JSON.stringify({
        error: {
          code: 'service_unavailable',
          message: 'O serviço de pedidos não está configurado.',
        },
      }),
      {
        status: 503,
        headers: {
          'Cache-Control': 'no-store',
          'Content-Type': 'application/json; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
        },
      },
    );
  }

  try {
    return await handleCreateOrder(request, createOrderDependencies(config));
  } catch (error: unknown) {
    console.error(
      JSON.stringify({
        event: 'pedido_api_initialization_failure',
        errorType: error instanceof Error ? error.name : 'UnknownError',
      }),
    );
    return new Response(
      JSON.stringify({
        error: {
          code: 'service_unavailable',
          message: 'Não foi possível iniciar o serviço de pedidos.',
        },
      }),
      {
        status: 503,
        headers: {
          'Cache-Control': 'no-store',
          'Content-Type': 'application/json; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
        },
      },
    );
  }
}
