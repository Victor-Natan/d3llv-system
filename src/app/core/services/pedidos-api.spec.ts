import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PedidosApi } from './pedidos-api';

describe('PedidosApi', () => {
  let service: PedidosApi;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PedidosApi);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('sends the order form to the orders endpoint', () => {
    let status: number | undefined;
    service.enviarPedido(new FormData()).subscribe((response) => {
      status = response.status;
    });

    const request = httpTesting.expectOne('/api/pedidos');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toBeInstanceOf(FormData);
    request.flush({ id: 'pedido-teste', status: 'Novo' }, { status: 201, statusText: 'Created' });
    expect(status).toBe(201);
  });
});
