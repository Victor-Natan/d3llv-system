import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth-guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./site/layout/site-layout').then((m) => m.SiteLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./site/inicio/inicio').then((m) => m.Inicio),
      },
      {
        path: 'portfolio',
        loadComponent: () => import('./site/portfolio/portfolio').then((m) => m.Portfolio),
      },
      {
        path: 'contatos',
        loadComponent: () => import('./site/contatos/contatos').then((m) => m.Contatos),
      },
      {
        path: 'pedido',
        loadComponent: () =>
          import('./pedidos/formulario-pedido/formulario-pedido').then((m) => m.FormularioPedido),
      },
    ],
  },
  {
    path: 'painel/login',
    loadComponent: () => import('./painel/login/login').then((m) => m.Login),
  },
  {
    path: 'painel',
    canMatch: [authGuard],
    loadComponent: () => import('./painel/layout/layout').then((m) => m.Layout),
    loadChildren: () => import('./painel/painel.routes').then((m) => m.PAINEL_ROUTES),
  },
  { path: '**', redirectTo: '' },
];
