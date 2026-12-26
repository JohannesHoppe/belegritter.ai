import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'uebersicht',
    title: 'Übersicht',
    loadComponent: () => import('./features/overview/overview').then((m) => m.OverviewPage),
  },
  {
    path: '',
    pathMatch: 'full',
    title: 'Gespräch',
    loadComponent: () => import('./features/chat/chat').then((m) => m.ChatPageView),
  },
  {
    path: 'rueckfragen',
    title: 'Rückfragen',
    loadComponent: () => import('./features/questions/questions').then((m) => m.QuestionsPage),
  },
  {
    path: 'belege',
    title: 'Belege',
    loadComponent: () => import('./features/receipts/receipts').then((m) => m.ReceiptsPage),
  },
  {
    path: 'umsaetze',
    title: 'Umsätze',
    loadComponent: () =>
      import('./features/transactions/transactions').then((m) => m.TransactionsPage),
  },
  {
    path: 'berichte',
    title: 'Berichte',
    loadComponent: () => import('./features/reports/reports').then((m) => m.ReportsPage),
  },
  {
    path: 'regeln',
    title: 'Regeln',
    loadComponent: () => import('./features/rules/rules').then((m) => m.RulesPage),
  },
  {
    path: 'logbuch',
    title: 'Logbuch',
    loadComponent: () => import('./features/log/log').then((m) => m.LogPage),
  },
  { path: '**', redirectTo: '' },
];
