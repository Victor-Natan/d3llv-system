import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { PedidosApi } from '../../core/services/pedidos-api';
import { FormularioPedido } from './formulario-pedido';

describe('FormularioPedido', () => {
  let component: FormularioPedido;
  let fixture: ComponentFixture<FormularioPedido>;
  let enviarPedido: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    enviarPedido = vi.fn(() =>
      of(new HttpResponse({ status: 201, body: { id: 'pedido-teste', status: 'Novo' as const } })),
    );
    await TestBed.configureTestingModule({
      imports: [FormularioPedido],
      providers: [provideRouter([]), { provide: PedidosApi, useValue: { enviarPedido } }],
    }).compileComponents();

    fixture = TestBed.createComponent(FormularioPedido);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('requires a named single color when that option is selected', () => {
    component.setColor('unica');
    expect(component.form.controls.corUnica.hasError('required')).toBe(true);

    component.form.controls.corUnica.setValue('azul');
    component.form.controls.corUnica.updateValueAndValidity();
    expect(component.form.controls.corUnica.valid).toBe(true);
  });

  it('accepts up to five supported reference photos', () => {
    const photos = Array.from(
      { length: 5 },
      (_, index) => new File(['photo'], `foto-${index}.jpg`, { type: 'image/jpeg' }),
    );
    component.form.controls.fotos.setValue(photos);
    expect(component.form.controls.fotos.valid).toBe(true);

    component.form.controls.fotos.setValue([
      ...photos,
      new File(['extra'], 'extra.jpg', { type: 'image/jpeg' }),
    ]);
    expect(component.form.controls.fotos.hasError('photoCount')).toBe(true);
  });

  it('rejects an image that exceeds five megabytes', () => {
    const oversizedPhoto = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'grande.png', {
      type: 'image/png',
    });
    component.form.controls.fotos.setValue([oversizedPhoto]);
    expect(component.form.controls.fotos.hasError('photoSize')).toBe(true);
  });

  it('sends a valid request and shows confirmation only after the API responds', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const deadline = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

    component.form.patchValue({
      nomeCompleto: 'Ana Maria da Silva',
      contato: 'ana@example.com',
      tipoMedida: 'comprimento',
      medidaCm: 12,
      prazo: deadline,
      consentimento: true,
    });
    component.setColor('unica');
    component.form.controls.corUnica.setValue('azul');
    component.form.controls.fotos.setValue([
      new File(['referencia'], 'referencia.png', { type: 'image/png' }),
    ]);

    await component.submit();

    expect(enviarPedido).toHaveBeenCalledWith(expect.any(FormData));
    expect(component.orderSent).toBe(true);
  });
});
