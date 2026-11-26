import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class NotificacionesService {
  private readonly logger = new Logger(NotificacionesService.name);

  private async enviarPorBrevo(params: {
    correoDestino: string;
    nombreDestino: string;
    asunto: string;
    htmlContenido: string;
    etiquetaLog: string;
  }): Promise<void> {
    const apiKey = process.env.BREVO_API_KEY;
    const remitenteEmail = process.env.EMAIL_USER || 'mpea.reyeshector@gmail.com';
    const remitenteNombre = 'Centro Psicológico Axioma';

    if (!apiKey || apiKey === 'tu_api_key_de_brevo_aqui') {
      console.log(
        `[SIMULACIÓN CORREO - ${params.etiquetaLog}] Correo no enviado a ${params.correoDestino} (Asunto: "${params.asunto}") porque BREVO_API_KEY no está configurada.`,
      );
      return;
    }

    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': apiKey,
        },
        body: JSON.stringify({
          sender: {
            name: remitenteNombre,
            email: remitenteEmail,
          },
          to: [
            {
              email: params.correoDestino,
              name: params.nombreDestino,
            },
          ],
          subject: params.asunto,
          htmlContent: params.htmlContenido,
        }),
      });

      const data: any = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.message || `HTTP ${response.status}`);
      }

      this.logger.log(
        `[${params.etiquetaLog}] Correo enviado vía Brevo API a ${params.correoDestino}. ID: ${data?.messageId || 'OK'}`,
      );
    } catch (error: any) {
      this.logger.error(
        `[ERROR BREVO API - ${params.etiquetaLog}] No se pudo enviar el correo a ${params.correoDestino}: ${error.message}`,
      );
      console.log(
        `[RESPALDO CONSOLA - ${params.etiquetaLog}] Destinatario: ${params.correoDestino} | Asunto: "${params.asunto}"`,
      );
    }
  }

  async enviarConfirmacion(paciente: any, cita: any) {
    const inicio = new Date(cita.fechaHoraInicio);
    const fin = new Date(cita.fechaHoraFin);

    const fechaFormateada = inicio.toLocaleDateString('es-PE', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'America/Lima',
    });
    const fechaCapitalizada = fechaFormateada.charAt(0).toUpperCase() + fechaFormateada.slice(1);

    const horaInicio = inicio.toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'America/Lima',
    });

    const horaFin = fin.toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'America/Lima',
    });

    const nombresPsicologo = cita.psicologo
      ? `${cita.psicologo.nombres} ${cita.psicologo.apellidos || ''}`.trim()
      : 'Terapeuta Asignado';
    const especialidad = cita.psicologo?.especialidad ? ` (${cita.psicologo.especialidad})` : '';
    const esVirtual = cita.modalidad === 'VIRTUAL' || Boolean(cita.enlaceVideo);
    const consultorio = esVirtual
      ? 'Sesión Virtual (Videollamada Google Meet)'
      : 'Consultorio 101 - Sede Principal (Av. Arequipa 2450, Lince)';
    const nombresPaciente = `${paciente?.nombres || 'Paciente'} ${paciente?.apellidos || ''}`.trim();
    const correoDestino = paciente?.correo || paciente?.usuario?.correo;
    const telefono = paciente?.telefono || 'Sin teléfono';

    // 1. Registro en consola (siempre activo para trazabilidad y auditoría)
    console.log(
      `[SIMULACIÓN NOTIFICACIÓN] Paciente: ${nombresPaciente} | Tel: ${telefono} | Correo: ${correoDestino || 'N/A'} | Cita con: ${nombresPsicologo} el ${fechaCapitalizada} a las ${horaInicio}`,
    );

    // 2. Si el paciente no tiene correo registrado, solo se emite el aviso en consola
    if (!correoDestino) {
      this.logger.warn(
        `El paciente ${nombresPaciente} no tiene correo registrado. Notificación omitida.`,
      );
      return;
    }

    // 3. Plantilla HTML profesional y responsive alineada con la identidad visual de Axioma (#702B39)
    const htmlContenido = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif; background-color: #FBF4F6; margin: 0; padding: 24px 12px; color: #2E1520; -webkit-font-smoothing: antialiased; }
          .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 28px -12px rgba(67, 20, 29, 0.18); border: 1px solid #F3D7E1; }
          .header { background-color: #702B39; color: #ffffff; padding: 30px 24px; text-align: center; border-bottom: 4px solid #BB4763; }
          .header-overline { margin: 0 0 6px; font-size: 11px; font-weight: 700; letter-spacing: 1.6px; text-transform: uppercase; color: #F3D7E1; }
          .header h1 { margin: 0; font-size: 21px; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; color: #ffffff; }
          .header p { margin: 6px 0 0; font-size: 13px; color: #F8EBF0; font-weight: 400; }
          .content { padding: 32px 28px; }
          .greeting { font-size: 15px; margin: 0 0 14px; line-height: 1.5; color: #2E1520; }
          .intro { font-size: 14px; line-height: 1.6; color: #6B6468; margin: 0 0 20px; }
          .card-details { background: #FBF4F6; border: 1px solid #F3D7E1; border-radius: 12px; padding: 18px 20px; margin: 22px 0; }
          .details-table { width: 100%; border-collapse: collapse; font-size: 13px; }
          .details-table td { padding: 9px 0; border-bottom: 1px solid #F3D7E1; vertical-align: top; }
          .details-table tr:last-child td { border-bottom: none; }
          .label { font-weight: 600; color: #6B6468; width: 42%; padding-right: 12px; }
          .value { font-weight: 700; color: #2E1520; text-align: right; }
          .badge-confirmed { display: inline-block; background-color: #f0fdf4; color: #166534; border: 1px solid #bbf7d0; font-weight: 700; font-size: 11px; padding: 3px 10px; border-radius: 999px; letter-spacing: 0.4px; }
          .virtual-box { text-align: center; margin: 24px 0; background: #F8EBF0; border: 1px solid #E7A9BE; border-radius: 12px; padding: 22px 18px; }
          .virtual-title { margin: 0 0 12px; font-size: 13px; font-weight: 700; color: #702B39; text-transform: uppercase; letter-spacing: 0.4px; }
          .virtual-btn { background-color: #702B39; color: #ffffff !important; padding: 12px 28px; text-decoration: none; border-radius: 999px; font-weight: 700; font-size: 13px; display: inline-block; letter-spacing: 0.3px; }
          .notice { background: #fffbeb; border-left: 4px solid #d97706; padding: 14px 16px; border-radius: 8px; font-size: 12.5px; color: #92400e; margin-top: 24px; line-height: 1.55; }
          .footer { background: #FBF4F6; border-top: 1px solid #F3D7E1; padding: 20px 24px; text-align: center; font-size: 11.5px; color: #6B6468; line-height: 1.6; }
          @media only screen and (max-width: 480px) {
            .content { padding: 24px 18px; }
            .card-details { padding: 14px 16px; }
            .label, .value { display: block; width: 100%; text-align: left; }
            .value { margin-top: 2px; }
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <p class="header-overline">Notificación Clínica Oficial</p>
            <h1>Centro Psicológico Axioma</h1>
            <p>Atención Clínica y Psicoterapéutica Especializada</p>
          </div>
          <div class="content">
            <p class="greeting">Estimado(a) <strong>${nombresPaciente}</strong>,</p>
            <p class="intro">
              Le informamos que su sesión terapéutica ha sido programada y registrada con éxito en nuestra agenda institucional. A continuación le compartimos el detalle de su consulta:
            </p>

            <div class="card-details">
              <table class="details-table" role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td class="label">Fecha programada:</td>
                  <td class="value">${fechaCapitalizada}</td>
                </tr>
                <tr>
                  <td class="label">Horario de atención:</td>
                  <td class="value">${horaInicio} - ${horaFin}</td>
                </tr>
                <tr>
                  <td class="label">Terapeuta tratante:</td>
                  <td class="value">${nombresPsicologo}${especialidad}</td>
                </tr>
                <tr>
                  <td class="label">Sede / Ubicación:</td>
                  <td class="value">${consultorio}</td>
                </tr>
                <tr>
                  <td class="label">Modalidad:</td>
                  <td class="value">${esVirtual ? '<span style="color: #702B39; font-weight: 700;">VIRTUAL (Google Meet)</span>' : '<span style="color: #2E1520; font-weight: 700;">PRESENCIAL</span>'}</td>
                </tr>
                <tr>
                  <td class="label">Estado de la cita:</td>
                  <td class="value"><span class="badge-confirmed">PROGRAMADA</span></td>
                </tr>
              </table>
            </div>

            ${cita.enlaceVideo ? `
            <div class="virtual-box">
              <p class="virtual-title">
                Acceso a su Sala Virtual de Consulta
              </p>
              <a href="${cita.enlaceVideo}" target="_blank" class="virtual-btn">
                Unirse a la Videollamada (Google Meet)
              </a>
              <p style="margin: 12px 0 0 0; font-size: 11.5px; color: #6B6468; word-break: break-all;">
                Enlace directo: <a href="${cita.enlaceVideo}" style="color: #702B39; font-weight: 600; text-decoration: underline;">${cita.enlaceVideo}</a>
              </p>
            </div>
            ` : ''}

            <div class="notice">
              <strong>Lineamientos de la consulta:</strong><br>
              ${esVirtual 
                ? '• Por favor conéctese 5 minutos antes de la hora acordada, en un ambiente privado y con cámara activa.<br>' 
                : '• Le solicitamos presentarse 10 minutos antes del inicio de su sesión en recepción.<br>'}
              • Toda reprogramación o cancelación debe realizarse con un mínimo de 24 horas de anticipación para evitar la penalización de la sesión.
            </div>

            <p style="font-size: 13px; color: #6B6468; margin: 24px 0 0 0; line-height: 1.5;">
              Atentamente,<br>
              <strong style="color: #702B39;">Dirección Médica y Asistencia al Paciente</strong><br>
              Centro Psicológico Axioma
            </p>
          </div>
          <div class="footer">
            <strong style="color: #702B39;">Centro Psicológico Axioma</strong> • Av. Arequipa 2450, Lince, Lima<br>
            Central Telefónica: (01) 456-7890 • Correo Institucional: contacto@axioma.pe<br>
            Documento emitido electrónicamente conforme a la Ley N° 29733 de Protección de Datos Personales.
          </div>
        </div>
      </body>
      </html>
    `;

    // 4. Envío mediante la API HTTP de Brevo
    await this.enviarPorBrevo({
      correoDestino,
      nombreDestino: nombresPaciente,
      asunto: 'Confirmación de Cita - Centro Psicológico Axioma',
      htmlContenido,
      etiquetaLog: 'CORREO ENVIADO',
    });
  }

  async enviarConfirmacionObligatoria(paciente: any, cita: any) {
    const inicio = new Date(cita.fechaHoraInicio);
    const fin = new Date(cita.fechaHoraFin);

    const fechaFormateada = inicio.toLocaleDateString('es-PE', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'America/Lima',
    });
    const fechaCapitalizada = fechaFormateada.charAt(0).toUpperCase() + fechaFormateada.slice(1);

    const horaInicio = inicio.toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'America/Lima',
    });

    const horaFin = fin.toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'America/Lima',
    });

    const nombresPsicologo = cita.psicologo
      ? `${cita.psicologo.nombres} ${cita.psicologo.apellidos || ''}`.trim()
      : 'Terapeuta Asignado';
    const nombresPaciente = `${paciente?.nombres || 'Paciente'} ${paciente?.apellidos || ''}`.trim();
    const correoDestino = paciente?.correo || paciente?.usuario?.correo;
    const urlConfirmacion = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/paciente?confirmarCita=${cita.id}`;

    console.log(
      `[ALERTA ML NO-SHOW ALTO - CONFIRMACIÓN OBLIGATORIA] Paciente: ${nombresPaciente} | Correo: ${correoDestino || 'N/A'} | Cita: ${fechaCapitalizada} (${horaInicio})`,
    );

    if (!correoDestino) {
      this.logger.warn(
        `El paciente ${nombresPaciente} no tiene correo registrado. Confirmación obligatoria omitida.`,
      );
      return;
    }

    const htmlContenido = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif; background-color: #FBF4F6; margin: 0; padding: 24px 12px; color: #2E1520; -webkit-font-smoothing: antialiased; }
          .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 28px -12px rgba(67, 20, 29, 0.18); border: 1px solid #F3D7E1; }
          .header { background-color: #702B39; color: #ffffff; padding: 28px 24px; text-align: center; border-bottom: 4px solid #BB4763; }
          .header-overline { margin: 0 0 6px; font-size: 11px; font-weight: 700; letter-spacing: 1.6px; text-transform: uppercase; color: #F3D7E1; }
          .header h1 { margin: 0; font-size: 20px; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; color: #ffffff; }
          .header p { margin: 6px 0 0; font-size: 13px; color: #F8EBF0; }
          .content { padding: 30px 28px; }
          .alert-box { background: #fffbeb; border: 1px solid #fcd34d; border-left: 4px solid #d97706; border-radius: 10px; padding: 16px 18px; margin: 18px 0; color: #92400e; font-size: 13.5px; line-height: 1.6; }
          .card-details { background: #FBF4F6; border: 1px solid #F3D7E1; border-radius: 12px; padding: 18px 20px; margin: 20px 0; }
          .details-table { width: 100%; border-collapse: collapse; font-size: 13px; }
          .details-table td { padding: 9px 0; border-bottom: 1px solid #F3D7E1; vertical-align: top; }
          .details-table tr:last-child td { border-bottom: none; }
          .label { font-weight: 600; color: #6B6468; width: 40%; padding-right: 12px; }
          .value { font-weight: 700; color: #2E1520; text-align: right; }
          .cta-wrap { text-align: center; margin: 28px 0 16px; }
          .cta-btn { background-color: #702B39; color: #ffffff !important; padding: 13px 30px; text-decoration: none; border-radius: 999px; font-weight: 700; font-size: 14px; display: inline-block; letter-spacing: 0.3px; }
          .footer { background: #FBF4F6; border-top: 1px solid #F3D7E1; padding: 18px 24px; text-align: center; font-size: 11.5px; color: #6B6468; line-height: 1.6; }
          @media only screen and (max-width: 480px) {
            .content { padding: 24px 18px; }
            .label, .value { display: block; width: 100%; text-align: left; }
            .value { margin-top: 2px; }
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <p class="header-overline">Recordatorio Preventivo de Consulta</p>
            <h1>Confirmación de Asistencia Requerida</h1>
            <p>Centro Psicológico Axioma</p>
          </div>
          <div class="content">
            <p style="font-size: 15px; color: #2E1520; margin: 0 0 12px;">Estimado(a) <strong>${nombresPaciente}</strong>,</p>
            <div class="alert-box">
              Su próxima sesión psicológica se encuentra programada en agenda. Por favor, <strong>confirme su asistencia</strong> haciendo clic en el botón inferior. Si necesita reprogramar, recuerde hacerlo con al menos 24 horas de anticipación desde su portal de paciente.
            </div>
            <div class="card-details">
              <table class="details-table" role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td class="label">Fecha programada:</td>
                  <td class="value">${fechaCapitalizada}</td>
                </tr>
                <tr>
                  <td class="label">Horario:</td>
                  <td class="value">${horaInicio} - ${horaFin}</td>
                </tr>
                <tr>
                  <td class="label">Terapeuta tratante:</td>
                  <td class="value">${nombresPsicologo}</td>
                </tr>
              </table>
            </div>
            <div class="cta-wrap">
              <a href="${urlConfirmacion}" target="_blank" class="cta-btn">
                Confirmar Mi Asistencia Ahora
              </a>
            </div>
            <p style="margin: 12px 0 0; text-align: center; font-size: 11.5px; color: #6B6468; word-break: break-all;">
              Si el botón no abre directamente, copie y pegue este enlace en su navegador:<br>
              <a href="${urlConfirmacion}" style="color: #702B39; font-weight: 600;">${urlConfirmacion}</a>
            </p>
          </div>
          <div class="footer">
            <strong style="color: #702B39;">Centro Psicológico Axioma</strong> • Av. Arequipa 2450, Lince, Lima • Tel: (01) 456-7890
          </div>
        </div>
      </body>
      </html>
    `;

    await this.enviarPorBrevo({
      correoDestino,
      nombreDestino: nombresPaciente,
      asunto: `Confirma tu asistencia a tu cita del ${fechaCapitalizada} - Centro Psicológico Axioma`,
      htmlContenido,
      etiquetaLog: 'CORREO CONFIRMACIÓN OBLIGATORIA ENVIADO',
    });
  }

  // Alias retrocompatible
  async enviarConfirmacionWhatsApp(paciente: any, cita: any) {
    return this.enviarConfirmacion(paciente, cita);
  }

  /**
   * Envía un código OTP de un solo uso para activar/vincular un expediente de paciente creado en recepción.
   * No imprime nunca el código OTP en logs ni simula un envío exitoso si BREVO_API_KEY no está configurada.
   */
  async enviarCodigoVinculacion(params: {
    correoDestino: string;
    nombreDestino: string;
    codigoOtp: string;
    minutosVigencia: number;
  }): Promise<boolean> {
    const apiKey = process.env.BREVO_API_KEY;
    const remitenteEmail = process.env.EMAIL_USER || 'mpea.reyeshector@gmail.com';
    const remitenteNombre = 'Centro Psicológico Axioma';

    if (!apiKey || apiKey === 'tu_api_key_de_brevo_aqui') {
      this.logger.warn(
        `[VINCULACIÓN PACIENTE] No se pudo enviar el código de verificación porque BREVO_API_KEY no está configurada en el entorno.`,
      );
      return false;
    }

    const htmlContenido = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Código de Verificación - Axioma</title>
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #FBF4F6; color: #2E1520; margin: 0; padding: 24px 12px;">
        <div style="max-width: 540px; margin: 0 auto; background-color: #FFFFFF; border-radius: 14px; overflow: hidden; border: 1px solid #EBD5DC;">
          <div style="background-color: #702B39; color: #FFFFFF; padding: 24px; text-align: center; border-bottom: 4px solid #BB4763;">
            <p style="margin: 0 0 6px; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #F5E1E6; font-weight: 600;">Seguridad de Expediente Clínico</p>
            <h1 style="margin: 0; font-size: 20px; font-weight: 700;">Verificación de Identidad</h1>
          </div>
          <div style="padding: 28px;">
            <p style="margin: 0 0 14px; font-size: 15px;">Estimado(a) <strong>${params.nombreDestino}</strong>,</p>
            <p style="margin: 0 0 18px; font-size: 14px; color: #4A3B40; line-height: 1.6;">
              Se ha solicitado vincular su expediente registrado en recepción con una cuenta web en el Portal del Paciente de <strong>Centro Psicológico Axioma</strong>. Utilice el siguiente código de un solo uso:
            </p>
            <div style="background-color: #FBF4F6; border: 1px solid #E2C2CC; border-radius: 10px; padding: 18px; text-align: center; margin: 20px 0;">
              <span style="font-size: 26px; font-weight: 700; letter-spacing: 0.25em; color: #702B39;">${params.codigoOtp}</span>
            </div>
            <p style="margin: 0; font-size: 12.5px; color: #6B6468; line-height: 1.5;">
              Este código es de un solo uso y vence en <strong>${params.minutosVigencia} minutos</strong>. Si usted no solicitó esta activación, ignore este mensaje; su historia clínica permanece protegida.
            </p>
          </div>
        </div>
      </body>
      </html>
    `;

    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': apiKey,
        },
        body: JSON.stringify({
          sender: { name: remitenteNombre, email: remitenteEmail },
          to: [{ email: params.correoDestino, name: params.nombreDestino }],
          subject: 'Código de verificación de cuenta - Centro Psicológico Axioma',
          htmlContent: htmlContenido,
        }),
      });

      if (!response.ok) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }
}
