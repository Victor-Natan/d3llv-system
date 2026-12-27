import { TestBed } from '@angular/core/testing';
import {
  PartialMatchRouteSnapshot,
  Route,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { authGuard } from './auth-guard';

describe('authGuard', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
    });
  });

  it('redirects panel access to login until authentication is implemented', () => {
    const route: Route = { path: 'painel' };
    const currentSnapshot: PartialMatchRouteSnapshot = {
      routeConfig: route,
      url: [],
      params: {},
      queryParams: {},
      fragment: null,
      data: {},
      outlet: 'primary',
      title: undefined,
      paramMap: convertToParamMap({}),
      queryParamMap: convertToParamMap({}),
    };
    const result = TestBed.runInInjectionContext(() => authGuard(route, [], currentSnapshot));

    expect(result).toEqual(TestBed.inject(Router).parseUrl('/painel/login'));
  });
});
