import { Controller, Get } from '@nestjs/common';
import { Public } from './public.decorator';

/** Unauthenticated liveness probe — used by Render's health check and uptime monitors. */
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  check() {
    return { status: 'ok', ts: new Date().toISOString() };
  }
}
