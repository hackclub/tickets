import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { SubmitService } from './submit.service.js';
import { type Request } from 'express';
import { ProjectStatusQueryDto, SubmitProjectDto } from './dto/submit.dto.js';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';

@Throttle({ short: { limit: 5, ttl: 1000 } })
@Controller('submit')
export class SubmitController {
  constructor(private readonly submitService: SubmitService) {}

  @Get('best')
  getBestProjects() {
    return this.submitService.getBestProjects();
  }

  @Get('status')
  getProjectStatus(@Query() query: ProjectStatusQueryDto) {
    return this.submitService.getProjectStatus(query.codeUrl);
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('screenshotFile', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  submitProject(
    @Body() submitProjectDto: SubmitProjectDto,
    @Req() request: Request,
    @UploadedFile() screenshotFile: Express.Multer.File,
  ) {
    if (!screenshotFile)
      throw new BadRequestException('screenshot is required');
    return this.submitService.submitProject(
      submitProjectDto,
      request,
      screenshotFile,
    );
  }
}
