import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Airtable from 'airtable';
import 'multer';

export interface AirtableProjectRecord {
  id: string;
  fields: Record<string, unknown>;
}

@Injectable()
export class AirtableService extends Airtable {
  private readonly logger = new Logger(AirtableService.name);

  constructor(private readonly config: ConfigService) {
    super({ apiKey: config.get('AIRTABLE_ACCESS_TOKEN') });
  }

  getTicketYsWsBaseTable() {
    return this.base(this.config.get('AIRTABLE_BASE_ID')!).table(
      this.config.get('AIRTABLE_TABLE')!,
    );
  }

  getBestProjectsTable() {
    const tableIdOrName =
      this.config.get<string>('AIRTABLE_BEST_PROJECTS_TABLE') ||
      'Best Projects';
    return this.base(this.config.get('AIRTABLE_BASE_ID')!).table(
      tableIdOrName,
    );
  }

  async getBestProjects(): Promise<AirtableProjectRecord[]> {
    try {
      const records = await this.getBestProjectsTable().select().all();
      return records.map((record) => ({
        id: record.id,
        fields: record.fields as Record<string, unknown>,
      }));
    } catch (error) {
      this.logger.error('Failed to fetch best projects from Airtable', error);
      throw new InternalServerErrorException('Failed to fetch best projects');
    }
  }

  getRejectedProjectsTable() {
    const tableIdOrName = this.config.get<string>(
      'AIRTABLE_REJECT_PROJECTS_TABLE',
    );
    if (!tableIdOrName) return null;
    return this.base(this.config.get('AIRTABLE_BASE_ID')!).table(
      tableIdOrName,
    );
  }

  private sanitizeRepoUrlBase(codeUrl: string): string {
    return codeUrl
      .trim()
      .split(/[?#]/)[0]
      .replace(/^http:\/\//i, 'https://')
      .replace(/^https:\/\/www\.github\.com/i, 'https://github.com')
      .replace(/\/+$/, '')
      .replace(/\.git$/i, '')
      .replace(/\/+$/, '')
      .toLowerCase();
  }

  private async findRecordsByCodeUrl(
    table: ReturnType<AirtableService['getTicketYsWsBaseTable']>,
    codeUrl: string,
  ): Promise<AirtableProjectRecord[]> {
    const base = this.sanitizeRepoUrlBase(codeUrl);
    const escapeFormulaString = (value: string) =>
      value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

    const candidates = [base, `${base}/`, `${base}.git`, `${base}.git/`].map(
      escapeFormulaString,
    );
    const filterByFormula = `OR(${candidates
      .map((candidate) => `LOWER({Code URL}) = '${candidate}'`)
      .join(', ')})`;

    const records = await table
      .select({
        filterByFormula,
        maxRecords: 20,
      })
      .all();

    if (records.length === 0) return [];

    const getSubmittedAt = (fields: Record<string, unknown>) => {
      const value = fields['Automation - First Submitted At'];
      return typeof value === 'string' ? value : '';
    };

    return [...records]
      .sort((a, b) =>
        getSubmittedAt(b.fields as Record<string, unknown>).localeCompare(
          getSubmittedAt(a.fields as Record<string, unknown>),
        ),
      )
      .map((record) => ({
        id: record.id,
        fields: record.fields as Record<string, unknown>,
      }));
  }

  async findProjectsByCodeUrl(
    codeUrl: string,
  ): Promise<AirtableProjectRecord[]> {
    try {
      return await this.findRecordsByCodeUrl(
        this.getTicketYsWsBaseTable(),
        codeUrl,
      );
    } catch (error) {
      this.logger.error(
        'Failed to fetch project status from Airtable',
        error,
      );
      throw new InternalServerErrorException('Failed to fetch project status');
    }
  }

  async findRejectedProjectsByCodeUrl(
    codeUrl: string,
  ): Promise<AirtableProjectRecord[]> {
    const rejectedTable = this.getRejectedProjectsTable();
    if (!rejectedTable) return [];

    try {
      return await this.findRecordsByCodeUrl(rejectedTable, codeUrl);
    } catch (error) {
      this.logger.error(
        'Failed to fetch rejected project from Airtable',
        error,
      );
      throw new InternalServerErrorException('Failed to fetch project status');
    }
  }
  async createProjectRecord(fields: Record<string, unknown>) {
    try {
      const data = await this.base(this.config.get('AIRTABLE_BASE_ID')!)
        .table(this.config.get('AIRTABLE_TABLE')!)
        .create(fields as never);
      return data;
    } catch (error) {
      console.log(error);
      throw new InternalServerErrorException('Failed to submit project');
    }
  }

  async deleteProjectRecord(recordId: string) {
    await this.getTicketYsWsBaseTable().destroy(recordId);
  }

  async uploadAttachment(
    recordId: string,
    fieldIdOrName: string,
    file: { buffer: Buffer; contentType: string; extension: string },
  ) {
    const res = await fetch(
      `https://content.airtable.com/v0/${this.config.get('AIRTABLE_BASE_ID')}/${recordId}/${encodeURIComponent(
        fieldIdOrName,
      )}/uploadAttachment`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.get('AIRTABLE_ACCESS_TOKEN')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contentType: file.contentType,
          filename: `tickets-projects-screenshot-${Date.now()}.${file.extension}`,
          file: file.buffer.toString('base64'),
        }),
      },
    );

    if (!res.ok) {
      this.logger.error(
        `Airtable upload failed: ${res.status} ${await res.text()}`,
      );
      throw new InternalServerErrorException('Failed to upload screenshot');
    }
    return res.json();
  }
}
