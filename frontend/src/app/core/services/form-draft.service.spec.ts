import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { FormDraftService } from './form-draft.service';

describe('FormDraftService', () => {
  const auth = { currentUser: { email: 'Uno@odell.com' } };
  let service: FormDraftService;

  const clear = () =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith('odell.draft.'))
      .forEach((key) => localStorage.removeItem(key));
  const save = (id: string, target = 'nuevo') =>
    service.save({ id, form: 'product', target, title: id, data: { id } });
  const ids = async (target = 'nuevo') =>
    (await service.list('product', target)).map((draft) => draft.id);

  beforeEach(() => {
    clear();
    auth.currentUser = { email: 'Uno@odell.com' };
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: auth }],
    });
    service = TestBed.inject(FormDraftService);
  });
  afterEach(clear);

  it('guarda por destino, el más nuevo primero, y borra', async () => {
    save('a');
    await new Promise((resolve) => setTimeout(resolve, 5));
    save('b');
    save('c', 'prod-1');
    expect(await ids()).toEqual(['b', 'a']);
    expect(await ids('prod-1')).toEqual(['c']);
    service.remove('b');
    expect(await ids()).toEqual(['a']);
  });

  it('otra persona en el mismo dispositivo no lo ve', async () => {
    save('a');
    auth.currentUser = { email: 'dos@odell.com' };
    expect(await ids()).toEqual([]);
    auth.currentUser = { email: 'uno@odell.com' };
    expect(await ids()).toEqual(['a']);
  });

  it('a los 7 días se borra, igual que uno ilegible', async () => {
    save('a');
    const key = 'odell.draft.v1.a';
    const draft = JSON.parse(localStorage.getItem(key)!);
    draft.savedAt = new Date(Date.now() - 8 * 86_400_000).toISOString();
    localStorage.setItem(key, JSON.stringify(draft));
    localStorage.setItem('odell.draft.v1.roto', '{');
    expect(await ids()).toEqual([]);
    expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem('odell.draft.v1.roto')).toBeNull();
  });

  it('no ofrece el que otra ventana tiene abierto, y sí cuando se cierra', async () => {
    save('a');
    const release = service.hold('a');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await ids()).toEqual([]);
    release();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await ids()).toEqual(['a']);
  });

  it('sin espacio no lanza', () => {
    spyOn(Storage.prototype, 'setItem').and.throwError('QuotaExceededError');
    expect(save('a')).toBeFalse();
  });
});
