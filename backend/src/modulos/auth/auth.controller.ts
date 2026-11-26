import { Controller, Post, Body, Get, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegistroPacienteDto } from './dto/registro-paciente.dto';
import { SolicitarVinculacionDto, ConfirmarVinculacionDto } from './dto/vincular-paciente.dto';
import { JwtAuthGuard } from '../../comun/jwt-auth.guard';
import { RateLimit } from '../../comun/rate-limit.guard';
import { UsuarioActual } from '../../comun/usuario-actual.decorator';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @RateLimit({ limit: 8, ttlMs: 60_000 })
  @Post('login')
  async login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @RateLimit({ limit: 5, ttlMs: 60_000 })
  @Post('registro-paciente')
  async registrarPaciente(@Body() dto: RegistroPacienteDto) {
    return this.authService.registrarPaciente(dto);
  }

  @RateLimit({ limit: 5, ttlMs: 60_000 })
  @Post('solicitar-vinculacion')
  async solicitarVinculacion(@Body() dto: SolicitarVinculacionDto) {
    return this.authService.solicitarVinculacion(dto);
  }

  @RateLimit({ limit: 5, ttlMs: 60_000 })
  @Post('confirmar-vinculacion')
  async confirmarVinculacion(@Body() dto: ConfirmarVinculacionDto) {
    return this.authService.confirmarVinculacion(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('perfil')
  async obtenerPerfil(@UsuarioActual() usuario: any) {
    return {
      id: usuario.id,
      correo: usuario.correo,
      rol: usuario.rol,
      perfil: usuario.psicologo || usuario.paciente || null,
    };
  }
}
