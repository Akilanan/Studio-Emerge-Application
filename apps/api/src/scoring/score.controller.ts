import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import type { DrawingInput } from '@detailer/scoring';
import { ScoringService } from './scoring.service';
import { ScorePreviewDto } from '../periods/dto';

@Controller()
export class ScoreController {
  constructor(private readonly scoring: ScoringService) {}

  /** Stateless live-score preview for the Log Evaluation form. Uses the active rubric. */
  @Post('score/preview')
  @HttpCode(200)
  async preview(@Body() dto: ScorePreviewDto) {
    const { snapshot, versionLabel } = await this.scoring.getActiveRubric();
    // Forward EVERY provided count key (incl. custom metrics like QC3) — the engine ignores keys not
    // weighted for the level, so a hard-coded list would silently drop custom-metric inputs.
    const counts: DrawingInput['counts'] = {};
    for (const [k, v] of Object.entries(dto.counts ?? {})) {
      if (v !== undefined && v !== null) counts[k] = v;
    }
    const scored = this.scoring.scoreDrawing(
      {
        level: dto.level,
        counts,
        estimateMinutes: dto.estimateMinutes,
        detailingMinutes: dto.detailingMinutes,
      },
      snapshot,
    );
    return { rubricVersionLabel: versionLabel, ...scored };
  }

  /** The active rubric version label + the formula maxes, handy for the web header. */
  @Get('score/active-rubric')
  async activeRubric() {
    const { versionLabel, snapshot } = await this.scoring.getActiveRubric();
    return { versionLabel, formulas: snapshot.formulas };
  }
}
