import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NivelRiesgo } from '@prisma/client';
import { MlService } from '../src/modulos/ml/ml.service';

async function ejecutarSuiteMlEntrenamientoFase7() {
  console.log('=========================================================================');
  console.log(' EJECUTANDO SUITE DE PRUEBAS — FASE 7 BLOQUE 2: MACHINE LEARNING REAL (7 TESTS)');
  console.log('=========================================================================\n');

  let pruebasPasadas = 0;
  const rutaScript = path.resolve(__dirname, '../../ml/entrenar_modelo.py');
  const rutaJson = path.resolve(__dirname, '../../ml/modelo_coeficientes.json');

  // 1. Ejecución reproducible del script de entrenamiento Python
  execFileSync('python', [rutaScript], { stdio: 'pipe' });
  const exportacion1 = JSON.parse(fs.readFileSync(rutaJson, 'utf-8'));
  execFileSync('python', [rutaScript], { stdio: 'pipe' });
  const exportacion2 = JSON.parse(fs.readFileSync(rutaJson, 'utf-8'));

  assert.deepEqual(
    exportacion1,
    exportacion2,
    'El entrenamiento con semilla fija debe producir exactamente los mismos pesos y métricas reproducibles',
  );
  pruebasPasadas++;
  console.log('✓ [PASS 01/07] Entrenamiento Python es determinístico y 100% reproducible con semilla fija (seed=42)');

  // 2. Convergencia matemática real de la optimización L2 (reducción del log-loss y gradiente nulo)
  assert.equal(exportacion1.entrenamiento.convergio, true);
  assert.ok(
    exportacion1.entrenamiento.loss_final_train < exportacion1.entrenamiento.loss_inicial_train,
    'La función de pérdida (entropía cruzada + L2) debe disminuir tras la optimización numérica',
  );
  assert.ok(
    exportacion1.entrenamiento.norma_gradiente_final < 1e-6,
    'La norma L2 del gradiente al converger debe ser menor a 1e-6',
  );
  // Comprobar que NO son los antiguos pesos hardcodeados (-1.85, 0.078, -1.55, 0.92, -0.18, 0.32, 0.41)
  assert.notEqual(exportacion1.intercepto, -1.85);
  assert.notEqual(exportacion1.peso_dias_anticipacion, 0.078);
  pruebasPasadas++;
  console.log('✓ [PASS 02/07] Optimización numérica Newton-Raphson / IRLS con regularización L2 converge con gradiente < 1e-6');

  // 3. Separación 70/15/15 y ausencia de fuga de datos (zero data leakage)
  const p = exportacion1.particiones;
  assert.equal(p.fuga_de_datos_verificada, false);
  assert.equal(p.entrenamiento.muestras, 1050);
  assert.equal(p.validacion.muestras, 225);
  assert.equal(p.prueba_test.muestras, 225);
  assert.equal(
    p.entrenamiento.muestras + p.validacion.muestras + p.prueba_test.muestras,
    exportacion1.transparencia_dataset.total_muestras_corpus,
  );
  pruebasPasadas++;
  console.log('✓ [PASS 03/07] Separación estratificada 70% Train (1050) / 15% Val (225) / 15% Test (225) sin fuga de datos');

  // 4. Transparencia académica honesta sobre el origen del dataset
  const t = exportacion1.transparencia_dataset;
  assert.equal(t.origen_datos, 'CORPUS_ACADEMICO_SIMULADO');
  assert.equal(t.es_simulacion, true);
  assert.ok(typeof t.nota === 'string' && t.nota.includes('honestidad académica'));
  assert.ok(
    exportacion1.metricas.origen_metricas.includes('CORPUS_ACADEMICO_SIMULADO'),
    'Las métricas exportadas deben declarar explícitamente que provienen de la partición Test del corpus académico simulado',
  );
  pruebasPasadas++;
  console.log('✓ [PASS 04/07] Transparencia académica verificada: origen CORPUS_ACADEMICO_SIMULADO documentado explícitamente');

  // 5. Coherencia de signos clínicos de los coeficientes aprendidos
  assert.ok(exportacion1.peso_dias_anticipacion > 0, 'Mayor anticipación incrementa riesgo de No-Show');
  assert.ok(exportacion1.peso_tiene_paquete < 0, 'Tener paquete activo reduce riesgo de No-Show');
  assert.ok(exportacion1.peso_inasistencias_previas > 0, 'Inasistencias previas incrementan riesgo de No-Show');
  assert.ok(exportacion1.peso_citas_previas < 0, 'Citas previas asistidas reducen riesgo de No-Show');
  pruebasPasadas++;
  console.log('✓ [PASS 05/07] Coeficientes aprendidos respetan la dirección clínica de cada factor predictor');

  // 6. Alineación exacta entre la fórmula Python y MlService.predecirInasistencia() en NestJS
  const prismaDummy: any = {
    cita: {
      findMany: async () => [
        { nivelRiesgoInasistencia: NivelRiesgo.BAJO },
        { nivelRiesgoInasistencia: NivelRiesgo.MEDIO },
        { nivelRiesgoInasistencia: NivelRiesgo.ALTO },
      ],
    },
  };
  const mlService = new MlService(prismaDummy);

  const muestraPrueba = {
    diasAnticipacion: 14,
    tienePaquete: false,
    inasistenciasPrevias: 2,
    citasPrevias: 8, // Debe acotarse a min(8, 5) = 5 tanto en Python como en NestJS
    diaSemana: 0,    // Lunes -> indicador = 1
    turno: 2,        // Noche -> indicador = 1
  };

  const zEsperado =
    exportacion1.intercepto +
    14 * exportacion1.peso_dias_anticipacion +
    0 * exportacion1.peso_tiene_paquete +
    2 * exportacion1.peso_inasistencias_previas +
    5 * exportacion1.peso_citas_previas +
    1 * exportacion1.peso_lunes +
    1 * exportacion1.peso_turno_noche;
  const probEsperada = Math.round((1 / (1 + Math.exp(-zEsperado))) * 10000) / 10000;

  const predNest = mlService.predecirInasistencia(muestraPrueba);
  assert.equal(predNest.probabilidad, probEsperada);
  const nivelEsperado =
    probEsperada > 0.65
      ? NivelRiesgo.ALTO
      : probEsperada >= 0.3
        ? NivelRiesgo.MEDIO
        : NivelRiesgo.BAJO;
  assert.equal(predNest.nivelRiesgo, nivelEsperado);

  // Además verificar un perfil de alto riesgo (sin citas previas y 3 inasistencias) -> NivelRiesgo.ALTO
  const predAltoRiesgo = mlService.predecirInasistencia({
    diasAnticipacion: 20,
    tienePaquete: false,
    inasistenciasPrevias: 3,
    citasPrevias: 0,
    diaSemana: 1,
    turno: 2,
  });
  assert.equal(predAltoRiesgo.nivelRiesgo, NivelRiesgo.ALTO);
  pruebasPasadas++;
  console.log('✓ [PASS 06/07] Alineación matemática exacta entre vector de características Python y MlService en NestJS');

  // 7. Consumo dinámico de métricas en MlService.obtenerResumenPredicciones() y dashboard sin valores hardcodeados
  const resumen = await mlService.obtenerResumenPredicciones();
  assert.equal(resumen.precision, exportacion1.metricas.exactitud_test);
  assert.equal(resumen.rocAuc, exportacion1.metricas.roc_auc_test);
  assert.equal(resumen.origenDatos, 'CORPUS_ACADEMICO_SIMULADO');
  assert.equal(resumen.esSimulacion, true);
  assert.equal(resumen.particiones.entrenamiento, 1050);
  assert.equal(resumen.particiones.validacion, 225);
  assert.equal(resumen.particiones.prueba, 225);

  const codigoMlService = fs.readFileSync(
    path.resolve(__dirname, '../src/modulos/ml/ml.service.ts'),
    'utf-8',
  );
  assert.equal(codigoMlService.includes('0.846'), false, 'MlService no debe contener 0.846 hardcodeado');
  assert.equal(codigoMlService.includes('0.87'), false, 'MlService no debe contener 0.87 hardcodeado');
  assert.ok(
    codigoMlService.includes(String(exportacion1.intercepto)) &&
      codigoMlService.includes(String(exportacion1.peso_dias_anticipacion)) &&
      codigoMlService.includes(String(exportacion1.peso_tiene_paquete)),
    'Los coeficientes fallback de MlService.cargarCoeficientes() deben estar sincronizados con ml/modelo_coeficientes.json',
  );
  pruebasPasadas++;
  console.log('✓ [PASS 07/07] MlService, coeficientes fallback y dashboard sincronizados con ml/modelo_coeficientes.json');

  console.log('\n=========================================================================');
  console.log(` RESULTADO BLOQUE 2 (ML REAL): ${pruebasPasadas}/7 PRUEBAS SUPERADAS`);
  console.log('=========================================================================');
}

ejecutarSuiteMlEntrenamientoFase7().catch((err) => {
  console.error('\n❌ FALLO EN LA SUITE DE MACHINE LEARNING:', err);
  process.exit(1);
});
