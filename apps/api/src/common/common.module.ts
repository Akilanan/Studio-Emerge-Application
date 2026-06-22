import { Global, Module } from '@nestjs/common';
import { VisibilityService } from './visibility.service';

/** Shared, app-wide helpers (the access-control policy). Global so any feature module can inject them. */
@Global()
@Module({
  providers: [VisibilityService],
  exports: [VisibilityService],
})
export class CommonModule {}
