import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateBy,
  ValidateIf,
} from 'class-validator';
import { ModalidadCita, TipoCita } from '@prisma/client';
import { esUrlGoogleMeetValida } from './actualizar-enlace-video.dto';

export class CrearCitaDto {
  @IsString()
  @IsNotEmpty({ message: 'El paciente es requerido' })
  pacienteId: string;

  @IsString()
  @IsNotEmpty({ message: 'El psicólogo es requerido' })
  psicologoId: string;

  @IsOptional()
  @IsString()
  paquetePacienteId?: string;

  @IsDateString({}, { message: 'La fecha y hora de inicio debe ser válida ISO8601' })
  @IsNotEmpty()
  fechaHoraInicio: string;

  @IsDateString({}, { message: 'La fecha y hora de fin debe ser válida ISO8601' })
  @IsNotEmpty()
  fechaHoraFin: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  motivoConsulta?: string;

  @IsOptional()
  @IsEnum(ModalidadCita, { message: 'La modalidad debe ser PRESENCIAL o VIRTUAL' })
  modalidad?: ModalidadCita;

  @IsOptional()
  @IsEnum(TipoCita, { message: 'El tipo de cita debe ser EVALUACION o TERAPIA' })
  tipoCita?: TipoCita;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((o) => o.enlaceVideo !== undefined && o.enlaceVideo !== null && o.enlaceVideo !== '')
  @IsString({ message: 'El enlace de videollamada debe ser una cadena de texto' })
  @MaxLength(255, { message: 'El enlace de videollamada no puede exceder los 255 caracteres' })
  @ValidateBy({
    name: 'esUrlGoogleMeetValida',
    validator: {
      validate: (value) => esUrlGoogleMeetValida(value),
      defaultMessage: () =>
        'El enlace de videollamada debe ser una URL HTTPS válida del dominio permitido meet.google.com (ej. https://meet.google.com/abc-defg-hij)',
    },
  })
  enlaceVideo?: string;
}
