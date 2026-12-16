import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import axios from 'axios';
import { sanitizeGithubRepoUrl, SubmitProjectDto } from './dto/submit.dto.js';
import {
  AirtableProjectRecord,
  AirtableService,
} from '../airtable/airtable.service.js';
import { Request } from 'express';
import { HackatimeService } from '../hackatime/hackatime.service.js';
import { UserService } from '../user/user.service.js';
import { detectImageType } from './image-type.js';

export interface BestProject {
  id: string;
  name: string;
  movie: string;
  screenshot: string;
  builderName: string;
  slackUrl: string;
  codeUrl: string;
  liveUrl: string;
}

export type ReviewStatus =
  | 'under_review'
  | 'fraud_review_1'
  | 'fraud_review_2'
  | 'approved'
  | 'rejected';

export interface ProjectReviewStatus {
  id: string;
  projectName: string;
  movieName: string;
  codeUrl: string;
  playableUrl: string;
  description: string;
  screenshot: string;
  builderName: string;
  slackUrl: string;
  plannedMovieToWatch: string;
  hoursSpent: number | null;
  reviewRemark: string;
  submittedAt: string;
  updatedAt: string;
  review: {
    status: ReviewStatus;
    firstRoundComplete: boolean;
    sentToFraudSquad: boolean;
    notificationSent: boolean;
    fulfilled: boolean;
    approved: boolean;
  };
}

function cleanAirtableMentions(text: string): string {
  return text.replace(
    /<airtable:mention[^>]*>(.*?)<\/airtable:mention>/g,
    '$1',
  );
}

function pickBoolean(fields: Record<string, unknown>, key: string): boolean {
  return fields[key] === true;
}

function pickNumber(
  fields: Record<string, unknown>,
  key: string,
): number | null {
  const value = fields[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function pickString(fields: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = fields[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (
      Array.isArray(value) &&
      typeof value[0] === 'string' &&
      value[0].trim()
    ) {
      return value[0].trim();
    }
  }
  return '';
}

function pickScreenshot(fields: Record<string, unknown>): string {
  const candidates = [
    fields['Screenshot'],
    fields['Screenshot URL'],
    fields['screenshot'],
    fields['Image'],
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
    if (Array.isArray(candidate) && candidate.length > 0) {
      const first = candidate[0] as
        | string
        | {
            url?: string;
            thumbnails?: {
              large?: { url?: string };
              full?: { url?: string };
            };
          };
      if (typeof first === 'string' && first.trim()) return first.trim();
      if (first && typeof first === 'object') {
        const url =
          first.url ??
          first.thumbnails?.full?.url ??
          first.thumbnails?.large?.url;
        if (typeof url === 'string' && url.trim()) return url.trim();
      }
    }
  }

  return '';
}

@Injectable()
export class SubmitService {
  private readonly logger = new Logger(SubmitService.name);

  constructor(
    private readonly airtable: AirtableService,
    private readonly hackatimeService: HackatimeService,
    private readonly userService: UserService,
  ) {}
  async submitProject(
    submitProjectDto: SubmitProjectDto,
    request: Request,
    screenshotFile: Express.Multer.File,
  ) {
    const imageType = detectImageType(screenshotFile.buffer);
    if (!imageType)
      throw new BadRequestException(
        'screenshot must be a JPG, PNG or WEBP image',
      );

    const {
      first_name,
      last_name,
      id: hca_id,
      slack_id,
      primary_email,
      addresses,
      birthday,
    } = await this.userService.me(request);
    if (!slack_id)
      throw new BadRequestException(
        'no Slack account is linked to your Hack Club account',
      );

    const { id: hackatime_id, github_username } =
      await this.hackatimeService.getUserProfile(request);
    const {
      codeUrl,
      description,
      movieName,
      plannedMovieToWatch,
      playableUrl,
      projectName,
      hackatimeProjectNames,
    } = submitProjectDto;

    const hackatimeProjects = await Promise.all(
      hackatimeProjectNames.map(
        async (projectName) =>
          await this.hackatimeService.getProjectFullDetails(
            projectName,
            slack_id,
          ),
      ),
    );

    const address = addresses?.find((a) => a.primary) ?? addresses?.[0];

    const recordPayload = {
      'Code URL': codeUrl,
      'Playable URL': playableUrl,
      'First Name': first_name,
      'Last Name': last_name,
      Email: primary_email,
      Description: description,
      'GitHub Username': github_username,

      'Address (Line 1)': address?.line_1 || 'data not provided',
      'Address (Line 2)': address?.line_2 || '',
      City: address?.city || 'data not provided',
      'State / Province': address?.state || 'data not provided',
      Country: address?.country || 'data not provided',
      'ZIP / Postal Code': address?.postal_code || 'data not provided',
      Birthday: birthday || '2026-01-01',

      'Justification - Submitter Hackatime ID': String(hackatime_id),
      'Justification - Hackatime Project Name(s) + Date Range(s)':
        hackatimeProjects
          .map(
            (project) =>
              `${project.name} ${project.first_heartbeat}-${project.last_heartbeat}`,
          )
          .toString(),

      'Movie Planned to Watch': plannedMovieToWatch,
      'Slack Id': slack_id,
      'Project Movie': movieName,
      'Project Name': projectName,
      'Optional - Override Hours Spent': parseFloat(
        (
          hackatimeProjects.reduce((sum, p) => sum + p.total_seconds, 0) / 3600
        ).toFixed(1),
      ),
    };

    const created = await this.airtable.createProjectRecord(recordPayload);
    const record = Array.isArray(created) ? created[0] : created;

    if (!record) {
      throw new InternalServerErrorException('Failed to create project record');
    }

    try {
      await this.airtable.uploadAttachment(record.id, 'Screenshot', {
        buffer: screenshotFile.buffer,
        ...imageType,
      });
    } catch (err) {
      await this.airtable
        .deleteProjectRecord(record.id)
        .catch((deleteErr) =>
          this.logger.error(
            `Failed to delete record ${record.id} after upload failure`,
            deleteErr,
          ),
        );
      throw err;
    }

    return {
      message: 'Project submitted successfully',
    };
  }

  private async resolveSlackDisplayName(slackId: string): Promise<string> {
    try {
      const res = await axios.get<{ displayName?: string }>(
        `https://cachet.dunkirk.sh/users/${encodeURIComponent(slackId)}`,
        { timeout: 3000 },
      );
      if (res.data?.displayName) return `@${res.data.displayName}`;
    } catch {
      // Fall back to the Slack ID when lookup fails
    }
    return `@${slackId}`;
  }

  private async mapBestProjectRecord(
    record: AirtableProjectRecord,
  ): Promise<BestProject> {
    const { fields } = record;
    const name = pickString(fields, [
      'Project Name',
      'Name',
      'projectName',
      'name',
    ]);
    const movie = pickString(fields, [
      'Project Movie',
      'Movie',
      'Movie Name',
      'movie',
    ]);
    const codeUrl = pickString(fields, ['Code URL', 'Repo URL', 'codeUrl']);
    const liveUrl = pickString(fields, [
      'Playable URL',
      'Live URL',
      'playableUrl',
      'liveUrl',
    ]);
    const screenshot = pickScreenshot(fields);

    const slackId = pickString(fields, ['Slack Id', 'Slack ID', 'slackId']);
    const explicitSlackUrl = pickString(fields, [
      'Slack URL',
      'Slack Profile',
      'slackUrl',
    ]);
    const slackUrl = /^https?:\/\//i.test(explicitSlackUrl)
      ? explicitSlackUrl
      : slackId
        ? `https://hackclub.enterprise.slack.com/team/${slackId}`
        : '';

    let builderName = await this.resolveSlackDisplayName(slackId);

    return {
      id: record.id,
      name,
      movie,
      screenshot,
      builderName: builderName || 'Hack Clubber',
      slackUrl,
      codeUrl,
      liveUrl,
    };
  }

  async getBestProjects(): Promise<BestProject[]> {
    const records = await this.airtable.getBestProjects();
    const mapped = await Promise.all(
      records.map((record) => this.mapBestProjectRecord(record)),
    );
    return mapped.filter((project) => Boolean(project.name));
  }

  private async mapProjectStatusRecord(
    record: AirtableProjectRecord,
    isRejected: boolean,
    slackNameCache: Map<string, Promise<string>>,
  ): Promise<ProjectReviewStatus> {
    const { fields } = record;
    const slackId = pickString(fields, ['Slack Id', 'Slack ID', 'slackId']);
    const slackUrl = slackId
      ? `https://hackclub.enterprise.slack.com/team/${slackId}`
      : '';

    let builderName = 'Hack Clubber';
    if (slackId) {
      let cached = slackNameCache.get(slackId);
      if (!cached) {
        cached = this.resolveSlackDisplayName(slackId);
        slackNameCache.set(slackId, cached);
      }
      builderName = await cached;
    }

    const yswsRecordId = pickString(fields, ['Automation - YSWS Record ID']);
    const firstRoundComplete = pickBoolean(fields, 'First Round Complete');
    const sentToFraudSquad = pickBoolean(fields, 'Sent to Fraud Squad');
    const notificationSent = pickBoolean(fields, 'Notification Sent');
    const fulfilled = pickBoolean(fields, 'Fulfilled');
    const approved = !isRejected && Boolean(yswsRecordId);

    let status: ReviewStatus;
    if (isRejected) {
      status = 'rejected';
    } else if (approved) {
      status = 'approved';
    } else if (sentToFraudSquad) {
      status = 'fraud_review_2';
    } else if (firstRoundComplete) {
      status = 'fraud_review_1';
    } else {
      status = 'under_review';
    }

    const rawRemark = isRejected ? '' : pickString(fields, ['Review Remark']);

    return {
      id: record.id,
      projectName: pickString(fields, ['Project Name']),
      movieName: pickString(fields, ['Project Movie']),
      codeUrl: pickString(fields, ['Code URL']),
      playableUrl: pickString(fields, ['Playable URL']),
      description: cleanAirtableMentions(pickString(fields, ['Description'])),
      screenshot: pickScreenshot(fields),
      builderName,
      slackUrl,
      plannedMovieToWatch: pickString(fields, ['Movie Planned to Watch']),
      hoursSpent: isRejected
        ? null
        : pickNumber(fields, 'Optional - Override Hours Spent'),
      reviewRemark: cleanAirtableMentions(rawRemark),
      submittedAt: pickString(fields, ['Automation - First Submitted At']),
      updatedAt: pickString(fields, ['Automation - Last Updated At']),
      review: {
        status,
        firstRoundComplete,
        sentToFraudSquad,
        notificationSent,
        fulfilled,
        approved,
      },
    };
  }

  async getProjectStatus(codeUrl: string): Promise<ProjectReviewStatus[]> {
    const normalizedUrl = sanitizeGithubRepoUrl(codeUrl);

    const [activeRecords, rejectedRecords] = await Promise.all([
      this.airtable.findProjectsByCodeUrl(normalizedUrl),
      this.airtable.findRejectedProjectsByCodeUrl(normalizedUrl),
    ]);

    if (activeRecords.length === 0 && rejectedRecords.length === 0) {
      throw new NotFoundException(
        'No submitted project was found for that GitHub URL.',
      );
    }

    const slackNameCache = new Map<string, Promise<string>>();
    const mapped = await Promise.all([
      ...activeRecords.map((record) =>
        this.mapProjectStatusRecord(record, false, slackNameCache),
      ),
      ...rejectedRecords.map((record) =>
        this.mapProjectStatusRecord(record, true, slackNameCache),
      ),
    ]);

    return mapped.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }
}
