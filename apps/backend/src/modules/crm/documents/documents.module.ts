import {Module} from '@nestjs/common';
import {ApplicationsModule} from '../applications/applications.module';
import {FapModule} from '../fap/fap.module';
import {OcrModule} from '../ocr/ocr.module';
import {PreAnalysisModule} from '../preanalysis/pre-analysis.module';
import {DocumentDeskRepository} from './document-desk.repository';
import {DocumentUploadService} from './document-upload.service';
import {SignedDocumentFreeze} from './signed-document-freeze';
import {DocumentsController} from './documents.controller';
import {StoredDocumentsController} from './stored-documents.controller';

/** Document checklist, uploads and stored files. DocumentsRepository comes from ApplicationsModule. */
@Module({
  imports: [ApplicationsModule, FapModule, PreAnalysisModule, OcrModule],
  controllers: [DocumentsController, StoredDocumentsController],
  providers: [DocumentUploadService, DocumentDeskRepository, SignedDocumentFreeze],
})
export class DocumentsModule {}
