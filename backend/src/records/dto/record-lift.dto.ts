import { EQUIPMENTS, type Equipment } from '@healthmanager/shared';
import { ApiProperty } from '@nestjs/swagger';

/** A record (one-rep-max attempts) on one exercise. */
export class RecordLiftDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  exerciseId: string;

  @ApiProperty({ example: 'Développé couché' })
  exerciseName: string;

  @ApiProperty({ enum: EQUIPMENTS, enumName: 'Equipment' })
  equipment: Equipment;

  @ApiProperty({ example: 100, description: 'kg, weight of the next attempt (multiple of 5)' })
  targetKg: number;

  @ApiProperty({ type: Number, nullable: true, example: 95, description: 'kg, best successful attempt; null: none' })
  bestKg: number | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'End of the last finished attempt' })
  lastAttemptAt: string | null;
}
