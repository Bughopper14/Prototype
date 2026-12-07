import {Module} from '@nestjs/common';
import {ApplicationsModule} from '../applications/applications.module';
import {OcrModule} from '../ocr/ocr.module';
import {PaBackfillService} from './comparison/pa-backfill';
import {PaComparisonController} from './comparison/pa-comparison.controller';
import {PaComparisonService} from './comparison/pa-comparison.service';
import {PreAnalysisController} from './pre-analysis.controller';
import {PreAnalysisRepository} from './pre-analysis.repository';
import {PreAnalysisService} from './pre-analysis.service';

/** The Pre-Analysis form of an application (crm_preanalysis_* tables) and the comparison of its signed document (PaOcrRepository comes from ApplicationsModule). */
@Module({
  imports: [ApplicationsModule, OcrModule],
  controllers: [PreAnalysisController, PaComparisonController],
  providers: [PreAnalysisService, PreAnalysisRepository, PaComparisonService, PaBackfillService],
  exports: [PaComparisonService, PaBackfillService],
})
export class PreAnalysisModule {}
