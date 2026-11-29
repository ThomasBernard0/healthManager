import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsISO8601, IsUUID, Min } from 'class-validator';
import { IsWeight } from '../../common/validators.js';

/** A record attempt run on the phone, sent at Terminé (Réussi or Raté). */
export class FinishAttemptDto {
  @ApiProperty({ format: 'uuid', description: 'Generated on the phone at start: sending it again changes nothing' })
  @IsUUID()
  id: string;

  @ApiProperty({ example: 100, description: "kg, the target attempted: must be the record's current target" })
  @IsWeight()
  targetKg: number;

  @ApiProperty({ description: 'Réussi (true) or Raté (false)' })
  @IsBoolean()
  success: boolean;

  @ApiProperty({ example: 5, minimum: 0, description: 'Warm-up sets ticked, in order (at most the warm-up length)' })
  @IsInt()
  @Min(0)
  warmupDone: number;

  @ApiProperty({ type: String, format: 'date-time', description: 'Phone clock' })
  @IsISO8601({ strict: true })
  startedAt: string;

  @ApiProperty({ type: String, format: 'date-time', description: 'Phone clock' })
  @IsISO8601({ strict: true })
  finishedAt: string;
}
