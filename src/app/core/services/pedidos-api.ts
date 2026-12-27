import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface CreatedOrderResponse {
  id: string;
  status: 'Novo';
}

@Injectable({
  providedIn: 'root',
})
export class PedidosApi {
  private readonly http = inject(HttpClient);

  enviarPedido(dados: FormData): Observable<HttpResponse<CreatedOrderResponse>> {
    return this.http.post<CreatedOrderResponse>('/api/pedidos', dados, {
      observe: 'response',
    });
  }
}
