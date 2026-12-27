import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CalculoCusto } from './calculo-custo';

describe('CalculoCusto', () => {
  let component: CalculoCusto;
  let fixture: ComponentFixture<CalculoCusto>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CalculoCusto],
    }).compileComponents();

    fixture = TestBed.createComponent(CalculoCusto);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
