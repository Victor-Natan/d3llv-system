import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UploadFotos } from './upload-fotos';

describe('UploadFotos', () => {
  let component: UploadFotos;
  let fixture: ComponentFixture<UploadFotos>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UploadFotos],
    }).compileComponents();

    fixture = TestBed.createComponent(UploadFotos);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
