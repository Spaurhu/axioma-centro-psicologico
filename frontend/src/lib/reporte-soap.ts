import { fechaCorta, horaCorta } from './ui';

export interface DatosImpresionSoap {
  cita: any;
  formNota: {
    motivoConsulta: string;
    subjetivo: string;
    afecto: string;
    lenguaje: string;
    conductaObservada: string;
    analisis: string;
    cie10: string;
    tecnicasUtilizadas: string;
    tareasCasa: string;
    proximaSesion: string;
  };
  psicologoFallback?: any;
  modoAuditoria?: boolean;
  onErrorVentana?: () => void;
}

function escaparHtml(texto?: string | null): string {
  if (!texto) return '';
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Genera y abre el informe clínico SOAP en formato A4 listo para imprimir o exportar a PDF,
 * alineado con la identidad institucional de Axioma (#702B39) y con protección contra cortes de página.
 */
export function imprimirFichaSoapA4({
  cita,
  formNota,
  psicologoFallback,
  modoAuditoria = false,
  onErrorVentana,
}: DatosImpresionSoap) {
  if (!cita) return;

  const pac = cita.paciente;
  const psi = cita.psicologo || psicologoFallback;
  const fechaSesionStr = fechaCorta(cita.fechaHoraInicio);
  const horaSesionStr = `${horaCorta(cita.fechaHoraInicio)} - ${horaCorta(cita.fechaHoraFin)}`;
  const fechaEmisionStr = new Date().toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const nombrePaciente = escaparHtml(`${pac?.nombres || ''} ${pac?.apellidos || ''}`.trim() || 'Paciente');
  const dniPaciente = escaparHtml(pac?.dni || 'N/A');
  const nombrePsicologo = escaparHtml(`${psi?.nombres || ''} ${psi?.apellidos || ''}`.trim() || 'Terapeuta Asignado');
  const colegiatura = escaparHtml(psi?.numeroColegiatura || 'C.Ps.P. Habilitado');
  const especialidad = escaparHtml(psi?.especialidad || 'Psicología Clínica');
  const modalidadStr = cita.modalidad === 'VIRTUAL' ? 'Virtual (Telepsicología)' : 'Presencial — Consultorio';
  const tipoCitaStr = escaparHtml(cita.tipoCita || 'TERAPIA');

  const ventana = window.open('', '_blank', 'width=880,height=980');
  if (!ventana) {
    onErrorVentana?.();
    return;
  }

  ventana.document.write(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Informe Clínico SOAP — ${nombrePaciente}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 15mm 16mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
      color: #2E1520;
      background-color: #ffffff;
      line-height: 1.55;
      font-size: 12.5px;
      margin: 0;
      padding: 24px;
    }
    .sheet {
      max-width: 780px;
      margin: 0 auto;
    }
    /* Encabezado institucional */
    .header {
      border-bottom: 2.5px solid #702B39;
      padding-bottom: 14px;
      margin-bottom: 18px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
    }
    .brand-overline {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.14em;
      color: #A1354C;
      margin: 0 0 3px 0;
    }
    .logo-title {
      font-size: 20px;
      font-weight: 800;
      color: #702B39;
      letter-spacing: -0.02em;
      margin: 0;
    }
    .logo-sub {
      font-size: 11.5px;
      color: #6B6468;
      margin: 3px 0 0 0;
    }
    .header-right {
      text-align: right;
      flex-shrink: 0;
    }
    .doc-tag {
      display: inline-block;
      background: #FBF4F6;
      border: 1px solid #E7A9BE;
      color: #702B39;
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.03em;
    }
    .doc-meta {
      margin-top: 5px;
      font-size: 10.5px;
      color: #6B6468;
    }
    /* Ficha de identificación del paciente y sesión */
    .meta-card {
      background: #FBF4F6;
      border: 1px solid #F3D7E1;
      border-radius: 10px;
      padding: 12px 16px;
      margin-bottom: 18px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .meta-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }
    .meta-table td {
      padding: 4px 8px 4px 0;
      vertical-align: top;
      width: 50%;
    }
    .meta-label {
      font-weight: 700;
      color: #702B39;
      display: inline-block;
      min-width: 115px;
    }
    .meta-value {
      color: #2E1520;
      font-weight: 500;
    }
    /* Bloques clínicos S-O-A-P */
    .section {
      margin-bottom: 14px;
      border: 1px solid #E7D6DD;
      border-radius: 10px;
      overflow: hidden;
      background: #ffffff;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .section-header {
      background: #F8EBF0;
      padding: 7px 14px;
      font-weight: 700;
      font-size: 11.5px;
      color: #702B39;
      border-bottom: 1px solid #E7D6DD;
      display: flex;
      align-items: center;
      gap: 9px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .soap-badge {
      background: #702B39;
      color: #ffffff;
      border-radius: 6px;
      width: 20px;
      height: 20px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 800;
      flex-shrink: 0;
    }
    .section-body {
      padding: 12px 14px;
      font-size: 12.5px;
      color: #2E1520;
      white-space: pre-wrap;
      word-wrap: break-word;
    }
    .chips-row {
      margin: 0 0 8px 0;
      white-space: normal;
    }
    .tag {
      display: inline-block;
      background: #FBF4F6;
      border: 1px solid #E7A9BE;
      color: #702B39;
      border-radius: 6px;
      padding: 3px 9px;
      font-size: 11px;
      margin: 0 6px 4px 0;
    }
    .field-block {
      margin: 0 0 6px 0;
      white-space: pre-wrap;
    }
    .field-block:last-child {
      margin-bottom: 0;
    }
    .field-title {
      font-weight: 700;
      color: #702B39;
    }
    /* Firma y pie legal */
    .signature-block {
      margin-top: 38px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 24px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .stamp-note {
      font-size: 10.5px;
      color: #6B6468;
      max-width: 340px;
      line-height: 1.45;
    }
    .signature-box {
      width: 260px;
      text-align: center;
      border-top: 1.5px solid #702B39;
      padding-top: 8px;
      font-size: 11.5px;
      color: #2E1520;
    }
    .signature-role {
      font-size: 10.5px;
      color: #6B6468;
      margin-top: 2px;
    }
    .footer-legal {
      margin-top: 24px;
      font-size: 10px;
      color: #6B6468;
      text-align: center;
      border-top: 1px dashed #D8C2CA;
      padding-top: 10px;
      line-height: 1.5;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    @media print {
      body {
        padding: 0;
      }
      .sheet {
        max-width: 100%;
      }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <header class="header">
      <div>
        <p class="brand-overline">Expediente Clínico Confidencial</p>
        <h1 class="logo-title">AXIOMA — CENTRO PSICOLÓGICO</h1>
        <p class="logo-sub">Historia Clínica Psicológica &amp; Evolución Psicoterapéutica Especializada</p>
      </div>
      <div class="header-right">
        <span class="doc-tag">${modoAuditoria ? 'Nota Clínica SOAP (Auditoría)' : 'Nota de Evolución SOAP'}</span>
        <div class="doc-meta">Emisión: ${escaparHtml(fechaEmisionStr)}</div>
      </div>
    </header>

    <section class="meta-card" aria-label="Datos de la sesión y del paciente">
      <table class="meta-table">
        <tr>
          <td><span class="meta-label">Paciente:</span> <span class="meta-value">${nombrePaciente}</span></td>
          <td><span class="meta-label">Terapeuta:</span> <span class="meta-value">Lic. ${nombrePsicologo}</span></td>
        </tr>
        <tr>
          <td><span class="meta-label">Documento DNI:</span> <span class="meta-value">${dniPaciente}</span></td>
          <td><span class="meta-label">Colegiatura:</span> <span class="meta-value">${colegiatura} (${especialidad})</span></td>
        </tr>
        <tr>
          <td><span class="meta-label">Fecha y Turno:</span> <span class="meta-value">${escaparHtml(fechaSesionStr)} | ${escaparHtml(horaSesionStr)}</span></td>
          <td><span class="meta-label">Modalidad / Tipo:</span> <span class="meta-value">${escaparHtml(modalidadStr)} (${tipoCitaStr})</span></td>
        </tr>
        <tr>
          <td colspan="2"><span class="meta-label">Foco de Sesión:</span> <span class="meta-value">${escaparHtml(formNota.motivoConsulta || 'Consulta psicoterapéutica')}</span></td>
        </tr>
      </table>
    </section>

    <section class="section">
      <div class="section-header">
        <span class="soap-badge">S</span>
        <span>Subjetivo — Relato y Vivencia del Consultante</span>
      </div>
      <div class="section-body">${escaparHtml(formNota.subjetivo || 'Sin registro subjetivo específico.')}</div>
    </section>

    <section class="section">
      <div class="section-header">
        <span class="soap-badge">O</span>
        <span>Objetivo — Examen Mental y Conducta Observada</span>
      </div>
      <div class="section-body"><div class="chips-row"><span class="tag"><strong>Afecto:</strong> ${escaparHtml(formNota.afecto || 'Modulado')}</span><span class="tag"><strong>Lenguaje:</strong> ${escaparHtml(formNota.lenguaje || 'Fluido y coherente')}</span></div><div class="field-block"><span class="field-title">Conducta Observada:</span> ${escaparHtml(formNota.conductaObservada || 'Colaborador y orientado.')}</div></div>
    </section>

    <section class="section">
      <div class="section-header">
        <span class="soap-badge">A</span>
        <span>Análisis — Interpretación Clínica, Diagnóstico CIE-10 y Técnicas</span>
      </div>
      <div class="section-body"><div class="chips-row"><span class="tag"><strong>Código CIE-10:</strong> ${escaparHtml(formNota.cie10 || 'No especificado')}</span></div><div class="field-block"><span class="field-title">Juicio Clínico:</span> ${escaparHtml(formNota.analisis || 'Evolución favorable.')}</div><div class="field-block"><span class="field-title">Técnicas Aplicadas:</span> ${escaparHtml(formNota.tecnicasUtilizadas || 'Técnicas cognitivo-conductuales.')}</div></div>
    </section>

    <section class="section">
      <div class="section-header">
        <span class="soap-badge">P</span>
        <span>Plan — Prescripción Terapéutica y Seguimiento Intersesión</span>
      </div>
      <div class="section-body"><div class="field-block"><span class="field-title">Tareas Asignadas para Casa:</span> ${escaparHtml(formNota.tareasCasa || 'Registro de pensamientos y autorregulación.')}</div><div class="field-block"><span class="field-title">Frecuencia / Próxima Sesión:</span> ${escaparHtml(formNota.proximaSesion || 'Semanal.')}</div></div>
    </section>

    <div class="signature-block">
      <div class="stamp-note">
        <strong>Constancia de Registro Clínico:</strong><br />
        Ficha generada desde el Sistema Clínico Axioma. Sede Principal: Av. Arequipa 2450, Lince, Lima.
      </div>
      <div class="signature-box">
        <strong>Lic. ${nombrePsicologo}</strong>
        <div class="signature-role">${colegiatura} — Colegio de Psicólogos del Perú</div>
        <div class="signature-role">Firma y Sello Profesional</div>
      </div>
    </div>

    <footer class="footer-legal">
      DOCUMENTO CLÍNICO CONFIDENCIAL — Protegido bajo secreto profesional conforme a la Ley General de Salud N° 26842, la Ley de Protección de Datos Personales N° 29733 y el Código de Ética y Deontología del Colegio de Psicólogos del Perú (C.Ps.P.).
    </footer>
  </div>
  <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`);
  ventana.document.close();
}
