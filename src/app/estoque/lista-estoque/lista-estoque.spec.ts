import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ListaEstoque } from './lista-estoque';

describe('ListaEstoque', () => {
  let component: ListaEstoque;
  let fixture: ComponentFixture<ListaEstoque>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ListaEstoque],
    }).compileComponents();

    fixture = TestBed.createComponent(ListaEstoque);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
