import { Global, Module } from '@nestjs/common';
import { ScoringService } from './scoring.service';
import { ScoreController } from './score.controller';

@Global()
@Module({
  controllers: [ScoreController],
  providers: [ScoringService],
  exports: [ScoringService],
})
export class ScoringModule {}
