import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { FinishAttemptDto } from './dto/finish-attempt.dto.js';
import { RecordLiftDto } from './dto/record-lift.dto.js';
import { RecordsService } from './records.service.js';

@ApiTags('records')
@Controller('records')
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  /** Every record, by exercise name (Accueil). */
  @Get()
  @ApiOkResponse({ type: [RecordLiftDto] })
  list(): Promise<RecordLiftDto[]> {
    return this.records.list();
  }

  /** Terminé: stores the attempt and moves the target (Réussi: +5 kg). Already stored: the record as it is now. */
  @Post(':id/attempts')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: RecordLiftDto })
  @ApiBadRequestResponse({ description: 'warmupDone above the warm-up length, or finishedAt before startedAt' })
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: "targetKg is not the record's current target (a stale attempt)" })
  attempt(@Param('id', ParseUUIDPipe) id: string, @Body() dto: FinishAttemptDto): Promise<RecordLiftDto> {
    return this.records.attempt(id, dto);
  }
}
