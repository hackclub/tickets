import { Transform } from 'class-transformer';
import { IsString, IsUrl } from 'class-validator';

export class SubmitProjectDto {
  @IsString()
  projectName: string;
  @IsUrl({ require_tld: true })
  playableUrl: string;
  @Transform(({ value }) =>
    typeof value === 'string' ? sanitizeGithubRepoUrl(value) : value,
  )
  @IsUrl(
    { protocols: ['https'], host_whitelist: ['github.com'] },
    {
      message:
        'Public GitHub Repository must be a valid https://github.com URL',
    },
  )
  codeUrl: string;
  @IsString()
  movieName: string;
  @IsString()
  description: string;
  @IsString()
  plannedMovieToWatch: string;

  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  @IsString({ each: true })
  hackatimeProjectNames: string[];
}

export function sanitizeGithubRepoUrl(raw: string): string {
  let cleaned = raw.trim().split(/[?#]/)[0];
  if (/^(www\.)?github\.com\//i.test(cleaned)) {
    cleaned = `https://${cleaned}`;
  }
  return cleaned
    .replace(/^http:\/\//i, 'https://')
    .replace(/^https:\/\/www\.github\.com/i, 'https://github.com')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
}

export class ProjectStatusQueryDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? sanitizeGithubRepoUrl(value) : value,
  )
  @IsUrl(
    {
      protocols: ['https'],
      host_whitelist: ['github.com'],
      require_tld: true,
    },
    {
      message:
        'Please enter a valid GitHub repository URL (e.g. https://github.com/username/repository)',
    },
  )
  codeUrl: string;
}
