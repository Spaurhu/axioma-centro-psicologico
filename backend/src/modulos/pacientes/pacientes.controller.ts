import { Controller, Get, Post, Put, Body, Param, Query, Req, UseGuards } from '@nestjs/common';
import { PacientesService } from './pacientes.service';
import { CrearPacienteDto } from './dto/crear-paciente.dto';
import { ActualizarPacienteDto } from './dto/actualizar-paciente.dto';
import { JwtAuthGuard } from '../../comun/jwt-auth.guard';
import { RolesGuard } from '../../comun/roles.guard';
import { Roles } from '../../comun/roles.decorator';
import { RateLimitGuard } from '../../comun/rate-limit.guard';
import { UsuarioActual } from '../../comun/usuario-actual.decorator';
import { Rol } from '@prisma/client';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('pacientes')
export class PacientesController {
  constructor(private readonly pacientesService: PacientesService) {}

  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA)
  @Post()
  async crear(@Body() dto: CrearPacienteDto) {
    return this.pacientesService.crear(dto);
  }

  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA, Rol.PSICOLOGO)
  @Get()
  async listar(@Query('termino') termino?: string, @UsuarioActual() user?: any) {
    return this.pacientesService.listar(termino, user);
  }

  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA, Rol.PSICOLOGO)
  @Get('dni/:dni')
  async buscarPorDni(@Param('dni') dni: string, @UsuarioActual() user?: any) {
    return this.pacientesService.buscarPorDni(dni, user);
  }

  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA, Rol.PSICOLOGO)
  @Get(':id')
  async buscarPorId(@Param('id') id: string, @UsuarioActual() user?: any, @Req() req?: any) {
    const ipCliente = req ? RateLimitGuard.extraerIpClienteConfiable(req) : undefined;
    return this.pacientesService.buscarPorId(id, user, ipCliente);
  }

  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA)
  @Put(':id')
  async actualizar(@Param('id') id: string, @Body() dto: ActualizarPacienteDto) {
    return this.pacientesService.actualizar(id, dto);
  }
}
