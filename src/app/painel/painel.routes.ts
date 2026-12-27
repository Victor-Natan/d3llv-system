import { Routes } from '@angular/router';

export const PAINEL_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./lista-pedidos/lista-pedidos').then((m) => m.ListaPedidos),
  },
  {
    path: 'pedidos/:id',
    loadComponent: () =>
      import('./detalhe-pedido/detalhe-pedido').then((m) => m.DetalhePedido),
  },
  {
    path: 'conteudo',
    loadComponent: () => import('./conteudo/conteudo').then((m) => m.Conteudo),
  },
  {
    path: 'estoque',
    loadComponent: () =>
      import('../estoque/lista-estoque/lista-estoque').then(
        (m) => m.ListaEstoque,
      ),
  },
  {
    path: 'custos',
    loadComponent: () =>
      import('../estoque/calculo-custo/calculo-custo').then(
        (m) => m.CalculoCusto,
      ),
  },
];
