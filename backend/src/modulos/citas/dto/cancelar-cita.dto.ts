import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CancelarCitaDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'El motivo de cancelación debe ser una cadena de texto' })
  @MaxLength(500, { message: 'El motivo de cancelación no puede superar los 500 caracteres' })
  motivo?: string;
}
