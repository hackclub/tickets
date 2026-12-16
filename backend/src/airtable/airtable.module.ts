import { Module } from '@nestjs/common';
import { AirtableService } from './airtable.service.js';

@Module({
  providers: [AirtableService],
  exports: [AirtableService],
})
export class AirtableModule {}
