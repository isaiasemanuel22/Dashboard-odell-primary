import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject } from 'rxjs';
import { UserAccessService } from '../../../core/services/user-access.service';
import { FormDialogService } from '../../../modals/public-api';
import { SettingsLayoutComponent } from './settings-layout.component';

@Component({ standalone: true, template: '<p class="otra">Otra pantalla</p>' })
class OtherPageComponent {}

@Component({ standalone: true, template: '<p class="seccion">Sección</p>' })
class SectionComponent {}

describe('SettingsLayoutComponent (E147)', () => {
  let adminAccess$: BehaviorSubject<boolean>;

  beforeEach(() => {
    adminAccess$ = new BehaviorSubject(true);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'otra', component: OtherPageComponent },
          {
            path: 'ajustes',
            component: SettingsLayoutComponent,
            children: [
              {
                path: 'valores-generales',
                data: { adminOnly: true },
                component: SectionComponent,
              },
              { path: 'avisos', component: SectionComponent },
            ],
          },
        ]),
        { provide: UserAccessService, useValue: { adminAccess$ } },
        { provide: FormDialogService, useValue: {} },
      ],
    });
  });

  async function openFromMenu(path: string): Promise<HTMLElement> {
    const harness = await RouterTestingHarness.create('/otra');
    await harness.navigateByUrl(path);
    harness.detectChanges();
    return harness.routeNativeElement!;
  }

  it('muestra la sección al entrar desde otra pantalla', async () => {
    const root = await openFromMenu('/ajustes/valores-generales');

    expect(root.querySelector('.seccion')).not.toBeNull();
    expect(root.querySelector('fieldset')!.disabled).toBeFalse();
  });

  it('bloquea la sección de admin para quien no lo es', async () => {
    adminAccess$.next(false);
    const root = await openFromMenu('/ajustes/valores-generales');

    expect(root.querySelector('.seccion')).not.toBeNull();
    expect(root.querySelector('fieldset')!.disabled).toBeTrue();
    expect(root.querySelector('.settings-locked')).not.toBeNull();
  });

  it('no bloquea una sección que no es solo de admin', async () => {
    adminAccess$.next(false);
    const root = await openFromMenu('/ajustes/avisos');

    expect(root.querySelector('fieldset')!.disabled).toBeFalse();
  });
});
