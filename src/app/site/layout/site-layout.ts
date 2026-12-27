import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { Cabecalho } from '../../shared/cabecalho/cabecalho';

@Component({
  imports: [Cabecalho, RouterLink, RouterOutlet],
  selector: 'app-site-layout',
  styleUrl: './site-layout.scss',
  templateUrl: './site-layout.html',
})
export class SiteLayout {
  readonly currentYear = new Date().getFullYear();
}
