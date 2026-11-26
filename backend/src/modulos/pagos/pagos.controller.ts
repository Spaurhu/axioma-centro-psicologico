import { Controller, Get, Post, Param, Body, Req, UseGuards } from '@nestjs/common';
import { PagosService } from './pagos.service';
import { RegistrarPagoCitaDto } from './dto/registrar-pago-cita.dto';
import { JwtAuthGuard } from '../../comun/jwt-auth.guard';
import { RolesGuard } from '../../comun/roles.guard';
import { Roles } from '../../comun/roles.decorator';
import { RateLimitGuard } from '../../comun/rate-limit.guard';
import { UsuarioActual } from '../../comun/usuario-actual.decorator';
import { Rol } from '@prisma/client';

@Controller('pagos')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PagosController {
  constructor(private readonly pagosService: PagosService) {}

  @Get()
  @Roles(Rol.ADMINISTRADOR)
  obtenerIngresosDelMes() {
    return this.pagosService.obtenerIngresosDelMes();
  }

  @Post('cita/:citaId')
  @Roles(Rol.ADMINISTRADOR, Rol.RECEPCIONISTA)
  registrarPagoCita(
    @Param('citaId') citaId: string,
    @Body() dto: RegistrarPagoCitaDto,
    @UsuarioActual() user?: any,
    @Req() req?: any,
  ) {
    const ipCliente = req ? RateLimitGuard.extraerIpClienteConfiable(req) : undefined;
    return this.pagosService.registrarPagoCita(citaId, dto, user, ipCliente);
  }
}
