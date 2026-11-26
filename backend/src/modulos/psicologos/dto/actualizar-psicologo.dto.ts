import { IsOptional, IsString, IsNumber, IsBoolean, IsArray, Matches } from 'class-validator';

export class ActualizarPsicologoDto {
  @IsOptional()
  @IsString()
  nombres?: string;

  @IsOptional()
  @IsString()
  apellidos?: string;

  @IsOptional()
  @IsString()
  telefono?: string;

  @IsOptional()
  @IsString()
  numeroColegiatura?: string;

  @IsOptional()
  @IsString()
  especialidad?: string;

  @IsOptional()
  @IsNumber()
  tarifaPorSesion?: number;

  @IsOptional()
  @IsString()
  biografia?: string;

  @IsOptional()
  @IsString()
  fotoUrl?: string;

  @IsOptional()
  @IsBoolean()
  estaActivo?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  diasAtencion?: string[];

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'horaInicioLV debe tener formato HH:mm válido',
  })
  horaInicioLV?: string;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'horaFinLV debe tener formato HH:mm válido',
  })
  horaFinLV?: string;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'horaInicioSabado debe tener formato HH:mm válido',
  })
  horaInicioSabado?: string;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'horaFinSabado debe tener formato HH:mm válido',
  })
  horaFinSabado?: string;
}
