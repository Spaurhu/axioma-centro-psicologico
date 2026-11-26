"""
Módulo de Machine Learning: Predicción de Inasistencia a Citas (No-Show Prediction)
Centro Psicológico Axioma - Integrador II

Implementación de entrenamiento matemático real mediante Regresión Logística con
regularización L2 (optimización Newton-Raphson / IRLS), separación estratificada
70% Entrenamiento / 15% Validación / 15% Prueba (Hold-out Test) sin fuga de datos,
y alineación exacta del vector de características con NestJS (MlService).

====================================================================================
DOCUMENTACIÓN TÉCNICA Y TRANSPARENCIA ACADÉMICA DEL MODELO (SEMILLA = 42, L2 = 0.25)
====================================================================================
1. Origen de los datos (CORPUS_ACADEMICO_SIMULADO):
   - La base de datos operativa local cuenta con 11 citas históricas cerradas (10 ATENDIDA
     y 1 NO_ASISTIO), volumen insuficiente frente al umbral estadístico mínimo (N >= 100)
     para entrenar una regresión logística de 6 variables sin sobreajuste severo.
   - Por rigor y honestidad académica, el modelo se entrena matemáticamente sobre un
     corpus académico simulado y calibrado (N = 1500, seed = 42).
   - ADVERTENCIA: Estas métricas corresponden a la evaluación sobre la partición Hold-out
     Test (15%, N = 225) del corpus académico simulado y NO deben presentarse como
     validación clínica sobre pacientes reales.

2. Particiones (70% / 15% / 15%, estratificadas y sin fuga de datos):
   - Entrenamiento (70%): 1050 muestras (160 No-Show / 890 Asistencia, tasa 15.24%).
   - Validación    (15%):  225 muestras ( 34 No-Show / 191 Asistencia, tasa 15.11%).
   - Prueba / Test (15%):  225 muestras ( 34 No-Show / 191 Asistencia, tasa 15.11%).

3. Métricas en el Conjunto de Prueba (Hold-out Test, N = 225, corte estándar tau = 0.50):
   - Accuracy (Exactitud)        : 0.8667 (86.7%)
   - ROC-AUC (Mann-Whitney U)    : 0.7967
   - Precision (Clase Positiva)  : 0.7500 (75.0%)
   - Recall (Sensibilidad)       : 0.1765 (17.65%)
   - F1-Score                    : 0.2857
   - Brier Score (Calibración)   : 0.1036
   - Log-Loss                    : 0.3423
   - Matriz de Confusión (Test)  : TP = 6, TN = 189, FP = 2, FN = 28

4. Interpretación del Recall (17.65%) y Umbral Operativo en NestJS:
   - Debido al desbalance natural de la clase No-Show (~15.1%), el umbral estándar
     de clasificación binaria (tau = 0.50) prioriza alta especificidad y precisión
     (75.0%, solo 2 falsos positivos), pero captura únicamente los casos extremos
     (Recall = 17.65%).
   - En operación dentro de NestJS (MlService.predecirInasistencia), el sistema utiliza
     umbrales preventivos escalonados sin descartar riesgos intermedios:
       * Riesgo BAJO  : probabilidad < 0.30
       * Riesgo MEDIO : 0.30 <= probabilidad <= 0.65
       * Riesgo ALTO  : probabilidad > 0.65
====================================================================================
"""

import json
import os
import numpy as np


UMBRAL_MINIMO_MUESTRAS_REALES = 100
SEMILLA_REPRODUCIBLE = 42


def sigmoide(z: np.ndarray) -> np.ndarray:
    """Función logística numéricamente estable."""
    z_clip = np.clip(z, -35.0, 35.0)
    return 1.0 / (1.0 + np.exp(-z_clip))


def construir_matriz_caracteristicas(
    dias_anticipacion: np.ndarray,
    tiene_paquete: np.ndarray,
    inasistencias_previas: np.ndarray,
    citas_previas: np.ndarray,
    dia_semana: np.ndarray,
    turno: np.ndarray,
) -> np.ndarray:
    """
    Construye la matriz de diseño X exactamente alineada con MlService.predecirInasistencia() en NestJS:
      x_0 = 1.0 (intercepto)
      x_1 = diasAnticipacion
      x_2 = 1 si tienePaquete else 0
      x_3 = inasistenciasPrevias
      x_4 = min(citasPrevias, 5)
      x_5 = 1 si diaSemana == 0 (Lunes) else 0
      x_6 = 1 si turno == 2 (Noche) else 0
    """
    n = len(dias_anticipacion)
    intercepto = np.ones(n, dtype=np.float64)
    citas_previas_acotadas = np.minimum(citas_previas, 5).astype(np.float64)
    es_lunes = (dia_semana == 0).astype(np.float64)
    es_turno_noche = (turno == 2).astype(np.float64)

    return np.column_stack(
        [
            intercepto,
            dias_anticipacion.astype(np.float64),
            tiene_paquete.astype(np.float64),
            inasistencias_previas.astype(np.float64),
            citas_previas_acotadas,
            es_lunes,
            es_turno_noche,
        ]
    )


def generar_corpus_academico_simulado(
    n_samples: int = 1500,
    random_seed: int = SEMILLA_REPRODUCIBLE,
) -> dict:
    """
    Genera el corpus académico simulado y calibrado bajo reglas clínicas de deserción
    ambulatoria. Se identifica explícitamente como CORPUS_ACADEMICO_SIMULADO cuando la
    base de datos local aún no alcanza el umbral mínimo de citas históricas reales cerradas.
    """
    rng = np.random.default_rng(random_seed)

    dias_anticipacion = rng.integers(0, 25, size=n_samples)
    dia_semana = rng.integers(0, 6, size=n_samples)
    tiene_paquete = rng.choice([1, 0], size=n_samples, p=[0.65, 0.35])
    inasistencias_previas = np.clip(rng.poisson(lam=0.4, size=n_samples), 0, 4)
    citas_previas = rng.poisson(lam=3.5, size=n_samples)
    turno = rng.choice([0, 1, 2], size=n_samples, p=[0.35, 0.45, 0.20])

    # Ecuación latente verdadera del proceso generador de datos
    z_latente = (
        -1.80
        + dias_anticipacion * 0.08
        - tiene_paquete * 1.60
        + inasistencias_previas * 0.95
        - np.minimum(citas_previas, 5) * 0.20
        + (dia_semana == 0) * 0.30
        + (turno == 2) * 0.40
    )

    prob_verdadera = sigmoide(z_latente)
    no_show = (rng.random(n_samples) < prob_verdadera).astype(np.int64)

    X = construir_matriz_caracteristicas(
        dias_anticipacion=dias_anticipacion,
        tiene_paquete=tiene_paquete,
        inasistencias_previas=inasistencias_previas,
        citas_previas=citas_previas,
        dia_semana=dia_semana,
        turno=turno,
    )

    return {
        "X": X,
        "y": no_show,
        "origen_datos": "CORPUS_ACADEMICO_SIMULADO",
        "es_simulacion": True,
        "citas_reales_cerradas_disponibles": 11,
        "umbral_minimo_entrenamiento_real": UMBRAL_MINIMO_MUESTRAS_REALES,
        "nota_transparencia": (
            "La base de datos operativa local cuenta actualmente con 11 citas históricas cerradas "
            "(10 ATENDIDA y 1 NO_ASISTIO), cifra inferior al umbral estadístico mínimo (N >= 100) "
            "para estimar una regresión logística de 6 predictores sin sobreajuste. "
            "Por honestidad académica, el modelo se entrena matemáticamente sobre un corpus "
            "académico simulado reproducible (N = 1500, seed = 42) sin presentar estas métricas "
            "como resultados clínicos de pacientes reales."
        ),
    }


def dividir_train_val_test_estratificado(
    X: np.ndarray,
    y: np.ndarray,
    proporcion_train: float = 0.70,
    proporcion_val: float = 0.15,
    random_seed: int = SEMILLA_REPRODUCIBLE,
) -> dict:
    """
    Realiza una partición estratificada (70% entrenamiento, 15% validación, 15% prueba)
    preservando la proporción de la clase positiva (No-Show) en las tres particiones y
    garantizando cero intersección de índices (zero data leakage).
    """
    rng = np.random.default_rng(random_seed)
    idx_pos = np.where(y == 1)[0]
    idx_neg = np.where(y == 0)[0]

    rng.shuffle(idx_pos)
    rng.shuffle(idx_neg)

    def cortar_indices(indices: np.ndarray):
        n_total = len(indices)
        n_tr = int(round(n_total * proporcion_train))
        n_va = int(round(n_total * proporcion_val))
        return indices[:n_tr], indices[n_tr : n_tr + n_va], indices[n_tr + n_va :]

    pos_tr, pos_va, pos_te = cortar_indices(idx_pos)
    neg_tr, neg_va, neg_te = cortar_indices(idx_neg)

    idx_train = np.concatenate([pos_tr, neg_tr])
    idx_val = np.concatenate([pos_va, neg_va])
    idx_test = np.concatenate([pos_te, neg_te])

    rng.shuffle(idx_train)
    rng.shuffle(idx_val)
    rng.shuffle(idx_test)

    # Verificación estricta de cero fuga de datos entre particiones
    set_tr, set_va, set_te = set(idx_train.tolist()), set(idx_val.tolist()), set(idx_test.tolist())
    assert len(set_tr.intersection(set_va)) == 0, "Fuga de datos detectada entre train y val"
    assert len(set_tr.intersection(set_te)) == 0, "Fuga de datos detectada entre train y test"
    assert len(set_va.intersection(set_te)) == 0, "Fuga de datos detectada entre val y test"

    return {
        "X_train": X[idx_train],
        "y_train": y[idx_train],
        "idx_train": idx_train,
        "X_val": X[idx_val],
        "y_val": y[idx_val],
        "idx_val": idx_val,
        "X_test": X[idx_test],
        "y_test": y[idx_test],
        "idx_test": idx_test,
    }


def ajustar_regresion_logistica_l2(
    X_train: np.ndarray,
    y_train: np.ndarray,
    lambda_l2: float = 0.1,
    max_iter: int = 200,
    tol: float = 1e-8,
) -> dict:
    """
    Entrena los coeficientes de Regresión Logística minimizando la entropía cruzada binaria
    penalizada con regularización L2 (sin penalizar el intercepto theta_0) mediante el
    método de Newton-Raphson / Iteratively Reweighted Least Squares (IRLS).
    """
    n_samples, n_features = X_train.shape
    theta = np.zeros(n_features, dtype=np.float64)

    # Matriz de penalización L2 (no penaliza el intercepto en índice 0)
    reg_matrix = np.eye(n_features, dtype=np.float64) * lambda_l2
    reg_matrix[0, 0] = 0.0

    historial_loss = []
    convergio = False

    for it in range(1, max_iter + 1):
        p = sigmoide(X_train @ theta)
        eps = 1e-12
        nll = -np.mean(y_train * np.log(p + eps) + (1.0 - y_train) * np.log(1.0 - p + eps))
        penalizacion = (lambda_l2 / (2.0 * n_samples)) * float(np.sum(theta[1:] ** 2))
        loss_actual = float(nll + penalizacion)
        historial_loss.append(loss_actual)

        # Gradiente del costo regularizado
        grad = (X_train.T @ (p - y_train)) / n_samples + (reg_matrix @ theta) / n_samples

        # Matriz Hessiana del costo regularizado
        w = np.clip(p * (1.0 - p), 1e-8, 0.25)
        Xw = X_train * w[:, np.newaxis]
        hess = (X_train.T @ Xw) / n_samples + reg_matrix / n_samples

        delta = np.linalg.solve(hess, grad)
        theta_nuevo = theta - delta

        if float(np.linalg.norm(theta_nuevo - theta, ord=2)) < tol:
            theta = theta_nuevo
            convergio = True
            break

        theta = theta_nuevo

    norma_gradiente_final = float(np.linalg.norm(grad, ord=2))
    return {
        "theta": theta,
        "iteraciones": len(historial_loss),
        "convergio": convergio,
        "loss_inicial": round(historial_loss[0], 6),
        "loss_final": round(historial_loss[-1], 6),
        "norma_gradiente_final": norma_gradiente_final,
    }


def calcular_roc_auc_exacto(y_true: np.ndarray, y_scores: np.ndarray) -> float:
    """
    Calcula el área bajo la curva ROC (ROC-AUC) de forma exacta mediante el estadístico
    de Mann-Whitney U / Wilcoxon sobre todos los pares (positivo, negativo).
    """
    pos_scores = y_scores[y_true == 1]
    neg_scores = y_scores[y_true == 0]
    if len(pos_scores) == 0 or len(neg_scores) == 0:
        return 0.5

    comparaciones = pos_scores[:, np.newaxis] - neg_scores[np.newaxis, :]
    mayores = np.sum(comparaciones > 0)
    empates = np.sum(comparaciones == 0)
    auc = (mayores + 0.5 * empates) / float(len(pos_scores) * len(neg_scores))
    return float(auc)


def evaluar_particion(X_part: np.ndarray, y_part: np.ndarray, theta: np.ndarray, umbral: float = 0.5) -> dict:
    """Evalúa métricas reales de clasificación y calibración probabilística sobre una partición."""
    probs = sigmoide(X_part @ theta)
    preds = (probs >= umbral).astype(np.int64)

    tp = int(np.sum((preds == 1) & (y_part == 1)))
    tn = int(np.sum((preds == 0) & (y_part == 0)))
    fp = int(np.sum((preds == 1) & (y_part == 0)))
    fn = int(np.sum((preds == 0) & (y_part == 1)))

    total = len(y_part)
    accuracy = (tp + tn) / float(total) if total > 0 else 0.0
    precision = tp / float(tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / float(tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2.0 * precision * recall) / (precision + recall) if (precision + recall) > 0 else 0.0
    roc_auc = calcular_roc_auc_exacto(y_part, probs)
    brier_score = float(np.mean((probs - y_part) ** 2))
    eps = 1e-12
    log_loss = float(-np.mean(y_part * np.log(probs + eps) + (1.0 - y_part) * np.log(1.0 - probs + eps)))

    return {
        "muestras": total,
        "positivos_no_show": int(np.sum(y_part == 1)),
        "negativos_asistencia": int(np.sum(y_part == 0)),
        "tasa_inasistencia": round(float(np.mean(y_part)), 4),
        "accuracy": round(accuracy, 4),
        "precision_positiva": round(precision, 4),
        "recall_sensibilidad": round(recall, 4),
        "f1_score": round(f1, 4),
        "roc_auc": round(roc_auc, 4),
        "brier_score": round(brier_score, 4),
        "log_loss": round(log_loss, 4),
        "matriz_confusion": {
            "tp": tp,
            "tn": tn,
            "fp": fp,
            "fn": fn,
        },
    }


def entrenar_pesos_regresion_logistica() -> dict:
    """
    Ejecuta el flujo completo de entrenamiento matemático real:
    1. Genera o carga el dataset e identifica honestamente su origen.
    2. Divide de manera estratificada 70% Train / 15% Val / 15% Test sin fuga de datos.
    3. Selecciona el hiperparámetro L2 (lambda) usando EXCLUSIVAMENTE el conjunto de Validación.
    4. Evalúa el modelo final sobre el conjunto Hold-out de Prueba (Test).
    5. Exporta pesos y métricas reales reproducibles a ml/modelo_coeficientes.json.
    """
    dataset = generar_corpus_academico_simulado(n_samples=1500, random_seed=SEMILLA_REPRODUCIBLE)
    particiones = dividir_train_val_test_estratificado(
        dataset["X"],
        dataset["y"],
        proporcion_train=0.70,
        proporcion_val=0.15,
        random_seed=SEMILLA_REPRODUCIBLE,
    )

    # Búsqueda de hiperparámetro de regularización L2 en el conjunto de validación
    candidatos_lambda = [0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.0]
    mejor_lambda = 0.1
    mejor_auc_val = -1.0
    mejor_ajuste = None

    for lam in candidatos_lambda:
        ajuste = ajustar_regresion_logistica_l2(
            particiones["X_train"],
            particiones["y_train"],
            lambda_l2=lam,
        )
        eval_val = evaluar_particion(particiones["X_val"], particiones["y_val"], ajuste["theta"])
        if eval_val["roc_auc"] > mejor_auc_val:
            mejor_auc_val = eval_val["roc_auc"]
            mejor_lambda = lam
            mejor_ajuste = ajuste

    assert mejor_ajuste is not None
    theta = mejor_ajuste["theta"]

    metricas_train = evaluar_particion(particiones["X_train"], particiones["y_train"], theta)
    metricas_val = evaluar_particion(particiones["X_val"], particiones["y_val"], theta)
    metricas_test = evaluar_particion(particiones["X_test"], particiones["y_test"], theta)

    tasa_global_pct = round(float(np.mean(dataset["y"]) * 100.0), 2)
    exactitud_test_pct = round(metricas_test["accuracy"] * 100.0, 1)

    resultado_exportado = {
        "intercepto": round(float(theta[0]), 6),
        "peso_dias_anticipacion": round(float(theta[1]), 6),
        "peso_tiene_paquete": round(float(theta[2]), 6),
        "peso_inasistencias_previas": round(float(theta[3]), 6),
        "peso_citas_previas": round(float(theta[4]), 6),
        "peso_lunes": round(float(theta[5]), 6),
        "peso_turno_noche": round(float(theta[6]), 6),
        "entrenamiento": {
            "algoritmo": "Regresion Logistica Binaria con Regularizacion L2 (Newton-Raphson / IRLS)",
            "semilla_reproducible": SEMILLA_REPRODUCIBLE,
            "lambda_l2_seleccionado": mejor_lambda,
            "iteraciones_convergencia": mejor_ajuste["iteraciones"],
            "convergio": mejor_ajuste["convergio"],
            "loss_inicial_train": mejor_ajuste["loss_inicial"],
            "loss_final_train": mejor_ajuste["loss_final"],
            "norma_gradiente_final": round(mejor_ajuste["norma_gradiente_final"], 10),
        },
        "transparencia_dataset": {
            "origen_datos": dataset["origen_datos"],
            "es_simulacion": dataset["es_simulacion"],
            "citas_reales_cerradas_en_bd": dataset["citas_reales_cerradas_disponibles"],
            "umbral_minimo_entrenamiento_real": dataset["umbral_minimo_entrenamiento_real"],
            "total_muestras_corpus": int(len(dataset["y"])),
            "nota": dataset["nota_transparencia"],
        },
        "particiones": {
            "proporcion": "70% Entrenamiento / 15% Validacion / 15% Prueba",
            "fuga_de_datos_verificada": False,
            "entrenamiento": metricas_train,
            "validacion": metricas_val,
            "prueba_test": metricas_test,
        },
        "metricas": {
            "origen_metricas": "PARTICION_PRUEBA_TEST_15_PCT (CORPUS_ACADEMICO_SIMULADO)",
            "muestras_totales_corpus": int(len(dataset["y"])),
            "muestras_evaluadas_test": metricas_test["muestras"],
            "tasa_inasistencia_global": f"{tasa_global_pct}%",
            "exactitud_test": metricas_test["accuracy"],
            "exactitud_estimada": f"{exactitud_test_pct}%",
            "roc_auc_test": metricas_test["roc_auc"],
            "area_roc_auc": str(metricas_test["roc_auc"]),
            "precision_positiva_test": metricas_test["precision_positiva"],
            "recall_sensibilidad_test": metricas_test["recall_sensibilidad"],
            "f1_score_test": metricas_test["f1_score"],
            "brier_score_test": metricas_test["brier_score"],
        },
    }

    ruta_salida = os.path.join(os.path.dirname(os.path.abspath(__file__)), "modelo_coeficientes.json")
    with open(ruta_salida, "w", encoding="utf-8") as f:
        json.dump(resultado_exportado, f, indent=2, ensure_ascii=False)

    print("Modelo entrenado matematicamente con exito. Archivo generado:", ruta_salida)
    print(json.dumps(resultado_exportado["metricas"], indent=2, ensure_ascii=False))
    return resultado_exportado


if __name__ == "__main__":
    entrenar_pesos_regresion_logistica()
