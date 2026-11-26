import { IsString, IsNotEmpty, IsOptional, MaxLength } from 'class-validator';

export class RegistrarPagoCitaDto {
  @IsString({ message: 'El método de pago debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El método de pago es obligatorio' })
  @MaxLength(50, { message: 'El método de pago no debe exceder los 50 caracteres' })
  metodoPago!: string;

  @IsOptional()
  @IsString({ message: 'Las notas deben ser una cadena de texto' })
  @MaxLength(500, { message: 'Las notas no deben exceder los 500 caracteres' })
  notas?: string;
}
