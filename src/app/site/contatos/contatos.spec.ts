import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Contatos } from './contatos';

describe('Contatos', () => {
  let component: Contatos;
  let fixture: ComponentFixture<Contatos>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Contatos],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(Contatos);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
