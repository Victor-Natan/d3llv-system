import { TestBed } from '@angular/core/testing';
import { ConteudoApi } from './conteudo-api';

describe('ConteudoApi', () => {
  let service: ConteudoApi;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ConteudoApi);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
