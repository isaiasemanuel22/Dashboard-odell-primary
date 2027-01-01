import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';

const KEY_PREFIX = 'odell.draft.v1.';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface FormDraft<T> {
  id: string;
  /** Formulario al que pertenece, p. ej. `product`. */
  form: string;
  /** Qué se edita: el id, o `nuevo`. */
  target: string;
  /** Mail de quien lo cargó: otra persona en el mismo dispositivo no lo ve. */
  owner: string;
  title: string;
  /** ISO. */
  savedAt: string;
  data: T;
}

/**
 * Borradores de formularios a medio cargar, guardados solo en este dispositivo.
 * Nunca lanza: sin espacio o sin almacenamiento, el formulario sigue igual.
 */
@Injectable({ providedIn: 'root' })
export class FormDraftService {
  private readonly auth = inject(AuthService);

  newId(): string {
    return (
      globalThis.crypto?.randomUUID?.() ??
      `${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
  }

  save<T>(draft: Omit<FormDraft<T>, 'owner' | 'savedAt'>): boolean {
    const stored: FormDraft<T> = {
      ...draft,
      owner: this.owner,
      savedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(KEY_PREFIX + draft.id, JSON.stringify(stored));
      return true;
    } catch {
      return false;
    }
  }

  remove(id: string): void {
    try {
      localStorage.removeItem(KEY_PREFIX + id);
    } catch {
      // Sin almacenamiento no hay nada que borrar.
    }
  }

  /** Borradores recuperables, el más nuevo primero; sin los de otra ventana abierta. */
  async list<T>(form: string, target: string): Promise<FormDraft<T>[]> {
    const open = await this.openIds();
    return this.readAll<T>()
      .filter(
        (draft) =>
          draft.form === form &&
          draft.target === target &&
          draft.owner === this.owner &&
          !open.has(draft.id),
      )
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  /**
   * Marca el borrador como en uso mientras esta ventana siga abierta. Si se
   * cierra o se cae, el navegador lo suelta solo. Devuelve cómo soltarlo.
   */
  hold(id: string): () => void {
    const abort = new AbortController();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    try {
      void navigator.locks
        ?.request(KEY_PREFIX + id, { signal: abort.signal }, () => held)
        .catch(() => undefined);
    } catch {
      // Sin Web Locks: el borrador puede ofrecerse en otra ventana.
    }
    return () => {
      release();
      abort.abort();
    };
  }

  private get owner(): string {
    return this.auth.currentUser?.email?.trim().toLowerCase() ?? '';
  }

  private async openIds(): Promise<Set<string>> {
    try {
      const { held } = await navigator.locks.query();
      return new Set(
        (held ?? [])
          .map((lock) => lock.name ?? '')
          .filter((name) => name.startsWith(KEY_PREFIX))
          .map((name) => name.slice(KEY_PREFIX.length)),
      );
    } catch {
      return new Set();
    }
  }

  /** Lee todos y de paso borra los vencidos y los ilegibles. */
  private readAll<T>(): FormDraft<T>[] {
    try {
      const keys = Object.keys(localStorage).filter((key) =>
        key.startsWith(KEY_PREFIX),
      );
      const drafts: FormDraft<T>[] = [];
      for (const key of keys) {
        const draft = parse<T>(localStorage.getItem(key));
        if (draft && Date.now() - Date.parse(draft.savedAt) <= MAX_AGE_MS) {
          drafts.push(draft);
        } else {
          localStorage.removeItem(key);
        }
      }
      return drafts;
    } catch {
      return [];
    }
  }
}

function parse<T>(raw: string | null): FormDraft<T> | null {
  try {
    const draft = JSON.parse(raw ?? '') as FormDraft<T> | null;
    return draft?.id && draft.data && !Number.isNaN(Date.parse(draft.savedAt))
      ? draft
      : null;
  } catch {
    return null;
  }
}
