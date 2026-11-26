import { Controller, Get, Post, Put, Patch, Body, Param, Query, Req, UseGuards, ForbiddenException } from '@nestjs/common';
import { CitasService } from './citas.service';
import { CrearCitaDto } from './dto/crear-cita.dto';
import { ReprogramarCitaDto } from './dto/reprogramar-cita.dto';
import { GuardarEvolucionDto } from './dto/guardar-evolucion.dto';
import { CancelarCitaDto } from './dto/cancelar-cita.dto';
import { ActualizarEnlaceVideoDto } from './dto/actualizar-enlace-video.dto';
import { JwtAuthGuard } from '../../comun/jwt-auth.guard';
import { RolesGuard } from '../../comun/roles.guard';
import { Roles } from '../../comun/roles.decorator';
import { RateLimit, RateLimitGuard } from '../../comun/rate-limit.guard';
import { UsuarioActual } from '../../comun/usuario-actual.decorator';
import { Rol } from '@prisma/client';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('citas')
export class CitasController {
  constructor(private readonly citasService: CitasService) {}

  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA, Rol.PACIENTE)
  @Post()
  async crear(@Body() dto: CrearCitaDto, @UsuarioActual() user?: any) {
    return this.citasService.crear(dto, user);
  }

  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA, Rol.PSICOLOGO, Rol.PACIENTE)
  @Get()
  async listar(
    @Query('fecha') fecha?: string,
    @Query('psicologoId') psicologoId?: string,
    @UsuarioActual() user?: any,
  ) {
    return this.citasService.listarPorFecha(fecha, psicologoId, user);
  }

  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA, Rol.PSICOLOGO, Rol.PACIENTE)
  @Get('ocupados')
  async listarHorariosOcupados(
    @Query('fecha') fecha?: string,
    @Query('psicologoId') psicologoId?: string,
  ) {
    return this.citasService.listarHorariosOcupados(fecha, psicologoId);
  }

  @Roles(Rol.PSICOLOGO, Rol.ADMINISTRADOR)
  @Get('estadisticas-psicologo')
  async obtenerEstadisticasPsicologo(
    @Query('psicologoId') psicologoId?: string,
    @UsuarioActual() user?: any,
  ) {
    return this.citasService.obtenerEstadisticasPsicologo(user, psicologoId);
  }

  @Roles(Rol.ADMINISTRADOR)
  @Get('auditoria')
  async listarLogsAuditoria(
    @Query('fechaDesde') fechaDesde?: string,
    @Query('fechaHasta') fechaHasta?: string,
    @Query('accion') accion?: string,
    @Query('usuarioId') usuarioId?: string,
    @Query('entidadAfectada') entidadAfectada?: string,
    @UsuarioActual() user?: any,
  ) {
    return this.citasService.listarLogsAuditoria(
      { fechaDesde, fechaHasta, accion, usuarioId, entidadAfectada },
      user,
    );
  }

  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA, Rol.PSICOLOGO, Rol.PACIENTE)
  @Get(':id')
  async obtenerPorId(@Param('id') id: string, @UsuarioActual() user?: any) {
    return this.citasService.obtenerPorId(id, user);
  }

  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA, Rol.PSICOLOGO, Rol.PACIENTE)
  @Put(':id/reprogramar')
  async reprogramar(
    @Param('id') id: string,
    @Body() dto: ReprogramarCitaDto,
    @UsuarioActual() user?: any,
  ) {
    return this.citasService.reprogramar(id, dto, user);
  }

  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA, Rol.PSICOLOGO, Rol.PACIENTE)
  @Patch(':id/confirmar')
  async confirmar(
    @Param('id') id: string,
    @UsuarioActual() user: any,
  ) {
    return this.citasService.confirmarCita(id, user);
  }

  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA, Rol.PSICOLOGO, Rol.PACIENTE)
  @Patch(':id/cancelar')
  async cancelar(
    @Param('id') id: string,
    @Body() dto: CancelarCitaDto,
    @UsuarioActual() user: any,
  ) {
    return this.citasService.cancelar(id, dto?.motivo || '', user?.id, user);
  }

  @Roles(Rol.PSICOLOGO, Rol.ADMINISTRADOR, Rol.RECEPCIONISTA)
  @Patch(':id/asistencia')
  async marcarAsistencia(@Param('id') id: string, @UsuarioActual() user: any) {
    return this.citasService.marcarAsistencia(id, user?.id, user);
  }

  @Roles(Rol.PSICOLOGO, Rol.ADMINISTRADOR, Rol.RECEPCIONISTA)
  @Patch(':id/no-asistio')
  async marcarNoAsistio(@Param('id') id: string, @UsuarioActual() user: any) {
    return this.citasService.marcarNoAsistio(id, user?.id, user);
  }

  @Roles(Rol.ADMINISTRADOR, Rol.PSICOLOGO, Rol.RECEPCIONISTA)
  @Patch(':id/enlace-video')
  async actualizarEnlaceVideo(
    @Param('id') id: string,
    @Body() dto: ActualizarEnlaceVideoDto,
    @UsuarioActual() user: any,
  ) {
    return this.citasService.actualizarEnlaceVideo(id, dto, user);
  }

  @RateLimit({ limit: 5, ttlMs: 60_000 })
  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA, Rol.PSICOLOGO)
  @Post(':id/recordatorio')
  async enviarRecordatorio(@Param('id') id: string, @UsuarioActual() user?: any) {
    return this.citasService.enviarRecordatorioManual(id, user);
  }

  @Roles(Rol.ADMINISTRADOR)
  @Post(':id/revertir')
  async revertirCita(@Param('id') id: string, @UsuarioActual() user: any, @Req() req?: any) {
    if (user?.rol !== 'ADMINISTRADOR') {
      throw new ForbiddenException('Solo el administrador puede revertir citas');
    }
    const ipCliente = req ? RateLimitGuard.extraerIpClienteConfiable(req) : undefined;
    return this.citasService.revertirCita(id, user?.id, user, ipCliente);
  }

  @Roles(Rol.PSICOLOGO)
  @Get(':id/evolucion')
  async obtenerEvolucion(@Param('id') id: string, @UsuarioActual() user?: any, @Req() req?: any) {
    const ipCliente = req ? RateLimitGuard.extraerIpClienteConfiable(req) : undefined;
    return this.citasService.obtenerEvolucion(id, user, ipCliente);
  }

  @Roles(Rol.PSICOLOGO)
  @Post(':id/evolucion')
  async guardarEvolucion(
    @Param('id') id: string,
    @Body() dto: GuardarEvolucionDto,
    @UsuarioActual() user?: any,
    @Req() req?: any,
  ) {
    const ipCliente = req ? RateLimitGuard.extraerIpClienteConfiable(req) : undefined;
    return this.citasService.guardarEvolucion(id, dto, user, ipCliente);
  }
}
