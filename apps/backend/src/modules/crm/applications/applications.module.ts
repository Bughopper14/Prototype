import {Module} from '@nestjs/common';
import {APP_INTERCEPTOR} from '@nestjs/core';
import {ChecklistStatusInterceptor} from './checklist-status.interceptor';
import {ActivityModule} from '../activity/activity.module';
import {ApprovalsModule} from '../approvals/approvals.module';
import {CustomersModule} from '../customers/customers.module';
import {DocumentsRepository} from '../documents/documents.repository';
import {FapFreezeRepository} from '../fap/fap-freeze.repository';
import {ApplicationFreezeRepository} from '../freeze/application-freeze.repository';
import {PreAnalysisFapSync} from '../preanalysis/pre-analysis-fap-sync';
import {PreAnalysisFreezeRepository} from '../preanalysis/pre-analysis-freeze.repository';
import {PreAnalysisRepository} from '../preanalysis/pre-analysis.repository';
import {PaOcrRepository} from '../preanalysis/comparison/pa-ocr.repository';
import {PaScanTracker} from '../preanalysis/comparison/pa-scan-tracker';
import {FapOcrRepository} from '../fap/fap-ocr.repository';
import {LegalRepository} from '../fap/legal/legal.repository';
import {ApplicationsController} from './applications.controller';
import {ApplicationsService} from './applications.service';
import {MktPicLookup} from './mkt-pic.lookup';
import {ApplicationProfileRepository} from './repositories/application-profile.repository';
import {ApplicationsRepository} from './repositories/applications.repository';
import {FapSectionsRepository} from './repositories/fap-sections.repository';
import {FinancialStatementsRepository} from './repositories/financial-statements.repository';
import {NpwpPerusahaanRepository} from './repositories/npwp-perusahaan.repository';
import {WorkflowConfigRepository} from './workflow/workflow-config.repository';

/** Applications on crm_liugong: header, FAP profile, primary contact and workflow. */
@Module({
  imports: [CustomersModule, ActivityModule, ApprovalsModule],
  controllers: [ApplicationsController],
  providers: [
    ApplicationsService,
    {provide: APP_INTERCEPTOR, useClass: ChecklistStatusInterceptor},
    MktPicLookup,
    ApplicationsRepository,
    ApplicationProfileRepository,
    FapSectionsRepository,
    FinancialStatementsRepository,
    NpwpPerusahaanRepository,
    WorkflowConfigRepository,
    LegalRepository,
    DocumentsRepository,
    FapOcrRepository,
    PaOcrRepository,
    PaScanTracker,
    FapFreezeRepository,
    ApplicationFreezeRepository,
    PreAnalysisFreezeRepository,
    PreAnalysisRepository,
    PreAnalysisFapSync,
  ],
  exports: [ApplicationsService, WorkflowConfigRepository, ApplicationsRepository, NpwpPerusahaanRepository, LegalRepository, DocumentsRepository, FapOcrRepository, PaOcrRepository, PaScanTracker, FapFreezeRepository, ApplicationFreezeRepository, PreAnalysisFreezeRepository, PreAnalysisRepository, ActivityModule, ApprovalsModule],
})
export class ApplicationsModule {}
