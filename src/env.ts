import type { GameRoom } from './room.ts';
import type { LoginGuard } from './loginguard.ts';

export interface Env {
  ROOMS: DurableObjectNamespace<GameRoom>;
  GUARD: DurableObjectNamespace<LoginGuard>;
  ASSETS: Fetcher;
  ADMIN_PIN: string;
  SESSION_SECRET: string;
  DRIVE_FIXTURE?: string;
  ROOM_IDLE_MS?: string;
}
