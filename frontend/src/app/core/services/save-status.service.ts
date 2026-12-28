import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';

const CHECK_INTERVAL_MS = 30_000;
/** Una consulta colgada no puede frenar las siguientes. */
const CHECK_TIMEOUT_MS = 10_000;

interface HealthResponse {
  status: 'ok' | 'degraded';
  uptime: number;
}

/** Avisa si el backend no está pudiendo guardar (§25.12). */
@Injectable({ providedIn: 'root' })
export class SaveStatusService {
  private readonly http = inject(HttpClient);
  private readonly failingState = signal(false);
  private timer: ReturnType<typeof setInterval> | null = null;
  private checking = false;
  private readonly onVisibilityChange = () => this.checkIfVisible();

  readonly failing = this.failingState.asReadonly();

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.checkIfVisible(), CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    void this.check();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private checkIfVisible(): void {
    if (document.visibilityState === 'visible') void this.check();
  }

  private async check(): Promise<void> {
    if (this.checking) return;
    this.checking = true;

    try {
      const response = await firstValueFrom(
        this.http
          .get<HealthResponse>(`${environment.apiUrl}/health`)
          .pipe(timeout(CHECK_TIMEOUT_MS)),
      );
      this.failingState.set(response.status === 'degraded');
    } catch {
      // Sin respuesta: se conserva el último valor conocido.
    } finally {
      this.checking = false;
    }
  }
}
