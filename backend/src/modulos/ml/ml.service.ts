import { Injectable } from '@nestjs/common';
import { EstadoCita, NivelRiesgo, Rol } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import * as fs from 'fs';
import * as path from 'path';

export interface ParametrosPrediccion {
  diasAnticipacion: number;
  tienePaquete: boolean;
  inasistenciasPrevias: number;
  citasPrevias: number;
  diaSemana: number; // 0: Lunes, ..., 6: Domingo
  turno: number;     // 0: Mañana, 1: Tarde, 2: Noche
}

export interface ResultadoPrediccion {
  probabilidad: number;
  nivelRiesgo: NivelRiesgo;
  factoresClave: string[];
}

@Injectable()
export class MlService {
  private coeficientes: any;

  constructor(private readonly prisma: PrismaService) {
    this.cargarCoeficientes();
  }

  private resolverRutaCoeficientes(): string | null {
    const rutasCandidatas = [
      path.resolve(process.cwd(), '../ml/modelo_coeficientes.json'),
      path.resolve(process.cwd(), 'ml/modelo_coeficientes.json'),
      path.resolve(__dirname, '../../../../ml/modelo_coeficientes.json'),
      path.resolve(__dirname, '../../../../../ml/modelo_coeficientes.json'),
    ];
    for (const r of rutasCandidatas) {
      if (fs.existsSync(r)) {
        return r;
      }
    }
    return null;
  }

  private cargarCoeficientes() {
    try {
      const ruta = this.resolverRutaCoeficientes();
      if (ruta) {
        this.coeficientes = JSON.parse(fs.readFileSync(ruta, 'utf-8'));
        return;
      }
    } catch {}

    // Coeficientes sincronizados exactamente con ml/modelo_coeficientes.json (seed = 42, lambda_l2 = 0.25)
    this.coeficientes = {
      intercepto: -1.9402,
      peso_dias_anticipacion: 0.081633,
      peso_tiene_paquete: -1.352504,
      peso_inasistencias_previas: 0.99951,
      peso_citas_previas: -0.243695,
      peso_lunes: -0.300581,
      peso_turno_noche: 0.764457,
    };
  }

  obtenerMetadatosModelo() {
    this.cargarCoeficientes();
    return this.coeficientes;
  }

  predecirInasistencia(params: ParametrosPrediccion): ResultadoPrediccion {
    const c = this.coeficientes;
    let z = Number(c.intercepto);

    z += Number(params.diasAnticipacion) * Number(c.peso_dias_anticipacion);
    z += (params.tienePaquete ? 1 : 0) * Number(c.peso_tiene_paquete);
    z += Number(params.inasistenciasPrevias) * Number(c.peso_inasistencias_previas);
    z += Math.min(Number(params.citasPrevias), 5) * Number(c.peso_citas_previas);

    if (params.diaSemana === 0) {
      z += Number(c.peso_lunes);
    }
    if (params.turno === 2) {
      z += Number(c.peso_turno_noche);
    }

    const zAcotado = Math.max(-35, Math.min(35, z));
    const prob = 1 / (1 + Math.exp(-zAcotado));
    const probabilidadRedondeada = Math.round(prob * 10000) / 10000;

    let nivelRiesgo: NivelRiesgo = NivelRiesgo.BAJO;
    if (probabilidadRedondeada > 0.65) {
      nivelRiesgo = NivelRiesgo.ALTO;
    } else if (probabilidadRedondeada >= 0.30) {
      nivelRiesgo = NivelRiesgo.MEDIO;
    }

    const factoresClave: string[] = [];
    if (params.diasAnticipacion >= 10) factoresClave.push('Alta anticipación de reserva');
    if (!params.tienePaquete) factoresClave.push('Sin paquete prepagado activo');
    if (params.inasistenciasPrevias > 0) factoresClave.push(`Historial de ${params.inasistenciasPrevias} inasistencia(s)`);
    if (params.citasPrevias >= 3) factoresClave.push('Paciente recurrente fidelizado');

    return {
      probabilidad: probabilidadRedondeada,
      nivelRiesgo,
      factoresClave,
    };
  }

  async obtenerResumenPredicciones(user?: any, psicologoIdQuery?: string) {
    this.cargarCoeficientes();

    const where: any = {
      estado: { not: EstadoCita.CANCELADA },
    };

    if (user?.rol === Rol.PSICOLOGO) {
      const psi = await this.prisma.psicologo.findUnique({
        where: { usuarioId: user.id },
      });
      if (psi) {
        where.psicologoId = psi.id;
      }
    } else if (psicologoIdQuery) {
      where.psicologoId = psicologoIdQuery;
    }

    const citas = await this.prisma.cita.findMany({
      where,
      select: {
        nivelRiesgoInasistencia: true,
      },
    });

    let bajo = 0;
    let medio = 0;
    let alto = 0;

    for (const c of citas) {
      if (c.nivelRiesgoInasistencia === NivelRiesgo.ALTO) alto++;
      else if (c.nivelRiesgoInasistencia === NivelRiesgo.MEDIO) medio++;
      else bajo++;
    }

    const metricasExportadas = this.coeficientes?.metricas || {};
    const transparencia = this.coeficientes?.transparencia_dataset || {};
    const particiones = this.coeficientes?.particiones || {};

    const exactitudTest = Number(metricasExportadas.exactitud_test ?? 0);
    const rocAucTest = Number(metricasExportadas.roc_auc_test ?? 0);

    return {
      precision: exactitudTest,
      rocAuc: rocAucTest,
      origenDatos: transparencia.origen_datos || 'CORPUS_ACADEMICO_SIMULADO',
      esSimulacion: Boolean(transparencia.es_simulacion ?? true),
      notaTransparencia: transparencia.nota || null,
      particiones: {
        entrenamiento: particiones?.entrenamiento?.muestras ?? 0,
        validacion: particiones?.validacion?.muestras ?? 0,
        prueba: particiones?.prueba_test?.muestras ?? 0,
      },
      metricasTest: metricasExportadas,
      distribucionRiesgo: { bajo, medio, alto },
      totalCitas: citas.length,
    };
  }
}
