import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class GuardarEvolucionDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'El motivo de consulta debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El motivo de consulta es obligatorio' })
  @MinLength(3, { message: 'El motivo de consulta debe tener al menos 3 caracteres' })
  @MaxLength(1000, { message: 'El motivo de consulta no puede exceder los 1000 caracteres' })
  motivoConsulta: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'La nota de evolución SOAP debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'La nota de evolución SOAP es obligatoria' })
  @MinLength(5, { message: 'La nota de evolución SOAP debe tener al menos 5 caracteres' })
  @MaxLength(10000, { message: 'La nota de evolución SOAP no puede exceder los 10000 caracteres' })
  notaEvolucion: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Las técnicas utilizadas deben ser una cadena de texto' })
  @MaxLength(2000, { message: 'Las técnicas utilizadas no pueden exceder los 2000 caracteres' })
  tecnicasUtilizadas?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Las observaciones conductuales deben ser una cadena de texto' })
  @MaxLength(2000, { message: 'Las observaciones conductuales no pueden exceder los 2000 caracteres' })
  observacionesConductuales?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Las tareas para casa deben ser una cadena de texto' })
  @MaxLength(2000, { message: 'Las tareas para casa no pueden exceder los 2000 caracteres' })
  tareasCasa?: string;

  @IsOptional()
  @IsDateString({}, { message: 'La fecha de sesión debe tener un formato ISO8601 válido' })
  fechaSesion?: string;
}
