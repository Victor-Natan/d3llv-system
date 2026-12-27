import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { PedidosApi } from '../../core/services/pedidos-api';
import { RouterLink } from '@angular/router';

type TipoCor = 'colorido' | 'unica' | '';
type TipoMedida = 'comprimento' | 'altura' | '';

interface PedidoFormControls {
  nomeCompleto: FormControl<string>;
  contato: FormControl<string>;
  cor: FormControl<TipoCor>;
  corUnica: FormControl<string>;
  tipoMedida: FormControl<TipoMedida>;
  medidaCm: FormControl<number | null>;
  fotos: FormControl<File[]>;
  descricao: FormControl<string>;
  prazo: FormControl<string>;
  consentimento: FormControl<boolean>;
  website: FormControl<string>;
}

const maxPhotoBytes = 5 * 1024 * 1024;
const allowedPhotoTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

function readApiErrorMessage(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null || !('error' in payload)) {
    return null;
  }

  const apiError = payload.error;
  if (
    typeof apiError !== 'object' ||
    apiError === null ||
    !('message' in apiError) ||
    typeof apiError.message !== 'string'
  ) {
    return null;
  }

  return apiError.message;
}

function fullNameValidator(control: AbstractControl<string>): ValidationErrors | null {
  const parts = control.value.trim().split(/\s+/).filter(Boolean);
  return parts.length >= 2 ? null : { fullName: true };
}

function contactValidator(control: AbstractControl<string>): ValidationErrors | null {
  const value = control.value.trim();
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  const isPhone = /^\+?[\d\s().-]+$/.test(value);
  const digits = value.replace(/\D/g, '').length;
  return isEmail || (isPhone && digits >= 10 && digits <= 13) ? null : { contact: true };
}

function uniqueColorValidator(control: AbstractControl<string>): ValidationErrors | null {
  if (control.parent?.get('cor')?.value !== 'unica') {
    return null;
  }

  return control.value.trim() ? null : { required: true };
}

function futureDateValidator(control: AbstractControl<string>): ValidationErrors | null {
  if (!control.value) {
    return null;
  }

  const requestedDate = new Date(`${control.value}T00:00:00`);
  if (Number.isNaN(requestedDate.getTime())) {
    return { date: true };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return requestedDate > today ? null : { futureDate: true };
}

function photosValidator(control: AbstractControl<File[]>): ValidationErrors | null {
  const files = control.value;
  if (files.length < 1 || files.length > 5) {
    return { photoCount: true };
  }

  if (files.some((file) => !allowedPhotoTypes.has(file.type))) {
    return { photoType: true };
  }

  if (files.some((file) => file.size > maxPhotoBytes)) {
    return { photoSize: true };
  }

  return null;
}

@Component({
  imports: [ReactiveFormsModule, RouterLink],
  selector: 'app-formulario-pedido',
  styleUrl: './formulario-pedido.scss',
  templateUrl: './formulario-pedido.html',
})
export class FormularioPedido {
  private readonly pedidosApi = inject(PedidosApi);

  readonly today = this.localDateString();
  readonly form = new FormGroup<PedidoFormControls>({
    nomeCompleto: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, fullNameValidator],
    }),
    contato: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, contactValidator],
    }),
    cor: new FormControl<TipoCor>('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    corUnica: new FormControl('', {
      nonNullable: true,
      validators: [uniqueColorValidator],
    }),
    tipoMedida: new FormControl<TipoMedida>('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    medidaCm: new FormControl<number | null>(null, [Validators.required, Validators.min(0.01)]),
    fotos: new FormControl<File[]>([], {
      nonNullable: true,
      validators: [photosValidator],
    }),
    descricao: new FormControl('', { nonNullable: true }),
    prazo: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, futureDateValidator],
    }),
    consentimento: new FormControl(false, {
      nonNullable: true,
      validators: [Validators.requiredTrue],
    }),
    website: new FormControl('', { nonNullable: true }),
  });

  submitted = false;
  isSubmitting = false;
  orderSent = false;
  submitError = '';

  setColor(color: Exclude<TipoCor, ''>): void {
    this.form.controls.cor.setValue(color);
    this.form.controls.cor.markAsTouched();
    this.form.controls.corUnica.updateValueAndValidity();
  }

  setMeasureType(type: Exclude<TipoMedida, ''>): void {
    this.form.controls.tipoMedida.setValue(type);
    this.form.controls.tipoMedida.markAsTouched();
  }

  setPhotos(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.form.controls.fotos.setValue(Array.from(input.files ?? []));
    this.form.controls.fotos.markAsTouched();
    input.value = '';
  }

  removePhoto(index: number): void {
    const photos = this.form.controls.fotos.value.filter((_, i) => i !== index);
    this.form.controls.fotos.setValue(photos);
    this.form.controls.fotos.markAsTouched();
  }

  async submit(): Promise<void> {
    this.submitted = true;
    this.submitError = '';
    this.orderSent = false;

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    if (this.form.controls.website.value) {
      this.submitError = 'Não foi possível validar o envio. Revise os dados e tente novamente.';
      return;
    }

    this.isSubmitting = true;
    try {
      const response = await firstValueFrom(this.pedidosApi.enviarPedido(this.createRequestBody()));
      if (response.status !== 201 || !response.body?.id || response.body.status !== 'Novo') {
        this.submitError = 'O servidor não confirmou que o pedido foi salvo. Tente novamente.';
        return;
      }

      this.orderSent = true;
      this.form.reset({
        nomeCompleto: '',
        contato: '',
        cor: '',
        corUnica: '',
        tipoMedida: '',
        medidaCm: null,
        fotos: [],
        descricao: '',
        prazo: '',
        consentimento: false,
        website: '',
      });
      this.submitted = false;
    } catch (error: unknown) {
      this.submitError = this.getSubmitError(error);
    } finally {
      this.isSubmitting = false;
    }
  }

  private createRequestBody(): FormData {
    const value = this.form.getRawValue();
    const body = new FormData();
    body.append('name', value.nomeCompleto.trim());
    body.append('contact', value.contato.trim());
    body.append('color_type', value.cor);
    body.append('color', value.cor === 'unica' ? value.corUnica.trim() : '');
    body.append('dimension_type', value.tipoMedida);
    body.append('dimension_cm', String(value.medidaCm));
    body.append('deadline', value.prazo);
    body.append('description', value.descricao.trim());
    body.append('privacy_consent', String(value.consentimento));
    body.append('website', value.website);
    for (const photo of value.fotos) {
      body.append('photos', photo, photo.name);
    }
    return body;
  }

  private getSubmitError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if ([400, 413, 415, 429].includes(error.status)) {
        const message = readApiErrorMessage(error.error);
        if (message) {
          return message;
        }
      }
      if (error.status === 0) {
        return 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente. O pedido não foi confirmado.';
      }
      if (error.status === 404) {
        return 'O recebimento de pedidos ainda não está configurado no servidor. Nenhum pedido foi salvo.';
      }
      if (error.status === 503) {
        return 'O serviço de pedidos ainda não está configurado no servidor. Nenhum pedido foi salvo.';
      }
      return `O servidor não conseguiu confirmar o pedido (erro ${error.status}). Tente novamente mais tarde.`;
    }

    return 'Ocorreu um erro inesperado ao enviar. O pedido não foi confirmado.';
  }

  private localDateString(): string {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
